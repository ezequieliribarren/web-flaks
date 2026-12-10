// API del panel administrativo: /flaksbot/api/admin/*
// Autenticación por cookie de sesión (HttpOnly) + token CSRF en cabecera para todo lo que modifica datos.
const express = require('express');
const rateLimit = require('express-rate-limit');
const repo = require('./repo');
const flow = require('../flows/landing-page');
const sec = require('./security');

const router = express.Router();
const COOKIE = 'fb_sess';
const isProd = () => process.env.NODE_ENV === 'production';
const cookieOpts = (maxAgeSec) => ({ path: '/flaksbot', secure: isProd(), httpOnly: true, sameSite: 'Lax', maxAgeSec });

const fail = (res, status, error) => res.status(status).json({ ok: false, error });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.use(express.json({ limit: '50kb' }));

// ---- Sesión ----
router.use(
  wrap(async (req, res, next) => {
    const tok = sec.parseCookies(req.headers.cookie)[COOKIE];
    req.fb = null;
    if (tok) {
      const u = await repo.sessions.resolve(tok);
      if (u) req.fb = { user: u, csrf: u.csrf_token, token: tok };
    }
    next();
  })
);

const requireAuth = (...roles) => (req, res, next) => {
  if (!req.fb) return fail(res, 401, 'Iniciá sesión para continuar.');
  if (roles.length && !roles.includes(req.fb.user.role)) return fail(res, 403, 'No tenés permiso para esta acción.');
  next();
};

const requireCsrf = (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (!req.fb || !sec.safeEqual(req.headers['x-csrf-token'] || '', req.fb.csrf)) return fail(res, 403, 'Solicitud no válida (CSRF).');
  next();
};

// Empresa sobre la que se opera. Un usuario de empresa solo ve la suya; el superadmin debe indicarla (queda auditado).
function scope(req, res) {
  const u = req.fb.user;
  if (u.tenant_id) return repo.forTenant(Number(u.tenant_id));
  const wanted = parseInt(req.headers['x-tenant-id'], 10);
  if (!wanted) {
    fail(res, 400, 'Indicá la empresa con la cabecera X-Tenant-Id.');
    return null;
  }
  return repo.forTenant(wanted);
}

// ---- Login / logout ----
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.FLAKSBOT_LOGIN_LIMIT) || (isProd() ? 10 : 1000),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { ok: false, error: 'Demasiados intentos. Probá de nuevo en unos minutos.' },
});

router.post(
  '/login',
  loginLimiter,
  wrap(async (req, res) => {
    const email = str(req.body?.email, 190).toLowerCase();
    const password = String(req.body?.password ?? '').slice(0, 200);
    const generic = () => fail(res, 401, 'Email o contraseña incorrectos.');
    if (!EMAIL.test(email) || !password) return generic();

    const user = await repo.globalUsers.findByEmail(email);
    if (!user || !user.is_active) {
      await sec.dummyVerify(password);
      return generic();
    }
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      return fail(res, 429, 'Cuenta bloqueada temporalmente por intentos fallidos. Probá en 15 minutos.');
    }
    if (!(await sec.verifyPassword(password, user.password_hash))) {
      await repo.globalUsers.recordFailure(user.id);
      await (user.tenant_id ? repo.forTenant(Number(user.tenant_id)).audit(user.id, 'login_failed', { ip: req.ip }) : repo.auditGlobal(user.id, 'login_failed', { ip: req.ip }));
      return generic();
    }
    await repo.globalUsers.recordSuccess(user.id);
    const s = await repo.sessions.create(user.id, { ip: req.ip, userAgent: req.headers['user-agent'] });
    res.append('Set-Cookie', sec.serializeCookie(COOKIE, s.token, cookieOpts(12 * 3600)));
    await (user.tenant_id ? repo.forTenant(Number(user.tenant_id)).audit(user.id, 'login', { ip: req.ip }) : repo.auditGlobal(user.id, 'login', { ip: req.ip }));
    res.json({ ok: true, csrf: s.csrf, user: { id: user.id, name: user.name, email: user.email, role: user.role, tenantId: user.tenant_id } });
  })
);

