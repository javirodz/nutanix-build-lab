# Nutanix Build Lab

An interactive, browser-based lab that shows what a Nutanix cluster looks like from different points of view. Three sample labs are included: 6 nodes at RF2 with one bond, 3 nodes at RF2, and 6 nodes at RF3 with four uplinks in two bonds (vs0 for host and CVM traffic, vs1 for VM traffic). All use AHV on generic NX-style nodes and follow the same build standard: the default container is deleted, the storage pool and user container are renamed after the cluster, a default subnet named after the cluster sits on the management VLAN, and Active Directory is connected to Prism Central only (Prism Element keeps its local admin account). Every object in the diagrams can be clicked to view or edit it, and the lab can be shared as a link or exported as JSON.

Inspired by the NSX Build Lab at vconfig.pl.

## Views

| View | What it shows |
|---|---|
| Physical | 42U rack elevation, ToR and OOB switches, per-node cabling and IP plan, hardware profile |
| Network | Dual ToR with peer link, per-host 25GbE ports, br0-up bond, br0 / vs0, CVM eth0 and eth1, virbr0, VLANs |
| Storage | Containers, storage pool, drives per node, RF write path, capacity planning estimate |
| Resources | vCPU and memory per host (CVM, Prism Central, user VMs), cluster totals, N+1 HA memory check |
| VMs | VM placement per host, add, resize, move and delete VMs |
| Management | Prism Element, Prism Central registration, DNS, NTP, directory, SMTP, syslog, LCM source, proxy, IPMI |
| Failure scenarios | Toggle node, CVM, ToR switch and drive failures and read the expected cluster behavior |

## Using it

- **Node type** (first row of the Nodes, rack and cabling panel) picks the NX platform for the whole cluster. The CPU, memory, storage, NIC and GPU options follow that model's Nutanix specification sheet, and the rack view draws the real form factor (1U1N, 2U1N, 2U2N, 2U4N, 4U1N) with rack space and power per block. A model number decoder explains each digit of the name.
- **Nutanix concepts** has 11 interactive demos (HCI, external storage, AHV, CVM, storage fabric, RF, Stargate and Curator, Prism Element, Prism Central, Foundation and LCM). They keep their own state and never change the lab. The code is in `public/js/concepts.js`.
- The Physical view shows the **rear panel** of the selected block (click a node in the rack to switch blocks), drawn from the back panel figures in the Nutanix system specifications. Installed NIC cards, cabled ports and the switch port each one lands on are highlighted, and the Network view labels each host uplink with its real port (for example NIC1-1 or AIOM-2). Drawings are approximate, not to scale.

- The left menu works like the NSX Build Lab: start from an **Empty lab** or a **Completed example**, then pick a section (nodes and rack, cluster, storage, networking, management, VMs, failure scenarios) to open its view and list its objects in the side panel. The counts show how many of each exist.
- **Add-ons** (Flow Virtual Networking, Flow Network Security, Files, Objects, NDB, NKP, disaster recovery) are listed as coming soon.

- **Tour** (top right) walks through the menu, summary bar, physical view, rear panel, networking, storage, failure scenarios and the share tools in about a minute. It only switches views; it never changes the lab.
- Click any object to open its settings in the side panel. Changes save to the browser automatically.
- **Cut sheet** builds a printable Foundation cut sheet (software versions, cluster, networks, every node with its block position, rack unit, addresses and switch ports, switch port VLANs, Prism Central, post-Foundation settings and a pre-check list) and downloads a Foundation configuration file in the same layout as install.nutanix.com. Open items such as duplicate IPs or missing versions are listed first. Credentials are never stored or printed.
- **Share link** copies a URL that contains the full lab, so someone else opens the same design.
- **Export / Import** saves or loads the lab as JSON.
- Starting from an empty lab or an example replaces the current lab. Use **Undo** in the message that appears to go back.
- **Theme** switches between light and dark. New visitors start in dark, where the glass look reads best.

## Rear panel artwork

Each NX model has a chassis drawing (PSUs, PCIe brackets, RJ45, USB, VGA and so on) that the site shows behind the live layer. The live layer is drawn by `app.js` at the positions in `public/js/rear.js`: labels, installed cards, cabled ports, switch ports and hover names. The artwork itself has no text.

