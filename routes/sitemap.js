// robots.txt y sitemap.xml generados por Express.
const fs = require('fs');
const path = require('path');
const express = require('express');

const { posts } = require('./blog');

const router = express.Router();
const root = path.join(__dirname, '..');
const mtime = (...files) =>
  new Date(Math.max(...files.map((f) => {
    try { return fs.statSync(path.join(root, f)).mtimeMs; } catch { return 0; }
  }))).toISOString().slice(0, 10);

const urls = [
  { loc: '/', files: ['views/home.ejs', 'data/projects.json', 'data/services.json'], changefreq: 'weekly', priority: '1.0' },
  { loc: '/landing-page', files: ['views/service.ejs', 'data/services.json', 'data/faq.json'], changefreq: 'monthly', priority: '0.9' },
  { loc: '/sitio-web', files: ['views/service.ejs', 'data/services.json', 'data/faq.json'], changefreq: 'monthly', priority: '0.9' },
  { loc: '/tienda-digital', files: ['views/service.ejs', 'data/services.json', 'data/faq.json'], changefreq: 'monthly', priority: '0.9' },
  { loc: '/redes-sociales', files: ['views/service.ejs', 'data/services.json', 'data/faq.json'], changefreq: 'monthly', priority: '0.8' },
  { loc: '/pauta-publicitaria', files: ['views/service.ejs', 'data/services.json', 'data/faq.json'], changefreq: 'monthly', priority: '0.8' },
  { loc: '/nosotros', files: ['views/nosotros.ejs', 'data/services.json'], changefreq: 'monthly', priority: '0.6' },
  { loc: '/contacto', files: ['views/contacto.ejs'], changefreq: 'yearly', priority: '0.5' },
  { loc: '/recursos', files: ['views/recursos.ejs'], changefreq: 'monthly', priority: '0.6' },
  { loc: '/recursos/15-ganchos', files: ['views/recurso.ejs', 'data/recursos/15-ganchos.json'], changefreq: 'monthly', priority: '0.7' },
  { loc: '/terminos', files: ['views/terminos.ejs'], changefreq: 'yearly', priority: '0.3' },
  { loc: '/privacidad', files: ['views/privacidad.ejs'], changefreq: 'yearly', priority: '0.3' },
];

router.get('/sitemap.xml', (req, res) => {
  const base = res.locals.siteUrl;
  const latest = posts.map((p) => p.updated).sort().pop();
  const blogEntries = [
    ...(posts.length ? [`  <url>\n    <loc>${base}/blog</loc>\n    <lastmod>${latest}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>`] : []),
    ...posts.map((p) => `  <url>\n    <loc>${base}/blog/${p.slug}</loc>\n    <lastmod>${p.updated}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>`),
  ];
  const body = [...urls
    .map((u) => `  <url>\n    <loc>${base}${u.loc}</loc>\n    <lastmod>${mtime(...u.files)}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`)
    , ...blogEntries].join('\n');
  res.type('application/xml').set('Cache-Control', 'public, max-age=3600')
    .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
});

// Content-Signal (contentsignals.org) declara una preferencia de uso del contenido; no bloquea ni obliga a nadie.
// Permisos de rastreo sin cambios. ai-train=no: cambiar a "yes" si FLAKS quiere permitir entrenamiento de modelos.
router.get('/robots.txt', (req, res) => {
  res.type('text/plain').set('Cache-Control', 'public, max-age=3600').send(
    `User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=no\nAllow: /\nDisallow: /api/\n\nSitemap: ${res.locals.siteUrl}/sitemap.xml\n`
  );
});

// llms.txt: resumen del sitio en Markdown, servido como texto plano para asistentes de IA (convención llmstxt.org).
// Se arma con los mismos datos que muestran las páginas (data/*.json), así no hay un segundo texto que mantener.
router.get('/llms.txt', (req, res) => {
  const base = res.locals.siteUrl;
  const { site, services } = require('../lib/content');
  const { recursos } = require('./recursos');
  const pages = Object.values(services.pages);
  const svc = pages.map((p) => `- [${p.name}](${base}/${p.slug}): ${p.metaDescription}`).join('\n');
  const audience = pages
    .map((p) => `- ${p.name}, para estos casos: ${(p.audience || []).map((a) => a.title).join('; ')}`)
    .join('\n');
  const guides = posts.map((p) => `- [${p.title}](${base}/blog/${p.slug}): ${p.metaDescription}`).join('\n');
  const freebies = recursos
    .map((r) => `- [${r.metaTitle.replace(/ \| FLAKS$/, '')}](${base}/recursos/${r.slug}): ${r.metaDescription}`)
    .join('\n');
  const body = [
    `# ${site.legalName}`,
    `> ${site.description} Trabajamos con pymes y empresas de Argentina.`,
    `## Servicios\n\n${svc}`,
    `## Para quién es cada servicio\n\n${audience}`,
    `## Contacto\n\n- [Formulario y datos de contacto](${base}/contacto)\n- WhatsApp: ${site.whatsappDisplay}\n- Email: ${site.email}\n- Instagram: ${site.instagram}\n- Ubicación: ${site.city}, ${site.countryName}`,
    `## Guías\n\n${guides}`,
    freebies && `## Recursos gratuitos\n\n${freebies}`,
    `## Más información\n\n- [Quiénes somos](${base}/nosotros)\n- [Proyectos realizados](${base}/#proyectos)\n- [Cómo trabajamos](${base}/#proceso)\n- [Política de privacidad](${base}/privacidad)\n- [Términos y condiciones](${base}/terminos)\n- [Mapa del sitio](${base}/sitemap.xml)`,
  ].filter(Boolean).join('\n\n');
  res.type('text/plain; charset=utf-8').set('Cache-Control', 'public, max-age=3600').send(`${body}\n`);
});

module.exports = router;
