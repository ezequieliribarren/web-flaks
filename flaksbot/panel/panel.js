// Panel de FlaksBot: lista simple de prospectos. Todo texto externo se inserta con textContent.
(function () {
  'use strict';
  var API = '/flaksbot/api/admin';
  var TZ = 'America/Argentina/Buenos_Aires';
  var $ = function (s) { return document.querySelector(s); };
  var S = { csrf: null, user: null, filter: 'today', timer: null, baseTitle: document.title };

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

  var LABEL = { float: 'Botón de WhatsApp', promo: 'Cartel de descuento' };
  function pct(a, b) { return b ? Math.round((a / b) * 100) + '%' : '—'; }
  function big(n, label) { var d = el('div', 'big'); d.appendChild(el('b', null, String(n))); d.appendChild(el('span', null, label)); return d; }
  function card(title) { var c = el('div', 'panelcard'); c.appendChild(el('h2', null, title)); return c; }
  function bars(rows, total) {
    var ul = el('ul', 'bars'), max = Math.max.apply(null, rows.map(function (r) { return r.n; }).concat([1]));
    rows.forEach(function (r) {
      var li = el('li', 'bar'); li.appendChild(el('span', null, r.label));
      var i = el('i'); i.style.width = Math.max(2, Math.round((r.n / max) * 100)) + '%';
      var w = el('span'); w.appendChild(i); li.appendChild(w);
      li.appendChild(el('span', null, r.n + (total ? ' (' + pct(r.n, total) + ')' : '')));
      ul.appendChild(li);
    });
    return ul;
  }
  function renderToday(st) {
    var t = st.today, box = $('#todayStats'); box.textContent = '';
    box.appendChild(big(t.leads, 'prospectos de hoy'));
    box.appendChild(big(t.pending, 'por contactar'));
    box.appendChild(big(t.assistant, 'dejaron datos en el asistente'));
    box.appendChild(big(t.form, 'enviaron el formulario'));
    box.appendChild(big(t.open, 'abrieron el asistente'));
  }
  function renderMetrics(st) {
    var box = $('#metrics'); box.textContent = '';
    var cards = el('div', 'stats');
    ['promo', 'float'].forEach(function (k) {
      var s = st[k], c = el('div', 'stat' + (k === 'promo' ? ' promo' : ''));
      c.appendChild(el('h2', null, LABEL[k] + ' · ' + st.days + ' días'));
      var dl = el('dl');
      [['Abrieron el asistente', s.open], ['Empezaron a completar', s.start], ['Enviaron sus datos', s.leads]].forEach(function (r) {
        dl.appendChild(el('dt', null, r[0])); dl.appendChild(el('dd', null, String(r[1])));
      });
      c.appendChild(dl);
      c.appendChild(el('p', null, 'De cada 100 que abren, ' + (s.open ? Math.round((s.leads / s.open) * 100) : 0) + ' envían sus datos.'));
      cards.appendChild(c);
    });
    var f = el('div', 'stat'); f.appendChild(el('h2', null, 'Formulario de contacto · ' + st.days + ' días'));
    var fd = el('dl'); fd.appendChild(el('dt', null, 'Consultas recibidas')); fd.appendChild(el('dd', null, String(st.form.leads))); f.appendChild(fd);
    cards.appendChild(f);
    box.appendChild(cards);

    var d = card('Día por día · últimos ' + st.days + ' días');
    var rows = st.series.slice().reverse().map(function (r) { return { label: r.day.slice(8) + '/' + r.day.slice(5, 7), n: r.assistant + r.form, a: r.assistant, f: r.form, o: r.open }; });
    var ul = el('ul', 'bars'), max = Math.max.apply(null, rows.map(function (r) { return r.n; }).concat([1]));
    rows.forEach(function (r) {
      var li = el('li', 'bar'); li.appendChild(el('span', null, r.label));
      var w = el('span'), i1 = el('i'), i2 = el('i', 'b2'); i1.style.width = (r.a / max) * 100 + '%'; i2.style.width = (r.f / max) * 100 + '%';
      i1.style.display = i2.style.display = 'inline-block'; w.appendChild(i1); w.appendChild(i2); li.appendChild(w);
      li.appendChild(el('span', null, r.n + (r.o ? ' · ' + r.o + ' ab.' : '')));
      ul.appendChild(li);
    });
    d.appendChild(ul);
    d.appendChild(el('p', 'legend', 'Verde: prospectos del asistente. Violeta: formulario de contacto. «ab.» = veces que se abrió el asistente ese día.'));
    box.appendChild(d);

    [['Páginas donde más abren el asistente', st.pages, 0], ['Páginas que más prospectos generan', st.leadPages, 0], ['Campañas / fuentes con prospectos', st.campaigns, 0]].forEach(function (g) {
      var c = card(g[0]); if (g[1].length) c.appendChild(bars(g[1], 0)); else c.appendChild(el('p', 'legend', 'Sin datos todavía.')); box.appendChild(c);
    });
    var dev = card('Dispositivo desde el que abren el asistente');
    var totalDev = st.devices.reduce(function (a, r) { return a + r.n; }, 0);
    if (st.devices.length) dev.appendChild(bars(st.devices.map(function (r) { return { label: r.label === 'mobile' ? 'Celular' : 'Computadora', n: r.n }; }), totalDev)); else dev.appendChild(el('p', 'legend', 'Sin datos todavía.'));
    box.appendChild(dev);
    box.appendChild(el('p', 'legend', 'Estas métricas son anónimas: se cuentan aperturas y envíos, sin guardar quién fue ni su IP.'));
  }
  // "landing-5" → "5% OFF"
  function promoOff(id) { var m = /-(\d+)$/.exec(id || ''); return m ? m[1] + '% OFF' : 'Descuento'; }
  var REF = { 'www.google.com': 'Google', 'google.com': 'Google', 'l.instagram.com': 'Instagram', 'www.instagram.com': 'Instagram', 'l.facebook.com': 'Facebook', 'www.facebook.com': 'Facebook', 'm.facebook.com': 'Facebook' };
  function originLine(l) {
    var parts = [];
    if (l.email) parts.push(l.email);
    if (l.page) parts.push('Página ' + l.page);
    if (l.ads) parts.push('Google Ads' + (l.campaign ? ' · ' + l.campaign : ''));
    else if (l.campaign) parts.push('Campaña ' + l.campaign);
    else if (l.referrer && l.referrer.indexOf('flaks.com.ar') < 0) parts.push('Desde ' + (REF[l.referrer] || l.referrer));
    if (l.device) parts.push(l.device === 'mobile' ? 'Celular' : 'Computadora');
    return parts.join(' · ');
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
    if (!leads.length) { box.appendChild(el('div', 'empty', S.filter === 'new' ? 'No hay prospectos por contactar. 🎉' : S.filter === 'today' ? 'Hoy todavía no llegó ningún prospecto.' : 'Todavía no hay prospectos acá.')); return; }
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
      var biz = el('span', 'biz');
      if (l.source === 'promo') biz.appendChild(el('span', 'tag', promoOff(l.promo)));
      if (l.source === 'form') biz.appendChild(el('span', 'tag form', 'Formulario'));
      biz.appendChild(document.createTextNode(l.business || '—'));
      var line = originLine(l);
      if (l.message) biz.appendChild(el('span', 'msg', l.message));
      if (line) biz.appendChild(el('span', 'origin', line));
      row.appendChild(biz);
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
    var metrics = S.filter === 'metrics';
    $('#metrics').hidden = !metrics; $('#leadsBox').hidden = metrics; $('#todayStats').hidden = S.filter !== 'today';
    var stats = api('GET', '/stats?days=30').then(function (j) { if (j.ok) { renderToday(j.stats); renderMetrics(j.stats); } });
    if (metrics) return stats;
    var q = S.filter === 'today' ? '&today=1' : (S.filter ? '&stage=' + S.filter : '');
    return api('GET', '/leads?limit=500' + q).then(function (j) {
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
