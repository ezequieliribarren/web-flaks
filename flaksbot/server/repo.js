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
      `SELECT s.id AS session_id, s.csrf_token, u.id, u.tenant_id, u.email, u.name, u.role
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
      list: () => db.query('SELECT id, email, name, role, is_active, last_login_at FROM users WHERE tenant_id = ? ORDER BY id', [tid]),
      create: (u) => globalUsers.create({ ...u, tenantId: tid, role: u.role === 'operator' ? 'operator' : 'admin' }),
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
      // Prospecto que deja el widget (nombre, rubro y WhatsApp). Si el mismo número ya escribió en las últimas 24 h,
      // se actualiza ese registro en lugar de crear un duplicado.
      async capture({ name, industry, phone, answers, consentText }) {
        const dup = await db.query(
          'SELECT id, public_id FROM leads WHERE tenant_id = ? AND phone = ? AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR) ORDER BY id DESC LIMIT 1',
          [tid, phone]
        );
        if (dup[0]) {
          await db.query('UPDATE leads SET name = ?, industry = ?, answers = ? WHERE tenant_id = ? AND id = ?', [name, industry, json(answers), tid, dup[0].id]);
          return { id: dup[0].id, publicId: dup[0].public_id, duplicate: true };
        }
        const pid = sec.publicId();
        const r = await db.query(
          'INSERT INTO leads (tenant_id, public_id, name, industry, phone, answers, consent_at, consent_text) VALUES (?,?,?,?,?,?,UTC_TIMESTAMP(),?)',
          [tid, pid, name, industry, phone, json(answers), consentText ?? null]
        );
        return { id: r.insertId, publicId: pid, duplicate: false };
      },
      // stage: 'new' = por contactar, 'contacted' = ya contactado; sin stage = todos.
      list({ stage, limit = 100, offset = 0 } = {}) {
        const lim = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 500);
        const off = Math.max(parseInt(offset, 10) || 0, 0);
        if (stage && !STAGES.includes(stage)) throw new Error('Etapa inválida');
        return db.query(
          `SELECT public_id, name, industry, phone, stage, answers, created_at FROM leads
            WHERE tenant_id = ? ${stage ? 'AND stage = ?' : ''} ORDER BY id DESC LIMIT ${lim} OFFSET ${off}`,
          stage ? [tid, stage] : [tid]
        );
      },
      // Métricas anónimas (sin nombre, teléfono, IP ni cookie): solo tipo de evento, origen, página y dispositivo.
      async stats(days = 30) {
        const since = 'DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY)';
        const ev = await db.query(
          `SELECT COALESCE(JSON_UNQUOTE(JSON_EXTRACT(meta, '$.source')), 'float') AS source, type, COUNT(*) AS n
             FROM events WHERE tenant_id = ? AND type IN ('open','start') AND created_at > ${since} GROUP BY source, type`,
          [tid, days]
        );
        const ld = await db.query(
          `SELECT COALESCE(JSON_UNQUOTE(JSON_EXTRACT(answers, '$.source')), 'float') AS source, COUNT(*) AS n
             FROM leads WHERE tenant_id = ? AND created_at > ${since} GROUP BY source`,
          [tid, days]
        );
        const out = { days, float: { open: 0, start: 0, leads: 0 }, promo: { open: 0, start: 0, leads: 0 } };
        for (const r of ev) if (out[r.source]) out[r.source][r.type] = Number(r.n);
        for (const r of ld) if (out[r.source]) out[r.source].leads = Number(r.n);
        return out;
      },
      async count() {
        const rows = await db.query("SELECT SUM(stage = 'new') AS pending, COUNT(*) AS total FROM leads WHERE tenant_id = ?", [tid]);
        return { pending: Number(rows[0].pending || 0), total: Number(rows[0].total || 0) };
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

    events: {
      add: (type, meta = null) => db.query('INSERT INTO events (tenant_id, type, meta) VALUES (?,?,?)', [tid, type, json(meta)]),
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
