#!/usr/bin/env node
/* Generates the starting rear panel artwork for every NX model in public/js/rear.js.

   For each model it writes two files from the same drawing:
     art/rear/<model>.drawio       editable source, open it in draw.io (desktop or app.diagrams.net)
     public/img/rear/<model>.svg   what the site loads behind the live port and cabling layer

   The artwork has no text: labels, port colors, switch ports and hover names are drawn by the site
   on top of it, at the positions in rear.js. Run this only to start over or to add a new model:
     node tools/rear-art.js              all models that have no .drawio file yet
     node tools/rear-art.js --force      rewrite every model (overwrites hand edits)
     node tools/rear-art.js NX-8150-G10  one model (overwrites it) */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
global.window = {};
require(path.join(root, 'public/js/rear.js'));
const L = window.NBL_REAR;

const W = 920;
const heightOf = (u) => Math.round(W * (u * 1.75 / 17.2) * (u >= 4 ? 1 : 1.5));

const C = {
  chassis: '#2c2c2e', edge: '#0f0f10', sled: '#323234', metal: '#3a3a3c', plate: '#48484a', light: '#636366',
  hole: '#121213', dark: '#1c1c1e', pin: '#9a9a9a', usb3: '#2f6fdb', usb2: '#d1d1d6', vga: '#2d5ea8', com: '#3a7d7a',
  green: '#30d158', amber: '#ff9f0a', blue: '#0a84ff', shell: '#8e8e93'
};
const r2 = (n) => Math.round(n * 100) / 100;

/* ---------- small part drawings used as images (keep their own viewBox) ---------- */
const PART = {
  inlet: { vb: [73, 53], body: `<rect width="73" height="53" rx="3" fill="#535353"/><path d="M14 6H59Q66 6 66 13V35L54 47H19L6 35V13Q6 6 14 6Z" fill="#292929"/><rect x="17" y="18" width="5" height="9" fill="${C.pin}"/><rect x="51" y="18" width="5" height="9" fill="${C.pin}"/><rect x="34" y="28" width="6" height="8" fill="${C.pin}"/>` },
  vga: { vb: [66, 26], body: dsub(15, C.vga) },
  serial: { vb: [66, 26], body: dsub(9, C.com) }
};
function dsub(pins, insert) {
  let s = `<circle cx="6" cy="13" r="4.5" fill="${C.shell}"/><circle cx="6" cy="13" r="2" fill="${C.hole}"/><circle cx="60" cy="13" r="4.5" fill="${C.shell}"/><circle cx="60" cy="13" r="2" fill="${C.hole}"/>`;
  s += `<path d="M13 3H53L49 23H17Z" fill="${C.shell}"/><path d="M16 5.5H50L46.8 20.5H19.2Z" fill="${insert}"/>`;
  const rows = pins === 15 ? [[5, 9.2], [5, 13], [5, 16.8]] : [[5, 10.5], [4, 15.5]];
  rows.forEach(([n, y], ri) => {
    const span = ri === 0 ? 24 : (pins === 15 ? 24 - ri * 2 : 19), x0 = 33 - span / 2;
    for (let i = 0; i < n; i++) s += `<circle cx="${r2(x0 + (span / (n - 1)) * i)}" cy="${y}" r="1.2" fill="${C.hole}"/>`;
  });
  return s;
}
const partSVG = (p) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${p.vb[0]} ${p.vb[1]}">${p.body}</svg>`;

/* ---------- primitives ---------- */
// rect: {t:'rect', x, y, w, h, r, fill, stroke, sw}; ell: same box; img: {t:'img', x, y, w, h, part}
const rect = (x, y, w, h, fill, o) => Object.assign({ t: 'rect', x, y, w, h, fill }, o || {});
const ell = (cx, cy, rx, ry, fill, o) => Object.assign({ t: 'ell', x: cx - rx, y: cy - ry, w: rx * 2, h: ry * 2, fill }, o || {});
const img = (x, y, w, h, part) => ({ t: 'img', x, y, w, h, part });
const fit = (x, y, w, h, vb) => { // largest box with the part's aspect ratio, centered in x, y, w, h
  const k = Math.min(w / vb[0], h / vb[1]), fw = vb[0] * k, fh = vb[1] * k;
  return [x + (w - fw) / 2, y + (h - fh) / 2, fw, fh];
};
function vents(x, y, w, h) { // slots across the longer side
  const out = [], horiz = w >= h, len = horiz ? w : h, n = Math.floor((len - 2) / 5);
  for (let i = 0; i < n; i++) {
    const o = 2 + i * 5 + (len - 2 - n * 5) / 2;
    out.push(horiz ? rect(x + o, y, 2.2, h, C.hole, { r: 1 }) : rect(x, y + o, w, 2.2, C.hole, { r: 1 }));
  }
  return out;
}
const screw = (cx, cy, r) => [ell(cx, cy, r, r, C.shell), rect(cx - r * 0.6, cy - 0.5, r * 1.2, 1, C.dark)];

