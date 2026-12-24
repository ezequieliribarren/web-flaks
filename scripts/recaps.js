// Herramientas para los recaps privados de clientes. Se corren en tu computadora, dentro de la carpeta del sitio.
//   node scripts/recaps.js clave
//       Genera la clave maestra (RECAPS_KEY). Se hace una sola vez para todos los clientes.
//   node scripts/recaps.js hash
//       Pide la contraseña de un cliente (oculta) e imprime su hash para RECAP_PASS_<CLIENTE>.
//   node scripts/recaps.js cifrar <cliente>/<recap> <archivo.json>
//       Cifra los datos del recap con RECAPS_KEY (del .env) y los guarda en data/recaps/<cliente>/<recap>.enc.
//   node scripts/recaps.js preparar <cliente>/<recap>
//       Todo en uno: busca el JSON (recaps-privados/, Descargas o Escritorio), pide la contraseña sin mostrarla,
//       crea RECAPS_KEY si no existe, cifra, guarda las variables en el .env, sube el .enc a la rama con git
//       e imprime las 2 variables para pegar en Hostinger.
//   node scripts/recaps.js actualizar <cliente>/<recap>
//       Para cambiar los datos de un recap que ya existe: toma el JSON más nuevo (Descargas, Escritorio o
//       recaps-privados/), lo cifra con la RECAPS_KEY del .env y lo sube con git. No toca la contraseña.
// Nunca subas el JSON en claro: el repositorio es público. Guardalo en recaps-privados/ (está en .gitignore).
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');
const { spawnSync } = require('child_process');
const recaps = require('../lib/recaps');

const copy = (text) => process.platform === 'win32' && spawnSync('clip', { input: text }).status === 0;

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => rl.output.write(s.includes(question) ? s : '*'.repeat(s.length === 1 ? 1 : 0));
    rl.question(question, (a) => { rl.close(); process.stdout.write('\n'); resolve(a); });
  });
}

