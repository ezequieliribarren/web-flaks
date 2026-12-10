// API pública del widget: /flaksbot/api/public/*
// Sin cookies ni sesión: el visitante se identifica con un token aleatorio de 128 bits que guarda su navegador
// (el servidor solo conserva su hash SHA-256). Cada pedido debe llegar desde un dominio autorizado de la empresa.
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db/pool');
const repo = require('./repo');
const sec = require('./security');
const engine = require('./engine');
const notify = require('./notify');

const FLOWS = { 'landing-page': require('../flows/landing-page') };
const DEFAULT_FLOW = 'landing-page';
const MAX_MESSAGES_PER_CONVERSATION = 200;
const HUMAN_TIMEOUT_MS = (Number(process.env.FLAKSBOT_HUMAN_TIMEOUT_MIN) || 5) * 60 * 1000;
const TOKEN = /^[a-f0-9]{32}$/;

const router = express.Router();
const fail = (res, status, error) => res.status(status).json({ ok: false, error });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const str = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);

// ---- CORS: solo orígenes que figuran como dominio autorizado de alguna empresa ----
let domainCache = { at: 0, set: new Set() };
async function knownDomains() {
  if (Date.now() - domainCache.at > 60_000) {
    const rows = await db.query('SELECT DISTINCT domain FROM tenant_domains');
    domainCache = { at: Date.now(), set: new Set(rows.map((r) => r.domain)) };
  }
  return domainCache.set;
}
const hostOf = (origin) => {
  try {
    return new URL(origin).hostname.toLowerCase();
  } catch {
    return null;
  }
};

router.use(
  wrap(async (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      const host = hostOf(origin);
      if (host && (await knownDomains()).has(host)) {
        res.set({
          'Access-Control-Allow-Origin': origin,
          Vary: 'Origin',
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '600',
        });
      }
    }
    res.set('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  })
);
router.use(express.json({ limit: '10kb' }));

const limit = (max) =>
  rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: Number(process.env.FLAKSBOT_PUBLIC_LIMIT) || max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { ok: false, error: 'Demasiados pedidos. Probá de nuevo en unos minutos.' },
  });

// Resuelve empresa + origen autorizado. Devuelve null (y responde) si algo no cierra.
async function resolveTenant(req, res) {
  const key = str(req.body?.key, 40);
  const tenant = key ? await repo.tenants.getBySiteKey(key) : null;
  if (!tenant || tenant.status !== 'active') {
    fail(res, 404, 'Asistente no disponible.');
    return null;
  }
  const host = req.headers.origin ? hostOf(req.headers.origin) : null;
  const domains = (await repo.tenants.domains(tenant.id)).map((d) => d.domain);
  if (!host || !domains.includes(host)) {
    fail(res, 403, 'Dominio no autorizado.');
    return null;
  }
  return tenant;
}

const publicMessage = (m) => {
  const meta = typeof m.meta === 'string' ? JSON.parse(m.meta) : m.meta || {};
  const first = m.sender === 'operator' && m.user_name ? String(m.user_name).split(' ')[0] : null;
  return { id: m.id, sender: m.sender, body: m.body, name: first, options: meta.options || null, link: meta.link || null, at: m.created_at };
};

async function saveBot(chat, conversationId, items) {
  for (const it of items) {
    const meta = {};
    if (it.options) meta.options = it.options.map((o) => ({ id: o.id, label: o.label }));
    if (it.link) meta.link = it.link;
    await chat.addMessage(conversationId, 'bot', it.body, Object.keys(meta).length ? meta : null);
  }
}

async function state(chat, conversation) {
  return {
    attention: conversation.attention_status,
    handler: conversation.handler,
    operators: await chat.operatorsAvailable(),
    closed: !!conversation.closed_at,
    live: conversation.attention_status === 'pending_operator' || conversation.attention_status === 'human_active',
  };
}

