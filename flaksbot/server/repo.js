// Capa de acceso a datos. REGLA DE ORO: toda consulta de negocio pasa por forTenant(tenantId)
// y lleva "tenant_id = ?". Ninguna ruta escribe SQL suelto. Así el aislamiento entre empresas
// depende de un único lugar, que se prueba con tests (flaksbot/tests).
const db = require('../db/pool');
const sec = require('./security');

const STAGES = ['new', 'qualified', 'contacted', 'quote_sent', 'follow_up', 'won', 'lost'];
const ROLES = ['superadmin', 'admin', 'operator'];

const assertId = (id) => {
  if (!Number.isInteger(id) || id <= 0) throw new Error('tenantId inválido');
  return id;
};
const json = (v) => (v === undefined || v === null ? null : JSON.stringify(v));

// ---------- Global (solo superadmin) ----------
const tenants = {
  async create({ name, whatsapp = null, domains = [], settings = {} }) {
    const siteKey = sec.publicId(12);
    return db.tx(async (t) => {
      const r = await t.query('INSERT INTO tenants (site_key, name, whatsapp, settings) VALUES (?,?,?,?)', [siteKey, name, whatsapp, json(settings)]);
      for (const d of domains) {
        await t.query('INSERT INTO tenant_domains (tenant_id, domain) VALUES (?,?)', [r.insertId, String(d).toLowerCase()]);
      }
      return { id: r.insertId, siteKey };
    });
  },
  list: () => db.query('SELECT id, site_key, name, status, whatsapp, created_at FROM tenants ORDER BY id'),
  async getBySiteKey(siteKey) {
    const rows = await db.query('SELECT * FROM tenants WHERE site_key = ? LIMIT 1', [String(siteKey)]);
    return rows[0] || null;
  },
  async getById(id) {
    const rows = await db.query('SELECT * FROM tenants WHERE id = ? LIMIT 1', [assertId(id)]);
    return rows[0] || null;
  },
  domains: (tenantId) => db.query('SELECT domain FROM tenant_domains WHERE tenant_id = ?', [assertId(tenantId)]),
};

const globalUsers = {
  async findByEmail(email) {
    const rows = await db.query('SELECT * FROM users WHERE email = ? LIMIT 1', [String(email).toLowerCase()]);
    return rows[0] || null;
  },
  async create({ tenantId = null, email, name, role, password }) {
    if (!ROLES.includes(role)) throw new Error('Rol inválido');
    if (role === 'superadmin' && tenantId) throw new Error('El superadmin no pertenece a una empresa');
    if (role !== 'superadmin' && !tenantId) throw new Error('Un usuario de empresa necesita tenantId');
    const problem = sec.passwordProblem(password);
    if (problem) throw new Error(problem);
    const hash = await sec.hashPassword(password);
    const r = await db.query('INSERT INTO users (tenant_id, email, name, role, password_hash) VALUES (?,?,?,?,?)', [
      tenantId, String(email).toLowerCase().trim(), name, role, hash,
    ]);
    return r.insertId;
  },
  recordFailure: (id) => db.query('UPDATE users SET failed_logins = failed_logins + 1, locked_until = IF(failed_logins >= 5, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE), locked_until) WHERE id = ?', [id]),
  recordSuccess: (id) => db.query('UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = UTC_TIMESTAMP() WHERE id = ?', [id]),
};

