// Genera la portada de cada guía del blog (data/blog/*.json) con el mismo estilo de las imágenes OG.
// Uso: npm run blog:covers            (todas)        |  node scripts/blog-covers.mjs <slug> ...   (solo algunas)
// Salida: public/img/blog/<slug>.jpg (1200×630, para redes/OG) y <slug>-600.webp (tarjetas del blog).
// Opcional en el JSON de la guía: "cover": { "title": "Texto más corto", "accent": "palabras en verde" }.
import { chromium } from 'playwright';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
const font = 'data:font/woff2;base64,' + fs.readFileSync(path.join(pub, 'fonts', 'inter-var.woff2')).toString('base64');
const wordmark = 'data:image/png;base64,' + fs.readFileSync(path.join(pub, 'img', 'brand', 'logo-wordmark.png')).toString('base64');

const TOPICS = {
  'landing-page': 'Landing pages', 'sitio-web': 'Sitios web', 'tienda-digital': 'Tiendas online',
  'redes-sociales': 'Redes sociales', 'pauta-publicitaria': 'Publicidad online', 'whatsapp-bots': 'WhatsApp y bots',
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Título con las últimas palabras en verde (o las que indique cover.accent).
function titleHtml(post) {
  const t = (post.cover && post.cover.title) || post.title;
  const acc = post.cover && post.cover.accent;
  if (acc && t.includes(acc)) return esc(t).replace(esc(acc), `<em>${esc(acc)}</em>`);
  const w = t.split(' ');
  const n = Math.min(3, Math.max(1, Math.floor(w.length / 3)));
  return `${esc(w.slice(0, -n).join(' '))} <em>${esc(w.slice(-n).join(' '))}</em>`;
}
const size = (t) => (t.length > 70 ? 66 : t.length > 52 ? 76 : 88);

const html = (post, i) => {
  const plain = (post.cover && post.cover.title) || post.title;
  const glow = i % 2 ? '12% 12%' : '88% 20%';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Inter; src: url('${font}') format('woff2'); font-weight: 100 900; }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; font-family: Inter, sans-serif; color: #fff; overflow: hidden;
  background: radial-gradient(60% 80% at ${glow}, rgba(0,255,127,.22), transparent 60%),
              radial-gradient(70% 70% at ${i % 2 ? '90% 100%' : '10% 100%'}, rgba(123,92,255,.35), transparent 60%), #150F2E; }
.wrap { position: absolute; inset: 0; padding: 64px 80px; display: flex; flex-direction: column; justify-content: space-between; }
.top img { height: 52px; display: block; }
.eyebrow { font-size: 22px; font-weight: 600; letter-spacing: 6px; text-transform: uppercase; color: #00FF7F; display: flex; align-items: center; gap: 16px; }
.eyebrow::before { content: ''; width: 44px; height: 4px; background: #00FF7F; transform: skewX(-30deg); }
h1 { font-size: ${size(plain)}px; line-height: .98; font-weight: 900; letter-spacing: -3.5px; max-width: 1020px; margin-top: 22px; }
h1 em { font-style: normal; color: #00FF7F; }
.bottom { display: flex; justify-content: space-between; align-items: flex-end; font-size: 26px; color: #B7B0D6; }
.url { color: #fff; font-weight: 700; }
.rays { position: absolute; right: 60px; top: 80px; display: grid; gap: 16px; justify-items: end; }
.rays i { display: block; height: 8px; border-radius: 4px; background: #00FF7F; transform: skewX(-30deg); }
</style></head><body>
<div class="rays"><i style="width:220px"></i><i style="width:150px;opacity:.7"></i><i style="width:90px;opacity:.45"></i></div>
<div class="wrap">
  <div class="top"><img src="${wordmark}" alt=""></div>
  <div><p class="eyebrow">${esc(TOPICS[post.service] || 'Marketing digital')}</p><h1>${titleHtml(post)}</h1></div>
  <div class="bottom"><span>Guía de FLAKS · Blog</span><span class="url">flaks.com.ar/blog</span></div>
</div></body></html>`;
};

const dir = path.join(root, 'data', 'blog');
const only = process.argv.slice(2);
const posts = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))
  .sort((a, b) => a.slug.localeCompare(b.slug)).filter((p) => !only.length || only.includes(p.slug));
fs.mkdirSync(path.join(pub, 'img', 'blog'), { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
let i = 0;
for (const p of posts) {
  await page.setContent(html(p, i++), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const buf = await page.screenshot({ type: 'png' });
  await sharp(buf).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(pub, 'img', 'blog', `${p.slug}.jpg`));
  await sharp(buf).resize(600).webp({ quality: 80 }).toFile(path.join(pub, 'img', 'blog', `${p.slug}-600.webp`));
  console.log('blog/' + p.slug);
}
await browser.close();
