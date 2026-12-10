// Crea (o repara) un usuario superadmin de FLAKS. La contraseña se pide por teclado, sin mostrarla
// y sin guardarla en ningún archivo ni en el historial de la terminal.
// Uso: npm run flaksbot:superadmin
require('dotenv').config();
const readline = require('readline');
const repo = require('../server/repo');
const sec = require('../server/security');
const db = require('../db/pool');

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => {
        if (s.includes(question)) rl.output.write(s);
        else rl.output.write('*'.repeat(s.length === 1 ? 1 : 0));
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    });
  });
}

(async () => {
  const email = (await ask('Email del superadmin: ')).trim().toLowerCase();
  const name = (await ask('Nombre: ')).trim();
  const pw = await ask(`Contraseña (mínimo ${sec.MIN_PASSWORD} caracteres): `, { hidden: true });
  const pw2 = await ask('Repetí la contraseña: ', { hidden: true });
  if (pw !== pw2) throw new Error('Las contraseñas no coinciden.');
  const id = await repo.globalUsers.create({ email, name, role: 'superadmin', password: pw });
  await repo.auditGlobal(id, 'superadmin_created', { entity: 'user', entityId: id });
  console.log(`Superadmin creado (id ${id}).`);
})()
  .catch((e) => {
    console.error('No se pudo crear:', e.code === 'ER_DUP_ENTRY' ? 'ese email ya existe.' : e.message);
    process.exitCode = 1;
  })
  .finally(() => db.close());
