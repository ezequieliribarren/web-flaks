// Fase 4: chat en vivo con operadores, disponibilidad real, silencio del bot, polling, avisos y aislamiento.
require('dotenv').config();
process.env.FLAKSBOT_DB_NAME = 'flaksbot_test';
process.env.NODE_ENV = 'test';
process.env.FLAKSBOT_PUBLIC_LIMIT = '10000';
process.env.FLAKSBOT_LOGIN_LIMIT = '10000';
for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) delete process.env[k]; // jamás se envían mails reales desde los tests

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mysql = require('mysql2/promise');

const db = require('../db/pool');
const { migrate } = require('../db/migrate');
const repo = require('../server/repo');
const notify = require('../server/notify');

const PW = 'una-clave-larga-de-prueba-1';
const alerts = [];
notify.alertTeam = async (kind, info) => { alerts.push({ kind, info }); return true; };
const tick = () => new Promise((r) => setTimeout(r, 120)); // los avisos se disparan sin esperar la respuesta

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

async function pub(path, body, origin = 'https://a.test') {
  const res = await fetch(base + '/flaksbot/api/public' + path, {
    method: 'POST', headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) }, body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

async function adm(method, path, { body, who } = {}) {
  const res = await fetch(base + '/flaksbot/api/admin' + path, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(who ? { cookie: who.cookie } : {}), ...(who && method !== 'GET' && !who.noCsrf ? { 'x-csrf-token': who.csrf } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

async function loginAs(email) {
  const res = await fetch(base + '/flaksbot/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PW }) });
  const j = await res.json();
  assert.equal(res.status, 200, JSON.stringify(j));
  return { cookie: res.headers.get('set-cookie').split(';')[0], csrf: j.csrf, id: j.user.id };
}

async function visitor() {
  const s = await pub('/start', { key: ctx.A.siteKey, page: 'https://a.test/landing-page' });
  assert.equal(s.status, 200);
  const v = { token: s.json.visitor, conv: s.json.conversation, last: Math.max(...s.json.messages.map((m) => m.id)) };
  v.act = (action) => pub('/message', { key: ctx.A.siteKey, visitor: v.token, conversation: v.conv, action });
  v.say = (text) => v.act({ type: 'text', text });
  v.opt = (id) => v.act({ type: 'option', id });
  v.poll = (since = v.last) => pub('/poll', { key: ctx.A.siteKey, visitor: v.token, conversation: v.conv, since });
  return v;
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
  const mk = (tenantId, email, name, role) => repo.globalUsers.create({ tenantId, email, name, role, password: PW });
  await mk(ctx.A.id, 'ana@a.test', 'Ana Pérez', 'operator');
  await mk(ctx.A.id, 'beto@a.test', 'Beto Gómez', 'operator');
  await mk(ctx.A.id, 'admin@a.test', 'Carla Admin', 'admin');
  await mk(ctx.B.id, 'bruno@b.test', 'Bruno B', 'operator');
  ctx.ana = await loginAs('ana@a.test');
  ctx.beto = await loginAs('beto@a.test');
  ctx.admin = await loginAs('admin@a.test');
  ctx.bruno = await loginAs('bruno@b.test');
});

after(async () => {
  await new Promise((r) => server.close(r));
  await db.close();
});

test('disponibilidad real: marcar "disponible" no alcanza sin el panel abierto (latido de 90 s)', async () => {
  const chat = repo.forTenant(ctx.A.id).chat;
  assert.equal(await chat.operatorsAvailable(), 0, 'nadie disponible al inicio');
  assert.equal((await adm('POST', '/me/availability', { who: ctx.ana, body: { available: true } })).json.available, true);
  assert.equal(await chat.operatorsAvailable(), 1);
  await db.query("UPDATE users SET last_seen_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 MINUTE) WHERE email = 'ana@a.test'");
  assert.equal(await chat.operatorsAvailable(), 0, 'sin latido ya no figura en línea');
  await adm('GET', '/conversations', { who: ctx.ana }); // el panel abierto vuelve a marcarla en línea
  assert.equal(await chat.operatorsAvailable(), 1);
  await adm('POST', '/me/availability', { who: ctx.ana, body: { available: false } });
  assert.equal(await chat.operatorsAvailable(), 0);
});

test('la disponibilidad exige sesión y token CSRF', async () => {
  assert.equal((await adm('POST', '/me/availability', { body: { available: true } })).status, 401);
  assert.equal((await adm('POST', '/me/availability', { who: { ...ctx.ana, noCsrf: true }, body: { available: true } })).status, 403);
});

test('pedir un asesor sin nadie en línea: queda pendiente, avisa al equipo UNA vez y ofrece WhatsApp', async () => {
  alerts.length = 0;
  const v = (ctx.v1 = await visitor());
  const r = await v.opt('act_human');
  assert.equal(r.status, 200);
  assert.equal(r.json.state.attention, 'pending_operator');
  assert.equal(r.json.state.live, true);
  assert.ok(r.json.messages.some((m) => m.link && m.link.url.startsWith('https://wa.me/5491100000000')), 'ofrece WhatsApp');
  await v.say('hola, ¿hay alguien?');
  await tick();
  const human = alerts.filter((a) => a.kind === 'human_requested');
  assert.equal(human.length, 1, 'un solo aviso de pedido de asesor');
  assert.equal(alerts.filter((a) => a.kind === 'human_requested' && JSON.stringify(a.info).includes('hola')).length, 0, 'el aviso no copia el chat');
});

test('el visitante que espera deja mensajes sin leer y aparece primero en la bandeja del operador', async () => {
  const list = await adm('GET', '/conversations?filter=pending', { who: ctx.ana });
  assert.equal(list.status, 200);
  const c = list.json.conversations.find((x) => x.id === ctx.v1.conv);
  assert.ok(c, 'la conversación está en Pendientes');
  assert.equal(c.status, 'pending_operator');
  assert.ok(c.unread >= 1);
  assert.ok(c.summary);
});

test('un operador de otra empresa no ve ni toca la conversación', async () => {
  const list = await adm('GET', '/conversations?filter=open', { who: ctx.bruno });
  assert.ok(!list.json.conversations.some((x) => x.id === ctx.v1.conv));
  assert.equal((await adm('GET', '/conversations/' + ctx.v1.conv, { who: ctx.bruno })).status, 404);
  assert.equal((await adm('POST', '/conversations/' + ctx.v1.conv + '/take', { who: ctx.bruno, body: {} })).status, 404);
  assert.equal((await adm('POST', '/conversations/' + ctx.v1.conv + '/reply', { who: ctx.bruno, body: { body: 'intruso' } })).status, 404);
});

test('tomar y responder exigen CSRF; al tomar el bot se calla y el visitante ve quién se suma', async () => {
  assert.equal((await adm('POST', '/conversations/' + ctx.v1.conv + '/take', { who: { ...ctx.ana, noCsrf: true }, body: {} })).status, 403);
  const t = await adm('POST', '/conversations/' + ctx.v1.conv + '/take', { who: ctx.ana, body: {} });
  assert.equal(t.status, 200);
  const rep = await adm('POST', '/conversations/' + ctx.v1.conv + '/reply', { who: ctx.ana, body: { body: 'Hola, soy Ana. ¿En qué te ayudo?' } });
  assert.equal(rep.status, 201);

  const p = await ctx.v1.poll(0);
  assert.equal(p.status, 200);
  assert.equal(p.json.state.attention, 'human_active');
  const sys = p.json.messages.find((m) => m.sender === 'system');
  assert.match(sys.body, /^Ana se sumó/);
  const op = p.json.messages.find((m) => m.sender === 'operator');
  assert.equal(op.body, 'Hola, soy Ana. ¿En qué te ayudo?');
  assert.equal(op.name, 'Ana', 'solo el primer nombre llega al visitante');

  const talk = await ctx.v1.say('Quiero una landing para mi estudio');
  assert.equal(talk.json.messages.length, 0, 'el bot no responde mientras atiende una persona');
  const row = (await db.query("SELECT first_human_reply_at, assigned_user_id FROM conversations WHERE public_id = ?", [ctx.v1.conv]))[0];
  assert.ok(row.first_human_reply_at && row.assigned_user_id);
});

test('polling: devuelve solo lo posterior a "since" y no repite mensajes', async () => {
  await adm('POST', '/conversations/' + ctx.v1.conv + '/reply', { who: ctx.ana, body: { body: 'Segundo mensaje' } });
  const all = await ctx.v1.poll(0);
  const lastId = Math.max(...all.json.messages.map((m) => m.id));
  const first = await ctx.v1.poll(lastId - 1);
  assert.deepEqual(first.json.messages.map((m) => m.body), ['Segundo mensaje']);
  assert.equal((await ctx.v1.poll(lastId)).json.messages.length, 0);
});

test('conversación ya atendida: otro operador no la pisa; un administrador puede reasignarla', async () => {
  const id = ctx.v1.conv;
  assert.equal((await adm('POST', `/conversations/${id}/take`, { who: ctx.beto, body: {} })).status, 409);
  assert.equal((await adm('POST', `/conversations/${id}/reply`, { who: ctx.beto, body: { body: 'me meto' } })).status, 409);
  assert.equal((await adm('POST', `/conversations/${id}/take`, { who: ctx.beto, body: { force: true } })).status, 409, 'un operador no puede forzar');
  assert.equal((await adm('POST', `/conversations/${id}/take`, { who: ctx.admin, body: { force: true } })).status, 200);
  assert.equal((await adm('POST', `/conversations/${id}/take`, { who: ctx.ana, body: {} })).status, 409, 'ahora la tiene el administrador');
  await adm('POST', `/conversations/${id}/take`, { who: ctx.ana, body: { force: false } });

  // Asignada a un usuario que ya no existe (p. ej. borrado): cuenta como libre y cualquier operador la toma.
  await db.query('UPDATE conversations SET assigned_user_id = 99999999 WHERE public_id = ?', [id]);
  const listed = await adm('GET', '/conversations?filter=open', { who: ctx.beto });
  assert.equal(listed.json.conversations.find((c) => c.id === id).assignedId, null);
  assert.equal((await adm('POST', `/conversations/${id}/take`, { who: ctx.beto, body: {} })).status, 200);
  assert.equal((await adm('POST', `/conversations/${id}/take`, { who: ctx.admin, body: { force: true } })).status, 200);
});

test('el operador ve todo el historial (visitante, bot, sistema, operador) y lo leído se limpia', async () => {
  const d = await adm('GET', '/conversations/' + ctx.v1.conv, { who: ctx.admin });
  const senders = new Set(d.json.messages.map((m) => m.sender));
  for (const s of ['visitor', 'bot', 'system', 'operator']) assert.ok(senders.has(s), 'falta ' + s);
  assert.equal(d.json.conversation.assignedTo, 'Carla Admin');
  const after = await adm('GET', '/conversations?filter=mine', { who: ctx.admin });
  assert.equal(after.json.conversations.find((c) => c.id === ctx.v1.conv).unread, 0);
});

test('mensaje del visitante sin nadie en línea tras la última respuesta: un aviso por ciclo', async () => {
  alerts.length = 0;
  await ctx.v1.say('¿Seguís ahí?');
  await ctx.v1.say('Otro mensaje seguido');
  await tick();
  assert.equal(alerts.filter((a) => a.kind === 'visitor_message').length, 1, 'no se manda un mail por cada mensaje');
});

test('devolver al asistente: el visitante vuelve a hablar con el bot', async () => {
  const r = await adm('POST', `/conversations/${ctx.v1.conv}/release`, { who: ctx.admin, body: {} });
  assert.equal(r.status, 200);
  const p = await ctx.v1.poll(0);
  assert.equal(p.json.state.live, false);
  assert.equal(p.json.state.attention, 'auto');
  assert.match(p.json.messages.at(-1).body, /Seguís hablando con el asistente/);
  const bot = await ctx.v1.say('¿cuánto cuesta?');
  assert.match(bot.json.messages.map((m) => m.body).join(' '), /\$275\.000/, 'el bot vuelve a responder');
});

test('cerrar la conversación: el visitante lo ve y ya no puede escribir en ella', async () => {
  const v = await visitor();
  await v.opt('act_human');
  await adm('POST', `/conversations/${v.conv}/take`, { who: ctx.beto, body: {} });
  assert.equal((await adm('POST', `/conversations/${v.conv}/close`, { who: ctx.beto, body: {} })).status, 200);
  const p = await v.poll(0);
  assert.equal(p.json.state.closed, true);
  assert.equal(p.json.state.live, true === false);
  assert.equal((await v.say('hola')).status, 409);
  assert.equal((await adm('POST', `/conversations/${v.conv}/reply`, { who: ctx.beto, body: { body: 'tarde' } })).status, 409);
  const closed = await adm('GET', '/conversations?filter=closed', { who: ctx.beto });
  assert.ok(closed.json.conversations.some((c) => c.id === v.conv));
});

test('si nadie atiende en el plazo, se ofrece WhatsApp una sola vez', async () => {
  const v = await visitor();
  await v.opt('act_human');
  await db.query("UPDATE conversations SET human_requested_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 MINUTE) WHERE public_id = ?", [v.conv]);
  const p1 = await v.poll(0);
  const wait = p1.json.messages.filter((m) => /Todavía no hay un asesor libre/.test(m.body));
  assert.equal(wait.length, 1);
  assert.ok(wait[0].link.url.startsWith('https://wa.me/5491100000000?text='));
  const p2 = await v.poll(0);
  assert.equal(p2.json.messages.filter((m) => /Todavía no hay un asesor libre/.test(m.body)).length, 1, 'no se duplica');
});

test('poll: otro visitante, otra empresa o un dominio ajeno no leen la conversación', async () => {
  const v = await visitor(), w = await visitor();
  assert.equal((await pub('/poll', { key: ctx.A.siteKey, visitor: w.token, conversation: v.conv, since: 0 })).status, 404);
  assert.equal((await pub('/poll', { key: ctx.A.siteKey, visitor: 'f'.repeat(32), conversation: v.conv, since: 0 })).status, 404);
  assert.equal((await pub('/poll', { key: ctx.A.siteKey, visitor: v.token, conversation: v.conv, since: 0 }, 'https://evil.test')).status, 403);
  assert.equal((await pub('/poll', { key: ctx.B.siteKey, visitor: v.token, conversation: v.conv, since: 0 }, 'https://b.test')).status, 404);
});

test('las notas internas nunca llegan al visitante', async () => {
  const v = await visitor();
  const c = await repo.forTenant(ctx.A.id).chat.conversationFor(v.conv, (await db.query('SELECT id FROM visitors WHERE token_hash = ?', [require('../server/security').sha256(v.token)]))[0].id);
  await repo.forTenant(ctx.A.id).chat.addMessage(c.id, 'note', 'NOTA PRIVADA del equipo');
  const p = await v.poll(0);
  assert.ok(!JSON.stringify(p.json).includes('NOTA PRIVADA'));
});

test('el texto del operador viaja como texto (sin HTML) y se limita el largo', async () => {
  const v = await visitor();
  await v.opt('act_human');
  await adm('POST', `/conversations/${v.conv}/take`, { who: ctx.ana, body: {} });
  const r = await adm('POST', `/conversations/${v.conv}/reply`, { who: ctx.ana, body: { body: '<img src=x onerror=alert(1)>' + 'a'.repeat(5000) } });
  assert.equal(r.status, 201);
  const m = (await v.poll(0)).json.messages.find((x) => x.sender === 'operator');
  assert.ok(m.body.startsWith('<img src=x'));
  assert.ok(m.body.length <= 2000);
  assert.equal((await adm('POST', `/conversations/${v.conv}/reply`, { who: ctx.ana, body: { body: '   ' } })).status, 400);
});

test('el panel se sirve sin indexar y sin marcadores pendientes; el widget incluye el polling', async () => {
  const r = await fetch(base + '/flaksbot/panel');
  const html = await r.text();
  assert.equal(r.status, 200);
  assert.match(r.headers.get('x-robots-tag'), /noindex/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.ok(!html.includes('{{nonce}}'));
  const js = await fetch(base + '/flaksbot/panel.js');
  assert.equal(js.status, 200);
  assert.ok(!/innerHTML/.test(await js.text()), 'el panel no usa innerHTML');
  const w = await (await fetch(base + '/flaksbot/widget.js')).text();
  assert.match(w, /\/poll/);
  assert.ok(!/innerHTML\s*=\s*[^'"<]*m\.body/.test(w));
});
