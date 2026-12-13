// Punto de entrada de FlaksBot. Se monta desde server.js solo si hay base de datos configurada,
// así el sitio sigue funcionando exactamente igual hasta que se activen las variables FLAKSBOT_DB_*.
const fs = require('fs');
const path = require('path');
const express = require('express');

const WIDGET = path.join(__dirname, '..', 'widget', 'widget.js');
const PANEL_DIR = path.join(__dirname, '..', 'panel');

module.exports = function flaksbot() {
  const router = express.Router();
  // El widget se carga también desde sitios de clientes: por eso se permite el uso entre orígenes.
  router.get('/flaksbot/widget.js', (req, res) => {
    res.set({
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Cache-Control': process.env.NODE_ENV === 'production' ? 'public, max-age=300' : 'no-store',
    });
    res.type('application/javascript').sendFile(WIDGET);
  });
  // Panel de atención: página privada (sin indexar). El nonce de la CSP del sitio se inserta en cada respuesta.
  const panelHtml = () => fs.readFileSync(path.join(PANEL_DIR, 'panel.html'), 'utf8');
  router.get('/flaksbot/panel', (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Frame-Options': 'DENY' });
    res.type('html').send(panelHtml().replace('{{nonce}}', res.locals.nonce || ''));
  });
  router.get('/flaksbot/panel.js', (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    res.type('application/javascript').sendFile(path.join(PANEL_DIR, 'panel.js'));
  });
  // Instalación única (solo con FLAKSBOT_SETUP=1). Un error acá nunca tira el sitio.
  if (process.env.FLAKSBOT_SETUP === '1') require('./setup').runSetup().catch((e) => console.error('[flaksbot:setup] error:', e.message));
  router.use('/flaksbot/api/admin', require('./admin'));
  router.use('/flaksbot/api/public', require('./public'));
  return router;
};
