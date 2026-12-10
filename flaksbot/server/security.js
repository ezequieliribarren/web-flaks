// Utilidades de seguridad: identificadores aleatorios, hashes, contraseñas (scrypt) y cookies.
const crypto = require('crypto');

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// Identificador público no predecible (hex). 12 bytes = 96 bits → 24 caracteres.
const publicId = (bytes = 12) => crypto.randomBytes(bytes).toString('hex');
// Token de 256 bits para cookies de sesión y secretos de un solo uso.
const token = () => crypto.randomBytes(32).toString('base64url');
// Token de visitante: 128 bits.
const visitorToken = () => crypto.randomBytes(16).toString('hex');

function secret() {
  const s = process.env.FLAKSBOT_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === 'production') throw new Error('FlaksBot: falta FLAKSBOT_SECRET en producción.');
  return 'dev-only-secret';
}
// La IP nunca se guarda en claro: solo un hash con sal secreta (sirve para limitar abuso y auditar).
const hashIp = (ip) => crypto.createHmac('sha256', secret()).update(String(ip || '')).digest('hex');

// ---- Contraseñas: scrypt (N=16384, r=8, p=1 ≈ 16 MB, razonable en hosting compartido) ----
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const scrypt = (pw, salt, o) =>
  new Promise((resolve, reject) =>
    crypto.scrypt(pw, salt, o.keylen, { N: o.N, r: o.r, p: o.p, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? reject(e) : resolve(k)))
  );

const MIN_PASSWORD = 12;
function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < MIN_PASSWORD) return `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`;
  if (pw.length > 200) return 'La contraseña es demasiado larga.';
  return null;
}

async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$');
}

async function verifyPassword(pw, stored) {
  try {
    const [alg, N, r, p, saltB64, keyB64] = String(stored).split('$');
    if (alg !== 'scrypt') return false;
    const expected = Buffer.from(keyB64, 'base64');
    const got = await scrypt(String(pw), Buffer.from(saltB64, 'base64'), { N: +N, r: +r, p: +p, keylen: expected.length });
    return got.length === expected.length && crypto.timingSafeEqual(got, expected);
  } catch {
    return false;
  }
}

// Hash "señuelo" para que un email inexistente tarde lo mismo que uno real.
let dummy;
async function dummyVerify(pw) {
  dummy = dummy || (await hashPassword('señuelo-no-es-una-contraseña'));
  await verifyPassword(pw, dummy);
}

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// ---- Cookies (sin dependencias) ----
function parseCookies(header) {
  const out = {};
  String(header || '')
    .split(';')
    .forEach((part) => {
      const i = part.indexOf('=');
      if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    });
  return out;
}

function serializeCookie(name, value, { maxAgeSec, path = '/', httpOnly = true, secure = false, sameSite = 'Lax' } = {}) {
  let c = `${name}=${encodeURIComponent(value)}; Path=${path}; SameSite=${sameSite}`;
  if (httpOnly) c += '; HttpOnly';
  if (secure) c += '; Secure';
  if (maxAgeSec !== undefined) c += `; Max-Age=${maxAgeSec}`;
  return c;
}

module.exports = {
  sha256, publicId, token, visitorToken, hashIp, hashPassword, verifyPassword, dummyVerify, passwordProblem,
  safeEqual, parseCookies, serializeCookie, MIN_PASSWORD,
};
