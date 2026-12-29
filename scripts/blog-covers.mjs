// Genera la portada de cada guía del blog (data/blog/*.json) con el mismo estilo de las imágenes OG.
// Uso: npm run blog:covers                         (todas, estilo gráfico)
//      node scripts/blog-covers.mjs <slug> ...      (solo algunas)
//      node scripts/blog-covers.mjs --estilo=ilustraciones   (versión anterior: fondo oscuro con ilustración)
// Salida: public/img/blog/<slug>.jpg (1200×630 CON título, para compartir en redes/OG)
//         y <slug>-600.webp (tarjetas del blog: ilustración SIN texto, porque el título ya está en la tarjeta).
// Opcional en el JSON de la guía: "cover": { "title": "Texto más corto", "accent": "palabras en verde",
//   "scene": "landing|site|cart|social|ads|chat|bot|checklist|search|people|versus", "pair": ["phone","browser"], "badge": "$", "chip": "Anuncio" }.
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


// ---------- Ilustraciones (sin texto) para las tarjetas ----------
const SCENES = {
  'checklist-antes-de-lanzar-google-ads': { scene: 'checklist', chip: 'Anuncio' },
  'como-elegir-agencia-redes-sociales': { scene: 'people' },
  'como-vender-por-whatsapp-con-tu-sitio-web': { scene: 'chat' },
  'cuanto-cuesta-un-bot-de-whatsapp': { scene: 'bot', badge: '$' },
  'cuanto-cuesta-un-community-manager': { scene: 'social', badge: '$' },
  'cuanto-cuesta-una-pagina-web-en-argentina': { scene: 'site', badge: '$' },
  'google-ads-para-pymes': { scene: 'ads' },
  'landing-page-o-instagram-para-vender': { scene: 'versus', pair: ['phone', 'browser'] },
  'landing-page-o-sitio-web': { scene: 'versus', pair: ['browser', 'site'] },
  'landing-page-para-google-ads': { scene: 'landingads' },
  'que-es-una-landing-page': { scene: 'landing' },
  'seo-basico-sitio-web-checklist': { scene: 'search' },
  'tienda-nube-o-woocommerce': { scene: 'cart' },
};
const BY_TOPIC = { 'landing-page': 'landing', 'sitio-web': 'site', 'tienda-digital': 'cart', 'redes-sociales': 'social', 'pauta-publicitaria': 'ads', 'whatsapp-bots': 'chat' };

