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

    /* Flat panel on a front-left face: (x, z) is its bottom-left corner. */
    self.tile = (x, y, z, w, h, cls) => poly([P(x, y, z + h), P(x + w, y, z + h), P(x + w, y, z), P(x, y, z)], 'm-tile ' + cls);
    self.poly = (pts, cls) => poly(pts.map((p) => P(p[0], p[1], p[2])), cls);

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

    /* A title with values under it, stacked on a front-left face. */
    self.stack = (x, y, z, w, h, title, vals, cls) => {
      const row = h / (vals.length + 1.2);
      return self.label(x, y, z + row * vals.length, w, row * 1.2, title, 'left', 't-face ' + (cls || ''), { max: 13 }) +
        vals.map((t, i) => self.label(x, y, z + row * (vals.length - 1 - i), w, row, t, 'left', 't-face ' + (cls || 't-dim'), { max: 11 })).join('');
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

  /* ---------- shared markup ---------- */
  // a clickable object, outlined while its editor is open
  const objOf = (ctx) => (type, id, body) => `<g class="iobj${ctx.sel && ctx.sel.type === type && ctx.sel.id === id ? ' sel' : ''}" data-type="${type}" data-id="${esc(id)}">${body}</g>`;
  const lg = (k, t) => `<span><i class="lg-line ${k}"></i>${t}</span>`;
  // cards under a drawing hold the full values, never shortened
  const row = (k, v, ref) => `<div class="mrow${ref ? ' obj' : ''}"${ref ? ` data-type="${ref[0]}" data-id="${esc(ref[1])}"` : ''}><dt>${esc(k)}</dt><dd>${esc(v == null || v === '' ? 'Not set' : v)}</dd></div>`;
  const card = (title, body, attr) => `<div class="card mcard${attr ? ' obj' : ''}"${attr || ''}><h3>${esc(title)}</h3><dl>${body}</dl></div>`;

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

  /* ---------- management scene ---------- */
  /* Services behind, Prism Element and Prism Central on their own platforms, out-of-band and updates in front.
     Links run on the floor in separate lanes. The same data is listed in full in the cards under the drawing. */
  function management(ctx) {
    const lab = ctx.lab, sv = lab.services, nodes = lab.nodes, pc = lab.pc, up = ctx.pcUp();
    const dirBoth = sv.directoryTarget === 'Prism Central and Prism Element';
    const sc = Scene(9);
    const obj = objOf(ctx);
    // a value on up to three lines: list items one per line, "name (detail)" split before the detail
    const lines = (v) => {
      const list = [].concat(v || []).map(String).filter(Boolean);
      if (list.length > 3) return [list[0], list[1], '+' + (list.length - 2) + ' more'];
      if (list.length > 1) return list;
      const m = (list[0] || 'Not set').match(/^(.+?) \((.+)\)$/);
      return m ? [m[1], m[2]] : [list[0] || 'Not set'];
    };
    const BW = 12.5, BG = 2.5, BD = 4, BH = 7.4, PH = 4.8, CELL = 6;
    const cols = nodes.length <= 4 ? Math.max(nodes.length, 1) : Math.ceil(Math.sqrt(nodes.length * 1.8)), rows = Math.max(Math.ceil(nodes.length / cols), 1);
    const peW = Math.max(BW * 2 + BG, cols * CELL + 2), D = Math.max(13, rows * CELL + 2);
    const shift = peW - (BW * 2 + BG);
    const sx = (i) => i * (BW + BG) + (i > 1 ? shift : 0), mid = (i) => sx(i) + BW / 2;
    const pcX = sx(3) - 2, pcW = sx(4) + BW - pcX;
    const sFront = -14, laneShared = -7.5, laneDir = -10.6, frontY = D + 9;
    let s = '';

    // floor links, drawn first so the platforms cover their ends
    const line = (pts, cls) => sc.path(pts.map((p) => [p[0], p[1], 0]), 'mlink ' + cls);
    [0, 1].forEach((i) => { s += line([[mid(i), sFront], [mid(i), 0]], 'k-core'); });
    if (up) {
      s += line([[mid(0), laneShared], [pcX + 2.4, laneShared], [pcX + 2.4, 0]], 'k-core');
      s += line([[mid(2), sFront], [mid(2), laneDir], [pcX + 5.2, laneDir], [pcX + 5.2, 0]], 'k-dir');
      [3, 4].forEach((i) => { s += line([[mid(i) + 1.5, sFront], [mid(i) + 1.5, 0]], 'k-out'); });
      s += line([[peW, D / 2], [pcX, D / 2]], 'k-reg');
    }
    if (dirBoth) s += line([[mid(2), sFront], [mid(2), laneDir], [peW - 3, laneDir], [peW - 3, 0]], 'k-dir');

    // services
    [['dns', 'DNS', sv.dns], ['ntp', 'NTP', sv.ntp], ['directory', 'Directory', sv.directory], ['smtp', 'SMTP', sv.smtp], ['syslog', 'Syslog', sv.syslog]].forEach((v, i) => {
      s += obj('service', v[0], sc.box(sx(i), sFront - BD, 0, BW, BD, BH, 'm-svc') + sc.stack(sx(i), sFront, 0, BW, BH, v[1], lines(v[2])));
    });

    // Prism Element: the cluster platform with one CVM per node
    s += obj('cluster', 'cluster', sc.box(0, 0, 0, peW, D, PH, 'm-base') + sc.stack(0, D, 0, peW, PH, ['Prism Element: ' + lab.cluster.name, lab.cluster.name], [['Cluster virtual IP ' + lab.cluster.vip, lab.cluster.vip]]));
    sc.lift = PH;
    const x0 = (peW - cols * CELL) / 2, y0 = (D - rows * CELL) / 2;
    nodes.map((nd, i) => i).sort((a, b) => (a % cols + Math.floor(a / cols)) - (b % cols + Math.floor(b / cols))).forEach((i) => {
      const nd = nodes[i], down = ctx.fail && (ctx.fail.nodes.has(nd.id) || ctx.fail.cvms.has(nd.id));
      s += obj('cvm', nd.id, `<title>CVM on ${esc(nd.name)}</title>` + sc.pawn(x0 + (i % cols + 0.5) * CELL, y0 + (Math.floor(i / cols) + 0.5) * CELL + 0.8, 0, 'm-cvm' + (down ? ' is-down' : ''), 'CVM' + (i + 1)));
    });
    if (!nodes.length) s += sc.label(0, D / 2 + 1.5, 0, peW, 3, 'No nodes yet', 'top', 't-ghost', { max: 13, align: 'middle' });
    sc.lift = 0;

    // Prism Central: one VM, or three for scale-out
    if (up) {
      const hosts = ctx.pcHosts().map((h) => (nodes.find((nd) => nd.id === h) || {}).name || 'unassigned'), scale = ctx.pcScale(), n = scale ? 3 : 1;
      const ip = scale ? pc.vip : pc.ip, cw = scale ? 7.6 : 13, gap = (pcW - n * cw) / (n + 1);
      let g = sc.box(pcX, 0, 0, pcW, D, PH, 'm-pccap') + sc.stack(pcX, D, 0, pcW, PH, ['Prism Central: ' + pc.name, pc.name], [[(scale ? 'Virtual IP ' : 'IP ') + ip, ip]], 't-on');
      sc.lift = PH;
      for (let i = 0; i < n; i++) {
        const x = pcX + gap + i * (cw + gap), y = (D - 8) / 2;
        g += sc.box(x, y, 0, cw, 8, 4.6, 'm-pc') + sc.label(x, y + 8, 0, cw, 4.6, n > 1 ? 'PC ' + (i + 1) : 'PC VM', 'left', 't-face t-inv', { max: 13, align: 'middle' }) +
          sc.label(x, y + 6, 4.6, cw, 4, hosts[i], 'top', 't-face t-on', { align: 'middle' });
      }
      sc.lift = 0;
      s += obj('pc', 'pc', g);
    } else {
      s += '<g class="iobj" data-act="deployPc">' + sc.ring(pcX, 0, 0, pcW, D, 'ighost') +
        sc.label(pcX, D / 2, 0, pcW, 3, 'Prism Central not deployed', 'top', 't-ghost', { max: 14, align: 'middle' }) +
        sc.label(pcX, D / 2 + 3, 0, pcW, 3, 'Click to deploy it on this cluster', 'top', 't-ghost', { align: 'middle' }) + '</g>';
    }

    // front row: out-of-band network, updates and proxy
    const fw = (pcW - BG) / 2;
    s += line([[peW / 2, D], [peW / 2, frontY]], 'k-oob');
    if (up) [0, 1].forEach((i) => { const x = pcX + fw / 2 + i * (fw + BG); s += line([[x, D], [x, frontY]], 'k-out'); });
    s += obj('netcfg', 'ipmi', sc.box(0, frontY, 0, peW, BD, PH, 'm-oob') + sc.stack(0, frontY + BD, 0, peW, PH, ['Out-of-band: IPMI on VLAN ' + lab.network.ipmiVlan, 'IPMI on VLAN ' + lab.network.ipmiVlan], [['BMC consoles used by Foundation and for recovery', 'BMC consoles for Foundation and recovery', 'BMC consoles']], 't-on'));
    [['lcmSource', 'LCM updates', sv.lcmSource], ['proxy', 'HTTP proxy', sv.proxy]].forEach((v, i) => {
      const x = pcX + i * (fw + BG);
      s += obj('service', v[0], sc.box(x, frontY, 0, fw, BD, BH, 'm-svc') + sc.stack(x, frontY + BD, 0, fw, BH, v[1], lines(v[2])));
    });

    const legend = '<div class="ilegend">' + lg('k-core', up ? 'DNS and NTP, used by both' : 'DNS and NTP') +
      (up || dirBoth ? lg('k-dir', 'Active Directory sign-in' + (dirBoth ? ', both' : ', Prism Central only')) : '') +
      (up ? lg('k-reg', 'Cluster registered to Prism Central, TCP 9440') + lg('k-out', 'Email, logs and updates') : '') + lg('k-oob', 'Out-of-band') + '</div>';

    // the full values, never shortened
    const c = lab.cluster, list = (v) => [].concat(v || []).join(', ');
    const cards = '<div class="mcards">' +
      card('Prism Element: ' + c.name, row('Cluster virtual IP', c.vip) + row('Data services IP (iSCSI)', c.dsip) + row('Software', c.aos) + row('Redundancy factor', 'RF' + c.rf + ' (FT' + ctx.ft() + ')') +
        row('Sign-in', c.peAuth !== 'Directory users allowed' ? 'Local admin only' : 'Local + directory users'), ' data-type="cluster" data-id="cluster"') +
      (up ? card('Prism Central: ' + pc.name, row('Deployment', (ctx.pcScale() ? 'Scale-out, 3 VMs' : 'Single VM') + ', ' + pc.size) + row(ctx.pcScale() ? 'Virtual IP' : 'IP', ctx.pcScale() ? pc.vip : pc.ip) + row('FQDN', pc.fqdn) +
        row('Runs on', ctx.pcHosts().map((h) => (nodes.find((nd) => nd.id === h) || {}).name || 'unassigned').join(', ')) +
        row(ctx.pcScale() ? 'Size per VM' : 'Size', pc.vcpu + ' vCPU, ' + pc.ramGB + ' GB memory, ' + pc.diskGB + ' GB disk') + row('Directory sign-in', 'Active Directory'), ' data-type="pc" data-id="pc"') : '') +
      card('Infrastructure services', row('DNS', list(sv.dns), ['service', 'dns']) + row('NTP', list(sv.ntp), ['service', 'ntp']) + row('Directory', sv.directory, ['service', 'directory']) + row('SMTP', sv.smtp, ['service', 'smtp']) +
        row('Syslog', sv.syslog, ['service', 'syslog']) + row('LCM updates', sv.lcmSource, ['service', 'lcmSource']) + row('HTTP proxy', sv.proxy, ['service', 'proxy'])) + '</div>';

    return head(ctx, 'Management view', `Prism Element runs inside the cluster on the CVMs and manages one cluster. Prism Central is a separate VM that registers one or more clusters for central management, LCM, reporting, categories, policies and add-on services. ${dirBoth ? 'Active Directory is connected to both Prism Central and Prism Element.' : 'Active Directory is connected only to Prism Central, so directory users sign in there and Prism Element keeps only its local admin account.'} Both depend on DNS and NTP being correct before cluster creation. Click any object to edit it.`) +
      `<div class="iso-wrap">${sc.wrap(s, 26)}</div>` + legend + cards;
  }

  /* ---------- storage scene ---------- */
  /* HCI: nodes and containers share one slab, the storage pool. External storage: a compute cluster behind,
     the array in front with its controllers and the containers on it, joined by the storage networks. */
  function storage(ctx) {
    const lab = ctx.lab, nodes = lab.nodes, n = nodes.length, ctrs = lab.storage.containers, ext = ctx.extInfo && ctx.extInfo();
    const sc = Scene(9), obj = objOf(ctx);
    const W = 13, D = 12, G = ext ? 5 : 3, GR = 6, H = ext ? 5.4 : 4.2, SLAB = 2.4; // gaps keep the figures and blocks in front off the labels behind
    const cols = n <= 3 ? Math.max(n, 1) : n <= 8 ? Math.ceil(n / 2) : Math.ceil(Math.sqrt(n * 1.2)), rows = Math.max(Math.ceil(n / cols), 1);
    const nodesW = cols * (W + G) - G, pw = Math.max(nodesW + 6, 42), nodesD = rows * (D + GR) - GR;
    let s = '';

    const features = (c) => [c.compression && 'compression', c.dedup && 'dedup', c.ecx && 'EC-X'].filter(Boolean).join(', ') || 'no data reduction';
    const where = (c) => (ext.vendor === 'ontap' ? c.path || ext.exportPaths[0] || 'Path not set' : 'on ' + ext.name);
    // containers in rows from yStart; past the limit the last block counts the rest (all are in the card below)
    const CD = 5, CH = 6, LIMIT = 8, per = Math.max(1, Math.floor((pw - 2) / 20)), cw = Math.min(26, (pw - 4 - (per - 1) * 2) / per);
    const shown = ctrs.length > LIMIT ? LIMIT - 1 : ctrs.length, blocks = shown + (ctrs.length > shown ? 1 : 0), cRows = Math.ceil(blocks / per);
    const ctrDepth = cRows ? cRows * (CD + 6.5) - 6.5 : 0;
    const drawCtrs = (yStart) => {
      let g = '';
      for (let i = 0; i < blocks; i++) {
        const x = 2 + (i % per) * (cw + 2), y = yStart + Math.floor(i / per) * (CD + 6.5), c = ctrs[i];
        const box = sc.box(x, y, 0, cw, CD, CH, 'm-ctr');
        g += i < shown ? obj('container', c.id, `<title>${esc(c.name)}</title>` + box + sc.stack(x, y + CD, 0, cw, CH, c.name, ext ? [where(c)] : ['RF' + c.rf, features(c)], 't-on'))
          : '<g>' + box + sc.stack(x, y + CD, 0, cw, CH, '+' + (ctrs.length - shown) + ' containers', ['Listed below'], 't-on') + '</g>';
      }
      return g;
    };
    const drawNodes = (yStart) => {
      let g = '';
      const at = (i) => [(pw - nodesW) / 2 + (i % cols) * (W + G), yStart + Math.floor(i / cols) * (D + GR)];
      nodes.map((nd, i) => i).sort((a, b) => { const p = at(a), q = at(b); return (p[0] + p[1]) - (q[0] + q[1]); }).forEach((i) => {
        const nd = nodes[i], [x, y] = at(i), nodeDown = ctx.fail.nodes.has(nd.id), down = nodeDown || ctx.fail.cvms.has(nd.id);
        let b = nodeBlock(sc, { x, y, w: W, d: D, h: H, name: nd.name, sub: ext ? '' : ctx.fmt(ctx.nodeRawTB()) + ' TB raw', drives: 0, down: nodeDown });
        if (ext) {
          const ips = ctx.nodeStorIps(i), rh = (H - 0.9) / ips.length;
          ips.forEach((ip, k) => { b += sc.label(x + W, y + D, 0.9 + rh * (ips.length - 1 - k), D, rh, ip, 'right', 't-face t-dim'); });
          b += sc.label(x, y + D - 0.6, H, W, 3, 'Boot device only', 'top', 't-face t-dim', { align: 'middle' });
        } else {
          const total = ctx.nodeDrives(), dw = (W - 1.6) / 6;
          for (let d = 0; d < Math.min(total, 12); d++) {
            const bad = nodeDown || ctx.fail.disk === nd.id + ':' + d;
            b += sc.box(x + 0.8 + (d % 6) * dw + 0.15, y + 7 + Math.floor(d / 6) * 2.4, H, dw - 0.3, 1.8, 0.4, 'm-drive' + (bad ? ' is-down' : ''));
          }
          if (total > 12) b += sc.label(x + 5.6, y + 5.6, H, W - 5.6, 3, '+' + (total - 12) + ' drives', 'top', 't-face t-dim', { align: 'middle' });
        }
        g += obj('node', nd.id, b) + obj('cvm', nd.id, `<title>CVM on ${esc(nd.name)}</title>` + sc.pawn(x + 3, y + 3.6, H, 'm-cvm' + (down ? ' is-down' : ''), 'CVM', 1.1));
      });
      if (!n) g += sc.label(0, yStart + D / 2 + 2, 0, pw, 4, 'No nodes yet', 'top', 't-ghost', { max: 14, align: 'middle' });
      return g;
    };

    let legend, cards;
    if (!ext) {
      const cy = 3 + nodesD + 6.5, pd = blocks ? cy + ctrDepth + 2.5 : nodesD + 6, drives = n * ctx.nodeDrives();
      const cap = `${ctx.fmt(n * ctx.nodeRawTB())} TB raw, ${drives} drives`;
      s += obj('pool', 'pool', sc.box(0, 0, 0, pw, pd, SLAB, 'm-pool') +
        sc.label(0, pd, 0, pw, SLAB, ['Storage pool: ' + lab.storage.poolName + ', ' + cap, 'Storage pool: ' + lab.storage.poolName, lab.storage.poolName], 'left', 't-face t-inv', { max: 13 }));
      sc.lift = SLAB;
      s += drawNodes(3) + drawCtrs(cy);
      sc.lift = 0;
      legend = '<span><i class="lg-pool"></i>Storage pool, all data drives together</span><span><i class="lg-ctr"></i>Storage container</span><span><i class="lg-drive"></i>Data drive</span><span><i class="lg-cvm"></i>CVM (Stargate)</span>';
      cards = card('Storage containers', ctrs.map((c) => row(c.name, 'RF' + c.rf + ', ' + features(c), ['container', c.id])).join('') || row('None', 'Add a container')) +
        card('Storage pool: ' + lab.storage.poolName, row('Raw capacity', ctx.fmt(n * ctx.nodeRawTB()) + ' TB') + row('Data drives', drives + ' (' + ctx.nodeDrives() + ' per node)') + row('Raw per node', ctx.fmt(ctx.nodeRawTB()) + ' TB'), ' data-type="pool" data-id="pool"');
    } else {
      const a = ext.array, np = a.parts.length, ph = 6.6, pd = nodesD + 5, ay = pd + 13, partW = (pw - 4 - (np - 1) * 2) / np;
      const cy = ay + 2 + CD + 7.5, ad = (blocks ? cy + ctrDepth : ay + 2 + CD) + 2.5 - ay, two = ext.nets.length > 1;
      ext.nets.forEach((net, k) => {
        const x = pw * (two ? 0.3 + 0.4 * k : 0.5);
        s += sc.path([[x, pd, 0], [x, ay, 0]], 'mlink k-san' + (k ? 'b' : 'a'));
      });
      s += obj('cluster', 'cluster', sc.box(0, 0, 0, pw, pd, SLAB, 'm-base') + sc.label(0, pd, 0, pw, SLAB, ['Compute cluster: ' + lab.cluster.name + ', no VM data on the nodes', 'Compute cluster: ' + lab.cluster.name, lab.cluster.name], 'left', 't-face', { max: 13 }));
      sc.lift = SLAB; s += drawNodes(2.5); sc.lift = 0;
      s += obj('extstore', 'ext', sc.box(0, ay, 0, pw, ad, SLAB, 'm-pool') +
        sc.label(0, ay + ad, 0, pw, SLAB, ['External storage: ' + ext.name + ', ' + ext.label + ', ' + ext.protocol, 'External storage: ' + ext.name, ext.name], 'left', 't-face t-inv', { max: 13 }));
      sc.lift = SLAB;
      a.parts.forEach((p, k) => {
        const x = 2 + k * (partW + 2), vals = p[1].map((t) => String(t).replace(/\s+/g, ' ')).filter(Boolean);
        s += obj('extstore', 'ext', sc.box(x, ay + 2, 0, partW, CD, ph, 'm-switch') + sc.stack(x, ay + 2 + CD, 0, partW, ph, p[0], vals.length > 3 ? vals.slice(0, 2).concat('+' + (vals.length - 2) + ' more') : vals, 't-inv'));
      });
      s += drawCtrs(cy);
      sc.lift = 0;
      legend = ext.nets.map((net, k) => lg('k-san' + (k ? 'b' : 'a'), esc('Storage VLAN ' + net.vlan + ', ' + net.subnet))).join('') + `<span>MTU ${esc(ext.mtu)}, not routed</span><span><i class="lg-ctr"></i>Storage container</span>`;
      cards = card('Storage containers', ctrs.map((c) => row(c.name, where(c), ['container', c.id])).join('') || row('None', 'Add a container')) +
        card(a.title, a.parts.map((p) => row(p[0], p[1].map((t) => String(t).replace(/\s+/g, ' ')).join(', '))).join('') + row('Notes', a.foot), ' data-type="extstore" data-id="ext"') +
        card('Node storage addresses', nodes.map((nd, i) => row(nd.name, ctx.nodeStorIps(i).join(', '), ['node', nd.id])).join('') || row('None', 'Add nodes'));
    }
    return `<div class="iso-wrap">${sc.wrap(s, 26)}</div><div class="ilegend">${legend}</div><div class="mcards">${cards}</div>`;
  }

  /* ---------- network and failure scenes ---------- */
  /* Physical switches on a platform behind, the virtual switch as a slab that every host stands on, subnets at the front.
     Every cable has its own lane, so no two cables run over each other.
     With fx (the failure scene) the slab is the storage, hosts show their drives and state, and each host has one cable per switch. */
  function hostScene(ctx, fx) {
    const lab = ctx.lab, nw = lab.network, two = !fx && nw.layout === '2x2';
    const sc = Scene(9), obj = objOf(ctx), ports = fx ? ctx.ports.slice(0, 2) : ctx.ports, vsName = (v) => String(v).split(' ')[0];
    const vs0 = vsName(nw.virtualSwitch), vs1 = vsName(nw.vmSwitch || 'vs1');
    const SLAB = 2.4, zTop = two ? SLAB * 2 : SLAB; // switches and hosts share one floor height, so cables stay flat
    // a failed host is always drawn, also in a lab with more hosts than fit
    const hit = (nd) => ctx.fail.nodes.has(nd.id) || ctx.fail.cvms.has(nd.id) || (ctx.fail.disk || '').split(':')[0] === nd.id;
    const nodes = fx ? lab.nodes.filter(hit).concat(lab.nodes.filter((nd) => !hit(nd))) : lab.nodes, n = nodes.length;
    const W = 13, D = 12, H = 5, GR = 6.5, MAX = 8;
    // past the limit the last block counts the remaining hosts (all are in the table below)
    const shown = n > MAX ? MAX - 1 : n, blocks = shown + (n > shown ? 1 : 0);
    if (fx) { const seen = nodes.slice(0, shown); nodes.splice(0, shown, ...lab.nodes.filter((nd) => seen.includes(nd))); }
    const cols = blocks <= 3 ? Math.max(blocks, 1) : blocks <= 4 ? 4 : Math.ceil(blocks / 2), rows = Math.max(Math.ceil(blocks / cols), 1);
    const G = rows > 1 ? 9 : 5; // with two rows, the cables of the front row run between the hosts of the back row
    const nodesW = cols * (W + G) - (rows > 1 ? 4 : G), nodesD = rows * (D + GR) - GR, pw = Math.max(nodesW + 6, 48);
    const at = (i) => [(pw - nodesW) / 2 + (i % cols) * (W + G), 3 + Math.floor(i / cols) * (D + GR)];
    let s = '';

    // subnets
    const nets = fx ? [] : [{ type: 'netcfg', id: 'mgmt', name: 'Management', vlan: 'VLAN ' + nw.mgmtVlan + (nw.mgmtTagging === 'Tagged' ? ', tagged' : ', untagged'), subnet: nw.mgmtSubnet, vs: vs0 }]
      .concat(nw.vmNetworks.map((v) => ({ type: 'vmnet', id: v.id, name: v.name, vlan: ctx.vlanText(v), subnet: v.subnet, vs: two && v.vs !== 'vs0' ? vs1 : vs0 })));
    const ND = 5, NH = 6.4, per = Math.max(1, Math.floor((pw - 2) / 18)), nWid = Math.min(26, (pw - 4 - (per - 1) * 2) / per);
    const nShown = nets.length > MAX ? MAX - 1 : nets.length, nBlocks = nShown + (nets.length > nShown ? 1 : 0), nRows = Math.ceil(nBlocks / per);
    const ny = 3 + nodesD + 6.5, pd = fx ? nodesD + 6 : ny + nRows * (ND + 6.5) - 6.5 + 2.5;

    // physical switches: TOR-A, TOR-B and out-of-band, one cable per host port
    const down = (id) => ctx.fail.tors.has(id), swG = 5, kinds = fx ? ['torA', 'torB'] : ['torA', 'torB', 'oob'], swW = (pw - 4 - swG * (kinds.length - 1)) / kinds.length, SD = 5, SH = 5.4;
    const swX = (id) => 2 + kinds.indexOf(id) * (swW + swG);
    const cables = [];
    for (let i = 0; i < shown; i++) {
      const nd = nodes[i], [x] = at(i), list = ports.map((p) => p.sw).concat(fx ? [] : 'oob');
      list.forEach((id, k) => cables.push({ id, i, k, nd, front: i >= cols, bx: i >= cols ? x + W + 1 + k * 0.75 : x + 2 + k * (W - 4) / (list.length - 1) }));
    }
    kinds.forEach((id) => {
      const own = cables.filter((c) => c.id === id).sort((a, b) => a.bx - b.bx);
      own.forEach((c, k) => { c.tx = swX(id) + (k + 1) * swW / (own.length + 1); });
    });
    // keep the straight runs apart where a cable leaves a switch right in line with another cable's host port
    cables.forEach((c) => { let t = 0; while (t++ < 20 && cables.some((o) => o !== c && Math.abs(o.bx - c.tx) < 0.3)) c.tx += 0.17; });
    const left = cables.filter((c) => c.bx < c.tx).sort((a, b) => a.tx - b.tx), right = cables.filter((c) => c.bx >= c.tx).sort((a, b) => b.tx - a.tx);
    const step = cables.length > 24 ? 0.45 : 0.6, laneD = cables.length * step;
    const laneEnd = -8.2, swY = laneEnd - laneD - 2.5 - SD, coreY = swY - 8.5, floorY = coreY - 5.5; // the hosts hide the floor just behind them, so lanes stop before that
    left.concat(right).forEach((c, k) => { c.lane = laneEnd - laneD + (k + 0.5) * step; });

    s += sc.box(0, floorY, 0, pw, laneEnd + 3 - floorY, zTop, 'm-base');
    // virtual switches: one slab each, under every host
    const slab = (z, id, mat, texts) => obj('netcfg', id, sc.box(0, 0, z, pw, pd, SLAB, mat) + sc.label(0, pd, z, pw, SLAB, texts, 'left', 't-face t-inv', { max: 13 }));
    const full = (vs, br, mode, use) => [`Virtual switch ${vs} (${br}): ${use}, ${mode}`, `Virtual switch ${vs} (${br}), ${mode}`, `Virtual switch ${vs}`, vs];
    if (two) s += slab(0, 'vs1', 'm-vs1', full(vs1, 'br1', nw.vmBondMode, 'VM traffic only'));
    if (fx) {
      const st = ctx.state, mat = { ok: 'm-pool', warn: 'm-ctr', bad: 'm-pool is-down' }[st.level];
      s += obj(st.type, st.id, sc.box(0, 0, 0, pw, pd, SLAB, mat) + sc.label(0, pd, 0, pw, SLAB, [st.name + ': ' + st.text, st.text], 'left', 't-face ' + { ok: 't-inv', warn: 't-on', bad: 't-bad' }[st.level], { max: 13 }));
    } else s += slab(zTop - SLAB, 'vs', 'm-pool', full(vs0, 'br0', nw.bondMode, two ? 'hosts and CVMs' : 'hosts, CVMs and VMs'));

    sc.lift = zTop;
    const mid = (id) => swX(id) + swW / 2, path = (pts, cls) => sc.path(pts.map((p) => [p[0], p[1], 0]), 'icable ' + cls);
    ['torA', 'torB'].forEach((id) => { s += path([[mid(id), coreY], [mid(id), swY]], 'c-up' + (down(id) ? ' is-down' : '')); });
    s += path([[swX('torA') + swW, swY + SD / 2], [swX('torB'), swY + SD / 2]], 'c-peer');
    cables.forEach((c) => {
      const [x, y] = at(c.i), bad = down(c.id) || ctx.fail.nodes.has(c.nd.id);
      const pts = [[c.tx, swY + SD], [c.tx, c.lane], [c.bx, c.lane]];
      // front row: down the gap beside the back row, then into the side of the host
      if (c.front) pts.push([c.bx, y + 2 + c.k * 1.6], [x + W, y + 2 + c.k * 1.6]); else pts.push([c.bx, y]);
      s += path(pts, { torA: 'c-a', torB: 'c-b', oob: 'c-o' }[c.id] + (bad ? ' is-down' : ''));
    });
    s += sc.box(swX('torA'), coreY - 4, 0, swX('torB') + swW - swX('torA'), 4, 3.4, 'm-svc') +
      sc.label(swX('torA'), coreY, 0, swX('torB') + swW - swX('torA'), 3.4, ['Upstream core network, routed gateways for all VLANs', 'Upstream core, gateways for all VLANs', 'Upstream core network'], 'left', 't-face', { max: 13 });
    kinds.forEach((id) => {
      const sw = lab.switches.find((x) => x.id === id); if (!sw) return;
      s += obj('switch', id, sc.box(swX(id), swY, 0, swW, SD, SH, (id === 'oob' ? 'm-oob' : 'm-switch') + (down(id) ? ' is-down' : '')) +
        sc.stack(swX(id), swY + SD, 0, swW, SH, sw.name, id === 'oob' ? [['IPMI, VLAN ' + nw.ipmiVlan, 'VLAN ' + nw.ipmiVlan]] : fx ? [down(id) ? 'Down' : 'Up'] : [[sw.role, 'Data']], down(id) ? 't-bad' : id === 'oob' ? 't-on' : 't-inv'));
    });

    // hosts, back to front
    Array.from({ length: blocks }, (_, i) => i).sort((a, b) => { const p = at(a), q = at(b); return (p[0] + p[1]) - (q[0] + q[1]); }).forEach((i) => {
      const [x, y] = at(i), nd = nodes[i];
      if (i >= shown) {
        const rest = nodes.slice(shown), bad = rest.some((r) => ctx.fail.nodes.has(r.id));
        s += `<g><title>${esc(rest.map((r) => r.name).join(', '))}</title>` + nodeBlock(sc, { x, y, w: W, d: D, h: H, name: '+' + rest.length + ' nodes', sub: fx ? 'All up' : 'Listed below', drives: 0, down: bad }) + '</g>';
        return;
      }
      const nodeDown = ctx.fail.nodes.has(nd.id), cvmDown = nodeDown || ctx.fail.cvms.has(nd.id), rh = (H - 0.9) / 2;
      let b = nodeBlock(sc, { x, y, w: W, d: D, h: H, name: nd.name, drives: 0, down: nodeDown });
      (fx ? ctx.hostState(nd) : [['AHV ' + nd.hostIp, nd.hostIp], ['CVM ' + nd.cvmIp, nd.cvmIp]]).forEach((t, k) => { b += sc.label(x + W, y + D, 0.9 + rh * (1 - k), D, rh, t, 'right', 't-face ' + (nodeDown ? 't-bad' : 't-dim')); });
      // uplink ports along the back edge, in the color of the switch they go to
      const pwid = (W - 2) / ports.length;
      ports.forEach((p, k) => { b += `<g><title>${esc(p.name + ' to ' + p.swName + ' ' + (nd[p.field] || ''))}</title>` + sc.box(x + 1 + k * pwid + 0.3, y + 0.5, H, pwid - 0.6, 1.4, 0.5, p.sw === 'torA' ? 'm-pa' : 'm-pb') + '</g>'; });
      const drives = fx && !ctx.ext() ? Math.min(ctx.nodeDrives(), 12) : 0, dw = (W - 1.6) / 6, py = drives ? 5.4 : 7.4;
      for (let d = 0; d < drives; d++) b += sc.box(x + 0.8 + (d % 6) * dw + 0.15, y + 7.2 + Math.floor(d / 6) * 2.3, H, dw - 0.3, 1.7, 0.4, 'm-drive' + (nodeDown || ctx.fail.disk === nd.id + ':' + d ? ' is-down' : ''));
      const vms = ctx.vmsOn(nd.id).length + (ctx.pcOn(nd.id) ? 1 : 0);
      s += obj('node', nd.id, b) + obj('cvm', nd.id, `<title>CVM on ${esc(nd.name)}</title>` + sc.pawn(x + 3.6, y + py, H, 'm-cvm' + (cvmDown ? ' is-down' : ''), 'CVM', 1.1)) +
        obj('vmsof', nd.id, `<title>User VMs on ${esc(nd.name)}</title>` + sc.pawn(x + 9.2, y + py, H, 'm-vm' + (nodeDown ? ' is-down' : ''), vms + (vms === 1 ? ' VM' : ' VMs'), 1.1));
    });
    if (!n) s += sc.label(0, 3 + D / 2 + 2, 0, pw, 4, 'No nodes yet', 'top', 't-face t-inv', { max: 14, align: 'middle' });

    for (let i = 0; i < nBlocks; i++) {
      const x = 2 + (i % per) * (nWid + 2), y = ny + Math.floor(i / per) * (ND + 6.5), v = nets[i], box = sc.box(x, y, 0, nWid, ND, NH, 'm-net');
      s += i < nShown ? obj(v.type, v.id, `<title>${esc(v.name)}</title>` + box + sc.stack(x, y + ND, 0, nWid, NH, v.name, [two ? [v.vlan + ' on ' + v.vs, v.vlan] : v.vlan, v.subnet], 't-on'))
        : '<g>' + box + sc.stack(x, y + ND, 0, nWid, NH, '+' + (nets.length - nShown) + ' subnets', ['Listed below'], 't-on') + '</g>';
    }
    sc.lift = 0;

    if (fx) {
      return `<div class="iso-wrap">${sc.wrap(s, 26)}</div><div class="ilegend">` + ports.map((p, k) => lg(k ? 'c-b' : 'c-a', esc(p.swName) + ' uplinks')).join('') + lg('c-peer', 'MLAG / vPC') +
        '<span><i class="lg-cvm"></i>CVM</span><span><i class="lg-vm"></i>User VMs</span>' + (ctx.ext() ? '' : '<span><i class="lg-drive"></i>Data drive</span>') + '<span><i class="lg-bad"></i>Failed</span></div>';
    }
    const swNm = (id) => (lab.switches.find((x) => x.id === id) || {}).name || id;
    const legend = '<div class="ilegend">' + lg('c-a', esc(swNm('torA')) + ' cable') + lg('c-b', esc(swNm('torB')) + ' cable') + lg('c-o', 'IPMI cable') + lg('c-peer', 'MLAG / vPC') +
      `<span><i class="lg-pool"></i>${esc(vs0)}</span>` + (two ? `<span><i class="lg-vs1"></i>${esc(vs1)}</span>` : '') + '<span><i class="lg-net"></i>Subnet</span><span><i class="lg-cvm"></i>CVM</span><span><i class="lg-vm"></i>User VMs</span></div>';
    const upl = (list) => list.map((p) => p.name + ' to ' + p.swName).join(', ');
    const cards = '<div class="mcards">' +
      card('Virtual switch ' + vs0, row('Bridge', 'br0', ['netcfg', 'vs']) + row('Uplink bond', 'br0-up, ' + nw.bondMode, ['netcfg', 'bond']) + row('Uplinks', upl(ports.slice(0, 2))) + row('Carries', two ? 'AHV hosts and CVMs' : 'AHV hosts, CVMs and user VMs') + row('MTU', nw.mtu)) +
      (two ? card('Virtual switch ' + vs1, row('Bridge', 'br1', ['netcfg', 'vs1']) + row('Uplink bond', 'br1-up, ' + nw.vmBondMode, ['netcfg', 'bond1']) + row('Uplinks', upl(ports.slice(2))) + row('Carries', 'User VMs only') + row('MTU', nw.mtu)) : '') +
      card('Subnets', nets.map((v) => row(v.name, [v.vlan, v.subnet].concat(two ? v.vs : []).join(', '), [v.type, v.id])).join('') + row('IPMI', 'VLAN ' + nw.ipmiVlan + ', ' + nw.ipmiSubnet, ['netcfg', 'ipmi'])) +
      card('Inside every host', row('Internal bridge', 'virbr0') + row('AHV side', '192.168.5.1') + row('CVM side', 'eth1, 192.168.5.2') + row('Use', 'Private host to CVM link, never leaves the host')) + '</div>';
    const th = ['Node', 'AHV host', 'CVM', 'IPMI'].concat(ports.map((p) => p.name + ' to ' + p.swName), 'IPMI to ' + swNm('oob'));
    const table = n ? `<div class="ntable"><table class="grid"><thead><tr>${th.map((t) => `<th>${esc(t)}</th>`).join('')}</tr></thead><tbody>` + nodes.map((nd) =>
      `<tr class="click${ctx.sel && ctx.sel.type === 'node' && ctx.sel.id === nd.id ? ' sel' : ''}" data-type="node" data-id="${esc(nd.id)}"><td><b>${esc(nd.name)}</b></td>` +
      [nd.hostIp, nd.cvmIp, nd.ipmiIp].concat(ports.map((p) => nd[p.field]), nd.oobPort).map((v) => `<td class="mono">${esc(v || 'Not set')}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>' : '';
    return `<div class="iso-wrap">${sc.wrap(s, 26)}</div>` + legend + cards + table;
  }

  /* ---------- rack scene ---------- */
  /* The front of the rack is the front-left face, with the rack unit numbers on its left post.
     Only the occupied part is drawn; a torn lower edge marks the empty units below it. */
  function rack(ctx) {
    const lab = ctx.lab, rk = ctx.rack, bi = rk.bi, minU = rk.minU, sc = Scene(9), obj = objOf(ctx);
    const U = 2.6, POST = 3.4, EW = 43, OUT = 0.4, RW = POST * 2 + EW, D = 17, F = D + OUT, x0 = POST;
    const top = (rk.units - minU + 1) * U, zOf = (u) => (u - minU) * U;
    // front and side panels; the torn edge replaces the floor when lower units are left out
    const edge = (n, at) => Array.from({ length: n + 1 }, (_, i) => at(i / n, minU > 1 ? (i % 2 ? -1.6 : -0.6) : -0.6));
    let s = sc.poly([[0, 0, top + 1], [RW, 0, top + 1], [RW, D, top + 1], [0, D, top + 1]], 'm-rack ib-t') +
      sc.poly([[0, D, top + 1], [RW, D, top + 1]].concat(edge(24, (q, z) => [RW * (1 - q), D, z])), 'm-rack ib-l') +
      sc.poly([[RW, D, top + 1], [RW, 0, top + 1]].concat(edge(8, (q, z) => [RW, D * q, z])), 'm-rack ib-r') +
      sc.tile(x0, D, 0, EW + 0.4, top, 'm-rkin');
    s += sc.label(RW, D, top - 2.4, D, 2.4, rk.units + 'U rack, front', 'right', 't-face t-dim', { max: 11 });
    for (let u = minU; u <= rk.units; u++) s += sc.tile(x0, D, zOf(u), EW + 0.4, U, 'm-rku') + sc.tile(0, D, zOf(u), POST, U, 'm-rkn') + sc.label(0, D, zOf(u), POST, U, String(u), 'left', 't-face t-dim', { max: 11, align: 'middle' }); // the lines around each number lead the eye to its unit

    // drives as a grid that fills the space it gets, all of them drawn
    const bays = (x, z, w, h, n, hot, cls) => {
      let g = '', rows = 1;
      while (rows < 6 && w / Math.ceil(n / rows) < 1.25 && h / (rows + 1) > 0.8) rows++;
      const cols = Math.ceil(n / rows), cw = Math.min(w / cols, 2.3), ch = h / rows;
      for (let i = 0; i < n; i++) g += sc.tile(x + (i % cols) * cw + 0.12, F, z + h - (Math.floor(i / cols) + 1) * ch + 0.12, cw - 0.24, ch - 0.24, (i >= hot ? 'm-hdd' : 'm-bay') + cls);
      return g;
    };
    const drives = ctx.ext() ? 0 : ctx.nodeDrives();
    const nodeFace = (nd, x, z, w, h) => {
      const down = ctx.fail.nodes.has(nd.id), one = bi.u === 1 && bi.n === 1, nh = one ? h : Math.min(2.3, h * 0.45), nz = z + h - nh, nw = one ? 15 : w - 1.4, cls = down ? ' is-down' : '';
      return sc.tile(x + 0.5, F, nz + nh / 2 - 0.35, 0.7, 0.7, down ? 'm-ledbad' : 'm-led') + sc.label(x + 1.1, F, nz, nw, nh, nd.name, 'left', 't-face' + (down ? ' t-bad' : ''), { max: 12 }) +
        (ctx.ext() ? sc.label(one ? x + 17 : x + 1.1, F, one ? nz : z + 0.2, one ? w - 18 : nw, one ? h : h - nh - 0.2, ['Boot device only', 'Boot only'], 'left', 't-face t-dim', { max: 11 })
          : one ? bays(x + 17, z + 0.25, w - 17.6, h - 0.5, drives, lab.hardware.diskCount, cls) : bays(x + 0.5, z + 0.3, w - 1, h - nh - 0.3, drives, lab.hardware.diskCount, cls));
    };

    // equipment from the bottom up, so each chassis covers the top of the one below it
    const items = rk.blocks.map((b) => ({ u: b.bot, draw: () => {
      const z = zOf(b.bot) + 0.12, h = bi.u * U - 0.24, x = x0 + 0.8, w = EW - 0.8, cw = w / bi.n;
      const box = (down) => sc.box(x, D, z, w, OUT, h, 'm-node' + (down ? ' is-down' : ''));
      if (bi.n === 1) return obj('node', b.nodes[0].id, `<title>${esc(b.nodes[0].name + ', ' + rk.ruOf[b.nodes[0].id])}</title>` + box(ctx.fail.nodes.has(b.nodes[0].id)) + nodeFace(b.nodes[0], x, z, w, h));
      return obj('hardware', 'hw', '<title>Chassis with ' + bi.n + ' node slots</title>' + box(false)) + b.nodes.map((nd, k) =>
        obj('node', nd.id, `<title>${esc(nd.name + ', ' + rk.ruOf[nd.id])}</title>` + sc.tile(x + k * cw + 0.2, F, z + 0.2, cw - 0.4, h - 0.4, 'm-slot' + (ctx.fail.nodes.has(nd.id) ? ' is-down' : '')) + nodeFace(nd, x + k * cw + 0.2, z + 0.2, cw - 0.4, h - 0.4))).join('');
    } }));
    const swU = { torA: 42, torB: 41, oob: 40 };
    lab.switches.forEach((sw) => items.push({ u: swU[sw.id] || 39, draw: () => {
      const z = zOf(swU[sw.id] || 39) + 0.12, h = U - 0.24, x = x0 + 0.8, w = EW - 0.8, down = ctx.fail.tors.has(sw.id), oob = sw.id === 'oob', cols = oob ? 12 : 16, pw = 25 / 16;
      let g = sc.box(x, D, z, w, OUT, h, (oob ? 'm-oob' : 'm-switch') + (down ? ' is-down' : '')) + sc.label(x + 0.4, F, z, 15.5, h, sw.name, 'left', 't-face ' + (down ? 't-bad' : oob ? 't-on' : 't-inv'), { max: 12 });
      for (let i = 0; i < cols * 2; i++) g += sc.tile(x + 16.6 + (i % cols) * pw + 0.15, F, z + 0.3 + (i < cols ? 0.95 : 0), pw - 0.3, 0.75, 'm-port' + (down ? ' is-down' : ''));
      return obj('switch', sw.id, `<title>${esc(sw.name + ', ' + sw.role)}</title>` + g);
    } }));
    items.sort((a, b) => a.u - b.u).forEach((it) => { s += it.draw(); });
    return `<div class="iso-wrap">${sc.wrap(s, 16, 'rk')}</div>`;
  }

  /* ---------- VM scene ---------- */
  /* Hosts are platforms on the cluster slab. Every VM is a block standing on the host it runs on, the CVM at the back. */
  function vms(ctx) {
    const lab = ctx.lab, nodes = lab.nodes, n = nodes.length;
    const sc = Scene(9), obj = objOf(ctx);
    const W = 17, H = 3, BD = 4, BH = 5.4, STEP = BD + 5.4, G = 4, GR = 6.5, SLAB = 2.4, MAX = 8, SLOTS = 4;
    const size = (o) => [`${o.vcpu} vCPU, ${o.ramGB} GB`, `${o.vcpu}v, ${o.ramGB}G`];
    const on = nodes.map((nd) => [{ type: 'cvm', id: nd.id, name: 'CVM', mat: 'm-bcvm', vals: [size(lab.cvm), 'Storage controller'] }]
      .concat(ctx.pcOn(nd.id) ? { type: 'pc', id: 'pc', name: lab.pc.name, mat: 'm-bpc', vals: [size(lab.pc), 'Prism Central'] } : [])
      .concat(ctx.vmsOn(nd.id).map((v) => { const nw = ctx.net(v.network); return { type: 'vm', id: v.id, name: v.name, mat: 'm-bvm', vals: [size(v), nw ? nw.name : 'No network'] }; })));
    // past the limit the last block counts the remaining hosts (their VMs are in the table below)
    const shown = n > MAX ? MAX - 1 : n, blocks = shown + (n > shown ? 1 : 0);
    const cols = blocks <= 3 ? Math.max(blocks, 1) : blocks <= 4 ? 4 : Math.ceil(blocks / 2), rows = Math.max(Math.ceil(blocks / cols), 1);
    const slots = Math.max(1, Math.min(SLOTS, Math.max(0, ...on.slice(0, shown).map((l) => l.length)))), D = slots * STEP - 5.4 + 3;
    const hostsW = cols * (W + G) - G, pw = Math.max(hostsW + 5, 42), pd = rows * (D + GR) - GR + 5;
    const at = (i) => [(pw - hostsW) / 2 + (i % cols) * (W + G), 2.5 + Math.floor(i / cols) * (D + GR)];
    const total = lab.vms.length + ctx.pcVms();
    let s = obj('cluster', 'cluster', sc.box(0, 0, 0, pw, pd, SLAB, 'm-pool') +
      sc.label(0, pd, 0, pw, SLAB, [`Cluster ${lab.cluster.name}, ${total} VM${total === 1 ? '' : 's'} on ${n} host${n === 1 ? '' : 's'}`, 'Cluster ' + lab.cluster.name, lab.cluster.name], 'left', 't-face t-inv', { max: 13 }));
    if (!n) { sc.lift = SLAB; s += sc.label(0, pd / 2 + 2, 0, pw, 4, 'No nodes yet', 'top', 't-face t-inv', { max: 14, align: 'middle' }); }
    Array.from({ length: blocks }, (_, i) => i).sort((a, b) => { const p = at(a), q = at(b); return (p[0] + p[1]) - (q[0] + q[1]); }).forEach((i) => {
      const [x, y] = at(i), nd = nodes[i], rest = i >= shown ? nodes.slice(shown) : null;
      const down = rest ? rest.some((r) => ctx.fail.nodes.has(r.id)) : ctx.fail.nodes.has(nd.id);
      const base = (texts) => sc.box(x, y, 0, W, D, H, 'm-node' + (down ? ' is-down' : '')) + sc.label(x, y + D, 0.7, W, H - 0.7, texts, 'left', 't-face' + (down ? ' t-bad' : ''), { max: 13 });
      sc.lift = SLAB;
      if (rest) { s += `<g><title>${esc(rest.map((r) => r.name).join(', '))}</title>` + base(['+' + rest.length + ' hosts, listed below', '+' + rest.length + ' hosts']) + '</g>'; return; }
      s += obj('node', nd.id, base(down ? [nd.name + ', down'] : [nd.name + ', ' + nd.hostIp, nd.name]));
      sc.lift = SLAB + H;
      const list = on[i], fit = list.length > slots ? slots - 1 : list.length;
      for (let k = 0; k < Math.min(list.length, slots); k++) {
        const v = list[k], by = y + 1.5 + k * STEP, more = k >= fit, bad = down || (v.type === 'cvm' && ctx.fail.cvms.has(nd.id));
        const body = (mat, name, vals) => sc.box(x + 1.2, by, 0, W - 2.4, BD, BH, mat + (bad ? ' is-down' : '')) + sc.stack(x + 1.2, by + BD, 0, W - 2.4, BH, name, vals, bad ? 't-bad' : 't-inv');
        s += more ? `<g><title>${esc(list.slice(fit).map((q) => q.name).join(', '))}</title>` + body('m-bvm', '+' + (list.length - fit) + ' VMs', ['Listed below']) + '</g>'
          : obj(v.type, v.id, `<title>${esc(v.name)}</title>` + body(v.mat, v.name, v.vals));
      }
    });
    sc.lift = 0;
    return `<div class="iso-wrap">${sc.wrap(s, 26)}</div><div class="ilegend"><span><i class="lg-cvm"></i>CVM, one per host</span>` + (ctx.pcVms() ? '<span><i class="lg-pc"></i>Prism Central</span>' : '') + '<span><i class="lg-vm"></i>User VM</span></div>';
  }


  /* ---------- compute and memory scene ---------- */
  /* Every host carries two bars: vCPU at the back, memory in front. Bar length is what the host has, or what is assigned when that is more.
     Memory past the physical amount is a red block. vCPU can go past the cores, so its scale just grows. */
  function resources(ctx) {
    const lab = ctx.lab, nodes = lab.nodes, n = nodes.length, fmt = ctx.fmt;
    const sc = Scene(9), obj = objOf(ctx), ram = lab.hardware.ramGB, cores = ctx.cores;
    const W = 34, D = 19.4, H = 3, G = 4, GR = 6.5, SLAB = 2.4, MAX = 6, BX = 1.2, BW = W - 2.4, BD = 3.4, BH = 3, FREE = 0.6, MIN = 1.3;
    const shown = n > MAX ? MAX - 1 : n, blocks = shown + (n > shown ? 1 : 0); // past the limit the last block counts the rest
    const cols = blocks <= 3 ? Math.max(blocks, 1) : 2, rows = Math.max(Math.ceil(blocks / cols), 1);
    const pw = cols * (W + G) - G + 5, pd = rows * (D + GR) - GR + 5;
    const at = (i) => [2.5 + (i % cols) * (W + G), 2.5 + Math.floor(i / cols) * (D + GR)];
    // a label only where one of the texts fits whole, so narrow blocks stay clean (their title has the text)
    const fits = (x, y, z, w, h, texts, face, cls) => (/\u2026$/.test(fitText(texts, w * sc.k - 12, h * sc.k - 4, 12, 9).str) ? '' : sc.label(x, y, z, w, h, texts, face, cls, { align: 'middle', max: 12, min: 9 }));

    const bar = (x, y, parts, cap, unit, down, over) => {
      const total = parts.reduce((a, q) => a + q.v, 0), scale = BW / Math.max(total, cap, 1), extra = over ? Math.max(0, total - cap) : 0;
      let left = total - extra, X = x, g = '';
      // VMs too small to draw become one block
      const big = parts.filter((q) => q.type !== 'vm' || q.v * scale >= MIN), small = parts.filter((q) => !big.includes(q));
      if (small.length === 1) big.push(small[0]);
      else if (small.length) big.push({ v: small.reduce((a, q) => a + q.v, 0), names: small.map((q) => q.name), name: small.length + (big.some((q) => q.type === 'vm') ? ' more VMs' : ' VMs'), short: small.length + ' VMs', mat: 'm-bvm' });
      big.forEach((q) => {
        const v = Math.min(q.v, left), w = v * scale;
        left -= v;
        if (w <= 0) return;
        const val = fmt(q.v, 0) + ' ' + unit, title = `<title>${esc((q.names || [q.name]).join(', ') + ': ' + val)}</title>`;
        const body = title + sc.box(X, y, 0, w, BD, BH, q.mat + (down ? ' is-down' : '')) + fits(X, y + BD, 0, w, BH, [q.name + ', ' + val, q.name].concat(q.short || []), 'left', 't-face ' + (down ? 't-bad' : 't-inv'));
        g += q.type ? obj(q.type, q.id, body) : `<g>${body}</g>`;
        X += w;
      });
      if (extra) g += `<g><title>${esc('Over physical memory by ' + fmt(extra, 0) + ' ' + unit)}</title>` + sc.box(X, y, 0, extra * scale, BD, BH, 'is-down') + fits(X, y + BD, 0, extra * scale, BH, ['Over by ' + fmt(extra, 0) + ' ' + unit, 'Over'], 'left', 't-face t-bad') + '</g>';
      else if (total < cap) {
        const w = (cap - total) * scale, t = fmt(cap - total, 0) + (over ? ' GB' : '');
        g += `<g><title>${esc(over ? t + ' free' : t + ' cores with no vCPU assigned')}</title>` + sc.box(X, y, 0, w, BD, FREE, 'm-base' + (down ? ' is-down' : '')) + fits(X, y + BD, FREE, w, BD, over ? [t + ' free', 'Free'] : [t + ' cores not assigned', t + ' free', 'Free'], 'top', 't-face t-dim') + '</g>';
      }
      return g;
    };

    const c = lab.cluster;
    let s = obj('cluster', 'cluster', sc.box(0, 0, 0, pw, pd, SLAB, 'm-pool') +
      sc.label(0, pd, 0, pw, SLAB, [`Cluster ${c.name}: ${n * cores} cores and ${fmt(n * ram / 1024, 2)} TB memory in ${n} host${n === 1 ? '' : 's'}`, 'Cluster ' + c.name, c.name], 'left', 't-face t-inv', { max: 13 }));
    if (!n) { sc.lift = SLAB; s += sc.label(0, pd / 2 + 2, 0, pw, 4, 'No nodes yet', 'top', 't-face t-inv', { max: 14, align: 'middle' }); }
    Array.from({ length: blocks }, (_, i) => i).sort((a, b) => { const p = at(a), q = at(b); return (p[0] + p[1]) - (q[0] + q[1]); }).forEach((i) => {
      const [x, y] = at(i), nd = nodes[i], rest = i >= shown ? nodes.slice(shown) : null;
      const down = rest ? rest.some((r) => ctx.fail.nodes.has(r.id)) : ctx.fail.nodes.has(nd.id);
      const base = (texts, sub) => sc.box(x, y, 0, W, D, H, 'm-node' + (down ? ' is-down' : '')) + sc.label(x, y + D, 0.7, W, H - 0.7, texts, 'left', 't-face' + (down ? ' t-bad' : ''), { max: 13 }) +
        (sub ? sc.label(x + W, y + D, 0.7, D, H - 0.7, sub, 'right', 't-face ' + (down ? 't-bad' : 't-dim')) : '');
      sc.lift = SLAB;
      if (rest) { s += `<g><title>${esc(rest.map((r) => r.name).join(', '))}</title>` + base(['+' + rest.length + ' hosts, listed below', '+' + rest.length + ' hosts']) + '</g>'; return; }
      const u = ctx.hostUse(nd.id), vT = u.vcpuCvm + u.vcpuPc + u.vcpuVm, rT = u.ramCvm + u.ramPc + u.ramVm, vmsHere = ctx.vmsOn(nd.id), count = vmsHere.length + (u.ramPc ? 1 : 0);
      s += obj('node', nd.id, base(down ? [nd.name + ', down'] : [nd.name + ', ' + nd.hostIp, nd.name], count + ' VM' + (count === 1 ? '' : 's') + ' and the CVM'));
      const parts = (key, cv, pv) => [{ type: 'cvm', id: nd.id, name: 'CVM', v: cv, mat: 'm-bcvm' }].concat(pv ? { type: 'pc', id: 'pc', name: 'Prism Central', short: 'PC', v: pv, mat: 'm-bpc' } : [])
        .concat(vmsHere.map((v) => ({ type: 'vm', id: v.id, name: v.name, v: Number(v[key]) || 0, mat: 'm-bvm' })));
      sc.lift = SLAB + H;
      const cap = (by, t, bad) => sc.label(x + BX - 0.6, by + BD + 3, 0, BW, 2.7, t, 'top', 't-face' + (bad || down ? ' t-bad' : ''), { max: 13 });
      s += bar(x + BX, y + 1, parts('vcpu', u.vcpuCvm, u.vcpuPc), cores, 'vCPU', down, false) + cap(y + 1, [`vCPU: ${fmt(vT, 0)} assigned on ${cores} cores (${fmt(vT / cores, 2)}:1)`, `vCPU: ${fmt(vT, 0)} on ${cores} cores`]);
      s += bar(x + BX, y + 11.6, parts('ramGB', u.ramCvm, u.ramPc), ram, 'GB', down, true) + cap(y + 11.6, [`Memory: ${fmt(rT, 0)} of ${fmt(ram, 0)} GB assigned`, `Memory: ${fmt(rT, 0)} of ${fmt(ram, 0)} GB`], rT > ram);
    });
    sc.lift = 0;
    const cards = '<div class="mcards">' + card('vCPU per host', nodes.map((nd) => { const u = ctx.hostUse(nd.id), v = u.vcpuCvm + u.vcpuPc + u.vcpuVm; return row(nd.name, `${fmt(v, 0)} on ${cores} cores (${fmt(v / cores, 2)}:1)`, ['node', nd.id]); }).join('') || row('None', 'Add nodes')) +
      card('Memory per host', nodes.map((nd) => { const u = ctx.hostUse(nd.id), v = u.ramCvm + u.ramPc + u.ramVm; return row(nd.name, `${fmt(v, 0)} of ${fmt(ram, 0)} GB, ` + (v > ram ? `over by ${fmt(v - ram, 0)} GB` : `${fmt(ram - v, 0)} GB free`), ['node', nd.id]); }).join('') || row('None', 'Add nodes')) + '</div>';
    return `<div class="iso-wrap">${sc.wrap(s, 26)}</div><div class="ilegend"><span><i class="lg-cvm"></i>CVM</span>` + (ctx.pcUp() ? '<span><i class="lg-pc"></i>Prism Central</span>' : '') +
      '<span><i class="lg-vm"></i>User VMs</span><span><i class="lg-free"></i>Free</span><span><i class="lg-bad"></i>Over physical memory</span></div>' + (ctx.stats || '') + cards;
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
    engine: { Scene, nodeBlock, esc }, // for concepts.js
    overview,
    management,
    storage,
    network: (ctx) => hostScene(ctx),
    failure: (ctx) => hostScene(ctx, true),
    rack,
    vms,
    resources,
    tour: tourView,
    setStep: (k) => { tour.step = Math.max(0, Math.min(TOURS[tour.id].steps.length - 1, k)); },
    step: () => tour.step
  };
})();
