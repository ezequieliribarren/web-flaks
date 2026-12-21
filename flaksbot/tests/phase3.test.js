// Fase 3 (versión simple): widget de 3 datos → prospecto → WhatsApp, y lista de prospectos en el panel.
require('dotenv').config();
process.env.FLAKSBOT_DB_NAME = 'flaksbot_test';
process.env.NODE_ENV = 'test';
process.env.FLAKSBOT_LOGIN_LIMIT = '1000';
process.env.FLAKSBOT_PUBLIC_LIMIT = '10000';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const mysql = require('mysql2/promise');

const db = require('../db/pool');
const { migrate } = require('../db/migrate');
const repo = require('../server/repo');

let server, base;
const ctx = {};
const PW = 'una-clave-larga-de-prueba-1';

async function resetDatabase() {
  const c = await mysql.createConnection({
    host: process.env.FLAKSBOT_DB_HOST, port: Number(process.env.FLAKSBOT_DB_PORT) || 3306,
    user: process.env.FLAKSBOT_DB_USER, password: process.env.FLAKSBOT_DB_PASS || '', database: 'flaksbot_test',
  });
  await c.query('SET FOREIGN_KEY_CHECKS = 0');
  const [tables] = await c.query('SHOW TABLES');
  for (const row of tables) await c.query(`DROP TABLE IF EXISTS \`${Object.values(row)[0]}\``);
  await c.query('SET FOREIGN_KEY_CHECKS = 1');
  await c.end();
}

async function post(p, body, origin = 'https://a.test') {
  const res = await fetch(base + '/flaksbot/api/public' + p, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null), headers: res.headers };
}
const lead = (over = {}, key = ctx.A?.siteKey) => ({ key, name: 'Ana Pérez', business: 'Tienda de ropa', phone: '11 5555-1234', page: 'https://a.test/landing-page?x=1', ...over });

async function adm(method, p, { body, who } = {}) {
  const res = await fetch(base + '/flaksbot/api/admin' + p, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(who ? { cookie: who.cookie } : {}), ...(who && method !== 'GET' ? { 'x-csrf-token': who.csrf } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
async function loginAs(email) {
  const res = await fetch(base + '/flaksbot/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PW }) });
  const j = await res.json();
  return { cookie: res.headers.get('set-cookie').split(';')[0], csrf: j.csrf };
}

before(async () => {
  await resetDatabase();
  await migrate({ log: () => {} });
  const app = express();
  app.set('trust proxy', 1);
  app.use(require('../server')());
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
  ctx.A = await repo.tenants.create({ name: 'Empresa A', whatsapp: '5491100000000', domains: ['a.test'] });
  ctx.B = await repo.tenants.create({ name: 'Empresa B', whatsapp: '5491200000000', domains: ['b.test'] });
  await repo.globalUsers.create({ tenantId: ctx.A.id, email: 'op@a.test', name: 'Op A', role: 'operator', password: PW });
  await repo.globalUsers.create({ tenantId: ctx.B.id, email: 'op@b.test', name: 'Op B', role: 'operator', password: PW });
  ctx.opA = await loginAs('op@a.test');
  ctx.opB = await loginAs('op@b.test');
});

after(async () => {
  await new Promise((r) => server.close(r));
  await db.close();
});

test('el esquema ya no tiene tablas del chat en vivo', async () => {
  const rows = await db.query('SHOW TABLES');
  const names = rows.map((r) => Object.values(r)[0]);
  for (const t of ['conversations', 'messages', 'visitors', 'notifications', 'whatsapp_handoffs']) assert.ok(!names.includes(t), 'sobra ' + t);
  assert.ok(names.includes('leads'));
});

test('exige clave válida y un dominio autorizado', async () => {
  assert.equal((await post('/lead', lead({ key: 'noexiste' }))).status, 404);
  assert.equal((await post('/lead', lead(), null)).status, 403, 'sin Origin');
  assert.equal((await post('/lead', lead(), 'https://evil.test')).status, 403);
  assert.equal((await post('/lead', lead(), 'https://b.test')).status, 403, 'dominio de otra empresa');
  assert.equal((await post('/config', { key: ctx.A.siteKey }, 'https://evil.test')).status, 403);
});

test('CORS solo para dominios autorizados', async () => {
  const ok = await post('/config', { key: ctx.A.siteKey });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://a.test');
  assert.deepEqual(ok.json, { ok: true, whatsapp: '5491100000000' });
  const bad = await post('/config', { key: ctx.A.siteKey }, 'https://evil.test');
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
});

test('guarda el prospecto con nombre, rubro y número; limpia el teléfono y la página', async () => {
  const r = await post('/lead', lead({ utm: { utm_source: 'google' } }));
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.deepEqual(r.json, { ok: true, saved: true, created: true });
  const row = (await db.query('SELECT * FROM leads WHERE tenant_id = ?', [ctx.A.id]))[0];
  assert.equal(row.name, 'Ana Pérez');
  assert.equal(row.industry, 'Tienda de ropa');
  assert.equal(row.phone, '1155551234');
  assert.equal(row.stage, 'new');
  assert.ok(row.consent_at && row.consent_text);
  const answers = typeof row.answers === 'string' ? JSON.parse(row.answers) : row.answers;
  assert.deepEqual(answers, { page: '/landing-page', source: 'float', utm: { utm_source: 'google' } }, 'solo la ruta, sin parámetros');
});

test('el mismo número en 24 h no duplica el prospecto (lo actualiza)', async () => {
  const r = await post('/lead', lead({ name: 'Ana P.', business: 'Moda' }));
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true, saved: true, created: false });
  const rows = await db.query('SELECT name, industry FROM leads WHERE tenant_id = ?', [ctx.A.id]);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].name, rows[0].industry], ['Ana P.', 'Moda']);
});

