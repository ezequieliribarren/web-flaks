// API pública del widget: /flaksbot/api/public/*
// Sin cookies ni sesión. Cada pedido debe llegar desde un dominio autorizado de la empresa (cabecera Origin).
// Solo hay dos acciones: /config (a qué WhatsApp derivar) y /lead (guardar nombre, número y, si lo dejan, rubro).
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db/pool');
const repo = require('./repo');
const mailer = require('../../lib/mailer');
const { esc } = mailer;

const CONSENT_TEXT = 'Aceptó la política de privacidad al enviar el formulario del asistente.';

// Aviso por mail a ventas@ por cada prospecto nuevo. Es "best effort": si falla, el prospecto igual queda en el panel.
async function notifyLead(l) {
  const t = mailer.getTransporter();
  if (!t) return;
  const rows = [
    ['Nombre', l.name], ['A qué se dedica', l.industry || '—'], ['WhatsApp', l.phone],
    ['Llegó desde', l.source === 'promo' ? 'Cartel de descuento' + (l.promo ? ' (' + l.promo + ')' : '') : 'Botón de WhatsApp'],
    ['Página', l.page || '—'], ['Campaña', l.campaign || (l.gclid ? 'Google Ads' : '—')], ['Dispositivo', l.device || '—'],
  ];
  const wa = 'https://wa.me/' + (l.phone.startsWith('54') ? l.phone : '549' + l.phone.replace(/^0/, '').replace(/^9/, ''));
  const text = rows.map(([k, v]) => k + ': ' + v).join('\n') + '\nEscribirle: ' + wa + '\nPanel: https://flaks.com.ar/flaksbot/panel';
  const html = '<table cellpadding="6" style="font-family:Arial,sans-serif;font-size:14px;border-collapse:collapse">' +
    rows.map(([k, v]) => '<tr><td style="color:#666;border-bottom:1px solid #eee"><b>' + esc(k) + '</b></td><td style="border-bottom:1px solid #eee">' + esc(v) + '</td></tr>').join('') +
    '</table><p><a href="' + esc(wa) + '">Escribirle por WhatsApp</a> · <a href="https://flaks.com.ar/flaksbot/panel">Abrir el panel</a></p>';
  await t.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: process.env.MAIL_TO || 'ventas@flaks.com.ar',
    subject: 'Nuevo prospecto del asistente — ' + l.name + (l.source === 'promo' ? ' (descuento)' : ''),
    text, html,
  });
}

const router = express.Router();
const fail = (res, status, error) => res.status(status).json({ ok: false, error });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const str = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

// ---- CORS: solo orígenes que figuran como dominio autorizado de alguna empresa ----
let domainCache = { at: 0, set: new Set() };
async function knownDomains() {
  if (Date.now() - domainCache.at > 60_000) {
    const rows = await db.query('SELECT DISTINCT domain FROM tenant_domains');
    domainCache = { at: Date.now(), set: new Set(rows.map((r) => r.domain)) };
  }
  return domainCache.set;
}
const hostOf = (origin) => {
  try {
    return new URL(origin).hostname.toLowerCase();
  } catch {
    return null;
  }
};

router.use(
  wrap(async (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      const host = hostOf(origin);
      if (host && (await knownDomains()).has(host)) {
        res.set({
          'Access-Control-Allow-Origin': origin,
          Vary: 'Origin',
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '600',
        });
      }
    }
    res.set('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  })
);
router.use(express.json({ limit: '10kb' }));

const limit = (max) =>
  rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: Number(process.env.FLAKSBOT_PUBLIC_LIMIT) || max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { ok: false, error: 'Demasiados intentos. Probá de nuevo en unos minutos.' },
  });

// Resuelve empresa + origen autorizado. Devuelve null (y responde) si algo no cierra.
async function resolveTenant(req, res) {
  const key = str(req.body?.key, 40);
  const tenant = key ? await repo.tenants.getBySiteKey(key) : null;
  if (!tenant || tenant.status !== 'active') {
    fail(res, 404, 'Asistente no disponible.');
    return null;
  }
  const host = req.headers.origin ? hostOf(req.headers.origin) : null;
  const domains = (await repo.tenants.domains(tenant.id)).map((d) => d.domain);
  if (!host || !domains.includes(host)) {
    fail(res, 403, 'Dominio no autorizado.');
    return null;
  }
  return tenant;
}

