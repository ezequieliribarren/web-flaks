// Panel de atención de FlaksBot (bandeja mínima de la fase 4). Todo texto externo se inserta con textContent.
(function () {
  'use strict';
  var API = '/flaksbot/api/admin';
  var $ = function (s) { return document.querySelector(s); };
  var S = { csrf: null, user: null, filter: 'pending', current: null, lastMsg: 0, convs: [], available: false, seenPending: null, timers: {} };

  function api(method, path, body) {
    var h = { 'Content-Type': 'application/json' };
    if (S.csrf && method !== 'GET') h['x-csrf-token'] = S.csrf;
    return fetch(API + path, { method: method, headers: h, credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && path !== '/login') { showLogin(); }
        j.status = r.status; return j;
      });
    });
  }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function hhmm(t) { try { return new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }

  function showLogin() {
    stopTimers(); $('#app').hidden = true; $('#login').hidden = false; S.csrf = null;
  }
  function showApp() {
    $('#login').hidden = true; $('#app').hidden = false;
    $('#who').textContent = S.user.name;
    var canAvail = !!S.user.tenantId;
    $('#avail').hidden = !canAvail;
    setAvail(S.available);
    if ('Notification' in window && Notification.permission === 'default') $('#notif').hidden = false;
    refreshList(); startTimers();
  }
  function setAvail(on) {
    S.available = on;
    var b = $('#avail'); b.setAttribute('aria-pressed', String(on)); b.querySelector('span').textContent = on ? 'Disponible' : 'No disponible';
  }

  // ---- Sesión ----
  $('#loginForm').addEventListener('submit', function (e) {
    e.preventDefault(); $('#loginErr').textContent = '';
    api('POST', '/login', { email: $('#email').value, password: $('#pass').value }).then(function (j) {
      $('#pass').value = '';
      if (!j.ok) { $('#loginErr').textContent = j.error || 'No se pudo ingresar.'; return; }
      S.csrf = j.csrf; S.user = j.user; S.available = false; showApp();
    });
  });
  $('#logout').addEventListener('click', function () {
    var done = function () { showLogin(); };
    (S.available ? api('POST', '/me/availability', { available: false }) : Promise.resolve()).then(function () { return api('POST', '/logout'); }).then(done, done);
  });
  $('#avail').addEventListener('click', function () {
    api('POST', '/me/availability', { available: !S.available }).then(function (j) { if (j.ok) setAvail(j.available); });
  });
  $('#notif').addEventListener('click', function () {
    Notification.requestPermission().then(function () { $('#notif').hidden = true; });
  });
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      S.filter = b.getAttribute('data-f');
      document.querySelectorAll('.tabs button').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
      refreshList();
    });
  });

  // ---- Lista ----
  function statusPill(c) {
    if (c.closed) return el('span', 'pill', 'Cerrada');
    if (c.status === 'pending_operator') return el('span', 'pill pending', 'Pide asesor');
    if (c.status === 'human_active') return el('span', 'pill active', c.assignedTo ? 'Atiende ' + c.assignedTo.split(' ')[0] : 'En atención');
    if (c.status === 'whatsapp_requested') return el('span', 'pill', 'WhatsApp pedido');
    return el('span', 'pill', 'Con el asistente');
  }
  function refreshList() {
    return api('GET', '/conversations?filter=' + S.filter).then(function (j) {
      if (!j.ok) return;
      S.convs = j.conversations; if (typeof j.available === 'boolean' && S.user.tenantId) setAvail(j.available);
      var ul = $('#list'); ul.textContent = '';
      if (!j.conversations.length) { var li0 = el('li', 'empty', 'No hay conversaciones en esta vista.'); ul.appendChild(li0); }
      j.conversations.forEach(function (c) {
        var li = el('li'); var b = el('button'); b.type = 'button';
        if (S.current === c.id) b.setAttribute('aria-current', 'true');
        var r1 = el('div', 'row1'); r1.appendChild(statusPill(c));
        r1.appendChild(el('span', null, hhmm(c.lastActivityAt)));
        if (c.unread) r1.appendChild(el('span', 'unread', String(c.unread)));
        b.appendChild(r1);
        b.appendChild(el('div', 'last', c.summary || c.lastMessage || 'Sin mensajes'));
        b.addEventListener('click', function () { openConv(c.id); });
        li.appendChild(b); ul.appendChild(li);
      });
      alertNew();
    });
  }
  // Aviso de pendientes nuevos: título de la pestaña y notificación del navegador (sin datos del visitante).
  function alertNew() {
    var pend = S.convs.filter(function (c) { return c.status === 'pending_operator' || c.unread > 0; });
    var n = pend.reduce(function (a, c) { return a + (c.unread || 1); }, 0);
    document.title = (n ? '(' + n + ') ' : '') + 'FlaksBot · Panel';
    var sig = pend.map(function (c) { return c.id + ':' + c.unread; }).join('|');
    if (S.seenPending !== null && sig !== S.seenPending && n && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification('FlaksBot', { body: 'Hay conversaciones esperando respuesta.' }); } catch (e) {}
    }
    S.seenPending = sig;
  }

  // ---- Conversación abierta ----
  function openConv(id) {
    S.current = id; S.lastMsg = 0; $('#msgs').textContent = '';
    ['#info', '#msgs', '#hint', '#reply'].forEach(function (s) { $(s).hidden = false; });
    $('#none').hidden = true;
    loadConv(true); refreshList();
  }
  function loadConv(full) {
    if (!S.current) return;
    var id = S.current;
    return api('GET', '/conversations/' + encodeURIComponent(id) + '?since=' + (full ? 0 : S.lastMsg)).then(function (j) {
      if (!j.ok || id !== S.current) return;
      var box = $('#msgs'), atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
      j.messages.forEach(function (m) {
        if (m.id <= S.lastMsg) return; S.lastMsg = m.id;
        var d = el('div', 'm ' + m.sender);
        if (m.sender === 'operator' && m.name) d.appendChild(el('small', null, m.name));
        if (m.sender === 'visitor') d.appendChild(el('small', null, 'Visitante · ' + hhmm(m.at)));
        d.appendChild(document.createTextNode(m.body)); box.appendChild(d);
      });
      if (atBottom || full) box.scrollTop = box.scrollHeight;
      renderInfo(j.conversation, j.lead);
    });
  }
  function renderInfo(c, lead) {
    var t = $('#infoText'); t.textContent = '';
    var l1 = el('div', null); l1.appendChild(statusPill(c)); t.appendChild(l1);
    var summary = (lead && lead.summary) || c.summary;
    t.appendChild(el('div', null, summary || 'El visitante todavía no respondió las preguntas.'));
    if (c.startUrl) t.appendChild(el('div', 'last', 'Página: ' + c.startUrl));
    var mine = c.assignedId === S.user.id, free = !c.assignedId;
    $('#take').hidden = c.closed || mine; $('#take').textContent = free ? 'Tomar conversación' : 'Tomar igual (la atiende ' + (c.assignedTo || 'otra persona') + ')';
    $('#take').disabled = !free && !(S.user.role === 'admin' || S.user.role === 'superadmin');
    $('#release').hidden = c.closed || free;
    $('#close').hidden = c.closed;
    $('#reply').hidden = c.closed; $('#hint').hidden = c.closed;
  }
  function act(path, body) {
    return api('POST', '/conversations/' + encodeURIComponent(S.current) + path, body || {}).then(function (j) {
      if (!j.ok) alert(j.error || 'No se pudo completar la acción.');
      return loadConv(false).then(refreshList);
    });
  }
  $('#take').addEventListener('click', function () {
    var c = S.convs.filter(function (x) { return x.id === S.current; })[0];
    act('/take', { force: !!(c && c.assignedId && c.assignedId !== S.user.id) });
  });
  $('#release').addEventListener('click', function () { if (confirm('¿Devolver la conversación al asistente automático?')) act('/release'); });
  $('#close').addEventListener('click', function () { if (confirm('¿Cerrar esta conversación? El visitante verá que finalizó.')) act('/close'); });
  function sendReply() {
    var ta = $('#body'), text = ta.value.trim();
    if (!text) return;
    ta.value = ''; ta.focus();
    api('POST', '/conversations/' + encodeURIComponent(S.current) + '/reply', { body: text }).then(function (j) {
      if (!j.ok) { ta.value = text; alert(j.error || 'No se pudo enviar.'); }
      return loadConv(false).then(refreshList);
    });
  }
  $('#reply').addEventListener('submit', function (e) { e.preventDefault(); sendReply(); });
  $('#body').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendReply(); } });

  // ---- Consulta periódica: lista 4 s (20 s con la pestaña oculta), chat abierto 3 s ----
  function stopTimers() { clearTimeout(S.timers.list); clearTimeout(S.timers.conv); }
  function startTimers() {
    stopTimers();
    (function tickList() { S.timers.list = setTimeout(function () { (S.csrf ? refreshList() : Promise.resolve()).then(tickList, tickList); }, document.hidden ? 20000 : 4000); })();
    (function tickConv() { S.timers.conv = setTimeout(function () { (S.csrf && S.current && !document.hidden ? loadConv(false) : Promise.resolve()).then(tickConv, tickConv); }, 3000); })();
  }

  api('GET', '/me').then(function (j) {
    if (j.ok) { S.csrf = j.csrf; S.user = j.user; S.available = !!j.user.available; showApp(); } else showLogin();
  });
})();
