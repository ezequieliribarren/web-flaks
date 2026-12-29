/* FLAKS — índice del blog: filtro por tipo de solución y buscador. Sin JS se ven todas las guías. */
(function () {
  'use strict';
  var tools = document.getElementById('blog-tools');
  var list = document.getElementById('blog-cards');
  if (!tools || !list) return;
  var items = Array.prototype.slice.call(list.children);
  var chips = Array.prototype.slice.call(tools.querySelectorAll('button.blog-chip'));
  var q = document.getElementById('blog-q');
  var none = document.getElementById('blog-none');
  var count = document.getElementById('blog-count');
  var topic = 'all';
  tools.hidden = false;

  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  var index = items.map(function (li) { return norm(li.getAttribute('data-text')); });

  function apply(push) {
    var term = norm(q.value).trim();
    var words = term ? term.split(/\s+/) : [];
    var shown = 0;
    items.forEach(function (li, i) {
      var ok = (topic === 'all' || li.getAttribute('data-topic') === topic) && words.every(function (w) { return index[i].indexOf(w) !== -1; });
      li.hidden = !ok;
      if (ok) shown++;
    });
    chips.forEach(function (c) { c.setAttribute('aria-pressed', String(c.getAttribute('data-topic') === topic)); });
    none.hidden = shown !== 0;
    count.textContent = shown === 1 ? '1 guía' : shown + ' guías';
    if (push && window.history && history.replaceState) {
      history.replaceState(null, '', topic === 'all' ? location.pathname : location.pathname + '?tema=' + topic);
    }
  }

  chips.forEach(function (c) {
    c.addEventListener('click', function () { topic = c.getAttribute('data-topic'); apply(true); });
  });
  q.addEventListener('input', function () { apply(false); });
  document.getElementById('blog-reset').addEventListener('click', function () { q.value = ''; topic = 'all'; apply(true); q.focus(); });

  var m = /[?&]tema=([a-z-]+)/.exec(location.search);
  if (m && chips.some(function (c) { return c.getAttribute('data-topic') === m[1]; })) topic = m[1];
  apply(false);
})();