| File | What it is |
|---|---|
| `art/rear/<model>.drawio` | Editable source. Open it in draw.io (desktop app or app.diagrams.net). Each part is a named group; the chassis background is locked. |
| `public/img/rear/<model>.svg` | What the site loads. |
| `tools/rear-art.js` | Creates the starting drawing for each model from `rear.js`. |

To change a drawing:

1. Open `art/rear/<model>.drawio` and edit it. Keep every part inside the chassis rectangle, and keep the PCIe, AIOM, LOM and IPMI parts where they are (the site draws ports and highlights at those positions). Detail inside a part, colors and extra shapes are free to change. Do not add text; the site draws the labels.
2. File > Export as > SVG. Set Border width to 0, leave Selection only unchecked, and keep a transparent background off.
3. Save the export over `public/img/rear/<model>.svg`, commit both files and push.

For a new model, add its layout to `rear.js`, then run `node tools/rear-art.js` to create its two files (models that already have a `.drawio` file are skipped; `--force` rewrites all of them and discards hand edits).

## Security

- Labs from a share link or an imported file are checked before use: full structure, size limits (48 nodes, 500 VMs, 100 subnets, 50 containers, 10 switches, 2,000 characters per text field, 400,000-character links, 2 MB files), markup characters stripped and numeric settings forced to numbers.
- A shared lab never overwrites the saved lab without asking. It is opened only after it renders, and the previous lab can be restored with Undo (also kept in local storage as `nbl.lab.v1.prev`).
- If the saved lab cannot be drawn, it is set aside as `nbl.lab.v1.broken` and the example lab loads, so the site always starts.
- `public/_headers` sets a Content-Security-Policy (no inline scripts; only this site and Cloudflare Web Analytics may run script), plus X-Content-Type-Options, Referrer-Policy, X-Frame-Options, Permissions-Policy and HSTS. Keep new scripts in files under `public/js`; inline `<script>` blocks and `onclick` attributes are blocked.
- Unknown paths return `404.html` with a 404 status.

## Hosting on Cloudflare

The site is plain HTML, CSS and JavaScript with no build step. It is deployed as a Cloudflare Worker with static assets, connected to this GitHub repository.

- `wrangler.jsonc` points Cloudflare at the `public/` folder.
- Every push to `main` redeploys the site.

To run it locally, open `public/index.html` in a browser, or serve the `public/` folder with any static web server (for example `python -m http.server`).

## Project layout

```
wrangler.jsonc           Cloudflare deployment settings
public/index.html        page shell, toolbar and tabs
public/legal.html        privacy notice and terms of use (linked from the footer)
public/guides/flow-network-security/  Flow Network Security Zero to Hero guide (page + img/ screenshots)
public/css/guide.css     reading layout for guide pages
public/js/guide.js       theme switch and contents highlight for guide pages
public/css/style.css     light and dark theme, layout
public/css/glass.css     frosted-glass layer over the background photo (remove its <link> in index.html to turn it off)
public/img/bg.jpg        blurred server-aisle background behind the glass
public/js/tour.js        the quick tour behind the Tour button
public/js/rear.js        rear panel layouts per NX model
public/img/rear/         rear panel artwork per NX model (exported from art/rear)
art/rear/                draw.io source for the rear panel artwork (not deployed)
tools/rear-art.js        creates the starting rear panel artwork
public/js/platforms.js   NX platform data extracted from the Nutanix specification sheets and system specifications
public/js/sample.js      the sample lab presets (all values are examples)
public/js/app.js         views, editor panel, calculations, share/export
public/js/glass.js       glass behavior: slim top bar on scroll, cursor edge light, toolbar hover lift
```

To change the sample labs, edit `public/js/sample.js`. Bump `schema` only if the data structure changes.

## Notes on accuracy

- All names, IP addresses, hardware specs, CVM and Prism Central sizes are examples for learning.
- The usable capacity figure is a planning estimate: (raw minus rebuild reserve) x (1 minus a planning overhead you set) / RF. The overhead is a user assumption, not a Nutanix published number. Use Nutanix Sizer for real designs.
- Failure outcomes are simplified descriptions of expected behavior.
- Validate real designs against the official Nutanix documentation for your AOS and Prism Central release.

## Disclaimer

Independent community project. Not affiliated with or endorsed by Nutanix, Inc. Nutanix, AHV, AOS, Prism and related marks are trademarks of Nutanix, Inc.
