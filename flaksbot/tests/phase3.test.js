// Fase 3: widget público, flujo de la landing, derivación a WhatsApp y aislamiento del visitante.
require('dotenv').config();
process.env.FLAKSBOT_DB_NAME = 'flaksbot_test';
process.env.NODE_ENV = 'test';
process.env.FLAKSBOT_PUBLIC_LIMIT = '10000';
for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) delete process.env[k]; // los tests nunca envían mails reales

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mysql = require('mysql2/promise');

const db = require('../db/pool');
const { migrate } = require('../db/migrate');
const repo = require('../server/repo');
const engine = require('../server/engine');
const flow = require('../flows/landing-page');

let server, base;
const ctx = {};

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

async function post(path, body, origin = 'https://a.test') {
  const res = await fetch(base + '/flaksbot/api/public' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json, headers: res.headers };
}

// Abre una conversación nueva y devuelve helpers para actuar como ese visitante.
async function visitor(key = ctx.A.siteKey, origin = 'https://a.test') {
  const s = await post('/start', { key, page: origin + '/landing-page', utm: { utm_source: 'google' } }, origin);
  assert.equal(s.status, 200, JSON.stringify(s.json));
  const v = { token: s.json.visitor, conv: s.json.conversation, start: s.json, origin, key };
  v.act = (action) => post('/message', { key: v.key, visitor: v.token, conversation: v.conv, action }, v.origin);
  v.opt = (id) => v.act({ type: 'option', id });
  v.say = (text) => v.act({ type: 'text', text });
  return v;
}
const bodies = (r) => r.json.messages.map((m) => m.body).join('\n');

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
  ctx.opA = await repo.globalUsers.create({ tenantId: ctx.A.id, email: 'op@a.test', name: 'Op A', role: 'operator', password: 'una-clave-larga-de-prueba-1' });
});

after(async () => {
  await new Promise((r) => server.close(r));
  await db.close();
});

test('motor: texto y acentos se normalizan; consulta de precios se responde directo', () => {
  assert.equal(engine.norm('  ¿Cuánto CUESTA?! '), 'cuanto cuesta');
  const r = engine.respond(flow, {}, { type: 'text', text: '¿cuánto cuesta una página?' });
  assert.match(r.messages[0].body, /desde \$275\.000/);
  assert.equal(engine.respond(flow, {}, { type: 'text', text: 'quiero hablar con un asesor' }).intent, 'human');
  assert.equal(engine.respond(flow, {}, { type: 'text', text: 'asdfgh' }).fallback, true);
});

test('start: exige clave válida y un dominio autorizado', async () => {
  assert.equal((await post('/start', { key: 'noexiste' })).status, 404);
  assert.equal((await post('/start', { key: ctx.A.siteKey }, null)).status, 403, 'sin Origin');
  assert.equal((await post('/start', { key: ctx.A.siteKey }, 'https://evil.test')).status, 403);
  assert.equal((await post('/start', { key: ctx.A.siteKey }, 'https://b.test')).status, 403, 'dominio de otra empresa');
});

