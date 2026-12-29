// Recaps privados de clientes (/clientes/<cliente>/<recap>).
// - Los datos de cada recap viven cifrados (AES-256-GCM) en data/recaps/<cliente>/<recap>.enc. El repo es público,
//   así que nunca se sube un JSON en claro: se cifra con scripts/recaps.js y la clave queda solo en RECAPS_KEY.
// - Cada cliente tiene su contraseña, guardada como hash scrypt en RECAP_PASS_<CLIENTE> (nunca en texto plano).
// - La sesión es una cookie firmada que incluye una huella del hash: si se cambia la contraseña, todas las
//   sesiones abiertas de ese cliente dejan de valer.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const DIR = path.join(__dirname, '..', 'data', 'recaps');
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SESSION_DAYS = 7;

const validSlug = (s) => typeof s === 'string' && s.length <= 40 && SLUG.test(s);
const envName = (cliente) => 'RECAP_PASS_' + cliente.toUpperCase().replace(/-/g, '_');

// Clave maestra: 32 bytes en base64 (la genera `node scripts/recaps.js clave`).
function masterKey() {
  const raw = process.env.RECAPS_KEY || '';
  const key = Buffer.from(raw, 'base64');
  return key.length === 32 ? key : null;
}
// Subclaves separadas para cifrar datos y para firmar sesiones.
const subKey = (label) => crypto.createHmac('sha256', masterKey()).update(label).digest();

function passHash(cliente) {
  const h = process.env[envName(cliente)] || '';
  return /^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/.test(h) ? h : null;
}

// ---- Contraseñas: scrypt (mismo formato que el resto del sitio) ----
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const scrypt = (pw, salt, o) =>
  new Promise((resolve, reject) =>
    crypto.scrypt(pw, salt, o.keylen, { N: o.N, r: o.r, p: o.p, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? reject(e) : resolve(k)))
  );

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
    const got = await scrypt(String(pw).slice(0, 200), Buffer.from(saltB64, 'base64'), { N: +N, r: +r, p: +p, keylen: expected.length });
    return got.length === expected.length && crypto.timingSafeEqual(got, expected);
  } catch {
    return false;
  }
}

// ---- Datos cifrados ----
const filePath = (cliente, recap) => path.join(DIR, cliente, `${recap}.enc`);

function encrypt(obj, key) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), body.toString('base64')].join('.');
}

function decrypt(text, key) {
  const [v, ivB64, tagB64, bodyB64] = String(text).trim().split('.');
  if (v !== 'v1') throw new Error('Formato de recap desconocido');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  d.setAuthTag(Buffer.from(tagB64, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(bodyB64, 'base64')), d.final()]).toString('utf8'));
}

function loadData(cliente, recap) {
  return decrypt(fs.readFileSync(filePath(cliente, recap), 'utf8'), subKey('recaps:datos'));
}

// Un recap existe solo si hay archivo, clave maestra y contraseña del cliente cargadas.
function available(cliente, recap) {
  return validSlug(cliente) && validSlug(recap) && !!masterKey() && !!passHash(cliente) && fs.existsSync(filePath(cliente, recap));
}

// ---- Sesión: <vence>.<firma>, firma = HMAC(cliente | vence | huella del hash) ----
const cookieName = (cliente) => `flaks_recap_${cliente.replace(/-/g, '_')}`;
const fingerprint = (cliente) => crypto.createHash('sha256').update(passHash(cliente) || '').digest('hex');
const sign = (cliente, exp) =>
  crypto.createHmac('sha256', subKey('recaps:sesion')).update(`${cliente}|${exp}|${fingerprint(cliente)}`).digest('base64url');

function newSession(cliente) {
  const exp = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  return { value: `${exp}.${sign(cliente, exp)}`, maxAgeSec: SESSION_DAYS * 24 * 60 * 60 };
}

function validSession(cliente, value) {
  const [expStr, sig] = String(value || '').split('.');
  const exp = Number(expStr);
  if (!exp || exp < Date.now() || !sig) return false;
  const want = Buffer.from(sign(cliente, exp));
  const got = Buffer.from(sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

function readCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function cookieHeader(name, value, { maxAgeSec, path: p, secure }) {
  return [`${name}=${encodeURIComponent(value)}`, `Path=${p}`, `Max-Age=${maxAgeSec}`, 'HttpOnly', 'SameSite=Strict', secure ? 'Secure' : null]
    .filter(Boolean)
    .join('; ');
}

// ---- Lista de deseos que el cliente escribe en el recap ----
// Se guarda cifrada FUERA de la carpeta del sitio (cada deploy la reemplaza): RECAP_NOTAS_DIR o ~/recap-notas.
const notesDir = () => process.env.RECAP_NOTAS_DIR || path.join(os.homedir(), 'recap-notas');
const notesPath = (cliente, recap) => path.join(notesDir(), cliente, `${recap}.deseos.enc`);

function loadNotes(cliente, recap) {
  try {
    return decrypt(fs.readFileSync(notesPath(cliente, recap), 'utf8'), subKey('recaps:notas'));
  } catch {
    return null;
  }
}

function saveNotes(cliente, recap, obj) {
  const file = notesPath(cliente, recap);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, encrypt(obj, subKey('recaps:notas')) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}

module.exports = {
  loadNotes, saveNotes,
  validSlug, envName, masterKey, subKey, passHash, hashPassword, verifyPassword, encrypt, decrypt, loadData, available,
  cookieName, newSession, validSession, readCookie, cookieHeader, filePath, SESSION_DAYS,
};
