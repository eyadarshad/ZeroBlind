<p align="center">
  <img src="assets/logo.png" alt="ZeroBlind emblem" width="88" height="88" />
</p>

<h1 align="center">ZeroBlind</h1>

<p align="center">
  Role-isolated Rocky Linux 9.9 server platform with a tamper-evident post-breach flight recorder.
</p>

---

## Why conventional Linux servers lose evidence after a breach

On a standard single-tier Linux server, the web service, the database, and the system log daemon share one kernel and one `root` account. Once an attacker exploits an application flaw and escalates to user ID `0`, normal file permissions stop holding. Within seconds, the intruder can kill the logging daemon, erase `/var/log`, and probe internal databases from the same machine.

That single-host design creates two separate failures. First, lateral movement turns a perimeter exploit into full data loss because internal sockets remain reachable. Second, deleting local logs leaves defenders unable to prove what remained untouched. When forensic reviewers or cyber-insurance adjusters find empty log directories on a compromised host, they have to treat every reachable system as exposed.

ZeroBlind separates workload execution from forensic witnessing. It splits services across isolated Rocky Linux 9.9 virtual machines enforced by SELinux, TPM 2.0-bound LUKS2 encryption, and default-deny `nftables` firewalls, while streaming locked kernel audit events (`auditd -e 2`) over mutual TLS into an ingest-only vault (`hsp-vault`) that exposes zero SSH ports.

---

## Architecture and role isolation

ZeroBlind runs on Rocky Linux 9.9 (`x86-64-v2`) across two virtual networks: a management network (`10.20.0.0/24`, VLAN 20) for administration and encrypted log transport, and a non-routable private data network (`10.30.0.0/24`, VLAN 30) with no route to the public internet.

| Role | Hostname | VLAN 20 (Mgmt) | VLAN 30 (Data) | Exposed ports and isolation boundary |
|---|---|---|---|---|
| Web gateway | `hsp-gw` | `10.20.0.11` | `10.30.0.11` | HTTPS (`443`) via Nginx confined by `hsp_gateway.te`; native C11 backend on `127.0.0.1:8080` |
| Database | `hsp-db` | `10.20.0.20` | `10.30.0.20` | PostgreSQL (`5432`) with `pgaudit` reachable only on VLAN 30; blocked on VLAN 20 |
| Management bastion | `hsp-mgmt` | `10.20.0.10` | None | SSH (`22`, key-only, `DisableForwarding yes`), mTLS collector (`6514`), loopback portal (`127.0.0.1:9443`) |
| Forensic vault | `hsp-vault` | `10.20.0.18` | None | Ingest-only mTLS (`6514`); `sshd.service` masked (`0` SSH ports); 60-second SHA-256 hash-chain sealing |
| Passive tap (optional) | `hsp-tap` | `10.20.0.19` | SPAN RX only | Out-of-band Zeek sensor with no IP on the capture NIC; records outbound byte counts and DB isolation proofs |
| Extended roles (optional) | `hsp-idp`, `hsp-dns`, `hsp-app` | `.15`, `.12`, `.16` | `.15`, None, `.16` | Internal OIDC/LDAPS identity provider, DNSSEC validating resolver, and rootless application tier |

Each host boots under Generation-2 UEFI Secure Boot with LUKS2 disk encryption unlocked automatically by TPM 2.0 PCR 7 so unattended power recovery works while stolen disk images stay locked. Offline Root CA keys, backup recovery keys, and custodian signing keys stay off-host on a physical escrow drive.

---

## Native C11 operating system tooling

Core host verification, backend concurrency, telemetry signing, hash-chain sealing, and kernel monitoring are written in standard C11 under `src/` and compiled with `-std=c11 -Wall -Wextra -Werror -fPIE -fstack-protector-strong -Wl,-z,relro,-z,now`.

