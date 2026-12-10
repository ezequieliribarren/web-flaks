// Flujo comercial de la landing "Landing page" (servicio: landing-page).
// Contenido aprobado por FLAKS. Los ids de las opciones son estables: el servidor valida que la
// respuesta pertenezca a la lista, y el panel guarda la etiqueta legible.
module.exports = {
  key: 'landing-page',
  service: 'landing-page',
  hint: '¿Estás pensando en tener tu propia página web? ¡Podemos ayudarte!',
  welcome:
    '¡Hola! 👋 Soy FlaksBot, el asistente comercial de FLAKS. Respondé estas tres preguntas y te ayudamos a encontrar la mejor solución para tu negocio.',

  questions: [
    {
      step: 'need',
      field: 'need',
      label: 'Necesidad',
      prompt: '¿Qué estás buscando?',
      options: [
        { id: 'need_first', label: 'Crear mi primera página web.' },
        { id: 'need_renew', label: 'Renovar mi página actual.' },
        { id: 'need_ads', label: 'Crear una página para publicidad.' },
        { id: 'need_prices', label: 'Conocer precios y servicios.' },
      ],
    },
    {
      step: 'industry',
      field: 'industry',
      label: 'Rubro',
      prompt: '¿A qué rubro pertenece tu negocio?',
      options: [
        { id: 'ind_health', label: 'Salud y bienestar.' },
        { id: 'ind_pro', label: 'Servicios profesionales.' },
        { id: 'ind_home', label: 'Construcción y servicios para el hogar.' },
        { id: 'ind_services', label: 'Empresas de servicios.' },
        { id: 'ind_other', label: 'Otro rubro.' },
      ],
    },
    {
      step: 'goal',
      field: 'goal',
      label: 'Objetivo',
      prompt: '¿Cuál es tu principal objetivo?',
      options: [
        { id: 'goal_leads', label: 'Conseguir más consultas y clientes.' },
        { id: 'goal_presence', label: 'Mejorar mi presencia digital.' },
        { id: 'goal_show', label: 'Mostrar mis servicios y trabajos.' },
        { id: 'goal_ads', label: 'Potenciar mis campañas publicitarias.' },
      ],
    },
  ],

  closing: [
    '¡Excelente! Tenemos una solución para vos.',
    'Desarrollamos landing pages estratégicas a medida, diseñadas para potenciar tu negocio y generar nuevas oportunidades comerciales.',
    '🌐 Landing estratégica desde $275.000.\n💬 Landing estratégica + FlaksBot desde $365.000.',
    'Ambas incluyen hosting durante el primer año y un plazo estimado de desarrollo de 3 a 5 días hábiles.',
  ],
  menuPrompt: '¿Cómo preferís continuar?',
  menu: [
    { id: 'act_wa', label: 'Recibir un presupuesto por WhatsApp.' },
    { id: 'act_human', label: 'Hablar con un asesor en vivo.' },
    { id: 'act_info', label: 'Conocer más sobre FlaksBot.' },
  ],

  info:
    '¡Estás utilizando nuestro propio asistente comercial!\n\nPodemos incorporar esta misma herramienta en tu página web, personalizada para tu negocio, permitiéndote captar consultas, atender visitantes en vivo, organizar potenciales clientes y derivarlos a WhatsApp desde un panel de gestión.',

  // Respuestas directas. "keywords" se compara sin tildes ni mayúsculas.
  faq: [
    {
      id: 'faq_price',
      question: '¿Cuánto cuesta una página web?',
      keywords: ['cuanto cuesta', 'precio', 'precios', 'costo', 'costos', 'valor', 'sale', 'presupuesto', 'tarifa', 'cuanto vale'],
      answer: 'Nuestras landing pages estratégicas tienen un valor desde $275.000. Si querés incorporar FlaksBot, el valor parte de $365.000.',
    },
    {
      id: 'faq_time',
      question: '¿Cuánto tardan en desarrollarla?',
      keywords: ['tardan', 'tarda', 'plazo', 'demora', 'cuanto tiempo', 'dias', 'entrega', 'cuando estaria'],
      answer: 'Entre 3 y 5 días hábiles desde que recibimos el material necesario y el anticipo.',
    },
    {
      id: 'faq_includes',
      question: '¿Qué incluye el desarrollo?',
      keywords: ['incluye', 'incluyen', 'que trae', 'que ofrecen', 'que tiene la pagina'],
      answer:
        'Diseño personalizado, adaptación a celulares, redacción comercial, animaciones, formularios de contacto, WhatsApp, SEO inicial, herramientas de medición, optimización de velocidad, correo corporativo y hosting durante el primer año.',
    },
    {
      id: 'faq_payment',
      question: '¿Cómo se realiza el pago?',
      keywords: ['pago', 'pagar', 'anticipo', 'seña', 'forma de pago', 'cuotas', 'transferencia'],
      answer: 'Trabajamos con un anticipo del 50% para comenzar y el 50% restante antes de publicar tu página.',
    },
    {
      id: 'faq_monthly',
      question: '¿Tiene algún costo mensual?',
      keywords: ['mensual', 'abono', 'por mes', 'mantenimiento', 'renovacion', 'hosting'],
      answer:
        'La landing base no tiene un abono mensual obligatorio. El hosting está incluido durante el primer año y su renovación anual tiene un valor de $60.000.\n\nTambién ofrecemos un servicio opcional de posicionamiento SEO y mantenimiento por $60.000 mensuales.',
    },
    {
      id: 'faq_domain',
      question: '¿El dominio está incluido?',
      keywords: ['dominio', '.com.ar', 'nic'],
      answer: 'El dominio se registra a tu nombre y se abona directamente en NIC Argentina. Te proporcionamos un tutorial para realizar el registro.',
    },
    {
      id: 'faq_google',
      question: '¿Mi página va a aparecer en Google?',
      keywords: ['google', 'seo', 'posicionamiento', 'buscador', 'aparecer'],
      answer:
        'Todas nuestras páginas incluyen una configuración SEO inicial para facilitar su indexación en Google. Además, ofrecemos un servicio mensual para trabajar su posicionamiento orgánico.',
    },
    {
      id: 'faq_work',
      question: '¿Puedo ver trabajos realizados?',
      keywords: ['trabajos', 'ejemplos', 'portfolio', 'portafolio', 'proyectos', 'casos', 'demo'],
      answer: '¡Por supuesto! Nuestro equipo puede compartirte ejemplos de páginas web desarrolladas para diferentes rubros.',
    },
  ],

  // Palabras que piden una persona o WhatsApp en texto libre.
  humanWords: ['asesor', 'persona', 'humano', 'operador', 'agente', 'hablar con alguien', 'vendedor'],
  whatsappWords: ['whatsapp', 'wsp', 'wasap'],
  infoWords: ['flaksbot', 'flaks bot', 'chatbot', 'este bot', 'asistente'],

  human: {
    request: '¡Perfecto! Te voy a comunicar con uno de nuestros asesores para que podamos ayudarte personalmente.',
    waiting: 'Ya le avisamos a nuestro equipo. En cuanto un asesor esté disponible, continuará la conversación por acá.',
    joined: (name) => `${name} se sumó a la conversación.`,
    left: 'Seguís hablando con el asistente. ¿En qué más podemos ayudarte?',
    timeout: 'Todavía no hay un asesor libre para responderte. Si preferís no esperar, podés continuar por WhatsApp y te respondemos lo antes posible.',
    offline: 'En este momento nuestro equipo no está disponible. Podés continuar por WhatsApp y te responderemos lo antes posible.',
  },
  whatsapp: {
    handoff: '¡Genial! Preparé un resumen de tu consulta para que podamos continuar por WhatsApp sin que tengas que contarnos todo de nuevo.',
    button: 'Continuar por WhatsApp',
    intro: '¡Hola, FLAKS! Estuve conversando con FlaksBot y me gustaría recibir una propuesta personalizada para mi negocio.',
    outro: 'Quisiera recibir más información.',
  },
  goodbye: '¡Gracias por comunicarte con FLAKS! Estamos para ayudarte a dar el próximo paso con tu negocio.',
  fallback: 'No estoy seguro de haber entendido tu consulta. Podés elegir una opción, hablar con un asesor o continuar por WhatsApp.',
};
