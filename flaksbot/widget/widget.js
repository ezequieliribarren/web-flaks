/*! FlaksBot widget — https://flaks.com.ar
 * Instalación: <script src="https://flaks.com.ar/flaksbot/widget.js" data-key="CLAVE_PUBLICA" async></script>
 * Atributos opcionales: data-whatsapp (número, solo dígitos), data-wa-text (mensaje base para WhatsApp),
 *   data-offset-bottom (px), data-offset-bottom-mobile (px), data-mobile-max (px, ancho hasta el que rige el offset móvil; 480 por defecto),
 *   data-direct (sin formulario: el botón y el cartel de descuento abren WhatsApp al toque con el texto armado; se sigue contando cada apertura).
 * La página puede esconder el botón: marcando elementos con data-flaksbot-hide (se esconde mientras están en pantalla,
 *   por ejemplo un formulario de contacto) o con los eventos window 'flaksbot:hide' / 'flaksbot:show' (detail.reason).
 * Hace una sola cosa: pide nombre, número y (opcional) rubro, guarda el prospecto y abre WhatsApp (con data-direct, solo abre WhatsApp).
 * Vive en un Shadow DOM: no hereda ni pisa los estilos de la página. No guarda datos personales en el navegador. */
(function () {
  'use strict';
  var script = document.currentScript;
  if (!script || window.__flaksbot) return;
  var KEY = script.getAttribute('data-key');
  if (!KEY) return;
  window.__flaksbot = true;

  var API = (script.getAttribute('data-api') || new URL(script.src, location.href).origin) + '/flaksbot/api/public';
  var OFFSET = parseInt(script.getAttribute('data-offset-bottom'), 10) || 24;
  var OFFSET_M = parseInt(script.getAttribute('data-offset-bottom-mobile'), 10) || OFFSET;
  var MOBILE_MAX = parseInt(script.getAttribute('data-mobile-max'), 10) || 480;
  var BASE_TEXT = script.getAttribute('data-wa-text') || 'Hola! Quiero consultar.';
  var WA_NUMBER = String(script.getAttribute('data-whatsapp') || '').replace(/\D/g, '');
  // Modo directo: no pide datos. Solo rige si el número vino en el atributo (si no, queda el formulario de siempre).
  var DIRECT = script.hasAttribute('data-direct') && script.getAttribute('data-direct') !== 'false' && !!WA_NUMBER;

  // Horario de atención: lunes a viernes de 9 a 18 h (hora de Argentina). Cambia el texto de la respuesta.
  function enHorario() {
    try {
      var p = {};
      new Intl.DateTimeFormat('en-US', { timeZone: 'America/Argentina/Buenos_Aires', weekday: 'short', hour: 'numeric', hourCycle: 'h23' })
        .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      return p.weekday !== 'Sat' && p.weekday !== 'Sun' && +p.hour >= 9 && +p.hour < 18;
    } catch (e) { return true; }
  }
  var T_SOON = 'Solemos responder en 4 minutos.', T_LATER = 'Te respondemos a la brevedad.';

  // Origen: botón flotante ('float') o el cartel de descuento de la página ('promo').
  var PROMO = null; // { id, title, waText }
  var sent = { open: {}, start: {} }; // cada evento anónimo se manda una sola vez por origen y por carga de página
  function device() { return window.matchMedia && matchMedia('(max-width:767px)').matches ? 'mobile' : 'desktop'; }
  function source() { return PROMO ? 'promo' : 'float'; }
  function promoOff() { var m = PROMO && /^\s*(\d+\s*%\s*OFF)/i.exec(PROMO.title || ''); return m ? m[1].replace(/\s+/g, ' ').toUpperCase() : 'descuento'; }
  // Métrica anónima: tipo de evento, origen, página y dispositivo. Sin nombre, teléfono, IP ni cookies.
  function beacon(type) {
    if (sent[type][source()]) return;
    sent[type][source()] = true;
    try {
      fetch(API + '/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
        body: JSON.stringify({ key: KEY, type: type, source: source(), promo: PROMO ? PROMO.id : null, page: location.origin + location.pathname, device: device() }) }).catch(function () {});
    } catch (e) {}
  }

  // ---- Medición: solo eventos, nunca nombres, teléfonos ni rubros ----
  function track(name, params) {
    try { (window.dataLayer = window.dataLayer || []).push(Object.assign({ event: name, flaksbot_source: source() }, PROMO ? { flaksbot_promo: PROMO.id } : {}, params || {})); } catch (e) {}
  }

  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box}',
    '.fb{font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:15px;line-height:1.45;color:#f4f2fa}',
    '.fb button,.fb input{font:inherit}',
    '.fb button{cursor:pointer}',
    '.fb :focus-visible{outline:3px solid #00ff7f;outline-offset:2px}',
    '.launcher{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:' + OFFSET + 'px;z-index:2147483000;width:60px;height:60px;border-radius:50%;border:0;background:#00ff7f;color:#0e0a1f;display:grid;place-items:center;box-shadow:0 10px 30px -8px rgba(0,255,127,.55),0 4px 12px rgba(0,0,0,.35);transition:transform .35s ease,opacity .25s ease}',
    '.fb.away .launcher{opacity:0;transform:translateY(16px) scale(.85);pointer-events:none}',
    '.fb.away .tip{display:none}',
    '.launcher:hover{transform:scale(1.08) rotate(-6deg)}',
    '.launcher svg{width:30px;height:30px}',
    '.tip{position:fixed;right:calc(max(16px,env(safe-area-inset-right)) + 72px);bottom:' + (OFFSET + 14) + 'px;z-index:2147483000;white-space:nowrap;padding:.5em .9em;border-radius:10px;background:#f4f2fa;color:#0e0a1f;font-weight:600;font-size:14px;opacity:0;transform:translateX(8px);pointer-events:none;transition:opacity .25s,transform .25s}',
    '.launcher:hover+.tip,.launcher:focus-visible+.tip{opacity:1;transform:none}',
    '.panel{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:' + (OFFSET + 72) + 'px;z-index:2147483001;width:min(370px,calc(100vw - 32px));max-height:calc(100dvh - ' + (OFFSET + 92) + 'px);overflow-y:auto;display:flex;flex-direction:column;background:#130f1e;border:1px solid #3d3656;border-radius:18px;box-shadow:0 24px 60px -12px rgba(0,0,0,.65);animation:pop .25s ease both}',
    '.panel[hidden]{display:none}',
    '.head{display:flex;align-items:center;gap:10px;padding:12px 8px 12px 14px;background:#332e46;border-bottom:1px solid #4a4266;position:sticky;top:0}',
    '.av{flex:none;width:40px;height:40px;display:block}',
    '.av svg{width:100%;height:100%;display:block}',
    '.who{flex:1;min-width:0}',
    '.who b{display:block;font-family:Archivo,Inter,system-ui,sans-serif;font-size:16px;font-weight:700;color:#fff}',
    '.who span{display:flex;align-items:center;gap:6px;font-size:12.5px;color:#d6d1e6}',
    '.dot{width:8px;height:8px;border-radius:50%;background:#00ff7f}',
    '.dot.off{background:#8b86a0}',
    '.close{flex:none;width:44px;height:44px;border:0;border-radius:50%;background:transparent;color:#fff;font-size:24px;line-height:1}',
    '.close:hover{background:rgba(255,255,255,.1)}',
    '.body{padding:16px 14px 6px}',
    '.say{display:flex;gap:8px;align-items:flex-end;margin-bottom:14px}',
    '.say .av{width:28px;height:28px}',
    '.bubble{background:#26203a;border-radius:16px;border-bottom-left-radius:4px;padding:11px 14px;font-weight:600;color:#fff}',
    '.bubble .b1{display:block}',
    '.bubble small{display:block;margin-top:4px;font-weight:500;font-size:13px;color:#d6d1e6}',
    'label{display:block;margin:12px 0 5px;font-size:14px;font-weight:700;color:#fff}',
    'label .opt{font-weight:500;color:#a9a3bf}',
    'input.f{font-size:16px;width:100%;min-height:46px;border-radius:12px;border:1.5px solid #4a4266;background:#1d1830;color:#fff;padding:0 14px}',
    'input.f::placeholder{color:#a9a3bf}',
    'input.f[aria-invalid=true]{border-color:#ff8fa3}',
    '.err{min-height:0;margin:4px 2px 0;font-size:12.5px;color:#ff8fa3}',
    '.trap{position:absolute!important;left:-9999px;width:1px;height:1px;overflow:hidden}',
    '.go{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:50px;margin-top:16px;border:0;border-radius:999px;background:#00ff7f;color:#0e0a1f;font-weight:800;font-size:16px;text-decoration:none}',
    '.go:hover{filter:brightness(.92)}',
    '.go svg{width:22px;height:22px}',
    '.note{padding:10px 14px 14px;font-size:12px;color:#a9a3bf;text-align:center}',
    '.note a{color:#d6d1e6}',
    '.done{padding:4px 0 8px}',
    '@keyframes pop{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}',
    '@media (max-width:' + MOBILE_MAX + 'px){.launcher{bottom:' + OFFSET_M + 'px}.tip{display:none}.panel{right:8px;left:8px;width:auto;bottom:' + (OFFSET_M + 72) + 'px;max-height:calc(100dvh - ' + (OFFSET_M + 84) + 'px)}}',
    '@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}'
  ].join('');

  var ICON_WA = '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path fill="currentColor" d="M16.02 3C8.84 3 3.02 8.8 3.02 15.96c0 2.29.6 4.53 1.75 6.5L3 29l6.72-1.76a13 13 0 0 0 6.3 1.6h.01c7.17 0 13-5.8 13-12.96C29.03 8.8 23.2 3 16.02 3Zm0 23.64h-.01c-1.94 0-3.85-.52-5.52-1.51l-.4-.24-3.99 1.04 1.07-3.88-.26-.4a10.7 10.7 0 0 1-1.65-5.7c0-5.95 4.85-10.8 10.8-10.8a10.8 10.8 0 0 1 10.79 10.8c0 5.95-4.85 10.7-10.83 10.7Zm5.92-8.08c-.32-.16-1.92-.95-2.22-1.06-.3-.1-.51-.16-.73.16-.21.32-.84 1.06-1.03 1.27-.19.22-.38.24-.7.08-.33-.16-1.38-.5-2.62-1.6a9.8 9.8 0 0 1-1.82-2.26c-.19-.32-.02-.5.14-.66.15-.14.33-.38.49-.56.16-.19.21-.32.32-.54.1-.21.05-.4-.03-.56-.08-.16-.73-1.75-1-2.4-.26-.63-.53-.54-.73-.55h-.62c-.21 0-.56.08-.86.4-.3.32-1.13 1.1-1.13 2.69 0 1.58 1.16 3.12 1.32 3.33.16.22 2.28 3.47 5.52 4.87.77.33 1.37.53 1.84.68.77.24 1.48.21 2.03.13.62-.09 1.92-.78 2.19-1.54.27-.76.27-1.4.19-1.54-.08-.13-.3-.21-.62-.37Z"/></svg>';
  // Carita del bot (SVG propio, sin archivos externos).
  var BOT = '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><circle cx="20" cy="20" r="20" fill="#00ff7f"/><circle cx="20" cy="6.5" r="2.2" fill="#130f1e"/><path d="M20 8.5v3.5" stroke="#130f1e" stroke-width="2" stroke-linecap="round"/><rect x="8.5" y="12" width="23" height="18" rx="6.5" fill="#130f1e"/><rect x="4.5" y="18" width="3" height="6.5" rx="1.5" fill="#130f1e"/><rect x="32.5" y="18" width="3" height="6.5" rx="1.5" fill="#130f1e"/><circle cx="15.3" cy="20" r="2.7" fill="#00ff7f"/><circle cx="24.7" cy="20" r="2.7" fill="#00ff7f"/><path d="M15.5 26h9" stroke="#00ff7f" stroke-width="2" stroke-linecap="round"/></svg>';

  var host = document.createElement('div');
  host.setAttribute('data-flaksbot', '');
  var root = host.attachShadow({ mode: 'open' });
  root.innerHTML =
    '<style>' + CSS + '</style><div class="fb">' +
    '<section class="panel" role="dialog" aria-label="Escribinos por WhatsApp" hidden>' +
    '<div class="head"><span class="av">' + BOT + '</span><div class="who"><b>FlaksBot</b><span><i class="dot"></i><em class="resp" style="font-style:normal"></em></span></div><button type="button" class="close" aria-label="Cerrar">×</button></div>' +
    '<div class="body"><div class="say"><span class="av">' + BOT + '</span><div class="bubble"><span class="b1">Dejanos tu nombre y WhatsApp.</span><small class="b2">Así te atendemos más rápido.</small></div></div>' +
    '<form class="form" novalidate autocomplete="on">' +
    '<label for="fb-name">¿Cómo te llamás?</label><input class="f" id="fb-name" name="name" maxlength="80" autocomplete="given-name" placeholder="Tu nombre" required><div class="err" id="e-name" aria-live="polite"></div>' +
    '<label for="fb-biz">¿A qué te dedicás? <span class="opt">(opcional)</span></label><input class="f" id="fb-biz" name="business" maxlength="120" autocomplete="organization-title" placeholder="Ej: tienda de ropa, estudio contable"><div class="err" id="e-biz" aria-live="polite"></div>' +
    '<label for="fb-tel">¿Cuál es tu número de WhatsApp?</label><input class="f" id="fb-tel" name="phone" type="tel" inputmode="numeric" maxlength="20" autocomplete="tel" placeholder="Ej: 11 5555 5555" required><div class="err" id="e-tel" aria-live="polite"></div>' +
    '<div class="trap" aria-hidden="true"><label for="fb-web">No completar</label><input id="fb-web" name="website" tabindex="-1" autocomplete="off"></div>' +
    '<p class="err" role="status" data-save-status></p><button type="submit" class="go">' + ICON_WA + '<span class="gotxt">Ir a WhatsApp</span></button></form>' +
    '<div class="done" hidden></div></div>' +
    '<div class="note">Al continuar aceptás nuestra <a href="/privacidad" target="_blank" rel="noopener">política de privacidad</a>.</div>' +
    '</section>' +
    '<button type="button" class="launcher" aria-label="Escribinos por WhatsApp" aria-expanded="false">' + ICON_WA + '</button><span class="tip" aria-hidden="true">¿Hablamos?</span></div>';

  var $ = function (s) { return root.querySelector(s); };
  var launcher = $('.launcher'), panel = $('.panel'), form = $('.form'), done = $('.done'), intro = $('.say');
  var submitButton = form.querySelector('button[type="submit"]');
  var saveStatus = $('[data-save-status]');
  var saving = false;

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  // El texto de respuesta se calcula al abrir (por si la página lleva horas abierta y cruzó el horario).
  function refreshHours() {
    var on = enHorario();
    root.querySelector('.resp').textContent = on ? T_SOON : T_LATER;
    root.querySelector('.dot').className = 'dot' + (on ? '' : ' off');
    return on;
  }

  // Textos según el origen: con el cartel de descuento, el asistente pide los datos para acceder al descuento.
  function applyMode() {
    var promo = !!PROMO, off = promoOff();
    root.querySelector('.b1').textContent = promo ? 'Dejanos tu nombre y WhatsApp para pedir tu ' + off + '.' : 'Dejanos tu nombre y WhatsApp.';
    root.querySelector('.b2').textContent = promo ? 'Te lo aplicamos por WhatsApp.' : 'Así te atendemos más rápido.';
    root.querySelector('.gotxt').textContent = promo ? 'Quiero mi ' + off + ' por WhatsApp' : 'Ir a WhatsApp';
  }
  // Modo directo: abre WhatsApp en el mismo clic con el texto de la página (o el del cartel de descuento).
  // Cuenta la apertura igual que antes (evento anónimo 'open' para el panel y flaksbot_open para GTM).
  function goDirect() {
    track('flaksbot_open');
    beacon('open');
    var url = 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(PROMO && PROMO.waText ? PROMO.waText : BASE_TEXT);
    var link = document.querySelector('a[data-flaksbot-wa]');
    if (link) { link.href = url; link.setAttribute('data-wa', PROMO ? 'promo' : 'float'); link.click(); link.setAttribute('data-wa', 'float'); } else { try { window.open(url, '_blank', 'noopener'); } catch (err) {} }
    track('flaksbot_whatsapp_click');
  }

  // El cartel de descuento de la página abre el asistente en modo promo.
  window.addEventListener('flaksbot:open', function (e) {
    if (saving) { if (panel.hidden) open(); return; }
    var d = (e && e.detail) || {};
    PROMO = d.id ? { id: String(d.id).slice(0, 30), title: String(d.title || '').slice(0, 120), waText: String(d.waText || '').slice(0, 300) } : null;
    if (DIRECT) { goDirect(); return; }
    if (!panel.hidden && !done.hidden) { close(); }
    applyMode();
    if (panel.hidden) open(); else { refreshHours(); beacon('open'); }
  });

  document.addEventListener('click', function (event) {
    var trigger = event.target.closest('[data-flaksbot-budget]');
    if (!trigger || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    window.dispatchEvent(new CustomEvent('flaksbot:open'));
  });

  function open() {
    applyMode();
    refreshHours();
    panel.hidden = false; launcher.setAttribute('aria-expanded', 'true'); syncAway();
    track('flaksbot_open');
    beacon('open');
    if (!WA_NUMBER) loadConfig();
    setTimeout(function () { var f = $('#fb-name'); if (f && !form.hidden) f.focus({ preventScroll: true }); }, 50);
  }
  function close() {
    // Al cerrar tras enviar, el formulario vuelve a empezar de cero (no se guardan datos en el navegador).
    if (!done.hidden) { form.reset(); form.hidden = false; intro.hidden = false; done.hidden = true; done.textContent = ''; }
    panel.hidden = true; launcher.setAttribute('aria-expanded', 'false'); syncAway(); if (!fbRoot.classList.contains('away')) launcher.focus();
  }
  launcher.addEventListener('click', function () {
    if (DIRECT) { PROMO = null; goDirect(); return; }
    if (panel.hidden) { if (!saving) PROMO = null; open(); } else close();
  });
  if (DIRECT) launcher.removeAttribute('aria-expanded');
  $('.close').addEventListener('click', close);

  // Esconder el botón cuando la página lo pide (formulario a la vista, menú abierto, cartel de descuento).
  // Si el panel está abierto no se esconde nada.
  var fbRoot = $('.fb'), awayReasons = {}, hideSeen = [];
  function syncAway() {
    var away = panel.hidden && (hideSeen.length > 0 || Object.keys(awayReasons).length > 0);
    fbRoot.classList.toggle('away', away);
    if (away) { launcher.setAttribute('tabindex', '-1'); launcher.setAttribute('aria-hidden', 'true'); }
    else { launcher.removeAttribute('tabindex'); launcher.removeAttribute('aria-hidden'); }
  }
  window.addEventListener('flaksbot:hide', function (e) { awayReasons[(e && e.detail && e.detail.reason) || 'page'] = true; syncAway(); });
  window.addEventListener('flaksbot:show', function (e) { delete awayReasons[(e && e.detail && e.detail.reason) || 'page']; syncAway(); });
  function watchHide() {
    if (!('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var i = hideSeen.indexOf(en.target);
        if (en.isIntersecting && i < 0) hideSeen.push(en.target);
        if (!en.isIntersecting && i >= 0) hideSeen.splice(i, 1);
      });
      syncAway();
    }, { threshold: 0.15 });
    document.querySelectorAll('[data-flaksbot-hide]').forEach(function (n) { io.observe(n); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchHide); else watchHide();
  root.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { e.stopPropagation(); close(); } });

  // Instalaciones en sitios de clientes: el número de WhatsApp se pide al servidor si no vino en el atributo.
  function loadConfig() {
    fetch(API + '/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: KEY }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (j.ok && j.whatsapp) WA_NUMBER = j.whatsapp; }).catch(function () {});
  }

  function setErr(id, input, msg) {
    $(id).textContent = msg || '';
    if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  }
  // Mensajes concretos para el teléfono: en las grabaciones la gente no entendía qué le faltaba.
  function telError(digits) {
    if (!digits) return 'Escribí tu número de WhatsApp.';
    if (digits.length < 8) return 'Te faltan números: agregá el código de área. Ej: 11 5555 5555.';
    if (digits.length > 15) return 'Sobran números. Escribilo sin el 0 ni el 15. Ej: 11 5555 5555.';
    return '';
  }
  // El error del teléfono se borra apenas el número queda bien, sin esperar a reenviar.
  $('#fb-tel').addEventListener('input', function () {
    var t = $('#fb-tel');
    if (t.getAttribute('aria-invalid') === 'true' && !telError(t.value.replace(/\D/g, ''))) setErr('#e-tel', t, '');
  });
  function validate() {
    var n = $('#fb-name'), b = $('#fb-biz'), t = $('#fb-tel');
    var name = n.value.replace(/\s+/g, ' ').trim(), biz = b.value.replace(/\s+/g, ' ').trim(), digits = t.value.replace(/\D/g, '');
    setErr('#e-name', n, name.length < 2 ? 'Escribí tu nombre.' : '');
    setErr('#e-biz', b, '');
    setErr('#e-tel', t, telError(digits));
    var first = [n, b, t].filter(function (i) { return i.getAttribute('aria-invalid') === 'true'; })[0];
    if (first) { first.focus(); return null; }
    return { name: name, business: biz, phone: digits };
  }

  form.addEventListener('input', function () { if (!sent.start[source()]) { track('flaksbot_start'); beacon('start'); } });

  function waUrl(d) {
    var text = (PROMO && PROMO.waText ? PROMO.waText : BASE_TEXT) + '\nSoy ' + d.name + (d.business ? ' y me dedico a ' + d.business : '') + '. Mi número: ' + d.phone + '.';
    return 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(text);
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (saving) return;
    var d = validate();
    if (!d) return;
    if (!WA_NUMBER) { setErr('#e-tel', $('#fb-tel'), 'No pudimos conectarnos. Probá de nuevo en unos minutos.'); loadConfig(); return; }
    saving = true;
    submitButton.disabled = true;
    saveStatus.textContent = 'Guardando tu consulta…';
    var url = waUrl(d);
    // WhatsApp se abre en el mismo gesto del clic (si no, el navegador bloquea la ventana); el prospecto se guarda en paralelo.
    // En flaks.com.ar se "toca" un enlace oculto de la página: así GTM mide el clic igual que el WhatsApp flotante de antes.
    var link = document.querySelector('a[data-flaksbot-wa]');
    if (link) { link.href = url; link.setAttribute('data-wa', PROMO ? 'promo' : 'float'); link.click(); link.setAttribute('data-wa', 'float'); } else { try { window.open(url, '_blank', 'noopener'); } catch (err) {} }
    track('flaksbot_whatsapp_click');
    // Campaña: de la URL actual o, si la persona ya navegó por el sitio, la que guardó el sitio al llegar (solo lectura).
    var utm = {}, p = new URLSearchParams(location.search), saved = {};
    try { saved = JSON.parse(sessionStorage.getItem('flaks_utm') || '{}'); } catch (e) { saved = {}; }
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid'].forEach(function (k) { var v = p.get(k) || saved[k]; if (v) utm[k] = String(v).slice(0, 200); });
    try {
      var response = await fetch(API + '/lead', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
        body: JSON.stringify({ key: KEY, name: d.name, business: d.business, phone: d.phone, website: $('#fb-web').value, page: location.origin + location.pathname, utm: utm, source: source(), promo: PROMO ? PROMO.id : null, device: device(), referrer: (function () { try { return document.referrer ? new URL(document.referrer).origin : ''; } catch (e) { return ''; } })() })
      });
      var result = await response.json();
      if (!response.ok || result.saved !== true) throw new Error('Consulta sin guardar');
      if (result.created === true) track('flaksbot_lead_captured');
      saveStatus.textContent = '';
    } catch (error) {
      saveStatus.textContent = 'No pudimos guardar tu consulta. Podés enviarla por WhatsApp o volver a intentar.';
      return;
    } finally {
      saving = false;
      submitButton.disabled = false;
    }

    form.hidden = true; intro.hidden = true; done.hidden = false; done.textContent = '';
    var bubble = el('div', 'bubble', '¡Listo, ' + d.name.split(' ')[0] + '! ' + (PROMO ? 'Tu ' + promoOff() + ' te lo aplicamos por WhatsApp. ' : '') + (enHorario() ? T_SOON : T_LATER));
    var say = el('div', 'say'); var av = el('span', 'av'); av.innerHTML = BOT; say.appendChild(av); say.appendChild(bubble);
    done.appendChild(say);
    // Por si el navegador bloqueó la ventana: queda el botón para abrir WhatsApp a mano.
    var a = el('a', 'go'); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.innerHTML = ICON_WA; a.appendChild(el('span', null, '¿No se abrió? Abrir WhatsApp'));
    done.appendChild(a);
  });

  function mount() { document.body.appendChild(host); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
