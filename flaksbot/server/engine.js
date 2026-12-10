// Motor de conversación por reglas (sin IA paga). Función pura: recibe el flujo, las respuestas guardadas
// y la acción del visitante; devuelve los mensajes del bot y qué intención hay que ejecutar en el servidor
// (hablar con una persona / WhatsApp). No toca la base de datos: eso lo hace public.js.

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9.\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const optionsOf = (flow) => {
  const map = new Map();
  for (const q of flow.questions) for (const o of q.options) map.set(o.id, { question: q, option: o });
  return map;
};

// Primera pregunta sin responder, o null si ya respondió las tres.
const nextQuestion = (flow, answers) => flow.questions.find((q) => !answers[q.field]) || null;

function promptFor(flow, answers) {
  const q = nextQuestion(flow, answers);
  if (q) return [{ body: q.prompt, options: q.options }];
  return [{ body: flow.menuPrompt, options: flow.menu }];
}

function closing(flow) {
  return [...flow.closing.map((body) => ({ body })), { body: flow.menuPrompt, options: flow.menu }];
}

function start(flow) {
  return [{ body: flow.welcome }, ...promptFor(flow, {})];
}

function matchFaq(flow, text) {
  const t = ` ${norm(text)} `;
  let best = null;
  let bestScore = 0;
  for (const f of flow.faq) {
    let score = 0;
    for (const k of f.keywords) if (t.includes(` ${norm(k)} `) || (norm(k).length > 4 && t.includes(norm(k)))) score += norm(k).length;
    if (score > bestScore) {
      best = f;
      bestScore = score;
    }
  }
  return best;
}

const hasAny = (text, words) => {
  const t = norm(text);
  return words.some((w) => t.includes(norm(w)));
};

// action: { type: 'option', id } | { type: 'text', text }
// Devuelve { messages, answers, intent, picked } — picked = { field, id, label } si guardó una respuesta.
function respond(flow, answers, action) {
  const a = { ...answers };
  const known = optionsOf(flow);
  const out = { messages: [], answers: a, intent: null, picked: null };

  if (action.type === 'option') {
    const id = String(action.id || '');
    if (known.has(id)) {
      const { question, option } = known.get(id);
      a[question.field] = id;
      out.picked = { field: question.field, id, label: option.label, question: question.label };
      // Consulta directa de precios: se responde ya, sin hacerle completar el resto.
      if (id === 'need_prices') out.messages.push({ body: flow.faq.find((f) => f.id === 'faq_price').answer });
      const rest = nextQuestion(flow, a) ? promptFor(flow, a) : closing(flow);
      out.messages.push(...rest);
      return out;
    }
    if (id === 'act_wa') return { ...out, intent: 'whatsapp' };
    if (id === 'act_human') return { ...out, intent: 'human' };
    if (id === 'act_info') {
      out.messages.push({ body: flow.info }, ...promptFor(flow, a));
      return out;
    }
    const faq = flow.faq.find((f) => f.id === id);
    if (faq) {
      out.messages.push({ body: faq.answer }, ...promptFor(flow, a));
      return out;
    }
    out.messages.push({ body: flow.fallback }, ...promptFor(flow, a));
    out.fallback = true;
    return out;
  }

  // Texto libre
  const text = String(action.text || '');
  if (hasAny(text, flow.humanWords)) return { ...out, intent: 'human' };
  const faq = matchFaq(flow, text);
  if (faq) {
    out.messages.push({ body: faq.answer }, ...promptFor(flow, a));
    return out;
  }
  if (hasAny(text, flow.infoWords)) {
    out.messages.push({ body: flow.info }, ...promptFor(flow, a));
    return out;
  }
  if (hasAny(text, flow.whatsappWords)) return { ...out, intent: 'whatsapp' };
  out.messages.push({ body: flow.fallback }, ...promptFor(flow, a));
  out.fallback = true;
  return out;
}

const labelOf = (flow, field, id) => {
  const q = flow.questions.find((x) => x.field === field);
  return q?.options.find((o) => o.id === id)?.label.replace(/\.$/, '') || null;
};

// Resumen para el tablero: una línea legible.
function summary(flow, answers) {
  const parts = flow.questions.map((q) => (answers[q.field] ? `${q.label}: ${labelOf(flow, q.field, answers[q.field])}` : null)).filter(Boolean);
  return parts.length ? `Landing page. ${parts.join('. ')}.` : 'Landing page. Sin respuestas todavía.';
}

// Mensaje precargado para WhatsApp (texto plano; se codifica al armar la URL).
function whatsappText(flow, answers) {
  const lines = flow.questions.filter((q) => answers[q.field]).map((q) => `${q.label}: ${labelOf(flow, q.field, answers[q.field])}`);
  return [flow.whatsapp.intro, lines.length ? `\n${lines.join('\n')}` : '', `\n${flow.whatsapp.outro}`].join('\n').replace(/\n{3,}/g, '\n\n');
}

// Texto legible de una opción (para guardar en el historial lo que el visitante tocó).
function labelFor(flow, id) {
  const o = optionsOf(flow).get(id)?.option || flow.menu.find((m) => m.id === id) || null;
  if (o) return o.label;
  const f = flow.faq.find((x) => x.id === id);
  return f ? f.question : null;
}

module.exports = { labelFor, start, respond, summary, whatsappText, promptFor, norm };
