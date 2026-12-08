// Guide pages: light and dark switch, and the contents menu that follows the section being read.
(function () {
  var root = document.documentElement;
  var btn = document.getElementById('btnTheme');
  if (btn) {
    btn.addEventListener('click', function () {
      root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('nbl.theme', root.dataset.theme); } catch (e) { /* storage blocked */ }
    });
  }

  var links = Array.prototype.slice.call(document.querySelectorAll('#toc a.sitem'));
  if (!links.length || !('IntersectionObserver' in window)) return;
  var byId = {};
  links.forEach(function (a) { byId[decodeURIComponent(a.getAttribute('href').slice(1))] = a; });
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      links.forEach(function (a) { a.classList.remove('on'); });
      var a = byId[e.target.id];
      if (a) { a.classList.add('on'); a.scrollIntoView({ block: 'nearest' }); }
    });
  }, { rootMargin: '-15% 0px -75% 0px' });
  document.querySelectorAll('.doc h2[id]').forEach(function (h) { io.observe(h); });
})();