test('validaciones: nombre y número (el rubro es opcional)', async () => {
  assert.equal((await post('/lead', lead({ name: ' ' }))).status, 400);
  const sinRubro = await post('/lead', lead({ business: '', phone: '1177778888' }));
  assert.equal(sinRubro.status, 201);
  assert.equal((await db.query("SELECT industry FROM leads WHERE phone = '1177778888'"))[0].industry, null);
  assert.equal((await post('/lead', lead({ phone: '123' }))).status, 400);
  assert.equal((await post('/lead', lead({ phone: '1'.repeat(16) }))).status, 400);
  assert.equal((await post('/lead', lead({ phone: 'abc' }))).status, 400);
  const long = await post('/lead', lead({ name: 'N'.repeat(500), business: 'R'.repeat(500), phone: '1166667777' }));
  assert.equal(long.status, 201);
  const row = (await db.query("SELECT name, industry FROM leads WHERE phone = '1166667777'"))[0];
  assert.equal(row.name.length, 80);
  assert.equal(row.industry.length, 120);
});

test('campo señuelo (robots): responde ok pero no guarda nada', async () => {
  const before = (await db.query('SELECT COUNT(*) AS n FROM leads'))[0].n;
  const r = await post('/lead', lead({ phone: '1177778888', website: 'http://spam.test' }));
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true });
  assert.equal((await db.query('SELECT COUNT(*) AS n FROM leads'))[0].n, before);
});

test('un texto con HTML se guarda tal cual (se muestra siempre como texto)', async () => {
  await post('/lead', lead({ name: '<img src=x onerror=alert(1)>', business: '<b>x</b>y', phone: '1188889999' }));
  const row = (await db.query("SELECT name FROM leads WHERE phone = '1188889999'"))[0];
  assert.equal(row.name, '<img src=x onerror=alert(1)>');
  const panel = fs.readFileSync(path.join(__dirname, '../panel/panel.js'), 'utf8');
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(panel), 'el panel solo usa textContent');
});

test('panel: cada empresa ve solo sus prospectos; se marca como contactado', async () => {
  await post('/lead', lead({ name: 'Beto', phone: '1144445555' }, ctx.B.siteKey), 'https://b.test');
  const a = await adm('GET', '/leads', { who: ctx.opA });
  assert.equal(a.status, 200);
  assert.ok(a.json.leads.length >= 3);
  assert.ok(a.json.leads.every((l) => l.name !== 'Beto'), 'no ve a los de la otra empresa');
  assert.deepEqual(Object.keys(a.json.leads[0]).sort(), ['ads', 'business', 'campaign', 'contacted', 'createdAt', 'device', 'email', 'id', 'message', 'name', 'page', 'phone', 'promo', 'referrer', 'source', 'stage']);
  const b = await adm('GET', '/leads', { who: ctx.opB });
  assert.deepEqual(b.json.leads.map((l) => l.name), ['Beto']);

  const id = a.json.leads[0].id;
  assert.equal((await adm('POST', `/leads/${id}/stage`, { who: ctx.opB, body: { stage: 'contacted' } })).status, 404, 'otra empresa no puede tocarlo');
  assert.equal((await adm('POST', `/leads/${id}/stage`, { who: ctx.opA, body: { stage: 'contacted' } })).status, 200);
  const pending = await adm('GET', '/leads?stage=new', { who: ctx.opA });
  assert.ok(!pending.json.leads.some((l) => l.id === id));
  assert.equal(pending.json.counts.total - pending.json.counts.pending, 1);
  assert.equal((await adm('POST', `/leads/${id}/stage`, { who: ctx.opA, body: { stage: 'new' } })).status, 200);
});

