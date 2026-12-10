// Avisos por email al equipo (mismo SMTP y misma casilla que el formulario de contacto del sitio).
// Nunca rompe el chat: si el envío falla, se registra y se sigue. Sin SMTP configurado (desarrollo) solo se loguea.
const nodemailer = require('nodemailer');

let transporter = null;
function getTransporter() {
  if (transporter) return transporter;
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null;
  const port = Number(SMTP_PORT) || 465;
  transporter = nodemailer.createTransport({ host: SMTP_HOST, port, secure: port === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } });
  return transporter;
}

const panelUrl = () => `${(process.env.SITE_URL || 'https://flaks.com.ar').replace(/\/$/, '')}/flaksbot/panel`;
const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ENT[c]);

// kind: 'human_requested' | 'visitor_message'. info: { summary, page, operatorsOnline }
async function alertTeam(kind, info) {
  const subject =
    kind === 'human_requested' ? 'FlaksBot — un visitante pidió hablar con un asesor' : 'FlaksBot — un visitante te escribió y espera respuesta';
  const lines = [
    kind === 'human_requested' ? 'Un visitante pidió hablar con una persona.' : 'Hay un mensaje nuevo sin responder.',
    info.summary ? `Resumen: ${info.summary}` : null,
    info.page ? `Página: ${info.page}` : null,
    info.operatorsOnline ? 'Hay operadores en línea.' : 'No hay operadores en línea en este momento.',
    `Atendelo desde el panel: ${panelUrl()}`,
  ].filter(Boolean);
  const t = getTransporter();
  if (!t) {
    console.log('[flaksbot:notify] SMTP no configurado. Aviso:\n' + lines.join('\n'));
    return false;
  }
  try {
    await t.sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to: process.env.MAIL_TO || 'ventas@flaks.com.ar',
      subject,
      text: lines.join('\n'),
      html: '<div style="font-family:Arial,sans-serif;font-size:14px">' + lines.map((l) => `<p>${esc(l)}</p>`).join('') + '</div>',
    });
    return true;
  } catch (err) {
    console.error('[flaksbot:notify] No se pudo enviar el aviso:', err.message);
    return false;
  }
}

module.exports = { alertTeam, panelUrl };