(async () => {
  const [cmd, target, file] = process.argv.slice(2);

  if (cmd === 'clave') {
    const key = crypto.randomBytes(32).toString('base64');
    console.log('\nRECAPS_KEY=' + key + '\n');
    console.log(copy(key) ? 'La clave quedó copiada al portapapeles.' : 'Copiá el valor de arriba.');
    console.log('Guardala en el .env y en las variables de entorno de Hostinger. Si la perdés, hay que volver a cifrar los recaps.');
    return;
  }

  if (cmd === 'hash') {
    const pw = await askHidden('Contraseña del cliente (mínimo 12 caracteres): ');
    if (pw.length < 12) throw new Error('La contraseña debe tener al menos 12 caracteres.');
    if (pw !== (await askHidden('Repetila: '))) throw new Error('Las contraseñas no coinciden.');
    const hash = await recaps.hashPassword(pw);
    console.log('\n' + hash + '\n');
    console.log(copy(hash) ? 'El hash quedó copiado al portapapeles.' : 'Copiá el hash de arriba.');
    console.log('Pegalo como valor de RECAP_PASS_<CLIENTE>, por ejemplo RECAP_PASS_TENTACIONES.');
    return;
  }

  if (cmd === 'cifrar') {
    const [cliente, recap] = String(target || '').split('/');
    if (!recaps.validSlug(cliente) || !recaps.validSlug(recap)) throw new Error('Usá cliente/recap en minúsculas, por ejemplo tentaciones/recap-2026.');
    if (!file) throw new Error('Falta el archivo JSON con los datos.');
    if (!recaps.masterKey()) throw new Error('Falta RECAPS_KEY en el .env (generala con: node scripts/recaps.js clave).');
    const data = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
    const out = recaps.filePath(cliente, recap);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, recaps.encrypt(data, recaps.subKey('recaps:datos')) + '\n');
    recaps.loadData(cliente, recap); // comprobación: se vuelve a abrir con la misma clave
    console.log('Listo: ' + path.relative(process.cwd(), out));
    console.log('La página va a estar en /clientes/' + cliente + '/' + recap + ' cuando cargues ' + recaps.envName(cliente) + '.');
    return;
  }

  if (cmd === 'preparar') {
    const [cliente, recap] = String(target || '').split('/');
    if (!recaps.validSlug(cliente) || !recaps.validSlug(recap)) throw new Error('Usá cliente/recap en minúsculas, por ejemplo tentaciones/recap-2026.');
    const root = path.join(__dirname, '..');
    const name = `${cliente}-${recap}.json`;
    const home = require('os').homedir();
    const where = [path.join(root, 'recaps-privados'), path.join(home, 'Downloads'), path.join(home, 'Descargas'),
      path.join(home, 'OneDrive', 'Desktop', 'FLAKS'), path.join(home, 'OneDrive', 'Desktop'), path.join(home, 'Desktop')];
    const found = where.map((d) => path.join(d, name)).find((f) => fs.existsSync(f));
    if (!found) throw new Error(`No encontré ${name}. Bajalo del chat a la carpeta Descargas y volvé a correr el comando.`);
    const priv = path.join(root, 'recaps-privados', name);
    if (found !== priv) { fs.mkdirSync(path.dirname(priv), { recursive: true }); fs.copyFileSync(found, priv); }
    const data = JSON.parse(fs.readFileSync(priv, 'utf8'));
    console.log('Datos: ' + found);

    // .env: se conserva RECAPS_KEY si ya existe (si cambia, hay que volver a cifrar todos los recaps).
    const envFile = path.join(root, '.env');
    let env = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '';
    const setVar = (k, v) => {
      const line = `${k}=${v}`;
      const re = new RegExp(`^${k}=.*$`, 'm');
      env = re.test(env) ? env.replace(re, () => line) : env + (env && !env.endsWith('\n') ? '\n' : '') + line + '\n';
      process.env[k] = v;
    };
    if (!recaps.masterKey()) setVar('RECAPS_KEY', crypto.randomBytes(32).toString('base64'));

    const pw = await askHidden(`Elegí la contraseña para ${cliente} (mínimo 12 caracteres): `);
    if (pw.length < 12) throw new Error('La contraseña debe tener al menos 12 caracteres.');
    if (pw !== (await askHidden('Repetila: '))) throw new Error('Las contraseñas no coinciden.');
    setVar(recaps.envName(cliente), await recaps.hashPassword(pw));
    fs.writeFileSync(envFile, env);

    const out = recaps.filePath(cliente, recap);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, recaps.encrypt(data, recaps.subKey('recaps:datos')) + '\n');
    recaps.loadData(cliente, recap);
    const rel = path.relative(root, out).split(path.sep).join('/');
    console.log('Cifrado: ' + rel);

    const git = (...a) => spawnSync('git', a, { cwd: root, stdio: 'inherit' }).status === 0;
    const committed = git('add', rel) && git('commit', '-m', `Recap ${cliente} ${recap} (datos cifrados)`);
    const pushed = committed && git('push');
    console.log(pushed ? 'Subido a la rama con git.' : committed ? 'Quedó guardado en git pero no se pudo subir: corré git push.' : `No pude guardarlo en git: hacé git add ${rel}, git commit y git push.`);

    const lines = `RECAPS_KEY=${process.env.RECAPS_KEY}\n${recaps.envName(cliente)}=${process.env[recaps.envName(cliente)]}`;
    console.log('\nPegá estas 2 variables en Hostinger (variables de entorno de la app Node.js):\n\n' + lines + '\n');
    if (copy(lines)) console.log('También quedaron copiadas al portapapeles.');
    return;
  }

  if (cmd === 'actualizar') {
    const [cliente, recap] = String(target || '').split('/');
    if (!recaps.validSlug(cliente) || !recaps.validSlug(recap)) throw new Error('Usá cliente/recap en minúsculas, por ejemplo tentaciones/recap-2026.');
    if (!recaps.masterKey()) throw new Error('Falta RECAPS_KEY en el .env. Si es la primera vez, usá: node scripts/recaps.js preparar ' + target);
    const root = path.join(__dirname, '..');
    const name = `${cliente}-${recap}.json`;
    const home = require('os').homedir();
    const where = [path.join(root, 'recaps-privados'), path.join(home, 'Downloads'), path.join(home, 'Descargas'),
      path.join(home, 'OneDrive', 'Desktop', 'FLAKS'), path.join(home, 'OneDrive', 'Desktop'), path.join(home, 'Desktop')];
    // Si hay varias copias, gana la más nueva (la que acabás de bajar del chat).
    const found = where.map((d) => path.join(d, name)).filter((f) => fs.existsSync(f))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
    if (!found) throw new Error(`No encontré ${name}. Bajalo del chat a la carpeta Descargas y volvé a correr el comando.`);
    const data = JSON.parse(fs.readFileSync(found, 'utf8'));
    const priv = path.join(root, 'recaps-privados', name);
    if (found !== priv) { fs.mkdirSync(path.dirname(priv), { recursive: true }); fs.copyFileSync(found, priv); }
    console.log('Datos: ' + found);
    const out = recaps.filePath(cliente, recap);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, recaps.encrypt(data, recaps.subKey('recaps:datos')) + '\n');
    recaps.loadData(cliente, recap);
    const rel = path.relative(root, out).split(path.sep).join('/');
    console.log('Cifrado: ' + rel);
    const git = (...a) => spawnSync('git', a, { cwd: root, stdio: 'inherit' }).status === 0;
    const committed = git('add', rel) && git('commit', '-m', `Recap ${cliente} ${recap}: datos actualizados (cifrados)`);
    const pushed = committed && git('push');
    console.log(pushed ? 'Listo: subido a la rama con git. La contraseña sigue igual.' : committed ? 'Quedó guardado en git pero no se pudo subir: corré git push.' : `No pude guardarlo en git: hacé git add ${rel}, git commit y git push.`);
    return;
  }

  console.log('Uso: node scripts/recaps.js clave | hash | cifrar <cliente>/<recap> <archivo.json> | preparar <cliente>/<recap> | actualizar <cliente>/<recap>');
})().catch((e) => { console.error('Error:', e.message); process.exitCode = 1; });