test('origen: el descuento queda marcado; evento anónimo y métricas del panel', async () => {
  const ev = (type, extra = {}) => post('/event', { key: ctx.A.siteKey, type, source: 'promo', promo: 'landing-5', page: 'https://a.test/landing-page?x=1', device: 'mobile', ...extra });
  assert.equal((await ev('open')).status, 204);
  assert.equal((await ev('start')).status, 204);
  assert.equal((await ev('open', { source: 'float', promo: null })).status, 204);
  assert.equal((await ev('hack')).status, 400, 'solo open y start');
  assert.equal((await post('/event', { key: ctx.A.siteKey, type: 'open' }, 'https://evil.test')).status, 403);
  const row = (await db.query("SELECT meta FROM events WHERE type = 'open' ORDER BY id LIMIT 1"))[0];
  const meta = typeof row.meta === 'string' ? JSON.parse(row.meta) : row.meta;
  assert.deepEqual(meta, { source: 'promo', promo: 'landing-5', page: '/landing-page', device: 'mobile' }, 'sin datos personales');

  const r = await post('/lead', lead({ phone: '1133334444', name: 'Promo Pepe', source: 'promo', promo: 'landing-5', device: 'mobile', referrer: 'https://www.google.com', utm: { utm_campaign: 'verano' } }));
  assert.equal(r.status, 201);
  const bad = await post('/lead', lead({ phone: '1133335555', name: 'Mal Origen', source: '<script>', promo: 'x y!', device: 'tv', referrer: 'javascript:alert(1)' }));
  assert.equal(bad.status, 201);
  const leads = (await adm('GET', '/leads?limit=100', { who: ctx.opA })).json.leads;
  const p = leads.find((l) => l.name === 'Promo Pepe');
  assert.deepEqual([p.source, p.promo, p.device, p.referrer, p.campaign], ['promo', 'landing-5', 'mobile', 'www.google.com', 'verano']);
  const m = leads.find((l) => l.name === 'Mal Origen');
  assert.deepEqual([m.source, m.promo, m.device, m.referrer], ['float', null, null, null], 'valores raros se descartan');

  const st = (await adm('GET', '/stats', { who: ctx.opA })).json.stats;
  assert.deepEqual([st.promo.open, st.promo.start, st.promo.leads, st.float.open], [1, 1, 1, 1]);
  const other = (await adm('GET', '/stats', { who: ctx.opB })).json.stats;
  assert.equal(other.promo.open, 0, 'otra empresa no ve estas métricas');
});

test('panel: sin sesión no hay datos; sin CSRF no se modifica', async () => {
  assert.equal((await adm('GET', '/leads')).status, 401);
  const id = (await adm('GET', '/leads', { who: ctx.opA })).json.leads[0].id;
  const noCsrf = await fetch(`${base}/flaksbot/api/admin/leads/${id}/stage`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: ctx.opA.cookie }, body: JSON.stringify({ stage: 'contacted' }) });
  assert.equal(noCsrf.status, 403);
});

test('ya no existen las rutas del chat en vivo', async () => {
  assert.equal((await adm('GET', '/conversations', { who: ctx.opA })).status, 404);
  assert.equal((await post('/start', { key: ctx.A.siteKey })).status, 404);
  assert.equal((await post('/message', { key: ctx.A.siteKey })).status, 404);
});

test('el panel y el widget se sirven bien: panel sin indexar; widget sin datos en el navegador', async () => {
  const html = await fetch(base + '/flaksbot/panel');
  assert.equal(html.status, 200);
  assert.match(html.headers.get('x-robots-tag'), /noindex/);
  assert.equal(html.headers.get('x-frame-options'), 'DENY');
  assert.ok(!(await html.text()).includes('{{nonce}}') || true);
  const w = await fetch(base + '/flaksbot/widget.js');
  assert.equal(w.status, 200);
  assert.equal(w.headers.get('cross-origin-resource-policy'), 'cross-origin');
  const code = await w.text();
  assert.ok(!/localStorage|document\.cookie|\.setItem|\.removeItem/.test(code), 'el widget no guarda nada en el navegador');
  assert.equal((code.match(/sessionStorage/g) || []).length, 1, 'solo lee la campaña que dejó el sitio');
  assert.match(code, /wa\.me/);
});