test('start: devuelve el saludo y la primera pregunta con las 4 opciones; CORS solo al dominio autorizado', async () => {
  const v = await visitor();
  assert.match(v.token, /^[a-f0-9]{32}$/);
  const m = v.start.messages;
  assert.equal(m[0].body, flow.welcome);
  assert.equal(m[1].body, '¿Qué estás buscando?');
  assert.equal(m[1].options.length, 4);
  const pre = await fetch(base + '/flaksbot/api/public/message', { method: 'OPTIONS', headers: { origin: 'https://a.test' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), 'https://a.test');
  const bad = await fetch(base + '/flaksbot/api/public/message', { method: 'OPTIONS', headers: { origin: 'https://evil.test' } });
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
});

test('volver a abrir retoma la misma conversación y su historial', async () => {
  const v = await visitor();
  await v.opt('need_first');
  const again = await post('/start', { key: v.key, visitor: v.token }, v.origin);
  assert.equal(again.json.conversation, v.conv);
  assert.equal(again.json.visitor, v.token);
  assert.ok(again.json.messages.some((m) => m.sender === 'visitor' && m.body === 'Crear mi primera página web.'));
});

test('flujo completo: 3 respuestas, cierre comercial con precios y lead con resumen', async () => {
  const v = await visitor();
  let r = await v.opt('need_first');
  assert.equal(r.json.messages[0].body, '¿A qué rubro pertenece tu negocio?');
  r = await v.opt('ind_health');
  assert.equal(r.json.messages[0].body, '¿Cuál es tu principal objetivo?');
  r = await v.opt('goal_leads');
  const txt = bodies(r);
  assert.match(txt, /¡Excelente! Tenemos una solución para vos\./);
  assert.match(txt, /Landing estratégica desde \$275\.000/);
  assert.match(txt, /Landing estratégica \+ FlaksBot desde \$365\.000/);
  assert.match(txt, /3 a 5 días hábiles/);
  const menu = r.json.messages.at(-1);
  assert.deepEqual(menu.options.map((o) => o.id), ['act_wa', 'act_human', 'act_info']);

  const [lead] = await db.query('SELECT * FROM leads WHERE tenant_id = ? ORDER BY id DESC LIMIT 1', [ctx.A.id]);
  assert.equal(lead.service, 'landing-page');
  assert.equal(lead.need, 'Crear mi primera página web.');
  assert.equal(lead.industry, 'Salud y bienestar.');
  assert.equal(lead.stage, 'new');
  assert.match(lead.summary, /Necesidad: Crear mi primera página web/);
  const answers = typeof lead.answers === 'string' ? JSON.parse(lead.answers) : lead.answers;
  assert.deepEqual(answers, { need: 'need_first', industry: 'ind_health', goal: 'goal_leads' });
  // Historial completo guardado (saludo, preguntas, respuestas).
  const msgs = await db.query('SELECT sender FROM messages WHERE conversation_id = (SELECT id FROM conversations WHERE public_id = ?)', [v.conv]);
  assert.ok(msgs.filter((m) => m.sender === 'visitor').length === 3 && msgs.filter((m) => m.sender === 'bot').length >= 6);
  const utm = (await db.query('SELECT utm FROM visitors WHERE token_hash = SHA2(?, 256)', [v.token]))[0].utm;
  assert.equal((typeof utm === 'string' ? JSON.parse(utm) : utm).utm_source, 'google');
});

test('"Conocer precios" responde el precio de inmediato, sin obligar a completar el resto', async () => {
  const v = await visitor();
  const r = await v.opt('need_prices');
  assert.match(r.json.messages[0].body, /desde \$275\.000/);
  assert.equal(r.json.messages[1].body, '¿A qué rubro pertenece tu negocio?');
  const r2 = await v.say('cuánto tardan?');
  assert.match(r2.json.messages[0].body, /3 y 5 días hábiles/);
});

test('preguntas libres: FAQ, FlaksBot y mensaje que no entiende', async () => {
  const v = await visitor();
  assert.match(bodies(await v.say('el dominio está incluido?')), /NIC Argentina/);
  assert.match(bodies(await v.say('tiene costo mensual o abono?')), /\$60\.000/);
  assert.match(bodies(await v.say('qué es flaksbot')), /propio asistente comercial/);
  assert.match(bodies(await v.say('xyzzy')), /No estoy seguro/);
});

test('una opción inventada o una acción inválida se rechazan', async () => {
  const v = await visitor();
  assert.equal((await v.opt('hack_me')).status, 400);
  assert.equal((await v.act({ type: 'delete' })).status, 400);
  assert.equal((await v.say('   ')).status, 400);
});

test('hablar con un asesor SIN operadores disponibles: aviso fuera de horario + WhatsApp, queda pendiente', async () => {
  const v = await visitor();
  const r = await v.opt('act_human');
  const txt = bodies(r);
  assert.match(txt, /Te voy a comunicar con uno de nuestros asesores/);
  assert.match(txt, /no está disponible/);
  const link = r.json.messages.find((m) => m.link).link;
  assert.match(link.url, /^https:\/\/wa\.me\/5491100000000\?text=/);
  assert.equal(r.json.state.attention, 'pending_operator');
  const [c] = await db.query('SELECT attention_status, human_requested_at, handler FROM conversations WHERE public_id = ?', [v.conv]);
  assert.equal(c.attention_status, 'pending_operator');
  assert.ok(c.human_requested_at);
  assert.equal(c.handler, 'bot', 'sigue en automático hasta que un operador la tome');
  // Pedirlo otra vez no duplica la solicitud.
  const again = await v.opt('act_human');
  assert.match(bodies(again), /Ya le avisamos/);
  const ev = await db.query("SELECT COUNT(*) n FROM events WHERE type = 'human_requested' AND conversation_id = (SELECT id FROM conversations WHERE public_id = ?)", [v.conv]);
  assert.equal(Number(ev[0].n), 1);
});

test('hablar con un asesor CON operador disponible: mensaje de espera, sin botón de WhatsApp', async () => {
  await db.query('UPDATE users SET available = 1, last_seen_at = UTC_TIMESTAMP() WHERE id = ?', [ctx.opA]);
  const v = await visitor();
  const r = await v.say('quiero hablar con una persona');
  assert.match(bodies(r), /En cuanto un asesor esté disponible/);
  assert.ok(!r.json.messages.some((m) => m.link));
  assert.equal(r.json.state.operators, 1);
  // Mientras espera, un texto que el bot no entiende no recibe respuesta automática.
  assert.deepEqual((await v.say('hola???')).json.messages, []);
  await db.query('UPDATE users SET available = 0 WHERE id = ?', [ctx.opA]);
});

test('con un operador al mando el bot no responde', async () => {
  const v = await visitor();
  await db.query("UPDATE conversations SET handler = 'human', attention_status = 'human_active' WHERE public_id = ?", [v.conv]);
  const r = await v.opt('need_first');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.messages, []);
  const [{ n }] = await db.query("SELECT COUNT(*) n FROM messages WHERE sender = 'visitor' AND conversation_id = (SELECT id FROM conversations WHERE public_id = ?)", [v.conv]);
  assert.equal(Number(n), 1, 'el mensaje del visitante igual se guarda para el operador');
});

