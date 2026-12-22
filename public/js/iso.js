/* Nutanix Build Lab: isometric scenes. Vanilla SVG, no build step. */
(function () {
  'use strict';

  const C = 0.8660254, S = 0.5;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r1 = (n) => Math.round(n * 10) / 10;

  /* ---------- text fitting ---------- */
  const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif'; // same stack as svg.iso
  const pen = document.createElement('canvas').getContext('2d');
  const textW = (str, size, weight) => { pen.font = `${weight || 600} 100px ${FONT}`; return pen.measureText(str).width * size / 100 + str.length * 0.2; };

  /* Largest size (up to max) at which one of the candidate strings fits in w x h px.
     Candidates go from most to least detailed. If none fits at the minimum size, the last one is shortened. */
  function fitText(cands, w, h, max, min, weight) {
    const cap = Math.min(max, h / 1.16); // cap height plus room for descenders
    for (const str of cands) {
      const size = Math.min(cap, cap * w / textW(str, cap, weight));
      if (size >= Math.min(min, cap)) return { str, size: Math.floor(size * 10) / 10 };
    }
    const size = Math.min(cap, min);
    let str = cands[cands.length - 1];
    while (str.length > 1 && textW(str + '…', size, weight) > w) str = str.slice(0, -1);
    return { str: str.trim() + '…', size: Math.floor(size * 10) / 10 };
  }

  /* ---------- engine ---------- */
  function Scene(k) {
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    const grow = (p) => {
      if (p[0] < b.x0) b.x0 = p[0]; if (p[0] > b.x1) b.x1 = p[0];
      if (p[1] < b.y0) b.y0 = p[1]; if (p[1] > b.y1) b.y1 = p[1];
      return p;
    };
    const P = (x, y, z) => grow([r1((x - y) * C * k), r1((x + y) * S * k - (z + self.lift) * k)]);
    const poly = (pts, cls) => `<polygon points="${pts.map((p) => p.join(',')).join(' ')}" class="${cls}"/>`;
    const self = { k, P, b, lift: 0 }; // lift: height added to everything drawn, for objects standing on a slab

    /* Box with three visible faces: top, front-left (y = y+d) and front-right (x = x+w). */
    self.box = (x, y, z, w, d, h, mat) =>
      poly([P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], 'ib-t ' + mat) +
      poly([P(x, y + d, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x, y + d, z)], 'ib-l ' + mat) +
      poly([P(x + w, y, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x + w, y, z)], 'ib-r ' + mat);

    /* Outline of a floor rectangle (used for "not deployed" ghosts and focus rings). */
    self.ring = (x, y, z, w, d, cls) => poly([P(x, y, z), P(x + w, y, z), P(x + w, y + d, z), P(x, y + d, z)], cls);

    /* Text fitted inside a face. (x, y, z) is the face's bottom-left corner as you read it, w and h its size in world units.
       face: 'top' (reads along +x), 'left' (front-left face), 'right' (front-right face).
       str: one string, or a list from most to least detailed. o: { max, min, align: 'start' | 'middle' } */
    self.label = (x, y, z, w, h, str, face, cls, o) => {
      o = o || {};
      const p = P(x, y, z), padX = 6, padY = 2, cands = [].concat(str).map((t) => String(t == null ? '' : t));
      const m = face === 'top' ? [C, S, -C, S] : face === 'right' ? [C, -S, 0, 1] : [C, S, 0, 1];
      const f = fitText(cands, w * k - padX * 2, h * k - padY * 2, o.max || 11, o.min || 8);
      const mid = o.align === 'middle';
      return `<text transform="matrix(${m.join(',')},${p[0]},${p[1]})" x="${r1(mid ? w * k / 2 : padX)}" y="${r1(-h * k / 2 + f.size * 0.36)}"` +
        `${mid ? ' text-anchor="middle"' : ''} class="it ${cls || ''}" style="font-size:${f.size}px">${esc(f.str)}</text>`;
    };

    /* A standing figure (CVM, VM, PC) like a game piece. The body is sized so its label fits inside. */
    self.pawn = (x, y, z, mat, label, scale) => {
      const s = (scale || 1) * k / 9;
      const p = P(x, y, z), size = r1(9.5 * s), hb = r1(17 * s), hr = r1(5.6 * s);
      const rr = r1(Math.max(textW(label, size, 700) / 2 + 3 * s, 8 * s)), ry = r1(Math.min(rr / 2, 5.5 * s));
      const cx = p[0], cy = p[1];
      grow([cx, cy - hb - hr * 2]);
      return `<g class="pawn ${mat}">` +
        `<ellipse cx="${cx}" cy="${cy}" rx="${r1(rr + 1.5 * s)}" ry="${r1(ry + 0.8 * s)}" class="pw-base"/>` +
        `<path d="M${r1(cx - rr)},${cy} L${r1(cx - rr)},${r1(cy - hb)} A${rr},${ry} 0 0 1 ${r1(cx + rr)},${r1(cy - hb)} L${r1(cx + rr)},${cy} A${rr},${ry} 0 0 1 ${r1(cx - rr)},${cy} Z" class="pw-body"/>` +
        `<ellipse cx="${cx}" cy="${r1(cy - hb)}" rx="${rr}" ry="${ry}" class="pw-top"/>` +
        `<circle cx="${cx}" cy="${r1(cy - hb - hr * 0.8)}" r="${hr}" class="pw-head"/>` +
        `<text x="${cx}" y="${r1(cy - hb / 2 + ry * 0.8 + size * 0.36)}" class="pw-lbl" style="font-size:${size}px" text-anchor="middle">${esc(label)}</text></g>`;
    };

    /* Upright callout in clear space above a world point, with a leader down to it.
       side: which way the pill extends from the leader, -1 left or 1 right, so it stays off the objects. */
    self.tag = (x, y, z, str, cls, up, side) => {
      const p = P(x, y, z), w = textW(str, 11) + 22, ty = p[1] - up;
      const x0 = side < 0 ? p[0] - w + 14 : p[0] - 14;
      grow([x0, ty - 10]); grow([x0 + w, ty + 10]);
      return `<g class="itag ${cls || ''}"><line x1="${p[0]}" y1="${p[1]}" x2="${p[0]}" y2="${r1(ty + 10)}" class="itag-l"/>` +
        `<rect x="${r1(x0)}" y="${r1(ty - 10)}" width="${r1(w)}" height="20" rx="10" class="itag-r"/>` +
        `<text x="${r1(x0 + w / 2)}" y="${r1(ty + 4)}" text-anchor="middle" class="itag-t">${esc(str)}</text></g>`;
    };

    /* Path through world points. */
    self.path = (pts, cls, marker) => `<polyline points="${pts.map((q) => P(q[0], q[1], q[2]).join(',')).join(' ')}" class="${cls}"${marker ? ` marker-end="url(#${marker})"` : ''}/>`;

    self.wrap = (body, pad, cls) => {
      pad = pad || 24;
      const x = b.x0 - pad, y = b.y0 - pad, w = b.x1 - b.x0 + pad * 2, h = b.y1 - b.y0 + pad * 2;
      return `<svg class="iso ${cls || ''}" viewBox="${r1(x)} ${r1(y)} ${r1(w)} ${r1(h)}" role="img">` +
        '<defs>' +
        '<marker id="iarrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="iarrow"/></marker>' +
        '<marker id="iarrow-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="iarrow-ok"/></marker>' +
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
    // the bottom of both faces can sit behind the next node, so labels use the part above it
    s += sc.label(x, y + d, 0.9, w, h - 0.9, o.name, 'left', 't-face', { max: 13 });
    if (o.sub) s += sc.label(x + w, y + d, 0.9, d, h - 0.9, o.sub, 'right', 't-face t-dim', { max: 11 });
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
    const W = 13, D = 12, H = 4.2, G = 3, GR = 6; // the row gap keeps figures in front from covering the names behind
    const cols = Math.max(n <= 3 ? n : n <= 8 ? Math.ceil(n / 2) : 4, 1), rows = Math.max(Math.ceil(n / cols), 1);
    const pw = cols * (W + G) - G + 6, pd = rows * (D + GR) - GR + 7;
    const poolH = 2, baseH = 2.2, zTop = poolH + baseH; // top of the storage-pool slab plus cluster slab
    let s = '';

    if (!n) {
      s += sc.ring(0, 0, 0, 40, 20, 'ighost');
      s += sc.label(0, 13, 0, 40, 6, 'Empty lab: add nodes from the menu', 'top', 't-ghost', { max: 16, align: 'middle' });
      return head(ctx, 'Cluster at a glance', 'An isometric view of the cluster. Add nodes to build it.') + sc.wrap(s, 30);
    }

    // switches behind the cluster, raised, with uplinks to every node
    const swY = { torA: -13, torB: -8 }, swZ = 11, swD = 2.8, swH = 2.4;
    const tor = (id) => lab.switches.find((x) => x.id === id);
    const nodeXY = (i) => { const r = Math.floor(i / cols), c = i % cols; return [3 + c * (W + G), 3.5 + r * (D + GR)]; };
    ['torA', 'torB'].forEach((id, k) => {
      const sw = tor(id); if (!sw) return;
      const y0 = swY[id], down = ctx.fail && ctx.fail.tors.has(id);
      // cables first, so the switch body sits on top of them
      nodes.forEach((nd, i) => {
        const [x] = nodeXY(i), cx = x + (k ? W - 2.5 : 2.5);
        s += sc.path([[cx, nodeXY(i)[1], zTop + 1.6], [cx, y0 + swD / 2, zTop + 1.6], [cx, y0 + swD / 2, swZ]], 'icable c-' + (k ? 'b' : 'a') + (down ? ' is-down' : ''));
      });
      s += `<g class="iobj" data-type="switch" data-id="${id}">` + sc.box(1, y0, swZ, pw - 2, swD, swH, 'm-switch' + (down ? ' is-down' : '')) +
        sc.label(1, y0 + swD, swZ + 0.2, pw - 2, swH - 0.2, sw.name, 'left', 't-face t-inv', { max: 12 }) + '</g>';
    });

    // storage pool slab under the cluster slab: the pool spans every node
    const ctrs = lab.storage.containers.length + ' container' + (lab.storage.containers.length === 1 ? '' : 's');
    const ext = ctx.ext && ctx.ext(); // external storage: the slab is the array instead of the storage pool
    s += (ext ? '<g class="iobj" data-type="extstore" data-id="ext">' : '<g class="iobj" data-type="pool" data-id="pool">') + sc.box(-0.6, -0.6, 0, pw + 1.2, pd + 1.2, poolH, 'm-pool') +
      sc.label(-0.6, pd + 0.6, 0, pw + 1.2, poolH, ext ? ['External storage: ' + ext.name + ', ' + ext.label + ', ' + ext.protocol, 'External storage: ' + ext.name, ext.name]
        : ['Storage pool: ' + lab.storage.poolName + ', ' + ctrs, 'Storage pool: ' + lab.storage.poolName, lab.storage.poolName], 'left', 't-face t-inv') + '</g>';
    s += `<g class="iobj" data-type="cluster" data-id="cluster">` + sc.box(0, 0, poolH, pw, pd, baseH, 'm-base') +
      sc.label(0, pd, poolH, pw, baseH, [lab.cluster.name + ' cluster, ' + lab.cluster.hypervisor + ', RF' + lab.cluster.rf, lab.cluster.name + ', RF' + lab.cluster.rf, lab.cluster.name], 'left', 't-face') + '</g>';

    // nodes back to front so nearer blocks cover farther ones
    const order = nodes.map((nd, i) => i).sort((a, b) => { const pa = nodeXY(a), pb = nodeXY(b); return (pa[0] + pa[1]) - (pb[0] + pb[1]); });
    const drives = ext ? 0 : ctx.nodeDrives();
    order.forEach((i) => {
      const nd = nodes[i], [x, y] = nodeXY(i), down = ctx.fail && ctx.fail.nodes.has(nd.id);
      sc.lift = zTop;
      s += nodeBlock(sc, { x, y, w: W, d: D, h: H, name: nd.name, sub: nd.hostIp, drives, down, attr: ` data-type="node" data-id="${esc(nd.id)}"` });
      // CVM figure
      const cvmDown = down || (ctx.fail && ctx.fail.cvms.has(nd.id));
      s += `<g class="iobj" data-type="cvm" data-id="${esc(nd.id)}">` + sc.pawn(x + 2.6, y + 6.2, H, 'm-cvm' + (cvmDown ? ' is-down' : ''), 'CVM', 1.1) + '</g>';
      // VM figures: up to 4, or 3 and a figure that counts the rest
      const vms = ctx.vmsOn(nd.id).slice();
      if (ctx.pcOn(nd.id)) vms.unshift({ id: 'pc', name: 'PC', pc: true });
      const shown = vms.length > 4 ? 3 : vms.length;
      const spot = (j) => [x + 6.9 + (j % 2) * 3.7, y + 2.3 + Math.floor(j / 2) * 4.2];
      vms.slice(0, shown).forEach((v, j) => {
        const q = spot(j);
        s += `<g class="iobj" data-type="${v.pc ? 'pc' : 'vm'}" data-id="${esc(v.id)}"><title>${esc(v.name)}</title>` + sc.pawn(q[0], q[1], H, v.pc ? 'm-pcvm' : 'm-vm', v.pc ? 'PC' : 'VM') + '</g>';
      });
      if (vms.length > shown) {
        const q = spot(3);
        s += `<g><title>${esc(vms.slice(shown).map((v) => v.name).join(', '))}</title>` + sc.pawn(q[0], q[1], H, 'm-vm', '+' + (vms.length - shown)) + '</g>';
      }
      sc.lift = 0;
    });

    // Prism Central island and directory to the right
    const px = pw + 15, py = Math.max(pd / 2 - 9, 0);
    if (ctx.pcUp()) {
      s += sc.path([[pw, py + 7, 2.5], [px, py + 7, 2.5]], 'ilink');
      s += sc.box(px, py, 0, 16, 18, 1.5, 'm-base');
      s += `<g class="iobj" data-type="pc" data-id="pc">` + sc.box(px + 3, py + 4, 1.5, 10, 10, 8, 'm-pc') +
        sc.box(px + 2.5, py + 3.5, 9.5, 11, 11, 1.6, 'm-pccap') +
        sc.label(px + 2.5, py + 11, 11.1, 11, 4, lab.pc.name || 'Prism Central', 'top', 't-face', { max: 14, align: 'middle' }) +
        sc.label(px + 3, py + 14, 5, 10, 2.4, 'Prism', 'left', 't-face t-inv', { max: 13 }) + sc.label(px + 3, py + 14, 2.8, 10, 2.4, 'Central', 'left', 't-face t-inv', { max: 13 }) +
        sc.label(px + 13, py + 14, 5, 10, 2.4, 'PC VM', 'right', 't-face t-inv', { max: 13 }) + sc.label(px + 13, py + 14, 2.8, 10, 2.4, lab.pc.ip, 'right', 't-face t-inv') + '</g>';
      s += sc.path([[px + 8, py + 24, 1.5], [px + 8, py + 18, 1.5]], 'ilink ok');
      s += `<g class="iobj" data-type="service" data-id="directory">` + sc.box(px + 5.5, py + 24, 0, 5, 4, 3.4, 'm-ad') +
        sc.label(px + 5.5, py + 28, 0, 5, 3.4, 'AD', 'left', 't-face', { max: 13, align: 'middle' }) + '</g>';
    } else {
      s += sc.ring(px, py, 0, 16, 18, 'ighost');
      s += sc.label(px, py + 9, 0, 16, 3, 'Prism Central', 'top', 't-ghost', { max: 13, align: 'middle' });
      s += sc.label(px, py + 12, 0, 16, 3, 'not deployed', 'top', 't-ghost', { max: 13, align: 'middle' });
    }

    const legend = '<div class="ilegend"><span><i class="lg-cvm"></i>CVM</span><span><i class="lg-vm"></i>VM</span><span><i class="lg-pc"></i>Prism Central VM</span>' + (ext ? '' : '<span><i class="lg-drive"></i>Data drive</span>') + '<span><i class="lg-a"></i>TOR-A uplink</span><span><i class="lg-b"></i>TOR-B uplink</span>' +
      `<span>Uplink bond: ${esc(lab.network.bondMode)}</span>` +
      (ctx.pcUp() ? '<span><i class="lg-link"></i>Prism Central to cluster, HTTPS 9440</span>' +
        `<span><i class="lg-link ok"></i>${(lab.services.directoryTarget || 'Prism Central only') === 'Prism Central only' ? 'Directory: Prism Central only' : 'Directory: PE and PC'}</span>` : '') + '</div>';
    return head(ctx, 'Cluster at a glance', 'An isometric picture of the whole lab: nodes on ' + (ext ? 'external storage' : 'a shared storage pool') + ', uplinks to both top-of-rack switches, and Prism Central managing the cluster. Click any object to edit it.') +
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
    const sc = Scene(9);
    const W = 15.6, D = 12, H = 4.2, G = 3;
    const rf = Math.max(2, Math.min(3, Number(lab.cluster.rf) || 2));
    const count = rf === 3 ? 5 : 3;
    const names = Array.from({ length: count }, (_, i) => (nodes[i] && nodes[i].name) || 'NTX-N' + (i + 1));
    const nx = (i) => i * (W + G);
    const pw = count * (W + G) - G;
    let s = '';
    const z0 = 2;
    s += sc.box(-2, -2, 0, pw + 4, D + 4, z0, 'm-base');
    s += sc.label(-2, D + 2, 0, pw + 4, z0, 'Distributed storage fabric, RF' + rf, 'left', 't-face');

    /* Layout on top of each node: CVM at the back and VM at the front on the left, OpLog and extent store tiles on the right.
       The lanes between them are kept free for the flow arrows, so no arrow runs over a label. */
    const TX = 8.2, TW = 7, TD = 3.6, opY = 1, exY = 7.4, low = 0.5, high = 1.7;
    const cvmAt = [2.6, 2.8], vmPos = [2.6, 8.8];
    const replicas = rf === 3 ? [1, 2] : [1];
    const copyOf = (i) => (i === 0 ? 1 : replicas.indexOf(i) + 2);
    const vmName = (lab.vms[0] && lab.vms[0].name) || 'VM-01';
    const vmAt = step === 5 ? 1 : 0; // restarted on node 2 in the last step
    sc.lift = z0;
    names.forEach((nm, i) => {
      s += nodeBlock(sc, { x: nx(i), y: 0, w: W, d: D, h: H, name: nm, drives: 0, down: step === 5 && i === 0 });
      const has = i === 0 || replicas.includes(i);
      const opOn = (step >= 2 && i === 0) || (step >= 3 && has);
      const exOn = step >= 5 && has;
      const tile = (y, mat, name, on, up) => {
        const h = up ? high : low, x = nx(i) + TX;
        return sc.box(x, y, H, TW, TD, h, mat + (on ? ' hl' : '')) + sc.label(x, y + TD, H + h, TW, TD, name, 'top', 't-face', { max: 13, align: 'middle' }) +
          (up ? sc.label(x, y + TD, H, TW, h, 'Copy ' + copyOf(i), 'left', 't-face', { align: 'middle' }) : '');
      };
      s += tile(opY, 'm-oplog' + (step === 5 ? ' dim' : ''), 'OpLog', opOn, opOn && step < 5);
      s += tile(exY, 'm-extent', 'Extent', exOn, exOn);
      const cvmHl = (i === 0 && step >= 1 && step <= 4) || (has && (step === 3 || step === 4));
      s += sc.pawn(nx(i) + cvmAt[0], cvmAt[1], H, 'm-cvm' + (cvmHl ? ' hl' : '') + (step === 5 && i === 0 ? ' is-down' : ''), 'CVM', 1.1);
      if (i === vmAt) s += sc.pawn(nx(i) + vmPos[0], vmPos[1], H, 'm-vm' + (step === 0 ? ' hl' : ''), 'VM', 1.1);
    });

    // flows: short hops run on top of the node, node to node traffic goes over the back
    const zf = H + 0.1, headZ = H + 3.6;
    const toCvm = [[vmPos[0], vmPos[1] - 1.9, zf], [cvmAt[0], cvmAt[1] + 1.9, zf]];
    const toOplog = (i) => sc.path([[nx(i) + cvmAt[0] + 1.9, cvmAt[1], zf], [nx(i) + TX - 2.1, cvmAt[1], zf]], 'iflow', 'iarrow');
    const hop = (a, b, j) => { const z = headZ + 2.4 + j * 2.4; return [[a, headZ], [a, z], [b, z], [b, headZ]].map((q) => [nx(q[0]) + cvmAt[0], cvmAt[1], q[1]]); };
    const vmHead = H + 3.4;
    if (step === 0) s += sc.tag(nx(0) + vmPos[0], vmPos[1], vmHead, 'write(' + vmName + ')', 'hl', 62, -1);
    if (step === 1) s += sc.path(toCvm, 'iflow', 'iarrow');
    if (step === 2) s += toOplog(0);
    if (step === 3) replicas.forEach((r, j) => { s += sc.path(hop(0, r, j), 'iflow', 'iarrow') + toOplog(r); });
    if (step === 4) {
      replicas.forEach((r, j) => { s += sc.path(hop(r, 0, j), 'iflow ok', 'iarrow-ok'); });
      s += sc.path(toCvm.slice().reverse(), 'iflow ok', 'iarrow-ok');
      s += sc.tag(nx(0) + vmPos[0], vmPos[1], vmHead, 'Write complete', 'ok', 62, -1);
    }
    if (step === 5) {
      [0].concat(replicas).forEach((i) => { const cx = nx(i) + TX + TW / 2; s += sc.path([[cx, opY + TD + 0.2, H + low], [cx, exY - 0.5, H + high]], 'iflow', 'iarrow'); });
      s += sc.tag(nx(0) + cvmAt[0], cvmAt[1], headZ, names[0] + ' fails', 'bad', 34, -1);
      s += sc.tag(nx(1) + vmPos[0], vmPos[1], vmHead, 'VM restarted by HA', 'ok', 96, 1);
    }
    sc.lift = 0;
    return { svg: sc.wrap(s, 22), names, rf, vmName };
  }

  function tourView(ctx) {
    const T = TOURS[tour.id], n = T.steps.length, i = Math.min(tour.step, n - 1), st = T.steps[i];
    if (ctx.lab.nodes.length && ctx.lab.nodes.length < 3) return head(ctx, T.title, 'This tutorial needs a cluster of at least 3 nodes. Add nodes or load a completed example.');
    if (ctx.ext && ctx.ext()) return head(ctx, T.title, 'This tutorial covers clusters that store data on their own drives. This lab uses external storage, so the array protects the data. Switch the lab to HCI storage or load a completed example to follow the write path.');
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
