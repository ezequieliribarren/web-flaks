// Conexión MySQL (mysql2). Se crea al primer uso, con las variables FLAKSBOT_DB_*.
// Todas las consultas son parametrizadas: nunca se concatenan valores en el SQL.
const mysql = require('mysql2/promise');

let pool = null;

function configured() {
  return Boolean(process.env.FLAKSBOT_DB_HOST && process.env.FLAKSBOT_DB_NAME && process.env.FLAKSBOT_DB_USER);
}

function getPool() {
  if (pool) return pool;
  if (!configured()) throw new Error('FlaksBot: faltan las variables FLAKSBOT_DB_* (host, usuario, base).');
  pool = mysql.createPool({
    host: process.env.FLAKSBOT_DB_HOST,
    port: Number(process.env.FLAKSBOT_DB_PORT) || 3306,
    user: process.env.FLAKSBOT_DB_USER,
    password: process.env.FLAKSBOT_DB_PASS || '',
    database: process.env.FLAKSBOT_DB_NAME,
    waitForConnections: true,
    connectionLimit: Number(process.env.FLAKSBOT_DB_POOL) || 5, // bajo a propósito: el hosting compartido limita procesos
    charset: 'utf8mb4',
    timezone: 'Z',
    dateStrings: false,
    namedPlaceholders: false,
  });
  // Todo se guarda y compara en UTC (los DEFAULT CURRENT_TIMESTAMP dependen de la zona de la sesión).
  pool.pool.on('connection', (c) => c.query("SET time_zone = '+00:00'"));
  return pool;
}

async function query(sql, params = []) {
  const [rows] = await getPool().execute(sql, params);
  return rows;
}

// Transacción: fn recibe una conexión con .execute(sql, params).
async function tx(fn) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn({
      query: async (sql, params = []) => (await conn.execute(sql, params))[0],
    });
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function close() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

module.exports = { configured, getPool, query, tx, close };