/* ---------- one drawing per item kind ---------- */
function bracket(x, y, w, h, opts) { // PCIe or AIOM bracket plate with a screw tab and optional vents
  const o = opts || {}, p = [rect(x, y, w, h, C.plate, { r: 2, stroke: C.edge, sw: 1 })];
  const vert = o.vertical;
  if (vert) {
    p.push(...screw(x + w / 2, y + 22, Math.min(3.5, w / 5))); // below the slot number
    if (o.vents) p.push(...vents(x + w * 0.2, y + h * 0.72, w * 0.6, h * 0.24));
  } else {
    const s = Math.min(3.5, h / 6);
    p.push(...screw(x + w - 7, y + h / 2, s));
    if (o.vents && w > 60) p.push(...vents(x + w * 0.68, y + h * 0.22, w * 0.32 - 16, h * 0.56));
  }
  return p;
}
function psu(x, y, w, h) {
  const p = [rect(x, y, w, h, C.metal, { r: 3, stroke: C.edge, sw: 1 })];
  const horiz = w >= h * 0.9;
  if (horiz) {
    p.push(rect(x + 3, y + h * 0.2, Math.max(3, w * 0.04), h * 0.6, C.dark, { r: 1.5 }));
    const fr = Math.min(h * 0.38, w * 0.17), fx = x + w * 0.3, fy = y + h / 2;
    p.push(...fan(fx, fy, fr));
    const iw = Math.min(w * 0.34, 30), ih = Math.min(h * 0.62, iw * 53 / 73);
    p.push(img(x + w * 0.58, y + (h - ih) / 2, iw, ih, 'inlet'));
    p.push(ell(x + w - 6, y + h - 6, 1.8, 1.8, C.green));
  } else {
    const fr = Math.min(w * 0.34, h * 0.22), fx = x + w / 2, fy = y + h * 0.36;
    p.push(...fan(fx, fy, fr));
    const iw = Math.min(w * 0.5, 30), ih = iw * 53 / 73;
    p.push(img(x + (w - iw) / 2, y + h * 0.66, iw, ih, 'inlet'));
    p.push(rect(x + w * 0.2, y + h - 7, w * 0.6, 3.5, C.dark, { r: 1.5 }));
    p.push(ell(x + w - 6, y + h * 0.66, 1.8, 1.8, C.green));
  }
  return p;
}
function fan(cx, cy, r) {
  if (r < 6) return [];
  return [ell(cx, cy, r, r, C.hole, { stroke: C.plate, sw: 1 }), ell(cx, cy, r * 0.68, r * 0.68, 'none', { stroke: C.plate, sw: 1 }),
    ell(cx, cy, r * 0.36, r * 0.36, 'none', { stroke: C.plate, sw: 1 }), rect(cx - r, cy - 0.5, r * 2, 1, C.plate), rect(cx - 0.5, cy - r, 1, r * 2, C.plate),
    ell(cx, cy, r * 0.16, r * 0.16, C.metal)];
}
function blankPsu(x, y, w, h) {
  const p = [rect(x, y, w, h, C.sled, { r: 3, stroke: C.edge, sw: 1 })];
  p.push(...vents(x + w * 0.15, y + h * 0.3, w * 0.7, h * 0.4));
  p.push(...screw(x + 6, y + 6, 2.5), ...screw(x + w - 6, y + h - 6, 2.5));
  return p;
}
function rj45(x, y, w, h) {
  const s = Math.min(w - 4, h - 4, 24), jx = x + (w - s) / 2, jy = y + h - s - Math.max(2, (h - s) * 0.25);
  return [rect(jx, jy, s, s, C.edge, { r: 1.5, stroke: C.light, sw: 0.8 }), rect(jx + s * 0.18, jy + s * 0.3, s * 0.64, s * 0.55, '#000'),
    rect(jx + s * 0.38, jy + s * 0.78, s * 0.24, s * 0.14, '#000'),
    rect(jx + s * 0.08, jy + s * 0.07, s * 0.2, s * 0.13, C.green), rect(jx + s * 0.72, jy + s * 0.07, s * 0.2, s * 0.13, C.amber)];
}
function usb(x, y, w, h, label) {
  const n = +((/x\s*(\d)/i.exec(label) || [])[1] || 1), v2 = /2\.0/.test(label), tongue = v2 ? C.usb2 : C.usb3;
  const p = [], stack = h >= w; // stack along the longer side
  if (stack) {
    const pw = Math.min(w - 4, 22), ph = Math.min(9, (h - 6) / n - 3);
    for (let i = 0; i < n; i++) {
      const px = x + (w - pw) / 2, py = y + h - 3 - (i + 1) * (ph + 3) + 3;
      p.push(rect(px, py, pw, ph, C.edge, { r: 1, stroke: C.light, sw: 0.8 }), rect(px + pw * 0.12, py + ph * 0.2, pw * 0.76, ph * 0.32, tongue));
    }
  } else {
    const ph = Math.min(h - 4, 22), pw = Math.min(9, (w - 6) / n - 3);
    for (let i = 0; i < n; i++) {
      const px = x + 3 + i * (pw + 3) + (w - 6 - n * (pw + 3) + 3) / 2, py = y + (h - ph) / 2;
      p.push(rect(px, py, pw, ph, C.edge, { r: 1, stroke: C.light, sw: 0.8 }), rect(px + pw * 0.2, py + ph * 0.12, pw * 0.32, ph * 0.76, tongue));
    }
  }
  return p;
}
function dsubPart(x, y, w, h, part) {
  const [fx, fy, fw, fh] = fit(x + 2, y + h * 0.25, w - 4, h * 0.72, PART[part].vb);
  return [img(fx, fy, fw, fh, part)];
}
function uid(x, y, w, h) {
  const r = Math.max(2.5, Math.min(w, h) / 2 - 0.5);
  return [ell(x + w / 2, y + h / 2, r, r, C.dark, { stroke: C.light, sw: 0.8 }), ell(x + w / 2, y + h / 2, r * 0.5, r * 0.5, C.blue)];
}
function powerBtn(x, y, w, h) {
  const r = Math.max(3, Math.min(w, h) / 2 - 1);
  return [ell(x + w / 2, y + h / 2, r, r, C.dark, { stroke: C.shell, sw: 1 }), ell(x + w / 2, y + h / 2, r * 0.45, r * 0.45, 'none', { stroke: C.green, sw: 1.2 })];
}
function latch(x, y, w, h) {
  const p = [rect(x, y, w, h, C.plate, { r: Math.min(w, h) / 2, stroke: C.edge, sw: 1 })];
  const vert = h > w;
  for (let i = 1; i <= 3; i++) p.push(vert ? rect(x + w * 0.2, y + h * (0.25 + i * 0.12), w * 0.6, 1.2, C.dark) : rect(x + w * (0.25 + i * 0.12), y + h * 0.2, 1.2, h * 0.6, C.dark));
  return p;
}
function drives(x, y, w, h, label) {
  const n = +((/x\s*(\d)/i.exec(label) || [])[1] || 2), p = [], gap = 3, th = (h - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) {
    const ty = y + i * (th + gap);
    p.push(rect(x, ty, w, th, C.metal, { r: 2, stroke: C.edge, sw: 1 }), rect(x + w * 0.15, ty + th * 0.1, w * 0.7, th * 0.12, C.dark, { r: 1 }),
      ...vents(x + w * 0.2, ty + th * 0.3, w * 0.6, th * 0.5), ell(x + w * 0.85, ty + th * 0.92 - 2, 1.5, 1.5, C.blue));
  }
  return p;
}
function ctlPanel(x, y, w, h) {
  const p = [rect(x, y, w, h, C.dark, { r: 2, stroke: C.edge, sw: 1 })], cx = x + w / 2;
  [0.12, 0.24].forEach((f) => p.push(ell(cx, y + h * f, w * 0.28, w * 0.28, C.metal, { stroke: C.shell, sw: 0.8 })));
  [0.4, 0.5, 0.6, 0.7].forEach((f, i) => p.push(ell(cx, y + h * f, w * 0.1, w * 0.1, [C.green, C.blue, C.green, C.amber][i])));
  return p;
}
function mdp(x, y, w, h) {
  return [rect(x, y, w, h, C.edge, { r: 1, stroke: C.light, sw: 0.8 }), rect(x + w * 0.2, y + h * 0.3, w * 0.6, h * 0.4, '#000')];
}

