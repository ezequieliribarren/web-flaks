const express = require('express');
const { site, services, faq, projects, chapters, reviews, testimonials, social, projectsForPage } = require('../lib/content');
const seo = require('../lib/seo');
const markdown = require('../lib/markdown');

// Portada y /nosotros responden Markdown si el pedido lo prefiere (Accept: text/markdown); el HTML sigue por defecto.
// Vary: Accept se suma siempre (res.vary no pisa otros valores) para que ninguna caché mezcle las dos versiones.
function sendMarkdownIfAsked(req, res, build) {
  res.vary('Accept');
  if (req.accepts(['text/html', 'text/markdown']) !== 'text/markdown') return false;
  res.type('text/markdown; charset=utf-8').send(build(res.locals.siteUrl));
  return true;
}
const { posts } = require('./blog');

const router = express.Router();

router.get('/', (req, res) => {
  const { siteUrl, whatsapp } = res.locals;
  // Anuncia el resumen y la versión Markdown para asistentes de IA. append (no set) para no pisar otros Link.
  res.append('Link', `<${siteUrl}/llms.txt>; rel="describedby"; type="text/plain"`);
  res.append('Link', `<${siteUrl}/>; rel="alternate"; type="text/markdown"`);
  if (sendMarkdownIfAsked(req, res, markdown.home)) return;
  res.render('home', {
    title: site.home.metaTitle,
    description: site.home.metaDescription,
    h1: site.home.seoH1,
    pageKey: 'home',
    bodyClass: 'page-home',
    panels: services.panels,
    servicePages: services.pages,
    projects,
    chapters,
    reviews,
    testimonials,
    styles: ['/css/home.css'],
    scripts: ['/vendor/gsap.min.js', '/vendor/ScrollTrigger.min.js', '/vendor/lenis.min.js', '/js/home.js'],
    jsonLd: [seo.organization(siteUrl, whatsapp), seo.website(siteUrl)],
  });
});

for (const slug of Object.keys(services.pages)) {
  router.get(`/${slug}`, (req, res) => {
    const { siteUrl, whatsapp } = res.locals;
    const page = services.pages[slug];
    const others = Object.values(services.pages).filter((p) => p.slug !== slug);
    const portfolio = projectsForPage(slug);

    // La captura del hero es el LCP: se precarga con el mismo srcset que usa el <img>.
    const { exists, asset } = res.locals;
    const lead = portfolio[0];
    let preloadImage = null;
    if (lead && exists(lead.images.hero)) {
      const small = lead.images.hero.replace(/\.webp$/, '-800.webp');
      preloadImage = exists(small)
        ? { src: asset(lead.images.hero), srcset: `${asset(small)} 800w, ${asset(lead.images.hero)} 1440w`, sizes: '(min-width: 900px) 50vw, 92vw' }
        : { src: asset(lead.images.hero) };
    }

    const guides = posts.filter((p) => p.service === slug).slice(0, 3);
    res.render('service', {
      preloadImage,
      guides,
      serviceName: (s) => (services.pages[s] ? services.pages[s].name : 'Marketing digital'),
      title: page.metaTitle,
      description: page.metaDescription,
      pageKey: slug,
      bodyClass: `page-service page-${slug}`,
      isService: true,
      page,
      others,
      waText: `Hola FLAKS! Quiero consultar por ${page.name.toLowerCase()}.`,
      faqItems: faq[slug],
      portfolio,
      // Sufijo de las clases gtm-* (mismo que en el sitio actual: lp / sw / td).
      gtmCode: { 'landing-page': 'lp', 'sitio-web': 'sw', 'tienda-digital': 'td', 'redes-sociales': 'rs', 'pauta-publicitaria': 'pp' }[slug],
      social: page.showcase ? social : [],
      ogImage: `${siteUrl}/img/og/${slug}.png`,
      styles: guides.length ? ['/css/service.css', '/css/blog.css'] : ['/css/service.css'],
      scripts: ['/js/service.js'],
      jsonLd: [
        seo.organization(siteUrl, whatsapp),
        seo.service(siteUrl, page),
        seo.faqPage(faq[slug]),
      ],
    });
  });
}

router.get('/nosotros', (req, res) => {
  const { siteUrl, whatsapp } = res.locals;
  res.append('Link', `<${siteUrl}/nosotros>; rel="alternate"; type="text/markdown"`);
  if (sendMarkdownIfAsked(req, res, markdown.about)) return;
  res.render('nosotros', {
    title: 'Quiénes somos | FLAKS Agencia Digital en Buenos Aires',
    description: 'FLAKS es una agencia digital de Buenos Aires: sitios web, tiendas online, redes sociales y pauta publicitaria con un solo equipo.',
    h1: 'Quiénes somos: FLAKS, agencia digital de Buenos Aires',
    pageKey: 'nosotros',
    bodyClass: 'page-home page-about',
    servicePages: services.pages,
    projects,
    styles: ['/css/home.css', '/css/nosotros.css'],
    scripts: ['/vendor/gsap.min.js', '/vendor/ScrollTrigger.min.js', '/vendor/lenis.min.js', '/js/home.js'],
    jsonLd: [
      seo.organization(siteUrl, whatsapp),
      seo.aboutPage(siteUrl),
      seo.breadcrumb(siteUrl, { name: 'Quiénes somos', slug: 'nosotros' }),
    ],
  });
});

router.get('/contacto', (req, res) => {
  const { siteUrl, whatsapp } = res.locals;
  res.render('contacto', {
    title: 'Contacto | FLAKS Agencia Digital en Buenos Aires',
    description: 'Escribile a FLAKS por WhatsApp, email o el formulario: te respondemos en el día hábil con una propuesta clara, sin compromiso.',
    pageKey: 'contacto',
    bodyClass: 'page-contact',
    styles: ['/css/home.css'],
    jsonLd: [
      seo.organization(siteUrl, whatsapp),
      seo.contactPage(siteUrl),
      seo.breadcrumb(siteUrl, { name: 'Contacto', slug: 'contacto' }),
    ],
  });
});

router.get('/terminos', (req, res) => {
  res.render('terminos', {
    title: 'Términos y condiciones | FLAKS Agencia Digital',
    description: 'Condiciones de uso de flaks.com.ar: para qué sirve el sitio, cómo se acuerdan servicios, precios y plazos, y cómo usar su contenido.',
    pageKey: 'terminos',
    bodyClass: 'page-legal',
  });
});

router.get('/privacidad', (req, res) => {
  res.render('privacidad', {
    title: 'Política de privacidad | FLAKS Agencia Digital',
    description: 'Cómo FLAKS trata los datos que nos enviás a través del sitio y del formulario de contacto.',
    pageKey: 'privacidad',
    bodyClass: 'page-legal',
  });
});

module.exports = router;
