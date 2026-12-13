// Horario de atención: lunes a viernes de 9:00 a 18:00 (hora de Argentina, UTC-3).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { enHorario } = require('../../lib/horario');
const fs = require('node:fs');
const path = require('node:path');

test('bordes del horario (hora de Argentina)', () => {
  assert.equal(enHorario(new Date('2026-12-14T11:59:00Z')), false, 'lunes 8:59');
  assert.equal(enHorario(new Date('2026-12-14T12:00:00Z')), true, 'lunes 9:00');
  assert.equal(enHorario(new Date('2026-12-14T20:59:00Z')), true, 'lunes 17:59');
  assert.equal(enHorario(new Date('2026-12-14T21:00:00Z')), false, 'lunes 18:00');
  assert.equal(enHorario(new Date('2026-12-18T15:00:00Z')), true, 'viernes 12:00');
  assert.equal(enHorario(new Date('2026-12-12T15:00:00Z')), false, 'sábado');
  assert.equal(enHorario(new Date('2026-12-13T15:00:00Z')), false, 'domingo');
  assert.equal(enHorario(new Date('2026-12-15T02:30:00Z')), false, 'martes 23:30 en Argentina');
});

test('el widget y main.js usan el mismo criterio y los textos pedidos', () => {
  const w = fs.readFileSync(path.join(__dirname, '../widget/widget.js'), 'utf8');
  const m = fs.readFileSync(path.join(__dirname, '../../public/js/main.js'), 'utf8');
  for (const code of [w, m]) assert.match(code, /America\/Argentina\/Buenos_Aires/);
  assert.match(w, /Solemos responder en 4 minutos\./);
  assert.match(w, /Te respondemos a la brevedad\./);
  assert.ok(!/menos de 4 minutos/.test(w), 'ya no promete 4 minutos fuera de horario');
});
