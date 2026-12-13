// Ejecuta las migraciones de flaksbot/db/migrations/*.sql en orden, una sola vez cada una.
// Uso: npm run flaksbot:migrate        (usa las variables FLAKSBOT_DB_*)
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const DIR = path.join(__dirname, 'migrations');

async function migrate({ log = console.log } = {}) {
  const conn = await mysql.createConnection({
    host: process.env.FLAKSBOT_DB_HOST,
    port: Number(process.env.FLAKSBOT_DB_PORT) || 3306,
    user: process.env.FLAKSBOT_DB_USER,
    password: process.env.FLAKSBOT_DB_PASS || '',
    database: process.env.FLAKSBOT_DB_NAME,
    multipleStatements: true, // solo en el migrador, nunca en el pool de la app
    charset: 'utf8mb4',
  });
  try {
    await conn.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         version    VARCHAR(100) NOT NULL PRIMARY KEY,
         applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
    );
    const [rows] = await conn.query('SELECT version FROM schema_migrations');
    const done = new Set(rows.map((r) => r.version));
    const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
    const applied = [];
    for (const file of files) {
      if (done.has(file)) continue;
      const sql = fs.readFileSync(path.join(DIR, file), 'utf8');
      log(`→ aplicando ${file}`);
      await conn.query(sql);
      await conn.query('INSERT INTO schema_migrations (version) VALUES (?)', [file]);
      applied.push(file);
    }
    if (!applied.length) log('Base de datos al día.');
    return applied;
  } finally {
    await conn.end();
  }
}

module.exports = { migrate };

if (require.main === module) {
  require('dotenv').config();
  migrate().catch((err) => {
    console.error('Error en la migración:', err.message);
    process.exit(1);
  });
}
