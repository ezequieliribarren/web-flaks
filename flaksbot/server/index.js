// Punto de entrada de FlaksBot. Se monta desde server.js solo si hay base de datos configurada,
// así el sitio sigue funcionando exactamente igual hasta que se activen las variables FLAKSBOT_DB_*.
const express = require('express');

module.exports = function flaksbot() {
  const router = express.Router();
  router.use('/flaksbot/api/admin', require('./admin'));
  return router;
};
