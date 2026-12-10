// Punto de entrada de FlaksBot. Se monta desde server.js solo si hay base de datos configurada,
// así el sitio sigue funcionando exactamente igual hasta que se activen las variables FLAKSBOT_DB_*.
const path = require('path');
const express = require('express');

const WIDGET = path.join(__dirname, '..', 'widget', 'widget.js');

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
  router.use('/flaksbot/api/admin', require('./admin'));
  router.use('/flaksbot/api/public', require('./public'));
  return router;
};
