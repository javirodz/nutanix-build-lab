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

// Screenshot viewer: click a screenshot to open it over the page.
// Opens fitted to the window (small screenshots are enlarged up to 2.5x); click the picture to switch to
// full size and drag or scroll to move around. Arrow keys step through the screenshots, Esc closes.
(function () {
  var imgs = Array.prototype.slice.call(document.querySelectorAll('.doc figure img'));
  if (!imgs.length) return;

  var box = document.createElement('div');
  box.className = 'lb';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'Screenshot viewer');
  box.hidden = true;
  box.innerHTML =
    '<div class="lb-stage"><img class="lb-img" alt=""></div>' +
    '<div class="lb-bar">' +
      '<span class="lb-cap"></span>' +
      '<span class="lb-tools">' +
        '<button type="button" class="lb-prev" aria-label="Previous screenshot">&#8249;</button>' +
        '<span class="lb-count"></span>' +
        '<button type="button" class="lb-next" aria-label="Next screenshot">&#8250;</button>' +
        '<button type="button" class="lb-zoom" aria-label="Full size">Full size</button>' +
        '<button type="button" class="lb-close" aria-label="Close">Close</button>' +
      '</span>' +
    '</div>';
  document.body.appendChild(box);

  var stage = box.querySelector('.lb-stage'), big = box.querySelector('.lb-img');
  var cap = box.querySelector('.lb-cap'), count = box.querySelector('.lb-count');
  var zoomBtn = box.querySelector('.lb-zoom');
  var idx = 0, full = false, opener = null;

  function fit() {
    var nw = big.naturalWidth, nh = big.naturalHeight;
    if (!nw) return;
    if (full) {
      big.style.width = nw + 'px'; big.style.height = nh + 'px';
      stage.classList.add('full');
      zoomBtn.textContent = 'Fit to window';
    } else {
      var maxW = stage.clientWidth - 32, maxH = stage.clientHeight - 32;
      var k = Math.min(maxW / nw, maxH / nh, 2.5);
      big.style.width = Math.round(nw * k) + 'px'; big.style.height = Math.round(nh * k) + 'px';
      stage.classList.remove('full');
      zoomBtn.textContent = 'Full size';
    }
  }
  function show(i) {
    idx = (i + imgs.length) % imgs.length;
    var src = imgs[idx];
    full = false;
    big.onload = fit;
    big.src = src.currentSrc || src.src;
    big.alt = src.alt;
    cap.textContent = src.alt;
    count.textContent = (idx + 1) + ' / ' + imgs.length;
    stage.scrollTop = 0; stage.scrollLeft = 0;
    if (big.complete) fit();
  }
  function open(i) {
    opener = document.activeElement;
    box.hidden = false;
    document.documentElement.classList.add('lb-open');
    show(i);
    box.querySelector('.lb-close').focus();
  }
  function close() {
    box.hidden = true;
    document.documentElement.classList.remove('lb-open');
    big.removeAttribute('src');
    if (opener && opener.focus) opener.focus();
  }
  function toggle() { full = !full; fit(); }

  imgs.forEach(function (im, i) {
    im.tabIndex = 0;
    im.setAttribute('role', 'button');
    im.setAttribute('aria-label', 'Enlarge screenshot: ' + im.alt);
    im.addEventListener('click', function () { open(i); });
    im.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(i); } });
  });

  box.querySelector('.lb-close').addEventListener('click', close);
  box.querySelector('.lb-prev').addEventListener('click', function () { show(idx - 1); });
  box.querySelector('.lb-next').addEventListener('click', function () { show(idx + 1); });
  zoomBtn.addEventListener('click', toggle);
  stage.addEventListener('click', function (e) { if (e.target === stage) close(); });

  // click the picture to toggle size; a drag pans instead of toggling
  var drag = null, moved = false;
  big.addEventListener('pointerdown', function (e) {
    moved = false;
    if (!full) return;
    drag = { x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop };
    big.setPointerCapture(e.pointerId);
  });
  big.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
    stage.scrollLeft = drag.l - dx; stage.scrollTop = drag.t - dy;
  });
  big.addEventListener('pointerup', function () { drag = null; });
  big.addEventListener('click', function () { if (!moved) toggle(); });

  document.addEventListener('keydown', function (e) {
    if (box.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') show(idx + 1);
    else if (e.key === 'ArrowLeft') show(idx - 1);
    else if (e.key === 'Tab') {
      var f = Array.prototype.slice.call(box.querySelectorAll('button'));
      var a = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(a + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  });
  window.addEventListener('resize', function () { if (!box.hidden) fit(); });
})();

// Keep the sticky contents column below the floating top bar. The bar's height changes with the
// window width (title and tools can wrap) and when it slims on scroll, so measure it.
(function () {
  var bar = document.querySelector('.topbar');
  if (!bar) return;
  var root = document.documentElement;
  function fit() {
    if (window.innerWidth <= 900) { root.style.removeProperty('--bar'); return; }
    root.style.setProperty('--bar', Math.ceil(bar.offsetHeight + 20) + 'px');
  }
  fit();
  window.addEventListener('resize', fit);
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(bar);
})();
