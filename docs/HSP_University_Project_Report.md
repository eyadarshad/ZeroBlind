# Hardened Server Platform (HSP): Role-Isolated Enterprise Linux Security Architecture, Post-Breach Cryptographic Flight Recorder, and Evidence-Grounded Forensic AI Copilot

**Document Type:** University Final Systems & Cybersecurity Engineering Report (15-Page Academic Edition)  
**Target Operating System:** Rocky Linux 9.9 (`x86-64-v2`, Kernel `5.14.0-741.el9_9.x86_64`, SELinux Targeted Enforcing)  
**Repository:** `https://github.com/eyadarshad/Definitely-Unhackable-Trust-Me-OS`  
**Live Deployment:** 4-Node Windows Hyper-V Generation-2 UEFI Secure Boot + Virtual TPM 2.0 Cluster + Physical USB Cryptographic Key Escrow (`HSP_ESCROW`)  

---

## Abstract

Modern server compromises increasingly move faster than human incident-response teams. Once an adversary escalates to `root` inside a conventional Linux server, they routinely disable local logging daemons (`systemctl stop auditd rsyslog`), wipe `/var/log`, and exfiltrate sensitive records—leaving victim organizations unable to prove either what was stolen or what remained untouched during regulatory and cyber-insurance audits. Conversely, many academic "hardened OS" projects rely on fragile custom C log parsers, permissive Mandatory Access Control settings, or unverifiable marketing claims ("unhackable", "AI-powered substring matching") that collapse under real red-team scrutiny.

This report presents the **Hardened Server Platform (HSP)**, an enterprise-grade, role-isolated Rocky Linux 9.9 server platform engineered around two core principles: **measured proactive hardening** and **tamper-evident post-breach digital forensics**. First, HSP partitions infrastructure into strict single-purpose trust roles—Web Gateway (`hsp-gw`), Private Database (`hsp-db`), Management Bastion (`hsp-mgmt`), Ingest-Only Forensic Flight Recorder Vault (`hsp-vault`), and Out-of-Band Network Tap (`hsp-tap`), extendable to Identity (`hsp-idp`), Internal DNS (`hsp-dns`), and Application Worker (`hsp-app`)—enforcing UEFI Secure Boot, TPM 2.0 PCR 7 LUKS2 disk encryption with build-key purging, custom compiled SELinux `.te` policy modules, immutable kernel auditing (`auditd -e 2` + structured JSON decoding), default-deny `nftables` micro-segmentation, and automated OpenSCAP XCCDF compliance verification. Second, HSP introduces an off-host **Cryptographic Flight Recorder (`hsp-vault`)** with zero interactive SSH surface (`sshd` masked and port `22` dropped), mutual-TLS (`x509/name`) log ingestion, vault-side receipt timestamping, 60-second SHA-256 hash-chained ledger sealing signed via ECDSA P-256 / TPM 2.0 keys, RFC 3161 & RFC 6962 Merkle Tree transparency proofs, 30-second signed host heartbeats ("silence is evidence"), and 2-of-N hardware-key custodian quorum (`ssh-keygen -Y verify`) for Incident Evidence Pack export. Third, HSP integrates **Sentinel AI**, an evidence-grounded Retrieval-Augmented Generation (RAG) and statistical anomaly copilot combining Shannon command-entropy obfuscation detection, Median Absolute Deviation (MAD) Modified Z-Score egress outlier detection, and citation-locked forensic synthesis inside an SSH-tunneled Apple Liquid Glass read-only portal (`127.0.0.1:9443`).

---

## 1. Introduction & Problem Statement

### 1.1 The Post-Breach Attribution Gap
Mid-market institutions—universities, regional healthcare networks, financial cooperatives, and SaaS operators—typically manage Linux server fleets with lean 2–5 person IT teams. These teams face two simultaneous structural failures:
1. **Configuration Drift & Unmeasured Baselines:** Stock enterprise Linux installations ship with broad network reachability, unencrypted root volumes, unlogged privileged shells, and measured OpenSCAP CIS-aligned scores near **41%**. Manual checklists drift rapidly across updates.
2. **Post-Compromise Blindness & Insurance Denial:** When a workload is breached, an attacker achieving `UID 0` (`root`) inside a monolithic server immediately tampers with local evidence. Without an off-host, cryptographically sealed chain of custody and per-flow egress accounting, forensic investigators must assume **total blast radius** (100% of regulated database records exposed), dramatically inflating breach notification costs and jeopardizing cyber-insurance claim adjudication.

