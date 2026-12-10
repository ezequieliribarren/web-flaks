// Fase 2: base de datos, autenticación, roles y aislamiento entre empresas.
// Corre contra una base de pruebas (FLAKSBOT_DB_NAME se fuerza a flaksbot_test): nunca toca la de desarrollo.
require('dotenv').config();
process.env.FLAKSBOT_DB_NAME = 'flaksbot_test';
process.env.NODE_ENV = 'test';
process.env.FLAKSBOT_LOGIN_LIMIT = '1000';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mysql = require('mysql2/promise');

const db = require('../db/pool');
const { migrate } = require('../db/migrate');
const repo = require('../server/repo');
const sec = require('../server/security');

let server;
let base;
const PW = 'una-clave-larga-de-prueba-1';

const cfg = () => ({
  host: process.env.FLAKSBOT_DB_HOST, port: Number(process.env.FLAKSBOT_DB_PORT) || 3306,
  user: process.env.FLAKSBOT_DB_USER, password: process.env.FLAKSBOT_DB_PASS || '', database: 'flaksbot_test',
});

async function resetDatabase() {
  const c = await mysql.createConnection(cfg());
  await c.query('SET FOREIGN_KEY_CHECKS = 0');
  const [tables] = await c.query('SHOW TABLES');
  for (const row of tables) await c.query(`DROP TABLE IF EXISTS \`${Object.values(row)[0]}\``);
  await c.query('SET FOREIGN_KEY_CHECKS = 1');
  await c.end();
}