router.post(
  '/logout',
  requireAuth(),
  requireCsrf,
  wrap(async (req, res) => {
    await repo.sessions.destroy(req.fb.token);
    res.append('Set-Cookie', sec.serializeCookie(COOKIE, '', cookieOpts(0)));
    res.json({ ok: true });
  })
);

router.get('/me', requireAuth(), (req, res) => {
  const u = req.fb.user;
  res.json({ ok: true, csrf: req.fb.csrf, user: { id: u.id, name: u.name, email: u.email, role: u.role, tenantId: u.tenant_id, available: !!u.available } });
});

// ---- Disponibilidad del operador ("Disponible" solo vale mientras el panel esté abierto: latido cada pocos segundos) ----
router.post(
  '/me/availability',
  requireAuth('admin', 'operator'),
  requireCsrf,
  wrap(async (req, res) => {
    const t = scope(req, res);
    if (!t) return;
    const on = req.body?.available === true;
    await t.users.setAvailable(req.fb.user.id, on);
    await t.audit(req.fb.user.id, on ? 'available_on' : 'available_off', { ip: req.ip });
    res.json({ ok: true, available: on });
  })
);

// ---- Bandeja de conversaciones en vivo ----
const OPERATORS = ['superadmin', 'admin', 'operator'];
const opMessage = (m) => ({ id: m.id, sender: m.sender, body: m.body, name: m.user_name || null, at: m.created_at });
const convView = (c) => ({
  id: c.public_id, status: c.attention_status, handler: c.handler, assignedTo: c.assigned_name || null, assignedId: c.assigned_name ? c.assigned_user_id : null, // asignada a un usuario que ya no existe = libre
  unread: c.unread_operator, humanRequestedAt: c.human_requested_at, lastActivityAt: c.last_activity_at, startedAt: c.started_at,
  closed: !!c.closed_at, summary: c.summary || null, need: c.need || null, leadId: c.lead_public_id || null, lastMessage: c.last_message || null,
});

router.get(
  '/conversations',
  requireAuth(...OPERATORS),
  wrap(async (req, res) => {
    const t = scope(req, res);
    if (!t) return;
    if (req.fb.user.tenant_id) await t.users.heartbeat(req.fb.user.id); // el panel abierto cuenta como "en línea"
    const filter = ['open', 'pending', 'mine', 'closed'].includes(req.query.filter) ? req.query.filter : 'open';
    const rows = await t.chat.listConversations({ filter, userId: req.fb.user.id });
    res.set('Cache-Control', 'no-cache'); // permite ETag/304 en el polling
    res.json({ ok: true, conversations: rows.map(convView), available: !!req.fb.user.available, operators: await t.chat.operatorsAvailable() });
  })
);

router.get(
  '/conversations/:id',
  requireAuth(...OPERATORS),
  wrap(async (req, res) => {
    const t = scope(req, res);
    if (!t) return;
    const c = await t.chat.conversationByPublic(req.params.id);
    if (!c) return fail(res, 404, 'No encontrada.');
    const lead = c.lead_id ? await t.chat.lead(c.lead_id) : null;
    const messages = (await t.chat.messagesForOperator(c.id, Math.max(parseInt(req.query.since, 10) || 0, 0))).map(opMessage);
    if (c.unread_operator && c.assigned_user_id === req.fb.user.id) await t.chat.clearUnreadOperator(c.id); // solo quien la atiende la "lee"
    res.set('Cache-Control', 'no-cache');
    res.json({
      ok: true, messages,
      conversation: { ...convView(c), startUrl: c.start_url },
      lead: lead && { id: lead.public_id, name: lead.name, phone: lead.phone, email: lead.email, service: lead.service, summary: lead.summary, stage: lead.stage },
    });
  })
);

