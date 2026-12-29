/* FLAKS — blog: mide cuánto se lee cada guía (25/50/75/100 %) para el dataLayer. */
(function () {
  'use strict';
  // Acciones de la guía: copiar el enlace y guardar en PDF (imprimir). Sin JS quedan ocultas.
  var copy = document.querySelector('[data-copy]');
  var print = document.querySelector('[data-print]');
  if (print) { print.hidden = false; print.addEventListener('click', function () { window.print(); }); }
  if (copy) {
    copy.hidden = false;
    copy.addEventListener('click', function () {
      var url = copy.getAttribute('data-copy'), label = copy.querySelector('span');
      var done = function (ok) { label.textContent = ok ? 'Enlace copiado' : 'Copiá la dirección del navegador'; setTimeout(function () { label.textContent = 'Copiar enlace'; }, 2200); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); });
      else done(false);
    });
  }

  var art = document.querySelector('[data-article]');
  var body = document.querySelector('.blog-body');
  if (!art || !body) return;
  var dl = function (o) { (window.dataLayer = window.dataLayer || []).push(o); };
  var slug = art.getAttribute('data-article');
  var service = art.getAttribute('data-article-service');
  var marks = [25, 50, 75, 100];
  var sent = {};
  var ticking = false;

  function check() {
    ticking = false;
    var r = body.getBoundingClientRect();
    var total = r.height - window.innerHeight * 0.5;
    if (total <= 0) return;
    var pct = Math.min(100, Math.max(0, ((window.innerHeight * 0.5 - r.top) / total) * 100));
    marks.forEach(function (m) {
      if (pct >= m && !sent[m]) {
        sent[m] = true;
        dl({ event: 'article_progress', percent: m, article_slug: slug, article_service: service, page_path: location.pathname });
      }
    });
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; window.requestAnimationFrame(check); }
  }, { passive: true });
  check();
})();