const C = { ink: '#150F2E', paper: '#F4F1FF', lilac: '#E3DCFF', soft: '#B7B0D6', violet: '#7B5CFF', deep: '#5A2BEA', green: '#00FF7F', amber: '#FFE36B', pink: '#FF7A90' };
const dots = (x, y) => `<circle cx="${x}" cy="${y}" r="5" fill="${C.pink}"/><circle cx="${x + 20}" cy="${y}" r="5" fill="${C.amber}"/><circle cx="${x + 40}" cy="${y}" r="5" fill="${C.green}"/>`;
const win = (w, h, inner) => `<rect width="${w}" height="${h}" rx="22" fill="${C.paper}"/><path d="M0 22a22 22 0 0 1 22-22h${w - 44}a22 22 0 0 1 22 22v18H0z" fill="${C.lilac}"/>${dots(26, 20)}${inner}`;
const bar = (x, y, w, h = 12, f = C.ink, o = 1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${f}" opacity="${o}"/>`;

// Cada glifo se dibuja en su propio espacio y se escala/posiciona en la escena.
const G = {
  browser: { w: 360, h: 260, svg: win(360, 260, `${bar(28, 70, 170, 18)}${bar(28, 98, 130, 18)}${bar(28, 134, 150, 8, C.soft)}${bar(28, 150, 120, 8, C.soft)}<rect x="28" y="182" width="104" height="34" rx="17" fill="${C.green}"/>
    <rect x="222" y="64" width="112" height="140" rx="18" fill="url(#gv)"/><circle cx="278" cy="110" r="22" fill="#fff" opacity=".45"/><path d="M222 190l40-40 26 26 18-16 28 30v14a18 18 0 0 1-18 18H240a18 18 0 0 1-18-18z" fill="#fff" opacity=".35"/>`) },
  site: { w: 360, h: 260, svg: win(360, 260, `${bar(28, 56, 44, 10, C.soft)}${bar(84, 56, 44, 10, C.soft)}${bar(140, 56, 44, 10, C.soft)}<rect x="272" y="50" width="60" height="22" rx="11" fill="${C.green}"/>
    <rect x="28" y="84" width="304" height="62" rx="14" fill="url(#gv)"/>${bar(46, 102, 120, 12, '#fff', .9)}${bar(46, 122, 84, 8, '#fff', .55)}
    ${[28, 134, 240].map((x) => `<rect x="${x}" y="160" width="92" height="76" rx="12" fill="#fff"/><circle cx="${x + 20}" cy="182" r="10" fill="${C.green}"/>${bar(x + 12, 204, 68, 8, C.ink, .8)}${bar(x + 12, 218, 46, 6, C.soft)}`).join('')}`) },
  phone: { w: 200, h: 380, svg: `<rect width="200" height="380" rx="34" fill="${C.paper}"/><rect x="72" y="12" width="56" height="8" rx="4" fill="${C.soft}"/>
    <circle cx="36" cy="54" r="14" fill="url(#gv)"/>${bar(60, 44, 70, 9)}${bar(60, 60, 44, 7, C.soft)}
    <rect x="16" y="82" width="168" height="130" rx="16" fill="url(#gv)"/><circle cx="62" cy="122" r="16" fill="#fff" opacity=".45"/><path d="M16 190l50-46 34 34 26-22 58 52v6a16 16 0 0 1-16 16H32a16 16 0 0 1-16-16z" fill="#fff" opacity=".3"/>
    <g transform="translate(0 18)"><path d="M38 236c-9-9-20-16-20-27a12 12 0 0 1 20-8 12 12 0 0 1 20 8c0 11-11 18-20 27z" fill="${C.green}" transform="translate(2 0)"/><rect x="82" y="214" width="26" height="22" rx="9" fill="${C.lilac}"/><path d="M124 226l26-12-8 24-6-8z" fill="${C.lilac}"/></g>
    ${[0, 1, 2].map((r) => [0, 1, 2].map((c) => `<rect x="${16 + c * 58}" y="${268 + r * 36}" width="52" height="30" rx="8" fill="${(r + c) % 2 ? C.lilac : C.soft}" opacity=".75"/>`).join('')).join('')}` },
  chat: { w: 200, h: 380, svg: `<rect width="200" height="380" rx="34" fill="${C.paper}"/><path d="M0 34a34 34 0 0 1 34-34h132a34 34 0 0 1 34 34v36H0z" fill="#12b886"/><circle cx="40" cy="42" r="16" fill="#fff"/>${bar(66, 32, 80, 10, '#fff')}${bar(66, 50, 50, 7, '#fff', .6)}
    <rect x="16" y="94" width="120" height="52" rx="18" fill="#fff"/>${bar(32, 108, 88, 8, C.soft)}${bar(32, 124, 60, 8, C.soft)}
    <rect x="64" y="160" width="120" height="52" rx="18" fill="${C.green}"/>${bar(80, 174, 88, 8, C.ink, .55)}${bar(80, 190, 50, 8, C.ink, .55)}
    <rect x="16" y="226" width="136" height="64" rx="18" fill="#fff"/>${bar(32, 242, 100, 8, C.soft)}${bar(32, 258, 80, 8, C.soft)}${bar(32, 274, 40, 8, C.soft)}
    <rect x="16" y="318" width="168" height="40" rx="20" fill="#fff"/><circle cx="160" cy="338" r="14" fill="${C.green}"/><path d="M154 338h12M161 332l6 6-6 6" stroke="${C.ink}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` },
  bot: { w: 340, h: 380, svg: `<line x1="170" y1="12" x2="170" y2="52" stroke="${C.soft}" stroke-width="8" stroke-linecap="round"/><circle cx="170" cy="12" r="14" fill="${C.green}"/>
    <rect x="50" y="52" width="240" height="190" rx="52" fill="${C.paper}"/><rect x="74" y="80" width="192" height="104" rx="34" fill="${C.ink}"/>
    <circle cx="128" cy="132" r="16" fill="${C.green}"/><circle cx="212" cy="132" r="16" fill="${C.green}"/><rect x="140" y="160" width="60" height="9" rx="4.5" fill="${C.green}" opacity=".8"/>
    <rect x="18" y="116" width="26" height="62" rx="13" fill="${C.violet}"/><rect x="296" y="116" width="26" height="62" rx="13" fill="${C.violet}"/>
    <path d="M100 242h140v40a24 24 0 0 1-24 24h-92a24 24 0 0 1-24-24z" fill="${C.lilac}"/><circle cx="170" cy="274" r="14" fill="${C.green}"/>
    <rect x="-10" y="318" width="170" height="52" rx="20" fill="#fff"/>${bar(8, 334, 110, 8, C.soft)}${bar(8, 350, 70, 8, C.soft)}
    <rect x="180" y="330" width="170" height="44" rx="20" fill="${C.green}"/>${bar(198, 346, 120, 8, C.ink, .55)}` },
  cart: { w: 380, h: 340, svg: `<path d="M0 20h56l46 188h192l36-132H84" fill="none" stroke="${C.green}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M92 86h268l-28 106H116z" fill="${C.paper}"/>
    <rect x="118" y="108" width="62" height="62" rx="12" fill="url(#gv)"/><rect x="194" y="120" width="54" height="50" rx="10" fill="${C.green}"/><rect x="262" y="104" width="56" height="66" rx="12" fill="${C.amber}"/>
    <circle cx="140" cy="262" r="26" fill="${C.paper}" stroke="${C.ink}" stroke-width="10"/><circle cx="268" cy="262" r="26" fill="${C.paper}" stroke="${C.ink}" stroke-width="10"/>
    <circle cx="334" cy="40" r="30" fill="${C.green}"/><path d="M319 41l11 11 20-22" stroke="${C.ink}" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` },
  checklist: { w: 260, h: 340, svg: `<rect width="260" height="340" rx="28" fill="${C.paper}"/><rect x="70" y="-16" width="120" height="44" rx="16" fill="${C.violet}"/><rect x="98" y="-4" width="64" height="12" rx="6" fill="${C.paper}"/>
    ${[0, 1, 2, 3].map((i) => `<circle cx="52" cy="${86 + i * 58}" r="18" fill="${i < 3 ? C.green : C.lilac}"/>${i < 3 ? `<path d="M43 ${86 + i * 58}l7 7 12-14" stroke="${C.ink}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` : ''}${bar(84, 78 + i * 58, 132 - i * 12, 12, C.ink, .85)}${bar(84, 96 + i * 58, 92 - i * 6, 7, C.soft)}`).join('')}` },
  magnifier: { w: 260, h: 260, svg: `<circle cx="104" cy="104" r="84" fill="${C.ink}" fill-opacity=".55" stroke="${C.green}" stroke-width="20"/><line x1="166" y1="166" x2="244" y2="244" stroke="${C.green}" stroke-width="26" stroke-linecap="round"/>
    ${bar(52, 72, 104, 12, '#fff', .9)}${bar(52, 98, 80, 9, '#fff', .55)}${bar(52, 120, 96, 9, '#fff', .55)}<circle cx="154" cy="62" r="9" fill="${C.amber}"/>` },
  ad: { w: 400, h: 150, svg: `<rect width="400" height="150" rx="22" fill="${C.paper}"/><rect x="24" y="22" width="74" height="24" rx="12" fill="${C.green}"/>${bar(36, 30, 50, 8, C.ink, .7)}${bar(24, 62, 300, 16, C.deep)}${bar(24, 90, 340, 9, C.soft)}${bar(24, 108, 260, 9, C.soft)}` },
  chart: { w: 300, h: 260, svg: `<rect width="300" height="260" rx="26" fill="${C.paper}"/>
    ${[56, 92, 132, 176].map((h, i) => `<rect x="${36 + i * 62}" y="${224 - h}" width="42" height="${h}" rx="10" fill="${i === 3 ? C.green : C.violet}"/>`).join('')}
    <path d="M44 140l62-34 62 22 90-86" stroke="${C.ink}" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M236 52h34v34" stroke="${C.ink}" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` },
  people: { w: 400, h: 300, svg: `${[[70, C.violet], [200, C.green], [330, C.amber]].map(([x, f], i) => `<circle cx="${x}" cy="${i === 1 ? 142 : 156}" r="${i === 1 ? 52 : 44}" fill="${C.paper}"/><path d="M${x - (i === 1 ? 84 : 70)} ${i === 1 ? 290 : 280}a${i === 1 ? 84 : 70} ${i === 1 ? 84 : 70} 0 0 1 ${i === 1 ? 168 : 140} 0z" fill="${f}"/>`).join('')}
    <rect x="236" y="-14" width="150" height="62" rx="22" fill="#fff"/><path d="M262 46l-8 22 24-14z" fill="#fff"/>${bar(256, 8, 104, 9, C.soft)}${bar(256, 26, 70, 9, C.soft)}` },
};

const place = (g, cx, cy, sc, extra = '') => `<g transform="translate(${cx - (G[g].w * sc) / 2} ${cy - (G[g].h * sc) / 2}) scale(${sc})"${extra}>${G[g].svg}</g>`;
const shadow = 'filter="url(#sh)"';
const float = (x, y, r, f, inner = '') => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="${f}"/>${inner}</g>`;
const heart = (c) => `<path d="M0 14c-14-12-24-19-24-30a13 13 0 0 1 24-6 13 13 0 0 1 24 6c0 11-10 18-24 30z" fill="${c}" transform="scale(.85)"/>`;

function scene(name, o) {
  const f = (x) => `<g ${shadow}>${x}</g>`;
  switch (name) {
    case 'landing': return f(place('browser', 600, 330, 1.7)) + float(930, 130, 44, C.green, `<path d="M-14 14l28-28M-4-14h18v18" stroke="${C.ink}" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`) +
      `<path d="M470 420l8 70 18-22 28 38 14-8-26-38 30-4z" fill="${C.ink}" stroke="#fff" stroke-width="6" stroke-linejoin="round" transform="translate(170 -10)"/>`;
    case 'site': return `<g opacity=".5" ${shadow}>${place('site', 540, 290, 1.5)}</g>` + f(place('site', 640, 350, 1.6));
    case 'cart': return f(place('cart', 600, 330, 1.45)) + float(260, 150, 26, C.violet) + float(950, 440, 34, C.amber) + float(320, 470, 18, C.green);
    case 'social': return f(place('phone', 600, 330, 1.38)) + float(410, 190, 40, C.green, heart(C.ink)) + float(820, 250, 34, C.violet, heart('#fff')) + float(850, 440, 26, C.amber) + float(380, 420, 20, C.pink);
    case 'chat': return f(place('chat', 600, 330, 1.38)) + float(410, 200, 36, C.green, `<path d="M-14 -6h28v16h-12l-8 8v-8h-8z" fill="${C.ink}"/>`) + float(840, 250, 30, C.violet) + float(820, 450, 22, C.amber);
    case 'bot': return f(place('bot', 600, 330, 1.38)) + float(930, 150, 24, C.violet) + float(250, 200, 18, C.amber);
    case 'checklist': return f(place('checklist', 600, 335, 1.55)) + float(870, 190, 36, C.green, `<path d="M-14 0l9 9 19-20" stroke="${C.ink}" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`) + float(330, 450, 24, C.violet);
    case 'search': return f(place('browser', 560, 290, 1.5)) + f(place('magnifier', 760, 380, 1.25)) + float(250, 450, 22, C.amber);
    case 'ads': return f(place('ad', 440, 230, 1.35)) + f(place('chart', 760, 380, 1.3)) + float(950, 150, 34, C.green) + float(250, 440, 20, C.violet);
    case 'people': return f(place('people', 600, 340, 1.65)) + float(250, 170, 22, C.green) + float(950, 470, 30, C.violet);
    case 'versus': { const [a, b] = o.pair || ['browser', 'site'];
      return f(place(a, 330, 330, a === 'phone' ? 1.2 : 1.0)) + f(place(b, 870, 330, b === 'phone' ? 1.2 : 1.0)) + `<g transform="translate(600 330)"><circle r="54" fill="${C.green}"/><text y="14" text-anchor="middle" font-family="Inter" font-weight="900" font-size="40" fill="${C.ink}">VS</text></g>`; }
    default: return f(place('browser', 600, 330, 1.7));
  }
}

const artHtml = (post, i) => {
  const o = { ...(SCENES[post.slug] || { scene: BY_TOPIC[post.service] || 'landing' }), ...((post.cover || {})) };
  const glow = i % 2 ? '14% 18%' : '86% 22%';
  const chip = o.chip ? `<g transform="translate(70 520)"><rect width="190" height="52" rx="26" fill="${C.green}"/><text x="95" y="35" text-anchor="middle" font-family="Inter" font-weight="800" font-size="24" fill="${C.ink}">${esc(o.chip)}</text></g>` : '';
  const badge = o.badge ? `<g transform="translate(985 118)"><circle r="64" fill="${C.green}" opacity=".25"/><circle r="48" fill="${C.green}"/><text y="22" text-anchor="middle" font-family="Inter" font-weight="900" font-size="64" fill="${C.ink}">${esc(o.badge)}</text></g>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Inter; src: url('${font}') format('woff2'); font-weight: 100 900; }
