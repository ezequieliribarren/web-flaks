// Crea un usuario de una empresa (admin u operador). La contraseña se pide por teclado, oculta,
// y no se guarda en ningún archivo ni en el historial de la terminal.
// Uso: npm run flaksbot:user -- --email=persona@flaks.com.ar --name="Nombre" [--role=admin|operator] [--tenant=1]
require('dotenv').config();
const readline = require('readline');
const repo = require('../server/repo');
const sec = require('../server/security');
const db = require('../db/pool');

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)=(.*)$/);
    return m ? [m[1], m[2]] : [a, true];
  })
);

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s);
      else rl.output.write('*'.repeat(s.length === 1 ? 1 : 0));
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

(async () => {
  const email = String(args.email || '').trim().toLowerCase();
  const name = String(args.name || '').trim();
  const role = args.role || 'operator';
  const tenantId = parseInt(args.tenant || '1', 10);
  if (!email || !name) throw new Error('Faltan --email y --name.');
  if (!['admin', 'operator'].includes(role)) throw new Error('--role debe ser admin u operator.');
  const pw = await askHidden(`Contraseña para ${email} (mínimo ${sec.MIN_PASSWORD} caracteres): `);
  const pw2 = await askHidden('Repetí la contraseña: ');
  if (pw !== pw2) throw new Error('Las contraseñas no coinciden.');
  const problem = sec.passwordProblem(pw);
  if (problem) throw new Error(problem);
  const id = await repo.globalUsers.create({ tenantId, email, name, role, password: pw });
  await repo.forTenant(tenantId).audit(null, 'user_created', { entity: 'user', entityId: id });
  console.log(`Usuario creado (id ${id}, rol ${role}, empresa ${tenantId}).`);
})()
  .catch((e) => {
    console.error('No se pudo crear:', e.code === 'ER_DUP_ENTRY' ? 'ese email ya existe.' : e.message);
    process.exitCode = 1;
  })
  .finally(() => db.close());