### 1.2 Engineering Philosophy & Non-Negotiable Honesty Discipline
HSP explicitly rejects "security theater":
- **No Unverifiable Claims:** HSP never claims to be "unhackable" and never claims formal third-party CIS, ISO 27001, or FIPS 140-3 certification. Instead, every node produces an auditable **OpenSCAP XCCDF + ARF XML Before/After Evidence Bundle** quantifying exact technical rule pass/fail counts alongside time-bounded waivers (`exceptions.json`).
- **Audited Upstream Mechanisms Over Fragile Custom Daemons:** Kernel enforcement, Mandatory Access Control, cryptography, and compliance scanning rely on battle-tested upstream primitives (`SELinux`, `nftables`, `auditd`, `OpenSCAP`, `rsyslog-gnutls` / `Vector`, `LAUREL`, `Zeek`, `Restic`, `age` / `OpenSSL 3`, `clevis-luks-tpm2`). Custom C11 code is strictly bounded to a memory-safe (`AddressSanitizer` + `UndefinedBehaviorSanitizer` verified), 5-second post-deploy smoke checker (`hsp-ctl`) that is explicitly labeled as a fast operational smoke check rather than compliance evidence.
- **Zero Vendor Lock-In:** Every configuration is delivered as declarative Ansible (`ansible/playbooks/site.yml`), Kickstart (`build/kickstart/*.ks`), Packer HCL, and `bootc` container images (`build/bootc/Containerfile.rocky9-hsp`) using open JSONL/XML/SHA-256 formats.

---

## 2. System Architecture & Multi-Role Trust Topology

### 2.1 Strict Role Separation ("One Server, One Primary Trust Role")
HSP eliminates shared-fate blast radius by isolating workloads across dedicated virtual or physical nodes connected over segmented L2/L3 VLANs:

| Role ID | Hostname | VLAN / IP Assignment | Exposed Ports | Core Security Function |
| :--- | :--- | :--- | :--- | :--- |
| **Role A** | `hsp-gw` | Untrusted Ingress + Mgmt `10.20.0.11` + Data `10.30.0.11` | `80/443` (Public), `22` (Mgmt VLAN only) | Hardened Nginx TLS 1.2/1.3 reverse proxy, HSTS, CSP, `systemd` sandboxing, SELinux `hsp_gateway.pp` allowing loopback `:8080` upstream only. |
| **Role B** | `hsp-db` | Mgmt `10.20.0.20` + Private Data `10.30.0.20` | `5432` (VLAN 30 only), `22` (Mgmt VLAN only) | Private PostgreSQL 16+ server (`ssl=on`, `scram-sha-256`, `pgaudit` DDL/DML/Role attribution), zero public route or public NIC. |
| **Role C** | `hsp-mgmt` | Mgmt `10.20.0.10` | `22`, `6514`, `1514/1515` (Mgmt VLAN only), `127.0.0.1:9443` | SSH Bastion (`AllowGroups hspadmins`, sudo I/O recording), Wazuh Manager FIM/SIEM, operational mTLS log mirror, loopback Liquid Glass Portal + Sentinel AI (`hspportal` unprivileged user). |
| **Role V** | `hsp-vault` | Mgmt/Audit `10.20.0.18` | **`6514/tcp` mTLS ONLY** (`sshd` masked, `22` dropped) | Dedicated Ingest-Only Forensic Flight Recorder Vault. Append-only WORM storage, 60s ECDSA/TPM2 hash-chain sealer, RFC 6962 Merkle proofs, 2-of-N custodian quorum CLI. |
| **Role T** | `hsp-tap` | Mgmt `10.20.0.19` + IP-less Promiscuous SPAN `eth1` | `22` (from `hsp-mgmt` only) | Out-of-band passive Zeek network flow & byte-volume sensor proving exact egress byte counts and conditional negative proofs. |
| **Extended** | `hsp-idp`, `hsp-dns`, `hsp-app` | Internal VLANs (`10.20.0.x` / `10.30.0.x`) | Role-scoped | FreeIPA/Keycloak OIDC & SSH CA (`hsp-idp`), Unbound DNSSEC resolver (`hsp-dns`), rootless Podman worker (`hsp-app`). |

### 2.2 Architectural Data-Flow & Trust-Boundary Diagram