async function api(method, path, { body, cookie, csrf, headers = {} } = {}) {
  const res = await fetch(base + '/flaksbot/api/admin' + path, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
      ...(csrf ? { 'x-csrf-token': csrf } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* no es JSON */ }
  const setCookie = res.headers.get('set-cookie');
  return { status: res.status, json, setCookie, cookie: setCookie ? setCookie.split(';')[0] : null };
}

async function login(email, password = PW) {
  const r = await api('POST', '/login', { body: { email, password } });
  return { ...r, csrf: r.json?.csrf };
}

const ctx = {};

before(async () => {
  await resetDatabase();
  await migrate({ log: () => {} });
  const app = express();
  app.use(require('../server')());
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;

  // Dos empresas con datos propios.
  ctx.A = await repo.tenants.create({ name: 'Empresa A', domains: ['a.test'] });
  ctx.B = await repo.tenants.create({ name: 'Empresa B', domains: ['b.test'] });
  await repo.globalUsers.create({ email: 'super@flaks.test', name: 'Super', role: 'superadmin', password: PW });
  await repo.globalUsers.create({ tenantId: ctx.A.id, email: 'admin@a.test', name: 'Admin A', role: 'admin', password: PW });
  await repo.globalUsers.create({ tenantId: ctx.A.id, email: 'op@a.test', name: 'Operador A', role: 'operator', password: PW });
  await repo.globalUsers.create({ tenantId: ctx.B.id, email: 'admin@b.test', name: 'Admin B', role: 'admin', password: PW });
  ctx.leadA = await repo.forTenant(ctx.A.id).leads.create({ name: 'Lead de A', company: 'Alfa' });
  ctx.leadB = await repo.forTenant(ctx.B.id).leads.create({ name: 'Lead de B', company: 'Beta' });
});

after(async () => {
  await new Promise((r) => server.close(r));
  await db.close();
});

test('las migraciones son idempotentes y crean el esquema', async () => {
  assert.deepEqual(await migrate({ log: () => {} }), []);
  const rows = await db.query('SHOW TABLES');
  const names = rows.map((r) => Object.values(r)[0]);
  for (const t of ['tenants', 'users', 'sessions', 'leads', 'conversations', 'messages', 'whatsapp_handoffs', 'stage_history', 'audit_log'])
    assert.ok(names.includes(t), `falta la tabla ${t}`);
});

test('contraseñas: scrypt, política mínima y verificación', async () => {
  const h = await sec.hashPassword(PW);
  assert.match(h, /^scrypt\$/);
  assert.ok(!h.includes(PW));
  assert.equal(await sec.verifyPassword(PW, h), true);
  assert.equal(await sec.verifyPassword('otra-clave-distinta', h), false);
  assert.ok(sec.passwordProblem('corta'));
  assert.equal(sec.passwordProblem(PW), null);
});

test('login correcto: cookie HttpOnly + SameSite y token CSRF', async () => {
  const r = await login('admin@a.test');
  assert.equal(r.status, 200);
  assert.match(r.setCookie, /HttpOnly/);
  assert.match(r.setCookie, /SameSite=Lax/);
  assert.ok(r.csrf && r.csrf.length >= 40);
  assert.equal(r.json.user.role, 'admin');
  assert.equal(r.json.user.password_hash, undefined);
});

test('login incorrecto: mismo mensaje con email inexistente o clave errada', async () => {
  const a = await login('admin@a.test', 'clave-equivocada-123');
  const b = await login('no-existe@a.test', 'clave-equivocada-123');
  assert.equal(a.status, 401);
  assert.equal(b.status, 401);
  assert.equal(a.json.error, b.json.error);
});

test('bloqueo tras 5 intentos fallidos (aun con la clave correcta)', async () => {
  await repo.globalUsers.create({ tenantId: ctx.A.id, email: 'bloqueo@a.test', name: 'Bloqueo', role: 'operator', password: PW });
  for (let i = 0; i < 5; i++) assert.equal((await login('bloqueo@a.test', 'mala-clave-numero-' + i)).status, 401);
  assert.equal((await login('bloqueo@a.test')).status, 429);
});

test('sin sesión no hay acceso; después de salir la sesión deja de servir', async () => {
  assert.equal((await api('GET', '/leads')).status, 401);
  const s = await login('admin@a.test');
  assert.equal((await api('GET', '/leads', { cookie: s.cookie })).status, 200);
  assert.equal((await api('POST', '/logout', { cookie: s.cookie, csrf: s.csrf })).status, 200);
  assert.equal((await api('GET', '/leads', { cookie: s.cookie })).status, 401);
});

test('la sesión inactiva más de 2 h vence', async () => {
  const s = await login('op@a.test');
  await db.query("UPDATE sessions SET last_seen_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 3 HOUR) WHERE token_hash = ?", [sec.sha256(decodeURIComponent(s.cookie.split('=')[1]))]);
  assert.equal((await api('GET', '/me', { cookie: s.cookie })).status, 401);
});

test('CSRF: sin token la modificación se rechaza', async () => {
  const s = await login('admin@a.test');
  const url = `/leads/${ctx.leadA.publicId}/stage`;
  assert.equal((await api('POST', url, { cookie: s.cookie, body: { stage: 'qualified' } })).status, 403);
  assert.equal((await api('POST', url, { cookie: s.cookie, csrf: 'token-falso', body: { stage: 'qualified' } })).status, 403);
  const ok = await api('POST', url, { cookie: s.cookie, csrf: s.csrf, body: { stage: 'qualified', note: 'llamó' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.changed, true);
  const hist = await db.query('SELECT from_stage, to_stage FROM stage_history WHERE tenant_id = ?', [ctx.A.id]);
  assert.deepEqual(hist.map((h) => [h.from_stage, h.to_stage]), [['new', 'qualified']]);
});

test('roles: el operador no administra usuarios ni empresas; el admin tampoco crea empresas', async () => {
  const op = await login('op@a.test');
  assert.equal((await api('GET', '/users', { cookie: op.cookie })).status, 403);
  assert.equal((await api('POST', '/users', { cookie: op.cookie, csrf: op.csrf, body: { email: 'x@a.test', name: 'X', password: PW } })).status, 403);
  const ad = await login('admin@a.test');
  assert.equal((await api('GET', '/tenants', { cookie: ad.cookie })).status, 403);
  assert.equal((await api('POST', '/tenants', { cookie: ad.cookie, csrf: ad.csrf, body: { name: 'Pirata' } })).status, 403);
  // El admin sí crea operadores, con contraseña válida y sin poder crear superadmins.
  assert.equal((await api('POST', '/users', { cookie: ad.cookie, csrf: ad.csrf, body: { email: 'nuevo@a.test', name: 'Nuevo', password: 'corta' } })).status, 400);
  const created = await api('POST', '/users', { cookie: ad.cookie, csrf: ad.csrf, body: { email: 'nuevo@a.test', name: 'Nuevo', role: 'superadmin', password: PW } });
  assert.equal(created.status, 201);
  const row = (await db.query('SELECT role, tenant_id FROM users WHERE email = ?', ['nuevo@a.test']))[0];
  assert.equal(row.role, 'operator');
  assert.equal(Number(row.tenant_id), ctx.A.id);
});

test('AISLAMIENTO: cada empresa ve solo sus prospectos y usuarios', async () => {
  const a = await login('admin@a.test');
  const b = await login('admin@b.test');
  const la = (await api('GET', '/leads', { cookie: a.cookie })).json.leads;
  const lb = (await api('GET', '/leads', { cookie: b.cookie })).json.leads;
  assert.deepEqual(la.map((l) => l.name), ['Lead de A']);
  assert.deepEqual(lb.map((l) => l.name), ['Lead de B']);
  const ua = (await api('GET', '/users', { cookie: a.cookie })).json.users.map((u) => u.email);
  assert.ok(ua.every((e) => e.endsWith('@a.test')), 'A no debe ver usuarios de B');
});

test('AISLAMIENTO: no se puede leer ni modificar el prospecto de otra empresa', async () => {
  const a = await login('admin@a.test');
  assert.equal((await api('GET', `/leads/${ctx.leadB.publicId}`, { cookie: a.cookie })).status, 404);
  const r = await api('POST', `/leads/${ctx.leadB.publicId}/stage`, { cookie: a.cookie, csrf: a.csrf, body: { stage: 'won' } });
  assert.equal(r.status, 404);
  const b = (await db.query('SELECT stage FROM leads WHERE id = ?', [ctx.leadB.id]))[0];
  assert.equal(b.stage, 'new');
});

test('AISLAMIENTO: un admin no puede saltar de empresa con X-Tenant-Id', async () => {
  const a = await login('admin@a.test');
  const r = await api('GET', '/leads', { cookie: a.cookie, headers: { 'x-tenant-id': String(ctx.B.id) } });
  assert.deepEqual(r.json.leads.map((l) => l.name), ['Lead de A']);
});

test('superadmin: debe indicar la empresa y entonces ve solo esa', async () => {
  const s = await login('super@flaks.test');
  assert.equal((await api('GET', '/leads', { cookie: s.cookie })).status, 400);
  const r = await api('GET', '/leads', { cookie: s.cookie, headers: { 'x-tenant-id': String(ctx.B.id) } });
  assert.deepEqual(r.json.leads.map((l) => l.name), ['Lead de B']);
  const t = await api('GET', '/tenants', { cookie: s.cookie });
  assert.equal(t.json.tenants.length, 2);
});

test('superadmin crea empresas con dominios; un dominio no puede repetirse', async () => {
  const s = await login('super@flaks.test');
  const ok = await api('POST', '/tenants', { cookie: s.cookie, csrf: s.csrf, body: { name: 'Cliente C', domains: ['c.test'], whatsapp: '+54 9 11 1111-2222' } });
  assert.equal(ok.status, 201);
  assert.equal(ok.json.siteKey.length, 24);
  const dup = await api('POST', '/tenants', { cookie: s.cookie, csrf: s.csrf, body: { name: 'Otro', domains: ['c.test'] } });
  assert.equal(dup.status, 409);
});

test('inyección SQL: filtros y ids maliciosos no devuelven datos ni rompen', async () => {
  const a = await login('admin@a.test');
  assert.equal((await api('GET', "/leads?stage=' OR 1=1 --", { cookie: a.cookie })).status, 400);
  assert.equal((await api('GET', "/leads/' OR '1'='1", { cookie: a.cookie })).status, 404);
  const r = await api('GET', '/leads?limit=1;DROP TABLE leads&offset=abc', { cookie: a.cookie });
  assert.equal(r.status, 200);
  assert.equal((await db.query('SELECT COUNT(*) AS n FROM leads'))[0].n > 0, true);
});

test('la capa de datos rechaza un tenantId inválido', () => {
  for (const bad of [0, -1, '1', null, undefined, 1.5, NaN]) assert.throws(() => repo.forTenant(bad), /tenantId/);
});

test('las acciones quedan en el registro de auditoría, sin IP en claro', async () => {
  const rows = await db.query("SELECT action, ip_hash FROM audit_log WHERE tenant_id = ? AND action IN ('login','lead_stage','user_created')", [ctx.A.id]);
  const actions = new Set(rows.map((r) => r.action));
  assert.ok(actions.has('login') && actions.has('lead_stage') && actions.has('user_created'));
  assert.ok(rows.every((r) => !r.ip_hash || /^[0-9a-f]{64}$/.test(r.ip_hash)));
});

test('los errores internos no filtran detalles', async () => {
  const r = await fetch(base + '/flaksbot/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{malformado' });
  assert.equal(r.status, 400);
  assert.deepEqual(await r.json(), { ok: false, error: 'JSON inválido.' });
});