function itemArt(it, X, Y, Wd, Ht) {
  switch (it.k) {
    case 'psu': return it.empty ? blankPsu(X, Y, Wd, Ht) : psu(X, Y, Wd, Ht);
    case 'slot': return bracket(X, Y, Wd, Ht, { vents: 1, vertical: it.vertical });
    case 'hba': case 'm2': return bracket(X, Y, Wd, Ht, { vents: 1 });
    case 'aiom': return bracket(X, Y, Wd, Ht, {});
    case 'lom': return [rect(X, Y, Wd, Ht, C.dark, { r: 2, stroke: C.edge, sw: 1 })];
    case 'ipmi': return rj45(X, Y, Wd, Ht);
    case 'usb': return usb(X, Y, Wd, Ht, it.l);
    case 'vga': return dsubPart(X, Y, Wd, Ht, 'vga');
    case 'serial': return dsubPart(X, Y, Wd, Ht, 'serial');
    case 'uid': return uid(X, Y, Wd, Ht);
    case 'btn': return powerBtn(X, Y, Wd, Ht);
    case 'latch': return latch(X, Y, Wd, Ht);
    case 'drv': return drives(X, Y, Wd, Ht, it.l);
    case 'ctl': return ctlPanel(X, Y, Wd, Ht);
    case 'mdp': return mdp(X, Y, Wd, Ht);
    default: return [rect(X, Y, Wd, Ht, C.plate, { r: 2 })];
  }
}

