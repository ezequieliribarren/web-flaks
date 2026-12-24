// Recap de logros: una bolita recorre un camino al hacer scroll y en cada estrella aparece una tarjeta.
// Lee los datos de <script type="application/json" id="recap-data"> y solo usa textContent (nunca HTML).
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var data;
  try { data = JSON.parse(document.getElementById('recap-data').textContent); } catch (e) { return; }
  var logros = Array.isArray(data.logros) ? data.logros : [];
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null && text !== '') n.textContent = text;
    return n;
  }
  function svg(tag, attrs) {
    var n = document.createElementNS(NS, tag);
    // Los colores con var(--...) van como estilo: un atributo SVG no entiende variables CSS.
    for (var k in attrs) {
      if (String(attrs[k]).indexOf('var(') === 0) n.style.setProperty(k, attrs[k]);
      else n.setAttribute(k, attrs[k]);
    }
    return n;
  }
  function set(id, text) { var n = document.getElementById(id); if (n && text) n.textContent = text; }

  if (data.tituloPestana) document.title = data.tituloPestana;
  set('marca', data.marca);
  set('titulo', data.titulo);
  set('bajada', data.bajada);
  set('marca-s', data.marca);
  set('titulo-s', data.titulo);
  set('empezar', data.empezar || 'Deslizá para empezar');

  // ---------- Emblemas (dibujos simples con brillo) ----------
  var uid = 0;
  function emblem(name) {
    var id = 'g' + (++uid);
    var s = svg('svg', { viewBox: '0 0 160 160', 'aria-hidden': 'true', class: 'emb' });
    var defs = svg('defs', {});
    var g = svg('linearGradient', { id: id, x1: '0', y1: '0', x2: '1', y2: '1' });
    g.appendChild(svg('stop', { offset: '0', 'stop-color': '#ffffff' }));
    g.appendChild(svg('stop', { offset: '.35', 'stop-color': 'var(--e1)' }));
    g.appendChild(svg('stop', { offset: '1', 'stop-color': 'var(--e2)' }));
    defs.appendChild(g);
    s.appendChild(defs);
    var f = 'url(#' + id + ')';
    var shapes = {
      bolsa: [
        ['path', { d: 'M52 58c0-18 12-30 28-30s28 12 28 30', fill: 'none', stroke: 'var(--e2)', 'stroke-width': '9', 'stroke-linecap': 'round' }],
        ['rect', { x: '30', y: '54', width: '100', height: '84', rx: '18', fill: f }],
        ['circle', { cx: '60', cy: '76', r: '6', fill: 'var(--e2)' }], ['circle', { cx: '100', cy: '76', r: '6', fill: 'var(--e2)' }]
      ],
      estrella: [['path', { d: 'M80 16l18 40 44 5-33 30 9 43-38-22-38 22 9-43-33-30 44-5z', fill: f, 'stroke-linejoin': 'round' }]],
      chat: [
        ['path', { d: 'M24 40a16 16 0 0 1 16-16h64a16 16 0 0 1 16 16v38a16 16 0 0 1-16 16H62l-24 20v-20h0a16 16 0 0 1-14-16z', fill: f }],
        ['path', { d: 'M126 62h4a14 14 0 0 1 14 14v30a14 14 0 0 1-14 14h-2v18l-20-18H82a14 14 0 0 1-12-8', fill: 'var(--e2)', opacity: '.75' }],
        ['circle', { cx: '52', cy: '60', r: '6', fill: 'var(--e2)' }], ['circle', { cx: '72', cy: '60', r: '6', fill: 'var(--e2)' }], ['circle', { cx: '92', cy: '60', r: '6', fill: 'var(--e2)' }]
      ],
      caja: [
        ['path', { d: 'M80 20l56 26v64l-56 30-56-30V46z', fill: f }],
        ['path', { d: 'M24 46l56 28 56-28M80 74v66', fill: 'none', stroke: 'var(--e2)', 'stroke-width': '6', 'stroke-linejoin': 'round' }],
        ['path', { d: 'M52 33l56 27', fill: 'none', stroke: 'var(--e2)', 'stroke-width': '6', opacity: '.6' }]
      ],
      cohete: [
        ['path', { d: 'M80 14c26 16 36 44 30 78H50c-6-34 4-62 30-78z', fill: f }],
        ['circle', { cx: '80', cy: '58', r: '12', fill: 'var(--e2)' }],
        ['path', { d: 'M50 80l-18 26 22-4zM110 80l18 26-22-4z', fill: 'var(--e2)' }],
        ['path', { d: 'M66 100c2 18 8 30 14 40 6-10 12-22 14-40z', fill: '#FFB547' }]
      ],
      foto: [
        ['rect', { x: '22', y: '30', width: '116', height: '100', rx: '16', fill: f }],
        ['circle', { cx: '58', cy: '64', r: '12', fill: 'var(--e2)' }],
        ['path', { d: 'M30 122l36-36 22 22 18-16 26 30z', fill: 'var(--e2)' }]
      ],
      trofeo: [
        ['path', { d: 'M46 22h68v34a34 34 0 0 1-68 0z', fill: f }],
        ['path', { d: 'M46 32H26c0 22 10 34 24 36M114 32h20c0 22-10 34-24 36', fill: 'none', stroke: 'var(--e2)', 'stroke-width': '8', 'stroke-linecap': 'round' }],
        ['rect', { x: '72', y: '88', width: '16', height: '22', fill: 'var(--e2)' }],
        ['rect', { x: '48', y: '110', width: '64', height: '20', rx: '6', fill: f }]
      ]
    };
    (shapes[name] || shapes.estrella).forEach(function (p) { s.appendChild(svg(p[0], p[1])); });
    s.appendChild(svg('ellipse', { cx: '62', cy: '40', rx: '22', ry: '9', fill: '#fff', opacity: '.35', transform: 'rotate(-24 62 40)' }));
    return s;
  }

  // ---------- Tarjetas ----------
  function card(l, i, total, final) {
    var c = el('article', 'card tono-' + (l.tono || 'verde') + (final ? ' final' : ''));
    c.setAttribute('aria-label', l.titulo || '');
    if (!final) c.appendChild(el('p', 'cnt', 'Logro ' + (i + 1) + ' de ' + total));
    c.appendChild(el('h2', 'ct', l.titulo));
    var art = el('div', 'art');
    var imgs = (Array.isArray(l.imagenes) ? l.imagenes : l.imagen ? [l.imagen] : [])
      .filter(function (src) { return typeof src === 'string' && /^data:image\/(png|jpe?g|webp);base64,/.test(src); }).slice(0, 3);
    if (imgs.length) {
      var fan = el('div', 'fan n' + imgs.length);
      imgs.forEach(function (src, k) {
        var img = new Image();
        img.src = src;
        img.alt = k === 0 ? (l.imagenAlt || '') : '';
        img.className = 'ad';
        fan.appendChild(img);
      });
      art.appendChild(fan);
    } else if (l.icono === 'foto' && l.pendiente) {
      var ph = el('div', 'ph');
      ph.appendChild(emblem('foto'));
      ph.appendChild(el('span', '', l.pendiente));
      art.appendChild(ph);
    } else {
      art.appendChild(emblem(l.icono));
    }
    c.appendChild(art);
    var foot = el('div', 'cf');
    if (l.valor) { var v = el('p', 'cv', l.valor); v.dataset.v = l.valor; foot.appendChild(v); }
    if (l.texto) foot.appendChild(el('p', 'cx', l.texto));
    if (l.nota) foot.appendChild(el('p', 'cn', l.nota));
    c.appendChild(foot);
    return c;
  }

  var items = logros.slice();
  var cierre = data.cierre ? { titulo: data.cierre.titulo, texto: data.cierre.texto, tono: data.cierre.tono || 'verde', icono: data.cierre.icono || 'trofeo' } : null;
  var all = items.concat(cierre ? [cierre] : []);
  var N = all.length;
  set('pie', data.pie);

  // Sin animaciones: lista simple de tarjetas.
  if (reduce || !('IntersectionObserver' in window) || !N) {
    document.documentElement.classList.add('static');
    var list = document.getElementById('lista');
    all.forEach(function (l, i) { list.appendChild(card(l, i, items.length, cierre && i === N - 1)); });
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
  var cards = all.map(function (l, i) {
    var wrap = el('div', 'slot');
    wrap.appendChild(card(l, i, items.length, cierre && i === N - 1));
    if (i < N - 1) {
      var b = el('button', 'next', i === items.length - 1 && cierre ? 'Ver el cierre' : 'Seguir el recorrido');
      b.type = 'button';
      b.addEventListener('click', function () { go(i + 1); });
      wrap.appendChild(b);
    } else {
      var up = el('button', 'next ghost', 'Volver a empezar');
      up.type = 'button';
      up.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
      wrap.appendChild(up);
    }
    stage.appendChild(wrap);
    return wrap;
  });

  // Unidades de scroll: 1 de intro y, por tarjeta, 1 de viaje + 1.2 de pausa.
  var TRAVEL = 1, HOLD = 1.2, INTRO = 0.8;
  var unit = 0, W = 0, H = 0, seg = 0, path, done, ball, stars = [], lens = [], total = 0;

  function holdStart(i) { return INTRO + i * (TRAVEL + HOLD) + TRAVEL; }

  function build() {
    var vh = window.innerHeight, vw = Math.min(window.innerWidth, 1200);
    unit = vh * 0.7;
    track.style.height = (INTRO + N * (TRAVEL + HOLD)) * unit + vh + 'px';
    // Marcas de "imán" en el centro de cada pausa.
    Array.prototype.forEach.call(track.querySelectorAll('.snap'), function (n) { n.remove(); });
    var top = el('i', 'snap'); top.style.top = '0px'; track.appendChild(top);
    for (var i = 0; i < N; i++) {
      var m = el('i', 'snap');
      m.style.top = (holdStart(i) + HOLD / 2) * unit + 'px';
      track.appendChild(m);
    }
    // Camino serpenteante: una curva por tarjeta.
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
    s.appendChild(svg('path', { d: d, class: 'road' }));
    path = svg('path', { d: d, class: 'done' });
    s.appendChild(path);
    total = path.getTotalLength();
    // Largo del camino hasta cada estrella.
    lens = [0];
    for (var q = 1; q < pts.length; q++) {
      var tmp = svg('path', { d: d.split(' C').slice(0, q + 1).join(' C') });
      s.appendChild(tmp); lens.push(tmp.getTotalLength()); s.removeChild(tmp);
    }
    stars = [];
    for (var z = 1; z < pts.length; z++) {
      var st = svg('g', { class: 'star' + (z === pts.length - 1 && cierre ? ' big' : ''), transform: 'translate(' + pts[z][0] + ' ' + pts[z][1] + ')' });
      st.appendChild(svg('circle', { r: '26', class: 'halo' }));
      st.appendChild(svg('path', { d: 'M0-16l4.5 11.5L16 0 4.5 4.5 0 16-4.5 4.5-16 0l11.5-4.5z', class: 'sp' }));
      s.appendChild(st); stars.push(st);
    }
    ball = svg('circle', { r: '13', class: 'ball' });
    s.appendChild(ball);
    world.appendChild(s);
    path.style.strokeDasharray = total + ' ' + total;
    tick(true);
  }

  var shown = -1, lastY = -1;
  function tick(force) {
    var y = window.scrollY - track.offsetTop;
    if (!force && y === lastY) return;
    lastY = y;
    var u = Math.max(0, y / unit);
    // Posición en el camino.
    var at = 0, active = -1, reached = 0;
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
    var got = Math.min(reached, items.length);
    counter.textContent = got + '/' + items.length;
    counter.parentNode.classList.toggle('full', got === items.length);
    if (active !== shown) {
      if (shown >= 0) cards[shown].classList.remove('on');
      shown = active;
      if (shown >= 0) { cards[shown].classList.add('on'); pop(cards[shown], shown === N - 1 && !!cierre); }
      root.classList.toggle('dim', shown >= 0);
    }
  }

  // Al aparecer: cuenta el número desde cero y tira chispas.
  function pop(slot, big) {
    var v = slot.querySelector('.cv');
    if (v && !v.dataset.done) {
      v.dataset.done = '1';
      var txt = v.dataset.v, m = txt.match(/\d{1,3}(\.\d{3})+|\d+/);
      if (m) {
        var target = parseInt(m[0].replace(/\./g, ''), 10), t0 = performance.now();
        var fmt = function (n) { return txt.replace(m[0], n.toLocaleString('es-AR')); };
        (function step(now) {
          var k = Math.min(1, (now - t0) / 1100); k = 1 - Math.pow(1 - k, 3);
          v.textContent = fmt(Math.round(target * k));
          if (k < 1) requestAnimationFrame(step);
        })(t0);
      }
    }
    var box = el('div', 'spark');
    var n = big ? 46 : 18;
    for (var i = 0; i < n; i++) {
      var s = el('i');
      var ang = Math.random() * Math.PI * 2, dist = (big ? 160 : 110) + Math.random() * (big ? 220 : 120);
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

  function go(i) {
    window.scrollTo({ top: track.offsetTop + (holdStart(i) + HOLD / 2) * unit, behavior: 'smooth' });
  }

  var raf = 0;
  window.addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(function () { raf = 0; tick(); }); }, { passive: true });
  var rt;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(build, 150); });
  document.getElementById('empezar-btn').addEventListener('click', function () { go(0); });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== ' ') return;
    if (e.target && /INPUT|TEXTAREA|BUTTON/.test(e.target.tagName)) return;
    e.preventDefault();
    var y = window.scrollY - track.offsetTop, cur = -1;
    for (var i = 0; i < N; i++) if (y >= (holdStart(i) + HOLD / 2) * unit - 5) cur = i;
    if (e.key === 'ArrowUp') { if (cur <= 0) window.scrollTo({ top: 0, behavior: 'smooth' }); else go(cur - 1); }
    else go(Math.min(N - 1, cur + 1));
  });
  build();
})();