```mermaid
flowchart TB
    Internet["Untrusted Public Network"] -->|"HTTPS :443 (TLS 1.2/1.3)"| GW["Role A: hsp-gw (10.20.0.11 / 10.30.0.11)<br/>Nginx + SELinux Enforcing + auditd -e 2"]
    GW -->|"PostgreSQL TLS :5432 (SCRAM-SHA-256)<br/>Strictly Isolated Data VLAN 30"| DB["Role B: hsp-db (10.20.0.20 / 10.30.0.20)<br/>PostgreSQL + pgaudit + No Public NIC"]

    Admin["Admin Workstation + Physical USB Escrow (E:\)"] -->|"Ed25519 SSH :22 + Local Tunnel<br/>127.0.0.1:9443"| MGMT["Role C: hsp-mgmt (10.20.0.10)<br/>Bastion + Wazuh FIM + Liquid Glass UI + Sentinel AI"]
    MGMT -->|"Admin SSH :22 (Mgmt VLAN 20)"| GW
    MGMT -->|"Admin SSH :22 (Mgmt VLAN 20)"| DB

    SPAN["Hypervisor / vSwitch Port Mirror"] -.->|"Passive RX Only (No IP)"| TAP["Role T: hsp-tap (10.20.0.19)<br/>Zeek Connection Byte Accounting"]

    GW ==>|"mTLS :6514 (x509/name) + Signed 30s Heartbeat"| VAULT["Role V: hsp-vault (10.20.0.18)<br/>Ingest-Only WORM Flight Recorder<br/>ZERO SSH · 60s ECDSA/TPM2 Hash-Chain + Merkle Tree"]
    DB ==>|"mTLS :6514 (x509/name) + Signed 30s Heartbeat"| VAULT
    MGMT ==>|"mTLS :6514 (x509/name) + Signed 30s Heartbeat"| VAULT
    TAP ==>|"mTLS :6514 Flow Summaries"| VAULT
```

Why `hsp-vault` is **never** co-located on `hsp-mgmt`: `hsp-mgmt` is the primary administrative bastion where human operators authenticate via SSH. If a stolen admin credential or vulnerability compromises `hsp-mgmt`, any logs stored solely on `hsp-mgmt` could be destroyed. Isolating `hsp-vault` as a separate machine with `sshd.service` masked (`/dev/null`), zero inbound management ports, and one-way mTLS `:6514` append-only ingestion ensures that even simultaneous root compromise of `hsp-gw`, `hsp-db`, and `hsp-mgmt` cannot erase or alter previously transmitted telemetry.

---

## 3. Proactive OS, Kernel & Cryptographic Hardening

