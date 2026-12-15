// Datos estructurados JSON-LD.
const { site } = require('./content');

function organization(siteUrl, whatsapp) {
  return {
    '@context': 'https://schema.org',
    '@type': ['Organization', 'LocalBusiness', 'ProfessionalService'],
    '@id': `${siteUrl}/#organization`,
    name: site.name,
    alternateName: 'Flaks Agencia Digital',
    legalName: site.legalName,
    description: site.description,
    url: `${siteUrl}/`,
    logo: `${siteUrl}/img/brand/logo-icon.png`,
    image: `${siteUrl}/img/og/home.png`,
    email: site.email,
    telephone: `+${whatsapp}`,
    address: {
      '@type': 'PostalAddress',
      addressLocality: site.city,
      addressRegion: site.region,
      addressCountry: site.country,
    },
    areaServed: { '@type': 'Country', name: site.countryName },
    sameAs: [site.instagram],
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: `+${whatsapp}`,
      contactType: 'sales',
      areaServed: site.country,
      availableLanguage: 'es',
    },
  };
}

// Sitio web: mismo editor que la organización (se publica solo en la portada).
function website(siteUrl) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${siteUrl}/#website`,
    name: site.name,
    alternateName: 'Flaks Agencia Digital',
    url: `${siteUrl}/`,
    inLanguage: 'es-AR',
    publisher: { '@id': `${siteUrl}/#organization` },
  };
}

// Referencia a la organización para autor/editor de artículos (mismo @id que organization()).
function orgRef(siteUrl) {
  return { '@type': 'Organization', '@id': `${siteUrl}/#organization`, name: site.name, url: `${siteUrl}/` };
}

// Página "Quiénes somos": describe a la misma organización (mismo @id).
function aboutPage(siteUrl) {
  return {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    '@id': `${siteUrl}/nosotros#webpage`,
    url: `${siteUrl}/nosotros`,
    name: 'Quiénes somos',
    inLanguage: 'es-AR',
    isPartOf: { '@id': `${siteUrl}/#website` },
    about: { '@id': `${siteUrl}/#organization` },
    mainEntity: { '@id': `${siteUrl}/#organization` },
  };
}

// Página de contacto: describe a la misma organización (mismo @id).
function contactPage(siteUrl) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ContactPage',
    '@id': `${siteUrl}/contacto#webpage`,
    url: `${siteUrl}/contacto`,
    name: 'Contacto',
    inLanguage: 'es-AR',
    isPartOf: { '@id': `${siteUrl}/#website` },
    about: { '@id': `${siteUrl}/#organization` },
  };
}

function service(siteUrl, page) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    '@id': `${siteUrl}/${page.slug}#service`,
    name: page.name,
    serviceType: page.serviceType,
    description: page.metaDescription,
    url: `${siteUrl}/${page.slug}`,
    provider: { '@id': `${siteUrl}/#organization`, '@type': 'Organization', name: site.name, url: `${siteUrl}/` },
    areaServed: { '@type': 'Country', name: site.countryName },
  };
}

function faqPage(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((it) => ({
      '@type': 'Question',
      name: it.q,
      acceptedAnswer: { '@type': 'Answer', text: it.a },
    })),
  };
}

function breadcrumb(siteUrl, page) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${siteUrl}/` },
      { '@type': 'ListItem', position: 2, name: page.name, item: `${siteUrl}/${page.slug}` },
    ],
  };
}

// Serializa sin romper el <script>: "<" pasa a la secuencia JSON \u003c (en el código va con doble barra;
// con una sola, JavaScript la convierte de nuevo en "<" y no escapa nada).
const toJsonLd = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');

module.exports = { organization, website, orgRef, aboutPage, contactPage, service, faqPage, breadcrumb, toJsonLd };