* { margin: 0; } body { width: 1200px; height: 630px; overflow: hidden; background: radial-gradient(55% 75% at ${glow}, rgba(0,255,127,.22), transparent 62%), radial-gradient(70% 70% at ${i % 2 ? '90% 100%' : '10% 100%'}, rgba(123,92,255,.4), transparent 62%), #150F2E; }
svg { display: block; }
</style></head><body><svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="gv" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9b86ff"/><stop offset="1" stop-color="#5A2BEA"/></linearGradient>
<filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="26" stdDeviation="22" flood-color="#000" flood-opacity=".45"/></filter></defs>
<g opacity=".16" stroke="#fff"><path d="M0 105h1200M0 525h1200" stroke-dasharray="3 14"/></g>
<image href="${wordmark}" x="60" y="48" height="44"/>
${scene(o.scene, o)}${chip}${badge}
</svg></body></html>`;
};

// ---------- Estilo gráfico: fondo de color + patrón + maquetas inclinadas + sticker ----------
const COLORS = { violet: '#6D4DF5', sky: '#BFE8FF', yellow: '#FFE36B', pink: '#FF8AD8', green: '#00FF7F', lilac: '#D9CCFF', ink: '#150F2E' };
// Fondo, patrón y color del sticker según la escena.
const LOOK = {
  landing: { bg: COLORS.violet, pat: 'rays', pc: '#9C86FF', st: COLORS.green },
  landingads: { bg: COLORS.green, pat: 'rays', pc: '#00D96A', st: COLORS.violet },
  site: { bg: COLORS.sky, pat: 'arcs', pc: COLORS.green, st: COLORS.violet },
  cart: { bg: COLORS.yellow, pat: 'stripes', pc: '#FFC62E', st: COLORS.violet },
  social: { bg: COLORS.pink, pat: 'rays', pc: '#FFE36B', st: COLORS.green },
  ads: { bg: COLORS.green, pat: 'arcs', pc: COLORS.ink, st: COLORS.violet },
  chat: { bg: COLORS.lilac, pat: 'arcs', pc: COLORS.violet, st: COLORS.green },
  bot: { bg: COLORS.ink, pat: 'rays', pc: '#2c2250', st: COLORS.green },
  checklist: { bg: COLORS.yellow, pat: 'arcs', pc: COLORS.violet, st: COLORS.green },
  search: { bg: COLORS.sky, pat: 'rays', pc: '#FFFFFF', st: COLORS.violet },
  people: { bg: COLORS.pink, pat: 'stripes', pc: '#FF6FCB', st: COLORS.yellow },
  versus: { bg: COLORS.lilac, pat: 'rays', pc: '#FFFFFF', st: COLORS.green },
};
const patRays = (cx, cy, color, n = 16) => Array.from({ length: n }, (_, k) => {
  const a0 = (k / n) * Math.PI * 2, a1 = a0 + (Math.PI * 2) / n / 2, R = 1800;
  return `<path d="M${cx} ${cy}L${(cx + Math.cos(a0) * R).toFixed(0)} ${(cy + Math.sin(a0) * R).toFixed(0)}L${(cx + Math.cos(a1) * R).toFixed(0)} ${(cy + Math.sin(a1) * R).toFixed(0)}z" fill="${color}" opacity=".55"/>`;
}).join('');
const patArcs = (cx, cy, color) => Array.from({ length: 18 }, (_, k) => {
  const a = -110 + k * 15;
  return `<rect x="-26" y="-360" width="52" height="130" rx="18" fill="none" stroke="${color}" stroke-width="13" transform="translate(${cx} ${cy}) rotate(${a})"/>`;
}).join('');
const patStripes = (color) => Array.from({ length: 12 }, (_, k) => `<rect x="${-400 + k * 150}" y="-100" width="60" height="900" fill="${color}" opacity=".7" transform="rotate(24 600 315)"/>`).join('');
const rot = (g, cx, cy, sc, deg, extra = '') => `<g transform="translate(${cx} ${cy}) rotate(${deg}) translate(${-(G[g].w * sc) / 2} ${-(G[g].h * sc) / 2}) scale(${sc})" ${extra}>${G[g].svg}</g>`;
const ICON = {
  heart: `<path d="M0 22C-26 2-34-8-34-20a16 16 0 0 1 34-5 16 16 0 0 1 34 5C34-8 26 2 0 22z" fill="#150F2E" transform="scale(.7)"/>`,
  check: `<path d="M-18 2l12 12 24-26" stroke="#150F2E" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  arrow: `<path d="M-16 16l32-32M-6-16h22v22" stroke="#150F2E" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  dollar: `<text y="18" text-anchor="middle" font-family="Inter" font-weight="900" font-size="56" fill="#150F2E">$</text>`,
  chat: `<path d="M-22-14h44v28H0l-14 14v-14h-8z" fill="#150F2E" stroke="#150F2E" stroke-width="6" stroke-linejoin="round"/>`,
  star: `<path d="M0-24l7 17 18 1-14 12 5 18-16-10-16 10 5-18-14-12 18-1z" fill="#150F2E"/>`,
  search: `<circle cx="-4" cy="-4" r="16" fill="none" stroke="#150F2E" stroke-width="9"/><path d="M8 8l16 16" stroke="#150F2E" stroke-width="10" stroke-linecap="round"/>`,
};
const sticker = (x, y, r, fill, icon, deg = -10) => `<g transform="translate(${x} ${y}) rotate(${deg})" filter="url(#sh)"><circle r="${r}" fill="${fill}" stroke="#fff" stroke-width="10"/><g transform="scale(${r / 50})">${ICON[icon]}</g></g>`;
const tag = (x, y, deg, fill, w = 150) => `<g transform="translate(${x} ${y}) rotate(${deg})" filter="url(#sh)"><rect width="${w}" height="46" rx="23" fill="${fill}" stroke="#fff" stroke-width="6"/><rect x="22" y="19" width="${w - 44}" height="9" rx="4.5" fill="#150F2E" opacity=".75"/></g>`;

function sceneG(name, o, k) {
  const L = LOOK[name] || LOOK.landing, sg = k % 2 ? -1 : 1; // alterna el sentido de la inclinación
  const f = (x) => `<g filter="url(#sh)">${x}</g>`;
  switch (name) {
    case 'landing': return f(rot('browser', 600, 360, 1.75, -7 * sg)) + sticker(960, 150, 58, L.st, 'arrow', 10);
    case 'landingads': return f(rot('browser', 470, 370, 1.6, -7 * sg)) + f(rot('chart', 850, 330, 1.15, 9 * sg)) + sticker(980, 120, 50, L.st, 'arrow', 10);
    case 'site': return f(rot('site', 520, 300, 1.45, 9 * sg)) + f(rot('site', 660, 400, 1.7, -6 * sg)) + sticker(990, 140, 56, L.st, 'star', 12);
    case 'cart': return f(rot('cart', 600, 350, 1.6, -9 * sg)) + sticker(250, 150, 54, L.st, 'check', -12);
    case 'social': return f(rot('chat', 800, 400, 1.3, 14 * sg)) + f(rot('phone', 470, 380, 1.55, -10 * sg)) + sticker(250, 130, 56, L.st, 'heart', -14) + sticker(990, 150, 40, '#fff', 'star', 14);
    case 'ads': return f(rot('ad', 420, 220, 1.5, -6 * sg)) + f(rot('chart', 760, 410, 1.45, 7 * sg)) + sticker(980, 130, 54, L.st, 'arrow', 8);
    case 'chat': return f(rot('chat', 600, 360, 1.6, -9 * sg)) + sticker(960, 160, 56, L.st, 'chat', 12);
    case 'bot': return f(rot('bot', 600, 350, 1.5, 6 * sg)) + sticker(980, 150, 52, L.st, 'chat', -10);
    case 'checklist': return f(rot('checklist', 600, 360, 1.7, -8 * sg)) + sticker(930, 170, 56, L.st, 'check', 12);
    case 'search': return f(rot('browser', 520, 300, 1.55, -6 * sg)) + f(rot('magnifier', 790, 400, 1.5, 8 * sg)) + sticker(250, 500, 44, L.st, 'search', -8);
    case 'people': return f(rot('people', 600, 360, 1.7, -4 * sg)) + sticker(990, 140, 50, L.st, 'star', 12);
    case 'versus': { const [a, b] = o.pair || ['browser', 'site'];
      return f(rot(a, 300, 360, a === 'phone' ? 1.35 : 1.1, -9 * sg)) + f(rot(b, 900, 340, b === 'phone' ? 1.35 : 1.1, 8 * sg)) + `<g transform="translate(600 330) rotate(-8)" filter="url(#sh)"><circle r="62" fill="${L.st}" stroke="#fff" stroke-width="10"/><text y="16" text-anchor="middle" font-family="Inter" font-weight="900" font-size="44" fill="#150F2E">VS</text></g>`; }
    default: return f(rot('browser', 600, 360, 1.75, -7));
  }
}

const artGrafico = (post, i) => {
  const o = { ...(SCENES[post.slug] || { scene: BY_TOPIC[post.service] || 'landing' }), ...((post.cover || {})) };
  const L = LOOK[o.scene] || LOOK.landing;
  const center = [[1000, 630], [150, 660], [1100, 0], [80, 20]][i % 4];
  const pattern = L.pat === 'rays' ? patRays(center[0], center[1], L.pc) : L.pat === 'arcs' ? patArcs(i % 2 ? 1040 : 160, 560, L.pc) : patStripes(L.pc);
  const badge = o.badge ? `<g transform="translate(110 520) rotate(-10)" filter="url(#sh)"><circle r="56" fill="#fff" stroke="${L.st}" stroke-width="10"/><text y="22" text-anchor="middle" font-family="Inter" font-weight="900" font-size="66" fill="#150F2E">${esc(o.badge)}</text></g>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Inter; src: url('${font}') format('woff2'); font-weight: 100 900; }