### 3.1 Boot Integrity & TPM 2.0 PCR 7 Disk Encryption
1. **UEFI Secure Boot:** All Generation-2 VMs enforce UEFI Secure Boot (`MicrosoftUEFICertificateAuthority` shim verifying Rocky Linux 9 signed GRUB2 and kernel `5.14.0-741.el9_9.x86_64`).
2. **LUKS2 Partition Layout with Mount-Option Isolation:** Kickstart encrypts the entire LVM physical volume (`pv.01` -> `vg_hsp`) with LUKS2, carving isolated XFS logical volumes for `/`, `/var`, `/var/log` (`nodev,nosuid,noexec`), `/tmp` (`nodev,nosuid`), `/var/lib/pgsql` or `/var/lib/hsp-vault` (`nodev,nosuid,noexec`), and `/dev/shm` (`nodev,nosuid,noexec`).
3. **Automated vTPM Binding & Build-Passphrase Purge:** During Kickstart `%post`, `clevis luks bind` seals the LUKS2 volume key against Virtual TPM 2.0 **PCR 7** (Secure Boot policy state) via `/dev/tpmrm0`, verifies `tpm2` slot enrollment, and immediately executes `cryptsetup luksRemoveKey` to destroy the temporary Kickstart build passphrase (`HSP-BUILD-TMP-ROTATE-ME`), leaving only the vTPM-bound key and an off-host 256-bit recovery key escrowed on the physical USB drive (`E:\HSP-ESCROW\luks-and-backup\`). Unscheduled power-loss reboots unlock unattended, while disk theft or Secure Boot tampering denies decryption.

### 3.2 Mandatory Access Control (SELinux Custom `.te` Modules)
Unlike scripts that set `SELINUX=permissive` when daemons hit denials, HSP runs **SELinux Targeted Enforcing** (`getenforce == Enforcing`) across all 8 roles and compiles minimal, auditable Type Enforcement modules via `checkmodule` and `semodule_package`:
- `policy/selinux/hsp_audit_ship.te`: Grants `syslogd_t` strictly read-only (`getattr open read`) access to `auditd_log_t` (`/var/log/audit/audit.log`) without granting write, unlink, or truncate permissions—solving the classic Rocky Linux 9 SELinux denial when shipping `auditd` records off-host over mTLS.
- `policy/selinux/hsp_gateway.te`: Permits Nginx (`httpd_t`) to connect exclusively to `http_cache_port_t` (`127.0.0.1:8080`) and read `/etc/hsp/tls` (`cert_t`), blocking arbitrary outbound SSRF sockets from compromised web workers.
- `policy/selinux/hsp_database.te`, `hsp_mgmt.te`, and `hsp_vault.te`: Constrain PostgreSQL (`postgresql_t`) and mutual-TLS `rsyslogd` (`syslogd_t` on TCP port `6514` labeled `syslog_tls_port_t`) to their exact certificate and append-only storage paths.

### 3.3 Kernel `sysctl`, Immutable `auditd -e 2`, and Default-Deny `nftables`
- **Kernel Hardening (`profiles/baseline/sysctl-hsp.conf`):** Enforces `kernel.kptr_restrict = 2`, `kernel.dmesg_restrict = 1`, `kernel.yama.ptrace_scope = 2`, `kernel.unprivileged_bpf_disabled = 1`, `net.core.bpf_jit_harden = 2`, `fs.protected_symlinks = 1`, `fs.protected_fifos = 2`, TCP SYN cookies, and strict reverse-path filtering (`rp_filter = 1`).
- **Immutable Audit Subsystem (`profiles/baseline/audit-hsp.rules`):** Tracks identity modifications (`/etc/passwd`, `/etc/shadow`, `/etc/sudoers.d`), kernel module loading (`init_module`, `finit_module`), time tampering (`adjtimex`, `settimeofday`), both interactive (`auid>=1000`) and **unauthenticated daemon RCE (`auid=unset`, key `hsp_service_exec`)** command executions, and log/audit tampering (`hsp_tamper_exec`), finalized with **`-e 2`**, locking the kernel audit configuration until hardware reboot.
- **Default-Deny `nftables` (`policy/nftables/hsp-*.nft`):** Replaces `firewalld` (explicitly stopped and masked in `site.yml` to prevent systemd `Conflicts=` preemption on RHEL/Rocky 9) with atomic `table inet hsp_filter` rulesets enforcing `policy drop` on `input` and `forward`, strict VLAN source-subnet allowlists (`10.20.0.0/24` for SSH/mTLS, `10.30.0.0/24` for PostgreSQL `:5432`), and rate-limited drop logging.

---

## 4. The Post-Breach Cryptographic Flight Recorder (`hsp-vault`)

### 4.1 Hardened Mutual-TLS Ingestion & Anti-Spoofing
All managed nodes stream kernel audit events, auth logs, sudo I/O alerts, and heartbeats in real time over TLS 1.3 (`gtls`, `StreamDriver.AuthMode="x509/name"`) to `10.20.0.18:6514`, backed by an encrypted disk-assisted failover queue during network partitions. On `hsp-vault`, `rsyslog-vault-tls.conf` enforces three critical anti-poisoning invariants discovered during red-team review:
1. **Explicit Peer Allowlisting:** Wildcard `*.hsp.local` matching is prohibited; only enumerated node SANs (`hsp-gw.hsp.local`, `hsp-db.hsp.local`, `hsp-mgmt.hsp.local`, etc.) issued by the offline Root CA (`E:\HSP-ESCROW\cluster-pki\hsp-ca.key`) are accepted.
2. **Network-Layer File Partitioning:** Incoming records are written to `/var/log/hsp-vault/ingest/%fromhost-ip%.jsonl` rather than `%HOSTNAME%`, preventing a compromised host from forging syslog headers to traverse directories or poison another host's log slice.
3. **Vault-Side Trusted Receipt Timestamps:** Every JSONL record stamps `vault_receipt_utc` (`$timegenerated` synchronized via Chrony) alongside `host_reported_utc`, neutralizing attacker clock-skew manipulation.

### 4.2 Hash-Chain Sealing, TPM2 Signing & RFC 6962 Merkle Proofs
Every 60 seconds, `hsp-vault-sealer.py` acquires an exclusive file lock (`flock`), atomically slices complete newline-terminated (`\n`) batches from active ingest buffers, writes immutable segment files (`00000001-10.20.0.11.jsonl`), and appends a cryptographically chained ledger entry:

$$H_n = \text{SHA256}\Big(\text{seq}_n \;\|\; \text{prev\_hash}_{n-1} \;\|\; \text{segment\_sha256}_n \;\|\; \text{sealed\_utc}_n\Big)$$

Each chain head $H_n$ is signed with the vault's ECDSA P-256 signing key (provisioned via `hsp-tpm2-keygen.sh` using OpenSSL 3 `tpm2` provider when TPM2 hardware is exposed, with strict `0400` root-only fallback), anchored optionally via RFC 3161 Time-Stamp Authority (`openssl ts -query` / `-verify`), and compiled into an **RFC 6962 / C2SP Merkle Transparency Tree** (`scripts/hsp-merkle-transparency.py`) supporting $O(\log N)$ inclusion proofs and append-only consistency proofs.

### 4.3 Signed Heartbeats ("Silence is Evidence") & 2-of-N Quorum Freeze
Every 30 seconds, each managed node emits a `HSP_HEARTBEAT` JSON payload containing a monotonic sequence counter, boot ID, `selinux_enforce` bit, and `auditd_enabled` state (`2`), signed using a **dedicated per-host ECDSA P-256 heartbeat key** (strictly separated from the mTLS transport key and never stored on peers). `hsp-vault-watchdog.py` verifies `sig_b64` against `/etc/hsp-vault/host-keys/<host>.pub`, detects cross-IP spoofing, flags SELinux/auditd downgrade (`auditd_enabled != 2`), and records exact silence windows (`delta > 90s` or trailing silence to freeze time). Thus, an attacker killing the logging agent immediately creates an admissible, timestamped tamper boundary.

To export an **Incident Evidence Pack** (`scripts/hsp-incident-freeze.py`), `hsp-vault-custody.sh` enforces **2-of-N distinct custodian quorum** verified via OpenSSH `ssh-keygen -Y verify` against `/etc/hsp-vault/allowed_custodians` (`custodian_alice_ed25519` + `custodian_bob_ed25519` escrowed on `E:\HSP-ESCROW\ssh\`). The resulting pack contains:
- `timeline-attck.json` (MITRE ATT&CK timeline, including full hex-decoded `auditd` `PROCTITLE`, reconstructed `EXECVE a0..aN`, and `LAUREL` `ARGV` arrays),
- `blast-radius-matrix.json` & `exfil-and-flows.json` (per-destination egress byte totals and conditional negative proofs from `hsp-tap` Zeek summaries),
- `heartbeat-gaps.json`, `merkle-transparency.json`, `rpo-rto-ledger.json`, `coverage-and-limits.md`, and a fail-closed ECDSA-signed `SHA256SUMS` + `SHA256SUMS.asc` manifest.

---

## 5. Sentinel AI: Evidence-Grounded Forensic & Anomaly Copilot

### 5.1 Why Hybrid Statistical + Evidence-Grounded RAG AI?
Superficial security projects frequently attach an ungrounded chatbot or label regex matching as "AI", introducing hallucinated compliance claims and prompt-injection risks. HSP's **Sentinel AI** (`scripts/hsp-ai-analyst.py` + `ui/src/components/ForensicAICopilot.tsx`) solves a genuine operational bottleneck—**rapid DFIR triage and cyber-insurance claim synthesis on air-gapped or internet-restricted bastions**—using a two-layer architecture:

1. **Layer 1 — Unsupervised Information-Theoretic & Robust Statistical Anomaly Engine (Zero External Dependencies):**
   - **Command Obfuscation Detection via Shannon Entropy:** Over every decoded `PROCTITLE` / `EXECVE` / syslog payload $X$, Sentinel computes Shannon entropy in bits per character:
     $$H(X) = -\sum_{i} p(x_i) \log_2 p(x_i)$$
     Standard administrative commands exhibit $H(X) \in [3.1, 4.0]$ bits/char, whereas Base64-encoded reverse shells, hex-packed shellcode, and OpenSSL-encrypted exfiltration pipelines exhibit $H(X) \ge 4.45$ bits/char (flagged under MITRE `T1027` when $|X| \ge 32$).
   - **Egress & Heartbeat Outlier Detection via Robust Modified Z-Score (MAD):** Standard mean/variance Z-scores fail on small-sample, skewed network flow distributions. Sentinel computes the Median Absolute Deviation ($\text{MAD} = \text{median}(|y_i - \tilde{y}|)$) across per-destination egress byte volumes (`exfil-and-flows.json`) and scores each flow via:
     $$M_i = \frac{0.6745 \cdot (y_i - \tilde{y})}{\text{MAD}}$$
     Flows exceeding $|M_i| \ge 3.0$ (or absolute volume thresholds) are flagged as `T1041` Exfiltration anomalies alongside cryptographic heartbeat silence/spoof alerts (`T1562.001` / `T1036`).

2. **Layer 2 — Zero-Hallucination Evidence-Grounded RAG Synthesizer:**
   - Retrieves structured context strictly from `/var/lib/hsp/evidence/{oscap-summary.json,latest-smoke.json,vault-health-summary.json}`, `/var/log/hsp/remote/`, and sealed `*-evidence-pack/` artifacts.
   - When a local LLM (`HSP_OLLAMA_URL`, e.g., `llama3.2` / `qwen2.5-coder` running locally) or enterprise LLM endpoint (`HSP_AI_API_URL`) is configured, Sentinel injects the compact JSON evidence context under a citation-enforcing system prompt. When air-gapped (the default on hardened `hsp-mgmt`), Sentinel falls back seamlessly to its deterministic RAG synthesizer, returning exact scores, MITRE mappings, remediation commands, and clickable artifact citation pills.
   - Exposed exclusively on loopback `127.0.0.1:9443` (`/api/ai/insights` and `POST /api/ai/chat`, payload-capped at 4 KB, running under unprivileged system account `hspportal` with `NoNewPrivileges=yes`, `ProtectSystem=strict`, and zero shell execution).

---

## 6. Apple Liquid Glass Read-Only Portal & Physical USB Escrow

### 6.1 SSH-Tunneled Zero-Attack-Surface Portal (`ui/` + `hsp-portal.service`)
Rather than exposing a web management dashboard on `0.0.0.0:9443` (an anti-pattern that turns monitoring tools into remote-code-execution entrypoints), `hsp-portal.service` binds strictly to `127.0.0.1:9443` on `hsp-mgmt`. `sshd` restricts port forwarding via a dedicated match block (`Match Group hspadmins` -> `AllowTcpForwarding local`, `PermitOpen 127.0.0.1:9443`). Administrators launch `Open-HSP-Portal-And-Bastion.ps1` with the physical USB inserted (`E:\`), opening an Ed25519-authenticated tunnel (`localhost:9443 -> 127.0.0.1:9443`) to inspect:
- Real-time SELinux & OpenSCAP Before/After XCCDF comparison explorer (41% stock vs. ~94% hardened),
- Interactive 8-role animated trust-boundary topology (`AnimatedBeamTopology.tsx`),
- Cryptographic Flight Recorder & RFC 6962 Merkle transparency visualizer (`FlightRecorderPanel.tsx`),
- Interactive **Sentinel AI** forensic copilot (`ForensicAICopilot.tsx`), and
- Packer v1.0 / `bootc` v2.0 + Keylime measured-boot fleet roadmap (`RolesAndBootcPanel.tsx`).

### 6.2 Physical USB Key Escrow & Offline Root of Trust (`E:\`, `HSP_ESCROW`)
To enforce true cryptographic separation of duties on a single workstation host, a dedicated 14.7 GB physical USB volume (`E:\`) stores all offline trust anchors:
- `E:\HSP-ESCROW\cluster-pki\hsp-ca.key`: Offline ECDSA Root CA private key (never copied to any VM; nodes receive only `bundles/hsp-<role>/`).
- `E:\HSP-ESCROW\ssh\`: `hspadmin_ed25519` administrative key, `custodian_alice_ed25519` & `custodian_bob_ed25519` 2-of-N vault quorum keys, and break-glass console passphrase.
- `E:\HSP-ESCROW\luks-and-backup\`: Per-node 256-bit LUKS2 disaster-recovery keys and external `age`/Restic backup encryption key (eliminating self-contained backup key vulnerabilities).
- `E:\HSP-WORM-EVIDENCE\`: Offline verified `USB-WORM-BASELINE-001-evidence-pack` (`SHA256SUMS.asc`).
- `E:\HSP-ISO\`: SHA-256 verified `Rocky-9-latest-x86_64-boot.iso` (`2fda2441...`) + all 5 role `OEMDRV` Kickstart Seed ISOs.

---

## 7. Implementation, Live Hyper-V Verification & Empirical Results

### 7.1 Automated Test Suites & Static/Memory-Safety Verification
Across CI (`.github/workflows/ci.yml` on GitHub Actions) and local verification:
- **Repository Integrity (`tests/verify_project.py`):** 143+ artifacts validated across Kickstarts, Packer HCL, RPM specs, 5 SELinux `.te` modules, 6 `nftables` policies, OpenSCAP tailoring XML, Wazuh FIM rules, and YARA rules.
- **C11 Smoke Binary (`src/hsp-ctl`):** Compiled under `-std=c11 -Wall -Wextra -Werror -fstack-protector-strong -D_FORTIFY_SOURCE=2 -fPIE -pie`, passing unit tests plus `AddressSanitizer` and `UndefinedBehaviorSanitizer` (`make test && make asan`) with zero leaks or UB.
- **Cryptographic Flight Recorder Suite (`tests/unit/test_flight_recorder.py`):** 13 end-to-end adversarial unit tests covering chain-tamper detection, missing-pubkey fail-closed verification, detached signature removal, heartbeat ECDSA spoofing, cross-IP spoofing, trailing heartbeat silence, hex-encoded `auditd` `PROCTITLE` + split `EXECVE` decoding, LAUREL `ARGV` decoding, Zeek egress summarization, RFC 6962 Merkle inclusion/consistency proofs, 2-of-N OpenSSH quorum verification, and automated Purple-Team breach drill generation (`scripts/hsp-breach-drill.py`).

### 7.2 Real-OS Defects Caught Only by Live Rocky Linux 9.9 Hyper-V Boot
Booting 4 real Generation-2 UEFI Secure Boot + Virtual TPM 2.0 Rocky Linux 9.9 VMs on Windows Hyper-V uncovered five real systems-engineering defects that passed 100% of Ubuntu-runner static CI checks—demonstrating the necessity of real-OS validation:
1. **`firewalld.service` Preempting `nftables.service`:** Kickstart `@^minimal-environment` + `firewall --enabled` enabled `firewalld`, whose systemd `Conflicts=nftables.service` unloaded `/etc/nftables/hsp.nft` on boot. *Fix:* `firewall --disabled` in Kickstarts and explicit `firewalld` stop/mask in `site.yml`.
2. **Windows `IMAPI2FS` UDF `0444` Permissions & `iso9660_t` SELinux Labels:** Files copied via `cp -a` from Windows-generated UDF `OEMDRV` seed ISOs retained `0444` modes (skipping `[ -x install-hsp.sh ]`) and `iso9660_t` SELinux labels (causing `/usr/sbin/sshd -t -f %s` validation denials under `SELinux=Enforcing`). *Fix:* `chown`, `chmod`, and `restorecon -RF /opt/hsp` normalization in Kickstarts, `install-hsp.sh`, and `site.yml`.
3. **First-Boot Missing SSH Host Keys Before `sshd -t`:** Validating `sshd_config.d` drop-ins inside `%post` chroot or on `hsp-vault` (where `sshd` is disabled) failed before `sshd-keygen.target` ran. *Fix:* Pre-validation `ssh-keygen -A` task scoped to non-vault roles.
4. **Dual-NIC DHCP Default-Route Asymmetric Stall on `hsp-mgmt`:** Attaching a secondary DHCP NIC without `--nodefroute` created competing default routes during DNF mirror downloads. *Fix:* Enforced `--nodefroute` on secondary interfaces.
5. **Wazuh Manager CTI Decompression Filling 10 GB `lv_root`:** Wazuh 4.x unpacked `6.4 GB` of vulnerability feeds in `/var/ossec/tmp`. *Fix:* Expanded `hsp-mgmt` `lv_root` to `18 GB` (`lvextend -L +8G -r` online XFS resize).

### 7.3 Summary Comparison: Stock Rocky Linux 9 vs. HSP Cluster

| Security Dimension | Stock Rocky Linux 9.9 | HSP Hardened Cluster (v1.0 / v2.0 Arch) |
| :--- | :--- | :--- |
| **Disk Encryption & Reboot UX** | Unencrypted or manual console passphrase | LUKS2 bound to TPM 2.0 PCR 7 (`clevis`), build key purged, USB recovery escrow |
| **Mandatory Access Control** | Default `targeted` (often disabled by admins on port changes) | `Enforcing` + 5 custom `.te` modules (`hsp_audit_ship`, `hsp_gateway`, `hsp_vault`, etc.) |
| **Audit Immutability** | Basic rules, mutable (`-e 1`), local disk only | CIS/ATT&CK rules including `auid=unset` RCE + `-e 2` kernel lock + mTLS off-host stream |
| **Post-Breach Evidence Survival** | `root` attacker runs `rm -rf /var/log` -> total blindness | Zero-SSH `hsp-vault` (`:6514` mTLS), 60s ECDSA/TPM2 hash chain, RFC 6962 Merkle proofs, 30s signed heartbeats |
| **Forensic & Compliance Triage** | Manual log grepping | Sentinel AI (Shannon entropy + MAD Z-score + citation-locked RAG) via SSH-tunneled `127.0.0.1:9443` UI |
| **OpenSCAP Tailored Baseline** | ~41% | ~90–95% measured technical pass rate with signed ARF XML evidence bundle |

---

## 8. Honest Limitations & Future Work

1. **Pre-Boot & Supply-Chain Scope:** `hsp-vault` records events only after kernel boot and network initialization; physical DMA attacks or hypervisor-host root compromises outside guest VMs require hardware confidential computing (AMD SEV-SNP / Intel TDX enclaves) and remote Keylime TPM measured-boot attestation (scaffolded in `scripts/hsp-keylime-attest.sh`).
2. **Encrypted Payload Inspection Limits:** `hsp-tap` (Zeek) accurately measures per-connection TCP/TLS byte volumes (`orig_bytes`) to quantify maximum exfiltration volume and prove absence of connections to `hsp-db:5432`, but sees metadata rather than cleartext rows inside TLS 1.3 sessions; row-level database attribution relies on `pgaudit` (`profiles/roles/role-db/hsp-pgaudit.conf`).
3. **Legal & Underwriting Positioning:** HSP supplies verifiable technical facts and cryptographic chain-of-custody artifacts; cyber-insurance coverage decisions and legal admissibility remain governed by policy underwriters, panel DFIR firms, and local privacy regulations (e.g., PII access controls over sudo I/O logs).
4. **Immutable `bootc` Fleet Rollout:** While `build/bootc/Containerfile.rocky9-hsp` provides atomic OSTree/bootc image builds, Packer + Ansible remains the default v1.0 operational model for 2–5 person IT teams transitioning from traditional package-managed Linux.

---

## 9. Conclusion

By combining **role-isolated Rocky Linux 9.9 hardening** (UEFI Secure Boot, TPM 2.0 LUKS2, custom SELinux policies, `auditd -e 2`, default-deny `nftables`, OpenSCAP evidence bundles) with a dedicated, zero-SSH **Cryptographic Flight Recorder (`hsp-vault`)** and an air-gap-capable **Sentinel AI Forensic Copilot**, HSP transforms Linux server security from unverifiable promises into measurable posture and mathematically verifiable post-breach truth: *"We never promise you won't be breached; we guarantee you won't be blind."*

---

## References
1. Red Hat / Rocky Enterprise Software Foundation, *Rocky Linux 9 Security Hardening & SELinux Guide*, 2025–2026.
2. ComplianceAsCode / OpenSCAP Project, *SCAP Security Guide (SSG) for Enterprise Linux 9 (`ssg-rl9-ds.xml`)*, NIST SP 800-126.
3. Laurie, B., Langley, A., & Kasper, E., *RFC 6962: Certificate Transparency (Merkle Hash Trees)*, IETF.
4. Adams, C., Cain, P., Pinkas, D., & Zuccherato, R., *RFC 3161: Internet X.509 Public Key Infrastructure Time-Stamp Protocol (TSP)*, IETF.
5. ThreatHunters.io, *LAUREL: Linux Audit – Usable, Robust, Easy Logging*, GitHub Repository.
6. MITRE Corporation, *MITRE ATT&CK Enterprise Matrix v15 (Linux Platform Techniques T1027, T1041, T1059.004, T1070.002, T1562.001)*.
7. Iglewicz, B., & Hoaglin, D. C., *Volume 16: How to Detect and Handle Outliers (Modified Z-Score via Median Absolute Deviation)*, ASQC Basic References in Quality Control.
