// Instalación única dentro del servidor: migra, crea la empresa y los usuarios con hash; es idempotente.
require('dotenv').config();
process.env.FLAKSBOT_DB_NAME = 'flaksbot_test';
process.env.NODE_ENV = 'test';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const db = require('../db/pool');
const sec = require('../server/security');

before(async () => {
  const c = await mysql.createConnection({
    host: process.env.FLAKSBOT_DB_HOST, port: Number(process.env.FLAKSBOT_DB_PORT) || 3306,
    user: process.env.FLAKSBOT_DB_USER, password: process.env.FLAKSBOT_DB_PASS || '', database: 'flaksbot_test',
  });
  await c.query('SET FOREIGN_KEY_CHECKS = 0');
  const [tables] = await c.query('SHOW TABLES');
  for (const row of tables) await c.query(`DROP TABLE IF EXISTS \`${Object.values(row)[0]}\``);
  await c.query('SET FOREIGN_KEY_CHECKS = 1');
  await c.end();
});
after(() => db.close());

test('setup: migra, crea FLAKS y los usuarios; se puede repetir sin duplicar; la contraseña verifica', async () => {
  const hash = await sec.hashPassword('una-clave-larga-de-prueba-1');
  process.env.FLAKSBOT_SETUP_USERS = JSON.stringify([
    { email: 'Uno@Flaks.test', name: 'Uno', role: 'admin', hash },
    { email: 'malo@flaks.test', name: 'Malo', role: 'admin', hash: 'texto-plano' },
    { email: 'dos@flaks.test', name: 'Dos', role: 'operator', hash },
  ]);
  const { runSetup } = require('../server/setup');
  const logs = [];
  const orig = console.log;
  console.log = (...a) => logs.push(a.join(' '));
  try { await runSetup(); await runSetup(); } finally { console.log = orig; }

  const tenants = await db.query('SELECT id, site_key FROM tenants');
  assert.equal(tenants.length, 1);
  assert.ok(logs.some((l) => l.includes(tenants[0].site_key)), 'imprime la clave pública');
  const domains = (await db.query('SELECT domain FROM tenant_domains')).map((d) => d.domain).sort();
  assert.deepEqual(domains, ['flaks.com.ar', 'www.flaks.com.ar']);
  const users = await db.query('SELECT email, role FROM users ORDER BY email');
  assert.deepEqual(users.map((u) => u.email), ['dos@flaks.test', 'uno@flaks.test'], 'sin duplicados y sin el usuario con hash inválido');
  const u = (await db.query("SELECT password_hash FROM users WHERE email = 'uno@flaks.test'"))[0];
  assert.ok(await sec.verifyPassword('una-clave-larga-de-prueba-1', u.password_hash));
  assert.ok(!logs.join('\n').includes(hash), 'los logs no muestran hashes');
});
