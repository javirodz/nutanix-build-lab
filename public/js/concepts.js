/* Nutanix Build Lab: interactive concept demos. Each concept has a small scene, buttons and a short explanation.
   Demos use their own state, so nothing here changes the lab. Uses the engine in iso.js. */
(function () {
  'use strict';

  const { Scene, nodeBlock, esc } = window.NBL_ISO.engine;
  const W = 15, D = 12, H = 4.2, G = 3, SLAB = 2; // same node proportions as the write tutorial
  const CVM = [2.9, 3], VM = [2.9, 9.2], HEAD = H + 3.6;
  const nx = (i) => i * (W + G);
  const range = (n) => Array.from({ length: n }, (_, i) => i);
  const list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const s1 = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const LET = 'ABCDEFGH';
  const LOOK = { ok: ['', 'Healthy'], warn: ['warn', 'At risk'], bad: ['bad', 'Down'], info: ['', ''] };

  let open = null; // id of the open concept, or null for the card grid
  let st = {}; // state of the open demo
  let names = []; // node names, taken from the lab when it has them

  /* ---------- shared drawing ---------- */
  const btn = (act, label, o) => { o = o || {}; return `<button class="btn${o.on ? ' primary' : ''}" data-cx="${act}"${o.off ? ' disabled' : ''}${o.toggle ? ` aria-pressed="${o.on ? 'true' : 'false'}"` : ''}>${esc(label)}</button>`; };
  const pick = (act, body, title) => `<g class="iobj" data-cx="${act}">${title ? `<title>${esc(title)}</title>` : ''}${body}</g>`;
  const pathCls = (ok) => ['iflow' + (ok ? ' ok' : ''), ok ? 'iarrow-ok' : 'iarrow'];
  const slab = (sc, n, text, mat) => sc.box(-2, -2, 0, nx(n) - G + 4, D + 4, SLAB, mat || 'm-pool') +
    sc.label(-2, D + 2, 0, nx(n) - G + 4, SLAB, text, 'left', 't-face' + (mat ? '' : ' t-inv'));
  /* A data block on top of a node: six fixed places on the right side, so a block never jumps when others come and go. */
  const block = (sc, i, slot, name, cls) => {
    const x = nx(i) + 7.4 + (slot % 2) * 3.6, y = 1 + Math.floor(slot / 2) * 3.5;
    return sc.box(x, y, H, 3.1, 3, 1.1, 'm-extent ' + (cls || '')) + sc.label(x, y + 3, H + 1.1, 3.1, 3, name, 'top', 't-face' + (/is-down/.test(cls || '') ? ' t-bad' : ''), { max: 13, align: 'middle' });
  };
  const toCvm = (sc, i, ok) => sc.path([[nx(i) + VM[0], VM[1] - 1.9, H + 0.1], [nx(i) + CVM[0], CVM[1] + 1.9, H + 0.1]], ...pathCls(ok));
  const hop = (sc, a, b, ok, up) => { const z = HEAD + (up || 2.4); return sc.path([[a, HEAD], [a, z], [b, z], [b, HEAD]].map((q) => [nx(q[0]) + CVM[0], CVM[1], q[1]]), ...pathCls(ok)); };
  const cvm = (sc, i, o) => sc.pawn(nx(i) + CVM[0], CVM[1], H, 'm-cvm' + (o && o.hl ? ' hl' : '') + (o && o.down ? ' is-down' : ''), 'CVM', 1.1);
  const vm = (sc, i, o) => { o = o || {}; return sc.pawn(nx(i) + (o.x || VM[0]), VM[1], H, 'm-vm' + (o.hl ? ' hl' : '') + (o.down ? ' is-down' : ''), o.label || 'VM', 1.1); };
  // only parts with data-cx react to the mouse here, so the node block drops the class that marks it as clickable
  const still = (sc, o) => nodeBlock(sc, o).replace('class="iobj', 'class="cxn');
  const node = (sc, i, o) => still(sc, Object.assign({ x: nx(i), y: 0, w: W, d: D, h: H, name: names[i], drives: 0 }, o));

  /* ---------- the concepts ---------- */
  /* text: the card text. init(): demo state. act(state, name, value): one click. view(state, ctx) returns
     { svg, btns, tone, title, say, stats: [[label, value, note]] }. go: menu item and label for "see it in the lab". */
  const DEMOS = [
    { id: 'hci', name: 'Hyperconverged infrastructure (HCI)', cue: 'Add nodes and watch the cluster grow',
      text: 'Every node contributes compute, memory and storage. Capacity and performance grow by adding nodes, with no separate SAN or storage array.',
      go: ['cluster', 'Cluster, compute and memory'],
      init: () => ({ n: 3, last: -1 }),
      act: (s, a) => { if (a === 'add' && s.n < 8) { s.last = s.n; s.n++; } if (a === 'del' && s.n > 3) { s.n--; s.last = -1; } },
      view: (s, ctx) => {
        const sc = Scene(9), cols = s.n <= 4 ? s.n : Math.ceil(s.n / 2), rows = s.n <= 4 ? 1 : 2, R = 7, pw = nx(cols) - G + 4, pd = rows * (D + R) - R + 4, p = ctx.per;
        let g = sc.box(-2, -2, 0, pw, pd, SLAB, 'm-pool') + sc.label(-2, pd - 2, 0, pw, SLAB, ['One storage pool, ' + ctx.fmt(s.n * p.tb, 1) + ' TB raw', 'Storage pool'], 'left', 't-face t-inv');
        sc.lift = SLAB;
        range(s.n).sort((a, b) => (nx(a % cols) + Math.floor(a / cols) * (D + R)) - (nx(b % cols) + Math.floor(b / cols) * (D + R))).forEach((i) => {
          const x = nx(i % cols), y = Math.floor(i / cols) * (D + R), hl = i === s.last ? ' hl' : '';
          g += still(sc, { x, y, w: W, d: D, h: H, name: names[i], sub: i === s.last ? 'New' : '', drives: p.drives }) + sc.pawn(x + 2.9, y + 5, H, 'm-cvm' + hl, 'CVM', 1.1) + sc.pawn(x + 8, y + 5, H, 'm-vm', 'VM') + sc.pawn(x + 12, y + 5, H, 'm-vm', 'VM');
        });
        sc.lift = 0;
        return { svg: sc.wrap(g, 22), btns: btn('add', 'Add a node', { on: 1, off: s.n >= 8 }) + btn('del', 'Remove a node', { off: s.n <= 3 }), tone: 'info',
          title: s.n === 3 && s.last < 0 ? 'Three nodes make a standard cluster' : s.n + ' nodes work as one system',
          say: s.last >= 0 ? `<b>${esc(names[s.last])}</b> brought its own CPU, memory and drives. The storage pool grew at the same time, with no array to buy or expand.` : 'Each node runs its own VMs and its own CVM. The drives of all nodes form one storage pool. Add a node to see what it brings.',
          stats: [['Physical cores', ctx.fmt(s.n * p.cores, 0), s.n + ' x ' + p.cores], ['Memory', ctx.fmt(s.n * p.ram / 1024, 2) + ' TB', s.n + ' x ' + ctx.fmt(p.ram, 0) + ' GB'], ['Raw storage', ctx.fmt(s.n * p.tb, 1) + ' TB', p.example ? 'Example drives' : 'Drives from your lab']] };
      } },

    { id: 'ext', name: 'Compute cluster with external storage', cue: 'Grow compute and storage separately',
      text: 'An NCI compute cluster runs AOS and AHV on nodes with no data drives and keeps VM data on an external array (Pure Storage FlashArray, Dell PowerStore or NetApp ONTAP). Compute and storage grow separately. The CVM still runs on every node.',
      go: ['storage', 'Storage view'],
      init: () => ({ n: 3, c: 1, last: '' }),
      act: (s, a) => { if (a === 'node' && s.n < 5) s.n++; else if (a === 'cap' && s.c < 4) s.c++; else if (a === 'reset') { s.n = 3; s.c = 1; } s.last = a; },
      view: (s, ctx) => {
        const sc = Scene(9), pw = nx(s.n) - G, ax = pw + 12, p = ctx.per;
        let g = slab(sc, s.n, 'Compute cluster: AOS and AHV, no data drives', 'm-base');
        sc.lift = SLAB;
        range(s.n).forEach((i) => { g += node(sc, i, { sub: s.last === 'node' && i === s.n - 1 ? 'New' : '' }) + sc.pawn(nx(i) + 2.9, 6, H, 'm-cvm', 'CVM', 1.1) + sc.pawn(nx(i) + 8, 6, H, 'm-vm', 'VM') + sc.pawn(nx(i) + 12, 6, H, 'm-vm', 'VM'); });
        sc.lift = 0;
        g += sc.path([[pw + 2, D / 2, 1], [ax, D / 2, 1]], ...pathCls(true));
        range(4).forEach((k) => { const on = k < s.c, z = k * 3.4; if (on) g += sc.box(ax, 0, z, 16, D, 3, 'm-pool' + (s.last === 'cap' && k === s.c - 1 ? ' hl' : '')) + sc.label(ax, D, z, 16, 3, 'Array capacity ' + (k + 1), 'left', 't-face t-inv'); });
        return { svg: sc.wrap(g, 22), btns: btn('node', 'Add a compute node', { on: 1, off: s.n >= 5 }) + btn('cap', 'Add array capacity', { on: 1, off: s.c >= 4 }) + btn('reset', 'Start over'), tone: 'info',
          title: s.last === 'cap' ? 'Only storage grew' : s.last === 'node' ? 'Only compute grew' : 'Compute and storage are separate',
          say: s.last === 'cap' ? 'The array has more space, and the nodes did not change. This fits workloads that need a lot of data and little CPU.' : s.last === 'node' ? 'The cluster has more CPU and memory. The array and its capacity did not change.' : 'The nodes run the VMs and the array keeps their data. The CVM still runs on every node and connects it to the array.',
          stats: [['Physical cores', ctx.fmt(s.n * p.cores, 0), s.n + ' nodes'], ['Memory', ctx.fmt(s.n * p.ram / 1024, 2) + ' TB', s.n + ' nodes'], ['Array capacity', s.c * 50 + ' TB', 'Example, 50 TB per step']] };
      } },

    { id: 'ahv', name: 'AHV', cue: 'Take a node apart, layer by layer',
      text: 'The Nutanix hypervisor, based on KVM and included with AOS. Each node runs AHV with one Controller VM.',
      go: ['network', 'Virtual switches and subnets'],
      init: () => ({ on: 'ahv' }),
      act: (s, a, v) => { if (a === 'see') s.on = v; },
      view: (s) => {
        const sc = Scene(9), X = 48, hl = (k) => (s.on === k ? ' hl' : '');
        const lay = (k, z, h, mat, t) => pick('see:' + k, sc.box(0, 0, z, X, 14, h, mat + hl(k)) + sc.label(0, 14, z, X, h, t, 'left', 't-face' + (mat === 'm-node' ? '' : ' t-inv'), { max: 14 }));
        const top = (k, x, mat, t, sub) => pick('see:' + k, sc.box(x, 2, 15.4, 10.6, 10, 7, mat + hl(k)) + sc.stack(x, 12, 15.4, 10.6, 7, t, sub, 't-inv'));
        const g = lay('hw', 0, 4, 'm-node', 'Node hardware: CPU, memory, drives, network ports') + lay('ahv', 7.4, 4.6, 'm-vs1', 'AHV hypervisor') +
          top('cvm', 1, 'm-bcvm', 'CVM', ['Storage', 'Cluster services']) + top('vm', 12.8, 'm-bvm', 'VM 1', ['Windows']) + top('vm', 24.6, 'm-bvm', 'VM 2', ['Linux']) + top('vm', 36.4, 'm-bvm', 'VM 3', ['Database']);
        const T = {
          hw: ['The hardware', 'One physical server. AHV shares its CPU and memory among the VMs. The data drives are given to the CVM.'],
          ahv: ['AHV, the hypervisor', 'AHV starts first and runs every VM on the node. It is based on KVM and provides the virtual switches, live migration and high availability. It is included with AOS, so there is no separate hypervisor to install.'],
          cvm: ['The Controller VM', 'The CVM is a VM too, one per node. It works with the CVMs on the other nodes to present the drives of the cluster as shared storage.'],
          vm: ['Your VMs', 'User VMs see normal virtual hardware: vCPUs, memory, disks and network cards. If the node fails, AHV restarts them on another node.'] }[s.on];
        return { svg: sc.wrap(g, 22), btns: [['vm', 'User VMs'], ['cvm', 'CVM'], ['ahv', 'AHV'], ['hw', 'Hardware']].map((b) => btn('see:' + b[0], b[1], { on: s.on === b[0], toggle: 1 })).join(''), tone: 'info', title: T[0], say: T[1], stats: [] };
      } },

    { id: 'cvm', name: 'Controller VM (CVM)', cue: 'Stop a CVM and follow the I/O',
      text: 'Runs the AOS storage and cluster services on every node. It owns the local data drives and serves storage I/O for the VMs on its host. If a CVM is down, I/O is redirected to CVMs on other hosts.',
      go: ['failure', 'Failure scenarios'],
      init: () => ({ down: false }),
      act: (s, a) => { if (a === 'cvm') s.down = !s.down; },
      view: (s) => {
        const sc = Scene(9);
        let g = slab(sc, 3, 'Distributed storage: every block has a copy on another node');
        sc.lift = SLAB;
        range(3).forEach((i) => {
          g += node(sc, i, { sub: i === 0 && s.down ? 'CVM down' : '' });
          [[0, 1], [1, 2], [0, 2]][i].forEach((b) => { g += block(sc, i, b * 2, LET[b], s.down && i === 0 ? 'is-down' : ''); });
          g += i === 0 ? pick('cvm', cvm(sc, 0, { down: s.down, hl: !s.down }), s.down ? 'Start this CVM' : 'Stop this CVM') : cvm(sc, i, { hl: s.down && i === 1 });
          g += vm(sc, i, { hl: i === 0 });
        });
        if (!s.down) g += toCvm(sc, 0, true);
        else { const z = HEAD + 11.5; // high enough to pass over the stopped CVM and the blocks
           g += sc.path([[nx(0) + VM[0], VM[1], HEAD], [nx(0) + VM[0], VM[1], z], [nx(1) + CVM[0], VM[1], z], [nx(1) + CVM[0], CVM[1], z], [nx(1) + CVM[0], CVM[1], HEAD]], ...pathCls(false)); }
        sc.lift = 0;
        return { svg: sc.wrap(g, 22), btns: btn('cvm', s.down ? 'Start the CVM on ' + names[0] : 'Stop the CVM on ' + names[0], { on: 1 }), tone: s.down ? 'warn' : 'ok', word: s.down ? 'VM running, remote storage path' : 'Healthy',
          title: s.down ? 'The VM keeps running' : 'I/O stays inside the node',
          say: s.down ? `AHV on <b>${esc(names[0])}</b> sends the storage traffic of its VMs to a healthy CVM on another node. Reads and writes now cross the network, and they return to the local CVM when it is back.` : `The VM on <b>${esc(names[0])}</b> sends its reads and writes to the CVM on the same node. Stop that CVM to see what happens to the VM.`,
          stats: [['VM on ' + names[0], 'Running', 'No restart needed'], ['Storage path', s.down ? 'Remote CVM' : 'Local CVM', s.down ? 'Through ' + names[1] : 'Inside the node']] };
      } },

    { id: 'dsf', name: 'Distributed Storage Fabric', cue: 'Move a VM and see its data follow',
      text: 'Pools the drives of all nodes into one storage pool. Storage containers are carved from the pool, and new writes stay on the local node when possible (data locality).',
      go: ['storage', 'Storage pool and containers'],
      init: () => ({ at: 0, last: '', b: [[0, 2], [0, 1], [0, 2]] }), // b: the nodes that hold each block of the VM
      act: (s, a, v) => {
        s.moved = [];
        if (a === 'write' && s.b.length < 6) { s.b.push([s.at, (s.at + 1 + s.b.length % 2) % 3]); s.moved = [s.b.length - 1]; }
        if (a === 'move') s.at = Number(v);
        if (a === 'read') s.b.forEach((c, k) => { if (!c.includes(s.at)) { c[0] = s.at; s.moved.push(k); } });
        s.last = a;
      },
      view: (s) => {
        const sc = Scene(9), local = s.b.filter((c) => c.includes(s.at)).length, far = s.b.length - local;
        let g = slab(sc, 3, 'One storage pool across all nodes');
        sc.lift = SLAB;
        range(3).forEach((i) => {
          g += node(sc, i);
          s.b.forEach((c, k) => { if (c.includes(i)) g += block(sc, i, k, LET[k], (s.moved || []).includes(k) && (i === s.at || s.last === 'write') ? 'hl' : ''); });
          g += cvm(sc, i, { hl: i === s.at });
          if (i === s.at) g += vm(sc, i, { hl: 1 });
        });
        g += toCvm(sc, s.at, true);
        if (far) [...new Set(s.b.filter((c) => !c.includes(s.at)).map((c) => c[0]))].forEach((q, j) => { g += hop(sc, q, s.at, false, 2.4 + j * 2.4); });
        sc.lift = 0;
        const me = `<b>${esc(names[s.at])}</b>`;
        const T = s.last === 'write' ? ['The new block is local', `Block ${LET[s.b.length - 1]} was written on ${me}, where the VM runs. Its second copy went to another node for protection.`]
          : s.last === 'move' ? (far ? ['The VM moved, its data did not have to', `The VM works right away on ${me}. ${far === 1 ? 'One block has' : far + ' blocks have'} no copy here yet, so ${far === 1 ? 'it is' : 'they are'} read over the network. Read the data again to bring ${far === 1 ? 'it' : 'them'} closer.`] : ['The VM moved and its data is already here', `Every block has a copy on ${me}, so all reads are local.`])
          : s.last === 'read' ? ['Data followed the VM', s.moved.length ? `${s.moved.length === 1 ? 'Block ' + LET[s.moved[0]] + ' now has a copy' : 'Blocks ' + list(s.moved.map((k) => LET[k])) + ' now have a copy'} on ${me}. In a real cluster only the data that the VM reads is moved. The rest stays where it is.` : 'All the data was already local, so nothing had to move.']
          : ['The data sits next to the VM', `Every block of this VM has one copy on ${me} and one on another node. Write more data or move the VM.`];
        return { svg: sc.wrap(g, 22), btns: btn('write', 'Write new data', { on: 1, off: s.b.length >= 6 }) + range(3).filter((i) => i !== s.at).map((i) => btn('move:' + i, 'Move the VM to ' + names[i])).join('') + btn('read', 'Read the data again', { off: !far }), tone: far ? 'warn' : 'ok', word: far ? 'Some reads are remote' : 'All reads are local', title: T[0], say: T[1],
          stats: [['Blocks with a local copy', local + ' of ' + s.b.length, 'On ' + names[s.at]], ['Read over the network', String(far), far ? 'Works, with a network hop' : 'None']] };
      } },

    { id: 'rf', name: 'Replication factor (RF)', cue: 'Fail nodes and see what survives',
      text: 'RF2 keeps two copies of data and tolerates one node failure. RF3 keeps three copies, tolerates two failures and needs at least five nodes.',
      go: ['tour-write', 'How a write is protected'],
      init: (rf) => { rf = rf || 2; const n = rf === 3 ? 5 : 4; return { rf, n, down: [], fresh: [], ok: n, last: '', b: range(6).map((k) => rf === 3 ? [k % 5, (k + 1 + Math.floor(k / 5)) % 5, (k + 3) % 5] : k < 4 ? [k, (k + 1) % 4] : [k - 4, k - 2]) }; },
      act: function (s, a, v) {
        if (a === 'rf') Object.assign(s, this.init(Number(v)));
        if (a === 'fail') { v = Number(v); if (!s.down.includes(v) && s.down.length < s.n - 1) { s.down.push(v); s.fresh.push(v); s.last = 'fail'; } }
        if (a === 'heal') {
          const up = range(s.n).filter((i) => !s.down.includes(i));
          const load = (i) => s.b.filter((c) => c.includes(i)).length;
          s.b = s.b.map((c) => c.filter((i) => up.includes(i)));
          s.b.forEach((c) => { while (c.length < Math.min(s.rf, up.length)) c.push(up.filter((i) => !c.includes(i)).sort((x, y) => load(x) - load(y))[0]); });
          s.fresh = []; s.ok = up.length; s.last = 'heal';
        }
        if (a === 'reset') Object.assign(s, this.init(s.rf));
      },
      view: (s) => {
        const sc = Scene(9), alive = (c) => c.filter((i) => !s.down.includes(i)).length;
        // failures tolerated at the same time, counted from the last time all data was protected
        const tol = s.rf === 3 && s.ok >= 5 ? 2 : s.ok >= 3 ? 1 : 0, lost = s.b.filter((c) => !alive(c)), bad = s.fresh.length > tol, thin = s.b.filter((c) => alive(c) < s.rf).length;
        let g = slab(sc, s.n, 'RF' + s.rf + ': ' + s.rf + ' copies of every block, each on a different node');
        sc.lift = SLAB;
        range(s.n).forEach((i) => {
          const dn = s.down.includes(i);
          let b = node(sc, i, { down: dn, sub: dn ? 'Failed' : '' }) + cvm(sc, i, { down: dn }) + vm(sc, i, { down: dn });
          s.b.forEach((c, k) => { if (c.includes(i)) b += block(sc, i, k, LET[k], dn ? 'is-down' : ''); });
          g += dn ? b : pick('fail:' + i, b, 'Fail ' + names[i]);
        });
        sc.lift = 0;
        const n = s.fresh.length, upN = s.n - s.down.length, min = s.rf === 3 ? 5 : 3;
        const T = bad ? ['Too many failures at the same time', lost.length ? `Block${lost.length > 1 ? 's' : ''} <b>${list(lost.map((c) => LET[s.b.indexOf(c)]))}</b> had every copy on the failed nodes. The cluster stops serving data until a node returns. ${s.rf === 2 ? 'RF3 is designed for this case.' : ''}` : 'More nodes failed than this cluster can tolerate at once, so it stops serving data until a node returns.']
          : n ? ['The data is still available', `Every block still has at least one copy on a healthy node, and HA restarts the VMs there. ${thin} of 6 blocks ${thin === 1 ? 'is' : 'are'} missing a copy. ${n < tol ? 'RF3 can take one more failure, even now.' : 'Another failure before the rebuild ends would be too many.'}`]
          : s.last === 'heal' ? ['Fully protected again', `The remaining nodes rebuilt the missing copies. Every block has ${s.rf} copies. ${upN < min ? (s.rf === 3 ? 'With fewer than five nodes, plan to replace the failed node to tolerate two failures at once again.' : 'With fewer than three nodes, replace the failed node before anything else fails.') : 'The cluster can take another failure.'}`]
          : ['Every block is protected', `Each letter is a piece of data. Find the ${s.rf} copies of block A, then click a node to make it fail.`];
        return { svg: sc.wrap(g, 22), tone: bad ? 'bad' : n ? 'warn' : 'ok', word: bad ? 'Data unavailable' : n ? 'Available, not fully protected' : 'Protected', title: T[0], say: T[1],
          btns: btn('rf:2', 'RF2, 4 nodes', { on: s.rf === 2, toggle: 1 }) + btn('rf:3', 'RF3, 5 nodes', { on: s.rf === 3, toggle: 1 }) + '<span class="cxsep"></span>' + range(s.n).map((i) => btn('fail:' + i, 'Fail ' + names[i], { off: s.down.includes(i) || bad || s.ok < 3 })).join('') + '<span class="cxsep"></span>' + btn('heal', 'Rebuild copies', { off: !n || bad || upN < 2 }) + btn('reset', 'Start over', { off: !s.down.length }),
          stats: [['Copies of each block', String(s.rf), 'On different nodes'], ['Failures tolerated at once', String(tol), 'With ' + s.ok + ' healthy nodes'], ['Failed now', s.down.length + ' of ' + s.n, s.down.length ? list(s.down.map((i) => names[i])) : 'None']] };
      } },

    { id: 'sc', name: 'Stargate and Curator', cue: 'Write, delete, then clean up',
      text: 'Stargate is the CVM service that handles data I/O. Curator runs background work such as re-protecting data after a failure and cleaning up space.',
      go: ['tour-write', 'How a write is protected'],
      init: () => ({ b: [1, 1, 0, 0, 0, 0], last: '', hit: [] }), // 0 free, 1 in use, 2 deleted and not cleaned yet
      act: (s, a) => {
        s.hit = [];
        if (a === 'write') { const k = s.b.indexOf(0); if (k >= 0) { s.b[k] = 1; s.hit = [k]; } }
        if (a === 'del') { const k = s.b.indexOf(1); if (k >= 0) { s.b[k] = 2; s.hit = [k]; } }
        if (a === 'scan') { s.freed = s.b.filter((x) => x === 2).length; s.b = s.b.map((x) => (x === 2 ? 0 : x)); }
        s.last = a;
      },
      view: (s) => {
        const sc = Scene(9), used = s.b.filter((x) => x === 1).length, trash = s.b.filter((x) => x === 2).length, home = (k) => [0, 1 + k % 2];
        let g = slab(sc, 3, 'Storage pool');
        sc.lift = SLAB;
        range(3).forEach((i) => {
          g += node(sc, i);
          s.b.forEach((x, k) => { if (x && home(k).includes(i)) g += x === 2 ? block(sc, i, k, LET[k], 'is-down') : block(sc, i, k, LET[k], s.hit.includes(k) ? 'hl' : ''); });
          g += cvm(sc, i, { hl: s.last === 'scan' || (s.last === 'write' && (i === 0 || home(s.hit[0]).includes(i))) });
          if (i === 0) g += vm(sc, 0, { hl: s.last === 'write' });
        });
        if (s.last === 'write' && s.hit.length) g += toCvm(sc, 0) + hop(sc, 0, home(s.hit[0])[1]);
        if (s.last === 'scan') g += hop(sc, 0, 1, true) + hop(sc, 0, 2, true, 4.8);
        sc.lift = 0;
        const T = s.last === 'write' ? ['Stargate handled the write', `Stargate in the local CVM took block ${LET[s.hit[0]]} from the VM and saved it on two nodes before answering. It works in the path of every read and write.`]
          : s.last === 'del' ? ['Deleted, but the space is not free yet', `Block ${LET[s.hit[0]]} is no longer in use and is shown in red. Nothing waits for the cleanup, so the VM stays fast. Run Curator to get the space back.`]
          : s.last === 'scan' ? ['Curator cleaned up', (s.freed ? s1(s.freed, 'deleted block') + (s.freed === 1 ? ' was' : ' were') + ' removed from both nodes. ' : 'There was nothing to clean this time. ') + 'Curator runs on every CVM and scans the cluster on a schedule. It also balances the drives and restores missing copies after a failure.']
          : ['Two services, two jobs', 'Stargate works for the VMs, right now. Curator works for the cluster, in the background. Write some data, delete it, then run Curator.'];
        return { svg: sc.wrap(g, 22), btns: btn('write', 'Write data', { on: 1, off: !s.b.includes(0) }) + btn('del', 'Delete data', { off: !used }) + btn('scan', 'Run Curator', { off: !trash }), tone: 'info', title: T[0], say: T[1],
          stats: [['Blocks in use', String(used), 'Two copies each'], ['Waiting for cleanup', String(trash), trash ? 'Still using space' : 'None'], ['Working now', s.last === 'scan' ? 'Curator' : s.last === 'write' ? 'Stargate' : 'Idle', s.last === 'scan' ? 'Background task' : s.last === 'write' ? 'Storage I/O' : 'Waiting for work']] };
      } },

    { id: 'pe', name: 'Prism Element', cue: 'Stop the leader and watch the address move',
      text: 'The management interface of one cluster. It runs on the CVMs and is reached through the cluster virtual IP.',
      go: ['mgmt', 'Prism Central and services'],
      init: () => ({ lead: 0, down: -1, was: -1 }),
      act: (s, a, v) => { if (a === 'stop' && s.down < 0) { s.down = Number(v); s.was = -1; if (s.down === s.lead) { s.was = s.lead; s.lead = (s.lead + 1) % 3; } s.moved = s.was >= 0; } if (a === 'start') { s.down = -1; s.moved = false; } },
      view: (s, ctx) => {
        const sc = Scene(9);
        let g = slab(sc, 3, 'Cluster');
        sc.lift = SLAB;
        range(3).forEach((i) => {
          const dn = s.down === i, body = cvm(sc, i, { down: dn, hl: i === s.lead }), t = i === s.lead ? 'Prism leader' : dn ? 'Stopped' : 'Prism ready';
          g += node(sc, i, { sub: t }) + (s.down < 0 ? pick('stop:' + i, body, 'Stop the CVM on ' + names[i]) : body);
          g += sc.box(nx(i) + 7.4, 3.4, H, 6.6, 4.6, 0.6, 'm-pool' + (dn ? ' is-down' : i === s.lead ? ' hl' : '')) + sc.label(nx(i) + 7.4, 8, H + 0.6, 6.6, 4.6, 'Prism', 'top', 't-face ' + (dn ? 't-bad' : 't-inv'), { max: 14, align: 'middle' });
        });
        g += sc.tag(nx(s.lead) + CVM[0], CVM[1], HEAD, 'Cluster virtual IP ' + ctx.vip, 'ok', 44, 1);
        sc.lift = 0;
        return { svg: sc.wrap(g, 22), btns: range(3).map((i) => btn('stop:' + i, 'Stop the CVM on ' + names[i] + (i === s.lead ? ' (leader)' : ''), { on: i === s.lead, off: s.down >= 0 })).join('') + btn('start', 'Start it again', { off: s.down < 0 }), tone: s.down < 0 ? 'ok' : 'warn', word: s.down < 0 ? 'Prism available' : 'Prism available, one CVM down',
          title: s.moved ? 'A new leader took over the address' : s.down >= 0 ? 'Nothing changed for you' : 'One address, three CVMs behind it',
          say: s.moved ? `The CVM on <b>${esc(names[s.was])}</b> stopped, so another CVM was elected leader and now holds the virtual IP. You keep using the same address, <b>${esc(ctx.vip)}</b>.` : s.down >= 0 ? `The CVM that stopped was not the leader. The virtual IP stays on <b>${esc(names[s.lead])}</b>.` : `Prism runs on every CVM and one of them is the leader. The cluster virtual IP always points to the leader. Stop the CVM on <b>${esc(names[s.lead])}</b> to see it move.`,
          stats: [['You browse to', ctx.vip, 'Never changes'], ['Prism leader', names[s.lead], 'Elected by the CVMs']] };
      } },

    { id: 'pc', name: 'Prism Central', cue: 'Compare one VM with three',
      text: 'A separate VM (or three for scale-out) that manages many clusters from one place and runs add-on services.',
      go: ['mgmt', 'Prism Central and services'],
      init: (k) => ({ k: k || 1, down: 0 }),
      act: function (s, a, v) { if (a === 'size') Object.assign(s, this.init(Number(v))); if (a === 'stop' && s.down < s.k) s.down++; if (a === 'start') s.down = 0; },
      view: (s) => {
        const sc = Scene(9), ok = s.k - s.down >= (s.k === 3 ? 2 : 1), CW = 20, CD = 13, GX = 6, cx = (i) => i * (CW + GX), PW = 26, PX = (cx(3) - GX - PW) / 2, PY = -24;
        let g = '';
        // Prism Central stands behind the clusters it manages
        g += sc.box(PX, PY, 0, PW, 11, 3, 'm-node') + sc.label(PX, PY + 11, 0, PW, 3, s.k === 3 ? 'Prism Central, 3 VMs' : 'Prism Central, 1 VM', 'left', 't-face', { max: 13 });
        range(s.k).forEach((i) => { g += sc.pawn(PX + PW / 2 + (i - (s.k - 1) / 2) * 8, PY + 5, 3, 'm-pcvm' + (i < s.down ? ' is-down' : ''), 'PC', 1.3); });
        range(3).forEach((i) => {
          const mx = cx(i) + CW / 2, sx = PX + PW / 2 + (i - 1) * 8;
          if (ok) g += sc.path([[sx, PY + 11.4, 0], [sx, PY + 15 + (i === 1 ? 0 : 1), 0], [mx, PY + 15 + (i === 1 ? 0 : 1), 0], [mx, -0.6, 0]], ...pathCls(true));
          g += sc.box(cx(i), 0, 0, CW, CD, 4, 'm-pool') + sc.label(cx(i), CD, 0, CW, 4, 'Cluster ' + LET[i], 'left', 't-face t-inv', { max: 14 }) + sc.label(cx(i) + CW, CD, 0, CD, 4, 'Running', 'right', 't-face t-inv', { max: 12 });
          range(3).forEach((j) => { g += sc.pawn(cx(i) + 4.5 + j * 5.5, 6.5, 4, 'm-vm', 'VM', 1.1); });
        });
        return { svg: sc.wrap(g, 22), btns: btn('size:1', 'One VM', { on: s.k === 1, toggle: 1 }) + btn('size:3', 'Three VMs (scale-out)', { on: s.k === 3, toggle: 1 }) + '<span class="cxsep"></span>' + btn('stop', 'Stop a Prism Central VM', { off: s.down >= s.k || !ok }) + btn('start', 'Start again', { off: !s.down }), tone: !s.down ? 'ok' : ok ? 'warn' : 'bad', word: !s.down ? 'Prism Central available' : ok ? 'Prism Central available, one VM down' : 'Prism Central down',
          title: ok ? (s.down ? 'Prism Central is still working' : 'Many clusters, one place to manage them') : 'Central management is away, the clusters are not',
          say: ok ? (s.down ? 'Two of three VMs are enough. Scale-out Prism Central tolerates the loss of one VM.' : 'Sign in once and manage every registered cluster. Categories, Flow policies and Self-Service also live here. Stop a VM and compare the two sizes.') : `All VMs keep running and each cluster can still be managed with its own Prism Element. Features that live in Prism Central wait until it is back.${s.k === 1 ? ' Three VMs would have survived this.' : ''}`,
          stats: [['Prism Central VMs up', (s.k - s.down) + ' of ' + s.k, s.k === 3 ? 'Needs two' : 'Needs one'], ['Clusters running', '3 of 3', 'Do not depend on Prism Central']] };
      } },

    { id: 'fnd', name: 'Foundation', cue: 'Build a cluster in four steps', steps: 4,
      text: 'The imaging tool that installs AHV and AOS on new nodes and creates the cluster. For nodes with nothing installed, it uses the IPMI network to reach them.',
      go: ['rack', 'Nodes, rack and cabling'],
      init: () => ({ i: 0 }),
      act: (s, a, v) => { if (a === 'step') s.i = Math.max(0, Math.min(3, Number(v))); },
      view: (s) => {
        const sc = Scene(9), FX = nx(3) + 7;
        let g = s.i === 3 ? slab(sc, 3, 'One cluster with one storage pool') : sc.box(-2, -2, 0, nx(3) - G + 4, D + 4, SLAB, 'm-base') + sc.label(-2, D + 2, 0, nx(3) - G + 4, SLAB, 'Rack', 'left', 't-face');
        // cables run behind the nodes, so they are drawn first
        const live = s.i === 1 || s.i === 2;
        range(3).forEach((k) => { const x = nx(k) + W - 3, z = 5; g += sc.path([[FX + 5, -7, z], [x, -7, z], [x, -0.2, z]], live ? 'iflow' : 'icable c-o', live ? 'iarrow' : ''); });
        sc.lift = SLAB;
        range(3).forEach((i) => {
          g += node(sc, i, { sub: ['New node', 'IPMI ready', 'Imaged', 'In the cluster'][s.i] });
          if (s.i >= 2) g += sc.box(nx(i) + 6.6, 3, H, 7.6, 6, 0.8, 'm-vs1' + (s.i === 2 ? ' hl' : '')) + sc.label(nx(i) + 6.6, 9, H + 0.8, 7.6, 6, 'AHV', 'top', 't-face t-inv', { max: 16, align: 'middle' }) + sc.pawn(nx(i) + CVM[0], 6, H, 'm-cvm' + (s.i === 2 ? ' hl' : ''), 'CVM', 1.1);
        });
        sc.lift = 0;
        g += sc.box(FX, -10, 0, 16, 8, 8, 'm-oob' + (live ? ' hl' : '')) + sc.stack(FX, -2, 1, 16, 6.4, 'Foundation', ['Installs AHV and AOS'], 't-on');
        const T = [['The nodes are racked and cabled', 'Three nodes have power, data cables and an IPMI cable. The IPMI port works even when the server has no operating system.'],
          ['Foundation reaches the nodes', 'This example uses the Foundation VM and nodes with nothing installed, so Foundation signs in to the IPMI port of each node and starts the installation from there. It must also reach the AHV and CVM network. Nodes that arrive with AHV can be found over the network and imaged from a CVM.'],
          ['Every node is imaged', 'The Foundation VM installs AHV and the CVM with AOS on all nodes at the same time, and sets their host names and IP addresses. Foundation on a CVM images one node first, and that node images the others.'],
          ['The cluster is created', 'The CVMs form one cluster and their drives become one storage pool. Foundation is finished, and you continue in Prism.']][s.i];
        return { svg: sc.wrap(g, 22), short: ['Rack and cable', 'Connect', 'Install', 'Create cluster'], tone: 'info', title: T[0], say: T[1], stats: [] };
      } },

    { id: 'lcm', name: 'Life Cycle Manager (LCM)', cue: 'Update a cluster with no downtime', steps: 5,
      text: 'Inventories and updates software and firmware across the cluster, one node at a time, from the Internet or a local dark site.',
      go: ['mgmt', 'Prism Central and services'],
      init: () => ({ i: 0 }),
      act: (s, a, v) => { if (a === 'step') s.i = Math.max(0, Math.min(4, Number(v))); },
      view: (s) => {
        const sc = Scene(9), cur = s.i >= 1 && s.i <= 3 ? s.i - 1 : -1, to = cur < 0 ? -1 : (cur + 1) % 3;
        let g = slab(sc, 3, 'Cluster');
        sc.lift = SLAB;
        range(3).forEach((i) => {
          const done = i < s.i - 1 || s.i === 4, now = i === cur;
          g += node(sc, i, { sub: now ? 'Updating' : done ? 'Updated' : 'Old version' });
          g += cvm(sc, i, { hl: now });
          const own = now ? 0 : i === to ? 4 : 2;
          range(own).forEach((j) => { const moved = j >= 2; g += sc.pawn(nx(i) + 8 + (j % 2) * 4, moved ? 9.2 : 4, H, 'm-vm' + (moved ? ' hl' : ''), 'VM', 1); });
          if (now) g += sc.box(nx(i) + 7, 3.6, H, 7.2, 4.8, 0.6, 'm-ctr hl') + sc.label(nx(i) + 7, 8.4, H + 0.6, 7.2, 4.8, 'Update', 'top', 't-face t-on', { max: 14, align: 'middle' });
        });
        sc.lift = 0;
        const T = [['LCM takes inventory', 'LCM checks the software and firmware on every node and lists the compatible versions for each component. Before an update starts, a precheck confirms that the cluster is healthy. If it fails, LCM stops and reports the reason.'],
          null, null, null, ['The whole cluster is up to date', 'Every node was updated and no user VM was shut down. A VM that cannot move to another node, for example one with a GPU passed through to it, has to be shut down for AHV and firmware updates.']][s.i] ||
          [names[cur] + ' is being updated', `The VMs of <b>${esc(names[cur])}</b> moved to <b>${esc(names[to])}</b> with live migration (outlined) and keep running. The node restarts if the update needs it, and LCM waits until the node is back and the data is fully protected before it goes on. An update of AOS alone restarts only the CVM, so the VMs stay in place.`];
        return { svg: sc.wrap(g, 22), short: ['Inventory'].concat(names.slice(0, 3), 'Done'), tone: 'info', title: T[0], say: T[1],
          stats: [['Nodes updated', (s.i === 4 ? 3 : Math.max(0, s.i - 1)) + ' of 3', 'One at a time'], ['User VMs running', '6 of 6', 'No downtime']] };
      } }
  ];

  /* ---------- page ---------- */
  const byId = (id) => DEMOS.find((d) => d.id === id);
  const show = (id) => { open = byId(id) ? id : null; st = open ? byId(id).init() : {}; };

  function page(ctx) {
    // long host names do not fit the small blocks, so the demos use short ones
    const short = ctx.names.every((x) => x.length <= 12);
    names = range(8).map((i) => (short ? ctx.names[i] || 'NTX-N' + (i + 1) : 'Node ' + (i + 1)));
    const d = byId(open);
    if (!d) {
      return '<div class="view-head"><div><h2>Nutanix concepts</h2><p>The ideas behind the lab. Click a card to try the concept yourself. The demos do not change your lab.</p></div></div>' +
        '<div class="cards cxgrid">' + DEMOS.map((c) => `<button class="card cxcard" data-cx="open:${c.id}"><b>${esc(c.name)}</b><span class="lbl">${esc(c.text)}</span><span class="cxcue">${esc(c.cue)} <i aria-hidden="true">&#8250;</i></span></button>`).join('') + '</div>';
    }
    const k = DEMOS.indexOf(d), v = d.view(st, ctx), next = DEMOS[(k + 1) % DEMOS.length], prev = DEMOS[(k + DEMOS.length - 1) % DEMOS.length];
    const word = v.word || LOOK[v.tone][1];
    let ctl = `<div class="cxctl">${v.btns || ''}</div>`;
    if (d.steps) {
      ctl = '<div class="tsteps">' + v.short.map((t, i) => `<button class="tstep${i === st.i ? ' on' : ''}${i < st.i ? ' done' : ''}" data-cx="step:${i}">${i === st.i ? `<b>${i + 1}</b> ${esc(t)}` : i + 1}</button>`).join('') +
        `<span class="tsp"></span><button class="tnav" data-cx="step:${st.i - 1}"${st.i ? '' : ' disabled'} aria-label="Previous step">&#8249;</button><button class="tnav next" data-cx="step:${st.i + 1 < d.steps ? st.i + 1 : 0}">${st.i + 1 < d.steps ? 'Next' : 'Start over'}</button></div>`;
    }
    return `<div class="cxnav"><button class="btn" data-cx="open:">&#8249; All concepts</button><span class="tsp"></span><button class="btn" data-cx="open:${prev.id}" title="${esc(prev.name)}">Previous</button><button class="btn" data-cx="open:${next.id}" title="${esc(next.name)}">Next: ${esc(next.name)}</button></div>` +
      `<div class="view-head"><div><h2>${esc(d.name)}</h2><p>${esc(d.text)}</p></div></div>` +
      `<div class="iso-wrap">${v.svg}</div>` + ctl +
      `<div class="tcard cxsay" aria-live="polite"><div class="tmeta"><span>Concept ${k + 1} of ${DEMOS.length}</span>${word ? `<span class="cxtone ${v.tone}">${esc(word)}</span>` : ''}</div><h3>${esc(v.title)}</h3><p>${v.say}</p>` +
      `<button class="cxgo" data-cx="go:${d.go[0]}">See it in the lab: ${esc(d.go[1])} &#8250;</button></div>` +
      (v.stats.length ? '<div class="cards cxstats">' + v.stats.map((x) => `<div class="card"><div class="lbl">${esc(x[0])}</div><div class="big">${esc(x[1])}</div><div class="lbl">${esc(x[2])}</div></div>`).join('') + '</div>' : '');
  }

  window.NBL_CONCEPTS = {
    ids: DEMOS.map((d) => d.id),
    page,
    reset: () => show(null),
    /* Handles one click. Returns the menu item to open for "see it in the lab", or 'open' when the page changed. */
    act: (value) => {
      const p = value.split(':'), a = p[0], v = p.slice(1).join(':');
      if (a === 'open') { show(v); return { page: 1 }; }
      if (a === 'go') return { menu: v };
      if (open) byId(open).act(st, a, v);
      return {};
    }
  };
})();
