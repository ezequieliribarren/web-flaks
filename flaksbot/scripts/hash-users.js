// Genera, en tu computadora, el JSON de usuarios para FLAKSBOT_SETUP_USERS. Pide cada contraseña oculta;
// solo se imprime (y copia al portapapeles) el hash, nunca la contraseña. No necesita base de datos.
// Uso: node flaksbot/scripts/hash-users.js "--user=email|Nombre|admin" "--user=email2|Nombre2|admin"
const readline = require('readline');
const { spawnSync } = require('child_process');
const sec = require('../server/security');

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => rl.output.write(s.includes(question) ? s : '*'.repeat(s.length === 1 ? 1 : 0));
    rl.question(question, (a) => { rl.close(); process.stdout.write('\n'); resolve(a); });
  });
}

(async () => {
  const specs = process.argv.slice(2).filter((a) => a.startsWith('--user=')).map((a) => a.slice(7).split('|'));
  if (!specs.length) throw new Error('Pasá al menos un --user=email|Nombre|admin');
  const out = [];
  for (const [email, name, role = 'admin'] of specs) {
    if (!email || !name) throw new Error('Cada usuario necesita email y nombre.');
    const pw = await askHidden(`Contraseña para ${email} (mínimo ${sec.MIN_PASSWORD} caracteres): `);
    if (pw !== (await askHidden('Repetila: '))) throw new Error('Las contraseñas no coinciden.');
    const problem = sec.passwordProblem(pw);
    if (problem) throw new Error(problem);
    out.push({ email: email.trim().toLowerCase(), name: name.trim(), role: role === 'operator' ? 'operator' : 'admin', hash: await sec.hashPassword(pw) });
  }
  const json = JSON.stringify(out);
  const copied = process.platform === 'win32' && spawnSync('clip', { input: json }).status === 0;
  console.log('\n' + json + '\n');
  console.log(copied ? 'Copiado al portapapeles: pegalo como valor de FLAKSBOT_SETUP_USERS.' : 'Copiá la línea de arriba como valor de FLAKSBOT_SETUP_USERS.');
})().catch((e) => { console.error('Error:', e.message); process.exitCode = 1; });