// Cada acción valida la empresa (por el scope) y el estado actual de la conversación.
async function withConversation(req, res, fn) {
  const t = scope(req, res);
  if (!t) return;
  const c = await t.chat.conversationByPublic(req.params.id);
  if (!c) return fail(res, 404, 'No encontrada.');
  if (c.closed_at) return fail(res, 409, 'La conversación ya está cerrada.');
  return fn(t, c);
}

router.post(
  '/conversations/:id/take',
  requireAuth(...OPERATORS),
  requireCsrf,
  wrap((req, res) =>
    withConversation(req, res, async (t, c) => {
      const me = req.fb.user;
      const force = req.body?.force === true && ['admin', 'superadmin'].includes(me.role);
      const wasMine = c.assigned_user_id === me.id;
      if (!(await t.chat.take(c.id, me.id, force))) return fail(res, 409, `La está atendiendo ${c.assigned_name || 'otra persona'}.`);
      if (!wasMine) {
        await t.chat.addMessage(c.id, 'system', flow.human.joined(String(me.name).split(' ')[0]), null, me.id);
        await t.chat.addEvent(c.id, 'human_taken', { by: me.id });
        await t.audit(me.id, 'conversation_taken', { entity: 'conversation', entityId: c.public_id, ip: req.ip });
      }
      res.json({ ok: true });
    })
  )
);

router.post(
  '/conversations/:id/reply',
  requireAuth(...OPERATORS),
  requireCsrf,
  wrap((req, res) =>
    withConversation(req, res, async (t, c) => {
      const me = req.fb.user;
      const body = str(req.body?.body, 2000).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
      if (!body) return fail(res, 400, 'Escribí un mensaje.');
      // Si nadie la atiende, responder equivale a tomarla; si la atiende otra persona, no se pisa.
      if (c.assigned_user_id !== me.id) {
        if (!(await t.chat.take(c.id, me.id, false))) return fail(res, 409, `La está atendiendo ${c.assigned_name || 'otra persona'}.`);
        await t.chat.addMessage(c.id, 'system', flow.human.joined(String(me.name).split(' ')[0]), null, me.id);
        await t.chat.addEvent(c.id, 'human_taken', { by: me.id });
      }
      const id = await t.chat.addMessage(c.id, 'operator', body, null, me.id);
      await t.chat.markFirstHumanReply(c.id);
      await t.chat.clearUnreadOperator(c.id);
      res.status(201).json({ ok: true, id });
    })
  )
);

router.post(
  '/conversations/:id/release',
  requireAuth(...OPERATORS),
  requireCsrf,
  wrap((req, res) =>
    withConversation(req, res, async (t, c) => {
      const me = req.fb.user;
      if (c.assigned_user_id && c.assigned_user_id !== me.id && !['admin', 'superadmin'].includes(me.role)) return fail(res, 403, 'Solo quien la atiende puede devolverla al asistente.');
      await t.chat.release(c.id);
      await t.chat.addMessage(c.id, 'bot', flow.human.left, null);
      await t.chat.addEvent(c.id, 'human_released', { by: me.id });
      await t.audit(me.id, 'conversation_released', { entity: 'conversation', entityId: c.public_id, ip: req.ip });
      res.json({ ok: true });
    })
  )
);

router.post(
  '/conversations/:id/close',
  requireAuth(...OPERATORS),
  requireCsrf,
  wrap((req, res) =>
    withConversation(req, res, async (t, c) => {
      const me = req.fb.user;
      await t.chat.addMessage(c.id, 'system', flow.goodbye, null, me.id);
      await t.chat.close(c.id);
      await t.chat.addEvent(c.id, 'conversation_closed', { by: me.id });
      await t.audit(me.id, 'conversation_closed', { entity: 'conversation', entityId: c.public_id, ip: req.ip });
      res.json({ ok: true });
    })
  )
);

// ---- Prospectos ----
router.get(
  '/leads',
  requireAuth('superadmin', 'admin', 'operator'),
  wrap(async (req, res) => {
    const t = scope(req, res);
    if (!t) return;
    try {
      res.json({ ok: true, leads: await t.leads.list({ stage: req.query.stage || undefined, limit: req.query.limit, offset: req.query.offset }) });
    } catch (e) {
      fail(res, 400, e.message);
    }
  })
);

