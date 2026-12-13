// Crea la empresa "FLAKS" (primera instalación) si no existe. Es idempotente.
// Uso: npm run flaksbot:seed
require('dotenv').config();
const db = require('../db/pool');
const repo = require('../server/repo');

(async () => {
  const existing = await db.query("SELECT id, site_key FROM tenants WHERE name = 'FLAKS' LIMIT 1");
  if (existing[0]) {
    console.log(`La empresa FLAKS ya existe (id ${existing[0].id}, site_key ${existing[0].site_key}).`);
    return;
  }
  const domains = ['flaks.com.ar', 'www.flaks.com.ar'];
  if (process.env.NODE_ENV !== 'production') domains.push('localhost');
  const t = await repo.tenants.create({
    name: 'FLAKS',
    whatsapp: String(process.env.WHATSAPP_NUMBER || '5491157455803').replace(/\D/g, ''),
    domains,
    settings: {
      botName: 'FlaksBot',
      colors: { primary: '#332E46', dark: '#130F1E', accent: '#00FF7F' },
      welcome: '¡Hola! Soy FlaksBot, el asistente comercial de FLAKS. ¿En qué podemos ayudarte?',
    },
  });
  console.log(`Empresa FLAKS creada (id ${t.id}, site_key ${t.siteKey}).`);
})()
  .catch((e) => {
    console.error('Error:', e.message);
    process.exitCode = 1;
  })
  .finally(() => db.close());
