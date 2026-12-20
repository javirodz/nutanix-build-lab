/* Nutanix Build Lab: isometric scenes (prototype). Vanilla SVG, no build step. */
(function () {
  'use strict';

  const C = 0.8660254, S = 0.5;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r1 = (n) => Math.round(n * 10) / 10;

  /* ---------- engine ---------- */
  function Scene(k) {
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    const P = (x, y, z) => {
      const p = [r1((x - y) * C * k), r1((x + y) * S * k - z * k)];
      if (p[0] < b.x0) b.x0 = p[0]; if (p[0] > b.x1) b.x1 = p[0];
      if (p[1] < b.y0) b.y0 = p[1]; if (p[1] > b.y1) b.y1 = p[1];
      return p;
    };
    const poly = (pts, cls) => `<polygon points="${pts.map((p) => p.join(',')).join(' ')}" class="${cls}"/>`;
    const self = { k, P, b };

    /* Box with three visible faces: top, front-left (y = y+d) and front-right (x = x+w). */
    self.box = (x, y, z, w, d, h, mat) =>
      poly([P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], 'ib-t ' + mat) +
      poly([P(x, y + d, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x, y + d, z)], 'ib-l ' + mat) +
      poly([P(x + w, y, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x + w, y, z)], 'ib-r ' + mat);

    /* Outline of a floor rectangle (used for "not deployed" ghosts and focus rings). */
    self.ring = (x, y, z, w, d, cls) => poly([P(x, y, z), P(x + w, y, z), P(x + w, y + d, z), P(x, y + d, z)], cls);

    /* Text laid on a plane. face: 'top' (floor, reads along +x), 'left' (front-left face), 'right' (front-right face). */
    self.text = (x, y, z, str, face, cls, size) => {
      const p = P(x, y, z);
      const m = face === 'top' ? [C, S, -C, S] : face === 'right' ? [C, -S, 0, 1] : [C, S, 0, 1];
      return `<text transform="matrix(${m.join(',')},${p[0]},${p[1]})" class="it ${cls || ''}" font-size="${size || 11}">${esc(str)}</text>`;
    };

    /* A standing figure (CVM, VM, PC) like a game piece. */
    self.pawn = (x, y, z, mat, label, scale) => {
      const s = (scale || 1) * k / 7;
      const p = P(x, y, z), rr = 6.5 * s, hb = 15 * s, hr = 5 * s;
      const cx = p[0], cy = p[1];
      return `<g class="pawn ${mat}">` +
        `<ellipse cx="${cx}" cy="${cy}" rx="${r1(rr + 1.5 * s)}" ry="${r1((rr + 1.5 * s) / 2)}" class="pw-base"/>` +
        `<path d="M${r1(cx - rr)},${cy} L${r1(cx - rr)},${r1(cy - hb)} A${rr},${r1(rr / 2)} 0 0 1 ${r1(cx + rr)},${r1(cy - hb)} L${r1(cx + rr)},${cy} A${rr},${r1(rr / 2)} 0 0 1 ${r1(cx - rr)},${cy} Z" class="pw-body"/>` +
        `<ellipse cx="${cx}" cy="${r1(cy - hb)}" rx="${rr}" ry="${r1(rr / 2)}" class="pw-top"/>` +
        `<circle cx="${cx}" cy="${r1(cy - hb - hr * 1.05)}" r="${r1(hr)}" class="pw-head"/>` +
        (label ? `<text x="${cx}" y="${r1(cy - hb * 0.32)}" class="pw-lbl" font-size="${r1(Math.min(6.4 * s, (rr * 2 - 2) / (label.length * 0.66)))}" text-anchor="middle">${esc(label)}</text>` : '') +
        '</g>';
    };

    /* Upright label (always readable) at a world point, with a short leader. */
    self.tag = (x, y, z, str, cls, dy) => {
      const p = P(x, y, z), w = str.length * 6.4 + 14, up = dy == null ? 22 : dy;
      const tx = p[0], ty = p[1] - up;
      return `<g class="itag ${cls || ''}"><line x1="${p[0]}" y1="${p[1]}" x2="${tx}" y2="${ty + 9}" class="itag-l"/>` +
        `<rect x="${r1(tx - w / 2)}" y="${r1(ty - 9)}" width="${r1(w)}" height="18" rx="9" class="itag-r"/>` +
        `<text x="${tx}" y="${r1(ty + 4)}" text-anchor="middle" class="itag-t">${esc(str)}</text></g>`;
    };

    /* Path through world points. */
    self.path = (pts, cls, marker) => `<polyline points="${pts.map((q) => P(q[0], q[1], q[2]).join(',')).join(' ')}" class="${cls}"${marker ? ` marker-end="url(#${marker})"` : ''}/>`;

    self.wrap = (body, pad, cls) => {
      pad = pad || 24;
      const x = b.x0 - pad, y = b.y0 - pad, w = b.x1 - b.x0 + pad * 2, h = b.y1 - b.y0 + pad * 2;
      return `<svg class="iso ${cls || ''}" viewBox="${r1(x)} ${r1(y)} ${r1(w)} ${r1(h)}" role="img">` +
        '<defs>' +
        '<marker id="iarrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="iarrow"/></marker>' +
        '<marker id="iarrow-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="iarrow-ok"/></marker>' +
        '<pattern id="igrid" width="28" height="16.17" patternUnits="userSpaceOnUse" patternTransform="skewX(-60)"><path d="M28 0H0V16.17" class="igrid"/></pattern>' +
        '</defs>' +
        `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" class="iso-bg"/>` + body + '</svg>';
    };
    return self;
  }

  /* ---------- shared node block ---------- */
  /* A node is a chassis box with a CVM figure, VM figures and a drive strip on top. */
  function nodeBlock(sc, o) {
    const { x, y, w, d, h } = o;
    let s = `<g class="iobj${o.cls ? ' ' + o.cls : ''}"${o.attr || ''}>`;
    s += sc.box(x, y, 0, w, d, h, 'm-node' + (o.down ? ' is-down' : ''));
    s += sc.text(x + 0.8, y + d, h - 1.15, o.name, 'left', 't-face', 10);
    if (o.sub) s += sc.text(x + w, y + d - 0.6, h - 1.2, o.sub, 'right', 't-face t-dim', 7.5);
    // drive strip on the top front edge
    const n = Math.min(o.drives || 0, 8), dw = (w - 1.2) / Math.max(n, 1);
    for (let i = 0; i < n; i++) s += sc.box(x + 0.6 + i * dw + 0.12, y + d - 2.1, h, dw - 0.24, 1.6, 0.35, 'm-drive' + (o.hlDrive === i ? ' hl' : ''));
    s += '</g>';
    return s;
  }

  /* ---------- overview scene ---------- */
  function overview(ctx) {
    const lab = ctx.lab, nodes = lab.nodes, n = nodes.length;
    const sc = Scene(9);
    const W = 12, D = 11, H = 3.6, G = 3;
    const cols = Math.max(n <= 3 ? n : n <= 8 ? Math.ceil(n / 2) : 4, 1), rows = Math.max(Math.ceil(n / cols), 1);
    const pw = cols * (W + G) - G + 6, pd = rows * (D + G) - G + 7;
    const zTop = 3.4; // top of the storage-pool slab plus cluster slab
    let s = '';

    // floor grid behind everything
    s += sc.ring(-10, -18, 0, pw + 40, pd + 34, 'ifloor');

    if (!n) {
      s += sc.ring(0, 0, 0, 40, 20, 'ighost');
      s += sc.text(3, 12, 0, 'Empty lab: add nodes from the menu', 'top', 't-ghost', 13);
      return head(ctx, 'Cluster at a glance', 'An isometric view of the cluster. Add nodes to build it.') + sc.wrap(s, 30);
    }

    // switches behind the cluster, raised, with uplinks to every node
    const swY = { torA: -13, torB: -8 }, swZ = 10, swD = 2.8, swH = 2.4;
    const tor = (id) => lab.switches.find((x) => x.id === id);
    const nodeXY = (i) => { const r = Math.floor(i / cols), c = i % cols; return [3 + c * (W + G), 3.5 + r * (D + G)]; };
    ['torA', 'torB'].forEach((id, k) => {
      const sw = tor(id); if (!sw) return;
      const y0 = swY[id], down = ctx.fail && ctx.fail.tors.has(id);
      // cables first, so the switch body sits on top of them
      nodes.forEach((nd, i) => {
        const [x] = nodeXY(i), cx = x + (k ? W - 2.5 : 2.5);
        s += sc.path([[cx, nodeXY(i)[1], zTop + 1.6], [cx, y0 + swD / 2, zTop + 1.6], [cx, y0 + swD / 2, swZ]], 'icable c-' + (k ? 'b' : 'a') + (down ? ' is-down' : ''));
      });
      s += `<g class="iobj" data-type="switch" data-id="${id}">` + sc.box(1, y0, swZ, pw - 2, swD, swH, 'm-switch' + (down ? ' is-down' : '')) +
        sc.text(2, y0 + swD, swZ + 0.7, sw.name, 'left', 't-face t-inv', 10) + '</g>';
    });

    // storage pool slab under the cluster slab: the pool spans every node
    s += `<g class="iobj" data-type="pool" data-id="pool">` + sc.box(-0.6, -0.6, 0, pw + 1.2, pd + 1.2, 1.5, 'm-pool') +
      sc.text(0.6, pd + 0.6, 0.35, 'Storage pool: ' + lab.storage.poolName, 'left', 't-face t-inv', 9) + '</g>';
    s += `<g class="iobj" data-type="cluster" data-id="cluster">` + sc.box(0, 0, 1.5, pw, pd, 1.9, 'm-base') +
      sc.text(0.8, pd, 1.95, lab.cluster.name + ' cluster, ' + lab.cluster.hypervisor + ', RF' + lab.cluster.rf, 'left', 't-face', 9) + '</g>';

    // nodes back to front so nearer blocks cover farther ones
    const order = nodes.map((nd, i) => i).sort((a, b) => { const pa = nodeXY(a), pb = nodeXY(b); return (pa[0] + pa[1]) - (pb[0] + pb[1]); });
    const drives = ctx.nodeDrives();
    order.forEach((i) => {
      const nd = nodes[i], [x, y] = nodeXY(i), down = ctx.fail && ctx.fail.nodes.has(nd.id);
      s += `<g transform="translate(0,${r1(-zTop * sc.k)})">`;
      s += nodeBlock(sc, { x, y, w: W, d: D, h: H, name: nd.name, sub: nd.hostIp, drives, down, attr: ` data-type="node" data-id="${esc(nd.id)}"` });
      // CVM figure
      const cvmDown = down || (ctx.fail && ctx.fail.cvms.has(nd.id));
      s += `<g class="iobj" data-type="cvm" data-id="${esc(nd.id)}">` + sc.pawn(x + 3, y + 5, H, 'm-cvm' + (cvmDown ? ' is-down' : ''), 'CVM', 1.2) + '</g>';
      // VM figures (up to 4) and an overflow tag
      const vms = ctx.vmsOn(nd.id).slice();
      if (ctx.pcOn(nd.id)) vms.unshift({ id: 'pc', name: 'PC', pc: true });
      vms.slice(0, 4).forEach((v, j) => {
        const vx = x + 6.4 + (j % 2) * 3.2, vy = y + 2.4 + Math.floor(j / 2) * 3.6;
        s += `<g class="iobj" data-type="${v.pc ? 'pc' : 'vm'}" data-id="${esc(v.id)}"><title>${esc(v.name)}</title>` + sc.pawn(vx, vy, H, v.pc ? 'm-pcvm' : 'm-vm', v.pc ? 'PC' : 'VM', 0.9) + '</g>';
      });
      if (vms.length > 4) s += sc.tag(x + W - 1, y + 1, H, '+' + (vms.length - 4) + ' VMs', 'small', 16);
      s += '</g>';
    });

    // Prism Central island and directory to the right
    const px = pw + 9, py = Math.max(pd / 2 - 9, 0);
    if (ctx.pcUp()) {
      s += sc.path([[pw, py + 7, 2.5], [px, py + 7, 2.5]], 'ilink');
      s += sc.box(px, py, 0, 16, 18, 1.5, 'm-base');
      s += `<g class="iobj" data-type="pc" data-id="pc">` + sc.box(px + 3.5, py + 3, 1.5, 8, 8, 8, 'm-pc') +
        sc.box(px + 3, py + 2.5, 9.5, 9, 9, 1.4, 'm-pccap') +
        sc.text(px + 4.2, py + 11, 6.6, 'Prism', 'left', 't-face t-inv', 10) + sc.text(px + 4.2, py + 11, 4.9, 'Central', 'left', 't-face t-inv', 10) +
        sc.text(px + 11.5, py + 10.2, 6.4, 'PC VM', 'right', 't-face t-inv', 8) + sc.text(px + 11.5, py + 10.2, 5, lab.pc.ip, 'right', 't-face t-inv', 7) + '</g>';
      s += sc.tag(px + 7.5, py + 7, 11, lab.pc.name || 'Prism Central', 'small', 18);
      s += sc.path([[px + 8, py + 24, 1.5], [px + 8, py + 18, 1.5]], 'ilink ok');
      s += `<g class="iobj" data-type="service" data-id="directory">` + sc.box(px + 5.5, py + 24, 0, 5, 4, 3.4, 'm-ad') +
        sc.text(px + 6.2, py + 28, 1.2, 'AD', 'left', 't-face', 10) + '</g>';
      s += sc.tag(px + 8, py + 28, 0, (lab.services.directoryTarget || 'Prism Central only') === 'Prism Central only' ? 'Directory: Prism Central only' : 'Directory: PE and PC', 'small', -26);
      s += sc.tag(pw + 4.5, py + 7, 2.5, 'HTTPS 9440', 'small', 16);
    } else {
      s += sc.ring(px, py, 0, 16, 18, 'ighost');
      s += sc.text(px + 2, py + 6, 0, 'Prism Central', 'top', 't-ghost', 11);
      s += sc.text(px + 2, py + 9.5, 0, 'not deployed', 'top', 't-ghost', 11);
    }

    // readable callouts
    s += sc.tag(pw - 4, swY.torA + swD / 2, swZ + swH, 'Uplinks: ' + lab.network.bondMode + ' bond', 'small', 20);
    s += sc.tag(pw * 0.8, pd + 0.6, 0.4, lab.storage.containers.length + ' container' + (lab.storage.containers.length === 1 ? '' : 's') + ' on the pool', 'small', -30);

    const legend = '<div class="ilegend"><span><i class="lg-cvm"></i>CVM</span><span><i class="lg-vm"></i>VM</span><span><i class="lg-pc"></i>Prism Central VM</span><span><i class="lg-drive"></i>Data drive</span><span><i class="lg-a"></i>TOR-A uplink</span><span><i class="lg-b"></i>TOR-B uplink</span></div>';
    return head(ctx, 'Cluster at a glance', 'An isometric picture of the whole lab: nodes on a shared storage pool, uplinks to both top-of-rack switches, and Prism Central managing the cluster. Click any object to edit it.') +
      `<div class="iso-wrap">${sc.wrap(s, 26)}</div>` + legend;
  }

  /* ---------- tutorial: RF2 write path ---------- */
  const TOURS = {
    write: {
      title: 'How a write is protected',
      intro: 'Follow one write from a VM until it is safely stored on more than one node. This is the replication factor (RF) at work.',
      steps: [
        { short: 'A VM writes', tag: 'Concept', title: 'A VM writes data',
          text: 'An application in <b>{vm}</b> on <b>{n1}</b> saves a file. The VM only sees a virtual disk. It has no idea where the data really lands.',
          note: 'Every write in the cluster follows the same path, whatever the VM or guest OS.' },
        { short: 'Local CVM', tag: 'Concept', title: 'The local CVM takes the write',
          text: 'AHV passes the write to the <b>Controller VM (CVM)</b> on the same node. The Stargate service in the CVM handles all storage I/O for that host.',
          note: 'This is why every node runs a CVM: storage is served from inside the cluster, not from an external array.' },
        { short: 'First copy', tag: 'Concept', title: 'First copy goes to the local OpLog',
          text: 'Stargate writes the data to the <b>OpLog</b>, a write buffer on the fast flash of the local node. Keeping the first copy local avoids a network hop.',
          note: 'Large sequential writes can skip the OpLog and go straight to the extent store. The protection rule below still applies.' },
        { short: 'Replica', tag: 'Concept', title: 'A second copy goes to another node',
          text: 'With <b>RF{rf}</b>, Stargate sends {copies} over the network to the OpLog on {other}. The cluster picks where {replica} placed, never on the same node as the first copy.',
          note: 'RF3 keeps three copies (needs at least 5 nodes) and survives two failures at the same time.' },
        { short: 'Acknowledge', tag: 'Concept', title: 'Only then is the write acknowledged',
          text: 'When every copy is safely stored, the remote CVM confirms back to <b>{n1}</b>, and only then does the VM get its "write complete".',
          note: 'This is the key promise: the VM is never told "done" while only one copy exists.' },
        { short: 'Drain and survive', tag: 'Result', title: 'Data drains to the extent store, and survives a failure',
          text: 'Later, the OpLog drains to the <b>extent store</b>, the long-term capacity tier, still with {rf} copies. If <b>{n1}</b> fails now, the copy on <b>{n2}</b> is intact and HA restarts the VM on a healthy node.',
          note: 'Reads stay local when possible (data locality), so the VM reads from its own node after the write.' }
      ]
    }
  };
  let tour = { id: 'write', step: 0 };

  function tourScene(ctx, step) {
    const lab = ctx.lab, nodes = lab.nodes;
    const sc = Scene(8);
    const W = 12, D = 11, H = 3.4, G = 4;
    const rf = Math.max(2, Math.min(3, Number(lab.cluster.rf) || 2));
    const count = rf === 3 ? 5 : 3;
    const names = Array.from({ length: count }, (_, i) => (nodes[i] && nodes[i].name) || 'NTX-N' + (i + 1));
    const nx = (i) => i * (W + G);
    const pw = count * (W + G) - G;
    let s = '';
    s += sc.ring(-8, -8, 0, pw + 16, D + 18, 'ifloor');
    s += sc.box(-2, -2, 0, pw + 4, D + 4, 1, 'm-base');
    s += sc.text(-1.2, D + 2, 0.15, 'Distributed storage fabric, RF' + rf, 'left', 't-face', 8);

    const z0 = 1;
    const tile = (i, kind) => kind === 'op' ? [nx(i) + 6.6, 1.6, 4.2, 3.4] : [nx(i) + 6.6, 5.8, 4.2, 3.6];
    const replicas = rf === 3 ? [1, 2] : [1];
    names.forEach((nm, i) => {
      s += `<g transform="translate(0,${r1(-z0 * sc.k)})">`;
      s += nodeBlock(sc, { x: nx(i), y: 0, w: W, d: D, h: H, name: nm, drives: 0, down: step === 5 && i === 0 });
      // OpLog and extent store tiles
      const op = tile(i, 'op'), ex = tile(i, 'ex');
      const opOn = (step >= 2 && i === 0) || (step >= 3 && replicas.includes(i));
      const exOn = step >= 5 && (i === 0 || replicas.includes(i));
      s += sc.box(op[0], op[1], H, op[2], op[3], 0.5 + (opOn && step < 5 ? 0.9 : 0), 'm-oplog' + (opOn ? ' hl' : '') + (step === 5 ? ' dim' : ''));

      s += sc.box(ex[0], ex[1], H, ex[2], ex[3], 0.5 + (exOn ? 1.2 : 0), 'm-extent' + (exOn ? ' hl' : ''));

      s += sc.text(op[0] + 0.6, op[1] + 2.3, H + 0.5 + (opOn && step < 5 ? 0.9 : 0), 'OpLog', 'top', 't-face', 6.5);
      s += sc.text(ex[0] + 0.6, ex[1] + 2.4, H + 0.5 + (exOn ? 1.2 : 0), 'Extent', 'top', 't-face', 6.5);
      // CVM
      const cvmHl = (step === 1 && i === 0) || (step === 2 && i === 0) || (step === 3 && (i === 0 || replicas.includes(i))) || (step === 4 && (i === 0 || replicas.includes(i)));
      s += sc.pawn(nx(i) + 3, 6.2, H, 'm-cvm' + (cvmHl ? ' hl' : '') + (step === 5 && i === 0 ? ' is-down' : ''), 'CVM', 1.15);
      s += '</g>';
    });
    // the VM on node 1, or restarted on node 2 in the last step
    const vmName = (lab.vms[0] && lab.vms[0].name) || 'VM-01';
    const vmAt = step === 5 ? 1 : 0;
    s += `<g transform="translate(0,${r1(-z0 * sc.k)})">` + sc.pawn(nx(vmAt) + 3.2, 2.2, H, 'm-vm' + (step === 0 ? ' hl' : ''), 'VM', 0.95) + '</g>';

    // flows (world coordinates include z0 offset)
    const zz = H + z0;
    const cvmP = (i) => [nx(i) + 3, 6.2, zz + 2.2];
    const vmP = [nx(0) + 3.2, 2.2, zz + 1.6];
    const opP = (i) => [nx(i) + 8.7, 3.3, zz + 1.6];
    const exP = (i) => [nx(i) + 8.7, 7.6, zz + 1.4];
    const arc = (a, b, lift) => [a, [a[0], a[1], a[2] + lift], [b[0], b[1], b[2] + lift], b];
    if (step === 0) s += sc.tag(vmP[0], vmP[1], vmP[2] + 1.5, 'write(' + vmName + ')', 'hl', 24);
    if (step === 1) s += sc.path([vmP, [vmP[0], vmP[1] + 2, vmP[2]], [cvmP(0)[0], cvmP(0)[1] - 1.4, cvmP(0)[2]]], 'iflow', 'iarrow');
    if (step === 2) s += sc.path(arc(cvmP(0), opP(0), 3), 'iflow', 'iarrow') + sc.tag(opP(0)[0], opP(0)[1], opP(0)[2] + 1, 'Copy 1', 'hl', 26);
    if (step === 3) replicas.forEach((r, j) => {
      s += sc.path(arc(cvmP(0), cvmP(r), 7 + j * 3), 'iflow', 'iarrow') + sc.path(arc(cvmP(r), opP(r), 3), 'iflow', 'iarrow');
      s += sc.tag(opP(r)[0], opP(r)[1], opP(r)[2] + 1, 'Copy ' + (j + 2), 'hl', 26);
    });
    if (step === 4) {
      replicas.forEach((r, j) => { s += sc.path(arc(cvmP(r), cvmP(0), 7 + j * 3), 'iflow ok', 'iarrow-ok'); });
      s += sc.path([cvmP(0), [cvmP(0)[0], cvmP(0)[1] - 2, cvmP(0)[2] + 1], [vmP[0], vmP[1] + 0.6, vmP[2] + 1]], 'iflow ok', 'iarrow-ok');
      s += sc.tag(vmP[0], vmP[1], vmP[2] + 1.6, 'Write complete', 'ok', 26);
    }
    if (step === 5) {
      [0].concat(replicas).forEach((i) => { s += sc.path([opP(i), [opP(i)[0], opP(i)[1] + 2.4, opP(i)[2]], exP(i)], 'iflow', 'iarrow'); });
      s += sc.tag(nx(0) + W / 2, 4, zz + 1, names[0] + ' fails', 'bad', 40);
      s += sc.tag(nx(1) + 3.2, 2.2, zz + 4, 'VM restarted by HA', 'ok', 26);
    }
    return { svg: sc.wrap(s, 22, 'tour'), names, rf, vmName };
  }

  function tourView(ctx) {
    const T = TOURS[tour.id], n = T.steps.length, i = Math.min(tour.step, n - 1), st = T.steps[i];
    if (ctx.lab.nodes.length && ctx.lab.nodes.length < 3) return head(ctx, T.title, 'This tutorial needs a cluster of at least 3 nodes. Add nodes or load a completed example.');
    const sc = tourScene(ctx, i);
    const others = sc.rf === 3 ? sc.names[1] + ' and ' + sc.names[2] : sc.names[1];
    const fill = (t) => t.replace(/\{vm\}/g, esc(sc.vmName)).replace(/\{n1\}/g, esc(sc.names[0])).replace(/\{n2\}/g, esc(sc.names[1]))
      .replace(/\{rf\}/g, sc.rf).replace(/\{other\}/g, '<b>' + esc(others) + '</b>').replace(/\{replica\}/g, sc.rf === 3 ? 'the replicas are' : 'the replica is').replace(/\{copies\}/g, sc.rf === 3 ? 'two more copies' : 'a second copy');
    return head(ctx, T.title, T.intro) +
      `<div class="iso-wrap">${sc.svg}</div>` +
      `<div class="tcard"><div class="tmeta"><span>Step ${i + 1} of ${n}</span><span class="ttag">${esc(st.tag)}</span></div>` +
      `<h3>${esc(st.title)}</h3><p>${fill(st.text)}</p><p class="muted">${fill(st.note)}</p></div>` +
      '<div class="tsteps">' + T.steps.map((x, k) => `<button class="tstep${k === i ? ' on' : ''}${k < i ? ' done' : ''}" data-tour="${k}">${k === i ? `<b>${k + 1}</b> ${esc(x.short)}` : k + 1}</button>`).join('') +
      `<span class="tsp"></span><button class="tnav" data-tour="${i - 1}"${i === 0 ? ' disabled' : ''} aria-label="Previous step">&#8249;</button>` +
      `<button class="tnav next" data-tour="${i + 1 < n ? i + 1 : 0}">${i + 1 < n ? 'Next' : 'Start over'}</button></div>`;
  }

  function head(ctx, title, text) { return `<div class="view-head"><div><h2>${esc(title)}</h2><p>${text}</p></div><div></div></div>`; }

  window.NBL_ISO = {
    overview,
    tour: tourView,
    setStep: (k) => { tour.step = Math.max(0, Math.min(TOURS[tour.id].steps.length - 1, k)); },
    step: () => tour.step
  };
})();