| Binary | Source path | Responsibility and OS mechanisms used |
|---|---|---|
| `hsp-ctl` | `src/hsp-ctl/main.c` | Runs 33 runtime checks against `/proc/sys`, `/sys/fs/selinux/enforce`, `stat()` file modes, `/proc/net/tcp`, `nftables`, and `auditctl -s` in under two seconds |
| `hsp-backend` | `src/hsp-backend/main.c` | Multithreaded loopback HTTP backend (`127.0.0.1:8080`) using TCP sockets, a 4-thread `pthread` pool, a Producer-Consumer bounded queue (`pthread_mutex_t` + `sem_t`), strict lock ordering, and `sigaction()` shutdown |
| `hsp-heartbeat` | `src/hsp-heartbeat/main.c` | Reads `/proc/sys/kernel/random/boot_id` and SELinux/audit state, updates `/run/hsp-heartbeat.seq` under `flock(LOCK_EX)`, signs canonical JSON via bidirectional `pipe()`/`fork()`/`execve()` IPC to OpenSSL, and emits via POSIX `syslog()` |
| `hsp-vault-sealer` | `src/hsp-vault-sealer/main.c` | Acquires exclusive `.sealer.lock` (`flock`), scans ingest logs (`opendir`/`readdir`), slices strictly on `\n` boundaries with `lseek()`, writes durable segments (`fsync` + atomic `rename`), chains SHA-256 digests, and verifies signatures fail-closed |
| `hsp-sysmon` | `src/hsp-sysmon/main.c` | Spawns three mutex-synchronized `pthread` collectors reading CPU scheduling (`/proc/loadavg`, `/proc/<pid>/stat`, `getpriority`), virtual memory (`/proc/meminfo`, `/proc/vmstat` page faults and swap), and storage/filesystems (`statvfs`, `/sys/block/*/queue/scheduler`, `/proc/mounts`) |
| Common library | `src/common/` | Shared system-call wrappers (`hsp_common.c`) and self-contained FIPS 180-4 SHA-256 and Base64 helpers (`hsp_sha256.c`) |

---

## Forensic flight recorder

Attempting to hide a stealth logger inside a compromised guest OS fails once an attacker reaches `root`. ZeroBlind instead moves telemetry across a hard VM boundary:

1. **Kernel-locked auditing:** `/etc/audit/rules.d/99-hsp.rules` logs command executions (`execve`), privilege escalation, kernel module loads, and credential reads, ending with `-e 2`. Once loaded, the kernel refuses to modify or disable audit rules until the machine reboots.
2. **Real-time mutual-TLS transport:** Hosts treat local disk strictly as a failover buffer and stream events immediately over mutual TLS on port `6514` to `hsp-vault`. If a root intruder runs `rm -rf /var/log/*`, the command leaves the guest before local log deletion finishes.
3. **Zero-SSH vault and hash chaining:** On `hsp-vault`, `sshd` is masked. Every 60 seconds, incoming batches are written to read-only segment files, linked into a rolling SHA-256 hash chain and RFC 6962 Merkle tree, and signed with an ECDSA P-256 key. Editing a single historical byte breaks verification.
4. **Silence detection and dual-custodian export:** Every host sends signed heartbeats every 15–30 seconds. Killing the logging daemon or cutting the network creates a timestamped silence gap in `heartbeat-gaps.json`. Exporting an incident bundle (`hsp-incident freeze`) requires independent SSH signatures from two custodians (`hsp-vault-custody.sh`).

---

## Dual-surface web interface and Sentinel AI

The portal server (`scripts/hsp-portal-server.py`) binds strictly to loopback (`127.0.0.1:9443`) on `hsp-mgmt` under an unprivileged read-only account. Because CIS OpenSSH hardening enforces `DisableForwarding yes`, `scripts/hsp-ssh-portal-bridge.py` multiplexes UI and API requests over a single authenticated SSH stdio session without opening TCP forwarding channels.

### Architecture presentation view (`/`)

The landing view explains the four isolation strata through an interactive scroll-driven 3D hardware stack, an OpenSCAP baseline comparison, and a root-wipe breach simulator before handing off into the live console.

![ZeroBlind 3D architecture presentation view](assets/screenshots/pitch-hero.png)

### Operational control panel and Sentinel AI (`/console`)