* { margin: 0; } body { width: 1200px; height: 630px; overflow: hidden; background: ${L.bg}; }
svg { display: block; }
</style></head><body><svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="gv" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9b86ff"/><stop offset="1" stop-color="#5A2BEA"/></linearGradient>
<filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="22" stdDeviation="16" flood-color="#150F2E" flood-opacity=".38"/></filter>
<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="${i + 3}"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .13 0"/></filter></defs>
<rect width="1200" height="630" fill="${L.bg}"/>
${pattern}
${sceneG(o.scene, o, i)}${badge}
<rect width="1200" height="630" filter="url(#grain)" opacity=".8"/>
</svg></body></html>`;
};

const dir = path.join(root, 'data', 'blog');
const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));
const estilo = (flags.find((a) => a.startsWith('--estilo=')) || '--estilo=grafico').split('=')[1];
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const posts = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))
  .sort((a, b) => a.slug.localeCompare(b.slug)).filter((p) => !only.length || only.includes(p.slug));
fs.mkdirSync(path.join(pub, 'img', 'blog'), { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
let i = 0;
for (const p of posts) {
  // 1) Para compartir en redes (og:image): con el título.
  await page.setContent(html(p, i), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const og = await page.screenshot({ type: 'png' });
  await sharp(og).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(pub, 'img', 'blog', `${p.slug}.jpg`));
  // 2) Para la tarjeta del blog: ilustración sin texto (el título ya está en la tarjeta).
  await page.setContent((estilo === 'ilustraciones' ? artHtml : artGrafico)(p, i), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const art = await page.screenshot({ type: 'png' });
  await sharp(art).resize(600).webp({ quality: 82 }).toFile(path.join(pub, 'img', 'blog', `${p.slug}-600.webp`));
  i++;
  console.log('blog/' + p.slug);
}
await browser.close();