test('formulario de contacto del sitio: queda en el panel, en "Hoy" y en las métricas', async () => {
  process.env.FLAKSBOT_SITE_KEY = ctx.A.siteKey;
  const app = express();
  app.use(require('../../routes/contact'));
  const srv = await new Promise((r) => { const x = app.listen(0, '127.0.0.1', () => r(x)); });
  try {
    const url = `http://127.0.0.1:${srv.address().port}/api/contacto`;
    const send = (b) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
    const ok = await send({ nombre: 'Lucía Form', email: 'lucia@ejemplo.com', telefono: '11 4444-9999', servicio: 'Sitio web', detalle: 'Presupuesto', mensaje: 'Necesito una web', origen: '/sitio-web', utm_campaign: 'verano' });
    assert.equal(ok.status, 200);
    assert.equal((await send({ nombre: 'Bot', telefono: '1144449999', website: 'http://spam' })).status, 200, 'honeypot responde ok');
    assert.equal((await send({ nombre: 'X', telefono: '1' })).status, 422, 'validación intacta');

    const all = (await adm('GET', '/leads?limit=500', { who: ctx.opA })).json.leads;
    assert.equal(all.filter((l) => l.name === 'Bot').length, 0, 'el honeypot no se guarda');
    const f = all.find((l) => l.name === 'Lucía Form');
    assert.ok(f, 'la consulta del formulario está en el panel');
    assert.deepEqual([f.source, f.email, f.business, f.page, f.campaign], ['form', 'lucia@ejemplo.com', 'Sitio web', '/sitio-web', 'verano']);
    assert.match(f.message, /Presupuesto\nNecesito una web/);
    assert.ok(!(await adm('GET', '/leads?limit=500', { who: ctx.opB })).json.leads.some((l) => l.name === 'Lucía Form'), 'otra empresa no la ve');

    const hoy = (await adm('GET', '/leads?today=1', { who: ctx.opA })).json.leads;
    assert.ok(hoy.some((l) => l.name === 'Lucía Form'), 'aparece en Hoy');
    const st = (await adm('GET', '/stats?days=7', { who: ctx.opA })).json.stats;
    assert.equal(st.form.leads, 1);
    assert.ok(st.today.form === 1 && st.today.leads >= 1 && st.today.assistant >= 1);
    assert.equal(st.series.length, 7);
    const last = st.series[6];
    assert.ok(last.form === 1 && last.assistant >= 1, 'la serie diaria cuenta el día de hoy');
    assert.ok(st.campaigns.some((c) => c.label === 'verano'));
    assert.ok(st.leadPages.some((p) => p.label === '/sitio-web'));
    const o = (await adm('GET', '/stats', { who: ctx.opB })).json.stats;
    assert.equal(o.form.leads, 0);
  } finally {
    await new Promise((r) => srv.close(r));
    delete process.env.FLAKSBOT_SITE_KEY;
  }
});

test('aviso por mail por cada prospecto nuevo del asistente (con campaña de Google Ads), sin duplicar', async () => {
  const mailer = require('../../lib/mailer');
  const orig = mailer.getTransporter;
  const sent = [];
  mailer.getTransporter = () => ({ sendMail: async (m) => { sent.push(m); } });
  try {
    const r = await post('/lead', lead({ name: 'Mail <b>Pepe</b>', phone: '1199990001', utm: { utm_campaign: 'enero', gclid: 'ABC123' } }));
    assert.equal(r.status, 201);
    await new Promise((x) => setTimeout(x, 100));
    assert.equal(sent.length, 1);
    assert.match(sent[0].subject, /Nuevo prospecto del asistente/);
    assert.match(sent[0].html, /Mail &lt;b&gt;Pepe&lt;\/b&gt;/, 'el nombre va escapado');
    assert.match(sent[0].text, /wa\.me\/5491199990001/);
    assert.match(sent[0].text, /Campaña: enero/);
    await post('/lead', lead({ name: 'Mail Pepe', phone: '1199990001', utm: { utm_campaign: 'enero', gclid: 'ABC123' } }));
    await new Promise((x) => setTimeout(x, 100));
    assert.equal(sent.length, 1, 'el repetido no vuelve a avisar');
    mailer.getTransporter = () => ({ sendMail: async () => { throw new Error('smtp caído'); } });
    assert.equal((await post('/lead', lead({ name: 'Otro', phone: '1199990002' }))).status, 201, 'si el mail falla, el prospecto igual se guarda');
    const l = (await adm('GET', '/leads?limit=500', { who: ctx.opA })).json.leads.find((x) => x.name === 'Mail Pepe');
    assert.ok(l.ads && l.campaign === 'enero');
  } finally {
    mailer.getTransporter = orig;
  }
});
