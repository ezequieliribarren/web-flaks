// Panel de FlaksBot: lista simple de prospectos. Todo texto externo se inserta con textContent.
(function () {
  'use strict';
  var API = '/flaksbot/api/admin';
  var TZ = 'America/Argentina/Buenos_Aires';
  var $ = function (s) { return document.querySelector(s); };
  var S = { csrf: null, user: null, filter: 'new', timer: null, baseTitle: document.title };

  function api(method, path, body) {
    var h = { 'Content-Type': 'application/json' };
    if (S.csrf && method !== 'GET') h['x-csrf-token'] = S.csrf;
    return fetch(API + path, { method: method, headers: h, credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && path !== '/login') showLogin();
        j.status = r.status; return j;
      });
    });
  }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function fmtDate(t) { return new Date(t).toLocaleDateString('es-AR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }); }
  function fmtTime(t) { return new Date(t).toLocaleTimeString('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }); }

  // Número argentino → formato que entiende wa.me (54 + 9 + área + número). Si ya trae 54, se respeta.
  function waNumber(phone) {
    var d = String(phone || '').replace(/\D/g, '').replace(/^00/, '');
    if (d.indexOf('54') === 0) return d;
    d = d.replace(/^0/, '');
    return '54' + (d.charAt(0) === '9' ? '' : '9') + d;
  }

  function showLogin() { clearInterval(S.timer); $('#app').hidden = true; $('#login').hidden = false; S.csrf = null; document.title = S.baseTitle; }
  function showApp() {
    $('#login').hidden = true; $('#app').hidden = false;
    $('#who').textContent = S.user.name;
    refresh();
    clearInterval(S.timer);
    S.timer = setInterval(function () { if (!document.hidden) refresh(); }, 30000);
  }

  $('#loginForm').addEventListener('submit', function (e) {
    e.preventDefault(); $('#loginErr').textContent = '';
    api('POST', '/login', { email: $('#email').value, password: $('#pass').value }).then(function (j) {
      $('#pass').value = '';
      if (!j.ok) { $('#loginErr').textContent = j.error || 'No se pudo ingresar.'; return; }
      S.csrf = j.csrf; S.user = j.user; showApp();
    });
  });
  $('#logout').addEventListener('click', function () { var done = function () { showLogin(); }; api('POST', '/logout').then(done, done); });
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      S.filter = b.getAttribute('data-f');
      document.querySelectorAll('.tabs button').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
      refresh();
    });
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && S.csrf) refresh(); });

  function render(leads) {
    var box = $('#list'); box.textContent = '';
    if (!leads.length) { box.appendChild(el('div', 'empty', S.filter === 'new' ? 'No hay prospectos por contactar. 🎉' : 'Todavía no hay prospectos acá.')); return; }
    leads.forEach(function (l) {
      var row = el('div', 'row' + (l.contacted ? ' done' : ''));
      row.appendChild(el('span', null, fmtDate(l.createdAt)));
      row.appendChild(el('span', null, fmtTime(l.createdAt)));
      row.appendChild(el('span', 'name', l.name || '—'));
      var a = el('a', null, l.phone || '—');
      if (l.phone) {
        a.href = 'https://wa.me/' + waNumber(l.phone) + '?text=' + encodeURIComponent('Hola ' + String(l.name || '').split(' ')[0] + '! Te escribimos de FLAKS por tu consulta.');
        a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.setAttribute('aria-label', 'Escribir por WhatsApp a ' + (l.name || l.phone));
      }
      row.appendChild(a);
      row.appendChild(el('span', 'biz', l.business || '—'));
      var lab = el('label', 'chk'), cb = el('input'); cb.type = 'checkbox'; cb.checked = l.contacted;
      cb.setAttribute('aria-label', 'Marcar a ' + (l.name || 'este prospecto') + ' como contactado');
      cb.addEventListener('change', function () {
        cb.disabled = true;
        api('POST', '/leads/' + encodeURIComponent(l.id) + '/stage', { stage: cb.checked ? 'contacted' : 'new' }).then(function (j) {
          if (!j.ok) { cb.checked = !cb.checked; alert(j.error || 'No se pudo guardar.'); }
          cb.disabled = false; refresh();
        });
      });
      lab.appendChild(cb); lab.appendChild(document.createTextNode(l.contacted ? 'Sí' : 'No'));
      row.appendChild(lab);
      box.appendChild(row);
    });
  }

  function refresh() {
    return api('GET', '/leads?limit=500' + (S.filter ? '&stage=' + S.filter : '')).then(function (j) {
      if (!j.ok) return;
      render(j.leads);
      var p = j.counts ? j.counts.pending : 0;
      $('#cNew').textContent = p ? '(' + p + ')' : '';
      document.title = (p ? '(' + p + ') ' : '') + S.baseTitle;
    });
  }

  api('GET', '/me').then(function (j) {
    if (j.ok) { S.csrf = j.csrf; S.user = j.user; showApp(); } else showLogin();
  });
})();
