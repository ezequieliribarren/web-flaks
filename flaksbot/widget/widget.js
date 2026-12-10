/*! FlaksBot widget — https://flaks.com.ar
 * Instalación: <script src="https://flaks.com.ar/flaksbot/widget.js" data-key="CLAVE_PUBLICA" async></script>
 * Atributos opcionales: data-flow, data-hint, data-offset-bottom (px), data-offset-bottom-mobile (px).
 * Vive en un Shadow DOM: no hereda ni pisa los estilos de la página. No guarda datos personales en el navegador. */
(function () {
  'use strict';
  var script = document.currentScript;
  if (!script || window.__flaksbot) return;
  var KEY = script.getAttribute('data-key');
  if (!KEY) return;
  window.__flaksbot = true;

  var API = (script.getAttribute('data-api') || new URL(script.src, location.href).origin) + '/flaksbot/api/public';
  var FLOW = script.getAttribute('data-flow') || 'landing-page';
  var HINT = script.getAttribute('data-hint') || '';
  var OFFSET = parseInt(script.getAttribute('data-offset-bottom'), 10) || 24;
  var OFFSET_M = parseInt(script.getAttribute('data-offset-bottom-mobile'), 10) || OFFSET;
  var LS = { visitor: 'flaksbot_v', conv: 'flaksbot_c' };
  var SS = { open: 'flaksbot_open', hint: 'flaksbot_hint' };

  function store(kind, k, v) {
    try {
      var s = kind === 'l' ? localStorage : sessionStorage;
      if (v === undefined) return s.getItem(k);
      if (v === null) s.removeItem(k);
      else s.setItem(k, v);
    } catch (e) {}
    return null;
  }

  // ---- Medición: solo ids de flujo/paso, nunca nombres, teléfonos, emails ni textos de la conversación ----
  function track(name, params) {
    try {
      (window.dataLayer = window.dataLayer || []).push(Object.assign({ event: name, flaksbot_flow: FLOW }, params || {}));
    } catch (e) {}
  }

  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box}',
    '.fb{font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:15px;line-height:1.45;color:#f4f2fa}',
    '.fb button{font:inherit;cursor:pointer}',
    '.fb :focus-visible{outline:3px solid #00ff7f;outline-offset:2px}',
    '.launcher{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:' + OFFSET + 'px;z-index:2147483000;width:60px;height:60px;border-radius:50%;border:2px solid #00ff7f;background:#332e46;color:#00ff7f;display:grid;place-items:center;box-shadow:0 10px 30px -8px rgba(19,15,30,.7),0 4px 12px rgba(0,0,0,.35);transition:transform .25s ease}',
    '.launcher:hover{transform:scale(1.07)}',
    '.launcher svg{width:28px;height:28px}',
    '.hint{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:' + (OFFSET + 72) + 'px;z-index:2147483000;max-width:min(300px,calc(100vw - 32px));background:#fff;color:#130f1e;border-radius:14px 14px 4px 14px;padding:12px 34px 12px 14px;box-shadow:0 12px 32px -10px rgba(19,15,30,.55);font-weight:600;font-size:14px;animation:pop .35s ease both}',
    '.hint button.txt{all:unset;cursor:pointer;display:block}',
    '.hint .x{position:absolute;top:4px;right:4px;width:28px;height:28px;border:0;border-radius:50%;background:transparent;color:#4b4560;font-size:18px;line-height:1}',
    '.panel{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:' + (OFFSET + 72) + 'px;z-index:2147483001;width:min(380px,calc(100vw - 32px));height:min(600px,calc(100dvh - ' + (OFFSET + 96) + 'px));display:flex;flex-direction:column;background:#130f1e;border:1px solid #3d3656;border-radius:18px;overflow:hidden;box-shadow:0 24px 60px -12px rgba(0,0,0,.65);animation:pop .25s ease both}',
    '.panel[hidden],.hint[hidden]{display:none}',
    '.head{display:flex;align-items:center;gap:10px;padding:14px 14px;background:#332e46;border-bottom:1px solid #4a4266}',
    '.avatar{flex:none;width:38px;height:38px;border-radius:50%;background:#00ff7f;color:#130f1e;display:grid;place-items:center;font-weight:800;font-family:Archivo,Inter,system-ui,sans-serif}',
    '.who{flex:1;min-width:0}',
    '.who b{display:block;font-family:Archivo,Inter,system-ui,sans-serif;font-size:16px;font-weight:700;color:#fff}',
    '.who span{display:flex;align-items:center;gap:6px;font-size:12.5px;color:#d6d1e6}',
    '.dot{width:8px;height:8px;border-radius:50%;background:#8b86a0}',
    '.dot.on{background:#00ff7f}',
    '.close{flex:none;width:44px;height:44px;border:0;border-radius:50%;background:transparent;color:#fff;font-size:22px}',
    '.close:hover{background:rgba(255,255,255,.1)}',
    '.log{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;scroll-behavior:smooth;overscroll-behavior:contain}',
    '.log{scrollbar-width:thin;scrollbar-color:#4a4266 transparent}',
    '.msg{max-width:86%;padding:10px 13px;border-radius:16px;white-space:pre-wrap;word-wrap:break-word;overflow-wrap:anywhere}',
    '.msg.bot{align-self:flex-start;background:#26203a;border-bottom-left-radius:4px}',
    '.msg.visitor{align-self:flex-end;background:#00ff7f;color:#130f1e;font-weight:500;border-bottom-right-radius:4px}',
    '.msg.operator{align-self:flex-start;background:#3a3157;border-bottom-left-radius:4px}',
    '.msg.system{align-self:center;background:transparent;color:#b9b3d0;font-size:12.5px;text-align:center;padding:2px 8px}',
    '.msg .by{display:block;font-size:11.5px;font-weight:700;color:#00ff7f;margin-bottom:2px}',
    '.badge{position:absolute;top:-6px;right:-6px;min-width:22px;height:22px;border-radius:11px;background:#ff4d6d;color:#fff;font:700 12px/22px Inter,system-ui,sans-serif;text-align:center;padding:0 6px}',
    '.badge[hidden]{display:none}',
    '.opts{align-self:stretch;display:flex;flex-direction:column;gap:8px;margin-top:2px}',
    '.opt{min-height:44px;text-align:left;padding:10px 14px;border-radius:12px;border:1.5px solid #00ff7f;background:transparent;color:#00ff7f;font-weight:600;transition:background .15s,color .15s}',
    '.opt:hover,.opt:focus-visible{background:#00ff7f;color:#130f1e}',
    '.wa{align-self:flex-start;display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:10px 18px;border-radius:999px;background:#00ff7f;color:#130f1e;font-weight:700;text-decoration:none}',
    '.wa:hover{filter:brightness(.92)}',
    '.typing{align-self:flex-start;display:flex;gap:4px;padding:13px 14px;background:#26203a;border-radius:16px;border-bottom-left-radius:4px}',
    '.typing i{width:7px;height:7px;border-radius:50%;background:#b9b3d0;animation:blink 1.1s infinite ease-in-out}',
    '.typing i:nth-child(2){animation-delay:.18s}.typing i:nth-child(3){animation-delay:.36s}',
    '.quick{display:flex;gap:8px;padding:8px 12px 0;background:#130f1e}',
    '.quick button{flex:1;min-height:40px;border:1px solid #4a4266;border-radius:999px;background:transparent;color:#e6e2f3;font-size:13px;font-weight:600}',
    '.quick button:hover{border-color:#00ff7f;color:#00ff7f}',
    '.form{display:flex;gap:8px;padding:10px 12px 6px;background:#130f1e}',
    '.form input{flex:1;min-width:0;min-height:46px;border-radius:999px;border:1px solid #4a4266;background:#1d1830;color:#fff;padding:0 16px;font:inherit}',
    '.form input::placeholder{color:#a9a3bf}',
    '.form button{flex:none;width:46px;height:46px;border:0;border-radius:50%;background:#00ff7f;color:#130f1e;display:grid;place-items:center}',
    '.form button svg{width:20px;height:20px}',
    '.foot{padding:2px 14px 10px;font-size:11.5px;color:#a9a3bf;background:#130f1e}',
    '.foot a{color:#d6d1e6}',
    '.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}',
    '@keyframes pop{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}',
    '@keyframes blink{0%,80%,100%{opacity:.3}40%{opacity:1}}',
    '@media (max-width:480px){.launcher{bottom:' + OFFSET_M + 'px}.hint{bottom:' + (OFFSET_M + 72) + 'px}.panel{right:8px;left:8px;width:auto;bottom:8px;height:min(88dvh,640px)}}',
    '@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;scroll-behavior:auto!important}}'
  ].join('');

  var ICON_CHAT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M9 11h6M9 14h4"/></svg>';
  var ICON_SEND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/></svg>';

  var host = document.createElement('div');
  host.setAttribute('data-flaksbot', '');
  var root = host.attachShadow({ mode: 'open' });
  root.innerHTML =
    '<style>' + CSS + '</style><div class="fb">' +
    '<div class="hint" hidden><button type="button" class="txt"></button><button type="button" class="x" aria-label="Cerrar mensaje">×</button></div>' +
    '<section class="panel" role="dialog" aria-label="Chat con FlaksBot" hidden>' +
    '<div class="head"><div class="avatar" aria-hidden="true">F</div><div class="who"><b>FlaksBot</b><span><i class="dot"></i><em style="font-style:normal" class="avail">Asistente comercial de FLAKS</em></span></div><button type="button" class="close" aria-label="Cerrar chat">×</button></div>' +
    '<div class="log" role="log" aria-live="polite" aria-relevant="additions" tabindex="0" aria-label="Conversación"></div>' +
    '<div class="quick"><button type="button" data-q="act_human">Hablar con un asesor</button><button type="button" data-q="act_wa">Ir a WhatsApp</button></div>' +
    '<form class="form" autocomplete="off"><label class="sr" for="fbq">Escribí tu mensaje</label><input id="fbq" name="q" maxlength="500" placeholder="Escribí tu consulta…" enterkeyhint="send"><button type="submit" aria-label="Enviar">' + ICON_SEND + '</button></form>' +
    '<div class="foot">Al chatear aceptás nuestra <a href="/privacidad" target="_blank" rel="noopener">política de privacidad</a>.</div>' +
    '</section>' +
    '<button type="button" class="launcher" aria-label="Abrir chat con FlaksBot" aria-expanded="false">' + ICON_CHAT + '<span class="badge" hidden></span></button></div>';

  var $ = function (s) { return root.querySelector(s); };
  var launcher = $('.launcher'), panel = $('.panel'), log = $('.log'), hint = $('.hint'), form = $('.form'), input = $('.form input');
  var dot = $('.dot'), avail = $('.avail'), badge = $('.badge');

  var S = { started: false, starting: false, busy: false, conv: null, visitor: null, lastId: 0, leadTracked: false, convTracked: false, hasVisitorMsg: false, live: false, polling: false, unread: 0 };
  var pollTimer = null, lastActivity = Date.now();

  function api(path, body) {
    var payload = Object.assign({ key: KEY, flow: FLOW, visitor: S.visitor, conversation: S.conv }, body);
    return fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), keepalive: true })
      .then(function (r) { return r.json().then(function (j) { j.status = r.status; return j; }); });
  }

  function scroll() { log.scrollTop = log.scrollHeight; }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function clearOptions() { var o = log.querySelectorAll('.opts'); for (var i = 0; i < o.length; i++) o[i].remove(); }

  function render(m, interactive) {
    var kind = m.sender === 'visitor' ? 'visitor' : m.sender === 'operator' ? 'operator' : m.sender === 'system' ? 'system' : 'bot';
    var b = el('div', 'msg ' + kind);
    if (kind === 'operator' && m.name) b.appendChild(el('span', 'by', m.name));
    b.appendChild(document.createTextNode(m.body));
    log.appendChild(b);
    if (m.link && /^https:\/\/wa\.me\/\d+\?text=/.test(m.link.url)) {
      var a = el('a', 'wa', m.link.label);
      a.href = m.link.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.addEventListener('click', function () {
        track('flaksbot_whatsapp_click');
        api('/wa-click', {}).catch(function () {});
      });
      log.appendChild(a);
    }
    if (m.options && m.options.length && interactive) {
      var wrap = el('div', 'opts');
      m.options.forEach(function (o) {
        var btn = el('button', 'opt', o.label);
        btn.type = 'button';
        btn.dataset.id = o.id;
        btn.addEventListener('click', function () { send({ type: 'option', id: o.id }); });
        wrap.appendChild(btn);
      });
      log.appendChild(wrap);
    }
  }

  function setState(st) {
    if (!st) return;
    var on = st.operators > 0;
    dot.className = 'dot' + (on ? ' on' : '');
    avail.textContent = st.attention === 'human_active' ? 'Conversando con el equipo' : on ? 'Equipo disponible ahora' : 'Asistente comercial de FLAKS';
    S.live = !!st.live && !st.closed;
  }

  // ---- Respuestas de un asesor: consulta periódica (el hosting no admite WebSockets) ----
  // 3 s con la charla activa, 8 s si lleva un rato quieta, 30 s con la pestaña oculta o el chat cerrado.
  function pollDelay() { return document.hidden || panel.hidden ? 30000 : Date.now() - lastActivity < 120000 ? 3000 : 8000; }
  function schedulePoll() {
    clearTimeout(pollTimer);
    if (S.started && S.live) pollTimer = setTimeout(poll, pollDelay());
  }
  function poll() {
    if (S.busy || S.polling) return schedulePoll();
    S.polling = true;
    api('/poll', { since: S.lastId }).then(function (j) {
      if (!j.ok) { if (j.status === 404) S.live = false; return; }
      var fresh = (j.messages || []).filter(function (m) { return m.id > S.lastId; });
      fresh.forEach(function (m) { S.lastId = Math.max(S.lastId, m.id); });
      var shown = fresh.filter(function (m) { return m.sender !== 'visitor'; }); // lo que escribió el visitante ya está en pantalla
      shown.forEach(function (m) { render(m, false); });
      if (shown.length) {
        lastActivity = Date.now(); scroll();
        if (panel.hidden) { S.unread += shown.length; badge.textContent = S.unread > 9 ? '9+' : String(S.unread); badge.hidden = false; launcher.setAttribute('aria-label', 'Abrir chat con FlaksBot (' + S.unread + ' mensajes nuevos)'); }
      }
      setState(j.state);
    }).catch(function () {}).then(function () { S.polling = false; schedulePoll(); });
  }
  document.addEventListener('visibilitychange', schedulePoll);

  // Muestra mensajes del bot de a uno, con el indicador "escribiendo…".
  function playBot(msgs) {
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    return msgs.reduce(function (p, m, i) {
      return p.then(function () {
        S.lastId = Math.max(S.lastId, m.id);
        var last = i === msgs.length - 1;
        if (reduce) { render(m, last); scroll(); return; }
        var t = el('div', 'typing'); t.setAttribute('aria-hidden', 'true');
        t.innerHTML = '<i></i><i></i><i></i>';
        log.appendChild(t); scroll();
        return new Promise(function (res) { setTimeout(res, Math.min(350 + m.body.length * 6, 1100)); }).then(function () {
          t.remove(); render(m, last); scroll();
        });
      });
    }, Promise.resolve());
  }

  function showError(msg) {
    var b = el('div', 'msg bot', msg || 'No pudimos conectarnos en este momento. Probá de nuevo en unos minutos.');
    b.setAttribute('role', 'alert');
    log.appendChild(b); scroll();
  }

  function start() {
    if (S.started || S.starting) return Promise.resolve();
    S.starting = true;
    S.visitor = store('l', LS.visitor);
    return fetch(API + '/start', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        key: KEY, flow: FLOW, visitor: S.visitor, page: location.origin + location.pathname,
        referrer: document.referrer ? new URL(document.referrer).origin : '',
        utm: (function () { var o = {}, p = new URLSearchParams(location.search); ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].forEach(function (k) { if (p.get(k)) o[k] = p.get(k); }); return o; })()
      })
    }).then(function (r) { return r.json(); }).then(function (j) {
      S.starting = false;
      if (!j.ok) throw new Error(j.error || 'start');
      S.started = true; S.visitor = j.visitor; S.conv = j.conversation;
      store('l', LS.visitor, j.visitor);
      setState(j.state);
      var msgs = j.messages || [];
      S.hasVisitorMsg = msgs.some(function (m) { return m.sender === 'visitor'; });
      // Historial ya conocido: se muestra completo; solo el último mensaje conserva sus botones.
      var lastWithOpts = -1;
      msgs.forEach(function (m, i) { if (m.options) lastWithOpts = i; });
      msgs.forEach(function (m, i) { S.lastId = Math.max(S.lastId, m.id); render(m, i === lastWithOpts && i === msgs.length - 1); });
      scroll();
      schedulePoll();
    }).catch(function (e) {
      S.starting = false;
      showError();
    });
  }

  function send(action) {
    if (S.busy || !S.started) return;
    S.busy = true; lastActivity = Date.now();
    clearOptions();
    var tmp = null;
    if (action.type === 'text') { tmp = { sender: 'visitor', body: action.text, id: 0 }; render(tmp, false); scroll(); }
    api('/message', { action: action }).then(function (j) {
      if (j.status === 409 || j.status === 404) { // conversación finalizada o inexistente: empezar de nuevo
        store('l', LS.conv, null); S.started = false; S.conv = null; log.textContent = ''; return start();
      }
      if (!j.ok) { showError(j.error); return; }
      if (!S.hasVisitorMsg) { S.hasVisitorMsg = true; track('flaksbot_conversation_started'); }
      setState(j.state);
      return playBot(j.messages || []).then(function () {
        if (j.state && j.state.attention === 'pending_operator') track('flaksbot_human_requested');
        if (action.type === 'option' && /^(need|ind|goal)_/.test(action.id) && !S.leadTracked) { S.leadTracked = true; track('flaksbot_lead_captured', { flaksbot_step: action.id.split('_')[0] }); }
      });
    }).catch(function () { showError(); }).then(function () { S.busy = false; schedulePoll(); });
  }

  // Al tocar un botón, el mensaje del visitante se agrega de inmediato (antes de la respuesta del servidor).
  log.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.opt');
    if (b && !S.busy) { log.appendChild(el('div', 'msg visitor', b.textContent)); scroll(); }
  }, true);

  function open() {
    hint.hidden = true; store('s', SS.hint, '1');
    panel.hidden = false; launcher.setAttribute('aria-expanded', 'true'); launcher.setAttribute('aria-label', 'Cerrar chat con FlaksBot');
    S.unread = 0; badge.hidden = true; lastActivity = Date.now(); schedulePoll(); scroll();
    store('s', SS.open, '1');
    track('flaksbot_open');
    start().then(function () { setTimeout(function () { input.focus({ preventScroll: true }); }, 50); });
  }
  function close() {
    panel.hidden = true; launcher.setAttribute('aria-expanded', 'false'); launcher.setAttribute('aria-label', 'Abrir chat con FlaksBot');
    store('s', SS.open, null); launcher.focus();
  }

  launcher.addEventListener('click', function () { panel.hidden ? open() : close(); });
  $('.close').addEventListener('click', close);
  root.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { e.stopPropagation(); close(); } });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var t = input.value.trim();
    if (!t) return;
    input.value = '';
    send({ type: 'text', text: t });
  });
  root.querySelectorAll('.quick button').forEach(function (b) {
    b.addEventListener('click', function () {
      if (!S.busy) { log.appendChild(el('div', 'msg visitor', b.textContent)); scroll(); }
      send({ type: 'option', id: b.getAttribute('data-q') });
    });
  });
  $('.hint .txt').addEventListener('click', open);
  $('.hint .x').addEventListener('click', function () { hint.hidden = true; store('s', SS.hint, '1'); });

  function mount() {
    document.body.appendChild(host);
    if (store('s', SS.open) === '1') { panel.hidden = false; launcher.setAttribute('aria-expanded', 'true'); start(); }
    else if (HINT && !store('s', SS.hint)) {
      $('.hint .txt').textContent = HINT;
      setTimeout(function () { if (panel.hidden && !store('s', SS.hint)) hint.hidden = false; }, 4000);
    }
  }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