const sessions = {
  async create(userId, { ip, userAgent, ttlHours = 12 }) {
    const tok = sec.token();
    const csrf = sec.token().slice(0, 43);
    await db.query(
      'INSERT INTO sessions (user_id, token_hash, csrf_token, ip_hash, user_agent, expires_at) VALUES (?,?,?,?,?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? HOUR))',
      [userId, sec.sha256(tok), csrf, sec.hashIp(ip), String(userAgent || '').slice(0, 255), ttlHours]
    );
    return { token: tok, csrf };
  },
  // Devuelve sesión + usuario activo, o null. Vence a las 12 h absolutas o a las 2 h de inactividad.
  async resolve(tok) {
    if (!tok) return null;
    const rows = await db.query(
      `SELECT s.id AS session_id, s.csrf_token, u.id, u.tenant_id, u.email, u.name, u.role, u.available
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()
          AND s.last_seen_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 HOUR) AND u.is_active = 1 LIMIT 1`,
      [sec.sha256(tok)]
    );
    if (!rows[0]) return null;
    await db.query('UPDATE sessions SET last_seen_at = UTC_TIMESTAMP() WHERE id = ?', [rows[0].session_id]);
    return rows[0];
  },
  destroy: (tok) => db.query('DELETE FROM sessions WHERE token_hash = ?', [sec.sha256(tok)]),
  purgeExpired: () => db.query('DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()'),
};

