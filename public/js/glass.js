// Glass layer behavior: slim top bar on scroll, cursor edge light, dock-style lift on toolbar buttons.
(function () {
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var bar = document.querySelector('.topbar');

  function onScroll() { if (bar) bar.classList.toggle('slim', window.scrollY > 40); }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // keep the day and night switch in step with the page theme
  var root = document.documentElement, dn = document.getElementById('btnTheme');
  function syncTheme() {
    if (!dn) return;
    var dark = root.dataset.theme === 'dark';
    dn.setAttribute('aria-checked', String(dark));
    dn.setAttribute('aria-label', dark ? 'Dark theme on' : 'Dark theme off');
  }
  new MutationObserver(syncTheme).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  syncTheme();

  if (reduce) return;

  // edge light follows the pointer along the panel border
  document.querySelectorAll('.topbar, .canvas').forEach(function (el) {
    el.addEventListener('pointermove', function (e) {
      var r = el.getBoundingClientRect();
      el.style.setProperty('--x', (e.clientX - r.left) + 'px');
      el.style.setProperty('--y', (e.clientY - r.top) + 'px');
    });
  });

  // dock-style lift: hovered button grows most, neighbors a little
  var tools = document.querySelector('.tools');
  if (!tools) return;
  var items = Array.prototype.slice.call(tools.querySelectorAll('button, a'));
  function reset() { items.forEach(function (b) { b.style.transform = ''; }); }
  items.forEach(function (b, i) {
    b.addEventListener('pointerenter', function () {
      items.forEach(function (o, j) {
        var d = Math.abs(i - j);
        o.style.transform = d === 0 ? 'translateY(-2px) scale(1.08)' : d === 1 ? 'translateY(-1px) scale(1.03)' : '';
      });
    });
  });
  tools.addEventListener('pointerleave', reset);
})();
