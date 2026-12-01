// Quick tour: steps through the main parts of the lab with a spotlight and a short card.
// Opens only from the Tour button. It switches views through the left menu and never changes the lab.
(function () {
  var $ = function (s) { return document.querySelector(s); };
  var STEPS = [
    { title: 'Welcome to the Nutanix Build Lab',
      text: 'The lab shows one Nutanix cluster from several points of view: rack and cabling, networking, storage, compute, VMs, management and failures. The tour takes about a minute and does not change your lab. Replay it any time from Tour.',
      target: null, menu: 'rack' },
    { title: '1. The menu',
      text: 'Start from an empty lab or a completed example, then pick an object type to open its view. Each item opens the matching diagram in the middle and its objects in the panel on the right. The numbers show how many of each exist.',
      target: '#side', menu: 'rack' },
    { title: '2. The cluster at a glance',
      text: 'The summary bar shows the cluster name, VIP, node model, cores, memory, storage and Prism Central. Click any chip to edit it.',
      target: '#summary', menu: 'rack' },
    { title: '3. Physical view',
      text: 'The rack elevation shows the switches and every node in its real form factor. The table lists each node with its ToR and OOB switch ports and its host, CVM and IPMI addresses. Click a node in the rack or a row in the table to edit it.',
      target: '#canvas', menu: 'rack' },
    { title: '4. Rear panel',
      text: 'The back of the selected block, drawn from the Nutanix system specifications. Installed NIC cards are highlighted and each cabled port shows the switch port it lands on. Hover any part for its name.',
      target: '.rearwrap', menu: 'rack', optional: true },
    { title: '5. Details panel',
      text: 'Lists and settings for whatever you pick. Changes save in your browser right away and update every view.',
      target: '#panel', menu: 'rack' },
    { title: '6. Networking',
      text: 'Each AHV host, its bond, virtual switches, the CVM and the VLANs. The panel switches between the virtual switches and the subnets.',
      target: '#canvas', menu: 'network' },
    { title: '7. Storage',
      text: 'Pick HCI to pool the drives in every node, or External storage to keep VM data on a Pure Storage, Dell PowerStore or NetApp ONTAP array. The diagrams, rack and failure scenarios follow your choice.',
      target: '#panel', menu: 'storage' },
    { title: '8. Failure scenarios',
      text: 'Fail nodes, CVMs, ToR switches or drives and read how the cluster is expected to behave.',
      target: '#canvas', menu: 'failure' },
    { title: '9. Share and save',
      text: 'Share link copies a link that holds the whole lab. Export and Import save or load it as a file. The switch on the right changes between light and dark.',
      target: '.tools', menu: null },
    { title: 'You are ready',
      text: 'All values are examples for learning. Validate real designs with Nutanix Sizer and the official Nutanix documentation.',
      target: null, menu: null }
  ];
  var steps = STEPS, idx = 0, returnMenu = null;

  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstChild; }
  var tour = el('<div class="tour" id="tour" hidden><div class="tour-shade" id="tourShade"></div><div class="tour-spot" id="tourSpot"></div>' +
    '<div class="tour-card" id="tourCard" role="dialog" aria-modal="true" aria-labelledby="tourTitle" aria-describedby="tourText">' +
    '<p class="tour-count" id="tourCount"></p><h2 id="tourTitle"></h2><p id="tourText"></p>' +
    '<div class="tour-actions"><button class="btn" id="tourSkip" type="button">Skip tour</button><span class="spacer"></span>' +
    '<button class="btn" id="tourBack" type="button">Back</button><button class="btn primary" id="tourNext" type="button">Next</button></div></div></div>');

  function openMenu(id) { var b = id && document.querySelector('#side [data-menu="' + id + '"]'); if (b) b.click(); }

  function start() {
    var on = document.querySelector('#side .sitem.on');
    returnMenu = on ? on.dataset.menu : null;
    steps = STEPS; idx = 0;
    tour.hidden = false;
    show();
    $('#tourNext').focus();
  }
  function end() {
    tour.hidden = true;
    if (returnMenu) openMenu(returnMenu);
    $('#btnTour').focus();
  }
  function show() {
    var st = steps[idx];
    if (st.menu) {
      var on = document.querySelector('#side .sitem.on');
      if (!on || on.dataset.menu !== st.menu) openMenu(st.menu);
    }
    var target = st.target ? $(st.target) : null;
    if (st.optional && !target) { // skip a step whose part is not on screen (for example no nodes yet)
      steps = steps.filter(function (s) { return s !== st; });
      if (idx >= steps.length) idx = steps.length - 1;
      show(); return;
    }
    $('#tourCount').textContent = (idx + 1) + ' of ' + steps.length;
    $('#tourTitle').textContent = st.title;
    $('#tourText').textContent = st.text;
    $('#tourBack').disabled = idx === 0;
    $('#tourNext').textContent = idx === steps.length - 1 ? 'Start exploring' : 'Next';
    $('#tourSkip').hidden = idx === steps.length - 1;
    if (target && target.id === 'side') target.scrollTop = 0; // show the menu from its first item
    if (target) {
      var r = target.getBoundingClientRect();
      if (r.top < 0 || r.top > window.innerHeight * 0.6) target.scrollIntoView({ block: 'start', behavior: 'auto' });
    } else window.scrollTo(0, 0);
    requestAnimationFrame(function () { place(target); });
  }
  function place(target) {
    var spot = $('#tourSpot'), card = $('#tourCard');
    var vw = window.innerWidth, vh = window.innerHeight, pad = 8;
    var cw = Math.min(380, vw - 24), ch = card.offsetHeight;
    if (!target) {
      tour.classList.remove('has-spot');
      card.style.left = Math.round((vw - cw) / 2) + 'px';
      card.style.top = Math.round(Math.max(12, (vh - ch) / 2)) + 'px';
      return;
    }
    tour.classList.add('has-spot');
    var r = target.getBoundingClientRect();
    var top = Math.max(4, r.top - pad), left = Math.max(4, r.left - pad);
    var bottom = Math.min(vh - 4, r.bottom + pad), right = Math.min(vw - 4, r.right + pad);
    spot.style.top = top + 'px'; spot.style.left = left + 'px';
    spot.style.width = (right - left) + 'px'; spot.style.height = (bottom - top) + 'px';
    var x, y;
    if (vw - right >= cw + 24) { x = right + 16; y = top; }
    else if (left >= cw + 24) { x = left - cw - 16; y = top; }
    else if (vh - bottom >= ch + 24) { x = left; y = bottom + 16; }
    else if (top >= ch + 24) { x = left; y = top - ch - 16; }
    else { x = (vw - cw) / 2; y = vh - ch - 16; }
    x = Math.min(Math.max(12, x), vw - cw - 12);
    y = Math.min(Math.max(12, y), vh - ch - 12);
    card.style.left = Math.round(x) + 'px'; card.style.top = Math.round(y) + 'px';
  }

  document.addEventListener('DOMContentLoaded', function () {
    document.body.appendChild(tour);
    $('#btnTour').addEventListener('click', start);
    $('#tourNext').addEventListener('click', function () { if (idx === steps.length - 1) end(); else { idx++; show(); } });
    $('#tourBack').addEventListener('click', function () { if (idx > 0) { idx--; show(); } });
    $('#tourSkip').addEventListener('click', end);
    $('#tourShade').addEventListener('click', end);
    document.addEventListener('keydown', function (e) {
      if (tour.hidden) return;
      if (e.key === 'Escape') end();
      else if (e.key === 'ArrowRight') $('#tourNext').click();
      else if (e.key === 'ArrowLeft') $('#tourBack').click();
      else if (e.key === 'Tab') { // keep keyboard focus inside the card
        var f = Array.prototype.filter.call($('#tourCard').querySelectorAll('button'), function (b) { return !b.hidden && !b.disabled; });
        if (!f.length) return;
        var i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    });
    var reflow = function () { if (!tour.hidden) { var st = steps[idx]; place(st.target ? $(st.target) : null); } };
    window.addEventListener('resize', reflow);
    window.addEventListener('scroll', reflow, { passive: true });
  });
})();