// ---- Inicio / retoma de la conversación ----
router.post(
  '/start',
  limit(40),
  wrap(async (req, res) => {
    const tenant = await resolveTenant(req, res);
    if (!tenant) return;
    const flow = FLOWS[str(req.body?.flow, 40)] || FLOWS[DEFAULT_FLOW];
    const chat = repo.forTenant(Number(tenant.id)).chat;

    let token = str(req.body?.visitor, 64);
    let visitor = TOKEN.test(token) ? await chat.visitorByToken(token) : null;
    let isNewVisitor = false;
    if (!visitor) {
      token = sec.visitorToken();
      const utm = {};
      for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']) if (req.body?.utm?.[k]) utm[k] = str(req.body.utm[k], 100);
      const id = await chat.createVisitor({
        token,
        url: str(req.body?.page, 500),
        referrer: str(req.body?.referrer, 500),
        utm: Object.keys(utm).length ? utm : null,
        channel: utm.utm_source || null,
        ip: req.ip,
        userAgent: req.headers['user-agent'],
      });
      visitor = { id };
      isNewVisitor = true;
    } else {
      await chat.touchVisitor(visitor.id);
    }

    let conversation = await chat.openConversation(visitor.id);
    if (!conversation) {
      const c = await chat.createConversation({ visitorId: visitor.id, startUrl: str(req.body?.page, 500) });
      await saveBot(chat, c.id, engine.start(flow));
      conversation = await chat.conversationFor(c.publicId, visitor.id);
    }
    await chat.addEvent(conversation.id, 'open', { newVisitor: isNewVisitor });
    const messages = (await chat.messages(conversation.id)).map(publicMessage);
    res.json({ ok: true, visitor: token, conversation: conversation.public_id, messages, state: await state(chat, conversation) });
  })
);

