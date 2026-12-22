/* Nutanix Build Lab: vanilla JS, no build step. */
(function () {
  'use strict';

  const STORE = 'nbl.lab.v1';
  const THEME = 'nbl.theme';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const fmt = (n, d = 1) => (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toLocaleString();

  let lab;
  let view = 'physical';
  let sel = null; // { type, id }
  const fail = { nodes: new Set(), cvms: new Set(), tors: new Set(), disk: '' };

  /* ---------- state ---------- */
  // Loads the saved lab (or the sample). A lab in a share link is only parsed and checked here; it is
  // opened later by openIncoming(), after a prompt, and saved only once it has rendered.
  let incoming = null, hadSaved = false;
  function load() {
    const h = location.hash.match(/lab=([^&]+)/);
    if (h) {
      history.replaceState(null, '', location.pathname);
      try {
        if (h[1].length > LIMITS.linkChars) throw new Error('link too long');
        incoming = checkLab(JSON.parse(decodeURIComponent(escape(atob(h[1])))));
      } catch (e) { incoming = { bad: true }; console.warn('Shared lab not opened:', e.message); }
    }
    let raw = null;
    try { raw = localStorage.getItem(STORE); } catch (e) { /* storage blocked */ }
    hadSaved = !!raw;
    try { lab = raw ? checkLab(JSON.parse(raw)) : null; } catch (e) { lab = null; if (raw) keepBroken(raw); }
    if (!lab) lab = normalize(window.NBL_SAMPLE());
  }
  function keepBroken(raw) { try { localStorage.setItem(STORE + '.broken', raw); } catch (e) { /* ignore */ } }
  // A lab can arrive from a share link or an imported file written by anyone. Strip characters that could
  // turn text into markup and make numeric settings real numbers, so no field can inject HTML or script.
  const NUMERIC = new Set(['rf', 'mgmtVlan', 'ipmiVlan', 'mtu', 'vlan', 'vcpu', 'ramGB', 'diskGB', 'sockets', 'coresPerSocket', 'diskCount', 'diskSizeTB',
    'hddCount', 'hddSizeTB', 'storageIdx', 'planningOverheadPct', 'capacityTB', 'vlanA', 'vlanB', 'schema']);
  function sanitize(o, key) {
    if (Array.isArray(o)) return o.map((v) => sanitize(v, key));
    if (o && typeof o === 'object') { Object.keys(o).forEach((k) => { o[k] = sanitize(o[k], k); }); return o; }
    if (NUMERIC.has(key) && typeof o !== 'number' && o !== '' && o != null) { const n = Number(o); return isFinite(n) ? n : 0; }
    return typeof o === 'string' ? o.replace(/[<>"`]/g, '').slice(0, LIMITS.text) : o;
  }
  function normalize(l) {
    sanitize(l);
    const nw = l.network;
    if (!nw.layout) nw.layout = '1x2';
    if (!nw.vmSwitch) nw.vmSwitch = 'vs1 (br1)';
    if (!nw.vmBondMode) nw.vmBondMode = 'balance-slb';
    if (l.pc && l.pc.deployed === undefined) l.pc.deployed = true;
    if (l.hardware.platform && l.hardware.storageIdx === undefined) applyPlatform(l.hardware, l.hardware.platform);
    if (!l.storage.poolName) l.storage.poolName = 'default-storage-pool';
    if (l.storage.mode !== 'external') l.storage.mode = 'hci';
    if (!l.storage.ext) l.storage.ext = defaultExt('pure', l.cluster.name);
    if (!l.cluster.peAuth) l.cluster.peAuth = 'Local admin only';
    if (!l.services.directoryTarget) l.services.directoryTarget = 'Prism Central only';
    if (l.cluster.ahv === undefined) l.cluster.ahv = '';
    if (l.cluster.foundation === undefined) l.cluster.foundation = '';
    if (l.cluster.foundationIp === undefined) l.cluster.foundationIp = ipIn(nw.mgmtSubnet, 9);
    if (l.pc) {
      const pz = PC_SIZES[l.pc.size] || PC_SIZES.Small;
      if (!l.pc.diskGB) l.pc.diskGB = pz[2];
      if (!l.pc.ip2) l.pc.ip2 = bumpIp(l.pc.ip, 1);
      if (!l.pc.ip3) l.pc.ip3 = bumpIp(l.pc.ip, 2);
      if (!l.pc.vip) l.pc.vip = bumpIp(l.pc.ip, 3);
      // scale-out VMs go on three different hosts
      const ids = l.nodes.map((n) => n.id), used = [l.pc.host];
      ['host2', 'host3'].forEach((k) => {
        if (!ids.includes(l.pc[k]) || used.includes(l.pc[k])) l.pc[k] = ids.find((x) => !used.includes(x)) || '';
        used.push(l.pc[k]);
      });
    }
    nw.vmNetworks.forEach((v) => { if (!v.vs) v.vs = nw.layout === '2x2' ? 'vs1' : 'vs0'; if (nw.layout === '1x2') v.vs = 'vs0'; });
    l.nodes.forEach((n, i) => { if (nw.layout === '2x2') { if (!n.torAPort2) n.torAPort2 = 'Eth1/' + (i + 17); if (!n.torBPort2) n.torBPort2 = 'Eth1/' + (i + 17); } });
    if (nw.layout === '2x2' && /^2x 25GbE/.test(l.hardware.dataNics)) l.hardware.dataNics = '4x 25GbE SFP28 (2 dual-port cards)';
    if (nw.layout === '1x2' && /^4x 25GbE/.test(l.hardware.dataNics)) l.hardware.dataNics = '2x 25GbE SFP28';
    return l;
  }
  // Size limits for a lab from a share link, an imported file or saved browser data.
  const LIMITS = { linkChars: 400000, fileBytes: 2000000, nodes: 48, vms: 500, networks: 100, containers: 50, switches: 10, text: 2000 };
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const arrOf = (a, max) => Array.isArray(a) && a.length <= max && a.every(isObj);
  function valid(l) {
    return isObj(l) && l.schema === 1 &&
      ['cluster', 'hardware', 'network', 'storage', 'cvm', 'services', 'pc'].every((k) => isObj(l[k])) &&
      arrOf(l.nodes, LIMITS.nodes) && l.nodes.every((n) => typeof n.id === 'string' && n.id) &&
      arrOf(l.vms, LIMITS.vms) && arrOf(l.switches, LIMITS.switches) && l.switches.every((x) => typeof x.id === 'string') &&
      arrOf(l.network.vmNetworks, LIMITS.networks) && arrOf(l.storage.containers, LIMITS.containers);
  }
  // Validate, sanitize and normalize a lab that came from outside; throws if it is not a usable lab.
  function checkLab(l) {
    if (!valid(l)) throw new Error('not a valid lab (structure or size)');
    return normalize(l);
  }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(lab)); } catch (e) { /* storage may be blocked */ } }

  /* ---------- calculations ---------- */
  const node = (id) => lab.nodes.find((n) => n.id === id);
  const net = (id) => lab.network.vmNetworks.find((n) => n.id === id);
  const vlanText = (v) => {
    if (!v) return '';
    if (v.mgmt) return lab.network.mgmtTagging === 'Tagged' ? 'VLAN ' + lab.network.mgmtVlan : 'VLAN 0 (native ' + lab.network.mgmtVlan + ')';
    return 'VLAN ' + v.vlan;
  };
  const vmsOn = (id) => lab.vms.filter((v) => v.host === id);
  const pcUp = () => !!(lab.pc && lab.pc.deployed !== false);
  // Prism Central sizes per VM: [vCPU, memory GB, disk GB]. Published values differ slightly between pc releases;
  // check the Prism Central release notes for the release you deploy.
  const PC_SIZES = { 'X-Small': [4, 18, 100], Small: [6, 26, 500], Large: [10, 44, 2500], 'X-Large': [14, 60, 2500] };
  const pcScale = () => /^Scale-out/.test(lab.pc.deployment || '');
  const pcHosts = () => (pcScale() ? [lab.pc.host, lab.pc.host2, lab.pc.host3] : [lab.pc.host]);
  const pcVms = () => (pcUp() ? (pcScale() ? 3 : 1) : 0);
  const pcOn = (id) => (pcUp() && pcHosts().includes(id) ? lab.pc : null);
  const cores = () => lab.hardware.sockets * lab.hardware.coresPerSocket;
  const nodeRawTB = () => lab.hardware.diskCount * lab.hardware.diskSizeTB + (Number(lab.hardware.hddCount) || 0) * (Number(lab.hardware.hddSizeTB) || 0);
  const nodeDrives = () => Number(lab.hardware.diskCount) + (Number(lab.hardware.hddCount) || 0);
  /* ---------- external storage (compute cluster) ---------- */
  const EXT = () => window.NBL_EXT || {};
  const isExt = () => lab.storage.mode === 'external';
  const extV = () => EXT()[lab.storage.ext.vendor] || EXT().pure;
  const ipIn = (subnet, host) => { const b = String(subnet || '').split('/')[0].split('.'); if (b.length !== 4) return ''; b[3] = host; return b.join('.'); };
  const extCtx = () => { const e = lab.storage.ext; return Object.assign({}, e, { ipA: (h) => ipIn(e.subnetA, h), ipB: (h) => ipIn(e.subnetB, h) }); };
  const nodeStorIps = (i) => { const e = lab.storage.ext; return extV().paths === 2 ? [ipIn(e.subnetA, 11 + i), ipIn(e.subnetB, 11 + i)] : [ipIn(e.subnetA, 11 + i)]; };
  function defaultExt(vendor, clusterName) {
    const v = (window.NBL_EXT || {})[vendor] || {};
    return { vendor, name: (clusterName || 'NTX') + '-EXT', model: v.model || '', mgmt: '10.10.20.10', user: 'nutanix-svc', capacityTB: 100,
      vlanA: 61, subnetA: '10.1.61.0/24', vlanB: 62, subnetB: '10.1.62.0/24', mtu: 9000,
      realm: 'ntnx-realm', pod: 'ntnx-pod', svm: 'ntnx-svm', exportPaths: ['/vol/ntnx_data'], servicePath: '/vol/ntnx_svc' };
  }
  /* ---------- platforms (NX node types) ---------- */
  const PLATS = () => window.NBL_PLATFORMS || [];
  const platOf = (hw) => PLATS().find((p) => p.model === hw.platform) || null;
  const platform = () => platOf(lab.hardware);
  const blockInfo = () => { const p = platform(); return p ? { u: p.rackU, n: p.nodesPerBlock } : { u: 1, n: 1 }; };
  const closest = (arr, want) => arr.reduce((b, x) => (Math.abs(x - want) < Math.abs(b - want) ? x : b), arr[0]);
  const cleanOpt = (x) => String(x).replace(/^\[[\d, ]+\]\s*x\s*/, '').trim();
  const nicOptions = (p) => p.nicAiom.map((x) => 'AIOM: ' + cleanOpt(x)).concat(p.nicPcie.map((x) => 'PCIe: ' + cleanOpt(x)));
  function applyStorage(hw) {
    const p = platOf(hw); if (!p || !p.storage.length) return;
    if (!p.storage[hw.storageIdx]) hw.storageIdx = 0;
    const st = p.storage[hw.storageIdx], g1 = st.groups[0], g2 = st.groups[1];
    hw.diskType = st.type; hw.diskMedia = g1.media;
    const nz = g1.counts.filter((c) => c > 0);
    hw.diskCount = closest(nz.length ? nz : g1.counts, Number(hw.diskCount) || 6);
    hw.diskSizeTB = closest(g1.sizesTB, Number(hw.diskSizeTB) || 3.84);
    if (g2) { hw.hddMedia = g2.media; hw.hddCount = closest(g2.counts, Number(hw.hddCount) || g2.counts[0]); hw.hddSizeTB = closest(g2.sizesTB, Number(hw.hddSizeTB) || g2.sizesTB[0]); }
    else { hw.hddCount = 0; hw.hddSizeTB = 0; hw.hddMedia = ''; }
  }
  function applyPlatform(hw, model) {
    hw.platform = model;
    const p = platOf(hw);
    if (!p) { if (hw.model && /^NX-/.test(hw.model)) hw.model = 'Generic node'; return; }
    hw.model = p.model;
    hw.sockets = p.sockets;
    if (p.cpus.length) {
      const want = Number(hw.coresPerSocket) || 24;
      const cpu = p.cpus.reduce((b, c) => (Math.abs(c.cores - want) < Math.abs(b.cores - want) ? c : b), p.cpus[0]);
      hw.cpuName = cpu.name; hw.coresPerSocket = cpu.cores;
    } else hw.cpuName = p.cpuFamilies[0] || '';
    if (p.memoryGB.length) hw.ramGB = closest(p.memoryGB, Number(hw.ramGB) || 1024);
    let si = p.storage.findIndex((x) => x.type === 'All NVMe'); if (si < 0) si = 0;
    hw.storageIdx = si; applyStorage(hw);
    const nics = nicOptions(p);
    const want = /25/.test(String(hw.dataNics)) ? nics.find((x) => /PCIe: .*25\/10GbE, 2-port SFP28/.test(x)) : null;
    hw.dataNics = want || nics[0] || '';
    hw.bmc = p.nicBoard.join('; ');
    hw.bootDevice = p.boot;
    hw.gpu = 'None';
  }
  /* ---------- rear panel and port plan ---------- */
  const rearOf = (p) => (p && window.NBL_REAR ? window.NBL_REAR[p.model] : null);
  function portPlan() {
    const p = platform(), rl = rearOf(p); if (!rl) return null;
    const hw = lab.hardware, two = lab.network.layout === '2x2', need = two ? 4 : 2;
    const opt = String(hw.dataNics || '');
    const items = rl.items || rl.node;
    const nicSlots = items.filter((i) => i.k === 'slot' && i.nic).sort((a, b) => a.nic - b.nic);
    let cards = [], per = 2, kind = 'pcie';
    if (/^AIOM/.test(opt)) {
      kind = 'aiom';
      cards = items.filter((i) => i.k === 'aiom').sort((a, b) => (a.id === 'AIOM' ? 0 : 1) - (b.id === 'AIOM' ? 0 : 1));
      per = /\+ 2P/.test(opt) ? 4 : 2;
    } else {
      per = /4-port|\b4P\b/i.test(opt) ? 4 : 2;
      cards = nicSlots;
    }
    if (!cards.length) return null;
    const used = cards.slice(0, Math.min(cards.length, Math.ceil(need / per)));
    const name = (c, i) => (c.k === 'slot' ? 'NIC' + c.nic : c.id) + '-' + i;
    const order = [];
    for (let i = 1; i <= per; i++) used.forEach((c) => order.push({ item: c, i, name: name(c, i) }));
    let ports = order.slice(0, need);
    if (ports.length < need && kind === 'aiom' && nicSlots.length) {
      const c = nicSlots[0]; used.push(c);
      for (let i = 1; ports.length < need; i++) ports.push({ item: c, i, name: name(c, i), extra: 1 });
    }
    return { per, kind, used, ports, ipmi: items.find((i) => i.k === 'ipmi') };
  }
  function rearSVG(p, rl, blockNodes) {
    const W = 920, H = Math.round(W * (rl.u * 1.75 / 17.2) * (rl.u >= 4 ? 1 : 1.5));
    const plan = portPlan();
    const two = lab.network.layout === '2x2';
    const fields = two ? ['torAPort', 'torBPort', 'torAPort2', 'torBPort2'] : ['torAPort', 'torBPort'];
    const sws = two ? ['torA', 'torB', 'torA', 'torB'] : ['torA', 'torB'];
    const swName = (id) => (lab.switches.find((x) => x.id === id) || {}).name || id;
    const areas = rl.nodes || [{ n: 'A', x: 0, y: 0, w: 1, h: 1 }];
    const single = areas.length === 1;
    const its = rl.items || rl.node;
    const art = rl.art;
    let s = `<svg class="diagram rear${art ? ' art' : ''}" viewBox="0 -18 ${W} ${H + 40}">` +
      (art ? `<image href="${esc(art)}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none"/>` : `<rect x="0" y="0" width="${W}" height="${H}" rx="5" class="rearbox"/>`);
    const tt = (t) => `<title>${esc(t)}</title>`;
    function ports(it, X, Y, Wd, Ht, nd, n) {
      let out = '';
      const vert = it.vertical;
      const len = vert ? Ht : Wd;
      const pw = Math.max(6, Math.min(26, (len - 8) / n - 4)), ph = Math.max(6, Math.min(16, (vert ? Wd : Ht) * 0.45));
      for (let j = 0; j < n; j++) {
        const num = it.rtl ? n - j : j + 1;
        const off = 4 + (len - 8 - n * (pw + 4)) / 2 + j * (pw + 4) + 2;
        const px = vert ? X + (Wd - ph) / 2 : X + off, py = vert ? Y + off : Y + Ht - ph - 3;
        const k = plan && nd ? plan.ports.findIndex((q) => q.item === it && q.i === num) : -1;
        const cls = k >= 0 ? (sws[k] === 'torA' ? 'p-a' : 'p-b') : 'p-off';
        const w = vert ? ph : pw, h = vert ? pw : ph;
        out += `<rect x="${px}" y="${py}" width="${w}" height="${h}" rx="1.5" class="rport ${cls}">${tt((it.id || it.l) + ' port ' + num + (k >= 0 ? ': ' + swName(sws[k]) + ' ' + nd[fields[k]] : ''))}</rect>`;
        if (!vert && pw >= 12) out += `<text x="${px + pw / 2}" y="${py + ph - 3}" class="t-small" text-anchor="middle" style="font-size:8px">${num}</text>`;
        if (k >= 0 && single) out += `<text x="${px + w / 2}" y="${Y - 4 - (j % 2) * 10}" class="t-mono" text-anchor="middle" style="font-size:9px">${esc(swName(sws[k]) + ' ' + nd[fields[k]])}</text>`;
      }
      return out;
    }
    function item(it, a, nd) {
      const X = (a.x + it.x * a.w) * W, Y = (a.y + it.y * a.h) * H, Wd = it.w * a.w * W, Ht = it.h * a.h * H;
      const used = plan && nd && plan.used.includes(it);
      let cls = 'r-misc', body = '', label = it.l;
      const gpu = it.k === 'slot' && !it.nic && /GPU/.test(it.l) && lab.hardware.gpu && lab.hardware.gpu !== 'None';
      if (it.k === 'psu') cls = it.empty ? 'r-slot' : 'r-psu';
      else if (it.k === 'slot') {
        cls = used ? 'r-card' : (gpu ? 'r-gpu' : 'r-slot');
        if (used) body = ports(it, X, Y, Wd, Ht, nd, plan.per);
      } else if (it.k === 'aiom' || it.k === 'lom') {
        cls = 'r-card';
        body = ports(it, X, Y, Wd, Ht, nd, used && plan.kind === 'aiom' && it.k === 'aiom' ? plan.per : it.ports || 2);
      } else if (it.k === 'ipmi') {
        cls = nd ? 'r-ipmi' : 'r-misc';
        if (nd && single) body = `<text x="${X + Wd / 2}" y="${Y - 4}" class="t-mono" text-anchor="middle" style="font-size:9px">${esc(swName('oob') + ' ' + nd.oobPort)}</text>`;
      }
      let t = `<g>${tt(it.l + (it.note ? '. ' + it.note : ''))}`;
      if (art) { // the artwork draws the hardware; only state goes on top of it
        t += `<rect x="${X}" y="${Y}" width="${Wd}" height="${Ht}" rx="2" class="r-hit"/>`;
        if (it.k === 'slot' && used) t += `<rect x="${X}" y="${Y}" width="${Wd}" height="${Ht}" rx="2" class="r-card-on"/>`;
        else if (gpu) t += `<rect x="${X}" y="${Y}" width="${Wd}" height="${Ht}" rx="2" class="r-gpu-on"/>`;
        else if (it.k === 'ipmi' && nd) t += `<rect x="${X - 1}" y="${Y - 1}" width="${Wd + 2}" height="${Ht + 2}" rx="3" class="r-ipmi-on"/>`;
      } else t += `<rect x="${X}" y="${Y}" width="${Wd}" height="${Ht}" rx="2" class="${cls}"/>`;
      const fs = Wd > 120 ? 10 : 9;
      if (Wd > 34 && Ht > 12 && !it.vertical) t += `<text x="${X + 4}" y="${Y + fs + 2}" class="t-small" style="font-size:${fs}px">${esc(Wd < 70 ? label.split(' ')[0] : label)}</text>`;
      if (it.vertical) t += `<text x="${X + Wd / 2}" y="${Y + 12}" class="t-small" text-anchor="middle" style="font-size:9px">${esc(label.replace(/^Slot (\d+).*/, '$1'))}</text>`;
      return t + body + '</g>';
    }
    (rl.shared || []).forEach((it) => { s += item(it, { x: 0, y: 0, w: 1, h: 1 }, null); });
    areas.forEach((a) => {
      const nd = blockNodes['ABCD'.indexOf(a.n)];
      if (rl.nodes && !(art && !nd)) s += `<rect x="${a.x * W + 2}" y="${a.y * H + 2}" width="${a.w * W - 4}" height="${a.h * H - 4}" rx="3" class="r-area${nd ? '' : ' empty'}"/>` + T(a.x * W + a.w * W - 6, a.y * H + 14, 'Node ' + a.n + (nd ? ': ' + nd.name : ' (empty)'), 't-small t-title', 'end');
      if (rl.nodes && !nd) { if (art) s += `<rect x="${a.x * W + 2}" y="${a.y * H + 2}" width="${a.w * W - 4}" height="${a.h * H - 4}" rx="3" class="r-empty"/>` + T(a.x * W + a.w * W - 6, a.y * H + 14, 'Node ' + a.n + ' (empty)', 't-small t-title', 'end'); return; }
      its.forEach((it) => { s += item(it, a, nd || null); });
    });
    return s + '</svg>';
  }
  function decodeModel(m) {
    const r = /^NX-(\d)(\d)(\d)(\d)([A-Z]*)-G(\d+)$/.exec(m); if (!r) return null;
    const miss = 'not in the naming legend';
    const fam = { 1: 'Entry-level and ROBO', 3: 'Balanced compute and storage', 8: 'High performance', 9: 'Accelerated system' };
    const ch = { 2: '1U-1NS', 3: '2U-2N', 5: '2U-1N', 6: '2U-4N', 7: '1U-1N' };
    const dk = { 0: '2.5 in. disks', 1: 'E1.S disks', 3: 'E3.S disks', 5: '3.5 in. disks' };
    const pt = { S: 'single socket', A: 'AMD platform', G: 'GPU platform' };
    const gen = { 8: 'Intel Ice Lake', 9: 'Intel Sapphire Rapids and AMD Genoa', 10: 'Intel Granite Rapids and AMD Turin' };
    return [['Series ' + r[1], fam[r[1]] || miss], ['Nodes digit ' + r[2], /[1-4]/.test(r[2]) ? r[2] + ' node' + (r[2] === '1' ? '' : 's') : miss], ['Chassis digit ' + r[3], ch[r[3]] || miss], ['Disk digit ' + r[4], dk[r[4]] || miss],
      ['Platform type', r[5] ? r[5].split('').map((c) => pt[c] || c).join(', ') : 'Intel, dual socket'], ['Generation G' + r[6], gen[r[6]] || miss]];
  }
  const ft = () => (Number(lab.cluster.rf) === 3 ? 2 : 1);

  function hostUse(id) {
    const vms = vmsOn(id);
    const pc = pcOn(id);
    return {
      vcpuVm: vms.reduce((a, v) => a + Number(v.vcpu), 0),
      ramVm: vms.reduce((a, v) => a + Number(v.ramGB), 0),
      vcpuPc: pc ? Number(pc.vcpu) : 0,
      ramPc: pc ? Number(pc.ramGB) : 0,
      vcpuCvm: Number(lab.cvm.vcpu),
      ramCvm: Number(lab.cvm.ramGB)
    };
  }
  function clusterNums() {
    const n = lab.nodes.length;
    const ramTotal = n * lab.hardware.ramGB;
    const ramCvm = n * lab.cvm.ramGB;
    const ramWork = lab.vms.reduce((a, v) => a + Number(v.ramGB), 0) + pcVms() * Number(lab.pc.ramGB);
    const vcpuWork = lab.vms.reduce((a, v) => a + Number(v.vcpu), 0) + pcVms() * Number(lab.pc.vcpu);
    const haRam = (n - ft()) * (lab.hardware.ramGB - lab.cvm.ramGB);
    const ext = isExt();
    const raw = ext ? Number(lab.storage.ext.capacityTB) || 0 : n * nodeRawTB();
    const rf = Number(lab.cluster.rf);
    const reserve = ext ? 0 : ft() * nodeRawTB();
    const usable = ext ? raw : Math.max(0, (raw - reserve) * (1 - lab.storage.planningOverheadPct / 100) / rf);
    const prov = lab.vms.reduce((a, v) => a + Number(v.diskGB), 0) / 1000;
    return { n, ramTotal, ramCvm, ramWork, vcpuWork, haRam, raw, reserve, usable, prov, coresTotal: n * cores() };
  }

  /* ---------- svg helpers ---------- */
  const R = (x, y, w, h, cls, rx = 6) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" class="${cls}"/>`;
  const T = (x, y, t, cls = '', anchor = 'start') => `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}">${esc(t)}</text>`;
  const L = (x1, y1, x2, y2, cls) => `<path d="M${x1} ${y1} L${x2} ${y2}" class="${cls}"/>`;
  const C = (x1, y1, x2, y2, cls) => { const m = (y1 + y2) / 2; return `<path d="M${x1} ${y1} C${x1} ${m} ${x2} ${m} ${x2} ${y2}" class="${cls}"/>`; };
  const isSel = (type, id) => sel && sel.type === type && sel.id === id;
  const G = (type, id, inner) => `<g class="obj${isSel(type, id) ? ' sel' : ''}" data-type="${type}" data-id="${esc(id)}">${inner}</g>`;
  const defs = `<defs><marker id="arrowhead" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="currentColor" style="fill:var(--vm)"/></marker></defs>`;
  // lane order that keeps orthogonal cables from crossing: cables are {tx: x at top end, bx: x at bottom end}
  const laneOrder = (cables) => {
    const idx = cables.map((c, i) => i);
    const left = idx.filter((i) => cables[i].bx < cables[i].tx).sort((a, b) => cables[a].tx - cables[b].tx);
    const right = idx.filter((i) => cables[i].bx >= cables[i].tx).sort((a, b) => cables[b].tx - cables[a].tx);
    const lanes = []; left.concat(right).forEach((i, k) => { lanes[i] = k; });
    return lanes;
  };
  const head = (title, text, actions = '') => `<div class="view-head"><div><h2>${esc(title)}</h2><p>${text}</p></div><div>${actions}</div></div>`;

  /* ---------- views ---------- */
  const VIEWS = {};
  const isoCtx = () => ({ lab, fail, vmsOn, pcOn, pcUp, nodeDrives, ext: () => (isExt() ? { name: lab.storage.ext.name, label: extV().short, protocol: extV().protocol } : null) });
  VIEWS.iso = () => window.NBL_ISO.overview(isoCtx());
  VIEWS.tour = () => window.NBL_ISO.tour(isoCtx());

  /* Rack positions: switches at U42-U40, node blocks stacked down from U38. */
  const RACK_UNITS = 42, NODE_TOP_U = 38;
  const ruLabel = (top, bot) => top === bot ? 'U' + top : 'U' + bot + '-' + top;
  function rackLayout() {
    const bi = blockInfo(), blocks = [], ruOf = {};
    let curU = NODE_TOP_U, overflow = 0;
    for (let b = 0; b * bi.n < lab.nodes.length; b++) {
      const inBlock = lab.nodes.slice(b * bi.n, b * bi.n + bi.n);
      const botU = curU - bi.u + 1;
      if (botU < 1) { overflow += inBlock.length; continue; }
      blocks.push({ top: curU, bot: botU, nodes: inBlock });
      inBlock.forEach((n, k) => { ruOf[n.id] = ruLabel(curU, botU) + (bi.n > 1 ? ', slot ' + (k + 1) + ' of ' + bi.n : ''); });
      curU -= bi.u;
    }
    const lowest = blocks.length ? blocks[blocks.length - 1].bot : NODE_TOP_U + 1;
    return { bi, blocks, ruOf, overflow, lowest };
  }
  const nodeRU = (id) => rackLayout().ruOf[id] || 'not racked';

  VIEWS.physical = function () {
    const rk = rackLayout(), bi = rk.bi;
    // Show only the occupied part of the rack: U42 down to the lowest node, plus one free unit below it.
    const minU = Math.max(1, rk.lowest - 1), shownU = RACK_UNITS - minU + 1;
    const U = 20, top = 24, x0 = 50, rw = 330, gap = minU > 1 ? 26 : 0;
    const uy = (u) => top + (RACK_UNITS - u) * U;
    const rackH = shownU * U;
    let s = `<svg class="diagram" viewBox="0 0 ${x0 + rw + 90} ${top + rackH + gap + 30}">`;
    s += R(x0 - 10, top - 10, rw + 20, rackH + 20, 'rack', 4);
    for (let u = RACK_UNITS; u >= minU; u--) {
      s += `<rect x="${x0}" y="${uy(u)}" width="${rw}" height="${U}" class="unit"/>`;
      s += T(x0 - 16, uy(u) + 14, u, 't-muted t-small', 'end');
    }
    const swU = { torA: 42, torB: 41, oob: 40 };
    lab.switches.forEach((sw) => {
      const su = swU[sw.id] || 39, y = uy(su) + 1;
      let inner = R(x0 + 2, y, rw - 4, U - 2, 'sw', 3) + T(x0 + 10, y + 13, sw.name, 't-small t-title');
      const ports = sw.id === 'oob' ? 24 : 32;
      for (let p = 0; p < ports; p++) inner += `<rect x="${x0 + 90 + p * 7}" y="${y + 5}" width="5" height="8" class="port"/>`;
      s += G('switch', sw.id, inner);
      s += T(x0 + rw + 18, y + 13, 'U' + su, 't-mono t-small');
    });
    rk.blocks.forEach((blk) => {
      const curU = blk.top, inBlock = blk.nodes;
      const by = uy(curU) + 1, bh = bi.u * U - 2;
      if (bi.n > 1) s += G('hardware', 'hw', R(x0 + 2, by, rw - 4, bh, 'sw', 3));
      s += T(x0 + rw + 18, by + Math.min(bh / 2 + 4, 13), ruLabel(blk.top, blk.bot), 't-mono t-small');
      const cwid = (rw - 4) / bi.n;
      inBlock.forEach((n, k) => {
        const down = fail.nodes.has(n.id);
        const nx = x0 + 2 + k * cwid + (bi.n > 1 ? 2 : 0), nw = cwid - (bi.n > 1 ? 4 : 0), ny = by + (bi.n > 1 ? 2 : 0), nh = bh - (bi.n > 1 ? 4 : 0);
        let inner = R(nx, ny, nw, nh, 'node-box' + (down ? ' down' : ''), 3);
        inner += `<circle cx="${nx + 9}" cy="${ny + 8}" r="3" class="${down ? 'led-bad' : 'led-ok'}"/>`;
        inner += T(nx + 17, ny + 12, n.name, 't-small t-title');
        const drives = isExt() ? 0 : nodeDrives(), wide = bi.u === 1 && bi.n === 1;
        // A right-hand note only fits beside the host name in wide slots; narrow 2U2N or 2U4N slots put it on a second line.
        const besideName = (txt) => nw - 17 - n.name.length * 6.5 - 8 >= txt.length * 5.5;
        const note = (txt) => besideName(txt) ? T(nx + nw - 6, ny + 12, txt, 't-muted t-small', 'end') : (nh >= 28 ? T(nx + 17, ny + 25, txt, 't-muted t-small') : '');
        if (isExt()) inner += note('boot only');
        const bw = wide ? 10 : 8, bhh = wide ? 12 : 8, sx = wide ? 13 : 10, sy = wide ? 14 : 10;
        const bx0 = wide ? nx + 105 : nx + 5, by0 = wide ? ny + 2 : ny + 15;
        const cols = Math.max(1, Math.floor(((wide ? nw - 110 : nw - 8)) / sx));
        const rows = Math.max(1, Math.floor((ny + nh - by0 + 1) / sy));
        const shown = Math.min(drives, cols * rows);
        for (let d = 0; d < shown; d++) inner += `<rect x="${bx0 + (d % cols) * sx}" y="${by0 + Math.floor(d / cols) * sy}" width="${bw}" height="${bhh}" rx="1.5" class="bay${d >= lab.hardware.diskCount ? ' hdd' : ''}"/>`;
        if (drives > shown) inner += besideName('+' + (drives - shown)) ? T(nx + nw - 4, ny + 12, '+' + (drives - shown), 't-muted t-small', 'end') : '';
        s += G('node', n.id, inner);
      });
    });
    if (rk.overflow) s += T(x0 + rw / 2, uy(minU) + 14, rk.overflow + ' node(s) do not fit in this rack', 't-small', 'middle');
    if (minU > 1) {
      // Torn-edge marker for the hidden empty units below the cluster.
      const yb = top + rackH + 10;
      let zz = `M${x0 - 10} ${yb}`;
      for (let i = 0, x = x0 - 10; x < x0 + rw + 10; i++) { x = Math.min(x + 12, x0 + rw + 10); zz += ` L${x} ${yb + (i % 2 ? 0 : 6)}`; }
      s += `<path d="${zz}" class="wire" />`;
      s += T(x0 + rw / 2, yb + 22, 'U1 to U' + (minU - 1) + ' empty (' + (minU - 1) + 'U free), not shown', 't-muted t-small', 'middle');
    }
    s += T(x0 + rw / 2, top + rackH + gap + 24, '42U rack, front view (' + (platform() ? platform().formFactor + ' ' + platform().model : 'generic 1U nodes') + ')', 't-muted', 'middle');
    s += '</svg>';

    const two = lab.network.layout === '2x2', rlT = rk;
    let t = `<table class="grid"><thead><tr><th>Node</th><th>RU</th><th>TOR-A${two ? ' (vs0 / vs1)' : ''}</th><th>TOR-B${two ? ' (vs0 / vs1)' : ''}</th><th>OOB</th><th>AHV host</th><th>CVM</th><th>IPMI</th></tr></thead><tbody>`;
    lab.nodes.forEach((n) => {
      t += `<tr class="click${isSel('node', n.id) ? ' sel' : ''}" data-type="node" data-id="${esc(n.id)}"><td><b>${esc(n.name)}</b></td><td class="mono">${esc(rlT.ruOf[n.id] || 'not racked')}</td><td class="mono">${esc(n.torAPort)}${two ? ' / ' + esc(n.torAPort2 || '') : ''}</td><td class="mono">${esc(n.torBPort)}${two ? ' / ' + esc(n.torBPort2 || '') : ''}</td><td class="mono">${esc(n.oobPort)}</td><td class="mono">${esc(n.hostIp)}</td><td class="mono">${esc(n.cvmIp)}</td><td class="mono">${esc(n.ipmiIp)}</td></tr>`;
    });
    t += '</tbody></table>';
    t = '<div style="overflow-x:auto">' + t + '</div>';

    const hw = lab.hardware, pl = platform(), blocks = Math.ceil(lab.nodes.length / blockInfo().n);
    const cards = `<div class="cards">
      <div class="card obj" data-type="hardware" data-id="hw"><div class="lbl">Node type</div><div><b>${esc(hw.model)}</b></div><div class="lbl">${pl ? esc(pl.formFactor + ', ' + (pl.nodesPerBlock > 1 ? pl.nodesPerBlock + ' nodes per block' : '1 node per block')) : 'generic values'}</div></div>
      <div class="card obj" data-type="hardware" data-id="hw"><div class="lbl">CPU per node</div><div class="big">${hw.sockets} x ${hw.coresPerSocket}c</div><div class="lbl">${esc(hw.cpuName || '')} ${cores()} physical cores</div></div>
      <div class="card obj" data-type="hardware" data-id="hw"><div class="lbl">Memory per node</div><div class="big">${fmt(hw.ramGB, 0)} GB</div></div>
      ${isExt() ? `<div class="card obj" data-type="extstore" data-id="ext"><div class="lbl">Data drives per node</div><div class="big">None</div><div class="lbl">Boot device only. VM data on ${esc(extV().short)} over ${esc(extV().protocol)}</div></div>` : `<div class="card obj" data-type="hardware" data-id="hw"><div class="lbl">Data drives per node</div><div class="big">${hw.diskCount} x ${hw.diskSizeTB} TB</div>${Number(hw.hddCount) ? `<div class="lbl">+ ${hw.hddCount} x ${hw.hddSizeTB} TB ${esc(hw.hddMedia || 'HDD')}</div>` : ''}<div class="lbl">${esc(hw.diskType)}, boot on ${esc(hw.bootDevice)}</div></div>`}
      <div class="card obj" data-type="hardware" data-id="hw"><div class="lbl">NICs per node</div><div><b>${esc(hw.dataNics)}</b></div><div class="lbl">${esc(hw.bmc)}</div></div>
      ${pl && pl.powerTypicalVA ? `<div class="card obj" data-type="hardware" data-id="hw"><div class="lbl">Rack space and power (${blocks} block${blocks === 1 ? '' : 's'})</div><div class="big">${blocks * pl.rackU}U</div><div class="lbl">${fmt(blocks * pl.powerTypicalVA, 0)} VA typical, ${fmt(blocks * pl.powerMaxVA, 0)} VA max${pl.sys && pl.sys.powerSupply && pl.sys.powerSupply.length ? '<br>' + esc(pl.sys.powerSupply.join('; ')) + ' per block' + (pl.sys.psu ? (pl.sys.psu.redundant110V === 'Yes' ? ', redundant at 110 V and 208-240 V' : (pl.sys.psu.redundant208to240V === 'Yes' ? ', redundant only at 208-240 V' : ', not redundant')) : '') : ''}</div></div>` : ''}
      ${hw.gpu && hw.gpu !== 'None' ? `<div class="card obj" data-type="hardware" data-id="hw"><div class="lbl">GPU per node</div><div><b>${esc(hw.gpu)}</b></div></div>` : ''}
    </div>`;

    let rear = '';
    const rl = rearOf(pl);
    if (rl && lab.nodes.length) {
      const npb = blockInfo().n;
      const si = sel && sel.type === 'node' ? lab.nodes.findIndex((x) => x.id === sel.id) : -1;
      const b = si >= 0 ? Math.floor(si / npb) : 0;
      const bn = lab.nodes.slice(b * npb, b * npb + npb);
      const plan = portPlan();
      rear = `<div class="rearwrap"><h3 style="margin:16px 0 2px">${rl.frontIO ? 'I/O panel (front of chassis)' : 'Rear panel'}: ${esc(pl.model)}, block ${b + 1} (${esc(bn.map((x) => x.name).join(', '))})</h3>` +
        `<p class="muted" style="margin:0 0 6px">Drawn from the back panel figure in the Nutanix system specifications; approximate, not to scale. Hover a component for its name. ${npb > 1 || lab.nodes.length > 1 ? 'Click a node in the rack to show its block. ' : ''}${rl.frontIO ? 'This model has its I/O ports on the front. ' : ''}</p>` +
        rearSVG(pl, rl, bn) +
        `<div class="legend"><span><i style="background:var(--link-a)"></i>Cabled to TOR-A</span><span><i style="background:var(--link-b)"></i>Cabled to TOR-B</span><span><i style="background:var(--ipmi)"></i>Cabled to OOB (IPMI)</span><span><i style="background:var(--infra-soft);border:1px solid var(--infra)"></i>Card installed</span><span><i style="${rl.art ? 'background:#48484a;border:1px solid #0f0f10' : 'border:1px dashed var(--muted)'}"></i>Empty slot</span></div>` +
        (plan ? `<p class="muted" style="font-size:12.5px;margin:0">Data uplinks: ${esc(plan.ports.map((q) => q.name).join(', '))}. ${plan.kind === 'aiom' ? 'AIOM ports are used for data; AIOM port 1 is shared with IPMI.' : (plan.used.length > 1 ? 'Each bond spans two NIC cards, so a card failure does not take down a bond.' : 'Both uplinks are on NIC 1; pick four uplinks or a second card for card-level redundancy.')}${plan.ports.some((q) => q.extra) ? ' The AIOM has only two ports, so NIC 1 carries the second bond.' : ''} ${rl.notes ? esc(rl.notes) : ''}</p>` : '') + '</div>';
    }
    return head('Physical view', `${lab.nodes.length} ${esc(hw.model)} node${lab.nodes.length === 1 ? '' : 's'}${pl ? ' (' + esc(pl.formFactor) + ')' : ''}, two data top-of-rack switches and one out-of-band switch for IPMI. ${lab.network.layout === '2x2' ? 'Each node has two data uplinks to each ToR (one per bond)' : 'Each node has one data uplink to each ToR'} and one BMC link to the OOB switch.`, '<button class="btn" data-act="addNode">Add node</button>') +
      `<div class="two"><div>${s}</div><div><h3 style="margin:0">Cabling and addressing</h3><p class="muted" style="margin:2px 0 0">Click a row to edit the node, its ports and IP addresses.</p>${t}${cards}</div></div>` + rear;
  };

  VIEWS.network = function () {
    const two = lab.network.layout === '2x2';
    const n = lab.nodes.length, cw = two ? 270 : 200, gap = two ? 16 : 18;
    const hx = (i) => 20 + i * (cw + gap);
    const HH = 312;
    const vs0 = String(lab.network.virtualSwitch).split(' ')[0];
    const vs1 = String(lab.network.vmSwitch || 'vs1').split(' ')[0];
    // host port positions relative to host x: [label, offset, switch, node field]
    const ports = two
      ? [['A1', 8, 'torA', 'torAPort'], ['B1', 56, 'torB', 'torBPort'], ['A2', 112, 'torA', 'torAPort2'], ['B2', 160, 'torB', 'torBPort2']]
      : [['25G-A', 14, 'torA', 'torAPort'], ['25G-B', 74, 'torB', 'torBPort']];
    const plan = portPlan();
    if (plan) ports.forEach((pp, ix) => { if (plan.ports[ix]) pp[0] = plan.ports[ix].name; });
    const bmcLbl = plan && plan.ipmi ? 'IPMI' : 'BMC';
    const pw = two ? 44 : 50;
    const bmcX = cw - (two ? 54 : 58);

    // switch geometry: one labeled port per cable, in host order
    const SPW = 52, SPG = 6;
    const torPorts = { torA: [], torB: [] };
    lab.nodes.forEach((nd, i) => ports.forEach((p) => torPorts[p[2]].push({ i, nd, p })));
    const swW = (k) => Math.max(200, k * (SPW + SPG) + 24);
    const wA = swW(torPorts.torA.length), wB = swW(torPorts.torB.length), wO = swW(n);
    const hostsSpan = Math.max(0, n * (cw + gap) - gap);
    const pairW = wA + 90 + wB;
    const x0 = 20 + Math.max(0, (hostsSpan - pairW) / 2);
    const W = Math.max(1000, hostsSpan + 40, x0 + pairW + 20, 20 + wO + 20);
    const SY = 84, SH = 56;
    const torA = { x: x0, y: SY, w: wA }, torB = { x: x0 + wA + 90, y: SY, w: wB };
    const portX = (sw, k) => sw.x + 12 + k * (SPW + SPG);

    // channels: each cable gets its own horizontal lane so no two cables overlap
    const step = 6;
    const topCables = n * ports.length;
    const bandTop = SY + SH + 26;
    const HY = bandTop + topCables * step + 34;
    const oobY = HY + HH + 26 + n * step + 26;
    const oob = { x: 20 + Math.max(0, (hostsSpan - wO) / 2), y: oobY, w: wO };
    const H = oobY + SH + 30;
    const O = (x1, y1, x2, y2, ym, cls) => `<path d="M${x1} ${y1} V${ym} H${x2} V${y2}" class="${cls}"/>`;
    const portLbl = (v) => String(v || '').replace(/^Ethernet/i, 'Eth').replace(/^GigabitEthernet/i, 'Gi');

    let s = `<svg class="diagram" viewBox="0 0 ${W} ${H + 120}" style="min-width:${Math.round(W * 0.72)}px">`;
    const coreX = x0 + pairW / 2;
    s += R(coreX - 110, 12, 220, 40, 'svc') + T(coreX, 30, 'Upstream / core network', 't-title', 'middle') + T(coreX, 45, 'Routed gateways for all VLANs', 't-muted', 'middle');
    s += O(coreX - 40, 52, torA.x + wA / 2, SY, 68, 'wire') + O(coreX + 40, 52, torB.x + wB / 2, SY, 68, 'wire');
    s += L(torA.x + wA, SY + 20, torB.x, SY + 20, 'peer') + T(torA.x + wA + 45, SY + 12, 'MLAG / vPC', 't-muted', 'middle');

    const swBox = (sw, g, list, portsOnTop) => {
      const down = fail.tors.has(sw.id);
      let h = R(g.x, g.y, g.w, SH, 'sw' + (down ? ' down' : '')) + T(g.x + 10, g.y + (portsOnTop ? SH - 10 : 18), sw.name, 't-title') + T(g.x + g.w - 10, g.y + (portsOnTop ? SH - 10 : 18), sw.role, 't-muted', 'end');
      list.forEach((c, k) => {
        const px = portX(g, k), py = portsOnTop ? g.y - 8 : g.y + SH - 22;
        h += `<rect x="${px}" y="${py}" width="${SPW}" height="22" rx="3" class="port"/>` + T(px + SPW / 2, py + 15, portLbl(c.label), 't-mono', 'middle').replace('class="', 'style="font-size:9.5px" class="');
      });
      return G('switch', sw.id, h);
    };
    const swA = lab.switches.find((x) => x.id === 'torA'), swB = lab.switches.find((x) => x.id === 'torB'), swO = lab.switches.find((x) => x.id === 'oob');
    s += swBox(swA, torA, torPorts.torA.map((c) => ({ label: c.nd[c.p[3]] })), false);
    s += swBox(swB, torB, torPorts.torB.map((c) => ({ label: c.nd[c.p[3]] })), false);
    s += swBox(swO, oob, lab.nodes.map((nd) => ({ label: nd.oobPort })), true);

    // data cables (up to the ToRs)
    const top = [];
    ['torA', 'torB'].forEach((sid) => {
      const g = sid === 'torA' ? torA : torB;
      torPorts[sid].forEach((c, k) => top.push({ tx: portX(g, k) + SPW / 2, bx: hx(c.i) + c.p[1] + pw / 2, sid, c }));
    });
    const tl = laneOrder(top);
    top.forEach((t, i) => {
      const isDown = fail.tors.has(t.sid) || fail.nodes.has(t.c.nd.id);
      s += O(t.tx, SY + SH, t.bx, HY - 12, bandTop + tl[i] * step, isDown ? 'wire-down' : (t.sid === 'torA' ? 'wire-a' : 'wire-b'));
    });
    // BMC cables (down to the OOB switch)
    const bot = lab.nodes.map((nd, i) => ({ tx: hx(i) + bmcX + 22, bx: portX(oob, i) + SPW / 2 }));
    const bl = laneOrder(bot);
    bot.forEach((b, i) => { s += O(b.tx, HY + HH + 11, b.bx, oobY - 8, HY + HH + 26 + bl[i] * step, 'wire-ipmi'); });

    lab.nodes.forEach((nd, i) => {
      const x = hx(i), y = HY;
      const down = fail.nodes.has(nd.id), cvmDown = fail.cvms.has(nd.id);
      const vms = vmsOn(nd.id).length + (pcOn(nd.id) ? 1 : 0);
      let h = G('node', nd.id, R(x, y, cw, HH, 'host' + (down ? ' down' : '')) + T(x + 10, y + HH - 12, nd.name, 't-title'));
      ports.forEach((p) => { h += R(x + p[1], y - 12, pw, 22, 'port', 4) + T(x + p[1] + pw / 2, y + 3, p[0], 't-small', 'middle').replace('class="', p[0].length > 5 ? 'style="font-size:9px" class="' : 'class="'); });
      h += R(x + bmcX, y + HH - 11, 44, 22, 'ipmi', 4) + T(x + bmcX + 22, y + HH + 4, bmcLbl, 't-small', 'middle');
      h += T(x + cw - 8, y + HH - 16, 'BMC ' + nd.ipmiIp, 't-mono t-muted', 'end').replace('class="', 'style="font-size:9px" class="');
      const cvmBox = (cx, w) => G('cvm', nd.id, R(cx, y + 158, w, 74, 'cvm' + (cvmDown || down ? ' down' : '')) + T(cx + w / 2, y + 176, 'CVM', 't-title', 'middle') + T(cx + 6, y + 194, 'eth0', 't-muted t-small') + T(cx + 6, y + 207, nd.cvmIp, 't-mono') + T(cx + 6, y + 224, 'eth1 192.168.5.2', 't-small'));
      const uvmBox = (cx, w) => G('vmsof', nd.id, R(cx, y + 158, w, 74, 'uvm' + (down ? ' down' : '')) + T(cx + w / 2, y + 184, 'User VMs', 't-small t-title', 'middle') + T(cx + w / 2, y + 206, vms, 't-title', 'middle').replace('t-title', 't-title" style="font-size:20px') + T(cx + w / 2, y + 224, 'on this host', 't-muted', 'middle'));
      if (two) {
        const bw = 96, b0 = x + 8, b1 = x + 112;
        h += L(x + 30, y + 10, b0 + 30, y + 48, 'wire') + L(x + 78, y + 10, b0 + 66, y + 48, 'wire');
        h += L(x + 134, y + 10, b1 + 30, y + 48, 'wire') + L(x + 182, y + 10, b1 + 66, y + 48, 'wire');
        h += G('netcfg', 'bond', R(b0, y + 48, bw, 36, 'br') + T(b0 + bw / 2, y + 63, 'br0-up bond', 't-small t-title', 'middle') + T(b0 + bw / 2, y + 77, lab.network.bondMode, 't-muted', 'middle'));
        h += G('netcfg', 'bond1', R(b1, y + 48, bw, 36, 'uvm') + T(b1 + bw / 2, y + 63, 'br1-up bond', 't-small t-title', 'middle') + T(b1 + bw / 2, y + 77, lab.network.vmBondMode, 't-muted', 'middle'));
        h += L(b0 + bw / 2, y + 84, b0 + bw / 2, y + 96, 'wire') + L(b1 + bw / 2, y + 84, b1 + bw / 2, y + 96, 'wire');
        h += G('netcfg', 'vs', R(b0, y + 96, bw, 42, 'br') + T(b0 + bw / 2, y + 113, 'br0 / ' + vs0, 't-small t-title', 'middle') + T(b0 + bw / 2, y + 130, nd.hostIp, 't-mono', 'middle'));
        h += G('netcfg', 'vs1', R(b1, y + 96, bw, 42, 'uvm') + T(b1 + bw / 2, y + 113, 'br1 / ' + vs1, 't-small t-title', 'middle') + T(b1 + bw / 2, y + 130, 'VM traffic only', 't-muted', 'middle'));
        h += L(b0 + bw / 2, y + 138, b0 + bw / 2, y + 158, 'wire') + L(b1 + bw / 2, y + 138, b1 + bw / 2, y + 158, 'wire');
        h += cvmBox(b0, bw) + uvmBox(b1, bw);
        h += L(b0 + bw / 2, y + 232, b0 + bw / 2, y + 246, 'wire');
        h += R(b0, y + 246, bw, 36, 'svc') + T(b0 + bw / 2, y + 261, 'virbr0', 't-small', 'middle') + T(b0 + bw / 2, y + 275, '192.168.5.1', 't-mono t-muted', 'middle');
        h += T(b1 + bw / 2, y + 258, 'Host and CVM', 't-muted', 'middle') + T(b1 + bw / 2, y + 272, `use ${vs0}`, 't-muted', 'middle');
      } else {
        h += L(x + 39, y + 10, x + 69, y + 50, 'wire') + L(x + 99, y + 10, x + 99, y + 50, 'wire');
        h += G('netcfg', 'bond', R(x + 10, y + 50, cw - 20, 28, 'br') + T(x + cw / 2, y + 68, 'br0-up bond: ' + lab.network.bondMode, 't-small', 'middle'));
        h += L(x + cw / 2, y + 78, x + cw / 2, y + 96, 'wire');
        h += G('netcfg', 'vs', R(x + 10, y + 96, cw - 20, 42, 'br') + T(x + cw / 2, y + 113, 'br0  (virtual switch ' + vs0 + ')', 't-small t-title', 'middle') + T(x + cw / 2, y + 130, 'AHV host ' + nd.hostIp, 't-mono', 'middle'));
        h += L(x + 56, y + 138, x + 56, y + 158, 'wire') + L(x + 149, y + 138, x + 149, y + 158, 'wire');
        h += cvmBox(x + 10, 92) + uvmBox(x + 108, 82);
        h += L(x + 56, y + 232, x + 56, y + 246, 'wire');
        h += R(x + 10, y + 246, cw - 20, 34, 'svc') + T(x + cw / 2, y + 261, 'virbr0  192.168.5.1', 't-small', 'middle') + T(x + cw / 2, y + 274, 'internal host to CVM link', 't-muted', 'middle').replace('class="', 'style="font-size:9.5px" class="');
      }
      s += h;
    });

    const ly = H + 20;
    s += T(20, ly, 'Networks (click to edit)', 't-title');
    const chips = [
      { type: 'netcfg', id: 'mgmt', label: `Mgmt VLAN ${lab.network.mgmtVlan}  ${lab.network.mgmtSubnet}  (${lab.network.mgmtTagging})${two ? '  on ' + vs0 : ''}`, cls: 'br' },
      { type: 'netcfg', id: 'ipmi', label: `IPMI VLAN ${lab.network.ipmiVlan}  ${lab.network.ipmiSubnet}`, cls: 'ipmi' }
    ].concat(lab.network.vmNetworks.map((v) => ({ type: 'vmnet', id: v.id, label: `${v.name}  ${vlanText(v)}  ${v.subnet}${two ? '  on ' + (v.vs || 'vs0') : ''}`, cls: 'uvm' })));
    let cx = 20, cy = ly + 12;
    chips.forEach((c) => {
      const w = c.label.length * 6.4 + 20;
      if (cx + w > W - 20) { cx = 20; cy += 34; }
      s += G(c.type, c.id, R(cx, cy, w, 26, c.cls, 13) + T(cx + w / 2, cy + 17, c.label, 't-small', 'middle'));
      cx += w + 10;
    });
    s += '</svg>';
    const text = two
      ? `Each AHV host has four 25GbE ports in two bonds, with one port of each bond on each ToR. br0-up (${esc(lab.network.bondMode)}) backs ${esc(vs0)} and carries the AHV host, CVM and management VLAN. br1-up (${esc(lab.network.vmBondMode)}) backs ${esc(vs1)} and carries only user VM VLANs, which keeps storage replication traffic separate from VM traffic. Each CVM also has a private link to its own host through virbr0. MTU ${esc(lab.network.mtu)}.`
      : `Each AHV host connects both 25GbE ports to one bond (br0-up) on bridge br0, which backs virtual switch ${esc(vs0)}. The CVM and AHV host share the management VLAN. Each CVM also has a private link to its own host on 192.168.5.0/24 through virbr0, which never leaves the host. MTU ${esc(lab.network.mtu)}.`;
    return head('Network view', text, '<button class="btn" data-act="addNet">Add VM network</button>') + s;
  };

  VIEWS.storage = function () {
    if (isExt()) return storageExtView();
    const n = lab.nodes.length, cw = 150, gap = 14;
    const W = Math.max(900, n * (cw + gap) + 40);
    const hx = (i) => 20 + i * (cw + gap);
    const rf = Number(lab.cluster.rf);
    let s = `<svg class="diagram" viewBox="0 0 ${W} 440">${defs}`;
    // containers
    const ctrs = lab.storage.containers;
    const ctrW = Math.min(240, (W - 40 - (ctrs.length - 1) * 12) / Math.max(1, ctrs.length));
    ctrs.forEach((c, i) => {
      const x = 20 + i * (ctrW + 12);
      s += G('container', c.id, R(x, 16, ctrW, 54, 'ctr') + T(x + ctrW / 2, 36, c.name, 't-title', 'middle') + T(x + ctrW / 2, 55, `RF${c.rf}${c.compression ? ', compression' : ''}${c.dedup ? ', dedup' : ''}${c.ecx ? ', EC-X' : ''}`, 't-muted', 'middle'));
      s += L(x + ctrW / 2, 70, x + ctrW / 2, 96, 'wire');
    });
    // pool
    s += G('pool', 'pool', R(10, 96, W - 20, 44, 'pool') + T(W / 2, 116, 'Storage pool: ' + lab.storage.poolName, 't-title', 'middle') + T(W / 2, 132, `All drives in the cluster: ${fmt(n * nodeRawTB())} TB raw across ${n * lab.hardware.diskCount} drives`, 't-muted', 'middle'));
    // nodes
    lab.nodes.forEach((nd, i) => {
      const x = hx(i), y = 176;
      const down = fail.nodes.has(nd.id) || fail.cvms.has(nd.id);
      let h = R(x, y, cw, 190, 'host' + (down ? ' down' : '')) + T(x + cw / 2, y + 20, nd.name, 't-title', 'middle');
      h += R(x + 10, y + 30, cw - 20, 34, 'cvm' + (down ? ' down' : '')) + T(x + cw / 2, y + 51, 'CVM (Stargate)', 't-small', 'middle');
      const per = lab.hardware.diskCount, cols = 4, dw = (cw - 20 - (cols - 1) * 6) / cols;
      for (let d = 0; d < Math.min(per, 12); d++) {
        const dx = x + 10 + (d % cols) * (dw + 6), dy = y + 76 + Math.floor(d / cols) * 26;
        const bad = fail.disk === nd.id + ':' + d;
        h += `<rect x="${dx}" y="${dy}" width="${dw}" height="20" rx="3" class="bay${bad ? ' down' : ''}"/>`;
      }
      if (per > 12) h += T(x + cw / 2, y + 160, `+${per - 12} more`, 't-muted', 'middle');
      h += T(x + cw / 2, y + 180, `${fmt(nodeRawTB())} TB raw`, 't-muted', 'middle');
      s += G('node', nd.id, h);
      s += L(x + cw / 2, 140, x + cw / 2, y, 'wire');
    });
    // RF illustration: write from VM on node 1
    if (n >= rf) {
      const y = 428;
      s += T(20, y, `Write path example (RF${rf}): a VM on ${lab.nodes[0].name} writes through its local CVM. One copy lands on local drives and ${rf - 1} replica${rf > 2 ? 's go' : ' goes'} to other nodes before the write is acknowledged.`, 't-small');
      for (let r = 1; r < rf; r++) {
        const from = hx(0) + cw / 2 + 20, to = hx(r * 2 < n ? r * 2 : r) + cw / 2 - 10;
        s += `<path d="M${from} 370 Q${(from + to) / 2} ${398 + r * 6} ${to} 370" class="arrow"/>`;
      }
      s += T(hx(0) + cw / 2 - 20, 388, 'local copy', 't-muted', 'middle');
    }
    s += '</svg>';

    const c = clusterNums();
    const ok = c.prov <= c.usable;
    const cards = `<div class="cards">
      <div class="card"><div class="lbl">Raw capacity</div><div class="big">${fmt(c.raw)} TB</div><div class="lbl">${fmt(c.raw * 0.9095)} TiB</div></div>
      <div class="card"><div class="lbl">Rebuild reserve (N+${ft()})</div><div class="big">${fmt(c.reserve)} TB</div><div class="lbl">capacity of ${ft()} node${ft() > 1 ? 's' : ''}, kept free to self-heal</div></div>
      <div class="card obj" data-type="pool" data-id="pool"><div class="lbl">Planning overhead</div><div class="big">${lab.storage.planningOverheadPct}%</div><div class="lbl">your assumption, editable</div></div>
      <div class="card"><div class="lbl">Usable estimate at RF${rf}</div><div class="big">${fmt(c.usable)} TB</div><div class="lbl">(raw - reserve) x (1 - overhead) / RF${rf}, before data reduction</div></div>
      <div class="card ${ok ? 'ok' : 'bad'}"><div class="lbl">Provisioned VM disks</div><div class="big">${fmt(c.prov)} TB</div><div class="lbl">${ok ? 'fits the usable estimate' : 'exceeds the usable estimate (thin provisioning still allowed)'}</div></div>
    </div>`;
    return head('Storage view', `The Distributed Storage Fabric pools every data drive in the cluster. Containers are logical datastores carved from the pool, each with its own replication factor and data reduction settings. ${lab.storage.defaultContainerRemoved ? 'In this build the default container was deleted after cluster creation, and the storage pool and user container are renamed after the cluster so they are easy to tell apart in Prism Central. ' : ''}Capacity is a planning estimate only; use Nutanix Sizer for real designs.`, '<button class="btn" data-act="addCtr">Add container</button>') + s + cards;
  };

  function storageExtView() {
    const e = lab.storage.ext, v = extV(), x = extCtx(), n = lab.nodes.length, cw = 150, gap = 14;
    const W = Math.max(900, n * (cw + gap) + 40), hx = (i) => 20 + i * (cw + gap);
    let s = `<svg class="diagram" viewBox="0 0 ${W} 580">${defs}`;
    const ctrs = lab.storage.containers;
    const ctrW = Math.min(240, (W - 40 - (ctrs.length - 1) * 12) / Math.max(1, ctrs.length));
    ctrs.forEach((c, i) => {
      const cx = 20 + i * (ctrW + 12);
      s += G('container', c.id, R(cx, 16, ctrW, 54, 'ctr') + T(cx + ctrW / 2, 36, c.name, 't-title', 'middle') + T(cx + ctrW / 2, 55, e.vendor === 'ontap' ? (c.path || (e.exportPaths || [])[0] || '') : 'on ' + e.name, 't-muted', 'middle'));
      s += L(cx + ctrW / 2, 70, cx + ctrW / 2, 96, 'wire');
    });
    s += G('extstore', 'ext', R(10, 96, W - 20, 44, 'pool') + T(W / 2, 116, 'External storage: ' + e.name, 't-title', 'middle') + T(W / 2, 132, `${v.label} over ${v.protocol}. Compute nodes hold no VM data.`, 't-muted', 'middle'));
    const ny = 176, ay = 400, two = v.paths === 2;
    lab.nodes.forEach((nd, i) => {
      const nx = hx(i), down = fail.nodes.has(nd.id) || fail.cvms.has(nd.id), ips = nodeStorIps(i);
      s += L(nx + cw / 2, 140, nx + cw / 2, ny, 'wire');
      s += C(nx + cw / 2 - 20, ny + 150, W * (two ? 0.3 : 0.5), ay, down ? 'wire-down' : 'wire-a');
      if (two) s += C(nx + cw / 2 + 20, ny + 150, W * 0.7, ay, down ? 'wire-down' : 'wire-b');
      let h = R(nx, ny, cw, 150, 'host' + (down ? ' down' : '')) + T(nx + cw / 2, ny + 20, nd.name, 't-title', 'middle');
      h += R(nx + 10, ny + 30, cw - 20, 34, 'cvm' + (down ? ' down' : '')) + T(nx + cw / 2, ny + 51, 'CVM', 't-small', 'middle');
      h += T(nx + cw / 2, ny + 84, 'boot device only', 't-muted', 'middle');
      h += T(nx + 10, ny + 108, e.vendor === 'ontap' ? 'ntnx0' : 'VLAN ' + e.vlanA, 't-muted t-small') + T(nx + cw - 10, ny + 108, ips[0], 't-mono', 'end');
      if (two) h += T(nx + 10, ny + 126, 'VLAN ' + e.vlanB, 't-muted t-small') + T(nx + cw - 10, ny + 126, ips[1], 't-mono', 'end');
      s += G('node', nd.id, h);
    });
    const pathNote = (two ? `Two storage paths: VLAN ${e.vlanA} (${e.subnetA}) and VLAN ${e.vlanB} (${e.subnetB}), MTU ${e.mtu}, layer 2, not routed` : `Storage network: VLAN ${e.vlanA} (${e.subnetA}), MTU ${e.mtu}, not routed`);
    const a = v.array(x);
    let ah = R(10, ay, W - 20, 146, 'node-box', 8) + T(W / 2, ay + 22, a.title, 't-title', 'middle');
    const pw = (W - 40) / a.parts.length;
    a.parts.forEach((p, k) => {
      const px = 30 + k * pw;
      ah += R(px, ay + 34, pw - 20, 84, 'ctr', 6) + T(px + 12, ay + 54, p[0], 't-small t-title');
      p[1].forEach((line, j) => { ah += T(px + 12, ay + 74 + j * 16, line, 't-mono'); });
    });
    ah += T(W / 2, ay + 136, a.foot, 't-muted', 'middle');
    s += G('extstore', 'ext', ah) + T(W / 2, ay + 168, pathNote, 't-small', 'middle');
    s += '</svg>';

    const rows = (list) => '<table class="grid mini"><tbody>' + list.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('') + '</tbody></table>';
    const gates = (v.gates || []).concat(window.NBL_EXT_COMMON || []);
    const mtuWarn = Number(e.mtu) !== 9000 ? `<li class="bad"><b>MTU is ${esc(e.mtu)}</b>The guides call for 9000 on every hop of the storage network: switches, storage virtual switch, internal interface and array.</li>` : '';
    const nodeWarn = n && n < 3 ? `<li class="bad"><b>${n} node${n === 1 ? '' : 's'}</b>A compute cluster with external storage needs at least three nodes.</li>` : '';
    const overlap = [e.subnetA, two ? e.subnetB : ''].some((sn) => /^192\.168\.5\./.test(String(sn))) ? '<li class="bad"><b>Storage subnet overlaps 192.168.5.0/24</b>AOS uses that range internally between the CVM and AHV. Pick another subnet.</li>' : '';
    const pool = `${ipIn(e.subnetA, 11)} to ${ipIn(e.subnetA, 42)}` + (two ? `, and ${ipIn(e.subnetB, 11)} to ${ipIn(e.subnetB, 42)}` : '');
    const det = (title, body, open) => `<details class="det"${open ? ' open' : ''}><summary>${esc(title)}</summary>${body}</details>`;
    const info = `<div class="two" style="margin-top:16px"><div>
        ${det('Deployment order', '<ol class="dl">' + v.deploy.map((d) => `<li>${esc(d)}</li>`).join('') + '</ol>', true)}
        ${det('Software versions', rows(v.versions))}
        ${det('Requirements', rows(v.requirements))}
        ${det('Storage addressing', rows([['Internal interface IP pool', pool + ' (32 addresses per network)'], ['Addresses per host', two ? 'One per storage VLAN' : 'One on ntnx0'], ['Array management', e.mgmt], ['Service account', e.user]]))}
        ${det('Pre-attach ping test, from a CVM', '<pre class="small" style="margin:0 12px 10px">' + v.ping(x).map((ip) => 'ping -M do -s 8972 ' + esc(ip)).join('\n') + '</pre>')}
      </div><div>
        <ul class="results" style="margin-top:0">${nodeWarn}${overlap}${mtuWarn}${gates.map((g) => `<li class="${g[0]}"><b>${esc(g[1])}</b>${esc(g[2])}</li>`).join('')}</ul>
      </div></div>
      <p class="small muted">Source: ${esc(v.source)} Versions and limits change between releases. Confirm them in the Nutanix External Storage Compatibility Matrix and the vendor support matrix before a build.</p>`;
    const c = clusterNums(), ok = c.prov <= c.usable;
    const cards = `<div class="cards">
      <div class="card obj" data-type="extstore" data-id="ext"><div class="lbl">External storage</div><div class="big">${esc(v.short)}</div><div class="lbl">${esc(v.protocol)}, ${two ? 'two storage VLANs' : 'one storage VLAN'}</div></div>
      <div class="card obj" data-type="extstore" data-id="ext"><div class="lbl">Capacity presented to Nutanix</div><div class="big">${fmt(c.usable)} TB</div><div class="lbl">${e.vendor === 'pure' ? 'advertised size on the pod' : 'your planning value'}</div></div>
      <div class="card ${ok ? 'ok' : 'bad'}"><div class="lbl">Provisioned VM disks</div><div class="big">${fmt(c.prov)} TB</div><div class="lbl">${ok ? 'fits the presented capacity' : 'exceeds the presented capacity'}</div></div>
    </div>`;
    return head('Storage view: external storage', esc(v.intro) + ' Containers are created in Prism after the attach and live on the array.', '<button class="btn" data-act="addCtr">Add container</button>') + s + cards + info;
  }

  VIEWS.resources = function () {
    const c = clusterNums();
    const hw = lab.hardware;
    let h = '<div class="legend"><span><i style="background:var(--cvm)"></i>CVM</span><span><i style="background:var(--ipmi)"></i>Prism Central</span><span><i style="background:var(--vm)"></i>User VMs</span><span><i style="background:var(--bad)"></i>Over physical</span></div><div class="hosts">';
    lab.nodes.forEach((nd) => {
      const u = hostUse(nd.id);
      const down = fail.nodes.has(nd.id);
      const ram = hw.ramGB, cpu = cores();
      const vT = u.vcpuCvm + u.vcpuPc + u.vcpuVm, rT = u.ramCvm + u.ramPc + u.ramVm;
      const pct = (x, tot) => Math.max(0, Math.min(100, (x / tot) * 100));
      const cpuScale = Math.max(cpu, vT);
      h += `<div class="hostcard${down ? ' down' : ''}"><h4 data-type="node" data-id="${esc(nd.id)}">${esc(nd.name)} <small>${esc(nd.hostIp)}</small></h4>
        <div class="barlbl"><span>vCPU vs ${cpu} cores</span><span>${vT} vCPU (${fmt(vT / cpu, 2)}:1)</span></div>
        <div class="bar"><i class="c" style="width:${pct(u.vcpuCvm, cpuScale)}%"></i><i class="p" style="width:${pct(u.vcpuPc, cpuScale)}%"></i><i class="v" style="width:${pct(u.vcpuVm, cpuScale)}%"></i></div>
        <div class="barlbl"><span>Memory</span><span>${fmt(rT, 0)} / ${fmt(ram, 0)} GB</span></div>
        <div class="bar"><i class="c" style="width:${pct(u.ramCvm, Math.max(ram, rT))}%"></i><i class="p" style="width:${pct(u.ramPc, Math.max(ram, rT))}%"></i><i class="v" style="width:${pct(u.ramVm, Math.max(ram, rT))}%"></i>${rT > ram ? `<i class="x" style="width:${pct(rT - ram, rT)}%"></i>` : ''}</div>
        <div class="barlbl"><span>${plural(vmsOn(nd.id).length + (pcOn(nd.id) ? 1 : 0), 'VM')}</span><span>${fmt(ram - rT, 0)} GB free</span></div></div>`;
    });
    h += '</div>';
    const haOk = c.ramWork <= c.haRam;
    const cards = `<div class="cards">
      <div class="card obj" data-type="hardware" data-id="hw"><div class="lbl">Physical cores</div><div class="big">${c.coresTotal}</div><div class="lbl">${c.n} nodes x ${cores()}</div></div>
      <div class="card obj" data-type="hardware" data-id="hw"><div class="lbl">Physical memory</div><div class="big">${fmt(c.ramTotal / 1024, 2)} TB</div><div class="lbl">${fmt(c.ramTotal, 0)} GB</div></div>
      <div class="card obj" data-type="cvmcfg" data-id="cvm"><div class="lbl">CVM reservation</div><div class="big">${fmt(c.ramCvm, 0)} GB</div><div class="lbl">${lab.cvm.vcpu} vCPU / ${lab.cvm.ramGB} GB per node (example)</div></div>
      <div class="card"><div class="lbl">Workload allocation</div><div class="big">${c.vcpuWork} vCPU</div><div class="lbl">${fmt(c.ramWork, 0)} GB memory incl. Prism Central</div></div>
      <div class="card ${haOk ? 'ok' : 'bad'}"><div class="lbl">HA check (N+${ft()})</div><div class="big">${haOk ? 'Pass' : 'Fail'}</div><div class="lbl">${fmt(c.ramWork, 0)} GB needed, ${fmt(c.haRam, 0)} GB left after losing ${ft()} node${ft() > 1 ? 's' : ''}</div></div>
    </div>`;
    return head('Resources view', 'Compute and memory per host. Each host runs one CVM with reserved memory. User VM memory is not overcommitted in this model, so the HA check compares total workload memory against what remains after the largest tolerated failure. Hypervisor overhead is not modeled.') + h + cards;
  };

  VIEWS.vms = function () {
    let h = '<div class="hosts">';
    lab.nodes.forEach((nd) => {
      const down = fail.nodes.has(nd.id);
      h += `<div class="hostcard${down ? ' down' : ''}"><h4 data-type="node" data-id="${esc(nd.id)}">${esc(nd.name)} <small>${esc(nd.hostIp)}</small></h4>`;
      h += `<div class="vmchip cvm${isSel('cvm', nd.id) ? ' sel' : ''}" data-type="cvm" data-id="${esc(nd.id)}"><span>CVM</span><small>${lab.cvm.vcpu}v / ${lab.cvm.ramGB}G</small></div>`;
      if (pcOn(nd.id)) h += `<div class="vmchip pc${isSel('pc', 'pc') ? ' sel' : ''}" data-type="pc" data-id="pc"><span>${esc(lab.pc.name)} (Prism Central)</span><small>${lab.pc.vcpu}v / ${lab.pc.ramGB}G</small></div>`;
      vmsOn(nd.id).forEach((v) => {
        const nw = net(v.network);
        h += `<div class="vmchip${isSel('vm', v.id) ? ' sel' : ''}" data-type="vm" data-id="${esc(v.id)}"><span>${esc(v.name)} <small>${esc(nw ? nw.name : '')}</small></span><small>${v.vcpu}v / ${v.ramGB}G</small></div>`;
      });
      h += '</div>';
    });
    h += '</div>';
    let t = '<table class="grid"><thead><tr><th>VM</th><th>OS</th><th>vCPU</th><th>Memory</th><th>Disk</th><th>Network</th><th>Host</th></tr></thead><tbody>';
    lab.vms.forEach((v) => {
      const nd = node(v.host), nw = net(v.network);
      t += `<tr class="click${isSel('vm', v.id) ? ' sel' : ''}" data-type="vm" data-id="${esc(v.id)}"><td><b>${esc(v.name)}</b></td><td>${esc(v.os)}</td><td>${v.vcpu}</td><td>${v.ramGB} GB</td><td>${v.diskGB} GB</td><td>${esc(nw ? nw.name + ' (' + vlanText(nw) + ')' : 'none')}</td><td>${esc(nd ? nd.name : 'unassigned')}</td></tr>`;
    });
    t += '</tbody></table>';
    return head('VM view', 'Where each workload runs. Every host has its own CVM; Prism Central runs as a regular VM on the cluster. Click a VM to resize it, change its network or move it to another host.', '<button class="btn primary" data-act="addVm">Add VM</button>') + h + t;
  };

  VIEWS.management = function () {
    const W = 1100;
    let s = `<svg class="diagram" viewBox="0 0 ${W} 520">`;
    const sv = lab.services;
    const svcs = [
      { id: 'dns', label: 'DNS', val: sv.dns.join(', '), x: 40 },
      { id: 'ntp', label: 'NTP', val: sv.ntp.join(', '), x: 250 },
      { id: 'directory', label: 'Directory', val: sv.directory, x: 460 },
      { id: 'smtp', label: 'SMTP', val: sv.smtp, x: 670 },
      { id: 'syslog', label: 'Syslog', val: sv.syslog, x: 880 }
    ];
    const dirBoth = sv.directoryTarget === 'Prism Central and Prism Element';
    svcs.forEach((x) => {
      s += G('service', x.id, R(x.x, 20, 180, 56, 'svc') + T(x.x + 90, 42, x.label, 't-title', 'middle') + T(x.x + 90, 62, x.val.length > 24 ? x.val.slice(0, 23) + '...' : x.val, 't-mono t-muted', 'middle'));
      if (x.id === 'dns' || x.id === 'ntp') {
        s += C(x.x + 80, 76, 230 + (x.id === 'ntp' ? 40 : 0), 190, 'wire') + C(x.x + 100, 76, 740 + (x.id === 'ntp' ? 20 : 0), 190, 'wire');
      } else if (x.id === 'directory') {
        s += C(x.x + 110, 76, 800, 190, 'wire-a') + T(x.x + 190, 132, 'AD sign-in', 't-muted', 'middle');
        if (dirBoth) s += C(x.x + 70, 76, 330, 190, 'wire-a');
      } else {
        s += C(x.x + 90, 76, 860 + (x.id === 'syslog' ? 40 : 0), 190, 'wire');
      }
    });
    // PE
    const peLocal = lab.cluster.peAuth !== 'Directory users allowed';
    s += G('cluster', 'cluster', R(80, 190, 360, 190, 'host') + T(260, 212, 'Prism Element: ' + lab.cluster.name, 't-title', 'middle') +
      T(100, 236, 'Cluster virtual IP', 't-muted') + T(420, 236, lab.cluster.vip, 't-mono', 'end') +
      T(100, 256, 'Data services IP (iSCSI)', 't-muted') + T(420, 256, lab.cluster.dsip, 't-mono', 'end') +
      T(100, 276, 'Software', 't-muted') + T(420, 276, lab.cluster.aos, 't-mono', 'end') +
      T(100, 296, 'Redundancy factor', 't-muted') + T(420, 296, 'RF' + lab.cluster.rf + ' (FT' + ft() + ')', 't-mono', 'end') +
      T(100, 316, 'Sign-in', 't-muted') + T(420, 316, peLocal ? 'Local admin only' : 'Local + directory users', 't-mono', 'end'));
    lab.nodes.forEach((nd, i) => {
      s += G('cvm', nd.id, R(96 + i * (328 / lab.nodes.length), 330, 328 / lab.nodes.length - 6, 38, 'cvm' + (fail.cvms.has(nd.id) || fail.nodes.has(nd.id) ? ' down' : ''), 4) + T(96 + i * (328 / lab.nodes.length) + (328 / lab.nodes.length - 6) / 2, 353, 'CVM' + (i + 1), 't-small', 'middle'));
    });
    // PC
    if (!pcUp()) {
      s += `<g class="obj" data-act="deployPc">${R(640, 190, 380, 190, 'svc')}${T(830, 270, 'Prism Central not deployed', 't-title', 'middle')}${T(830, 292, 'Click to deploy it on this cluster', 't-muted', 'middle')}</g>`;
    } else s += G('pc', 'pc', R(640, 190, 380, 190, 'ipmi') + T(830, 212, 'Prism Central: ' + lab.pc.name, 't-title', 'middle') +
      T(660, 236, 'Deployment', 't-muted') + T(1000, 236, (pcScale() ? 'Scale-out, 3 VMs' : 'Single VM') + ', ' + lab.pc.size, 't-mono', 'end') +
      T(660, 256, pcScale() ? 'Virtual IP / FQDN' : 'IP / FQDN', 't-muted') + T(1000, 256, (pcScale() ? lab.pc.vip : lab.pc.ip) + ' / ' + lab.pc.fqdn, 't-mono', 'end') +
      T(660, 276, 'Runs on', 't-muted') + T(1000, 276, pcHosts().map((h) => (node(h) || {}).name || 'unassigned').join(', '), 't-mono', 'end') +
      T(660, 296, pcScale() ? 'Size per VM' : 'Size', 't-muted') + T(1000, 296, lab.pc.vcpu + ' vCPU / ' + lab.pc.ramGB + ' GB / ' + lab.pc.diskGB + ' GB', 't-mono', 'end') +
      T(660, 316, 'Directory sign-in', 't-muted') + T(1000, 316, 'Active Directory', 't-mono', 'end') +
      T(660, 346, 'Multicluster management, LCM, reporting,', 't-muted') + T(660, 362, 'categories, policies and add-on services', 't-muted'));
    s += L(440, 285, 640, 285, 'wire-a') + T(540, 276, 'registered', 't-muted', 'middle') + T(540, 302, 'TCP 9440', 't-mono t-muted', 'middle');
    // internet side
    s += G('service', 'lcmSource', R(640, 430, 180, 56, 'svc') + T(730, 452, 'LCM updates', 't-title', 'middle') + T(730, 472, sv.lcmSource.length > 28 ? sv.lcmSource.slice(0, 27) + '...' : sv.lcmSource, 't-muted', 'middle'));
    s += G('service', 'proxy', R(840, 430, 180, 56, 'svc') + T(930, 452, 'HTTP proxy', 't-title', 'middle') + T(930, 472, sv.proxy, 't-muted', 'middle'));
    s += C(830, 380, 730, 430, 'wire') + C(830, 380, 930, 430, 'wire');
    s += G('netcfg', 'ipmi', R(80, 430, 360, 56, 'ipmi') + T(260, 452, 'Out-of-band: IPMI on VLAN ' + lab.network.ipmiVlan, 't-title', 'middle') + T(260, 472, 'BMC consoles used by Foundation and for recovery', 't-muted', 'middle'));
    s += L(260, 380, 260, 430, 'wire-ipmi');
    s += '</svg>';
    return head('Management view', `Prism Element runs inside the cluster on the CVMs and manages one cluster. Prism Central is a separate VM that registers one or more clusters for central management. ${dirBoth ? 'Active Directory is connected to both Prism Central and Prism Element.' : 'Active Directory is connected only to Prism Central, so directory users sign in there and Prism Element keeps only its local admin account.'} Both depend on DNS and NTP being correct before cluster creation; click a service to edit it.`) + s;
  };

  const CONCEPTS = [
    ['Hyperconverged infrastructure (HCI)', 'Every node contributes compute, memory and storage. Capacity and performance grow by adding nodes, with no separate SAN or storage array.'],
    ['Compute cluster with external storage', 'An NCI compute cluster runs AOS and AHV on nodes with no data drives and keeps VM data on an external array (Pure Storage FlashArray, Dell PowerStore or NetApp ONTAP). Compute and storage grow separately. The CVM still runs on every node.'],
    ['AHV', 'The Nutanix hypervisor, based on KVM and included with AOS. Each node runs AHV with one Controller VM.'],
    ['Controller VM (CVM)', 'Runs the AOS storage and cluster services on every node. It owns the local data drives and serves storage I/O for the VMs on its host. If a CVM is down, I/O is redirected to CVMs on other hosts.'],
    ['Distributed Storage Fabric', 'Pools the drives of all nodes into one storage pool. Storage containers are carved from the pool, and new writes stay on the local node when possible (data locality).'],
    ['Replication factor (RF)', 'RF2 keeps two copies of data and tolerates one node failure. RF3 keeps three copies, tolerates two failures and needs at least five nodes.'],
    ['Stargate and Curator', 'Stargate is the CVM service that handles data I/O. Curator runs background work such as re-protecting data after a failure and cleaning up space.'],
    ['Prism Element', 'The management interface of one cluster. It runs on the CVMs and is reached through the cluster virtual IP.'],
    ['Prism Central', 'A separate VM (or three for scale-out) that manages many clusters from one place and runs add-on services.'],
    ['Foundation', 'The imaging tool that installs AHV and AOS on new nodes and creates the cluster. It uses the IPMI network to reach the nodes.'],
    ['Life Cycle Manager (LCM)', 'Inventories and updates software and firmware across the cluster, one node at a time, from the Internet or a local dark site.']
  ];
  VIEWS.concepts = function () {
    return head('Nutanix concepts', 'The building ideas behind the lab. Each concept maps to something you can click in the other views.') +
      '<div class="cards">' + CONCEPTS.map((c) => `<div class="card"><div><b>${esc(c[0])}</b></div><div class="lbl" style="margin-top:4px;font-size:13px">${esc(c[1])}</div></div>`).join('') + '</div>';
  };
  const ADDONS = {
    fvn: ['Flow Virtual Networking', 'Network virtualization for AHV: VPCs, overlay subnets and external networks managed from Prism Central.'],
    fns: ['Flow Network Security', 'Microsegmentation for AHV VMs, with security policies built from Prism Central categories.'],
    files: ['Nutanix Files', 'SMB and NFS file services delivered by file server VMs on the cluster.'],
    objects: ['Nutanix Objects', 'S3-compatible object storage running on the cluster.'],
    ndb: ['Nutanix Database Service', 'Database provisioning, cloning and lifecycle management.'],
    nkp: ['Nutanix Kubernetes Platform', 'Kubernetes cluster deployment and management.'],
    dr: ['Disaster recovery', 'Protection policies and recovery plans that replicate VMs to another cluster.']
  };

  // add-ons that already have a published lab guide
  const ADDON_GUIDES = {
    fns: ['/guides/flow-network-security/', 'A step-by-step lab built on a real three-node AHV cluster (AOS 7.6, AHV 11.2, pc.7.6): application, isolation, quarantine and FQDN policies, RBAC, multi Prism Central policy sync, and VDI policies with Active Directory groups.', 'fnsguide']
  };


  // middle view for the Flow Network Security add-on: what the published lab guide covers
  const FNS_URL = '/guides/flow-network-security/';
  const FNS_PHASES = [
    ['3-phase-1-pre-flight-checks', 'Phase 1', 'Pre-flight checks', 'Versions, cluster health and the two Prism Centrals.'],
    ['4-phase-2-enable-flow-and-build-a-managed-subnet', 'Phase 2', 'Managed subnet', 'IPAM subnet FlowLab-VLAN for every lab VM.'],
    ['5-phase-3-enable-flow-network-security-next-gen', 'Phase 3', 'Enable FNS Next-Gen', 'Prism Central sizing and the enable workflow.'],
    ['6-phase-4-logging-before-you-write-a-single-rule', 'Phase 4', 'Logging first', 'Hit logs to a syslog server before any rule.'],
    ['7-phase-5-categories', 'Phase 5', 'Categories', 'AppType, tier, environment and role values.'],
    ['8-phase-6-first-application-policy-in-monitor', 'Phase 6', 'First application policy', 'Three-tier app policy in Monitor.'],
    ['9-phase-7-enforce-break-it-fix-it', 'Phase 7', 'Enforce, break, fix', 'Move to Enforce and recover a broken flow.'],
    ['10-phase-8-isolation-and-shared-services', 'Phase 8', 'Isolation and shared services', 'Dev and Production apart, DNS for both.'],
    ['11-phase-9-quarantine-drill', 'Phase 9', 'Quarantine drill', 'Strict and forensic quarantine of a live VM.'],
    ['12-phase-10-advanced-policy-work', 'Phase 10', 'Advanced policy work', 'Intra-tier, address groups, FQDN, multi-NIC.'],
    ['13-phase-11-troubleshooting-drills', 'Phase 11', 'Troubleshooting drills', 'DNS outage, RBAC for a policy author.'],
    ['14-phase-12-site-b-and-multi-prism-central-policy-sync', 'Phase 12', 'Multi Prism Central sync', 'Policies, categories and groups synced to Site B.'],
    ['15-phase-13-vdi-policies-with-ad-groups-id-based-security', 'Phase 13', 'VDI with AD groups', 'ID Based Security and access by logged-on user.']
  ];
  const FNS_VMS = [
    ['web01, web02', '172.16.235.41-42', 'Web tier', 'AppType:Employee_Payroll, FlowLabTier:web'],
    ['app01', '172.16.235.43', 'App tier', 'AppType:Employee_Payroll, FlowLabTier:application_logic'],
    ['db01', '172.16.235.44', 'Database tier', 'AppType:Employee_Payroll, FlowLabTier:database'],
    ['client01', '172.16.235.45', 'End user', 'LabRole:Client'],
    ['jump01', '172.16.235.46', 'Admin jumpbox', 'LabRole:Jumpbox'],
    ['infra01', '172.16.235.47', 'Lab DNS', 'SharedService:DNS'],
    ['prod01', '172.16.235.48', 'Production workload', 'Environment:Production'],
    ['forensic01', '172.16.235.49', 'Incident response tool', 'LabRole:Forensic'],
    ['syslog01', '172.16.235.50', 'Hit log collector', 'none'],
    ['vdi01, vdi02', '172.16.235.52-53', 'Windows 11 desktops', 'ADGroup, set at logon'],
    ['LABDC01', '172.16.250.189', 'AD domain controller', 'LabRole:DomainController']
  ];
  VIEWS.fnsguide = function () {
    const stat = (big, lbl) => `<div class="card"><div class="big">${esc(big)}</div><div class="lbl">${esc(lbl)}</div></div>`;
    const btn = `<a class="btn primary" style="text-decoration:none" href="${FNS_URL}">Open the lab guide</a>`;
    let h = head('Flow Network Security lab', 'A step-by-step build of Flow Network Security Next-Gen on a real three-node AHV cluster, with a second site for policy sync. Every step was configured and tested, and every screenshot comes from the build. Pick a phase to jump straight to it in the guide.', btn);
    h += '<div class="cards">' + stat('3 nodes', 'AHV cluster at Site A, plus a Site B cluster') + stat('AOS 7.6', 'AHV 11.2, Prism Central pc.7.6') + stat('13 phases', 'Monitor first, then Enforce') + stat('198', 'Screenshots from the build') + '</div>';
    h += '<h3 style="margin:26px 0 0">Phases</h3><div class="cards">' + FNS_PHASES.map((ph) => `<a class="card" style="text-decoration:none;color:inherit" href="${FNS_URL}#${ph[0]}"><div class="lbl">${esc(ph[1])}</div><div style="font-weight:600;margin:2px 0 4px">${esc(ph[2])}</div><div class="lbl">${esc(ph[3])}</div></a>`).join('') + '</div>';
    h += '<h3 style="margin:26px 0 0">Lab VMs and categories</h3><table class="grid"><thead><tr><th>VM</th><th>IP</th><th>Role</th><th>Categories</th></tr></thead><tbody>' + FNS_VMS.map((v) => `<tr><td><b>${esc(v[0])}</b></td><td class="mono">${esc(v[1])}</td><td>${esc(v[2])}</td><td class="mono">${esc(v[3])}</td></tr>`).join('') + '</tbody></table>';
    h += '<h3 style="margin:26px 0 0">VDI policy: access follows the user who logs on</h3><p class="lbl" style="font-size:13px;margin-top:6px">Phase 13 ties desktop access to Active Directory groups. When a user logs on, ID Based Security moves the desktop to that user\'s ADGroup category and the VDI policy applies that group\'s rules.</p>';
    h += '<table class="grid"><thead><tr><th>Desktop state</th><th>Domain controller</th><th>Payroll web (TCP 80)</th><th>Jumpbox (TCP 22)</th></tr></thead><tbody>' +
      '<tr><td><b>Nobody logged on</b> (ADGroup:Default)</td><td>Allowed</td><td>Blocked</td><td>Blocked</td></tr>' +
      '<tr><td><b>Finance user</b> (ADGroup:FlowLab-Finance)</td><td>Allowed</td><td>Allowed</td><td>Blocked</td></tr>' +
      '<tr><td><b>IT user</b> (ADGroup:FlowLab-IT)</td><td>Allowed</td><td>Allowed</td><td>Allowed</td></tr></tbody></table>';
    h += `<p class="lbl" style="font-size:13px;margin-top:12px">The guide also records what we learned in testing: a logoff does not move a desktop back to Default, an admin logon outside the referenced groups takes the desktop out of the policy, and RDP needs UDP 3389 as well as TCP. <a href="${FNS_URL}#15-phase-13-vdi-policies-with-ad-groups-id-based-security">Go to Phase 13</a>.</p>`;
    return h;
  };

  VIEWS.failure = function () {
    const nodesBox = lab.nodes.map((n) => `<label><input type="checkbox" data-fail="node" value="${esc(n.id)}"${fail.nodes.has(n.id) ? ' checked' : ''}>${esc(n.name)}</label>`).join('');
    const cvmBox = lab.nodes.map((n) => `<label><input type="checkbox" data-fail="cvm" value="${esc(n.id)}"${fail.cvms.has(n.id) ? ' checked' : ''}>CVM ${esc(n.name.replace(/^.*-/, ''))}</label>`).join('');
    const torBox = lab.switches.slice(0, 2).map((s) => `<label><input type="checkbox" data-fail="tor" value="${esc(s.id)}"${fail.tors.has(s.id) ? ' checked' : ''}>${esc(s.name)}</label>`).join('');
    let diskSel = '<select data-fail="disk"><option value="">None</option>';
    lab.nodes.forEach((n) => { for (let d = 0; d < Math.min(lab.hardware.diskCount, 12); d++) { const v = n.id + ':' + d; diskSel += `<option value="${v}"${fail.disk === v ? ' selected' : ''}>${esc(n.name)} drive ${d + 1}</option>`; } });
    diskSel += '</select>';

    const controls = `<div class="controls">
      <div class="ctlbox"><h4>Node failure (host down)</h4>${nodesBox}</div>
      <div class="ctlbox"><h4>CVM failure (host stays up)</h4>${cvmBox}</div>
      <div class="ctlbox"><h4>Switch failure</h4>${torBox}</div>
      ${isExt() ? '' : `<div class="ctlbox"><h4>Drive failure</h4>${diskSel}</div>`}
    </div>`;

    // mini diagram
    const n = lab.nodes.length, cw = 130, gap = 12, W = Math.max(820, n * (cw + gap) + 40);
    let s = `<svg class="diagram" viewBox="0 0 ${W} 200">`;
    const sx = [W * 0.3 - 70, W * 0.62 - 70];
    lab.switches.slice(0, 2).forEach((sw, i) => { s += G('switch', sw.id, R(sx[i], 10, 140, 40, 'sw' + (fail.tors.has(sw.id) ? ' down' : '')) + T(sx[i] + 70, 35, sw.name, 't-title', 'middle')); });
    lab.nodes.forEach((nd, i) => {
      const x = 20 + i * (cw + gap);
      const dn = fail.nodes.has(nd.id);
      const ca = { tx: sx[0] + 20 + i * (100 / Math.max(1, n)), bx: x + 40 }, cb = { tx: sx[1] + 20 + i * (100 / Math.max(1, n)), bx: x + cw - 40 };
      const la = laneOrder(lab.nodes.map((q, j) => ({ tx: sx[0] + 20 + j * (100 / Math.max(1, n)), bx: 20 + j * (cw + gap) + 40 })))[i];
      const lb = laneOrder(lab.nodes.map((q, j) => ({ tx: sx[1] + 20 + j * (100 / Math.max(1, n)), bx: 20 + j * (cw + gap) + cw - 40 })))[i];
      s += `<path d="M${ca.tx} 50 V${60 + la * 4} H${ca.bx} V110" class="${fail.tors.has('torA') || dn ? 'wire-down' : 'wire-a'}"/>`;
      s += `<path d="M${cb.tx} 50 V${60 + (n + lb) * 4} H${cb.bx} V110" class="${fail.tors.has('torB') || dn ? 'wire-down' : 'wire-b'}"/>`;
      s += G('node', nd.id, R(x, 110, cw, 76, 'host' + (dn ? ' down' : '')) + T(x + cw / 2, 130, nd.name, 't-title', 'middle') + R(x + 10, 140, cw - 20, 22, 'cvm' + (dn || fail.cvms.has(nd.id) ? ' down' : ''), 4) + T(x + cw / 2, 155, 'CVM', 't-small', 'middle') + T(x + cw / 2, 180, dn ? 'DOWN' : plural(vmsOn(nd.id).length + (pcOn(nd.id) ? 1 : 0), 'VM'), dn ? 't-small' : 't-muted', 'middle'));
    });
    s += '</svg>';

    return head('Failure scenarios', isExt() ? `Pick failures to see how a ${lab.nodes.length}-node compute cluster with ${esc(extV().label)} responds. VM data lives on the array, so drive failures are handled by the array. These outcomes are simplified for learning.` : `Pick failures to see how a ${lab.nodes.length}-node RF${lab.cluster.rf} cluster responds. The cluster tolerates ${ft()} simultaneous node or CVM failure${ft() > 1 ? 's' : ''} (fault tolerance ${ft()}). These outcomes are simplified for learning.`, '<button class="btn" data-act="clearFail">Clear failures</button>') + controls + s + '<ul class="results">' + failureResults() + '</ul>';
  };

  function failureResults() {
    const out = [];
    const add = (lvl, title, text) => out.push(`<li class="${lvl}"><b>${esc(title)}</b>${text}</li>`);
    const nodesDown = [...fail.nodes];
    const cvmOnly = [...fail.cvms].filter((id) => !fail.nodes.has(id));
    const domains = new Set([...nodesDown, ...cvmOnly]);
    const tol = ft();
    const names = (ids) => ids.map((id) => (node(id) || {}).name).join(', ');

    if (!lab.nodes.length) { add('', 'No nodes yet', 'Add nodes to the lab to simulate failures.'); return out.join(''); }
    if (!domains.size && !fail.tors.size && !fail.disk) {
      add('', 'Healthy', `All ${lab.nodes.length} nodes, CVMs and both ToR switches are up. ${isExt() ? 'VM data lives on ' + lab.storage.ext.name + ' (' + extV().label + ').' : 'Data is protected at RF' + lab.cluster.rf + '.'}`);
      return out.join('');
    }

    if (isExt() && domains.size) {
      const up = lab.nodes.length - nodesDown.length, v = extV();
      if (v.tolerance) add(up < 3 ? 'bad' : 'warn', up < 3 ? `Only ${up} node${up === 1 ? '' : 's'} running` : 'Within compute cluster tolerance', `${v.tolerance} ${up < 3 ? 'Fewer than three nodes are running, so cluster services stop until nodes return.' : 'VM data is on the array, so no data rebuild runs between nodes.'}`);
      else add('warn', 'Node or CVM failure with external storage', `VM data is on the array, so no data rebuild runs between nodes. The ${v.label} guide used here does not state a node fault tolerance for compute clusters. Check the vendor deployment guide.`);
    } else if (domains.size > tol) {
      add('bad', `Exceeds fault tolerance (${domains.size} of ${tol})`, `With RF${lab.cluster.rf} the cluster keeps ${lab.cluster.rf} copies of data and tolerates ${tol} simultaneous failure${tol > 1 ? 's' : ''}. With ${names([...domains])} unavailable at the same time, some data can have every copy on unavailable nodes. Expect the storage to stop serving that data, and the cluster may go offline until enough nodes return. Failures that happen one at a time, after rebuilds finish, are a different case.`);
    } else if (domains.size) {
      add('warn', 'Within fault tolerance', `The cluster stays online. Curator starts re-protecting data whose copy lived on ${names([...domains])}, using the surviving replicas and free space on the other nodes. Data stays available during the rebuild.`);
    }

    if (nodesDown.length) {
      const needRam = nodesDown.reduce((a, id) => { const u = hostUse(id); return a + u.ramVm + u.ramPc; }, 0);
      const freeRam = lab.nodes.filter((n) => !fail.nodes.has(n.id)).reduce((a, n) => { const u = hostUse(n.id); return a + (lab.hardware.ramGB - u.ramCvm - u.ramPc - u.ramVm); }, 0);
      const vmCount = nodesDown.reduce((a, id) => a + vmsOn(id).length + (pcOn(id) ? 1 : 0), 0);
      const fits = needRam <= freeRam;
      add(fits ? 'warn' : 'bad', `VM HA restart: ${vmCount} VM${vmCount === 1 ? '' : 's'} affected`, `VMs on ${names(nodesDown)} power off with the host and AHV HA restarts them on surviving hosts. They need ${fmt(needRam, 0)} GB and the surviving hosts have ${fmt(freeRam, 0)} GB free. ${fits ? 'There is enough memory for all of them.' : 'There is not enough memory; some VMs will not restart unless HA memory is reserved or workloads are reduced.'}`);
      const pcDown = pcHosts().filter((h) => pcUp() && nodesDown.includes(h)).length;
      if (pcDown && pcScale() && pcDown === 1) add('warn', 'Prism Central keeps running', 'One of the three Prism Central VMs was on a failed host. The other two keep serving on the virtual IP while HA restarts the third.');
      else if (pcDown) add('warn', 'Prism Central restarts', (pcScale() ? 'More than one Prism Central VM was on a failed host, so Prism Central is unavailable until HA restarts them.' : 'Prism Central was on a failed host. It is unavailable until HA restarts it.') + ' Prism Element on the cluster VIP stays reachable.');
    }

    if (cvmOnly.length) {
      add('warn', 'CVM down, host up', `VMs on ${names(cvmOnly)} keep running. Their storage I/O is redirected to CVMs on other hosts until the local CVM returns, so expect somewhat higher latency on those hosts. No VM restart is needed.`);
    }
    if (fail.nodes.size && [...fail.cvms].some((id) => fail.nodes.has(id))) {
      add('', 'Note', 'A CVM on a failed node is already counted with that node.');
    }

    if (fail.tors.size === 1) {
      const sw = lab.switches.find((s) => fail.tors.has(s.id));
      const bw = (mode, bond) => `${bond} (${esc(mode)}): traffic moves to the uplink on the other switch. ${mode === 'active-backup' ? 'Bandwidth does not change, because active-backup only uses one uplink at a time.' : 'It runs on half of its bandwidth until the switch returns.'}`;
      add('warn', `${sw.name} down`, `Each bond on every host loses one uplink. Expect a short interruption during failover. ${bw(lab.network.bondMode, 'br0-up')}${lab.network.layout === '2x2' ? ' ' + bw(lab.network.vmBondMode, 'br1-up') : ''}`);
    } else if (fail.tors.size === 2) {
      add('bad', 'Both ToR switches down', 'Every host loses its data uplinks. CVMs cannot reach each other, so the cluster cannot serve storage and VMs lose network access. This is a full outage until at least one switch returns.');
    }

    if (fail.disk) {
      const [id, d] = fail.disk.split(':');
      add('warn', 'Drive failure', `${esc((node(id) || {}).name)} drive ${Number(d) + 1} is marked failed. The cluster re-creates the affected copies from replicas on other nodes. VMs keep running; plan a drive replacement.`);
    }
    return out.join('');
  }

  /* ---------- editor ---------- */
  const F = (key, label, opt = {}) => Object.assign({ key, label }, opt);
  const nodeOpts = () => lab.nodes.map((n) => [n.id, n.name]);
  const netOpts = () => [['', 'none']].concat(lab.network.vmNetworks.map((n) => [n.id, `${n.name} (${vlanText(n)})`]));

  const BONDS = [['active-backup', 'active-backup'], ['balance-slb', 'balance-slb'], ['balance-tcp', 'balance-tcp (LACP)']];
  function editorFor(type, id) {
    switch (type) {
      case 'node': {
        const n = node(id); if (!n) return null;
        return { kind: 'Node', title: n.name, obj: n, fields: [F('name', 'Host name'), F('serial', 'Serial number'), F('hostIp', 'AHV host IP'), F('cvmIp', 'CVM IP'), F('ipmiIp', 'IPMI IP'), F('torAPort', lab.network.layout === '2x2' ? 'TOR-A port (vs0)' : 'TOR-A port'), F('torBPort', lab.network.layout === '2x2' ? 'TOR-B port (vs0)' : 'TOR-B port')].concat(lab.network.layout === '2x2' ? [F('torAPort2', 'TOR-A port (vs1)'), F('torBPort2', 'TOR-B port (vs1)')] : []).concat([F('oobPort', 'OOB switch port')]),
          note: `Rack position: ${esc(nodeRU(n.id))}. Hardware for all nodes is set in the hardware profile (homogeneous cluster).`, extra: hostSummary(id),
          del: () => removeNode(id), delLabel: 'Remove node' };
      }
      case 'switch': {
        const s = lab.switches.find((x) => x.id === id);
        return { kind: 'Switch', title: s.name, obj: s, fields: [F('name', 'Name'), F('role', 'Role'), F('model', 'Model'), F('mgmtIp', 'Management IP')],
          note: s.id === 'oob' ? 'Carries the BMC (IPMI) links. Foundation uses IPMI to image nodes.' : 'Both ToR switches should be configured as a pair (MLAG, vPC or similar) with the same VLANs trunked to every host port.' };
      }
      case 'hardware': {
        const p = platform();
        const platOpts = [['', 'Generic node (enter values)']].concat(PLATS().map((x) => [x.model, `${x.model}  (${x.formFactor}, ${x.sockets === 2 ? 'dual' : 'single'} socket)`]));
        if (p) {
          const hw = lab.hardware, st = p.storage[hw.storageIdx] || p.storage[0], g1 = st.groups[0], g2 = st.groups[1];
          const flds = [F('platform', 'Node type', { opts: platOpts })];
          if (p.cpus.length) flds.push(F('cpuName', `CPU (${p.sockets === 2 ? 'two per node' : 'one per node'})`, { opts: p.cpus.map((c) => [c.name, `${c.name.replace('Intel Xeon® ', 'Xeon ').replace('AMD EPYC™ ', 'EPYC ')}  ${c.cores} cores, ${c.ghz} GHz`]) }));
          if (p.memoryGB.length) flds.push(F('ramGB', 'Memory per node', { opts: p.memoryGB.map((m) => [m, m + ' GB']), num: 1 }));
          flds.push(F('storageIdx', 'Storage configuration', { opts: p.storage.map((x, i) => [i, x.type + ': ' + x.config]), num: 1 }));
          flds.push(F('diskCount', g1.media + ' drives per node', { opts: g1.counts.map((c) => [c, c]), num: 1 }), F('diskSizeTB', g1.media + ' drive size', { opts: g1.sizesTB.map((z) => [z, z + ' TB']), num: 1 }));
          if (g2) flds.push(F('hddCount', g2.media + ' drives per node', { opts: g2.counts.map((c) => [c, c]), num: 1 }), F('hddSizeTB', g2.media + ' drive size', { opts: g2.sizesTB.map((z) => [z, z + ' TB']), num: 1 }));
          flds.push(F('dataNics', 'Data NIC', { opts: nicOptions(p).map((x) => [x, x]) }));
          if (p.gpu.length) flds.push(F('gpu', 'GPU', { opts: [['None', 'None']].concat(p.gpu.map((g) => [cleanOpt(g), g])) }));
          const dec = decodeModel(p.model);
          const sy = p.sys && !p.sys.psuOnly ? p.sys : null;
          const dimm = sy ? sy.dimms.filter((x) => new RegExp('= ' + hw.ramGB + ' ?GB').test(x)) : [];
          const psuTxt = sy && sy.powerSupply.length ? sy.powerSupply.join('; ') + (sy.psu ? `, redundant at 110 V: ${sy.psu.redundant110V}, at 208-240 V: ${sy.psu.redundant208to240V}` : '') : '';
          const det = (title, body) => body ? `<details class="det"><summary>${esc(title)}</summary>${body}</details>` : '';
          const list = (arr) => arr && arr.length ? '<ul class="dl">' + arr.map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>' : '';
          const sysHtml = sy ? '<div class="kind" style="margin-top:12px">From the system specifications</div>' +
            kv([['Chassis', sy.chassis.join('; ')], ['Memory layout', dimm.length ? dimm.join(' or ') : 'see DIMM layouts'], ['Power supplies', psuTxt || 'see system specifications'], ['Power cables', sy.powerCable.join('; ')], ['Fans', sy.fans], ['TPM', sy.tpm.join('; ')]].filter((r) => r[1])) +
            det('Node naming and drive population', `<p class="small">${esc(sy.overview).replace(/\n/g, '<br>')}</p>` + (sy.driveConfigs.filter((d) => d[1]).length ? kv(sy.driveConfigs.filter((d) => d[1])) : '') + list(sy.driveRules)) +
            det('Back panel (' + sy.backPanel.length + ' items)', sy.backPanel.length ? '<table class="grid mini"><tbody>' + sy.backPanel.map((b) => `<tr><td class="mono">${esc(b[0])}</td><td>${esc(b[1])}</td></tr>`).join('') + '</tbody></table>' : '') +
            det('Front control panel', sy.controlPanel.length ? '<table class="grid mini"><tbody>' + sy.controlPanel.map((b) => `<tr><td class="mono">${esc(b[0])}</td><td>${esc(b[1])}</td></tr>`).join('') + '</tbody></table>' : '') +
            det('Supported DIMM layouts', list(sy.dimms)) +
            det('Internal components', list(sy.components)) +
            `<p class="muted" style="font-size:12px">Source: ${esc(sy.file)}</p>`
            : '<p class="muted" style="font-size:12px;margin-top:10px">No system specifications document is loaded for this model yet.' + (p.sys && p.sys.psu ? ` Power supply redundancy (from the PSU tables in other system specifications): 110 V ${esc(p.sys.psu.redundant110V)}, 208-240 V ${esc(p.sys.psu.redundant208to240V)}.` : '') + '</p>';
          const extra = kv([['Form factor', p.formFactor + (p.nodesPerBlock > 1 ? ' (' + p.nodesPerBlock + ' nodes share one chassis)' : '')], ['Processor family', p.cpuFamilies.join('; ')], ['Boot', p.boot], ['Onboard network', p.nicBoard.join('; ')], ['Power per block', p.powerTypicalVA ? p.powerTypicalVA + ' VA typical, ' + p.powerMaxVA + ' VA max' : 'see spec sheet'], ['Dimensions per block', p.dimensions.replace(/ Width/, ', Width').replace(/ Depth/, ', Depth')]]) +
            `<p class="muted" style="font-size:12.5px"><b>Use cases:</b> ${esc(p.useCases)}</p>` +
            (p.banner.length ? `<p class="muted" style="font-size:12.5px">${esc(p.banner.join(' '))}</p>` : '') +
            (dec ? '<div class="kind" style="margin-top:10px">Model number decoder</div>' + kv(dec) : '') +
            sysHtml +
            `<p class="muted" style="font-size:12px">Options come from the ${esc(p.model)} specification sheet. Confirm the final configuration with Nutanix before ordering.</p>`;
          return { kind: 'Node type', title: p.model, obj: hw, fields: flds, note: 'Applies to every node in the cluster. Pick the node type first; the CPU, memory, drive and NIC options follow its specification sheet.', extra,
            onSet: (k, v) => {
              if (k === 'platform') { applyPlatform(hw, v); return true; }
              if (k === 'cpuName') { const c = p.cpus.find((x) => x.name === v); if (c) hw.coresPerSocket = c.cores; }
              if (k === 'storageIdx') { applyStorage(hw); return true; }
              return false;
            } };
        }
        return { kind: 'Node type', title: lab.hardware.model, obj: lab.hardware, fields: [F('platform', 'Node type', { opts: platOpts }), F('model', 'Model'), F('sockets', 'CPU sockets', { num: 1 }), F('coresPerSocket', 'Cores per socket', { num: 1 }), F('ramGB', 'Memory per node (GB)', { num: 1 }), F('diskType', 'Drive type', { opts: [['NVMe', 'NVMe'], ['SSD', 'SSD'], ['SSD + HDD', 'SSD + HDD (hybrid)']] }), F('diskCount', 'Data drives per node', { num: 1 }), F('diskSizeTB', 'Drive size (TB)', { num: 1 }), F('bootDevice', 'Boot device'), F('dataNics', 'Data NICs'), F('bmc', 'BMC')],
          note: 'Generic example values. Pick an NX node type to use the options from its specification sheet.',
          onSet: (k, v) => { if (k === 'platform') { applyPlatform(lab.hardware, v); return true; } return false; } };
      }
      case 'cvm':
      case 'cvmcfg':
        return { kind: 'Controller VM', title: type === 'cvm' ? 'CVM on ' + (node(id) || {}).name : 'CVM sizing', obj: lab.cvm, fields: [F('vcpu', 'vCPU per CVM', { num: 1 }), F('ramGB', 'Memory per CVM (GB)', { num: 1 })],
          note: 'One CVM runs on every node and serves storage for that host. Sizing here is an example; actual CVM sizing depends on the AOS release, node memory and enabled features.',
          extra: type === 'cvm' ? kv([['CVM IP (eth0)', (node(id) || {}).cvmIp], ['Internal (eth1)', '192.168.5.2'], ['Host side (virbr0)', '192.168.5.1']]) : '' };
      case 'cluster':
        return { kind: 'Cluster', title: lab.cluster.name, obj: lab.cluster, fields: [F('name', 'Cluster name'), F('aos', 'AOS version'), F('hypervisor', 'Hypervisor', { ro: true }), F('ahv', 'AHV version'), F('foundation', 'Foundation version'), F('foundationIp', 'Foundation VM or laptop IP'), F('rf', 'Redundancy factor', { opts: [[2, 'RF2 (tolerates 1 failure)'], [3, 'RF3 (tolerates 2, needs 5+ nodes)']], num: 1 }), F('vip', 'Cluster virtual IP'), F('dsip', 'Data services IP'), F('timezone', 'Time zone'), F('peAuth', 'Prism Element sign-in', { opts: [['Local admin only', 'Local admin only (directory on Prism Central)'], ['Directory users allowed', 'Directory users allowed on Prism Element']] })],
          note: 'Renaming the cluster also renames the storage pool, user container and management subnet when they start with the old cluster name.' };
      case 'pc':
      {
        const so = pcScale();
        const f = [F('name', 'VM name'), F('deployment', 'Deployment', { opts: [['Single VM', 'Single VM'], ['Scale-out (3 VMs)', 'Scale-out (3 VMs, tolerates one VM failure)']] }),
          F('size', 'Size', { opts: Object.keys(PC_SIZES).map((k) => [k, k + ' (' + PC_SIZES[k][0] + ' vCPU, ' + PC_SIZES[k][1] + ' GB, ' + PC_SIZES[k][2] + ' GB disk)']) }),
          F('vcpu', so ? 'vCPU per VM' : 'vCPU', { num: 1 }), F('ramGB', so ? 'Memory per VM (GB)' : 'Memory (GB)', { num: 1 }), F('diskGB', so ? 'Disk per VM (GB)' : 'Disk (GB)', { num: 1 })];
        if (so) f.push(F('vip', 'Virtual IP (users and clusters connect here)'), F('ip', 'VM 1 IP'), F('ip2', 'VM 2 IP'), F('ip3', 'VM 3 IP'), F('fqdn', 'FQDN (points to the virtual IP)'),
          F('host', 'VM 1 host', { opts: nodeOpts() }), F('host2', 'VM 2 host', { opts: nodeOpts() }), F('host3', 'VM 3 host', { opts: nodeOpts() }));
        else f.push(F('ip', 'IP address'), F('fqdn', 'FQDN'), F('host', 'Runs on host', { opts: nodeOpts() }));
        return { kind: 'Prism Central', title: lab.pc.name, obj: lab.pc, fields: f,
          note: 'Picking a size fills vCPU, memory and disk per VM. Published sizes differ slightly between pc releases; check the release notes for the release you deploy. Scale-out is not available for X-Small.',
          onSet: (k, v) => {
            if (k === 'size') {
              if (v === 'X-Small' && pcScale()) { lab.pc.size = 'Small'; toast('X-Small cannot be scaled out; using Small'); v = 'Small'; }
              const z = PC_SIZES[v]; if (z) { lab.pc.vcpu = z[0]; lab.pc.ramGB = z[1]; lab.pc.diskGB = z[2]; }
              return true;
            }
            if (k === 'deployment') {
              if (/^Scale-out/.test(v) && lab.nodes.length < 3) { lab.pc.deployment = 'Single VM'; toast('Scale-out needs at least 3 nodes'); }
              else if (/^Scale-out/.test(v) && lab.pc.size === 'X-Small') { const z = PC_SIZES.Small; lab.pc.size = 'Small'; lab.pc.vcpu = z[0]; lab.pc.ramGB = z[1]; lab.pc.diskGB = z[2]; toast('X-Small cannot be scaled out; size changed to Small'); }
              return true;
            }
            if (/^host[23]?$/.test(k)) { const hs = pcHosts(); if (new Set(hs).size < hs.length) toast('Put each Prism Central VM on a different host'); return true; }
            return false;
          },
          del: () => { lab.pc.deployed = false; }, delLabel: 'Remove Prism Central' };
      }
      case 'vm': {
        const v = lab.vms.find((x) => x.id === id); if (!v) return null;
        return { kind: 'Virtual machine', title: v.name, obj: v, fields: [F('name', 'Name'), F('os', 'Guest OS'), F('vcpu', 'vCPU', { num: 1 }), F('ramGB', 'Memory (GB)', { num: 1 }), F('diskGB', 'Disk (GB)', { num: 1 }), F('network', 'Network', { opts: netOpts() }), F('host', 'Host', { opts: nodeOpts() })],
          del: () => { lab.vms = lab.vms.filter((x) => x.id !== id); }, delLabel: 'Delete VM' };
      }
      case 'vmsof': {
        const n = node(id);
        return { kind: 'Workloads', title: 'User VMs on ' + n.name, obj: null, fields: [], extra: hostSummary(id) + '<p class="muted">Open the VMs view to move or resize VMs.</p>' };
      }
      case 'vmnet': {
        const v = net(id); if (!v) return null;
        if (v.mgmt) {
          return { kind: 'VM network (management VLAN)', title: v.name, obj: v, fields: [F('name', 'Name'), F('subnet', 'Subnet'), F('gateway', 'Gateway')],
            note: `Default subnet on the same VLAN as the AHV hosts and CVMs, named after the cluster so it is easy to identify in Prism Central. The management VLAN is ${lab.network.mgmtTagging === 'Tagged' ? 'tagged, so this subnet uses VLAN ' + lab.network.mgmtVlan : 'native (untagged) on the switch, so this subnet uses VLAN ID 0 in AHV'}.`,
            extra: kv([['VLAN in AHV', vlanText(v)], ['Virtual switch', 'vs0']]),
            del: () => { lab.network.vmNetworks = lab.network.vmNetworks.filter((x) => x.id !== id); lab.vms.forEach((x) => { if (x.network === id) x.network = ''; }); }, delLabel: 'Delete subnet' };
        }
        return { kind: 'VM network', title: v.name, obj: v, fields: [F('name', 'Name'), F('vlan', 'VLAN ID', { num: 1 }), F('subnet', 'Subnet'), F('gateway', 'Gateway')].concat(lab.network.layout === '2x2' ? [F('vs', 'Virtual switch', { opts: [['vs0', 'vs0 (br0, with management)'], ['vs1', 'vs1 (br1, VM traffic)']] })] : []),
          note: 'VM networks are VLAN-backed subnets on a virtual switch. The VLAN must be trunked on the ToR ports of that virtual switch for every host.',
          del: () => { lab.network.vmNetworks = lab.network.vmNetworks.filter((x) => x.id !== id); lab.vms.forEach((x) => { if (x.network === id) x.network = ''; }); }, delLabel: 'Delete network' };
      }
      case 'netcfg': {
        const map = {
          mgmt: { kind: 'Management network', fields: [F('mgmtVlan', 'VLAN ID', { num: 1 }), F('mgmtTagging', 'Tagging', { opts: [['Native (untagged)', 'Native (untagged)'], ['Tagged', 'Tagged']] }), F('mgmtSubnet', 'Subnet'), F('mgmtGateway', 'Gateway')], note: 'AHV hosts, CVMs, the cluster VIP, the data services IP and Prism Central share this network in the sample.' },
          ipmi: { kind: 'IPMI network', fields: [F('ipmiVlan', 'VLAN ID', { num: 1 }), F('ipmiSubnet', 'Subnet'), F('ipmiGateway', 'Gateway')], note: 'BMC interfaces, used by Foundation for imaging and for remote console.' },
          bond: { kind: 'Uplink bond', fields: [F('bondMode', 'Bond mode', { opts: [['active-backup', 'active-backup'], ['balance-slb', 'balance-slb'], ['balance-tcp', 'balance-tcp (LACP)']] }), F('mtu', 'MTU', { num: 1 })], note: 'active-backup uses one uplink at a time and needs no special switch configuration. balance-tcp requires LACP on the switch side.' },
          vs: { kind: 'Virtual switch', fields: [F('layout', 'Uplink layout', { opts: [['1x2', '2 uplinks, one bond (vs0)'], ['2x2', '4 uplinks, two bonds (vs0 + vs1)']] }), F('virtualSwitch', 'Virtual switch'), F('bondMode', 'Bond mode', { opts: BONDS }), F('mtu', 'MTU', { num: 1 })], note: 'The default virtual switch vs0 maps to bridge br0 on every host and carries the AHV host and CVM traffic.' },
          bond1: { kind: 'VM uplink bond', fields: [F('vmBondMode', 'Bond mode', { opts: BONDS })], note: 'br1-up carries only user VM traffic in the 2x2 layout.' },
          vs1: { kind: 'VM virtual switch', fields: [F('vmSwitch', 'Virtual switch'), F('vmBondMode', 'Bond mode', { opts: BONDS })], note: 'A second virtual switch for user VM VLANs. Keeping VM traffic off vs0 isolates it from CVM replication traffic.' }
        }[id];
        return { kind: map.kind, title: map.kind, obj: lab.network, fields: map.fields, note: map.note };
      }
      case 'container': {
        const c = lab.storage.containers.find((x) => x.id === id); if (!c) return null;
        if (isExt()) {
          const e = lab.storage.ext;
          return { kind: 'Storage container (external)', title: c.name, obj: c, fields: [F('name', 'Name', { ro: c.system })].concat(e.vendor === 'ontap' ? [F('path', 'Export path', { opts: (e.exportPaths || []).map((x) => [x, x]) })] : []),
            note: e.vendor === 'ontap' ? 'The container lives on an ONTAP export path. ONTAP owns resiliency, encryption, compression and deduplication, so there is no RF or data reduction setting here.' : 'The container lives on ' + e.name + '. Resiliency and data services are handled by the array, so RF and data reduction settings are not shown.',
            del: c.system ? null : () => { lab.storage.containers = lab.storage.containers.filter((x) => x.id !== id); }, delLabel: 'Delete container' };
        }
        return { kind: 'Storage container', title: c.name, obj: c, fields: [F('name', 'Name', { ro: c.system }), F('rf', 'Replication factor', { opts: [[2, 'RF2'], [3, 'RF3']], num: 1 }), F('compression', 'Inline compression', { bool: 1 }), F('dedup', 'Deduplication', { bool: 1 }), F('ecx', 'Erasure coding (EC-X)', { bool: 1 })],
          note: c.system ? 'Created by the system. Keep it, but you can review its settings.' : 'A container RF cannot be higher than the cluster redundancy factor allows.',
          del: c.system ? null : () => { lab.storage.containers = lab.storage.containers.filter((x) => x.id !== id); }, delLabel: 'Delete container' };
      }
      case 'extstore': {
        const e = lab.storage.ext, v = extV(), two = v.paths === 2;
        const f = [F('vendor', 'Array type', { opts: Object.keys(EXT()).map((k) => [k, EXT()[k].label]) }), F('name', 'External storage name in Prism'), F('model', 'Array model'),
          F('mgmt', e.vendor === 'ontap' ? 'SVM management LIF (IP or FQDN)' : 'Array management IP or FQDN'), F('user', e.vendor === 'pure' ? 'Realm admin user' : (e.vendor === 'ontap' ? 'REST service account' : 'Storage Operator account')),
          F('capacityTB', e.vendor === 'pure' ? 'Advertised size on the pod (TB)' : 'Capacity presented to Nutanix (TB)', { num: 1 }),
          F('vlanA', two ? 'Storage VLAN A' : 'Storage VLAN', { num: 1 }), F('subnetA', two ? 'Storage subnet A' : 'Storage subnet')];
        if (two) f.push(F('vlanB', 'Storage VLAN B', { num: 1 }), F('subnetB', 'Storage subnet B'));
        f.push(F('mtu', 'Storage MTU', { num: 1 }));
        if (e.vendor === 'pure') f.push(F('realm', 'Realm'), F('pod', 'Pod'));
        if (e.vendor === 'ontap') f.push(F('svm', 'SVM name'), F('exportPaths', 'Export paths (comma separated, up to 10)', { list: 1 }), F('servicePath', 'Dedicated service volume path'));
        return { kind: 'External storage', title: e.name, obj: e, fields: f,
          note: v.intro + ' Confirm that your node model is on the Nutanix External Storage Compatibility Matrix for this array.',
          onSet: (k, val) => {
            if (k === 'vendor') { const d = defaultExt(val, lab.cluster.name); e.model = d.model; if (val === 'ontap') lab.storage.containers.forEach((x) => { if (!x.path) x.path = (e.exportPaths || [])[0]; }); return true; }
            if (k === 'exportPaths' && Array.isArray(val) && val.length > 10) { e.exportPaths = val.slice(0, 10); toast('ONTAP allows up to 10 export paths per cluster'); return true; }
            return false;
          },
          extra: kv([['Protocol', v.protocol], ['Storage networks', two ? 'Two, one per fabric' : 'One, on ntnx0'], ['Internal interface pool', ipIn(e.subnetA, 11) + ' to ' + ipIn(e.subnetA, 42)]]) };
      }
      case 'pool':
        return { kind: 'Storage pool', title: lab.storage.poolName, obj: lab.storage, fields: [F('poolName', 'Storage pool name'), F('defaultContainerRemoved', 'Default container deleted after cluster creation', { bool: 1 }), F('planningOverheadPct', 'Planning overhead (%)', { num: 1 })],
          note: 'A cluster has one storage pool. Renaming it after the cluster makes it easy to identify when many clusters are registered to Prism Central. Overhead is your own planning assumption for system space, metadata and headroom, not a Nutanix published figure.' };
      case 'service': {
        const labels = { dns: 'DNS servers (comma separated)', ntp: 'NTP servers (comma separated)', directory: 'Directory service', smtp: 'SMTP relay', syslog: 'Syslog target', lcmSource: 'LCM source', proxy: 'HTTP proxy' };
        const isList = id === 'dns' || id === 'ntp';
        const extraF = id === 'directory' ? [F('directoryTarget', 'Connected to', { opts: [['Prism Central only', 'Prism Central only'], ['Prism Central and Prism Element', 'Prism Central and Prism Element']] })] : [];
        return { kind: 'Infrastructure service', title: labels[id].replace(/ \(.*\)/, ''), obj: lab.services, fields: [F(id, labels[id], isList ? { list: 1 } : (id === 'lcmSource' ? { opts: [['Internet (Nutanix portal)', 'Internet (Nutanix portal)'], ['Dark site (local web server)', 'Dark site (local web server)']] } : {}))].concat(extraF),
          note: id === 'ntp' ? 'Use reliable NTP sources reachable from the CVMs. Time drift between CVMs causes cluster issues.' : (id === 'dns' ? 'CVMs and Prism Central need working forward and reverse DNS.' : (id === 'directory' ? 'Directory users sign in through Prism Central. Prism Element keeps only its local admin account, so access to each cluster is managed in one place.' : '')) };
      }
    }
    return null;
  }

  function kv(rows) { return '<div class="kv">' + rows.map((r) => `<span>${esc(r[0])}</span><span>${esc(r[1])}</span>`).join('') + '</div>'; }
  function hostSummary(id) {
    const u = hostUse(id);
    return kv([['VMs on host', vmsOn(id).length + (pcOn(id) ? 1 : 0)], ['vCPU allocated', u.vcpuCvm + u.vcpuPc + u.vcpuVm + ' of ' + cores() + ' cores'], ['Memory allocated', u.ramCvm + u.ramPc + u.ramVm + ' of ' + lab.hardware.ramGB + ' GB'], isExt() ? ['Local data storage', 'None, VM data on ' + lab.storage.ext.name] : ['Raw storage', fmt(nodeRawTB()) + ' TB']]);
  }

  function openEditor(type, id) {
    const ed = editorFor(type, id);
    if (!ed) return;
    sel = { type, id };
    let h = `<div class="kind">${esc(ed.kind)}</div><h3>${esc(ed.title)}</h3>`;
    if (ed.note) h += `<div class="note">${esc(ed.note)}</div>`;
    ed.fields.forEach((f, i) => {
      const v = ed.obj[f.key];
      const fid = 'f' + i;
      if (f.bool) {
        h += `<div class="field check"><input type="checkbox" id="${fid}" data-k="${f.key}"${v ? ' checked' : ''}><label for="${fid}">${esc(f.label)}</label></div>`;
      } else if (f.opts) {
        h += `<div class="field"><label for="${fid}">${esc(f.label)}</label><select id="${fid}" data-k="${f.key}"${f.num ? ' data-num="1"' : ''}>${f.opts.map((o) => `<option value="${esc(o[0])}"${String(o[0]) === String(v) ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select></div>`;
      } else {
        const val = f.list ? (v || []).join(', ') : v;
        h += `<div class="field"><label for="${fid}">${esc(f.label)}</label><input id="${fid}" data-k="${f.key}" value="${esc(val)}"${f.num ? ' type="number" min="0" step="any" data-num="1"' : ''}${f.list ? ' data-list="1"' : ''}${f.ro ? ' readonly' : ''}></div>`;
      }
    });
    if (ed.extra) h += ed.extra;
    h += '<div class="panel-actions">';
    if (ed.del) h += `<button class="btn danger" id="btnDel">${esc(ed.delLabel || 'Delete')}</button>`;
    h += '<button class="btn" id="btnClose">Close</button></div>';
    const panel = $('#panel');
    panel.innerHTML = h;
    panel.oninput = panel.onchange = (e) => {
      const el = e.target; const k = el.dataset.k; if (!k || !ed.obj) return;
      let val = el.type === 'checkbox' ? el.checked : el.value;
      if (el.dataset.num) { val = Number(val); if (!isFinite(val)) return; }
      if (el.dataset.list) val = String(val).split(',').map((x) => x.trim()).filter(Boolean);
      if (type === 'cluster' && k === 'rf' && val === 3 && lab.nodes.length < 5) { toast('RF3 needs at least 5 nodes'); el.value = String(ed.obj.rf); return; }
      const oldVal = ed.obj[k];
      ed.obj[k] = val;
      if (type === 'cluster' && k === 'name' && oldVal && val) renameFromCluster(String(oldVal), String(val));
      if (ed.onSet && ed.onSet(k, val)) { normalize(lab); save(); render(false); openEditor(type, id); return; }
      normalize(lab);
      save(); render(false);
      if (k === 'layout') { openEditor(type, id); return; }
      if (k === 'name') { const t = panel.querySelector('h3'); if (t) t.textContent = val; }
    };
    const del = $('#btnDel');
    if (del) del.onclick = () => { ed.del(); sel = null; save(); render(false); backToList(); };
    $('#btnClose').onclick = () => { sel = null; render(false); backToList(); };
    render(false);
  }
  function renameFromCluster(oldN, newN) {
    const fix = (s) => (typeof s === 'string' && s.indexOf(oldN) === 0 ? newN + s.slice(oldN.length) : s);
    lab.storage.poolName = fix(lab.storage.poolName);
    lab.storage.containers.forEach((c) => { if (!c.system) c.name = fix(c.name); });
    lab.network.vmNetworks.forEach((v) => { v.name = fix(v.name); });
  }
  function backToList() { if (lastList) openList(lastList); else clearPanel(); }
  function clearPanel() {
    $('#panel').innerHTML = '<div class="panel-empty"><h3>Details</h3><p>Select a node, switch, VM, network, container or service in the diagram to see its settings here. Changes are saved in this browser automatically.</p></div>';
  }

  /* ---------- mutations ---------- */
  function nextId(prefix, list) { let i = list.length + 1; while (list.some((x) => x.id === prefix + i)) i++; return prefix + i; }
  function bumpIp(ipStr, by) { const p = String(ipStr).split('.').map(Number); if (p.length !== 4 || p.some(isNaN)) return ''; p[3] = Math.min(254, p[3] + by); return p.join('.'); }
  function addNode() {
    if (lab.nodes.length >= 16) { toast('This lab supports up to 16 nodes'); return; }
    const last = lab.nodes[lab.nodes.length - 1] || { hostIp: '10.10.10.10', cvmIp: '10.10.10.30', ipmiIp: '10.10.11.10' };
    const id = nextId('n', lab.nodes);
    const num = lab.nodes.length + 1;
    lab.nodes.push({ id, name: 'NTX-N' + num, serial: 'EXAMPLE-SN-' + String(num).padStart(2, '0'), hostIp: bumpIp(last.hostIp, 1), cvmIp: bumpIp(last.cvmIp, 1), ipmiIp: bumpIp(last.ipmiIp, 1), torAPort: 'Eth1/' + num, torBPort: 'Eth1/' + num, oobPort: 'Gi1/0/' + num });
    normalize(lab);
    if (lab.nodes.length === 1 && !lab.pc.host) lab.pc.host = id;
    if (lab.nodes.length === 3 && !lab.storage.containers.length) { lab.storage.containers.push({ id: 'ctr-mgmt', name: 'NutanixManagementShare', system: true, rf: 2, compression: true, dedup: false, ecx: false }, { id: 'ctr-user', name: lab.cluster.name + '-CTR', system: false, rf: 2, compression: true, dedup: false, ecx: false }); toast('Cluster created: system container and ' + lab.cluster.name + '-CTR added'); }
    save(); render(); openEditor('node', id);
  }
  function removeNode(id) {
    const target = lab.nodes.find((n) => n.id !== id) || { id: '' };
    lab.nodes = lab.nodes.filter((n) => n.id !== id);
    lab.vms.forEach((v) => { if (v.host === id) v.host = target.id; });
    if (lab.pc.host === id) lab.pc.host = target.id;
    ['host2', 'host3'].forEach((k) => { if (lab.pc[k] === id) lab.pc[k] = ''; }); // normalize picks new hosts
    if (!lab.nodes.length) lab.pc.deployed = false;
    if (Number(lab.cluster.rf) === 3 && lab.nodes.length < 5) lab.cluster.rf = 2;
    fail.nodes.delete(id); fail.cvms.delete(id);
  }
  function addVm() {
    if (!lab.nodes.length) { toast('Add nodes before creating VMs'); return; }
    const id = 'vm-' + Date.now().toString(36);
    const load = lab.nodes.map((n) => ({ id: n.id, ram: hostUse(n.id).ramVm + hostUse(n.id).ramPc })).sort((a, b) => a.ram - b.ram);
    lab.vms.push({ id, name: 'NEW-VM-' + (lab.vms.length + 1), vcpu: 2, ramGB: 8, diskGB: 100, network: (lab.network.vmNetworks[0] || {}).id || '', host: load[0].id, os: 'Linux' });
    save(); render(); openEditor('vm', id);
  }
  function addNet() {
    const id = 'net-' + Date.now().toString(36);
    const vlan = Math.max(99, ...lab.network.vmNetworks.map((n) => Number(n.vlan) || 0)) + 10;
    netTab = 'subnets';
    lab.network.vmNetworks.push({ id, name: 'VM-Net-' + vlan, vlan, subnet: `10.10.${vlan % 255}.0/24`, gateway: `10.10.${vlan % 255}.1`, vs: lab.network.layout === '2x2' ? 'vs1' : 'vs0' });
    save(); render(); openEditor('vmnet', id);
  }
  function deployPc() {
    if (lab.nodes.length < 3) { toast('Create a cluster of at least 3 nodes first'); return; }
    lab.pc.deployed = true; if (!node(lab.pc.host)) lab.pc.host = lab.nodes[0].id;
    save(); render(); openEditor('pc', 'pc');
  }
  function addMgmtSubnet() {
    if (lab.network.vmNetworks.some((v) => v.mgmt)) { toast('A management VLAN subnet already exists'); return; }
    netTab = 'subnets';
    lab.network.vmNetworks.unshift({ id: 'net-mgmt', name: lab.cluster.name + '-Mgmt', mgmt: true, subnet: lab.network.mgmtSubnet, gateway: lab.network.mgmtGateway, vs: 'vs0' });
    save(); render(); openEditor('vmnet', 'net-mgmt');
  }
  function setStorageMode(mode) {
    if (lab.storage.mode === mode) return;
    lab.storage.mode = mode;
    fail.disk = '';
    save(); render(false); openList('storage');
    toast(mode === 'external' ? 'External storage: VM data moves to ' + extV().label + ', nodes keep boot devices only' : 'HCI: data drives in every node form the storage pool');
  }
  function addCtr() {
    const id = 'ctr-' + Date.now().toString(36);
    lab.storage.containers.push({ id, name: 'Container-' + (lab.storage.containers.length + 1), system: false, rf: Number(lab.cluster.rf), compression: true, dedup: false, ecx: false, path: (lab.storage.ext.exportPaths || [])[0] });
    save(); render(); openEditor('container', id);
  }

  /* ---------- sidebar ---------- */
  let menuSel = 'rack';
  let lastList = null;
  let netTab = 'vswitches'; // which list the Networking panel shows: 'vswitches' or 'subnets'
  function menu() {
    const two = lab.network.layout === '2x2';
    return [
      { g: 'Start from', items: [{ id: 'empty', label: 'Empty lab', sub: 'Build a cluster from scratch', start: 1, act: 'empty' }] },
      { g: 'Completed examples', items: Object.keys(window.NBL_PRESETS).map((k) => ({ id: 'preset-' + k, icon: '▸', label: window.NBL_PRESETS[k].short || window.NBL_PRESETS[k].label, act: 'preset:' + k })) },
      { g: 'Learn', items: [
        { id: 'iso', icon: '◇', label: 'Cluster at a glance', view: 'iso', badge: 'new' },
        { id: 'tour-write', icon: '▶', label: 'How a write is protected', view: 'tour', badge: 'new' },
        { id: 'concepts', icon: '?', label: 'Nutanix concepts', view: 'concepts' }] },
      { g: 'Physical', items: [
        { id: 'nodetype', icon: '◧', label: 'Node type', view: 'physical', edit: ['hardware', 'hw'] },
        { id: 'rack', icon: '▤', label: 'Rack and cabling', view: 'physical', list: 'rack', count: lab.nodes.length }] },
      { g: 'Cluster', items: [
        { id: 'cluster', icon: '◎', label: 'Cluster', view: 'management', edit: ['cluster', 'cluster'], count: lab.nodes.length >= 3 ? 1 : 0 },
        { id: 'resources', icon: '▦', label: 'Compute and memory', view: 'resources' }] },
      { g: 'Storage', items: [
        { id: 'storage', icon: '▭', label: isExt() ? 'Storage (external)' : 'Storage pool and containers', view: 'storage', list: 'storage', count: lab.storage.containers.length }] },
      { g: 'Networking', items: [
        { id: 'network', icon: '⌥', label: 'Virtual switches and subnets', view: 'network', list: 'network', count: (lab.nodes.length ? (two ? 2 : 1) : 0) + lab.network.vmNetworks.length }] },
      { g: 'Management', items: [
        { id: 'pc', icon: '◈', label: 'Prism Central', view: 'management', edit: pcUp() ? ['pc', 'pc'] : null, act2: pcUp() ? null : 'deployPc', count: pcUp() ? 1 : 0 },
        { id: 'services', icon: '⚙', label: 'Infrastructure services', view: 'management', list: 'services', count: 7 }] },
      { g: 'Workloads', items: [{ id: 'vms', icon: '▢', label: 'Virtual machines', view: 'vms', list: 'vms', count: lab.vms.length + (pcUp() ? 1 : 0) }] },
      { g: 'Operations', items: [{ id: 'failure', icon: '⚠', label: 'Failure scenarios', view: 'failure' }] },
      { g: 'Add-ons', items: Object.keys(ADDONS).map((k) => ({ id: 'addon-' + k, icon: '+', label: ADDONS[k][0], addon: k, soon: ADDON_GUIDES[k] ? 0 : 1, guide: ADDON_GUIDES[k] ? 1 : 0, view: ADDON_GUIDES[k] ? ADDON_GUIDES[k][2] : undefined })) }
    ];
  }
  function renderSide() {
    $('#side').innerHTML = menu().map((grp) => `<div class="sgroup"><div class="sglabel">${esc(grp.g)}</div>` + grp.items.map((it) => it.start
      ? `<button class="sitem start${menuSel === it.id ? ' on' : ''}" data-menu="${it.id}"><b>${esc(it.label)}</b><small>${esc(it.sub)}</small></button>`
      : `<button class="sitem${menuSel === it.id ? ' on' : ''}${it.soon ? ' soon' : ''}" data-menu="${it.id}"><span class="sicon">${it.icon}</span><span class="slabel">${esc(it.label)}</span>${it.count !== undefined ? `<span class="scount">${it.count}</span>` : ''}${it.soon ? '<span class="scount">soon</span>' : ''}${it.guide ? '<span class="scount">guide</span>' : ''}${it.badge ? `<span class="scount new">${esc(it.badge)}</span>` : ''}</button>`).join('') + '</div>').join('');
  }
  function pickMenu(id) {
    const it = [].concat(...menu().map((g) => g.items)).find((x) => x.id === id);
    if (!it) return;
    if (it.act) { runStart(it.act); return; }
    if (id === 'tour-write' && menuSel !== id) window.NBL_ISO.setStep(0);
    menuSel = id; lastList = null;
    if (it.view) view = it.view;
    sel = null;
    render(false);
    if (it.edit) openEditor(it.edit[0], it.edit[1]);
    else if (it.act2) { clearPanel(); $('#panel').innerHTML = '<div class="kind">Prism Central</div><h3>Not deployed</h3><p class="muted">Prism Central manages one or more clusters from one place. Deploy it once the cluster has at least 3 nodes.</p><div class="panel-actions"><button class="btn primary" data-act="deployPc">Deploy Prism Central</button></div>'; }
    else if (it.list) openList(it.list);
    else if (it.addon && ADDON_GUIDES[it.addon]) { const a = ADDONS[it.addon], g = ADDON_GUIDES[it.addon]; $('#panel').innerHTML = `<div class="kind">Add-on: lab guide</div><h3>${esc(a[0])}</h3><p>${esc(a[1])}</p><p>${esc(g[1])}</p><div class="panel-actions"><a class="btn primary" style="text-decoration:none" href="${g[0]}">Open the lab guide</a></div><p class="muted">The middle view lists every phase. Pick one to jump straight to it in the guide.</p>`; }
    else if (it.addon) { const a = ADDONS[it.addon]; $('#panel').innerHTML = `<div class="kind">Add-on (coming soon)</div><h3>${esc(a[0])}</h3><p>${esc(a[1])}</p><p class="muted">This add-on will get its own view and objects in a future release of the lab.</p>`; }
    else clearPanel();
  }
  function runStart(act) {
    const prev = JSON.stringify(lab);
    lab = normalize(act === 'empty' ? window.NBL_EMPTY() : window.NBL_SAMPLE(act.split(':')[1]));
    fail.nodes.clear(); fail.cvms.clear(); fail.tors.clear(); fail.disk = ''; sel = null;
    menuSel = 'rack'; view = 'physical';
    save(); render(false);
    if (act === 'empty') openList('rack'); else clearPanel();
    toast(act === 'empty' ? 'Empty lab: add nodes to begin' : 'Loaded: ' + lab.cluster.name + ', ' + lab.nodes.length + ' nodes, RF' + lab.cluster.rf, () => { lab = normalize(JSON.parse(prev)); save(); render(true); toast('Previous lab restored'); });
  }
  function openList(kind) {
    lastList = kind;
    if (kind === 'cut') { openCutPanel(); return; }
    if (kind === 'storage') {
      const ext = isExt(), e = lab.storage.ext, v = extV(), c = clusterNums();
      const row = (type, id, a, b) => `<button class="orow" data-type="${type}" data-id="${esc(id)}"><span>${esc(a)}</span><small>${esc(b || '')}</small></button>`;
      const ctrRows = lab.storage.containers.length ? '<div class="olist">' + lab.storage.containers.map((x) => row('container', x.id, x.name, ext ? (e.vendor === 'ontap' ? (x.path || (e.exportPaths || [])[0] || '') : e.name) : 'RF' + x.rf)).join('') + '</div>' : '<p class="muted">No containers yet.</p>';
      let h = '<div class="kind">List</div><h3>Storage</h3>';
      h += `<div class="seg" role="group" aria-label="Storage type"><button class="btn${ext ? '' : ' primary'}" data-act="stHci">HCI</button><button class="btn${ext ? ' primary' : ''}" data-act="stExt">External storage</button></div>`;
      if (!ext) {
        h += '<div class="kind" style="margin-top:14px">HCI: storage pool and containers</div>';
        h += '<p class="small muted" style="margin:4px 0 8px">Every node contributes its data drives to one storage pool. Containers are carved from the pool.</p>';
        h += '<div class="olist">' + row('pool', 'pool', lab.storage.poolName, fmt(c.raw) + ' TB raw') + '</div>';
        h += `<div class="kind" style="margin-top:12px">Containers (${lab.storage.containers.length})</div>` + ctrRows;
      } else {
        h += '<div class="kind" style="margin-top:14px">External storage</div>';
        h += '<p class="small muted" style="margin:4px 0 8px">Compute nodes keep VM data on one external array. Pick the array to set the vendor, network and connection details.</p>';
        h += '<div class="olist">' + row('extstore', 'ext', e.name, v.short + ', ' + v.protocol) + '</div>';
        h += `<div class="kind" style="margin-top:12px">Containers on the array (${lab.storage.containers.length})</div>` + ctrRows;
      }
      h += '<div class="panel-actions"><button class="btn primary" data-act="addCtr">Add container</button></div>';
      $('#panel').innerHTML = h;
      return;
    }
    if (kind === 'rack') {
      // One panel for the physical layer: nodes (with Add node) and the three switches.
      const rk = rackLayout(), rows = (type, items) => '<div class="olist">' + items.map((x) => `<button class="orow" data-type="${type}" data-id="${esc(x[0])}"><span>${esc(x[1])}</span><small>${esc(x[2] || '')}</small></button>`).join('') + '</div>';
      let h = '<div class="kind">List</div><h3>Rack and cabling</h3>';
      h += `<p class="small muted" style="margin:4px 0 0">Select a node or switch to edit its name, ports and addresses.</p>`;
      h += `<div class="kind" style="margin-top:14px">Nodes (${lab.nodes.length})</div>`;
      h += lab.nodes.length ? rows('node', lab.nodes.map((n) => [n.id, n.name, (rk.ruOf[n.id] || 'not racked').split(',')[0] + '  ' + n.hostIp])) : '<p class="muted">No nodes yet. A standard cluster needs at least 3 nodes.</p>';
      h += '<div class="panel-actions"><button class="btn primary" data-act="addNode">Add node</button></div>';
      h += `<div class="kind" style="margin-top:16px">Switches (${lab.switches.length})</div>`;
      h += rows('switch', lab.switches.map((x) => [x.id, x.name, x.role]));
      $('#panel').innerHTML = h;
      return;
    }
    const L0 = {
      nodes: { t: 'Nodes', type: 'node', items: lab.nodes.map((n) => [n.id, n.name, n.hostIp]), add: 'addNode', addL: 'Add node', empty: 'No nodes yet. A standard cluster needs at least 3 nodes.' },
      switches: { t: 'Switches', type: 'switch', items: lab.switches.map((x) => [x.id, x.name, x.role]) },
      vswitches: { t: 'Virtual switches', type: 'netcfg', items: lab.nodes.length ? [['vs', String(lab.network.virtualSwitch), 'host and CVM traffic'], ['bond', 'br0-up bond', lab.network.bondMode]].concat(lab.network.layout === '2x2' ? [['vs1', String(lab.network.vmSwitch), 'VM traffic'], ['bond1', 'br1-up bond', lab.network.vmBondMode]] : []) : [], empty: 'Virtual switches are created with the cluster. Add nodes first.' },
      subnets: { t: 'Subnets', type: 'vmnet', items: lab.network.vmNetworks.map((v) => [v.id, v.name, vlanText(v)]), add: 'addNet', addL: 'Add subnet', add2: lab.network.vmNetworks.some((v) => v.mgmt) ? null : 'addMgmtSubnet', add2L: 'Add management VLAN subnet', empty: 'No subnets yet.' },
      containers: { t: 'Storage containers', type: 'container', items: lab.storage.containers.map((c) => [c.id, c.name, 'RF' + c.rf]), add: 'addCtr', addL: 'Add container' },
      services: { t: 'Infrastructure services', type: 'service', items: [['dns', 'DNS', lab.services.dns.join(', ')], ['ntp', 'NTP', lab.services.ntp.join(', ')], ['directory', 'Directory', lab.services.directoryTarget], ['smtp', 'SMTP', lab.services.smtp], ['syslog', 'Syslog', lab.services.syslog], ['lcmSource', 'LCM source', lab.services.lcmSource], ['proxy', 'HTTP proxy', lab.services.proxy]] },
      vms: { t: 'Virtual machines', type: 'vm', items: lab.vms.map((v) => [v.id, v.name, v.vcpu + ' vCPU / ' + v.ramGB + ' GB']), add: 'addVm', addL: 'Add VM', empty: 'No VMs yet.' }
    };
    const lists = L0, L = kind === 'network' ? L0[netTab] : L0[kind];
    let h;
    if (kind === 'network') {
      // One Networking panel with a switch between virtual switches and subnets, like the Storage panel.
      const nv = lab.nodes.length ? (lab.network.layout === '2x2' ? 2 : 1) : 0, ns = lists.subnets.items.length;
      h = '<div class="kind">List</div><h3>Networking</h3>';
      h += `<div class="seg" role="group" aria-label="Networking list"><button class="btn${netTab === 'vswitches' ? ' primary' : ''}" data-act="netVs">Virtual switches (${nv})</button><button class="btn${netTab === 'subnets' ? ' primary' : ''}" data-act="netSub">Subnets (${ns})</button></div>`;
      h += netTab === 'vswitches'
        ? '<div class="kind" style="margin-top:14px">Virtual switches and bonds</div><p class="small muted" style="margin:4px 0 8px">Created with the cluster. vs0 carries host and CVM traffic' + (lab.network.layout === '2x2' ? '; vs1 carries VM traffic on its own bond.' : ' and VM traffic.') + '</p>'
        : '<div class="kind" style="margin-top:14px">Subnets</div><p class="small muted" style="margin:4px 0 8px">VM networks on the virtual switches. Each subnet is a VLAN with an address range and gateway.</p>';
    } else h = `<div class="kind">List</div><h3>${esc(L.t)} <span class="muted" style="font-weight:400">(${L.items.length})</span></h3>`;
    h += L.items.length ? '<div class="olist">' + L.items.map((x) => `<button class="orow" data-type="${L.type}" data-id="${esc(x[0])}"><span>${esc(x[1])}</span><small>${esc(x[2] || '')}</small></button>`).join('') + '</div>' : `<p class="muted">${esc(L.empty || 'None')}</p>`;
    if (L.add || L.add2) h += '<div class="panel-actions">' + (L.add ? `<button class="btn primary" data-act="${L.add}">${esc(L.addL)}</button>` : '') + (L.add2 ? `<button class="btn" data-act="${L.add2}">${esc(L.add2L)}</button>` : '') + '</div>';
    $('#panel').innerHTML = h;
  }

  /* ---------- Foundation export: cut sheet and install.nutanix.com style config ---------- */
  const maskOf = (cidr) => { const b = Number(String(cidr || '').split('/')[1]); if (!(b >= 0 && b <= 32)) return ''; const m = b ? (~0 << (32 - b)) >>> 0 : 0; return [24, 16, 8, 0].map((sh) => (m >>> sh) & 255).join('.'); };
  const ipNum = (ip) => { const p = String(ip || '').split('.').map(Number); return p.length === 4 && p.every((x) => x >= 0 && x <= 255 && Number.isInteger(x)) ? ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3] : null; };
  const inSubnet = (ip, cidr) => { const a = ipNum(ip), n = ipNum(String(cidr || '').split('/')[0]), b = Number(String(cidr || '').split('/')[1]); if (a === null || n === null || !(b >= 0 && b <= 32)) return false; const m = b ? (~0 << (32 - b)) >>> 0 : 0; return ((a & m) >>> 0) === ((n & m) >>> 0); };
  // nodes grouped by chassis, with the Foundation node position (A, B, C, D) and rack unit
  function foundationBlocks() {
    const rk = rackLayout(), bi = rk.bi, out = [];
    for (let b = 0; b * bi.n < lab.nodes.length; b++) {
      const nodes = lab.nodes.slice(b * bi.n, b * bi.n + bi.n);
      out.push({ n: b + 1, nodes: nodes.map((nd, k) => ({ nd, pos: 'ABCD'[k] || String(k + 1), ru: (rk.ruOf[nd.id] || 'not racked').split(',')[0] })) });
    }
    return out;
  }
  // Same layout as the configuration file from install.nutanix.com, so it can be imported in Foundation.
  function foundationConfig() {
    const nw = lab.network, sv = lab.services;
    return { config: {
      bond_mode: '', bond_lacp_rate: null, rdma_passthrough: false, ui_platform: 'nutanix_nx',
      current_cvm_vlan_tag: nw.mgmtTagging === 'Tagged' ? String(nw.mgmtVlan) : '0',
      hypervisor_netmask: maskOf(nw.mgmtSubnet), cvm_netmask: maskOf(nw.mgmtSubnet),
      hypervisor_gateway: nw.mgmtGateway, cvm_gateway: nw.mgmtGateway,
      ipmi_netmask: maskOf(nw.ipmiSubnet), ipmi_gateway: nw.ipmiGateway,
      ui_skip_network_check: false,
      clusters: [{ redundancy_factor: Number(lab.cluster.rf), timezone: lab.cluster.timezone, cluster_members: lab.nodes.map((n) => n.cvmIp),
        cluster_name: lab.cluster.name, cluster_external_ip: lab.cluster.vip, cvm_ntp_servers: (sv.ntp || []).join(','), cvm_dns_servers: (sv.dns || []).join(',') }],
      blocks: foundationBlocks().map((b) => ({ block_id: null, ui_block_id: '', nodes: b.nodes.map((x) => ({
        node_position: x.pos, ipmi_ip: x.nd.ipmiIp, hypervisor_ip: x.nd.hostIp, cvm_ip: x.nd.cvmIp, hypervisor_hostname: x.nd.name, cvm_gb_ram: Number(lab.cvm.ramGB) })) }))
    } };
  }
  // Things to fix before the cut sheet goes to an engineer: [level, title, detail]
  function cutChecks() {
    // each item names the editor that fixes it (type, id), so the panel can link straight to it
    const out = [], nw = lab.network, add = (l, t, d, type, id) => out.push([l, t, d, type || '', id || '']);
    if (lab.nodes.length < 3) add('bad', 'Fewer than 3 nodes', 'A standard cluster needs at least 3 nodes.', 'list', 'rack');
    const all = [];
    lab.nodes.forEach((n) => { all.push([n.hostIp, n.name + ' AHV', 'node', n.id], [n.cvmIp, n.name + ' CVM', 'node', n.id], [n.ipmiIp, n.name + ' IPMI', 'node', n.id]); });
    all.push([lab.cluster.vip, 'Cluster VIP', 'cluster', 'cluster'], [lab.cluster.dsip, 'Data services IP', 'cluster', 'cluster']);
    if (pcUp()) (pcScale() ? [[lab.pc.vip, 'Prism Central VIP'], [lab.pc.ip, 'PC VM 1'], [lab.pc.ip2, 'PC VM 2'], [lab.pc.ip3, 'PC VM 3']] : [[lab.pc.ip, 'Prism Central']]).forEach((x) => all.push(x.concat(['pc', 'pc'])));
    if (lab.cluster.foundationIp) all.push([lab.cluster.foundationIp, 'Foundation VM', 'cluster', 'cluster']);
    const seen = {};
    all.forEach(([ip, who, type, id]) => { if (!ip) return; if (seen[ip]) add('bad', 'Duplicate IP ' + ip, seen[ip] + ' and ' + who + ' use the same address.', type, id); else seen[ip] = who; });
    all.filter(([ip, who]) => ip && !/IPMI/.test(who)).forEach(([ip, who, type, id]) => { if (!inSubnet(ip, nw.mgmtSubnet)) add('warn', who + ' outside the management subnet', ip + ' is not in ' + nw.mgmtSubnet + '. Foundation expects hosts, CVMs and the cluster VIP on one subnet.', type, id); });
    lab.nodes.forEach((n) => { if (!inSubnet(n.ipmiIp, nw.ipmiSubnet)) add('warn', n.name + ' IPMI outside the IPMI subnet', n.ipmiIp + ' is not in ' + nw.ipmiSubnet + '.', 'node', n.id); });
    if (!lab.cluster.ahv) add('warn', 'AHV version not set', 'Set the AHV version so the engineer downloads the right bundle.', 'cluster', 'cluster');
    if (!lab.cluster.foundation) add('warn', 'Foundation version not set', 'Set the Foundation version.', 'cluster', 'cluster');
    if (/example/i.test(lab.cluster.aos)) add('warn', 'AOS version is an example', 'Set the exact AOS release.', 'cluster', 'cluster');
    const ex = lab.nodes.filter((n) => /EXAMPLE/i.test(n.serial || ''));
    if (ex.length) add('warn', 'Example serial numbers (' + ex.length + ')', 'Replace the example serials with the real node serials so the engineer can match nodes to positions. Opens ' + ex[0].name + '; the next one is listed when you come back.', 'node', ex[0].id);
    if (pcUp() && pcScale() && new Set(pcHosts()).size < 3) add('bad', 'Prism Central VMs share a host', 'Put each scale-out VM on a different host.', 'pc', 'pc');
    if (!out.length) add('ok', 'No problems found', 'Addresses are unique and in the right subnets.');
    return out;
  }
  function cutSheetHtml() {
    const c = lab.cluster, nw = lab.network, sv = lab.services, hw = lab.hardware, two = nw.layout === '2x2', plan = portPlan();
    const e = esc, row = (k, v) => `<tr><th>${e(k)}</th><td>${e(v == null || v === '' ? 'not set' : v)}</td></tr>`;
    const kvt = (rows) => '<table class="kv">' + rows.map((r) => row(r[0], r[1])).join('') + '</table>';
    const swN = (id) => (lab.switches.find((x) => x.id === id) || {}).name || id;
    const upl = (nd) => {
      const f = two ? [['torA', 'torAPort'], ['torB', 'torBPort'], ['torA', 'torAPort2'], ['torB', 'torBPort2']] : [['torA', 'torAPort'], ['torB', 'torBPort']];
      return f.map((x, k) => e((plan && plan.ports[k] ? plan.ports[k].name : 'Port ' + (k + 1)) + ' to ' + swN(x[0]) + ' ' + nd[x[1]])).join('<br>');
    };
    const mgmtV = nw.mgmtTagging === 'Tagged' ? 'VLAN ' + nw.mgmtVlan + ' (tagged)' : 'VLAN ' + nw.mgmtVlan + ' native (untagged)';
    const vmV = (vs) => nw.vmNetworks.filter((v) => !v.mgmt && (!two || v.vs === vs)).map((v) => e(v.vlan));
    let nodes = '';
    foundationBlocks().forEach((b) => b.nodes.forEach((x) => {
      const n = x.nd;
      nodes += `<tr><td>${b.n}</td><td>${e(x.pos)}</td><td>${e(x.ru)}</td><td><b>${e(n.name)}</b></td><td>${e(n.serial)}</td><td class="m">${e(n.hostIp)}</td><td class="m">${e(n.cvmIp)}</td><td class="m">${e(n.ipmiIp)}</td><td class="m">${upl(n)}</td><td class="m">${e(swN('oob'))} ${e(n.oobPort)}</td><td class="chk"></td></tr>`;
    }));
    const pc = !pcUp() ? '<p>Prism Central is not part of this build.</p>' : kvt([['Deployment', pcScale() ? 'Scale-out, 3 VMs (tolerates one VM failure)' : 'Single VM'], ['Size', lab.pc.size],
      [pcScale() ? 'Per VM' : 'Resources', lab.pc.vcpu + ' vCPU, ' + lab.pc.ramGB + ' GB memory, ' + lab.pc.diskGB + ' GB disk'], ['Name', lab.pc.name], ['FQDN', lab.pc.fqdn]].concat(pcScale()
      ? [['Virtual IP', lab.pc.vip], ['VM 1', lab.pc.ip + ' on ' + ((node(lab.pc.host) || {}).name || '?')], ['VM 2', lab.pc.ip2 + ' on ' + ((node(lab.pc.host2) || {}).name || '?')], ['VM 3', lab.pc.ip3 + ' on ' + ((node(lab.pc.host3) || {}).name || '?')]]
      : [['IP', lab.pc.ip], ['Host', (node(lab.pc.host) || {}).name || '?']]).concat([['Netmask / gateway', maskOf(nw.mgmtSubnet) + ' / ' + nw.mgmtGateway], ['DNS / NTP', (sv.dns || []).join(', ') + ' / ' + (sv.ntp || []).join(', ')]]));
    const checks = cutChecks().filter((x) => x[0] !== 'ok');
    const swRows = [
      [swN('torA') + ' and ' + swN('torB'), 'Node data ports', two ? `vs0 ports: ${mgmtV}` + '<br>vs1 ports: VLANs ' + (vmV('vs1').join(', ') || 'none') : `${mgmtV}` + (vmV('vs0').length ? '<br>plus tagged VLANs ' + vmV('vs0').join(', ') : ''), 'Bond ' + e(nw.bondMode) + (two ? ' (vs0), ' + e(nw.vmBondMode) + ' (vs1)' : '') + (/lacp|balance-tcp/i.test(nw.bondMode + nw.vmBondMode) ? '. LACP on the switch' : '. No LACP; plain trunk ports') + '. MTU ' + nw.mtu],
      [swN('oob'), 'IPMI ports', 'VLAN ' + nw.ipmiVlan + ' access', 'One port per node, 1GbE']
    ];
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${e(c.name)} Foundation cut sheet</title><style>
      body{font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#1d1d1f;margin:28px;}
      h1{font-size:24px;letter-spacing:-.02em;margin:0} h2{font-size:15px;margin:22px 0 6px;padding-bottom:4px;border-bottom:1px solid #d2d2d7}
      .sub{color:#6e6e73;margin:2px 0 0} .grid{display:grid;grid-template-columns:1fr 1fr;gap:0 28px}
      table{border-collapse:collapse;width:100%} th,td{text-align:left;padding:4px 6px;border-bottom:1px solid #ececf0;vertical-align:top}
      table.kv th{width:42%;color:#6e6e73;font-weight:500} .m{font-family:"SF Mono",ui-monospace,Consolas,monospace;font-size:12px}
      table.nodes th{font-size:11.5px;color:#6e6e73;font-weight:600} .chk{width:40px;border-left:1px solid #ececf0}
      .warn{background:#fff8e6;border-radius:8px;padding:8px 12px;margin:10px 0} .warn li{margin:2px 0}
      ul.pre{padding-left:0;list-style:none} ul.pre li{padding:3px 0 3px 24px;position:relative} ul.pre li:before{content:"";position:absolute;left:0;top:5px;width:12px;height:12px;border:1.5px solid #6e6e73;border-radius:3px}
      .foot{color:#6e6e73;font-size:11.5px;margin-top:22px} .bar{margin:0 0 14px} .bar button{font:inherit;background:#7855FA;color:#fff;border:0;border-radius:980px;padding:6px 14px;cursor:pointer}
      @media print{body{margin:12mm} .bar{display:none} h2{break-after:avoid} tr{break-inside:avoid}}
    </style></head><body>
    <div class="bar"><button id="printBtn" type="button">Print or save as PDF</button></div>
    <h1>${e(c.name)}: Foundation cut sheet</h1>
    <p class="sub">${lab.nodes.length} x ${e(hw.model)}, AHV, RF${e(c.rf)}${isExt() ? ', external storage (' + e(extV().short) + ')' : ''}. Prepared ${new Date().toISOString().slice(0, 10)}. Credentials are not on this sheet; get them through the usual secure channel.</p>
    ${checks.length ? '<div class="warn"><b>Open items</b><ul>' + checks.map((x) => `<li><b>${e(x[1])}.</b> ${e(x[2])}</li>`).join('') + '</ul></div>' : ''}
    <div class="grid"><div><h2>Software</h2>${kvt([['AOS', c.aos], ['AHV', c.ahv], ['Foundation', c.foundation], ['Foundation VM or laptop IP', c.foundationIp]])}
    <h2>Cluster</h2>${kvt([['Cluster name', c.name], ['Cluster virtual IP', c.vip], ['Data services IP', c.dsip + ' (set in Prism after creation)'], ['Redundancy factor', 'RF' + c.rf], ['Time zone', c.timezone], ['CVM', lab.cvm.vcpu + ' vCPU, ' + lab.cvm.ramGB + ' GB memory']])}</div>
    <div><h2>Networks</h2>${kvt([['Management (AHV, CVM)', nw.mgmtSubnet + ', ' + mgmtV], ['Netmask / gateway', maskOf(nw.mgmtSubnet) + ' / ' + nw.mgmtGateway], ['CVM VLAN tag in Foundation', nw.mgmtTagging === 'Tagged' ? String(nw.mgmtVlan) : '0 (untagged)'], ['IPMI', nw.ipmiSubnet + ', VLAN ' + nw.ipmiVlan], ['IPMI netmask / gateway', maskOf(nw.ipmiSubnet) + ' / ' + nw.ipmiGateway], ['Virtual switch and bond', two ? 'vs0 ' + nw.bondMode + ' (host and CVM), vs1 ' + nw.vmBondMode + ' (VMs)' : 'vs0 ' + nw.bondMode], ['MTU', nw.mtu], ['DNS', (sv.dns || []).join(', ')], ['NTP', (sv.ntp || []).join(', ')]])}</div></div>
    <h2>Nodes</h2><table class="nodes"><tr><th>Block</th><th>Pos</th><th>RU</th><th>Host name</th><th>Serial</th><th>AHV host</th><th>CVM</th><th>IPMI</th><th>Data uplinks</th><th>OOB</th><th>Done</th></tr>${nodes}</table>
    <h2>Switch ports (for the network team)</h2><table class="nodes"><tr><th>Switch</th><th>Ports</th><th>VLANs</th><th>Notes</th></tr>${swRows.map((r) => `<tr><td>${e(r[0])}</td><td>${e(r[1])}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('')}</table>
    <div class="grid"><div><h2>Prism Central</h2>${pc}</div>
    <div><h2>After Foundation</h2>${kvt([['Directory', sv.directory + ' (' + sv.directoryTarget + ')'], ['Prism Element sign-in', c.peAuth], ['SMTP', sv.smtp], ['Syslog', sv.syslog], ['LCM source', sv.lcmSource], ['HTTP proxy', sv.proxy], ['Storage', isExt() ? lab.storage.ext.name + ' (' + extV().short + ', ' + extV().protocol + ')' : lab.storage.poolName + '; containers ' + lab.storage.containers.map((x) => x.name).join(', ')]])}</div></div>
    <h2>Before Foundation</h2><ul class="pre">
      <li>Nodes racked, cabled as above, and powered on; IPMI reachable from the Foundation VM or laptop.</li>
      <li>Switch ports configured with the VLANs above; the management VLAN carries IPv6 link-local traffic so Foundation can discover the nodes.</li>
      <li>All addresses on this sheet reserved and not answering ping; DNS records created for the hosts${pcUp() ? ' and Prism Central' : ''}.</li>
      <li>DNS and NTP servers reachable from the management subnet.</li>
      <li>AOS, AHV and Foundation versions match this sheet and the Nutanix compatibility matrix; bundles downloaded.</li>
      <li>Foundation configuration file (exported with this sheet) loaded in Foundation and checked against this sheet.</li>
    </ul>
    <p class="foot">Generated by the Nutanix Build Lab (ntnxconfig.io). Check every value against the approved design before use. Not affiliated with Nutanix, Inc.</p>
    </body></html>`;
  }
  function openCutPanel() {
    lastList = 'cut'; // Close in an editor opened from here comes back to this panel
    const ch = cutChecks();
    let h = '<div class="kind">Export</div><h3>Foundation cut sheet</h3>';
    h += '<p class="small muted" style="margin:4px 0 10px">A printable sheet with everything the engineer needs on site, and a Foundation configuration file in the same layout as install.nutanix.com.</p>';
    h += '<ul class="results" style="margin:0 0 12px">' + ch.map((x) => x[3]
      ? `<li class="${x[0]} fix" data-act="cutFix" data-type="${esc(x[3])}" data-id="${esc(x[4])}" role="button" tabindex="0" title="Open where this is set"><b>${esc(x[1])}<span class="go">Fix &#8250;</span></b>${esc(x[2])}</li>`
      : `<li class="${x[0]}"><b>${esc(x[1])}</b>${esc(x[2])}</li>`).join('') + '</ul>';
    h += '<div class="panel-actions"><button class="btn primary" data-act="cutOpen">Open cut sheet</button><button class="btn" data-act="cutJson">Download Foundation config</button></div>';
    h += '<p class="small muted" style="margin-top:12px">Set the AOS, AHV and Foundation versions and the Foundation VM IP in Cluster. Real client details stay in this browser; send the cut sheet or the exported file, not a share link.</p>';
    $('#panel').innerHTML = h;
  }
  function cutOpen() {
    const url = URL.createObjectURL(new Blob([cutSheetHtml()], { type: 'text/html' }));
    const w = window.open(url, '_blank'); if (!w) { toast('Allow pop-ups for this site to open the cut sheet'); return; }
    // the sheet is same-origin, so its print button is wired from here (inline handlers are blocked by the CSP)
    w.addEventListener('load', () => { const b = w.document.getElementById('printBtn'); if (b) b.addEventListener('click', () => w.print()); });
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function cutJson() {
    const blob = new Blob([JSON.stringify(foundationConfig(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (lab.cluster.name || 'cluster') + '-foundation.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ---------- render ---------- */
  function renderSummary() {
    const c = clusterNums();
    $('#labTitle').textContent = c.n ? `${lab.cluster.name}: ${c.n}-node ${lab.cluster.hypervisor} cluster, RF${lab.cluster.rf}.${c.n < 3 ? ' A standard cluster needs at least 3 nodes.' : ''} Click any object to view or edit it.` : 'Empty lab: start by adding nodes from the menu.';
    $('#summary').innerHTML = [
      ['cluster', 'cluster', 'Cluster', lab.cluster.name],
      ['cluster', 'cluster', 'VIP', lab.cluster.vip],
      ['hardware', 'hw', 'Nodes', c.n + ' x ' + lab.hardware.model.replace(/ \(.*\)/, '')],
      ['hardware', 'hw', 'Cores', c.coresTotal],
      ['hardware', 'hw', 'Memory', fmt(c.ramTotal / 1024, 2) + ' TB'],
      ...(isExt() ? [['extstore', 'ext', 'Storage', extV().short + ' (' + extV().protocol + ')'], ['extstore', 'ext', 'Presented', fmt(c.usable) + ' TB']]
        : [['pool', 'pool', 'Raw', fmt(c.raw) + ' TB'], ['pool', 'pool', 'Usable est.', fmt(c.usable) + ' TB']]),
      ['pc', 'pc', 'Prism Central', pcUp() ? (pcScale() ? lab.pc.vip + ' (3 VMs)' : lab.pc.ip) : 'not deployed'],
      [null, null, 'VMs', lab.vms.length]
    ].map((x) => `<span class="chip"${x[0] ? ` data-type="${x[0]}" data-id="${x[1]}"` : ''}>${esc(x[2])}: <b>${esc(x[3])}</b></span>`).join('');
  }
  function render(resetPanel) {
    renderSummary();
    $('#canvas').innerHTML = VIEWS[view]();
    renderSide();
    if (resetPanel) clearPanel();
  }

  /* ---------- events ---------- */
  function onPick(e) {
    const act = e.target.closest('[data-act]');
    if (act) {
      ({ addNode, addVm, addNet, addCtr, deployPc, addMgmtSubnet, cutOpen, cutJson, cutFix: () => { if (act.dataset.type === 'list') openList(act.dataset.id); else { sel = null; openEditor(act.dataset.type, act.dataset.id); lastList = 'cut'; } }, stHci: () => setStorageMode('hci'), netVs: () => { netTab = 'vswitches'; openList('network'); }, netSub: () => { netTab = 'subnets'; openList('network'); }, stExt: () => setStorageMode('external'), clearFail: () => { fail.nodes.clear(); fail.cvms.clear(); fail.tors.clear(); fail.disk = ''; render(false); } })[act.dataset.act]();
      return;
    }
    const tb = e.target.closest('[data-tour]');
    if (tb) { if (!tb.disabled) { window.NBL_ISO.setStep(Number(tb.dataset.tour)); render(false); } return; }
    if (e.target.closest('[data-fail]')) return;
    const t = e.target.closest('[data-type]');
    if (t) openEditor(t.dataset.type, t.dataset.id);
  }
  document.addEventListener('DOMContentLoaded', () => {
    try { document.documentElement.dataset.theme = localStorage.getItem(THEME) || 'dark'; } catch (e) { /* ignore */ }
    load();
    $('#side').onclick = (e) => { const b = e.target.closest('[data-menu]'); if (b) pickMenu(b.dataset.menu); };
    $('#panel').addEventListener('click', (e) => { const a = e.target.closest('[data-act]'); if (a) { onPick(e); return; } const r = e.target.closest('.orow'); if (r) openEditor(r.dataset.type, r.dataset.id); });
    $('#panel').addEventListener('keydown', (e) => { const li = e.target.closest('li[data-act]'); if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); li.click(); } });
    $('#canvas').addEventListener('click', onPick);
    $('#summary').addEventListener('click', onPick);
    $('#canvas').addEventListener('change', (e) => {
      const el = e.target.closest('[data-fail]'); if (!el) return;
      const k = el.dataset.fail;
      if (k === 'disk') fail.disk = el.value;
      else { const set = { node: fail.nodes, cvm: fail.cvms, tor: fail.tors }[k]; el.checked ? set.add(el.value) : set.delete(el.value); }
      render(false);
    });
    $('#btnTheme').onclick = () => { const d = document.documentElement; d.dataset.theme = d.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem(THEME, d.dataset.theme); } catch (e) { /* ignore */ } };
    $('#btnExport').onclick = () => {
      const blob = new Blob([JSON.stringify(lab, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (lab.cluster.name || 'nutanix-lab') + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $('#btnImport').onclick = () => $('#fileImport').click();
    $('#fileImport').onchange = (e) => {
      const f = e.target.files[0]; if (!f) return;
      if (f.size > LIMITS.fileBytes) { toast('That file is too large to be a Nutanix Build Lab export'); e.target.value = ''; return; }
      f.text().then((txt) => checkLab(JSON.parse(txt))).then((l) => applyLab(l, 'Lab imported'), () => toast('That file is not a Nutanix Build Lab export'));
      e.target.value = '';
    };
    $('#btnCut').onclick = () => { sel = null; render(false); openCutPanel(); };
    $('#btnShare').onclick = () => {
      const url = location.origin + location.pathname + '#lab=' + btoa(unescape(encodeURIComponent(JSON.stringify(lab))));
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => toast('Share link copied'), () => { prompt('Copy this link', url); });
    };
    // First render. If the saved lab cannot be drawn, set it aside and start from the sample so the site still works.
    try { render(true); } catch (err) {
      console.warn('Saved lab could not be drawn:', err);
      try { keepBroken(localStorage.getItem(STORE)); } catch (e) { /* ignore */ }
      lab = normalize(window.NBL_SAMPLE()); sel = null; save(); render(true);
      toast('Your saved lab could not be opened, so the example lab was loaded');
    }
    openIncoming();
  });

  // Replace the current lab only if the new one renders; keep the old one for Undo.
  function applyLab(next, msg) {
    const prev = JSON.stringify(lab), prevSel = sel;
    lab = next; sel = null;
    try { render(true); } catch (err) {
      console.warn('Lab could not be drawn:', err);
      lab = JSON.parse(prev); sel = prevSel; render(true);
      toast('That lab is damaged and was not opened');
      return;
    }
    save();
    try { localStorage.setItem(STORE + '.prev', prev); } catch (e) { /* ignore */ }
    toast(msg, () => { lab = normalize(JSON.parse(prev)); sel = null; save(); render(true); toast('Your previous lab is back'); });
  }
  function openIncoming() {
    if (!incoming) return;
    const next = incoming; incoming = null;
    if (next.bad) { toast('That shared link is damaged or too large and was not opened'); return; }
    if (JSON.stringify(next) === JSON.stringify(lab)) { toast('This shared lab is already open'); return; }
    if (!hadSaved) { applyLab(next, 'Lab loaded from shared link'); return; }
    ask('Open the shared lab?', 'It replaces the lab saved in this browser (' + lab.cluster.name + ', ' + lab.nodes.length + ' nodes). You can undo right after.',
      'Open shared lab', 'Keep my lab', () => applyLab(next, 'Shared lab opened'));
  }
  // Small confirm dialog in the site's own style (no browser pop-up).
  function ask(title, text, yes, no, onYes) {
    const d = document.createElement('div');
    d.className = 'ask'; d.innerHTML = '<div class="ask-shade"></div><div class="ask-card" role="alertdialog" aria-modal="true" aria-labelledby="askT" aria-describedby="askX"><h2 id="askT"></h2><p id="askX"></p><div class="ask-actions"><button class="btn" data-no></button><button class="btn primary" data-yes></button></div></div>';
    d.querySelector('#askT').textContent = title; d.querySelector('#askX').textContent = text;
    d.querySelector('[data-yes]').textContent = yes; d.querySelector('[data-no]').textContent = no;
    const close = () => { d.remove(); document.removeEventListener('keydown', key); };
    const key = (e) => { if (e.key === 'Escape') close(); };
    d.querySelector('[data-yes]').onclick = () => { close(); onYes(); };
    d.querySelector('[data-no]').onclick = close; d.querySelector('.ask-shade').onclick = close;
    document.addEventListener('keydown', key); document.body.appendChild(d); d.querySelector('[data-yes]').focus();
  }

  let toastT;
  function toast(msg, undo) {
    const t = $('#toast');
    t.textContent = msg;
    if (undo) { const b = document.createElement('button'); b.textContent = 'Undo'; b.className = 'undo'; b.onclick = () => { t.classList.remove('show'); undo(); }; t.appendChild(b); }
    t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), undo ? 7000 : 2200);
  }
})();
