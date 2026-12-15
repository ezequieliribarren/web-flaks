// Versiones Markdown de la portada y de /nosotros para asistentes de IA (se piden con Accept: text/markdown).
// Se arman con los mismos datos que las vistas (data/*.json), así no hay un segundo texto que mantener.
const { site, services, chapters } = require('./content');

const plain = (s) => String(s || '').replace(/\*/g, '');
const servicesList = (base) =>
  Object.values(services.pages).map((p) => `- [${p.name}](${base}/${p.slug}): ${p.metaDescription}`).join('\n');
const contactBlock = (base) =>
  [
    '## Contacto',
    '',
    site.contactIntro,
    '',
    `- WhatsApp: ${site.whatsappDisplay}`,
    `- Email: ${site.email}`,
    `- Instagram: ${site.instagram}`,
    `- Ubicación: ${site.city}, ${site.countryName}`,
    `- [Formulario de contacto](${base}/contacto)`,
  ].join('\n');
const moreBlock = (base) =>
  [
    '## Más información',
    '',
    `- [Quiénes somos](${base}/nosotros)`,
    `- [Blog y guías](${base}/blog)`,
    `- [Recursos gratuitos](${base}/recursos)`,
    `- [Política de privacidad](${base}/privacidad)`,
    `- [Términos y condiciones](${base}/terminos)`,
  ].join('\n');

function home(base) {
  const work = chapters
    .map((c) => {
      const items = (c.all || c.projects || []).map((p) => `- ${p.title}${p.category ? ` (${p.category})` : ''}${p.url ? `: ${p.url}` : ''}`);
      return items.length ? `### ${c.name}\n\n${items.join('\n')}` : '';
    })
    .filter(Boolean)
    .join('\n\n');
  return [
    `# ${site.home.seoH1}`,
    `> ${site.description}`,
    `## Servicios\n\n${servicesList(base)}`,
    work && `## Proyectos\n\n${work}`,
    contactBlock(base),
    moreBlock(base),
  ].filter(Boolean).join('\n\n') + '\n';
}

function about(base) {
  const values = site.about.values.map((v) => `- **${v.title}:** ${v.text}`).join('\n');
  return [
    '# Quiénes somos: FLAKS, agencia digital de Buenos Aires',
    site.about.intro,
    `## En qué creemos\n\n${plain(site.about.manifesto)}`,
    `## Cómo somos\n\n${values}`,
    `## Qué hacemos\n\n${servicesList(base)}`,
    contactBlock(base),
    moreBlock(base),
  ].join('\n\n') + '\n';
}

module.exports = { home, about };