// ---- Acción del visitante: tocar una opción o escribir ----
router.post(
  '/message',
  limit(150),
  wrap(async (req, res) => {
    const tenant = await resolveTenant(req, res);
    if (!tenant) return;
    const flow = FLOWS[str(req.body?.flow, 40)] || FLOWS[DEFAULT_FLOW];
    const tid = Number(tenant.id);
    const chat = repo.forTenant(tid).chat;

    const token = str(req.body?.visitor, 64);
    const visitor = TOKEN.test(token) ? await chat.visitorByToken(token) : null;
    const conversation = visitor ? await chat.conversationFor(str(req.body?.conversation, 40), visitor.id) : null;
    if (!conversation) return fail(res, 404, 'Conversación no encontrada.');
    if (conversation.closed_at) return fail(res, 409, 'La conversación ya finalizó.');
    if ((await chat.messageCount(conversation.id)) >= MAX_MESSAGES_PER_CONVERSATION) return fail(res, 429, 'Se alcanzó el máximo de mensajes de esta conversación.');

    const a = req.body?.action || {};
    let action;
    if (a.type === 'option') action = { type: 'option', id: str(a.id, 40) };
    else if (a.type === 'text' && str(a.text, 500)) action = { type: 'text', text: str(a.text, 500) };
    else return fail(res, 400, 'Acción inválida.');

    // Primer mensaje del visitante = conversación iniciada (no cuenta la sola apertura del widget).
    const mine = (await chat.messages(conversation.id)).filter((m) => m.sender === 'visitor').length;
    if (mine === 0) await chat.addEvent(conversation.id, 'conversation_started');

    const label = action.type === 'option' ? engine.labelFor(flow, action.id) : action.text;
    if (action.type === 'option' && !label) return fail(res, 400, 'Opción inválida.');
    const visitorMsgId = await chat.addMessage(conversation.id, 'visitor', label, action.type === 'option' ? { option: action.id } : null);

    const lead = conversation.lead_id ? await chat.lead(conversation.lead_id) : null;
    const answers = (lead && (typeof lead.answers === 'string' ? JSON.parse(lead.answers) : lead.answers)) || {};

    // Mensaje para una persona (en espera o con operador): queda sin leer y, si no hay nadie en línea, se avisa por mail.
    if (conversation.attention_status === 'pending_operator' || conversation.attention_status === 'human_active') {
      const firstUnread = Number(conversation.unread_operator) === 0;
      await chat.bumpUnreadOperator(conversation.id);
      if (firstUnread && (await chat.operatorsAvailable()) === 0) alertAsync(tid, chat, conversation, 'visitor_message', 'msg:' + conversation.id + ':' + (await chat.lastOperatorMessageId(conversation.id)));
    }

    // Con un operador al mando el bot no responde (se evita la doble respuesta).
    const muted = conversation.handler === 'human' || conversation.attention_status === 'human_active';
    if (muted) return res.json({ ok: true, visitorMessageId: visitorMsgId, messages: [], state: await state(chat, conversation) });

    const r = engine.respond(flow, answers, action);
    // Esperando a una persona: el texto que el bot no entiende queda para el operador, sin respuesta automática.
    const waiting = conversation.attention_status === 'pending_operator';
    let replies = waiting && r.fallback ? [] : r.messages;

    // Guardar respuestas en el prospecto.
    let leadId = conversation.lead_id;
    if (r.picked) {
      const lbl = (f) => (r.answers[f] ? engine.labelFor(flow, r.answers[f]) : null);
      const fields = {
        need: lbl('need'),
        industry: lbl('industry'),
        service: flow.service,
        answers: r.answers,
        summary: engine.summary(flow, r.answers),
      };
      if (!leadId) {
        const created = await repo.forTenant(tid).leads.create({ visitorId: visitor.id, ...fields });
        leadId = created.id;
        await chat.setConversation(conversation.id, { lead_id: leadId });
        await chat.addEvent(conversation.id, 'lead_created', { service: flow.service });
      } else {
        await chat.updateLead(leadId, fields);
      }
      await chat.addEvent(conversation.id, 'answer', { field: r.picked.field, id: r.picked.id });
    } else if (r.intent && !leadId) {
      // Pidió hablar con alguien sin responder preguntas: el prospecto igual queda registrado.
      const created = await repo.forTenant(tid).leads.create({ visitorId: visitor.id, service: flow.service, answers: {}, summary: engine.summary(flow, {}) });
      leadId = created.id;
      await chat.setConversation(conversation.id, { lead_id: leadId });
    }
    const finalAnswers = r.answers;

    if (r.intent === 'human') {
      const operators = await chat.operatorsAvailable();
      if (conversation.attention_status === 'pending_operator') {
        replies = [{ body: flow.human.waiting }];
      } else {
        replies = [{ body: flow.human.request }];
        if (operators > 0) replies.push({ body: flow.human.waiting });
        else replies.push({ body: flow.human.offline, link: waLink(tenant, flow, finalAnswers) });
        await chat.setConversation(conversation.id, { attention_status: 'pending_operator', human_requested_at: new Date() });
        await chat.addEvent(conversation.id, 'human_requested', { operatorsAvailable: operators > 0 });
        await chat.bumpUnreadOperator(conversation.id);
        alertAsync(tid, chat, conversation, 'human_requested', 'human:' + conversation.id);
      }
    } else if (r.intent === 'whatsapp') {
      const text = engine.whatsappText(flow, finalAnswers);
      await chat.createHandoff({ conversationId: conversation.id, leadId, summary: engine.summary(flow, finalAnswers), messageText: text });
      replies = [{ body: flow.whatsapp.handoff, link: waLink(tenant, flow, finalAnswers) }];
      if (!['human_active', 'whatsapp_confirmed'].includes(conversation.attention_status)) await chat.setConversation(conversation.id, { attention_status: 'whatsapp_requested' });
      await chat.addEvent(conversation.id, 'whatsapp_requested');
    }

    await saveBot(chat, conversation.id, replies);
    await chat.setConversation(conversation.id, {});
    const fresh = await chat.conversationFor(conversation.public_id, visitor.id);
    const newMessages = (await chat.messages(conversation.id, visitorMsgId)).map(publicMessage);
    res.json({ ok: true, visitorMessageId: visitorMsgId, messages: newMessages, state: await state(chat, fresh) });
  })
);

