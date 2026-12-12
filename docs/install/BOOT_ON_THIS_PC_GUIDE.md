# Booting & Running Hardened Server Platform (HSP) on Your Windows PC

This guide provides **three tested deployment modes** tailored specifically for an x86_64 Windows PC (`Intel Core i5-8350U`, `16 GB` RAM, `~30 GB` free disk space, Windows Hypervisor + Docker Desktop):

---

## Mode 1 — Instant 5-Node Segmented Rocky Linux 9 Cluster (Fastest: 2 Minutes, ~2.5 GB RAM)

Uses **Docker Desktop** (already installed) to boot **5 real Rocky Linux 9 nodes** (`hsp-gw`, `hsp-db`, `hsp-mgmt`, `hsp-vault`, `hsp-tap`) across isolated VLAN bridges (`10.20.0.0/24` Management + `10.30.0.0/24` Internal Data-Only), compiling C11 `hsp-ctl`, initializing shared Cluster PKI, streaming mTLS telemetry into `hsp-vault`, running the Purple-Team Breach Simulator, and serving the live Apple Liquid Glass Portal:

```powershell
Set-Location "d:\EyadOS-Linux\Hardened-Server-Platform"
powershell -ExecutionPolicy Bypass -File .\pc-lab\Start-HSP-Rocky9-Cluster.ps1 -RunLiveBreachTest
```

- **Live Read-Only Liquid Glass Portal:** `http://127.0.0.1:9443`
- **Hardened Nginx TLS 1.3 Gateway:** `https://127.0.0.1:8443/healthz`
- **Tear Down When Finished:**
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\pc-lab\Start-HSP-Rocky9-Cluster.ps1 -TearDown
  ```

---

## Mode 2 — Full UEFI Secure Boot + SELinux + LUKS2/vTPM 4-VM Lab (Native Windows Hyper-V)

Boots **4 full Linux kernels** with **SELinux Enforcing**, **`auditd -e 2` kernel immutability**, **`nftables` default-drop firewalls**, and **UEFI Secure Boot + vTPM LUKS2 encryption** using built-in Windows Hyper-V (no VMware license or external `mkisofs.exe` required; total RAM footprint **6.5 GB**, dynamic VHDX disk footprint **~9 GB**):

1. **Generate the 5 Native `OEMDRV` Kickstart Seed ISOs** (works without Administrator rights):
   ```powershell
   Set-Location "d:\EyadOS-Linux\Hardened-Server-Platform"
   powershell -ExecutionPolicy Bypass -File .\pc-lab\Setup-HSP-HyperV-Lab.ps1 -BuildSeedIsosOnly
   ```
2. **Create Virtual Switches, Download Rocky Linux 9 Minimal ISO (~1.7 GB), & Create VMs** (run in **Administrator PowerShell**):
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\pc-lab\Setup-HSP-HyperV-Lab.ps1 -DownloadRockyIso
   Start-VM hsp-vault, hsp-mgmt, hsp-db, hsp-gw
   ```
   *(If Hyper-V Management cmdlets are not yet enabled on Windows, run `Enable-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V-All -All` in Admin PowerShell and reboot once.)*

---

## Mode 3 — Bare-Metal / Dual-Boot Installation via USB (`OEMDRV` Unattended Kickstart)

To boot HSP Rocky Linux 9 directly on bare metal (dual-boot partition or dedicated server/laptop):

1. Flash `Rocky-9-latest-x86_64-minimal.iso` onto Primary USB Drive #1 using **Rufus** (DD mode) or **Ventoy**.
2. Build the `OEMDRV` seed ISOs via `.\pc-lab\Setup-HSP-HyperV-Lab.ps1 -BuildSeedIsosOnly`, and either:
   - Flash `D:\EyadOS-Linux\HyperV-Lab\seed-isos\hsp-gw-oemdrv.iso` (or `hsp-mgmt-oemdrv.iso`) onto a small second USB stick (Anaconda automatically detects any volume labeled `OEMDRV` and runs unattended Kickstart + Ansible hardening!), **OR**
   - Extract the contents of `hsp-mgmt-oemdrv.iso` onto a FAT32 partition labeled **`OEMDRV`**!
3. Boot from UEFI with **Secure Boot Enabled** — Rocky Linux 9 installs LUKS2 + TPM2 PCR7, purges the temporary build passphrase, locks `SELinux=enforcing` and `auditd -e 2`, and generates your initial OpenSCAP + SBOM Evidence Bundle under `/var/lib/hsp/evidence/`.
