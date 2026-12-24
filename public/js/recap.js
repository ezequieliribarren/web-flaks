// Recap privado de cliente: arma la página desde el JSON que el servidor embebe solo tras validar la contraseña.
// Todo se escribe con textContent (nada de HTML desde los datos).
(() => {
  const D = JSON.parse(document.getElementById('recap-data').textContent);
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const add = (parent, ...kids) => { kids.forEach((k) => k && parent.appendChild(k)); return parent; };
  document.documentElement.classList.add('js');

  // Portada
  $('marca').textContent = D.marca || '';
  $('titulo').textContent = D.titulo || '';
  $('bajada').textContent = D.bajada || '';
  $('clave-meses').textContent = D.claveMeses || '';
  $('pie').textContent = D.pie || '';
  (D.numeros || []).forEach((n) => add($('nums'), add(el('div', n.destacado ? 'hl' : ''), el('div', 'big', n.valor), el('small', '', n.texto))));

  // Paradas del recorrido
  const stops = $('stops');
  (D.paradas || []).forEach((s, i) => {
    const a = el('article', 'stop pre' + (s.mejor ? ' best' : ''));
    a.id = 'parada-' + i;
    if (s.etiqueta) a.appendChild(el('span', 'tag', s.etiqueta));
    add(a, el('h2', '', s.titulo), el('p', 'when', s.cuando), el('p', 'lead', s.texto));
    if (s.cifras && s.cifras.length) {
      const f = el('div', 'figs');
      s.cifras.forEach((c) => add(f, add(el('div', c.mensajes ? 'm' : ''), el('b', '', c.valor), el('span', '', c.texto))));
      a.appendChild(f);
    }
    if (s.hitos && s.hitos.length) {
      const ul = el('ul');
      s.hitos.forEach((h) => ul.appendChild(el('li', '', h)));
      a.appendChild(ul);
    }
    stops.appendChild(a);
  });

  // Tira del año: cada mes lleva a su parada
  const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const year = $('year');
  (D.meses || []).forEach((m, i) => {
    const b = el('button', m.estado || '');
    b.type = 'button';
    b.setAttribute('aria-label', 'Ir a ' + MESES[i]);
    add(b, el('i'), el('span', '', MESES[i]));
    b.addEventListener('click', () => {
      const t = $('parada-' + m.parada);
      if (t) t.scrollIntoView({ block: 'start' });
    });
    year.appendChild(b);
  });

  // Barras horizontales
  const bars = (rows, destacar, fmt) => {
    const box = el('div', 'bars');
    const max = Math.max(1, ...rows.map((r) => r.valor || 0));
    rows.forEach((r) => {
      const row = el('div', 'row' + (r.etiqueta === destacar ? ' top' : ''));
      const t = el('div', 't');
      const fill = el('i');
      fill.style.width = ((r.valor || 0) / max) * 100 + '%';
      t.appendChild(fill);
      add(row, el('span', '', r.etiqueta), t, el('em', '', r.texto || fmt(r.valor)));
      box.appendChild(row);
    });
    return box;
  };
  const num = (n) => Number(n || 0).toLocaleString('es-AR');

  // Bloque destacado (por ejemplo, la pauta de mensajes)
  if (D.destacado) {
    const x = D.destacado;
    const wrap = el('div', 'wrap two');
    add(wrap,
      add(el('div'), el('h2', 'sec', x.titulo), el('div', 'big', x.valor), el('p', 'lead', x.texto), el('p', 'sub', x.nota)),
      add(el('div'), el('h3', '', x.barrasTitulo), bars(x.barras || [], x.destacar, num)));
    $('destacado').appendChild(wrap);
  } else $('destacado').remove();

  (D.graficos || []).forEach((g) => {
    add($('graficos'), add(el('div'), el('h2', 'sec', g.titulo), el('p', 'sub', g.texto), bars(g.filas || [], g.destacar, (v) => (g.prefijo || '') + num(v))));
  });

  if (D.cierre) {
    const w = add(el('div', 'wrap'), el('h2', 'sec', D.cierre.titulo), el('p', 'sub', D.cierre.texto));
    const ol = el('ol');
    (D.cierre.puntos || []).forEach((p) => add(ol, add(el('li'), el('b', '', p.titulo + ' '), document.createTextNode(p.texto))));
    $('cierre').appendChild(add(w, ol));
  }
  if (D.notas && D.notas.length) {
    const w = add(el('div', 'wrap'), el('h3', '', 'De dónde salen los números'));
    const ul = el('ul');
    D.notas.forEach((n) => ul.appendChild(el('li', '', n)));
    $('notas').appendChild(add(w, ul));
  } else $('notas').remove();

  // La bolita: baja por la línea según el scroll y marca la parada que está en el medio de la pantalla.
  const trip = document.querySelector('.trip');
  const ball = $('ball');
  const fill = $('fill');
  const list = [...document.querySelectorAll('.stop')];
  let tick = 0;
  const move = () => {
    tick = 0;
    const r = trip.getBoundingClientRect();
    const mid = innerHeight * 0.45;
    const y = Math.max(0, Math.min(r.height, mid - r.top));
    ball.style.top = y + 'px';
    fill.style.height = y + 'px';
    list.forEach((s) => {
      const b = s.getBoundingClientRect();
      s.classList.toggle('on', b.top <= mid && b.bottom >= mid);
      if (b.top < innerHeight * 0.9) s.classList.remove('pre');
    });
  };
  addEventListener('scroll', () => { if (!tick) { tick = 1; requestAnimationFrame(move); } }, { passive: true });
  const ro = new ResizeObserver(move);
  ro.observe(trip);
  move();
})();