/* ---------- build one model as named groups ---------- */
function build(model) {
  const rl = L[model], H = heightOf(rl.u);
  const groups = [{ id: 'chassis', name: 'Chassis', prims: [rect(0, 0, W, H, C.chassis, { r: 5, stroke: C.edge, sw: 1.5 })] }];
  const place = (it, a, prefix) => {
    const X = (a.x + it.x * a.w) * W, Y = (a.y + it.y * a.h) * H, Wd = it.w * a.w * W, Ht = it.h * a.h * H;
    groups.push({ id: (prefix + (it.id || it.l)).replace(/[^A-Za-z0-9]+/g, '-').replace(/-+$/, ''), name: (prefix ? prefix.replace(/-$/, '') + ' ' : '') + it.l, prims: itemArt(it, X, Y, Wd, Ht) });
  };
  (rl.shared || []).forEach((it) => place(it, { x: 0, y: 0, w: 1, h: 1 }, ''));
  const areas = rl.nodes || [{ n: 'A', x: 0, y: 0, w: 1, h: 1 }];
  areas.forEach((a) => {
    const pre = rl.nodes ? 'Node-' + a.n + '-' : '';
    if (rl.nodes) groups.push({ id: 'Node-' + a.n + '-sled', name: 'Node ' + a.n + ' sled', prims: [rect(a.x * W + 2, a.y * H + 2, a.w * W - 4, a.h * H - 4, C.sled, { r: 3, stroke: C.edge, sw: 1 })] });
    (rl.items || rl.node).forEach((it) => place(it, a, pre));
  });
  return { W, H, groups };
}

