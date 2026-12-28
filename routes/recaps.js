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

// Cerrar sesión: borra la cookie de ese cliente y vuelve al inicio del sitio.
router.post('/clientes/:cliente/salir', privateHeaders, (req, res, next) => {
  const { cliente } = req.params;
  if (!recaps.validSlug(cliente)) return next('route');
  res.append('Set-Cookie', recaps.cookieHeader(recaps.cookieName(cliente), '', { maxAgeSec: 0, path: `/clientes/${cliente}`, secure: secure(req) }));
  res.redirect(303, '/');
});

module.exports = router;
