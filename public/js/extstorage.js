/* External storage options for a Nutanix compute cluster (NCI compute cluster on AHV).
   Facts come from the vendor deployment field guides summarized on vwannabe.com:
   - Pure Storage FlashArray: Cisco FlashStack with Nutanix Installation Field Guide v1.0 (Dec 2025)
   - Dell PowerStore: Nutanix Cloud Platform with Dell PowerStore Deployment Guide, NCP with Dell PowerStore 7.6
   - NetApp ONTAP: Nutanix Cloud Platform with NetApp ONTAP Deployment Guide, NCP with NetApp ONTAP 7.6.0.50
   Versions and limits move between releases. Check the Nutanix External Storage Compatibility Matrix before a build. */
(function () {
  const COMMON_GATES = [
    ['bad', 'Three nodes minimum', 'One node and two node compute clusters are not supported, in production or anywhere else.'],
    ['bad', 'Attach external storage first', 'The AHV boot disks cannot hold VM data. Until the array is attached you cannot create a storage container or a VM, and Prism Central waits too because it is a VM.'],
    ['bad', 'One external storage device, no delete', 'A compute cluster takes exactly one external storage device. You can update it, but you cannot delete it. Get the connection details right before the attach.'],
    ['bad', 'Keep storage off 192.168.5.0/24', 'AOS uses 192.168.5.0/24 on an internal virtual switch for CVM to hypervisor traffic. Do not assign host, CVM or storage addresses from an overlapping subnet on the default VLAN.'],
    ['warn', 'Type the MTU', 'When you create the internal interface for external storage, a blank MTU field means 1500. Enter 9000 and prove it end to end with a full size ping before the attach.']
  ];

  window.NBL_EXT = {
    pure: {
      label: 'Pure Storage FlashArray',
      short: 'Pure FlashArray',
      protocol: 'NVMe/TCP',
      paths: 2,
      model: 'FlashArray//X',
      source: 'Cisco FlashStack with Nutanix Installation Field Guide v1.0 (December 2025), plus Nutanix and Pure Storage documentation.',
      intro: 'Compute only AHV backed by FlashArray over NVMe/TCP. Each AOS vDisk maps to a FlashArray volume, so snapshots, QoS and replication work per VM. The field guide covers Cisco UCS compute nodes managed by Intersight.',
      array: (e) => ({
        title: e.model || 'FlashArray',
        parts: [['Controller ct0', ['eth10  ' + e.ipA(100), 'eth11  ' + e.ipB(100)]], ['Controller ct1', ['eth10  ' + e.ipA(101), 'eth11  ' + e.ipB(101)]]],
        foot: 'Realm ' + (e.realm || '') + ', pod ' + (e.pod || '') + ', advertised size ' + (e.capacityTB || 0) + ' TB'
      }),
      versions: [['Nutanix AOS', '7.5 or later'], ['Nutanix AHV', '11.0 or later'], ['Foundation Central', '1.10 only (do not use 2.x for this deployment)'], ['Prism Central', '7.5 or later (required for licensing)'], ['Nutanix LCM', '3.3 (included with AOS 7.5)'], ['Purity//FA', '6.10.3 or later, upgraded before installation'], ['Cisco Fabric Interconnect', '4.3(4.240066) or later'], ['Cisco Intersight Virtual Appliance', '1.1.5-1 or later']],
      requirements: [['Compute nodes', 'Cisco UCS X, C or B series as compute only nodes, in Intersight Managed Mode'], ['Cluster type', 'Compute Cluster in Foundation Central, not HCI Cluster'], ['Storage VLANs', 'Two, one for the A side controller interfaces and one for the B side'], ['Routing', 'Storage addresses are layer 2 adjacent to the hosts and cannot cross a router'], ['Array interfaces', 'Four NVMe/TCP interfaces minimum, across two controllers and two VLANs'], ['Addresses per host', 'Five: AHV, CVM, CIMC, one storage address per storage VLAN'], ['Storage virtual switch', 'Dedicated switch with the storage vNIC pair, MTU 9000, Active-Active with MAC pinning'], ['Internal interfaces', 'One External Storage interface per storage VLAN']],
      deploy: ['Configure FlashArray by CLI: enable the four NVMe/TCP interfaces, set addresses and MTU 9000', 'Create the realm, the pod and the admin user Nutanix will use. Set Advertised Size on the pod, not a quota', 'Configure the Fabric Interconnects and Intersight: domain profile, QoS MTU 9216, vNIC pairs', 'Deploy the Foundation Central 1.10 appliance VM and upload AOS, its metadata file and the AHV ISO', 'Create a Compute Cluster from Foundation Central', 'In Prism Element choose "I\'ll Do This Later", move the storage vNICs off vs0, build the storage virtual switch and one External Storage interface per VLAN', 'Ping every array storage interface with a full size frame from the CVMs', 'Attach External Storage: Pure Storage FlashArray, management IP, realm user, realm and pod', 'Remove the default Pure protection policy from the volumes, change default passwords, run NCC'],
      gates: [
        ['bad', 'Advertised Size, not quota', 'Do not set a quota on the pod. Set Advertised Size so Prism sees a meaningful capacity, and do it before the cluster writes data.'],
        ['bad', 'Infrastructure vNIC names are case sensitive', 'Use ntnx-infra-1-A and ntnx-infra-1-B exactly. One wrong capital fails validation in Foundation Central.'],
        ['bad', 'Foundation Central 1.10 only', 'The 2.x appliance VM is not supported for this deployment on Cisco UCS.'],
        ['warn', 'Policies per cluster', 'Each Nutanix cluster on a UCS domain needs its own LAN Connectivity Policy and Ethernet Network Group Policy. Sharing them causes MAC pool and VLAN collisions.'],
        ['warn', 'Remove the default protection policy', 'FlashArray applies a default protection policy to new volumes. Its snapshots are not coordinated with AOS and trigger NCC warnings. Remove it before production.']
      ],
      ping: (e) => [e.ipA(100), e.ipB(100), e.ipA(101), e.ipB(101)]
    },

    powerstore: {
      label: 'Dell PowerStore',
      short: 'Dell PowerStore',
      protocol: 'NVMe/TCP',
      paths: 2,
      model: 'PowerStore 1200T',
      source: 'Nutanix Cloud Platform with Dell PowerStore Deployment Guide, NCP with Dell PowerStore 7.6.',
      intro: 'A two tier design: an NCI compute cluster on industry standard servers with no local data disks, and a single appliance PowerStore that presents volumes over NVMe/TCP. Each AOS vDisk is a volume on the array.',
      array: (e) => ({
        title: e.model || 'PowerStore',
        parts: [['Node A', ['Storage net 1  ' + e.ipA(100), 'Storage net 2  ' + e.ipB(100)]], ['Node B', ['Storage net 1  ' + e.ipA(101), 'Storage net 2  ' + e.ipB(101)]]],
        foot: 'Single appliance cluster, management ' + (e.mgmt || '')
      }),
      versions: [['AOS', '7.6'], ['AHV', '11.2'], ['Foundation Central', '2.2'], ['Prism Central', '7.6'], ['Nutanix Move', '6.3.0'], ['PowerStoreOS', '5.0.0.2 or higher']],
      requirements: [['Node memory', '64 GB minimum'], ['Node network', 'Four physical ports across at least two NICs'], ['Boot', 'HCL boot controller, 960 GB usable in RAID 1'], ['CVM', '16 logical cores and 32 GiB, inside one NUMA node'], ['Network speed', '10 Gb end to end, MTU 9000 recommended'], ['Array models', 'PowerStore T and later block families, single appliance cluster only'], ['Storage switch', 'vs1 for data traffic only, at least two physical NICs (optional, recommended)'], ['IP pool', 'Sized for up to 32 nodes, one address per host'], ['Array account', 'At least the Storage Operator role']],
      deploy: ['Build PowerStore with the Initial Configuration Wizard: management network and two NVMe/TCP storage networks, one per fabric', 'Download AOS and AHV and image the nodes with Foundation Central', 'Create the NCI compute cluster, standalone or managed', 'Create the internal interface for external storage in Prism Element (three to eight minutes)', 'Attach External Storage: Dell PowerStore, array cluster IP or FQDN, Storage Operator account', 'Install Prism Central'],
      gates: [
        ['bad', 'Single appliance only', 'Configure PowerStore as a single appliance cluster and never expand it to a multi appliance cluster while it backs Nutanix.'],
        ['bad', 'Leave nx- volumes alone', 'Never delete, map, unmap or modify a PowerStore volume whose name starts with nx-. Those belong to Nutanix.'],
        ['bad', 'Manage through Prism', 'Do every volume action in Prism Central or Prism Element, not in PowerStore Manager.'],
        ['warn', 'CVM sizing and NUMA', 'The CVM takes 16 logical cores, which must fit in one NUMA node. Check cores per socket before you buy.'],
        ['warn', 'Two hours of critical health', 'After the attach, Health and Cluster Resiliency stay critical for about two hours and then turn healthy. This is expected.'],
        ['warn', 'Move is offline only', 'ESXi to AHV with Nutanix Move is offline migration only. Every workload needs a maintenance window.']
      ],
      ping: (e) => [e.ipA(100), e.ipB(100), e.ipA(101), e.ipB(101)],
      tolerance: 'An N node cluster tolerates the simultaneous failure of up to N minus 3 nodes. Cluster service data lives on dedicated volumes on the array.'
    },

    ontap: {
      label: 'NetApp ONTAP',
      short: 'NetApp ONTAP',
      protocol: 'NFSv3',
      paths: 1,
      model: 'AFF A-Series',
      source: 'Nutanix Cloud Platform with NetApp ONTAP Deployment Guide, NCP with NetApp ONTAP 7.6.0.50, and NetApp solution pages for Nutanix with ONTAP.',
      intro: 'Compute only AHV nodes keep VM data on an ONTAP SVM over NFSv3. The data path is NFSv3 to a data LIF, and the control plane is the ONTAP REST API on a management LIF. Each AOS vDisk is two files on the array, a .dt and a .md file.',
      array: (e) => ({
        title: (e.model || 'ONTAP') + ', SVM ' + (e.svm || ''),
        parts: [['Management LIF', ['REST API  ' + (e.mgmt || '')]], ['Data LIF', ['NFSv3  ' + e.ipA(100)]], ['Export paths', (e.exportPaths || []).slice(0, 3).concat(e.servicePath ? ['service: ' + e.servicePath] : [])]],
        foot: 'One SVM per compute cluster, up to 10 export paths'
      }),
      versions: [['AOS', '7.6.0.50'], ['AHV', '11.2.0.6'], ['ONTAP', '9.15.1P18, 9.16.1P16, 9.17.1P8, 9.18.1P4 or 9.19.1P2, each or later'], ['Foundation Central', '2.3.0.1 for OEM servers except Cisco, 1.11.1 for Cisco'], ['ONTAP platforms', 'AFF A-Series, AFF C-Series, FAS'], ['ONTAP licensing', 'NFS and FlexClone (ONTAP One per NetApp)']],
      requirements: [['Host CPU', '12 physical cores per socket on AOS 7.6 and later'], ['Host memory', '64 GB'], ['Network speed', '10 Gbps minimum, 25 Gbps or higher recommended'], ['Boot', '240 GB minimum, 480 GB usable in RAID 1 recommended'], ['Storage network', 'ntnx0 on a non routed VLAN, MTU 9000 on every hop'], ['Volumes', 'FlexVol, qtree or folder, UNIX security style. No FlexGroup'], ['Service volume', 'At least N TB for N nodes, on its own path, set only during the attach'], ['Exports', 'Client match on CVM addresses or subnet, sys for ro, rw and superuser. No 0.0.0.0/0'], ['REST role', 'Custom role scoped to the SVM, application http, password authentication'], ['IP pool', 'At least n+1 addresses for n nodes']],
      deploy: ['Set up ONTAP: SVM, management and data LIFs, volumes, export policies, REST role and account', 'Download the AOS and AHV packages from the Nutanix Support Portal', 'Set up Foundation Central', 'Image the nodes and create the NCI compute cluster', 'Create the internal interface for external storage in Prism Element (three to eight minutes)', 'Attach External Storage: NetApp ONTAP, management LIF, account, export paths and the service path', 'Install Prism Central, after the attach'],
      gates: [
        ['bad', 'Network segmentation is permanent', 'Once segmentation is enabled for external storage it cannot be disabled.'],
        ['bad', 'Service path only at attach', 'The dedicated service volume path is offered only in Advanced Options during the attach. The first export path hosts the default container and, without a service path, cluster services too.'],
        ['bad', 'No renames', 'Do not rename FlexVol volumes or export paths after setup. It affects VM I/O.'],
        ['warn', 'Patch level is the requirement', 'The floor is a P release, for example 9.16.1P16. Ask for the full ONTAP version string early.'],
        ['warn', 'Snapshots are file clones', 'A Prism VM snapshot is an ONTAP file clone, not a volume snapshot. No ONTAP snapshots, SnapMirror or MetroCluster at this release. Replication is Nutanix async DR.'],
        ['warn', 'Count vDisks', 'Up to 20,000 vDisks per cluster and 4,800 in replication. They run out before the VM limits.'],
        ['warn', 'Exclude .dt files from ARP', 'If Autonomous Ransomware Protection is on, exclude Nutanix .dt files or expect false positives.'],
        ['warn', 'Two hours of critical health', 'After the attach, Health and Fault Tolerance stay critical for about two hours and then turn green.']
      ],
      ping: (e) => [e.ipA(100)]
    }
  };
  window.NBL_EXT_COMMON = COMMON_GATES;
})();