test('WhatsApp: mensaje precargado con las respuestas, clic registrado y NO confirmado', async () => {
  const v = await visitor();
  await v.opt('need_renew');
  await v.opt('ind_pro');
  await v.opt('goal_show');
  const r = await v.opt('act_wa');
  assert.match(bodies(r), /Preparé un resumen/);
  const link = r.json.messages.find((m) => m.link).link;
  const text = decodeURIComponent(link.url.split('?text=')[1]);
  assert.equal(
    text,
    '¡Hola, FLAKS! Estuve conversando con FlaksBot y me gustaría recibir una propuesta personalizada para mi negocio.\n\n' +
      'Necesidad: Renovar mi página actual\nRubro: Servicios profesionales\nObjetivo: Mostrar mis servicios y trabajos\n\n' +
      'Quisiera recibir más información.'
  );
  assert.equal(r.json.state.attention, 'whatsapp_requested');
  let [h] = await db.query('SELECT requested_at, clicked_at, confirmed_at FROM whatsapp_handoffs WHERE conversation_id = (SELECT id FROM conversations WHERE public_id = ?)', [v.conv]);
  assert.ok(h.requested_at);
  assert.equal(h.clicked_at, null);
  assert.equal(h.confirmed_at, null);

  assert.equal((await post('/wa-click', { key: v.key, visitor: v.token, conversation: v.conv }, v.origin)).status, 200);
  [h] = await db.query('SELECT clicked_at, confirmed_at FROM whatsapp_handoffs WHERE conversation_id = (SELECT id FROM conversations WHERE public_id = ?)', [v.conv]);
  assert.ok(h.clicked_at, 'el clic se registra');
  assert.equal(h.confirmed_at, null, 'un clic nunca cuenta como contacto concretado');
  const [c] = await db.query('SELECT attention_status FROM conversations WHERE public_id = ?', [v.conv]);
  assert.notEqual(c.attention_status, 'whatsapp_confirmed');
});