// ---- Datos para armar el pase a WhatsApp ----
router.post(
  '/config',
  limit(300),
  wrap(async (req, res) => {
    const tenant = await resolveTenant(req, res);
    if (!tenant) return;
    const phone = String(tenant.whatsapp || '').replace(/\D/g, '');
    if (!phone) return fail(res, 404, 'Asistente no disponible.');
    res.json({ ok: true, whatsapp: phone });
  })
);

// Datos de origen: se aceptan solo valores conocidos o con formato estricto (nada de texto libre).
const SOURCES = ['float', 'promo'];
const cleanSource = (v) => (SOURCES.includes(v) ? v : 'float');
const cleanPromo = (v) => (/^[a-z0-9-]{1,30}$/.test(String(v || '')) ? String(v) : null);
const cleanDevice = (v) => (['mobile', 'desktop'].includes(v) ? v : null);
const cleanHost = (v) => {
  const h = hostOf(String(v || ''));
  return h && /^[a-z0-9.-]{1,100}$/.test(h) ? h : null;
};
const pathOf = (v) => {
  try {
    return new URL(String(v || '')).pathname.slice(0, 200);
  } catch {
    return '';
  }
};

// ---- Evento anónimo (apertura / empezó a completar): sin datos personales, sin IP, sin cookies ----
router.post(
  '/event',
  limit(120),
  wrap(async (req, res) => {
    const tenant = await resolveTenant(req, res);
    if (!tenant) return;
    const type = str(req.body?.type, 20);
    if (!['open', 'start'].includes(type)) return fail(res, 400, 'Evento inválido.');
    await repo.forTenant(Number(tenant.id)).events.add(type, {
      source: cleanSource(req.body?.source),
      promo: cleanPromo(req.body?.promo),
      page: pathOf(req.body?.page),
      device: cleanDevice(req.body?.device),
    });
    res.status(204).end();
  })
);

// ---- Guardar el prospecto ----
router.post(
  '/lead',
  limit(20),
  wrap(async (req, res) => {
    const tenant = await resolveTenant(req, res);
    if (!tenant) return;

    // Campo señuelo: una persona no lo ve ni lo completa; un robot sí. Se responde "ok" sin guardar nada.
    if (str(req.body?.website, 100)) return res.json({ ok: true });

    const name = str(req.body?.name, 80);
    const industry = str(req.body?.business, 120);
    const phone = String(req.body?.phone ?? '').replace(/\D/g, '');
    if (name.length < 2) return fail(res, 400, 'Escribí tu nombre.');
    if (phone.length < 8 || phone.length > 15) return fail(res, 400, phone.length < 8 ? 'Te faltan números en el WhatsApp: agregá el código de área.' : 'Sobran números en el WhatsApp: escribilo sin el 0 ni el 15.');

    const utm = {};
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid']) if (req.body?.utm?.[k]) utm[k] = str(req.body.utm[k], k === 'gclid' ? 200 : 100);
    const page = pathOf(req.body?.page); // solo la ruta: se descarta cualquier parámetro de la URL
    const source = cleanSource(req.body?.source);
    const lead = await repo.forTenant(Number(tenant.id)).leads.capture({
      name,
      industry: industry || null, // el rubro es opcional
      phone,
      answers: {
        page,
        source,
        ...(source === 'promo' && cleanPromo(req.body?.promo) ? { promo: cleanPromo(req.body.promo) } : {}),
        ...(cleanHost(req.body?.referrer) ? { referrer: cleanHost(req.body.referrer) } : {}),
        ...(cleanDevice(req.body?.device) ? { device: cleanDevice(req.body.device) } : {}),
        ...(Object.keys(utm).length ? { utm } : {}),
      },
      consentText: CONSENT_TEXT,
    });
    if (!lead.duplicate) {
      notifyLead({ name, industry, phone, source, promo: cleanPromo(req.body?.promo), page, campaign: utm.utm_campaign || utm.utm_source || '', gclid: utm.gclid, device: cleanDevice(req.body?.device) })
        .catch((e) => console.error('[flaksbot] No se pudo enviar el aviso por mail:', e.message));
    }
    res.status(lead.duplicate ? 200 : 201).json({ ok: true, saved: true, created: !lead.duplicate });
  })
);

router.use((err, req, res, next) => {
  console.error('[flaksbot:public]', err);
  if (res.headersSent) return next(err);
  fail(res, err.type === 'entity.parse.failed' ? 400 : 500, err.type === 'entity.parse.failed' ? 'JSON inválido.' : 'Error interno.');
});

module.exports = router;