router.get(
  '/leads/:id',
  requireAuth('superadmin', 'admin', 'operator'),
  wrap(async (req, res) => {
    const t = scope(req, res);
    if (!t) return;
    const lead = await t.leads.get(req.params.id);
    if (!lead) return fail(res, 404, 'No encontrado.');
    res.json({ ok: true, lead });
  })
);

router.post(
  '/leads/:id/stage',
  requireAuth('superadmin', 'admin', 'operator'),
  requireCsrf,
  wrap(async (req, res) => {
    const t = scope(req, res);
    if (!t) return;
    let r;
    try {
      r = await t.leads.setStage(req.params.id, req.body?.stage, req.fb.user.id, str(req.body?.note, 500) || null);
    } catch (e) {
      return fail(res, 400, e.message);
    }
    if (!r) return fail(res, 404, 'No encontrado.');
    if (r.changed) await t.audit(req.fb.user.id, 'lead_stage', { entity: 'lead', entityId: req.params.id, meta: { from: r.from, to: r.to }, ip: req.ip });
    res.json({ ok: true, ...r });
  })
);

// ---- Usuarios de la empresa ----
router.get(
  '/users',
  requireAuth('superadmin', 'admin'),
  wrap(async (req, res) => {
    const t = scope(req, res);
    if (!t) return;
    res.json({ ok: true, users: await t.users.list() });
  })
);

router.post(
  '/users',
  requireAuth('superadmin', 'admin'),
  requireCsrf,
  wrap(async (req, res) => {
    const t = scope(req, res);
    if (!t) return;
    const email = str(req.body?.email, 190).toLowerCase();
    const name = str(req.body?.name, 120);
    if (!EMAIL.test(email) || !name) return fail(res, 400, 'Completá nombre y un email válido.');
    try {
      const id = await t.users.create({ email, name, role: req.body?.role === 'admin' ? 'admin' : 'operator', password: String(req.body?.password ?? '') });
      await t.audit(req.fb.user.id, 'user_created', { entity: 'user', entityId: id, meta: { email }, ip: req.ip });
      res.status(201).json({ ok: true, id });
    } catch (e) {
      fail(res, e.code === 'ER_DUP_ENTRY' ? 409 : 400, e.code === 'ER_DUP_ENTRY' ? 'Ese email ya está registrado.' : e.message);
    }
  })
);

// ---- Empresas (solo superadmin de FLAKS) ----
router.get(
  '/tenants',
  requireAuth('superadmin'),
  wrap(async (req, res) => res.json({ ok: true, tenants: await repo.tenants.list() }))
);

router.post(
  '/tenants',
  requireAuth('superadmin'),
  requireCsrf,
  wrap(async (req, res) => {
    const name = str(req.body?.name, 120);
    const domains = (Array.isArray(req.body?.domains) ? req.body.domains : []).map((d) => str(d, 190).toLowerCase()).filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$|^localhost$/.test(d));
    if (!name) return fail(res, 400, 'Falta el nombre de la empresa.');
    try {
      const t = await repo.tenants.create({ name, domains, whatsapp: str(req.body?.whatsapp, 20).replace(/\D/g, '') || null });
      await repo.auditGlobal(req.fb.user.id, 'tenant_created', { entity: 'tenant', entityId: t.id, meta: { name }, ip: req.ip });
      res.status(201).json({ ok: true, ...t });
    } catch (e) {
      fail(res, e.code === 'ER_DUP_ENTRY' ? 409 : 400, e.code === 'ER_DUP_ENTRY' ? 'Ese dominio ya pertenece a otra empresa.' : e.message);
    }
  })
);

// Errores: nunca se filtran detalles internos al cliente.
router.use((err, req, res, next) => {
  console.error('[flaksbot]', err);
  if (res.headersSent) return next(err);
  fail(res, err.type === 'entity.parse.failed' ? 400 : 500, err.type === 'entity.parse.failed' ? 'JSON inválido.' : 'Error interno.');
});

module.exports = router;
