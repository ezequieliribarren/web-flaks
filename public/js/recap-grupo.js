// Recap de grupo: una bolita recorre un camino al hacer scroll y en cada parada aparece un panel
// con números que cuentan, barras por mes y posteos con video. Es la misma animación de recap-logros.js.
// Lee los datos de <script type="application/json" id="recap-data"> y solo usa textContent (nunca HTML).
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  var data;
  try { data = JSON.parse(document.getElementById('recap-data').textContent); } catch (e) { return; }
  var paradas = Array.isArray(data.paradas) ? data.paradas : [];
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null && text !== '') n.textContent = text;
    return n;
  }
  function svg(tag, attrs) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }
  function set(id, text) { var n = document.getElementById(id); if (n && text) n.textContent = text; }
  // Solo archivos propios del sitio, dentro de /img/recaps/.
  function okSrc(s) { return typeof s === 'string' && /^\/img\/recaps\/[a-z0-9-]+\/[a-z0-9._-]+\.(png|jpe?g|webp|mp4)$/i.test(s); }
  function fmt(n, d) { return n.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d }); }

  if (data.tituloPestana) document.title = data.tituloPestana;
  set('marca', data.marca);
  set('titulo', data.titulo);
  set('bajada', data.bajada);
  set('pie', data.pie);

  function chip(l, cls) {
    var c = el('span', 'chip' + (l.claro ? ' light' : '') + (cls ? ' ' + cls : ''));
    if (okSrc(l.src)) { var i = new Image(); i.src = l.src; i.alt = l.alt || ''; c.appendChild(i); }
    else c.textContent = l.alt || '';
    return c;
  }
  var marcas = document.getElementById('marcas');
  (Array.isArray(data.marcas) ? data.marcas : []).forEach(function (m) { marcas.appendChild(chip(m)); });

  // ---------- Piezas de un panel ----------
  function stat(s) {
    var b = el('div', 'st' + (s.tono ? ' ' + s.tono : ''));
    if (s.tag) b.appendChild(el('span', 'tag' + (s.tagTono ? ' ' + s.tagTono : ''), s.tag));
    var v = el('p', 'v' + (s.texto ? ' txt' : ''), s.v);
    if (typeof s.n === 'number') {
      v.dataset.n = s.n;
      v.dataset.d = s.d || 0;
      v.dataset.pre = s.pre || '';
      v.dataset.suf = s.suf || '';
    }
    b.appendChild(v);
    if (s.txt) b.appendChild(el('p', '', s.txt));
    return b;
  }
  function stats(list) {
    var g = el('div', 'grid');
    var n = (list || []).length;
    // Hasta 5 tarjetas van en una fila; con más, se reparten en dos filas parejas.
    g.style.setProperty('--cols', n <= 5 ? n : Math.ceil(n / 2));
    (list || []).forEach(function (s) { g.appendChild(stat(s)); });
    return g;
  }
  function barras(b) {
    var box = el('div', 'box');
    if (b.titulo) box.appendChild(el('h3', '', b.titulo));
    var vals = (b.valores || []).filter(function (x) { return typeof x === 'number'; });
    var mx = Math.max.apply(null, vals.concat([1])), hi = vals.indexOf(mx);
    var wrap = el('div', 'bars' + (b.alto ? ' tall' : ''));
    var meses = el('div', 'mx');
    wrap.style.setProperty('--n', vals.length);
    meses.style.setProperty('--n', vals.length);
    var desde = Math.max(1, Math.min(12, b.desde || 1)) - 1;
    vals.forEach(function (v, i) {
      var bar = el('i', (b.tono || '') + (i === hi ? ' hi' : ''));
      bar.style.setProperty('--h', Math.max(4, v / mx * 100) + '%');
      bar.style.transitionDelay = (i * 0.04) + 's';
      bar.title = fmt(v, v % 1 ? 1 : 0);
      if (b.etiquetas) bar.appendChild(el('b', '', fmt(v, v % 1 ? 1 : 0)));
      wrap.appendChild(bar);
      meses.appendChild(el('span', '', MESES[(desde + i) % 12]));
    });
    box.appendChild(wrap);
    box.appendChild(meses);
    return box;
  }
  // Solo links a posteos o reels de Instagram.
  function okIg(u) { return typeof u === 'string' && /^https:\/\/www\.instagram\.com\/(p|reel)\/[A-Za-z0-9_-]+\/?$/.test(u); }
  // Tarjetas por mes: lo vendido, la pauta de ese mes y las campañas que la formaron.
  function meses(list) {
    var g = el('div', 'meses');
    list.forEach(function (m, i) {
      var c = el('div', 'mes' + (m.destacado ? ' top' : ''));
      c.style.transitionDelay = (0.15 + i * 0.08) + 's';
      if (m.destacado) c.appendChild(el('span', 'tag g', m.destacado));
      c.appendChild(el('p', 'mn', m.mes));
      c.appendChild(el('p', 'mv', m.ventas));
      c.appendChild(el('p', 'mp', m.pauta));
      if (Array.isArray(m.campanas)) {
        var ul = el('ul', 'camp');
        m.campanas.forEach(function (t) { ul.appendChild(el('li', '', t)); });
        c.appendChild(ul);
      }
      g.appendChild(c);
    });
    return g;
  }
  // Filas con barra horizontal: rankings y repartos (productos, origen de las ventas).
  function filas(f) {
    var box = el('div', 'box');
    if (f.titulo) box.appendChild(el('h3', '', f.titulo));
    var items = Array.isArray(f.items) ? f.items : [];
    var mx = Math.max.apply(null, items.map(function (x) { return typeof x.n === 'number' ? x.n : 0; }).concat([1]));
    var ul = el('ul', 'rows' + (f.columnas === 2 ? ' c2' : ''));
    items.forEach(function (it, i) {
      var li = el('li');
      var top = el('div', 'rt');
      var lab = el('span', '', it.label);
      if (it.nota) lab.appendChild(el('em', '', ' ' + it.nota));
      top.appendChild(lab);
      top.appendChild(el('b', '', it.valor));
      li.appendChild(top);
      var bar = el('i');
      bar.style.setProperty('--w', Math.max(2, (it.n || 0) / mx * 100) + '%');
      bar.style.transitionDelay = (i * 0.06) + 's';
      li.appendChild(bar);
      ul.appendChild(li);
    });
    box.appendChild(ul);
    return box;
  }
  // Dona: reparto de un total en dos o tres partes, con el número clave en el centro.
  function dona(d) {
    var box = el('div', 'box dona');
    if (d.titulo) box.appendChild(el('h3', '', d.titulo));
    var items = (Array.isArray(d.items) ? d.items : []).filter(function (x) { return typeof x.n === 'number' && x.n > 0; });
    var tot = items.reduce(function (a, x) { return a + x.n; }, 0) || 1;
    var row = el('div', 'dn');
    var fig = el('div', 'ring');
    var R = 48, C = 2 * Math.PI * R, off = 0;
    var s = svg('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' });
    s.appendChild(svg('circle', { cx: 60, cy: 60, r: R, 'class': 'rbg' }));
    items.forEach(function (it, i) {
      var len = it.n / tot * C;
      var c = svg('circle', { cx: 60, cy: 60, r: R, 'class': 'arc ' + (it.tono || (i ? 'l' : 'g')) });
      c.style.setProperty('--d', Math.max(0, len - 1.5) + ' ' + C);
      c.style.strokeDashoffset = -off;
      c.style.transitionDelay = (0.15 + i * 0.35) + 's';
      off += len;
      s.appendChild(c);
    });
    fig.appendChild(s);
    if (d.centro) {
      var mid = el('div', 'mid');
      mid.appendChild(el('b', '', d.centro.v));
      if (d.centro.txt) mid.appendChild(el('span', '', d.centro.txt));
      fig.appendChild(mid);
    }
    row.appendChild(fig);
    var ul = el('ul', 'leg');
    items.forEach(function (it, i) {
      var li = el('li', it.tono || (i ? 'l' : 'g'));
      li.appendChild(el('i'));
      var t = el('div');
      t.appendChild(el('b', '', it.valor));
      t.appendChild(el('span', '', it.label));
      li.appendChild(t);
      ul.appendChild(li);
    });
    row.appendChild(ul);
    box.appendChild(row);
    return box;
  }
  function post(p, rank) {
    var w = el('div', 'pw');
    w.appendChild(tile(p, rank));
    if (okIg(p.ig)) {
      var a = el('a', 'ig', 'Ver en Instagram');
      a.href = p.ig; a.target = '_blank'; a.rel = 'noopener noreferrer';
      w.appendChild(a);
    }
    return w;
  }
  function tile(p, rank) {
    var d = el('div', 'post');
    if (okSrc(p.video)) {
      var v = document.createElement('video');
      v.dataset.src = p.video;
      if (okSrc(p.poster)) v.poster = p.poster;
      v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'none';
      v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
      if (p.alt) v.setAttribute('aria-label', p.alt);
      d.appendChild(v);
    } else if (okSrc(p.img)) {
      var im = new Image(); im.src = p.img; im.alt = p.alt || ''; im.loading = 'lazy'; d.appendChild(im);
    } else if (p.pendiente) {
      d.classList.add('pend');
      d.appendChild(el('span', 'pt', p.pendiente));
    }
    if (rank) d.appendChild(el('span', 'rk', String(rank)));
    if (p.titulo || p.sub) {
      var cap = el('div', 'cap');
      if (p.titulo) cap.appendChild(el('b', '', p.titulo));
      if (p.sub) cap.appendChild(el('span', '', p.sub));
      d.appendChild(cap);
    }
    return d;
  }

  // Cierre de agradecimiento con el logo de la agencia (el mismo de la barra de arriba).
  function gracias(p) {
    var c = el('section', 'panel gracias');
    c.setAttribute('aria-label', p.titulo || '');
    var logo = document.querySelector('.bar .logo');
    if (logo) { var i = new Image(); i.src = logo.getAttribute('src'); i.alt = logo.alt; i.className = 'glogo'; c.appendChild(i); }
    if (p.titulo) c.appendChild(el('h2', '', p.titulo));
    if (p.bajada) c.appendChild(el('p', 'lead', p.bajada));
    if (Array.isArray(data.marcas)) {
      var b = el('div', 'brands');
      data.marcas.forEach(function (m) { b.appendChild(chip(m)); });
      c.appendChild(b);
    }
    return c;
  }
  // Lista de deseos en una hoja de carpeta: se escribe, se tilda y se guarda.
  // En flaks.com.ar se guarda en el servidor (la ven todos los que entran con la contraseña);
  // si la página no tiene a dónde mandarla, queda guardada en este navegador.
  function deseos(p) {
    var c = el('section', 'panel deseos-p');
    c.setAttribute('aria-label', p.titulo || 'Lista de deseos');
    var hoja = el('div', 'hoja');
    if (p.titulo) hoja.appendChild(el('h2', '', p.titulo));
    if (p.bajada) hoja.appendChild(el('p', 'hb', p.bajada));
    var KEY = 'recap-deseos:' + location.pathname;
    var url = typeof data.deseosUrl === 'string' && /^\/clientes\/[a-z0-9-]+\/[a-z0-9-]+\/deseos$/.test(data.deseosUrl) ? data.deseosUrl : null;
    var saved = data.deseosGuardados && Array.isArray(data.deseosGuardados.items) ? data.deseosGuardados.items : null;
    if (!url && !saved) { try { var ls = JSON.parse(localStorage.getItem(KEY) || 'null'); if (ls && Array.isArray(ls.items)) saved = ls.items; } catch (e) {} }
    var items = (saved || (p.items || []).map(function (t) { return { t: t, ok: false }; })).slice(0, 40);
    var ul = el('ul', 'lineas');
    var status = el('p', 'est', '');
    var dirty = false;
    function mark() { dirty = true; status.textContent = 'Hay cambios sin guardar'; status.className = 'est warn'; }
    function row(it) {
      var li = el('li');
      var cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = !!it.ok; cb.setAttribute('aria-label', 'Cumplido');
      var tx = document.createElement('input');
      tx.type = 'text'; tx.value = it.t || ''; tx.maxLength = 160; tx.className = 'tx'; tx.setAttribute('aria-label', 'Deseo');
      var rm = el('button', 'rm', '×'); rm.type = 'button'; rm.setAttribute('aria-label', 'Borrar este deseo');
      function sync() { li.classList.toggle('ok', cb.checked); }
      cb.addEventListener('change', function () { sync(); mark(); });
      tx.addEventListener('input', mark);
      rm.addEventListener('click', function () { li.remove(); mark(); });
      li.appendChild(cb); li.appendChild(tx); li.appendChild(rm);
      sync();
      return li;
    }
    items.forEach(function (it) { ul.appendChild(row(it)); });
    hoja.appendChild(ul);
    var nuevo = document.createElement('input');
    nuevo.type = 'text'; nuevo.maxLength = 160; nuevo.className = 'nuevo';
    nuevo.placeholder = 'Escribí un deseo nuevo y apretá Enter';
    nuevo.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      var t = nuevo.value.trim();
      if (!t || ul.children.length >= 40) return;
      ul.appendChild(row({ t: t, ok: false }));
      nuevo.value = '';
      mark();
    });
    hoja.appendChild(nuevo);
    var bar = el('div', 'hbar');
    var save = el('button', 'guardar', 'Guardar lista'); save.type = 'button';
    save.addEventListener('click', function () {
      var list = [];
      ul.querySelectorAll('li').forEach(function (li) {
        var t = li.querySelector('.tx').value.trim();
        if (t) list.push({ t: t, ok: li.querySelector('input[type=checkbox]').checked });
      });
      save.disabled = true; status.textContent = 'Guardando…'; status.className = 'est';
      function done(ok, msg) { save.disabled = false; status.textContent = msg; status.className = 'est' + (ok ? ' ok' : ' warn'); if (ok) dirty = false; }
      if (!url) {
        try { localStorage.setItem(KEY, JSON.stringify({ items: list, at: new Date().toISOString() })); done(true, 'Guardada en este navegador'); }
        catch (e) { done(false, 'No se pudo guardar en este navegador'); }
        return;
      }
      fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: list }) })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
        .then(function () { done(true, 'Guardada. La ven todos los que entran al recap.'); })
        .catch(function (st) { done(false, st === 401 ? 'La sesión venció: volvé a entrar con la contraseña y guardá de nuevo.' : 'No se pudo guardar. Probá de nuevo en un rato.'); });
    });
    bar.appendChild(save);
    bar.appendChild(status);
    hoja.appendChild(bar);
    if (data.deseosGuardados && data.deseosGuardados.at) {
      var d = new Date(data.deseosGuardados.at);
      if (!isNaN(d)) { status.textContent = 'Última vez guardada: ' + d.toLocaleDateString('es-AR') + ' ' + d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }); }
    }
    window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
    c.appendChild(hoja);
    return c;
  }
  function panel(p) {
    if (p.deseos) return deseos(p);
    if (p.gracias) return gracias(p);
    var c = el('section', 'panel');
    c.setAttribute('aria-label', p.titulo || '');
    if (p.logo) {
      var ph = el('div', 'ph');
      ph.appendChild(chip(p.logo));
      if (p.cnt) ph.appendChild(el('p', 'cnt', p.cnt));
      c.appendChild(ph);
    } else if (p.cnt) c.appendChild(el('p', 'cnt', p.cnt));

    if (p.uno) {
      var one = el('div', 'one');
      one.appendChild(post(p.uno, 1));
      var side = el('div');
      side.appendChild(el('h2', '', p.titulo));
      if (p.bajada) side.appendChild(el('p', 'lead', p.bajada));
      if (p.stats) side.appendChild(stats(p.stats));
      one.appendChild(side);
      c.appendChild(one);
      return c;
    }
    // En los paneles de marca el logo hace de título: el nombre queda solo para lectores de pantalla.
    if (p.titulo && !p.logo) c.appendChild(el('h2', '', p.titulo));
    if (Array.isArray(p.logos)) {
      var lg = el('div', 'logos');
      p.logos.forEach(function (l, i) {
        if (i) lg.appendChild(el('span', 'plus', '+'));
        if (okSrc(l.src)) {
          var lc = el('div', 'lph');
          var im = new Image(); im.src = l.src; im.alt = ''; lc.appendChild(im);
          lc.appendChild(el('span', '', l.alt || ''));
          lg.appendChild(lc);
        } else lg.appendChild(el('div', 'lph', l.alt || ''));
      });
      c.appendChild(lg);
    }
    if (p.bajada) c.appendChild(el('p', 'lead', p.bajada));
    if (p.stats) c.appendChild(stats(p.stats));
    if (Array.isArray(p.columnas)) {
      var two = el('div', 'two');
      p.columnas.forEach(function (col) {
        var b = el('div', 'box');
        if (col.titulo) b.appendChild(el('h3', '', col.titulo));
        b.appendChild(stats(col.stats));
        two.appendChild(b);
      });
      c.appendChild(two);
    }
    if (p.posts && Array.isArray(p.posts.items)) {
      var g = el('div', 'posts');
      g.style.setProperty('--c', p.posts.items.length);
      if (p.posts.ancho) g.style.maxWidth = p.posts.ancho + 'px';
      // Un posteo sin imagen ni video todavía no se muestra: la página no deja huecos.
      p.posts.items.filter(function (it) { return okSrc(it.video) || okSrc(it.img); })
        .forEach(function (it, i) { g.appendChild(post(it, i + 1)); });
      c.appendChild(g);
    }
    if (Array.isArray(p.meses)) c.appendChild(meses(p.meses));
    if (p.barras && p.barras2) {
      var bw = el('div', 'two');
      bw.appendChild(barras(p.barras));
      bw.appendChild(barras(p.barras2));
      c.appendChild(bw);
    } else if (p.barras) c.appendChild(barras(p.barras));
    if (p.filas || p.filas2) {
      var tw = el('div', 'two');
      [p.filas, p.filas2].forEach(function (f) { if (f) tw.appendChild(filas(f)); });
      c.appendChild(tw);
    }
    var pasosBox = c;
    if (p.dona) {
      var dw = el('div', 'two');
      dw.appendChild(dona(p.dona));
      c.appendChild(dw);
      pasosBox = dw;
    }
    if (Array.isArray(p.pasos)) {
      var ol = el('ol', 'steps');
      p.pasos.forEach(function (t, i) {
        var li = el('li');
        li.appendChild(el('i', '', String(i + 1)));
        li.appendChild(el('span', '', t));
        ol.appendChild(li);
      });
      if (pasosBox !== c) { var sb = el('div', 'box'); if (p.pasosTitulo) sb.appendChild(el('h3', '', p.pasosTitulo)); sb.appendChild(ol); pasosBox.appendChild(sb); }
      else c.appendChild(ol);
    }
    if (p.nota) c.appendChild(el('p', 'note', p.nota));
    if (p.cierre) c.appendChild(el('p', 'lead', p.cierre));
    return c;
  }

  // Los números de las tarjetas van en una sola línea: si alguno no entra, se achican todos los del panel por igual.
  function fitNums(pn) {
    pn.style.setProperty('--nf', 1);
    var k = 1;
    pn.querySelectorAll('.st .v:not(.txt)').forEach(function (v) {
      if (v.scrollWidth > v.clientWidth + 1) k = Math.min(k, v.clientWidth / v.scrollWidth);
    });
    if (k < 1) pn.style.setProperty('--nf', Math.max(0.5, k * 0.97).toFixed(3));
  }
  function startVideos(root) {
    root.querySelectorAll('video').forEach(function (v) {
      if (!v.getAttribute('src') && v.dataset.src) v.src = v.dataset.src;
      var pr = v.play(); if (pr && pr.catch) pr.catch(function () {});
    });
  }
  function stopVideos(root) { root.querySelectorAll('video').forEach(function (v) { try { v.pause(); } catch (e) {} }); }

  var N = paradas.length;

  // Sin animaciones: lista simple de paneles, con los videos con controles.
  // La animación corre siempre, también con "reducir movimiento" activado en el equipo: ahí solo se sacan las chispas.
  if (!('IntersectionObserver' in window) || !N) {
    document.documentElement.classList.add('static');
    var list = document.getElementById('lista');
    paradas.forEach(function (p) { var c = panel(p); c.classList.add('on'); list.appendChild(c); });
    list.querySelectorAll('.panel').forEach(fitNums);
    list.querySelectorAll('video').forEach(function (v) { v.src = v.dataset.src; v.controls = true; v.loop = false; });
    document.getElementById('cuenta').textContent = N + '/' + N;
    return;
  }

  // ---------- Recorrido animado ----------
  var root = document.documentElement;
  root.classList.add('anim');
  var track = document.getElementById('track');
  var world = document.getElementById('world');
  var stage = document.getElementById('stage');
  var counter = document.getElementById('cuenta');
  var intro = document.getElementById('intro');
  var slots = paradas.map(function (p, i) {
    var w = el('div', 'slot');
    w.appendChild(panel(p));
    if (i === N - 1) {
      var up = el('button', 'next', 'Volver a empezar');
      up.type = 'button';
      up.addEventListener('click', function () { window.scrollTo(0, 0); });
      w.appendChild(up);
    }
    stage.appendChild(w);
    return w;
  });

  // Cada tarjeta se achica lo justo para entrar entera en la pantalla: nunca tiene scroll propio.
  function fit() {
    var vh = window.innerHeight;
    slots.forEach(function (w) {
      var pn = w.querySelector('.panel');
      if (!pn) return;
      fitNums(pn);
      var extra = w.querySelector('.next') ? 64 : 0;
      var room = vh - 76 - extra;
      var h = Math.max(pn.offsetHeight, pn.scrollHeight);
      var k = h > room ? Math.max(0.4, room / h) : 1;
      pn.style.setProperty('--fit', k.toFixed(4));
    });
  }

  var TRAVEL = 1, HOLD = 1.4, INTRO = 0.8;
  var unit = 0, W = 0, H = 0, seg = 0, path, ball, stars = [], lens = [], total = 0;
  function holdStart(i) { return INTRO + i * (TRAVEL + HOLD) + TRAVEL; }

  function build() {
    var vh = window.innerHeight, vw = Math.min(window.innerWidth, 1200);
    unit = vh * 0.7;
    track.style.height = (INTRO + N * (TRAVEL + HOLD)) * unit + vh + 'px';
    W = Math.min(vw, 560); seg = vh * 0.55; H = seg * (N + 1);
    while (world.firstChild) world.removeChild(world.firstChild);
    var s = svg('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, 'aria-hidden': 'true' });
    var pts = [[W / 2, 0]];
    for (var k = 1; k <= N; k++) pts.push([k % 2 ? W * 0.26 : W * 0.74, seg * k]);
    var d = 'M' + pts[0][0] + ' ' + pts[0][1];
    for (var j = 1; j < pts.length; j++) {
      var a = pts[j - 1], b = pts[j], my = (a[1] + b[1]) / 2;
      d += ' C' + a[0] + ' ' + my + ' ' + b[0] + ' ' + my + ' ' + b[0] + ' ' + b[1];
    }
    s.appendChild(svg('path', { d: d, 'class': 'road' }));
    path = svg('path', { d: d, 'class': 'done' });
    s.appendChild(path);
    total = path.getTotalLength();
    lens = [0];
    for (var q = 1; q < pts.length; q++) {
      var tmp = svg('path', { d: d.split(' C').slice(0, q + 1).join(' C') });
      s.appendChild(tmp); lens.push(tmp.getTotalLength()); s.removeChild(tmp);
    }
    stars = [];
    for (var z = 1; z < pts.length; z++) {
      var st = svg('g', { 'class': 'star' + (z === pts.length - 1 ? ' big' : ''), transform: 'translate(' + pts[z][0] + ' ' + pts[z][1] + ')' });
      st.appendChild(svg('circle', { r: '26', 'class': 'halo' }));
      st.appendChild(svg('path', { d: 'M0-16l4.5 11.5L16 0 4.5 4.5 0 16-4.5 4.5-16 0l11.5-4.5z', 'class': 'sp' }));
      s.appendChild(st); stars.push(st);
    }
    ball = svg('circle', { r: '13', 'class': 'ball' });
    s.appendChild(ball);
    world.appendChild(s);
    path.style.strokeDasharray = total + ' ' + total;
    fit();
    tick(true);
  }

  var shown = -1, lastY = -1;
  function tick(force) {
    var y = window.scrollY - track.offsetTop;
    if (!force && y === lastY) return;
    lastY = y;
    var u = Math.max(0, y / unit), at = 0, active = -1, reached = 0;
    if (u > INTRO) {
      var r = u - INTRO, i = Math.min(N - 1, Math.floor(r / (TRAVEL + HOLD))), into = r - i * (TRAVEL + HOLD);
      if (into < TRAVEL) {
        var t = into / TRAVEL; t = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        at = lens[i] + (lens[i + 1] - lens[i]) * t; reached = i;
      } else { at = lens[i + 1]; active = i; reached = i + 1; }
      if (r >= N * (TRAVEL + HOLD)) { at = lens[N]; active = N - 1; reached = N; }
    }
    var p = path.getPointAtLength(at);
    ball.setAttribute('cx', p.x); ball.setAttribute('cy', p.y);
    path.style.strokeDashoffset = total - at;
    world.style.transform = 'translate(-50%,' + (window.innerHeight * 0.42 - p.y) + 'px)';
    stars.forEach(function (s, k) { s.classList.toggle('lit', k < reached); });
    intro.classList.toggle('gone', u > INTRO * 0.5);
    counter.textContent = reached + '/' + N;
    counter.parentNode.classList.toggle('full', reached === N);
    if (active !== shown) {
      if (shown >= 0) { slots[shown].classList.remove('on'); stopVideos(slots[shown]); }
      shown = active;
      if (shown >= 0) { slots[shown].classList.add('on'); pop(slots[shown], shown === N - 1); startVideos(slots[shown]); }
      root.classList.toggle('dim', shown >= 0);
    }
  }

  // Al aparecer: cuenta los números desde cero y tira chispas.
  function pop(slot, big) {
    slot.querySelectorAll('.v[data-n]').forEach(function (v) {
      if (v.dataset.done) return;
      v.dataset.done = '1';
      var target = parseFloat(v.dataset.n), dd = parseInt(v.dataset.d || '0', 10), pre = v.dataset.pre || '', suf = v.dataset.suf || '', t0 = performance.now();
      (function step(now) {
        var k = Math.min(1, (now - t0) / 1100); k = 1 - Math.pow(1 - k, 3);
        v.textContent = pre + fmt(target * k, dd) + suf;
        if (k < 1) requestAnimationFrame(step);
      })(t0);
    });
    if (reduce) return;
    var box = el('div', 'spark'), n = big ? 46 : 18;
    for (var i = 0; i < n; i++) {
      var s = el('i'), ang = Math.random() * Math.PI * 2, dist = (big ? 160 : 110) + Math.random() * (big ? 220 : 120);
      s.style.setProperty('--x', Math.cos(ang) * dist + 'px');
      s.style.setProperty('--y', Math.sin(ang) * dist + 'px');
      s.style.setProperty('--r', Math.round(Math.random() * 360) + 'deg');
      s.style.animationDelay = Math.random() * 120 + 'ms';
      if (i % 3 === 1) s.className = 'b'; else if (i % 3 === 2) s.className = 'c';
      box.appendChild(s);
    }
    slot.appendChild(box);
    setTimeout(function () { box.remove(); }, 1600);
  }

  function go(i) { window.scrollTo({ top: track.offsetTop + (holdStart(i) + HOLD / 2) * unit, behavior: 'smooth' }); }

  var raf = 0;
  window.addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(function () { raf = 0; tick(); }); }, { passive: true });
  // En celulares la barra del navegador dispara "resize" al scrollear: solo se rearma si cambió el tamaño de verdad.
  var rt, lastW = window.innerWidth, lastH = window.innerHeight;
  window.addEventListener('resize', function () {
    var w = window.innerWidth, h = window.innerHeight;
    if (w === lastW && Math.abs(h - lastH) < lastH * 0.25) return;
    clearTimeout(rt);
    rt = setTimeout(function () {
      var prog = unit ? (window.scrollY - track.offsetTop) / unit : 0;
      lastW = window.innerWidth; lastH = window.innerHeight;
      build();
      window.scrollTo(0, track.offsetTop + Math.max(0, prog) * unit);
    }, 200);
  });
  document.getElementById('empezar').addEventListener('click', function () { go(0); });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== ' ') return;
    if (e.target && /INPUT|TEXTAREA|BUTTON|VIDEO/.test(e.target.tagName)) return;
    e.preventDefault();
    var y = window.scrollY - track.offsetTop, cur = -1;
    for (var i = 0; i < N; i++) if (y >= (holdStart(i) + HOLD / 2) * unit - 5) cur = i;
    if (e.key === 'ArrowUp') { if (cur <= 0) window.scrollTo({ top: 0, behavior: 'smooth' }); else go(cur - 1); }
    else go(Math.min(N - 1, cur + 1));
  });
  build();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  window.addEventListener('load', fit);
})();