/* ---------- writers ---------- */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function toSVG(model, d) {
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${d.W} ${d.H}" width="${d.W}" height="${d.H}">\n<!-- ${model} rear panel artwork. Generated by tools/rear-art.js; edit art/rear/${model}.drawio and export to replace this file. -->\n`;
  d.groups.forEach((g) => {
    s += `<g id="${esc(g.id)}">`;
    g.prims.forEach((p) => {
      const st = (p.stroke ? ` stroke="${p.stroke}" stroke-width="${p.sw || 1}"` : '');
      if (p.t === 'rect') s += `<rect x="${r2(p.x)}" y="${r2(p.y)}" width="${r2(p.w)}" height="${r2(p.h)}"${p.r ? ` rx="${r2(p.r)}"` : ''} fill="${p.fill}"${st}/>`;
      else if (p.t === 'ell') s += `<ellipse cx="${r2(p.x + p.w / 2)}" cy="${r2(p.y + p.h / 2)}" rx="${r2(p.w / 2)}" ry="${r2(p.h / 2)}" fill="${p.fill}"${st}/>`;
      else if (p.t === 'img') { const pt = PART[p.part]; s += `<svg x="${r2(p.x)}" y="${r2(p.y)}" width="${r2(p.w)}" height="${r2(p.h)}" viewBox="0 0 ${pt.vb[0]} ${pt.vb[1]}">${pt.body}</svg>`; }
    });
    s += '</g>\n';
  });
  return s + '</svg>\n';
}
function toDrawio(model, d) {
  let id = 2, cells = '';
  const style = (p) => {
    if (p.t === 'img') return `shape=image;imageAspect=0;aspect=fixed;verticalLabelPosition=bottom;image=data:image/svg+xml,${Buffer.from(partSVG(PART[p.part])).toString('base64')};`;
    const base = p.t === 'ell' ? 'ellipse;' : (p.r ? `rounded=1;absoluteArcSize=1;arcSize=${r2(p.r * 2)};` : '');
    return base + `fillColor=${p.fill};strokeColor=${p.stroke || 'none'};strokeWidth=${p.sw || 1};html=1;`;
  };
  d.groups.forEach((g) => {
    const xs = g.prims.map((p) => p.x), ys = g.prims.map((p) => p.y);
    const gx = Math.min(...xs), gy = Math.min(...ys);
    const gw = Math.max(...g.prims.map((p) => p.x + p.w)) - gx, gh = Math.max(...g.prims.map((p) => p.y + p.h)) - gy;
    const gid = g.id;
    cells += `<UserObject label="" tooltip="${esc(g.name)}" id="${esc(gid)}"><mxCell style="group;" vertex="1" connectable="0" parent="1"><mxGeometry x="${r2(gx)}" y="${r2(gy)}" width="${r2(gw)}" height="${r2(gh)}" as="geometry"/></mxCell></UserObject>\n`;
    g.prims.forEach((p) => {
      cells += `<mxCell id="c${id++}" value="" style="${style(p)}" vertex="1" parent="${esc(gid)}"><mxGeometry x="${r2(p.x - gx)}" y="${r2(p.y - gy)}" width="${r2(p.w)}" height="${r2(p.h)}" as="geometry"/></mxCell>\n`;
    });
  });
  // the chassis group is locked so dragging a part does not move the background
  cells = cells.replace('<mxCell style="group;" vertex="1" connectable="0" parent="1">', '<mxCell style="group;locked=1;" vertex="1" connectable="0" parent="1">');
  return `<mxfile host="tools/rear-art.js">\n<diagram id="${esc(model)}" name="${esc(model)} rear">\n<mxGraphModel dx="${d.W}" dy="${d.H}" grid="1" gridSize="5" guides="1" tooltips="1" connect="0" arrows="0" fold="1" page="1" pageScale="1" pageWidth="${d.W}" pageHeight="${d.H}" background="none" math="0" shadow="0">\n<root>\n<mxCell id="0"/>\n<mxCell id="1" parent="0"/>\n${cells}</root>\n</mxGraphModel>\n</diagram>\n</mxfile>\n`;
}

/* ---------- main ---------- */
const args = process.argv.slice(2), force = args.includes('--force');
const only = args.filter((a) => !a.startsWith('--'));
const artDir = path.join(root, 'art/rear'), imgDir = path.join(root, 'public/img/rear');
fs.mkdirSync(artDir, { recursive: true }); fs.mkdirSync(imgDir, { recursive: true });
let n = 0;
Object.keys(L).forEach((model) => {
  if (only.length && !only.includes(model)) return;
  const src = path.join(artDir, model + '.drawio');
  if (!force && !only.length && fs.existsSync(src)) return;
  const d = build(model);
  fs.writeFileSync(src, toDrawio(model, d));
  fs.writeFileSync(path.join(imgDir, model + '.svg'), toSVG(model, d));
  n++;
});
console.log(n + ' model(s) written');