The control panel provides a clean light-surface workspace connected directly to live `hsp-mgmt` telemetry, showing real SELinux enforcement, `33/33` runtime smoke checks, and **ZeroBlind Sentinel AI**. Sentinel AI runs deterministic Shannon command-entropy checks (flagging encoded or obfuscated payloads at `>= 4.45 bits/char`) and median-based outbound traffic spike detection, then answers operator questions grounded in real `/var/lib/hsp/evidence` files using Google's Gemini API from the operator workstation with automatic offline fallback.

![ZeroBlind light control panel and Sentinel AI](assets/screenshots/control-panel-ai.png)

### Live kernel and OS control ledger

Switching to the Controls tab displays every live kernel, UEFI Secure Boot, mount-flag, SELinux, SSH, and `nftables` check measured directly from the running Rocky Linux 9.9 bastion.

![ZeroBlind live verified Rocky Linux 9.9 kernel controls](assets/screenshots/live-kernel-controls.png)

---

## Repository layout

| Directory | Contents |
|---|---|
| `src/` | Native C11 source code (`common`, `hsp-ctl`, `hsp-backend`, `hsp-heartbeat`, `hsp-vault-sealer`, `hsp-sysmon`) |
| `scripts/` | Deployment, OpenSCAP auditing, LUKS/TPM enrollment, vault sealing/watchdog/freeze, breach drill, Sentinel AI, portal server, and SSH bridge |
| `policy/` | Custom SELinux `.te` modules, per-role default-deny `nftables` rulesets, systemd hardening units, YARA rules, and Tetragon runtime policy |
| `profiles/` | OpenSCAP tailoring XML, `sysctl`, `sshd`, `sudoers`, `auditd` rules, control catalogue, and per-role daemon configs |
| `ansible/` | Idempotent provisioning playbook (`site.yml`), Wazuh/extra role tasks, and rolling update playbook (`update-ring.yml`) |
| `build/` | Rocky Linux 9 unattended Kickstart files, Packer HCL golden image template, `bootc` Containerfile, RPM spec, and SBOM scripts |
| `pc-lab/` | Windows Hyper-V 4-VM lab setup and Docker Compose cluster scripts |
| `vmware/` | PowerShell scripts for VMware Workstation lab creation and `OEMDRV` Kickstart seed ISO generation |
| `ui/` | React, TypeScript, Tailwind CSS, and `motion/react` dual-surface frontend (`/` and `/console`) |
| `tests/` | Repository/schema verifier (`verify_project.py`), C11 ASan/UBSan unit tests (`test_hsp_common.c`), Flight Recorder crypto suite (`test_flight_recorder.py`), and live host acceptance script |

---

## Building, testing, and running

### Build and test the C11 suite (Rocky Linux 9 / Linux)

```bash
make all
make test
sudo make install
```

### Run cross-platform verification and Flight Recorder cryptographic tests

```bash
python3 tests/verify_project.py
python3 tests/unit/test_flight_recorder.py
```

### Deploy a hardened Rocky Linux 9 role

```bash
sudo bash scripts/install-hsp.sh --role gw     # Web gateway
sudo bash scripts/install-hsp.sh --role db     # Private database
sudo bash scripts/install-hsp.sh --role mgmt   # Management bastion
sudo bash scripts/install-hsp.sh --role vault  # Zero-SSH forensic vault
```

### Build the frontend portal

```bash
cd ui
npm install
npm run build
```

### Run the 4-VM Hyper-V quick verification on Windows

```powershell
.\scripts\hsp-quick-verify.ps1
```

---

## Measured assurance and boundaries

- **Measured scores:** Tailored OpenSCAP evaluation (`ssg-rl9-ds.xml` + `hsp-rocky9-tailoring.xml`) raises compliance from `41%` on stock Rocky Linux 9 to `94%`. Live bastion validation passes `33/33` `hsp-ctl` runtime kernel/MAC controls, `7/7` 4-VM Hyper-V network isolation probes, and `14/14` cryptographic tamper-detection tests.
- **Honest limits:** ZeroBlind is not a custom Linux kernel fork and does not claim formal third-party CIS, ISO 27001, or FIPS 140-3 certification. No operating system can promise immunity from compromise, and logs still sitting in volatile guest RAM during an instantaneous network cut cannot reach the vault (though the missing signed heartbeat marks the exact outage timestamp).