// ---------- Por empresa ----------
function forTenant(tenantId) {
  const tid = assertId(tenantId);
  return {
    tenantId: tid,

    users: {
      list: () => db.query('SELECT id, email, name, role, is_active, available, last_login_at FROM users WHERE tenant_id = ? ORDER BY id', [tid]),
      create: (u) => globalUsers.create({ ...u, tenantId: tid, role: u.role === 'operator' ? 'operator' : 'admin' }),
      setAvailable: (userId, on) => db.query('UPDATE users SET available = ?, last_seen_at = UTC_TIMESTAMP() WHERE tenant_id = ? AND id = ?', [on ? 1 : 0, tid, userId]),
      heartbeat: (userId) => db.query('UPDATE users SET last_seen_at = UTC_TIMESTAMP() WHERE tenant_id = ? AND id = ?', [tid, userId]),
    },

    leads: {
      async create(l) {
        const pid = sec.publicId();
        const r = await db.query(
          `INSERT INTO leads (tenant_id, public_id, visitor_id, name, company, industry, phone, email, service, need, website, answers, summary)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [tid, pid, l.visitorId ?? null, l.name ?? null, l.company ?? null, l.industry ?? null, l.phone ?? null, l.email ?? null,
            l.service ?? null, l.need ?? null, l.website ?? null, json(l.answers), l.summary ?? null]
        );
        return { id: r.insertId, publicId: pid };
      },
      list({ stage, limit = 50, offset = 0 } = {}) {
        const lim = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
        const off = Math.max(parseInt(offset, 10) || 0, 0);
        if (stage && !STAGES.includes(stage)) throw new Error('Etapa inválida');
        return db.query(
          `SELECT public_id, name, company, phone, email, service, stage, created_at FROM leads
            WHERE tenant_id = ? ${stage ? 'AND stage = ?' : ''} ORDER BY id DESC LIMIT ${lim} OFFSET ${off}`,
          stage ? [tid, stage] : [tid]
        );
      },
      async get(publicId) {
        const rows = await db.query('SELECT * FROM leads WHERE tenant_id = ? AND public_id = ? LIMIT 1', [tid, String(publicId)]);
        return rows[0] || null;
      },
      // Cambia la etapa comercial y deja historial, en una transacción.
      async setStage(publicId, toStage, userId, note = null) {
        if (!STAGES.includes(toStage)) throw new Error('Etapa inválida');
        return db.tx(async (t) => {
          const rows = await t.query('SELECT id, stage FROM leads WHERE tenant_id = ? AND public_id = ? FOR UPDATE', [tid, String(publicId)]);
          if (!rows[0]) return null;
          if (rows[0].stage === toStage) return { changed: false };
          await t.query('UPDATE leads SET stage = ? WHERE id = ? AND tenant_id = ?', [toStage, rows[0].id, tid]);
          await t.query('INSERT INTO stage_history (tenant_id, lead_id, from_stage, to_stage, user_id, note) VALUES (?,?,?,?,?,?)', [
            tid, rows[0].id, rows[0].stage, toStage, userId ?? null, note,
          ]);
          return { changed: true, from: rows[0].stage, to: toStage };
        });
      },
    },

    // ---- Chat del visitante (todo filtrado por tenant_id) ----
    chat: {
      async visitorByToken(token) {
        const rows = await db.query('SELECT * FROM visitors WHERE tenant_id = ? AND token_hash = ? LIMIT 1', [tid, sec.sha256(String(token))]);
        return rows[0] || null;
      },
      async createVisitor({ token, url, referrer, utm, channel, ip, userAgent }) {
        const r = await db.query(
          'INSERT INTO visitors (tenant_id, token_hash, first_url, referrer, utm, channel, ip_hash, user_agent) VALUES (?,?,?,?,?,?,?,?)',
          [tid, sec.sha256(token), url ?? null, referrer ?? null, json(utm), channel ?? null, ip ? sec.hashIp(ip) : null, String(userAgent || '').slice(0, 255)]
        );
        return r.insertId;
      },
      touchVisitor: (id) => db.query('UPDATE visitors SET last_seen_at = UTC_TIMESTAMP() WHERE tenant_id = ? AND id = ?', [tid, id]),

      // Conversación abierta más reciente del visitante (últimas 24 h).
      async openConversation(visitorId) {
        const rows = await db.query(
          `SELECT * FROM conversations WHERE tenant_id = ? AND visitor_id = ? AND closed_at IS NULL
              AND last_activity_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR) ORDER BY id DESC LIMIT 1`,
          [tid, visitorId]
        );
        return rows[0] || null;
      },
      async createConversation({ visitorId, startUrl }) {
        const pid = sec.publicId();
        const r = await db.query('INSERT INTO conversations (tenant_id, public_id, visitor_id, start_url) VALUES (?,?,?,?)', [tid, pid, visitorId, startUrl ?? null]);
        return { id: r.insertId, publicId: pid };
      },
      // La conversación solo se resuelve si pertenece a la empresa Y al visitante que presenta su token.
      async conversationFor(publicId, visitorId) {
        const rows = await db.query('SELECT * FROM conversations WHERE tenant_id = ? AND public_id = ? AND visitor_id = ? LIMIT 1', [tid, String(publicId), visitorId]);
        return rows[0] || null;
      },
      setConversation(id, fields) {
        const allowed = ['lead_id', 'attention_status', 'handler', 'human_requested_at', 'closed_at', 'assigned_user_id', 'taken_at'];
        const keys = Object.keys(fields).filter((k) => allowed.includes(k));
        if (!keys.length) return Promise.resolve();
        return db.query(
          `UPDATE conversations SET ${keys.map((k) => `${k} = ?`).join(', ')}, last_activity_at = UTC_TIMESTAMP() WHERE tenant_id = ? AND id = ?`,
          [...keys.map((k) => fields[k]), tid, id]
        );
      },
      async addMessage(conversationId, sender, body, meta = null, userId = null) {
        const r = await db.query('INSERT INTO messages (tenant_id, conversation_id, sender, body, meta, user_id) VALUES (?,?,?,?,?,?)', [
          tid, conversationId, sender, String(body).slice(0, 4000), json(meta), userId,
        ]);
        return r.insertId;
      },
      // Vista del visitante: sin notas internas. Incluye el nombre del operador que escribió.
      messages: (conversationId, afterId = 0) =>
        db.query(
          `SELECT m.id, m.sender, m.body, m.meta, m.created_at, u.name AS user_name FROM messages m LEFT JOIN users u ON u.id = m.user_id
            WHERE m.tenant_id = ? AND m.conversation_id = ? AND m.id > ? AND m.sender <> 'note' ORDER BY m.id LIMIT 300`,
          [tid, conversationId, afterId]
        ),
      // Vista del operador: todo el historial.
      messagesForOperator: (conversationId, afterId = 0) =>
        db.query(
          `SELECT m.id, m.sender, m.body, m.meta, m.created_at, u.name AS user_name FROM messages m LEFT JOIN users u ON u.id = m.user_id
            WHERE m.tenant_id = ? AND m.conversation_id = ? AND m.id > ? ORDER BY m.id LIMIT 500`,
          [tid, conversationId, afterId]
        ),
      async conversationByPublic(publicId) {
        const rows = await db.query(
          `SELECT c.*, au.name AS assigned_name FROM conversations c LEFT JOIN users au ON au.id = c.assigned_user_id
            WHERE c.tenant_id = ? AND c.public_id = ? LIMIT 1`,
          [tid, String(publicId)]
        );
        return rows[0] || null;
      },
      async listConversations({ filter = 'open', userId = null } = {}) {
        const where = { open: 'c.closed_at IS NULL', pending: "c.closed_at IS NULL AND c.attention_status = 'pending_operator'", mine: 'c.closed_at IS NULL AND c.assigned_user_id = ?', closed: 'c.closed_at IS NOT NULL' }[filter] || 'c.closed_at IS NULL';
        return db.query(
          `SELECT c.public_id, c.attention_status, c.handler, c.assigned_user_id, au.name AS assigned_name, c.unread_operator, c.human_requested_at,
                  c.last_activity_at, c.started_at, c.closed_at, l.public_id AS lead_public_id, l.name AS lead_name, l.summary, l.need,
                  (SELECT m.body FROM messages m WHERE m.conversation_id = c.id AND m.sender <> 'note' ORDER BY m.id DESC LIMIT 1) AS last_message
             FROM conversations c LEFT JOIN leads l ON l.id = c.lead_id LEFT JOIN users au ON au.id = c.assigned_user_id
            WHERE c.tenant_id = ? AND ${where}
            ORDER BY (c.attention_status = 'pending_operator') DESC, c.last_activity_at DESC LIMIT 100`,
          where.includes('?') ? [tid, userId] : [tid]
        );
      },
      // Toma la conversación solo si está libre o ya es del mismo operador (evita que dos pisen la misma).
      async take(conversationId, userId, force = false) {
        const r = await db.query(
          `UPDATE conversations SET assigned_user_id = ?, handler = 'human', attention_status = 'human_active', taken_at = COALESCE(taken_at, UTC_TIMESTAMP()), last_activity_at = UTC_TIMESTAMP()
            WHERE tenant_id = ? AND id = ? AND closed_at IS NULL AND (assigned_user_id IS NULL OR assigned_user_id = ? OR ?
                   OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id = conversations.assigned_user_id AND u.tenant_id = ?))`,
          [userId, tid, conversationId, userId, force ? 1 : 0, tid]
        );
        return r.affectedRows === 1;
      },
      release: (conversationId) =>
        db.query("UPDATE conversations SET assigned_user_id = NULL, handler = 'bot', attention_status = 'auto', last_activity_at = UTC_TIMESTAMP() WHERE tenant_id = ? AND id = ? AND closed_at IS NULL", [tid, conversationId]),
      close: (conversationId) =>
        db.query("UPDATE conversations SET closed_at = UTC_TIMESTAMP(), attention_status = 'closed', last_activity_at = UTC_TIMESTAMP() WHERE tenant_id = ? AND id = ? AND closed_at IS NULL", [tid, conversationId]),
      bumpUnreadOperator: (conversationId) => db.query('UPDATE conversations SET unread_operator = unread_operator + 1 WHERE tenant_id = ? AND id = ?', [tid, conversationId]),
      clearUnreadOperator: (conversationId) => db.query('UPDATE conversations SET unread_operator = 0 WHERE tenant_id = ? AND id = ? AND unread_operator > 0', [tid, conversationId]),
      markFirstHumanReply: (conversationId) => db.query('UPDATE conversations SET first_human_reply_at = COALESCE(first_human_reply_at, UTC_TIMESTAMP()) WHERE tenant_id = ? AND id = ?', [tid, conversationId]),
      async hasEvent(conversationId, type) {
        const rows = await db.query('SELECT 1 AS x FROM events WHERE tenant_id = ? AND conversation_id = ? AND type = ? LIMIT 1', [tid, conversationId, type]);
        return rows.length > 0;
      },
      // Aviso interno sin duplicados (dedupe_key único por empresa). Devuelve true si es nuevo.
      async notify(type, conversationId, payload, dedupeKey) {
        const r = await db.query('INSERT IGNORE INTO notifications (tenant_id, type, conversation_id, payload, dedupe_key) VALUES (?,?,?,?,?)', [tid, type, conversationId ?? null, json(payload), dedupeKey]);
        return r.affectedRows === 1;
      },
      async lastOperatorMessageId(conversationId) {
        const rows = await db.query("SELECT COALESCE(MAX(id), 0) AS id FROM messages WHERE tenant_id = ? AND conversation_id = ? AND sender = 'operator'", [tid, conversationId]);
        return Number(rows[0].id);
      },
      async messageCount(conversationId) {
        const rows = await db.query('SELECT COUNT(*) AS n FROM messages WHERE tenant_id = ? AND conversation_id = ?', [tid, conversationId]);
        return Number(rows[0].n);
      },
      async lead(id) {
        const rows = await db.query('SELECT * FROM leads WHERE tenant_id = ? AND id = ? LIMIT 1', [tid, id]);
        return rows[0] || null;
      },
      updateLead: (id, f) =>
        db.query('UPDATE leads SET need = ?, industry = ?, service = ?, answers = ?, summary = ? WHERE tenant_id = ? AND id = ?', [
          f.need ?? null, f.industry ?? null, f.service ?? null, json(f.answers), f.summary ?? null, tid, id,
        ]),
      async createHandoff({ conversationId, leadId, summary, messageText }) {
        const r = await db.query('INSERT INTO whatsapp_handoffs (tenant_id, conversation_id, lead_id, summary, message_text) VALUES (?,?,?,?,?)', [
          tid, conversationId, leadId ?? null, summary ?? null, messageText ?? null,
        ]);
        return r.insertId;
      },
      // Registra el clic (nunca lo cuenta como contacto concretado).
      markWhatsappClick: (conversationId) =>
        db.query(
          'UPDATE whatsapp_handoffs SET clicked_at = COALESCE(clicked_at, UTC_TIMESTAMP()) WHERE tenant_id = ? AND conversation_id = ? ORDER BY id DESC LIMIT 1',
          [tid, conversationId]
        ),
      addEvent: (conversationId, type, meta = null) =>
        db.query('INSERT INTO events (tenant_id, conversation_id, type, meta) VALUES (?,?,?,?)', [tid, conversationId ?? null, type, json(meta)]),
      async operatorsAvailable() {
        const rows = await db.query("SELECT COUNT(*) AS n FROM users WHERE tenant_id = ? AND is_active = 1 AND available = 1 AND last_seen_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 90 SECOND) AND role IN ('admin','operator')", [tid]);
        return Number(rows[0].n);
      },
    },

    audit: (userId, action, { entity = null, entityId = null, meta = null, ip = null } = {}) =>
      db.query('INSERT INTO audit_log (tenant_id, user_id, action, entity, entity_id, meta, ip_hash) VALUES (?,?,?,?,?,?,?)', [
        tid, userId ?? null, action, entity, entityId === null ? null : String(entityId), json(meta), ip ? sec.hashIp(ip) : null,
      ]),
  };
}

const auditGlobal = (userId, action, { entity = null, entityId = null, meta = null, ip = null } = {}) =>
  db.query('INSERT INTO audit_log (tenant_id, user_id, action, entity, entity_id, meta, ip_hash) VALUES (NULL,?,?,?,?,?,?)', [
    userId ?? null, action, entity, entityId === null ? null : String(entityId), json(meta), ip ? sec.hashIp(ip) : null,
  ]);

module.exports = { forTenant, tenants, globalUsers, sessions, auditGlobal, STAGES, ROLES };