test('WhatsApp sin responder las preguntas: igual se arma el mensaje y el prospecto queda registrado', async () => {
  const v = await visitor();
  const r = await v.say('prefiero whatsapp');
  const link = r.json.messages.find((m) => m.link).link;
  const text = decodeURIComponent(link.url.split('?text=')[1]);
  assert.ok(!text.includes('Necesidad:'));
  assert.ok(text.endsWith('Quisiera recibir más información.'));
  const [c] = await db.query('SELECT lead_id FROM conversations WHERE public_id = ?', [v.conv]);
  assert.ok(c.lead_id);
});

test('AISLAMIENTO: un visitante no puede usar la conversación de otro, ni de otra empresa', async () => {
  const v1 = await visitor();
  const v2 = await visitor();
  const steal = await post('/message', { key: v1.key, visitor: v2.token, conversation: v1.conv, action: { type: 'option', id: 'need_first' } }, v1.origin);
  assert.equal(steal.status, 404);
  // Misma conversación y token válidos, pero presentados contra la empresa B (con su propio dominio).
  const cross = await post('/message', { key: ctx.B.siteKey, visitor: v1.token, conversation: v1.conv, action: { type: 'option', id: 'need_first' } }, 'https://b.test');
  assert.equal(cross.status, 404);
  const click = await post('/wa-click', { key: v1.key, visitor: v2.token, conversation: v1.conv }, v1.origin);
  assert.equal(click.status, 404);
  const [{ n }] = await db.query("SELECT COUNT(*) n FROM messages WHERE sender = 'visitor' AND conversation_id = (SELECT id FROM conversations WHERE public_id = ?)", [v1.conv]);
  assert.equal(Number(n), 0);
});

test('las empresas no comparten visitantes: el mismo token en la empresa B arranca una conversación nueva', async () => {
  const v = await visitor();
  const other = await post('/start', { key: ctx.B.siteKey, visitor: v.token }, 'https://b.test');
  assert.equal(other.status, 200);
  assert.notEqual(other.json.visitor, v.token);
  assert.notEqual(other.json.conversation, v.conv);
});

test('privacidad: el token se guarda solo como hash y la IP solo como HMAC', async () => {
  const v = await visitor();
  const rows = await db.query('SELECT token_hash, ip_hash FROM visitors ORDER BY id DESC LIMIT 1');
  assert.match(rows[0].token_hash, /^[0-9a-f]{64}$/);
  assert.notEqual(rows[0].token_hash, v.token);
  assert.ok(!rows[0].ip_hash || /^[0-9a-f]{64}$/.test(rows[0].ip_hash));
});

test('el texto del visitante se guarda tal cual (se muestra con textContent, nunca como HTML)', async () => {
  const v = await visitor();
  await v.say('<img src=x onerror=alert(1)>');
  const [m] = await db.query("SELECT body FROM messages WHERE sender = 'visitor' AND conversation_id = (SELECT id FROM conversations WHERE public_id = ?)", [v.conv]);
  assert.equal(m.body, '<img src=x onerror=alert(1)>');
  const widget = require('fs').readFileSync(require('path').join(__dirname, '../widget/widget.js'), 'utf8');
  assert.ok(!/innerHTML\s*=\s*[^'"]*(m\.|j\.|msg)/.test(widget), 'el widget no inserta datos del servidor con innerHTML');
});

test('el widget se sirve con el tipo correcto y permite cargarlo desde otros sitios', async () => {
  const res = await fetch(base + '/flaksbot/widget.js');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /javascript/);
  assert.equal(res.headers.get('cross-origin-resource-policy'), 'cross-origin');
});
