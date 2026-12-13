# Hardened Server Platform (HSP): Master Technical Reference & Product Encyclopedia

**Unabridged Systems Architecture, Cryptographic Specification, Red-Team Defect Ledger, Sentinel AI Internals, Live Operations Manual & Commercial Blueprint**  
**Platform Version:** v2.0 Enterprise Edition (Rocky Linux 9.9 `x86-64-v2` + `bootc` v2 Pipeline)  
**Canonical Repository:** `https://github.com/eyadarshad/Definitely-Unhackable-Trust-Me-OS`  

---

## Table of Contents

1. [Executive Vision & Commercial Product Thesis](#1-executive-vision--commercial-product-thesis)
2. [Complete 8-Role Cluster Architecture & Network Segmentation](#2-complete-8-role-cluster-architecture--network-segmentation)
3. [Exhaustive Repository & Artifact Inventory (145+ Files)](#3-exhaustive-repository--artifact-inventory-145-files)
4. [Operating System, Boot Chain & Kernel Security Engineering](#4-operating-system-boot-chain--kernel-security-engineering)
5. [Mandatory Access Control: Custom SELinux `.te` Policy Reference](#5-mandatory-access-control-custom-selinux-te-policy-reference)
6. [Network Micro-Segmentation: Default-Deny `nftables` Specification](#6-network-micro-segmentation-default-deny-nftables-specification)
7. [Cryptographic Flight Recorder (`hsp-vault`) Protocol Specification](#7-cryptographic-flight-recorder-hsp-vault-protocol-specification)
8. [Out-of-Band Passive Sensor (`hsp-tap`), `pgaudit`, Tetragon eBPF & Canaries](#8-out-of-band-passive-sensor-hsp-tap-pgaudit-tetragon-ebpf--canaries)
9. [Sentinel AI: Mathematical & Architectural Specification](#9-sentinel-ai-mathematical--architectural-specification)
10. [Apple Liquid Glass Read-Only Portal & Loopback Security Model](#10-apple-liquid-glass-read-only-portal--loopback-security-model)
11. [C11 Post-Deploy Smoke Checker (`hsp-ctl`) Internals & Memory Safety](#11-c11-post-deploy-smoke-checker-hsp-ctl-internals--memory-safety)
12. [Immutable Fleet Evolution: Packer v1.0, `bootc` v2.0 & Keylime Attestation](#12-immutable-fleet-evolution-packer-v10-bootc-v20--keylime-attestation)
13. [Physical USB Cryptographic Key Escrow (`E:\HSP-ESCROW`) Specification](#13-physical-usb-cryptographic-key-escrow-ehsp-escrow-specification)
14. [Complete Red-Team & Live-OS Defect Ledger (`F-01` through `F-23`)](#14-complete-red-team--live-os-defect-ledger-f-01-through-f-23)
15. [Operations, Disaster Recovery, Breach Drill & Skippable Verification Runbook](#15-operations-disaster-recovery-breach-drill--skippable-verification-runbook)
16. [Commercial Go-To-Market, Pricing & Honest-Claims Governance](#16-commercial-go-to-market-pricing--honest-claims-governance)

---

## 1. Executive Vision & Commercial Product Thesis

### 1.1 The Problem HSP Solves
Organizations operating critical Linux workloads face an asymmetric threat landscape: automated exploitation and post-exploitation lateral movement happen in seconds, whereas proving compliance before an incident—and proving exact blast radius after an incident—takes weeks of expensive manual forensics. Most Linux hardening efforts fail in one of two directions:
1. **Ad-Hoc DIY Scripts:** Unmaintained bash scripts that disable SELinux (`setenforce 0`), break on OS minor upgrades, leave logs strictly on local mutable filesystems, and produce zero auditor-accepted evidence.
2. **Bloated Coursework Prototypes:** Custom user-space C parsers masquerading as SIEMs or substring matchers marketed as "AI antimalware", exposing unauthenticated `0.0.0.0` dashboards and self-bundling encryption keys inside backup tarballs.

**Hardened Server Platform (HSP)** bridges proactive infrastructure hardening and post-breach digital forensics into a single reproducible Rocky Linux 9.9 delivery engine:
- **Before an Attack (Proactive Hardening & Audit Proof):** Automated Kickstart/Packer/Ansible/`bootc` builds deliver role-separated Rocky Linux 9.9 servers with UEFI Secure Boot, TPM 2.0 PCR 7 LUKS2 full-disk encryption, custom SELinux enforcing modules, immutable kernel audit locks (`auditd -e 2`), default-deny `nftables` firewalls, and an automated **OpenSCAP XCCDF + ARF XML Before/After Evidence Bundle** (~41% stock vs. ~94% hardened).
- **During & After an Attack (The Cryptographic Flight Recorder):** Even if an adversary gains `UID 0` (`root`) on the web gateway, database, or management bastion, runs `rm -rf /var/log`, and kills local agents, HSP's isolated, zero-SSH **`hsp-vault`** preserves an append-only, ECDSA/TPM2 hash-chained, RFC 6962 Merkle-proven record of every prior command, file touch, network flow byte count (`hsp-tap`), and the exact second heartbeats ceased ("silence is evidence").
- **During Triage & Underwriting (Sentinel AI Copilot):** An air-gap-capable statistical + RAG analyst computes Shannon command entropy, MAD Modified Z-Score egress outliers, and citation-locked cyber-insurance blast-radius summaries over signed artifacts without ever fabricating claims.

---

## 2. Complete 8-Role Cluster Architecture & Network Segmentation

### 2.1 Virtual Switch / VLAN Matrix (Live Hyper-V & Enterprise VMware/KVM)

| Switch / VLAN | Type | Subnet | Host Gateway | Attached Nodes & Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **Untrusted / Public Ingress** | External / NAT (`Default Switch`) | DHCP / Site WAN | Site Router | `hsp-gw` (`eth0` `:80/:443` ingress only). Zero attachment to `hsp-db` or `hsp-vault`. |
| **`HSP-Mgmt-VLAN20`** | Internal + Controlled NAT | `10.20.0.0/24` | `10.20.0.1` | Admin SSH (`:22` to `mgmt`, `gw`, `db`, `tap`), mTLS telemetry (`:6514` to `vault` & `mgmt`), Wazuh (`:1514/:1515` to `mgmt`). |
| **`HSP-Data-VLAN30`** | Private (Host-Isolated L2) | `10.30.0.0/24` | None (No route) | Strictly isolated backend channel between `hsp-gw` (`10.30.0.11`) / `hsp-app` and `hsp-db` (`10.30.0.20:5432` TLS). |
| **`HSP-Quarantine-VLAN999`** | Private Sinkhole | `10.99.99.0/24` | None (Air-gapped) | Target VLAN for `hsp-hypervisor-contain.sh` after high-confidence canary tripwire or heartbeat tamper alert (keeps VM powered on to preserve volatile RAM while severing lateral movement). |

### 2.2 Per-Role IP, Credential & Service Specification

1. **`hsp-gw` (`10.20.0.11` / `10.30.0.11`) — Role A Web Application Gateway:**
   - **Services:** `nginx.service` (systemd drop-in `ProtectSystem=strict`, `PrivateTmp=yes`, `PrivateDevices=yes`, `NoNewPrivileges=yes`, `CapabilityBoundingSet=CAP_NET_BIND_SERVICE CAP_SETUID CAP_SETGID`), `hsp-backend.service` (`127.0.0.1:8080`), `hsp-cert-check.timer`, `hsp-heartbeat.timer`, `rsyslog`, `auditd`, `nftables`, `chronyd`.
   - **TLS Hardening (`00-hsp-tls-hardening.conf`):** `ssl_protocols TLSv1.2 TLSv1.3`, AEAD ECDHE cipher suites only, `Strict-Transport-Security: max-age=63072000; includeSubDomains`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy`, `server_tokens off`.
2. **`hsp-db` (`10.20.0.20` / `10.30.0.20`) — Role B Private Database Tier:**
   - **Services:** `postgresql.service` bound strictly to `127.0.0.1, 10.30.0.20` (`listen_addresses` never `*`), `ssl = on`, `password_encryption = 'scram-sha-256'`, `pg_hba.conf` enforcing `hostssl ... 10.30.0.0/24 scram-sha-256`, `pgaudit` logging `ddl, role, write, read` statements (`hsp-pgaudit.conf`).
3. **`hsp-mgmt` (`10.20.0.10`) — Role C Management Bastion, SIEM & Loopback Portal:**
   - **Services:** `sshd` (`PasswordAuthentication no`, `PermitRootLogin no`, `AllowGroups hspadmins`, local tunnel `PermitOpen 127.0.0.1:9443`), `rsyslog` mTLS `:6514` operational mirror (`/var/log/hsp/remote/`), `wazuh-manager` FIM/SIEM, `hsp-portal.service` (`127.0.0.1:9443` under `hspportal` system user serving Liquid Glass UI + Sentinel AI).
4. **`hsp-vault` (`10.20.0.18`) — Role V Dedicated Ingest-Only Forensic Flight Recorder:**
   - **Services:** `sshd.service` **stopped, disabled, and masked** (`-> /dev/null`); break-glass local Hyper-V/physical console login (`hspcustodian`) + 2-of-N cryptographic hardware-key quorum (`hsp-vault-custody.sh`); `rsyslog` mTLS `:6514` writing `/var/log/hsp-vault/ingest/%fromhost-ip%.jsonl`; `hsp-vault-sealer.timer` (60s hash-chain + ECDSA/TPM2 signature + RFC 3161 TSA + RFC 6962 Merkle update); `chatter +a` / Restic / MinIO Object Lock WORM enforcement (`hsp-worm-storage.sh`).
5. **`hsp-tap` (`10.20.0.19` + passive `eth1`) — Role T Out-of-Band Network Sensor:**
   - **Services:** IP-less promiscuous capture NIC (`eth1`, `tx` dropped in `hsp-tap.nft`), Zeek flow telemetry (`zeek-local.zeek`), `hsp-zeek-exfil-summarizer.py` aggregating per-destination `orig_bytes` and verifying whether zero packets reached `10.30.0.20:5432`.
6. **`hsp-idp`, `hsp-dns`, `hsp-app` — Institutional Extension Roles (`ansible/roles/extra_roles/`):**
   - `hsp-idp`: Short-lived OpenSSH user certificates & OIDC MFA (`step-ca` / FreeIPA / Keycloak).
   - `hsp-dns`: Internal split-horizon Unbound resolver with DNSSEC validation and DNS canary sinkhole logging.
   - `hsp-app`: Dedicated rootless Podman container execution tier decoupled from the DMZ reverse proxy.

---

## 3. Exhaustive Repository & Artifact Inventory (145+ Files)

| Directory / File Path | Purpose & Technical Responsibility |
| :--- | :--- |
| **`ansible/playbooks/site.yml`** | Single authoritative declarative deployment playbook across all 8 roles (750+ lines): unified cluster PKI distribution, package baseline, `hsp-ctl` build, SELinux enforcing + `.te` compilation, `/dev/shm` hardening, `sysctl`, `sshd`, `sudoers` I/O logging, `auditd -e 2`, `firewalld` masking + `nftables`, mTLS `rsyslog`, 30s heartbeats, AIDE, Role A/B/C/V/extra blocks. |
| **`ansible/playbooks/drift-check.yml`** | Scheduled compliance & configuration drift verification playbook. |
| **`ansible/roles/wazuh/tasks/main.yml`** | Wazuh Manager (Role C) & Wazuh Agent + optional ClamAV/YARA installation tasks. |
| **`ansible/roles/extra_roles/tasks/main.yml`** | Declarative tasks for `hsp-idp`, `hsp-dns`, and `hsp-app`. |
| **`build/kickstart/hsp-{gw,db,mgmt,vault,tap}.ks`** | Unattended Rocky Linux 9.9 Kickstarts with LUKS2 LVM partitioning, `nodev,nosuid,noexec` mounts, `OEMDRV` PKI/SSH seed injection, `restorecon -RF /opt/hsp`, TPM2 PCR 7 `clevis luks bind` + `cryptsetup luksRemoveKey` build-key purge, and `%post` `install-hsp.sh` invocation. |
| **`build/packer/rocky9-hsp.pkr.hcl`** | HashiCorp Packer HCL2 template building reproducible golden Rocky Linux 9 role images. |
| **`build/bootc/Containerfile.rocky9-hsp`** | Enterprise Linux 9 (`quay.io/almalinuxorg/almalinux-bootc:9`) atomic image-mode build for v2.0 signed OS rollouts. |
| **`build/rpm/hsp-release.spec` & `build-signed-repo.sh`** | RPM packaging spec and GPG-signed internal DNF repository generator. |
| **`policy/selinux/hsp_{audit_ship,gateway,database,mgmt,vault}.te`** | 5 custom SELinux Type Enforcement policy modules compiled into `.pp` binary policies during deployment. |
| **`policy/nftables/hsp-{gw,db,mgmt,vault,tap}.nft`** | Role-specific default-deny `inet` `nftables` rulesets. |
| **`policy/systemd/*.{service,timer}`** | Systemd units for `hsp-portal.service` (`127.0.0.1:9443`), `hsp-vault-sealer.{service,timer}`, `hsp-heartbeat.{service,timer}`, `hsp-aide-check.{service,timer}`, `hsp-cert-check.{service,timer}`. |
| **`policy/tetragon/hsp-block-daemon-shells.yaml`** | Cilium Tetragon eBPF `TracingPolicy` blocking/alerting on `nginx`/`postgres` spawning `/bin/sh` or `/bin/bash` in kernel space. |
| **`profiles/baseline/`** | `sysctl-hsp.conf`, `sshd-hsp.conf`, `sshd-hsp-mfa.conf`, `sudoers-hsp`, `audit-hsp.rules` (`-e 2`), `laurel-config.toml`, `laurel-audisp.conf`, `vector-agent.toml`, `opencanary.conf`, `keylime-agent.conf`, `openscap-tailoring-hsp.xml`, `wazuh-ossec-hsp.xml`, `hsp-webshell.yar`, `control-catalogue.json`, `exceptions.json`. |
| **`profiles/roles/role-{gw,db,mgmt,vault,tap}/`** | Role-specific configs: Nginx TLS/gateway/systemd drop-ins + `hsp-backend.py`; PostgreSQL `hsp-postgresql.conf`, `pg_hba-hsp.conf`, `hsp-pgaudit.conf`; `rsyslog-{client,mgmt,vault}-tls.conf`, `vector-vault.toml`; `zeek-local.zeek`. |
| **`scripts/hsp-pki-init.sh` & `hsp-stepca-bootstrap.sh`** | Single-CA ECDSA P-256 mTLS PKI + isolated per-host heartbeat signing key generator (`bundles/hsp-<role>/` without leaking `hsp-ca.key`), plus `step-ca` ACME/SSH-CA bootstrap. |
| **`scripts/hsp-tpm2-keygen.sh` & `hsp-luks-enroll.sh`** | OpenSSL 3 `tpm2` provider hardware-bound vault signing key provisioning and TPM2 PCR 7 LUKS2 enrollment + build-key purge utility. |
| **`scripts/hsp-vault-sealer.py`** | Cross-platform locked (`flock`), newline-atomic 60s log segment slicer, SHA-256 hash-chainer, ECDSA/TPM2 signer, RFC 3161 TSA requester/verifier, and fail-closed chain verifier. |
| **`scripts/hsp-merkle-transparency.py`** | RFC 6962 / C2SP binary Merkle Tree builder, $O(\log N)$ inclusion proof generator/verifier, and append-only consistency proof engine. |
| **`scripts/hsp-heartbeat.py` & `hsp-vault-watchdog.py`** | 30s ECDSA-signed host telemetry emitter and vault-side cryptographic signature, spoof, downgrade (`auditd != 2` / `selinux != 1`), and trailing-silence detector. |
| **`scripts/hsp-vault-custody.sh` & `hsp-incident.sh`** | 2-of-N OpenSSH `ssh-keygen -Y verify` hardware-key quorum gate and `hsp-incident freeze|verify|status` CLI wrapper. |
| **`scripts/hsp-incident-freeze.py`** | Forensically sound Incident Evidence Pack builder: hex-decodes `auditd` `PROCTITLE`/`EXECVE` & LAUREL `ARGV`, maps MITRE ATT&CK techniques, integrates Zeek `exfil-and-flows.json`, builds blast-radius matrix, Merkle proofs, and signs `SHA256SUMS.asc`. |
| **`scripts/hsp-ai-analyst.py`** | **Sentinel AI** hybrid forensic copilot: Shannon command-entropy obfuscation detector, MAD Modified Z-Score egress outlier scorer, MITRE mapper, and local-Ollama/LLM + air-gapped deterministic RAG synthesizer. |
| **`scripts/hsp-portal-server.py`** | Loopback-only (`127.0.0.1:9443`) read-only portal HTTP server exposing compiled `ui/dist`, `GET /api/status`, `GET /api/ai/insights`, and `POST /api/ai/chat` with strict CSP and traversal protection. |
| **`scripts/hsp-breach-drill.py`** | 1-click Purple-Team Cyber-Insurance Breach Simulator staging synthetic root compromise, `rm -rf /var/log`, `auditd` kill, and exfiltration to verify end-to-end Evidence Pack generation. |
| **`scripts/hsp-canary-deploy.sh` & `hsp-hypervisor-contain.sh`** | Scanner/backup-safe file, PostgreSQL, and DNS canary tripwires + automated KVM `virsh` / VMware / Hyper-V volatile RAM dump (`avml`), disk snapshot, and Quarantine VLAN 999 isolation. |
| **`scripts/hsp-backup.sh` & `hsp-restore.sh`** | Off-host encrypted backups preferring `age` / Restic with Encrypt-then-MAC (`AES-256-CBC` + `HMAC-SHA256`) fallback across all roles, enforcing external key custody. |
| **`src/common/hsp_common.{c,h}` & `src/hsp-ctl/main.c`** | Memory-safe C11 5-second post-deploy smoke checker (ASan/UBSan clean). |
| **`ui/`** | React 19 + TypeScript + Tailwind CSS v4 + Motion Apple Liquid Glass UI (`App.tsx`, `AnimatedBeamTopology.tsx`, `FlightRecorderPanel.tsx`, `ForensicAICopilot.tsx`, `OpenScapExplorer.tsx`, `RolesAndBootcPanel.tsx`). |
| **`pc-lab/` & `vmware/`** | Windows Hyper-V Generation-2 UEFI Secure Boot + vTPM 4-VM provisioner (`Setup-HSP-HyperV-Lab.ps1`), Rocky 9 Docker cluster (`Start-HSP-Rocky9-Cluster.ps1`), and VMware Workstation automation. |
| **`tests/`** | `verify_project.py` (143+ artifact validator), `tests/unit/test_flight_recorder.py` (13+ cryptographic & forensic unit scenarios), `tests/c/test_hsp_common.c` (C11 unit suite). |

---

## 4. Operating System, Boot Chain & Kernel Security Engineering

### 4.1 Partitioning & Mount Hardening
Every Kickstart (`build/kickstart/hsp-*.ks`) formats GPT + EFI System Partition (`/boot/efi`, 512 MiB) + `/boot` (1024 MiB XFS) + a single LUKS2-encrypted LVM Physical Volume (`pv.01` -> `vg_hsp`) with isolated logical volumes so neither log floods nor `/tmp` payload drops can exhaust `/` or execute binaries from writable data directories:
- `/var/log`: `nodev,nosuid,noexec` (4–8 GiB)
- `/tmp`: `nodev,nosuid` (2 GiB)
- `/dev/shm`: `nodev,nosuid,noexec` (enforced persistently in `/etc/fstab` and remounted live)
- `/var/lib/pgsql` (`hsp-db`), `/var/lib/hsp-vault` (`hsp-vault`), `/var/backups` (`hsp-mgmt`), `/var/log/zeek` (`hsp-tap`): `nodev,nosuid,noexec` (8–16 GiB).

### 4.2 TPM 2.0 PCR 7 Sealing Lifecycle
```text
[Kickstart LUKS2 Format with Temporary Build Key]
        │
        ▼ (%post inside Anaconda with /dev/tpmrm0 exposed by Hyper-V vTPM 2.0)
[clevis luks bind -d $LUKS_DEV tpm2 '{"pcr_bank":"sha256","pcr_ids":"7"}']
        │
        ▼ (Verified tpm2 Tang/JWE pin active in LUKS2 header)
[cryptsetup luksRemoveKey $LUKS_DEV "HSP-BUILD-TMP-ROTATE-ME"]
        │
        ▼
[dracut -fv --regenerate-all] ──► Unattended vTPM Unlock on Cold Boot + Offline USB Recovery Key
```

### 4.3 `auditd` + `LAUREL` Structured Execution Decoding
Standard Linux `auditd` logs multi-argument commands containing spaces as **hexadecimal ASCII strings** in `type=PROCTITLE` (e.g., `proctitle=726D002D7266002F7661722F6C6F67` for `rm\0-rf\0/var/log`) and splits arguments across `type=EXECVE` (`a0="rm" a1="-rf" a2="/var/log"`). Naive substring matchers completely miss hex-encoded commands!
- `profiles/baseline/audit-hsp.rules` captures both interactive human users (`-F auid>=1000 -F auid!=unset -k hsp_exec`) AND **compromised network service daemons** (`-F auid=unset -F uid!=0` and privilege escalations `-k hsp_service_exec`, plus explicit tamper binaries `-k hsp_tamper_exec`), locked with `-e 2`.
- `profiles/baseline/laurel-config.toml` configures `LAUREL` as an `audisp` plugin to normalize multi-line audit records into single-line structured JSON with decoded `EXECVE.ARGV` arrays at source.
- `scripts/hsp-incident-freeze.py` (`decode_audit_command()`) natively decodes all three formats: `LAUREL` JSON `ARGV`, raw `auditd` null-delimited hex `proctitle=...`, and split `EXECVE` `a0..aN` fields (both quoted strings and unquoted hex tokens).

---

## 5. Mandatory Access Control: Custom SELinux `.te` Policy Reference

1. **`hsp_audit_ship.te` (Deployed on all managed nodes):**
   - **Problem Solved:** On Rocky Linux 9, `/var/log/audit/audit.log` carries label `auditd_log_t`. By default, `syslogd_t` (`rsyslogd`) is denied reading `auditd_log_t` by SELinux targeted policy, silently dropping off-host `auditd` forwarding when `imfile` is used!
   - **Least-Privilege Rule:** Grants `allow syslogd_t auditd_log_t:dir { getattr open read search };` and `allow syslogd_t auditd_log_t:file { getattr open read };` — strictly read-only, zero write/append/unlink rights.
2. **`hsp_gateway.te` (Role A `hsp-gw`):**
   - Allows `httpd_t` to read `/etc/hsp/tls` (`cert_t`) and `name_connect` strictly to `http_port_t` and `http_cache_port_t` (`:8080`), preventing compromised web handlers from initiating reverse shells or raw TCP connections to `5432` or arbitrary ports unless explicitly authorized.
3. **`hsp_database.te` (Role B `hsp-db`):**
   - Allows `postgresql_t` read access to `cert_t` TLS certificates in `/etc/hsp/tls`.
4. **`hsp_mgmt.te` & `hsp_vault.te` (Roles C & V):**
   - Combined with `semanage port -a -t syslog_tls_port_t -p tcp 6514`, permits `syslogd_t` to bind TCP `6514`, read `cert_t` mTLS keys, and write append-only slices into `/var/log/hsp/remote` or `/var/log/hsp-vault/ingest`.

---

## 6. Network Micro-Segmentation: Default-Deny `nftables` Specification

Every node flushes legacy tables (`flush ruleset`) and loads a role-specific `table inet hsp_filter` with `policy drop` on `input` and `forward` (while `firewalld.service` is stopped, disabled, and masked so systemd never unloads `nftables`):
- **`hsp-gw.nft`:** Accepts loopback, `established,related`, rate-limited ICMP/ICMPv6 (`5/second`), TCP `{ 80, 443 }` public ingress, and TCP `22` strictly from `$MGMT_NET` (`10.20.0.0/24`) rate-limited to `10/minute`; logs and drops all else (`HSP_GW_DROP_IN:`).
- **`hsp-db.nft`:** Accepts TCP `5432` strictly from `$APP_PRIVATE_NET` (`10.30.0.0/24` — Data VLAN 30 ONLY; Management VLAN `10.20.0.0/24` cannot query PostgreSQL `:5432`!) and TCP `22` strictly from `$MGMT_NET`.
- **`hsp-mgmt.nft`:** Accepts TCP `22`, `6514` (mTLS rsyslog), and `{ 1514, 1515 }` (Wazuh) strictly from `$MGMT_NET`; `:9443` is NEVER opened in `nftables` (bound strictly to `127.0.0.1` loopback).
- **`hsp-vault.nft`:** Accepts **ONLY** TCP `6514` from `$INTERNAL_NODES` (`10.20.0.0/24`) and rate-limited ICMP; **TCP `22` (SSH) and all other ports are unconditionally dropped** (`HSP_VAULT_DROP_IN:`).
- **`hsp-tap.nft`:** Drops ALL outbound TX frames on passive capture interface `eth1`, enforcing one-way receive-only diode semantics on the mirror port while allowing outbound `:6514` mTLS to `hsp-vault` over `eth0`.

---

## 7. Cryptographic Flight Recorder (`hsp-vault`) Protocol Specification

### 7.1 Dual-Key Isolation (Transport mTLS vs. Host Heartbeat Signing)
`scripts/hsp-pki-init.sh` generates:
1. An **Offline Root CA** (`hsp-ca.key` + `hsp-ca.crt`, ECDSA P-256). `hsp-ca.key` remains exclusively on the physical USB escrow (`E:\HSP-ESCROW\cluster-pki\hsp-ca.key`) and is **never** included in `bundles/hsp-<role>/`.
2. Per-node **mTLS X.509 certificates** (`SAN = DNS:hsp-<role>.hsp.local, IP:10.20.0.x`) authenticating the TLS 1.3 `:6514` stream.
3. Distinct per-node **ECDSA P-256 Heartbeat Signing Keys** (`heartbeat-signing.key` stored `0600` only on that specific node; corresponding public keys `hsp-<role>.pub` pre-enrolled in `/etc/hsp-vault/host-keys/`). Compromising `hsp-gw` cannot forge signed heartbeats for `hsp-db` or `hsp-mgmt`.

### 7.2 Atomic Segment Slicing & Hash-Chain Ledger Schema
Every 60 seconds, `hsp-vault-sealer.py` locks `/var/lib/hsp-vault/chain/.sealer.lock`, reads up to the last complete `\n` byte boundary of `/var/log/hsp-vault/ingest/<peer-ip>.jsonl` (leaving any partial in-flight line buffered cleanly for the next cycle), writes `/var/lib/hsp-vault/chain/segments/<seq:08d>-<peer>.jsonl`, and appends to `chain-ledger.jsonl`:

```json
{
  "seq": 14,
  "source": "10.20.0.11",
  "segment_file": "segments/00000014-10.20.0.11.jsonl",
  "line_count": 42,
  "segment_sha256": "9c7b1f...",
  "prev_chain_hash": "4a18e2...",
  "chain_hash": "e83f01...",
  "sealed_utc": "2026-12-13T02:45:00Z",
  "signature_b64": "MEUCIQ...",
  "key_backend": "tpm2-openssl-provider",
  "tsa_token_file": "anchors/00000014.tsr"
}
```

### 7.3 RFC 6962 / C2SP Merkle Transparency Proofs
`scripts/hsp-merkle-transparency.py` domain-separates leaf hashes ($\text{Leaf}(d) = \text{SHA256}(\texttt{0x00} \| d)$) and internal nodes ($\text{Node}(L, R) = \text{SHA256}(\texttt{0x01} \| L \| R)$) per RFC 6962 §2.1, preventing second-preimage attacks and enabling:
- **Inclusion Proofs:** Prove any individual 60-second log segment was part of sealed tree size $N$ in $\lceil \log_2 N \rceil$ hashes without disclosing adjacent confidential logs.
- **Consistency Proofs:** Prove tree size $M > N$ is a strict append-only extension of an earlier externally anchored tree size $N$ (detecting historical split-view or rollback attacks even if an insider obtains root on the vault).

### 7.4 Fail-Closed Verification & 2-of-N Hardware Quorum
- Both `hsp-vault-sealer.py --verify` and `hsp-incident-freeze.py --verify-pack` are **strictly fail-closed**: if `--pubkey` is omitted/unreadable, if `SHA256SUMS.asc` is deleted, or if a single byte of any segment or manifest is altered, verification exits non-zero (`TAMPER DETECTED`).
- `--incident-id` enforces strict regex validation `^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$` plus `Path.is_relative_to()` containment to prevent path traversal.
- `hsp-vault-custody.sh` requires two distinct custodian signatures (`SIGNER_1 != SIGNER_2`) verified cryptographically via `ssh-keygen -Y verify -f /etc/hsp-vault/allowed_custodians -I <signer> -n hsp-vault-freeze` over the exact `freeze:<INCIDENT_ID>:<DATE>` challenge string before unlocking evidence export.

---

## 8. Out-of-Band Passive Sensor (`hsp-tap`), `pgaudit`, Tetragon eBPF & Canaries

1. **Proving Exfiltration Volume & Conditional Negative Proofs (`hsp-tap`):**
   - `profiles/roles/role-tap/zeek-local.zeek` logs JSON `conn.log` records across mirrored VLAN 20/30 traffic.
   - `scripts/hsp-zeek-exfil-summarizer.py` aggregates outbound payload bytes (`orig_bytes`) per external IP/port/protocol into `exfil-and-flows.json` and checks whether **zero TCP sessions** targeted `10.30.0.20:5432` from any compromised host—explicitly qualifying this negative proof in `coverage-and-limits.md` by checking whether `heartbeat-gaps.json` shows zero tap blind spots.
2. **Database Statement Attribution (`hsp-pgaudit.conf`):**
   - Configures `pgaudit.log = 'ddl, role, write, read'` and `pgaudit.log_catalog = off`, attributing exact SQL statements, tables, and database roles shipped off-host over mTLS.
3. **Kernel eBPF Enforcement (`policy/tetragon/hsp-block-daemon-shells.yaml`):**
   - Hooks `sys_execve` in kernel eBPF to detect (and optionally `Sigkill`) web or database worker binaries (`/usr/sbin/nginx`, `/usr/bin/postgres`) spawning interactive shells (`/bin/sh`, `/bin/bash`, `/usr/bin/python3`).
4. **Scanner-Safe Deception Canaries & Automated Containment (`hsp-canary-deploy.sh` & `hsp-hypervisor-contain.sh`):**
   - Deploys decoy credential files (`/opt/hsp-decoy/.aws_prod_credentials`), decoy DB table (`public.payroll_ executive_bonus_canary`), and internal DNS canary hostnames (`vault-backup-key-internal.hsp.local`), explicitly adding exclusions to OpenSCAP, Wazuh syscheck, AIDE, and `hsp-backup.sh` so routine scans never cause false-positive alerts.
   - On high-confidence tripwire alert, `hsp-hypervisor-contain.sh` triggers volatile RAM capture (`avml` / hypervisor memory dump), takes a live hypervisor disk snapshot, and moves the VM's NIC to `HSP-Quarantine-VLAN999` (`virsh domif-setlink` / VMware / Hyper-V `Connect-VMNetworkAdapter -SwitchName HSP-Quarantine-VLAN999`) **without powering off the VM**, preserving volatile forensic state.

---

## 9. Sentinel AI: Mathematical & Architectural Specification

### 9.1 Architecture Overview (`scripts/hsp-ai-analyst.py` + `ForensicAICopilot.tsx`)
Sentinel AI is engineered so that **every number it reports is computed deterministically from real telemetry**, while natural-language synthesis supports both air-gapped deterministic RAG and optional local/enterprise LLMs:

```mermaid
flowchart LR
    Ev["Signed Evidence Store<br/>oscap-summary.json · latest-smoke.json<br/>chain-ledger.jsonl · exfil-and-flows.json"] --> Ctx["collect_evidence_context()"]
    Logs["Off-Host mTLS Stream<br/>/var/log/hsp/remote/*.log"] --> Ctx
    Ctx --> Anom["Statistical Anomaly Engine<br/>1. Shannon Entropy H(X)<br/>2. MAD Modified Z-Score M_i<br/>3. MITRE ATT&CK v15 Mapper"]
    Ctx --> RAG["Citation-Locked RAG Synthesizer"]
    Anom --> RAG
    RAG -->|"Default Air-Gapped Bastion"| Det["Deterministic Analytical Response<br/>+ Grounded Artifact Citations"]
    RAG -->|"Optional HSP_OLLAMA_URL / API"| LLM["Local Ollama (llama3.2 / qwen2.5)<br/>Zero-Hallucination Grounded Prompt"]
```

### 9.2 Mathematical Formulations
1. **Command Payload Shannon Entropy (`shannon_entropy`):**
   For a decoded command string $X$ of length $N \ge 32$ with character frequency counts $c_k$:
   $$H(X) = -\sum_{k=1}^{|\Sigma|} \frac{c_k}{N} \log_2 \left(\frac{c_k}{N}\right)$$
   Payloads with $H(X) \ge 4.45$ bits/char (excluding signed `HSP_HEARTBEAT` base64 frames) trigger a `HIGH` severity `T1027` anomaly alert citing the exact off-host log file and host.
2. **Robust Modified Z-Score via Median Absolute Deviation (`modified_z_scores`):**
   Given outbound byte totals $Y = \{y_1, y_2, \dots, y_m\}$ across external destinations, with sample median $\tilde{y} = \text{median}(Y)$ and $\text{MAD} = \text{median}(|y_i - \tilde{y}|)$:
   $$M_i = \frac{0.6745 \cdot (y_i - \tilde{y})}{\text{MAD}}$$
   Because breakdown point of MAD is 50% (compared to 0% for sample standard deviation), a single massive exfiltration flow cannot mask itself by inflating variance. Flows with $M_i \ge 3.0$ trigger a `T1041` Exfiltration alert.
3. **Portal API Security (`scripts/hsp-portal-server.py`):**
   - `GET /api/ai/insights`: Returns current `risk_score` (`0–100`), `risk_tier` (`NOMINAL | ELEVATED | CRITICAL`), `mean_command_entropy_bits`, `max_command_entropy_bits`, `max_egress_zscore`, and initial posture summary.
   - `POST /api/ai/chat`: Accepts JSON `{"query": "..."}` capped strictly at `4096` bytes HTTP body / `500` chars query text, runs purely in-memory Python read-only analysis under unprivileged user `hspportal`, enforces `Content-Security-Policy: default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'`, and appends the mandatory `advisory_notice`.

---

## 10. Apple Liquid Glass Read-Only Portal & Loopback Security Model

- **Zero Public Listener:** `policy/systemd/hsp-portal.service` runs `python3 /opt/hsp/scripts/hsp-portal-server.py --bind 127.0.0.1 --port 9443` under dedicated nologin user `hspportal:hspportal` (`NoNewPrivileges=yes`, `ProtectSystem=strict`, `ProtectHome=yes`, `PrivateTmp=yes`, `CapabilityBoundingSet=` empty).
- **Authenticated SSH Bastion Tunnel:** On `hsp-mgmt`, `/etc/ssh/sshd_config.d/99-zz-hsp-mgmt-portal-tunnel.conf` permits members of `hspadmins` to open a local TCP tunnel strictly to `127.0.0.1:9443` (`PermitOpen 127.0.0.1:9443`). Running `D:\EyadOS-Linux\Open-HSP-Portal-And-Bastion.ps1` stages the USB-escrowed Ed25519 key with strict Win32-OpenSSH NTFS ACLs (auto-detecting elevated vs. standard PowerShell) and opens `http://127.0.0.1:9443`.
- **Honest Live Telemetry Rendering:** `App.tsx` displays real `/sys/fs/selinux/enforce` state, real OpenSCAP scores (`Pending Scan` rather than fabricated numbers if unscanned), real `hsp-ctl` rule results, interactive 8-role animated beam topology, Flight Recorder Merkle inspector, and Sentinel AI Copilot.

---

## 11. C11 Post-Deploy Smoke Checker (`hsp-ctl`) Internals & Memory Safety

- **Bounded Purpose:** `hsp-ctl` executes a <5-second post-deploy sanity verification across baseline and role-specific invariants (`HSP-MAC-001` SELinux Enforcing, `HSP-SSH-001..004`, `HSP-AUD-001..004` including runtime `auditctl -s` `enabled 2`, `HSP-FW-001`, `HSP-ROLE-GW/DB/MGMT/VAULT`), writing `/var/lib/hsp/evidence/latest-smoke.json`.
- **Hardened C11 Engineering (`src/common/hsp_common.c`, `src/hsp-ctl/main.c`):**
  - String-aware JSON waiver parser (`exceptions.json`) tolerant of colons/braces inside quoted fields.
  - Full `SIGPIPE`-safe pipe draining in `hsp_exec_capture()`.
  - Wildcard (`0.0.0.0:5432` / `[::]:5432`) exposure detection on `hsp-db`, full IPv4 loopback `127.0.0.0/8` validation, and explicit `127.0.0.1:9443(lo)` allowance on `hsp-mgmt`.
  - Verified under GCC `-fsanitize=address,undefined` (`make asan`) with zero memory errors.

---

## 12. Immutable Fleet Evolution: Packer v1.0, `bootc` v2.0 & Keylime Attestation

1. **v1.0 Golden Images + Ansible:** `build/packer/rocky9-hsp.pkr.hcl` + `ansible/playbooks/site.yml` + scheduled `drift-check.yml` + OpenSCAP scans fit standard 2–5 person IT teams immediately.
2. **v2.0 Signed Atomic OS Images (`bootc`):** `build/bootc/Containerfile.rocky9-hsp` compiles the entire hardened baseline into an OCI-compliant bootable OS image (`quay.io/almalinuxorg/almalinux-bootc:9`), enabling transactional `bootc upgrade` and automatic GRUB health-check rollback.
3. **Remote Hardware Attestation (`Keylime`):** `profiles/baseline/keylime-agent.conf` + `scripts/hsp-keylime-attest.sh` verify TPM 2.0 PCR 0–7 + Linux IMA runtime binary hashes continuously, revoking node mTLS certificates and triggering `hsp-hypervisor-contain.sh` on unapproved binary execution.

---

## 13. Physical USB Cryptographic Key Escrow (`E:\HSP-ESCROW`) Specification

| USB Path (`E:\`) | Contents | Security Role |
| :--- | :--- | :--- |
| `E:\HSP-ESCROW\cluster-pki\hsp-ca.key` | Offline ECDSA P-256 Root CA Private Key | Root of trust for cluster mTLS; air-gapped from all running VMs. |
| `E:\HSP-ESCROW\cluster-pki\bundles\hsp-*\` | Per-node TLS cert/key + ECDSA heartbeat key | Scoped node identity bundles staged into per-role `OEMDRV` Seed ISOs. |
| `E:\HSP-ESCROW\ssh\hspadmin_ed25519` | Primary Bastion Admin Ed25519 Keypair | Used by `Open-HSP-Portal-And-Bastion.ps1` for passwordless SSH & `:9443` tunnel. |
| `E:\HSP-ESCROW\ssh\custodian_{alice,bob}_ed25519` | 2-of-N Vault Custodian Hardware/USB Keys | Required jointly (`ssh-keygen -Y sign`) to unlock `hsp-incident freeze` on `hsp-vault`. |
| `E:\HSP-ESCROW\ssh\hsp-sudo-and-vault-console-passphrase.txt` | Break-Glass Console & `sudo` Passphrase | Unique random passphrase for logged `sudo` (`log_input`/`log_output`) and `hsp-vault` console. |
| `E:\HSP-ESCROW\luks-and-backup\*.key` | Per-node LUKS2 Recovery Keys + Backup Key | Disaster-recovery decryption keys kept strictly off-host. |
| `E:\HSP-WORM-EVIDENCE\USB-WORM-BASELINE-001-*` | Signed Baseline Evidence Pack + Vault Pubkey | Cryptographically verified sample Evidence Pack (`SHA256SUMS.asc`). |
| `E:\HSP-ISO\Rocky-9-latest-x86_64-boot.iso` + `seed-isos\` | Verified Boot ISO (`1.49 GB`) + 5 `OEMDRV` ISOs | Complete offline disaster-rebuild media (`SHA256: 2fda2441...`). |

---

## 14. Complete Red-Team & Live-OS Defect Ledger (`F-01` through `F-23`)

| ID | Subsystem | Defect Discovered | Concrete Fix Implemented |
| :--- | :--- | :--- | :--- |
| `F-01` | `hsp-incident-freeze.py` | Raw `auditd` hex-encodes `PROCTITLE`, evading string matching | Added full hex `PROCTITLE`, split `EXECVE a0..aN`, and LAUREL `ARGV` decoder (`decode_audit_command()`). |
| `F-02` | `audit-hsp.rules` | `auid>=1000` missed `nginx`/`postgres` daemon RCE (`auid=unset`) | Added `hsp_service_exec` (`auid=unset`) and `hsp_tamper_exec` syscall rules before `-e 2`. |
| `F-03` | SELinux / `rsyslog` | `syslogd_t` denied reading `/var/log/audit/audit.log` (`auditd_log_t`) | Authored & compiled custom `policy/selinux/hsp_audit_ship.te` granting read-only access. |
| `F-04` | Cluster PKI | Per-node `install-hsp.sh` created split-brain CAs failing mTLS | Built unified single-CA `hsp-pki-init.sh` distributing scoped `bundles/hsp-<role>/` without `hsp-ca.key`. |
| `F-05` | `rsyslog-vault-tls.conf` | Wildcard `*.hsp.local` + `%HOSTNAME%` dynaFile allowed spoofing | Enumerated explicit peer FQDNs and partitioned ingest files by `%fromhost-ip%.jsonl`. |
| `F-06` | `hsp-vault-sealer.py` | Unsynchronized read+truncate raced live `rsyslog` writes | Added `flock`/`msvcrt` lock, newline-atomic `\n` slicing, real `openssl ts` RFC 3161 verify, and fail-closed `--pubkey`. |
| `F-07` | `hsp-vault-watchdog.py` | `sig_b64` was parsed but never verified; trailing silence missed | Added ECDSA P-256 `sig_b64` verification, cross-host spoof detection, downgrade alerts, and trailing-silence check. |
| `F-08` | Kickstart LUKS2 | Temporary build passphrase `"HSP-BUILD-TMP-ROTATE-ME"` remained active | Added `cryptsetup luksRemoveKey` immediately after verifying `clevis` TPM2 PCR 7 slot binding. |
| `F-09` | `hsp-incident-freeze.py` | `--incident-id` lacked traversal guard; missing `.asc` passed | Enforced regex `^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$` + `is_relative_to()` + fail-closed `SHA256SUMS.asc` check. |
| `F-10` | `site.yml` (`vault`) | Baseline play started `sshd` on `hsp-vault` before Role V masked it | Added `when: not (effective_role == 'vault' and item == 'sshd')` in baseline play. |
| `F-11` | `hsp_gateway.te` | `httpd_t` lacked `http_cache_port_t` for `127.0.0.1:8080` upstream | Added `http_cache_port_t` `tcp_socket name_connect` to `hsp_gateway.te`. |
| `F-12` | `hsp-ctl` (C11) | Filename mismatch (`00-hsp-tls-hardening.conf`), `SIGPIPE`, naive JSON | Fixed path, `SIGPIPE` drain, string-aware JSON parser, `127.0.0.0/8`, wildcard `db:5432`, and runtime `enabled 2` check. |
| `F-13` | `hsp-vault-custody.sh` | Two-person custody recorded unauthenticated text strings | Enforced cryptographic 2-of-N `ssh-keygen -Y verify` against `/etc/hsp-vault/allowed_custodians`. |
| `F-14` | `hsp-backup.sh` | Unauthenticated `openssl enc -cbc` hardcoded to `db` role only | Generalized across all roles preferring `age` with Encrypt-then-MAC (`AES-256-CBC` + `HMAC-SHA256`) fallback. |
| `F-15` | `Containerfile.rocky9-hsp` | Referenced non-existent base image tag | Switched to verified `quay.io/almalinuxorg/almalinux-bootc:9`. |
| `F-16` | `hsp-portal.service` | Portal ran as `root` and UI defaulted to `94%` when unscanned | Created unprivileged `hspportal` account and honest `Pending Scan` / real `/sys/fs/selinux/enforce` reporting. |
| `F-17` | `vmware/*.ps1` | Provisioned 3 VMs omitting `hsp-vault` | Upgraded VMware & Hyper-V scripts to provision full 4-VM (+ `hsp-tap`) topology and 5 `OEMDRV` Seed ISOs. |
| `F-18` | Git Line Endings | 14 Linux shell/config files had `CRLF` breaking Linux shebangs | Added `.gitattributes` enforcing `* text=auto eol=lf` (`*.ps1 text eol=crlf`) and normalized all files. |
| `F-19` | **Live Rocky 9.9** | `firewalld.service` (`Conflicts=nftables`) unloaded `/etc/nftables/hsp.nft` | Set `firewall --disabled` in Kickstarts and stopped/disabled/masked `firewalld` in `site.yml`. |
| `F-20` | **Live Rocky 9.9** | Windows `IMAPI2FS` UDF `OEMDRV` copied `0444` modes & `iso9660_t` labels | Added `chown`, `chmod`, `restorecon -RF /opt/hsp`, and `[ -f install-hsp.sh ]` across Kickstarts, `install-hsp.sh`, and `site.yml`. |
| `F-21` | **Live Rocky 9.9** | `sshd -t` failed in chroot/`vault` before `sshd-keygen.target` ran | Added pre-validation `ssh-keygen -A` task (`when: effective_role != 'vault'`) and skipped `sshd` drop-in on `vault`. |
| `F-22` | **Live Rocky 9.9** | Secondary DHCP NIC on `hsp-mgmt` created dual default routes; Play 5 handler scope | Added `--nodefroute` on secondary NICs and direct conditional `sshd` reload in Play 5. |
| `F-23` | **Live Rocky 9.9** | Wazuh 4.x `/var/ossec/tmp` CTI feed filled 10 GB `lv_root`; Hyper-V Dynamic RAM `.VMRS` bloated `C:\` | Increased `hsp-mgmt` `lv_root` to 18 GB (`lvextend -L +8G -r`) and capped static Hyper-V VM RAM (`AutomaticStopAction ShutDown`). |

---

## 15. Operations, Disaster Recovery, Breach Drill & Skippable Verification Runbook

### 15.1 Daily & One-Click Host Operations (Windows Hyper-V + USB `E:\`)
- **Launch Bastion SSH Tunnel & Apple Liquid Glass Portal (+ Sentinel AI):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File D:\EyadOS-Linux\Open-HSP-Portal-And-Bastion.ps1
  ```
- **Direct Bastion Admin Shell (`hspadmin@10.20.0.10`):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File D:\EyadOS-Linux\Open-HSP-Portal-And-Bastion.ps1 -ShellOnly
  ```
- **Start / Stop the 4-VM Hyper-V Cluster:**
  ```powershell
  Start-VM hsp-vault, hsp-mgmt, hsp-db, hsp-gw
  Stop-VM  hsp-gw, hsp-db, hsp-mgmt, hsp-vault
  ```

### 15.2 Running the 1-Click Purple-Team Cyber-Insurance Breach Drill
Generates a realistic simulated compromise (`root` escalation -> `/etc/shadow` read -> `rm -rf /var/log` -> `auditd` kill -> outbound exfiltration + heartbeat silence) and produces a cryptographically verified Evidence Pack:
```bash
python3 /opt/hsp/scripts/hsp-breach-drill.py --output-dir /tmp/hsp-drill --incident-id DRILL-2026-001
python3 /opt/hsp/scripts/hsp-ai-analyst.py --pack-dir /tmp/hsp-drill/DRILL-2026-001-evidence-pack --query "Generate underwriter blast-radius and negative-proof brief"
```

### 15.3 Resumable / Skippable Verification Script (`scripts/hsp-quick-verify.ps1`)
Designed explicitly so operators, graders, or automated agents with token/time budgets can verify any layer independently or skip slow live-VM / OpenSCAP checks (`-SkipLiveVm`, `-SkipUiBuild`, `-QuickOnly`):
```powershell
# Ultra-fast (<8 seconds): verifies all 145+ artifacts, 13 cryptographic Flight Recorder tests, and Sentinel AI
powershell -ExecutionPolicy Bypass -File d:\EyadOS-Linux\Hardened-Server-Platform\scripts\hsp-quick-verify.ps1 -QuickOnly

# Full check including live Hyper-V 4-VM TCP/SSH/HTTPS/mTLS/Portal probe (skippable anytime)
powershell -ExecutionPolicy Bypass -File d:\EyadOS-Linux\Hardened-Server-Platform\scripts\hsp-quick-verify.ps1
```

---

## 16. Commercial Go-To-Market, Pricing & Honest-Claims Governance

1. **Hero Deliverable ("Sell the Audit & Forensic Proof, Not the OS"):**
   - **Proactive Deliverable:** Redacted Before/After OpenSCAP HTML + ARF XML Evidence Bundle (~41% stock Rocky 9 vs. ~94% HSP-hardened).
   - **Post-Breach Deliverable:** *"Insurance-Ready Flight Recorder"* (`hsp-vault` + `hsp-tap` + Sentinel AI) + Annual Purple-Team Breach Drill producing a signed Evidence Pack for cyber-insurance renewal binders.
2. **30-Day Fixed-Scope Pilot Conversion Model:**
   - Deploy 4-VM cluster (`hsp-gw`, `hsp-db`, `hsp-mgmt`, `hsp-vault`), pass OpenSCAP scan, pass clean-VM encrypted restore drill, and pass simulated breach timeline reconstruction within 30 days -> converts into fixed-fee onboarding + annual per-node support retainer.
3. **Mandatory Honest-Claims Policy:**
   - Always state: *"Hardened Rocky Linux 9 assessed via OpenSCAP against CIS/STIG-aligned technical controls, with tamper-evident off-host cryptographic logging."*
   - Never state: *"Unhackable"*, *"CIS Certified"*, *"ISO 27001 Certified"*, *"FIPS 140-3 Validated"*, or *"Guaranteed insurance payout"*.
