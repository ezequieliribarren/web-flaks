// /clientes/<cliente>/<recap>: recaps privados con contraseña por cliente.
// Fuera del sitemap, sin links desde la web, con noindex en meta y en X-Robots-Tag, y sin caché.
// No se bloquea /clientes en robots.txt a propósito: si Google no puede entrar, no ve el noindex.
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const recaps = require('../lib/recaps');

const router = express.Router();

// Intentos fallidos por IP: 5 cada 15 minutos (los aciertos no cuentan).
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === 'production' ? 5 : 50,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => login(req, res, 429, 'Hubo muchos intentos desde tu conexión. Probá de nuevo en 15 minutos.'),
});

function privateHeaders(req, res, next) {
  res.set({
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Cache-Control': 'no-store, private',
    'Referrer-Policy': 'no-referrer',
  });
  next();
}

function exists(req, res, next) {
  const { cliente, recap } = req.params;
  if (!recaps.available(cliente, recap)) return next('route');
  next();
}

const secure = (req) => req.secure || process.env.NODE_ENV === 'production';

function login(req, res, status = 200, error = '') {
  res.status(status).render('recap-login', { layout: false, error, action: req.originalUrl.split('?')[0] });
}

router.get('/clientes/:cliente/:recap', privateHeaders, exists, (req, res, next) => {
  const { cliente, recap } = req.params;
  if (!recaps.validSession(cliente, recaps.readCookie(req, recaps.cookieName(cliente)))) return login(req, res);
  let data;
  try {
    data = recaps.loadData(cliente, recap);
  } catch (e) {
    return next(e);
  }
  // El JSON va embebido solo después de validar la sesión; "<" se escapa para que no pueda cerrar el script.
  // La lista de deseos guardada viaja con los datos, y la página sabe a dónde mandar los cambios.
  if (Array.isArray(data.paradas) && data.paradas.some((p) => p && p.deseos)) {
    const notas = recaps.loadNotes(cliente, recap);
    if (notas && Array.isArray(notas.items)) data.deseosGuardados = notas;
    data.deseosUrl = `/clientes/${cliente}/${recap}/deseos`;
  }
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  // Plantilla de logros (tarjetas) si los datos traen "logros", de grupo (paneles por parada) si traen "paradas";
  // si no, la plantilla detallada.
  const view = Array.isArray(data.logros) ? 'recap-logros' : Array.isArray(data.paradas) ? 'recap-grupo' : 'recap';
  res.render(view, { layout: false, data, json, logout: `/clientes/${cliente}/salir` });
});

router.post(
  '/clientes/:cliente/:recap',
  privateHeaders,
  exists,
  limiter,
  express.urlencoded({ extended: false, limit: '2kb' }),
  async (req, res) => {
    const { cliente } = req.params;
    const ok = await recaps.verifyPassword(String((req.body && req.body.clave) || ''), recaps.passHash(cliente));
    if (!ok) return login(req, res, 401, 'La contraseña no es correcta.');
    const s = recaps.newSession(cliente);
    res.append('Set-Cookie', recaps.cookieHeader(recaps.cookieName(cliente), s.value, { maxAgeSec: s.maxAgeSec, path: `/clientes/${cliente}`, secure: secure(req) }));
    res.redirect(303, req.originalUrl.split('?')[0]);
  }
);

// Guardar la lista de deseos: solo con sesión válida de ese cliente y desde el mismo sitio.
const deseosLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });
function sameOrigin(req) {
  const o = req.get('origin');
  if (!o) return req.get('sec-fetch-site') === 'same-origin';
  try { return new URL(o).host === req.get('host'); } catch { return false; }
}
router.post(
  '/clientes/:cliente/:recap/deseos',
  privateHeaders,
  exists,
  deseosLimiter,
  express.json({ limit: '8kb' }),
  (req, res) => {
    const { cliente, recap } = req.params;
    if (!recaps.validSession(cliente, recaps.readCookie(req, recaps.cookieName(cliente)))) return res.status(401).json({ ok: false });
    if (!sameOrigin(req)) return res.status(403).json({ ok: false });
    const raw = req.body && Array.isArray(req.body.items) ? req.body.items : null;
    if (!raw || raw.length > 40) return res.status(400).json({ ok: false });
    const items = raw
      .map((it) => ({ t: String((it && it.t) || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 160), ok: !!(it && it.ok) }))
      .filter((it) => it.t);
    const at = new Date().toISOString();
    try {
      recaps.saveNotes(cliente, recap, { items, at });
    } catch (e) {
      return res.status(500).json({ ok: false });
    }
    res.json({ ok: true, at });
  }
);

// Cerrar sesión: borra la cookie de ese cliente y vuelve al inicio del sitio.
router.post('/clientes/:cliente/salir', privateHeaders, (req, res, next) => {
  const { cliente } = req.params;
  if (!recaps.validSlug(cliente)) return next('route');
  res.append('Set-Cookie', recaps.cookieHeader(recaps.cookieName(cliente), '', { maxAgeSec: 0, path: `/clientes/${cliente}`, secure: secure(req) }));
  res.redirect(303, '/');
});

module.exports = router;
