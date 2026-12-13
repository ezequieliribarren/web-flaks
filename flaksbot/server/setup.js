// Instalación única dentro del servidor (para cuando la base no admite conexiones remotas desde la computadora).
// Solo corre si FLAKSBOT_SETUP=1. Es idempotente y NO borra nada: migra, crea la empresa si falta y da de alta
// los usuarios de FLAKSBOT_SETUP_USERS (JSON generado con `npm run flaksbot:hash`; trae hashes, nunca contraseñas).
// Cuando termina, hay que borrar ambas variables de entorno.
const db = require('../db/pool');
const { migrate } = require('../db/migrate');
const repo = require('./repo');

const log = (...a) => console.log('[flaksbot:setup]', ...a);

async function runSetup() {
  await migrate({ log });

  let tenant = (await db.query("SELECT id, site_key FROM tenants WHERE name = 'FLAKS' LIMIT 1"))[0];
  if (!tenant) {
    const t = await repo.tenants.create({
      name: 'FLAKS',
      whatsapp: String(process.env.WHATSAPP_NUMBER || '5491157455803').replace(/\D/g, ''),
      domains: ['flaks.com.ar', 'www.flaks.com.ar'],
      settings: { botName: 'FlaksBot' },
    });
    tenant = { id: t.id, site_key: t.siteKey };
    log(`empresa FLAKS creada (id ${tenant.id})`);
  }
  log(`SITE_KEY (clave pública del sitio): ${tenant.site_key}`);

  let users = [];
  try {
    users = JSON.parse(process.env.FLAKSBOT_SETUP_USERS || '[]');
  } catch {
    log('FLAKSBOT_SETUP_USERS no es un JSON válido: se omiten los usuarios.');
  }
  for (const u of Array.isArray(users) ? users : []) {
    const email = String(u.email || '').trim().toLowerCase();
    const role = u.role === 'operator' ? 'operator' : 'admin';
    if (!email || !u.name || !/^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/.test(String(u.hash || ''))) {
      log('usuario omitido: datos incompletos o hash inválido');
      continue;
    }
    const r = await db.query('INSERT IGNORE INTO users (tenant_id, email, name, role, password_hash) VALUES (?,?,?,?,?)', [tenant.id, email, String(u.name).slice(0, 120), role, u.hash]);
    log(r.affectedRows ? `usuario creado: ${email} (${role})` : `usuario ya existía: ${email}`);
  }
  log('listo. Borrá FLAKSBOT_SETUP y FLAKSBOT_SETUP_USERS de las variables de entorno.');
}

module.exports = { runSetup };