// Aviso por mail sin bloquear la respuesta al visitante; el dedupe evita mails repetidos.
function alertAsync(tid, chat, conversation, kind, dedupeKey) {
  (async () => {
    const lead = conversation.lead_id ? await chat.lead(conversation.lead_id) : null;
    if (!(await chat.notify(kind, conversation.id, null, dedupeKey))) return;
    await notify.alertTeam(kind, { summary: lead?.summary, page: conversation.start_url, operatorsOnline: (await chat.operatorsAvailable()) > 0 });
  })().catch((e) => console.error('[flaksbot:public] aviso', e.message));
}

function waLink(tenant, flow, answers) {
  const phone = String(tenant.whatsapp || '').replace(/\D/g, '');
  const url = `https://wa.me/${phone}?text=${encodeURIComponent(engine.whatsappText(flow, answers))}`;
  return { url, label: flow.whatsapp.button };
}

// ---- Consulta periódica (polling): mensajes nuevos de un asesor y estado de la atención ----
router.post(
  '/poll',
  limit(900),
  wrap(async (req, res) => {
    const tenant = await resolveTenant(req, res);
    if (!tenant) return;
    const flow = FLOWS[str(req.body?.flow, 40)] || FLOWS[DEFAULT_FLOW];
    const chat = repo.forTenant(Number(tenant.id)).chat;
    const token = str(req.body?.visitor, 64);
    const visitor = TOKEN.test(token) ? await chat.visitorByToken(token) : null;
    let conversation = visitor ? await chat.conversationFor(str(req.body?.conversation, 40), visitor.id) : null;
    if (!conversation) return fail(res, 404, 'Conversación no encontrada.');
    const since = Math.max(parseInt(req.body?.since, 10) || 0, 0);

    // Nadie respondió a tiempo: se ofrece WhatsApp una sola vez (el visitante puede seguir esperando).
    if (conversation.attention_status === 'pending_operator' && conversation.human_requested_at) {
      const waited = Date.now() - new Date(conversation.human_requested_at).getTime();
      if (waited > HUMAN_TIMEOUT_MS && !(await chat.hasEvent(conversation.id, 'human_timeout'))) {
        await chat.addEvent(conversation.id, 'human_timeout');
        await saveBot(chat, conversation.id, [{ body: flow.human.timeout, link: waLink(tenant, flow, await answersOf(chat, conversation)) }]);
      }
    }
    const messages = (await chat.messages(conversation.id, since)).map(publicMessage);
    res.json({ ok: true, messages, state: await state(chat, conversation) });
  })
);

async function answersOf(chat, conversation) {
  const lead = conversation.lead_id ? await chat.lead(conversation.lead_id) : null;
  return (lead && (typeof lead.answers === 'string' ? JSON.parse(lead.answers) : lead.answers)) || {};
}

// ---- Clic en el botón de WhatsApp (queda registrado como clic, no como contacto concretado) ----
router.post(
  '/wa-click',
  limit(40),
  wrap(async (req, res) => {
    const tenant = await resolveTenant(req, res);
    if (!tenant) return;
    const chat = repo.forTenant(Number(tenant.id)).chat;
    const token = str(req.body?.visitor, 64);
    const visitor = TOKEN.test(token) ? await chat.visitorByToken(token) : null;
    const conversation = visitor ? await chat.conversationFor(str(req.body?.conversation, 40), visitor.id) : null;
    if (!conversation) return fail(res, 404, 'Conversación no encontrada.');
    await chat.markWhatsappClick(conversation.id);
    await chat.addEvent(conversation.id, 'whatsapp_click');
    res.json({ ok: true });
  })
);

router.use((err, req, res, next) => {
  console.error('[flaksbot:public]', err);
  if (res.headersSent) return next(err);
  fail(res, err.type === 'entity.parse.failed' ? 400 : 500, err.type === 'entity.parse.failed' ? 'JSON inválido.' : 'Error interno.');
});

module.exports = router;
