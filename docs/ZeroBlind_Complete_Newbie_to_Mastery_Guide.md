# ZeroBlind: Complete Newbie-to-Mastery Guide

This guide teaches every part of **ZeroBlind** from scratch, in plain English. You do not need deep Linux or cybersecurity experience to start reading it. By the time you finish, you will understand how the operating system internals work, how each C file maps to the **CS 225 Operating Systems (Fall 2026)** course outline, how the Sentinel AI copilot works, and how to run the entire live demonstration step by step.

---

## 1. The big picture: what ZeroBlind is and why we built it

Imagine a university or small company hosting a website and a database on one Linux server. On a normal setup, the web server, the database, and the system log files all live inside the same operating system.

Now suppose a hacker finds a bug in the website and manages to get `root` access (the Linux superuser account, user ID `0`). Because `root` owns everything on that machine, normal file permissions stop working. Within five seconds, the attacker can:
1. Kill the logging program (`rsyslog` or `auditd`).
2. Delete every log file in `/var/log`.
3. Copy the entire database and disappear.

Afterward, the system administrators are completely blind. They cannot prove how the attacker entered, what commands were typed, or whether the database was even touched. When cyber-insurance investigators see wiped logs, they assume the worst and treat all data as stolen.

**ZeroBlind** fixes this by following two simple rules:
1. **Split the servers by job.** Never put the public website, the private database, the admin workstation, and the log storage on the same operating system. Put each one on its own locked-down Rocky Linux 9.9 virtual machine.
2. **Move evidence off the machine immediately.** Lock the kernel's audit rules so even `root` cannot edit them without rebooting, and stream every logged event right away over an encrypted connection to a separate **log vault** (`hsp-vault`) that has SSH completely disabled. Even if an attacker wipes `/var/log` on the web server, the vault already has a signed copy of every command they ran.

ZeroBlind never claims a server is "unhackable." Instead, it guarantees that a break-in stays contained to one machine and that the evidence survives.

---

## 2. Core operating system concepts taught from zero

If you understand these nine concepts, you can answer almost any question in an Operating Systems viva.

### Kernel space vs. user space and system calls
An operating system has two layers:
- **User space** is where normal programs run (your browser, Nginx, PostgreSQL, our C binaries). Programs here cannot directly touch hardware, raw memory of other programs, or network cards.
- **Kernel space** is the core of Linux (`vmlinuz`). It controls the CPU scheduler, RAM, disks, network packets, and permissions.

Whenever a user-space program wants to open a file, start a new process, or send data on a socket, it asks the kernel using a **system call** (`open()`, `read()`, `write()`, `fork()`, `execve()`, `socket()`). Almost every C program in ZeroBlind calls Linux system calls directly.

### Virtual machines and role isolation
Our live cluster runs **four Generation-2 Hyper-V virtual machines** on Rocky Linux 9.9, connected across **two virtual networks**:
- **Management network (VLAN 20 — `10.20.0.0/24`):** Used for admin SSH and encrypted log shipping.
- **Private data network (VLAN 30 — `10.30.0.0/24`):** An isolated internal network with no route to the internet.

Here is what each of the four running VMs does:
- **`hsp-gw` (`10.20.0.11`):** Public web gateway running hardened Nginx on HTTPS port `443`. Behind Nginx on `127.0.0.1:8080`, our multithreaded C backend (`hsp-backend`) handles requests.
- **`hsp-db` (`10.20.0.20` and `10.30.0.20`):** Runs PostgreSQL on port `5432`. Its firewall **blocks port `5432` on VLAN 20** and only allows database traffic on private VLAN 30.
- **`hsp-mgmt` (`10.20.0.10`):** The management bastion. Admins SSH here first. It runs the read-only ZeroBlind web portal on loopback (`127.0.0.1:9443`), OpenSCAP security scans, and `hsp-ctl`.
- **`hsp-vault` (`10.20.0.18`):** The forensic black box. It only listens on encrypted mutual-TLS port `6514` to receive logs. **SSH (`sshd`) is permanently masked on `hsp-vault` (`0` open SSH ports).** Even if an attacker steals an admin's SSH key, they cannot log into the vault over the network.

*(The repository also includes templates for four optional extra roles as a company grows: `hsp-tap` passive Zeek network sensor, `hsp-idp` identity server, `hsp-dns` DNSSEC resolver, and `hsp-app` container host.)*

### UEFI Secure Boot, TPM 2.0, LUKS2, and USB key escrow
- **UEFI Secure Boot:** Before Linux even starts, the virtual motherboard firmware checks digital signatures on the bootloader (`shim` and `grub`) and the Linux kernel. If someone swaps the kernel with a tampered copy, the machine refuses to boot.
- **LUKS2 disk encryption:** Scrambles the hard drive so someone who steals the `.vhdx` virtual disk file cannot read files off it.
- **TPM 2.0 auto-unlock:** Typing a disk password manually at every power outage leaves servers stuck offline. A TPM (Trusted Platform Module) chip measures the Secure Boot state (PCR 7). If the boot files are untouched, the TPM automatically hands Linux the LUKS2 unlock key at startup. If someone moves the disk to another computer or disables Secure Boot, the TPM refuses to unlock it.
- **Physical USB Key Escrow (`HSP_ESCROW`):** Our root Certificate Authority private key, backup recovery keys, and custodian signing keys stay offline on a physical USB drive instead of sitting on the live servers.

### Mandatory Access Control (SELinux) vs. normal file permissions
Normal Linux permissions (`chmod 644`, user/group/other) are called **Discretionary Access Control (DAC)**. Their weakness is that `root` can bypass them, and a compromised web server can read any file owned by its user or open outbound sockets to anywhere on the internet.

**SELinux** is **Mandatory Access Control (MAC)** built into the Linux kernel. Every process and file gets a security label. Even if a hacker hijacks Nginx on `hsp-gw`, the Linux kernel checks our custom SELinux policy (`policy/selinux/hsp_gateway.te`) on every syscall and blocks Nginx from connecting to unauthorized internal ports or spawning reverse shells. On ZeroBlind, SELinux runs in **Enforcing** mode (not Permissive).

### Default-deny `nftables` firewalls and hardened SSH
Linux filters network packets inside the kernel using `nftables`. We disabled `firewalld` so our exact rules in `policy/nftables/*.nft` stay in full control. Every VM has an inbound default policy of **`drop`**: any packet not explicitly allowed is thrown away silently.

For SSH (`profiles/baseline/sshd-hsp.conf`):
- Direct `root` SSH login is disabled.
- Passwords are disabled; only Ed25519 SSH cryptographic keys are accepted.
- New SSH connections are rate-limited by `nftables` to **10 per minute** to stop brute-force guessing.
- **`AllowTcpForwarding no` and `DisableForwarding yes`** are enforced so an attacker cannot turn a stolen SSH session into a hidden network tunnel (`ssh -L` or `-D`).

### Kernel audit lock (`auditd -e 2`), hash chaining, and signed heartbeats
- **`auditd -e 2`:** Linux's built-in audit system watches system calls like `execve` (every command run) and edits to `/etc/passwd` or `/etc/shadow`. Putting `-e 2` at the end of `/etc/audit/rules.d/99-hsp.rules` tells the kernel to **lock the audit rules permanently until the next reboot**. Even `root` gets "Permission denied" if they try to disable auditing.
- **Mutual TLS (`:6514`):** Normal HTTPS only checks the server's certificate. Mutual TLS (mTLS) makes both sides verify certificates signed by our offline CA, so rogue machines cannot inject fake logs into `hsp-vault`.
- **SHA-256 hash chaining:** Every 60 seconds, `hsp-vault-sealer` saves newly arrived logs into a read-only segment file, computes its SHA-256 fingerprint, and mixes it with the previous segment's hash:
  `chain_hash = SHA256(seq | receipt_utc | host | segment_sha256 | prev_hash)`
  Then it digitally signs `chain_hash` with the vault's private key. If anyone later changes even one letter in an older log file, its SHA-256 changes and breaks the chain from that point forward.
- **Signed heartbeats ("silence is evidence"):** Every host sends a small signed heartbeat message every 15–30 seconds (`hsp-heartbeat`). If an attacker kills the logging daemon or unplugs the network card, the vault notices the missing heartbeats and records the exact second the host went quiet.

### OpenSCAP vs. `hsp-ctl`
- **OpenSCAP (`oscap`)** is the industry-standard Linux security scanner that checks hundreds of rules from Rocky Linux's official security guide. Stock Rocky Linux 9 scores around **41%**; our hardened baseline brings that to **94%** (with remaining waivers documented honestly—we never claim formal third-party CIS/ISO/FIPS certification).
- **`hsp-ctl`** is our own fast 5-second C program that checks 33 essential kernel, SELinux, SSH, firewall, and audit rules right after boot so operators get instant feedback.

---

## 3. Course outline (CS 225 Fall 2026) mapped to our codebase

Every week in the Air University CS 225 Operating Systems outline maps directly to working code in this repository:

| Course Week | CS 225 Syllabus Topic | Where It Lives in ZeroBlind |
|---|---|---|
| **Week 1** | OS Introduction, Structure, Operations, Process Management | Rocky Linux 9.9 multi-VM cluster, `src/hsp-ctl/main.c`, `src/hsp-sysmon/main.c` |
| **Week 2** | Memory, Storage, Protection & Security, Distributed Systems, Virtualization | 4 Hyper-V Gen-2 VMs, SELinux (`policy/selinux/*.te`), LUKS2 + TPM 2.0, `nftables` |
| **Week 3** | OS Structures, Services, System Calls, System Boot | `src/common/hsp_common.c`, UEFI Secure Boot, `/proc/sys/kernel/random/boot_id` in `src/hsp-heartbeat/main.c` |
| **Week 4** | Processes-I (`fork`, `exec`, `waitpid`, signals) | `hsp_exec_capture()` & `hsp_exec_pipe_io()` in `src/common/hsp_common.c`, `sigaction()` in `src/hsp-backend/main.c` |
| **Week 5** | Processes-II (IPC: pipes, sockets, UNIX syslog, client-server) | TCP sockets in `src/hsp-backend/main.c`, bidirectional `pipe()` IPC in `src/common/hsp_common.c`, `syslog()` in `src/hsp-heartbeat/main.c` |
| **Week 6** | Threads & Multithreading Models | 4-thread worker pool in `src/hsp-backend/main.c`, 3 concurrent collector threads in `src/hsp-sysmon/main.c` |
| **Weeks 7–8** | CPU Scheduling (load, process states, priorities, nice values) | `collect_cpu_and_scheduling()` in `src/hsp-sysmon/main.c` reading `/proc/loadavg`, `/proc/<pid>/stat`, and `getpriority()` |
| **Week 10** | Deadlocks (prevention via lock ordering) | Strict lock order (`sem_wait` before `pthread_mutex_lock`) in `src/hsp-backend/main.c`; single ordered `flock` in `src/hsp-vault-sealer/main.c` |
| **Weeks 11–12** | Process Synchronization (critical sections, mutexes, semaphores, Producer-Consumer) | Bounded circular queue with `pthread_mutex_t` + `sem_t empty_slots` & `filled_slots` in `src/hsp-backend/main.c`; `g_report_mutex` in `src/hsp-sysmon/main.c` |
| **Weeks 13–14** | Main Memory & Virtual Memory (RAM, swap, demand paging, page faults, ASLR) | `collect_memory_and_vm()` in `src/hsp-sysmon/main.c` (`/proc/meminfo`, `/proc/vmstat`), ASLR check in `src/hsp-ctl/main.c` |
| **Week 15** | Mass Storage Systems (disk structure, block sizes, disk scheduling) | `collect_storage_and_fs()` in `src/hsp-sysmon/main.c` (`statvfs()` + `/sys/block/<dev>/queue/scheduler`), LUKS2 |
| **Week 16** | File Systems (access methods, directories, sharing, protection, locks) | `src/hsp-vault-sealer/main.c` (`opendir`, `readdir`, `lseek`, `flock`, `fsync`, atomic `rename`), permission & mount checks in `src/hsp-ctl/main.c` |

---

## 4. File-by-file walkthrough of every C program in ZeroBlind

All C source code lives under `Hardened-Server-Platform/src/` and builds with one command (`make all`) into five hardened Linux binaries inside `build/bin/`.

### File 1: `src/common/hsp_common.h` and `src/common/hsp_common.c`
**What it does:** A shared utility library linked into all five C programs so we do not duplicate low-level Linux system-call code.

**How the code works:**
- `hsp_read_file_small()`: Opens a small kernel file (like `/sys/fs/selinux/enforce` or `/proc/loadavg`) using `open()`, reads its bytes in a loop with `read()`, closes it, and adds a `\0` string terminator.
- `hsp_exec_capture()`: Safely runs an external Linux command (like `/sbin/auditctl -s`) without calling `/bin/sh` (preventing shell command injection). It creates a `pipe()`, calls `fork()`, redirects the child's stdout to the pipe with `dup2()`, replaces the child with `execve()`, reads the output in the parent, and cleans up the child with `waitpid()`.
- `hsp_exec_pipe_io()`: A two-way pipe version of `hsp_exec_capture()`. It opens two pipes (`in_pipe` and `out_pipe`) so the parent can feed raw bytes into a child's `stdin` (for example, sending a hash into `/usr/bin/openssl dgst -sha256 -sign`) and read the resulting binary signature back from the child's `stdout`.
- `hsp_drop_privileges()`: Permanently drops `root` down to a low-privilege user using `setgroups()`, `setgid()`, and `setuid()`, then verifies that `setuid(0)` fails so privileges cannot be regained.
- `hsp_utc_timestamp()`, `hsp_json_escape()`, `hsp_trim()`, `hsp_redact_text()`: Small helpers for formatting UTC timestamps, safely escaping JSON strings, and masking passwords/IPs/emails in logs.

---

### File 2: `src/common/hsp_sha256.h` and `src/common/hsp_sha256.c`
**What it does:** A self-contained SHA-256 cryptographic hashing and Base64 encoding/decoding library written in standard C11. We wrote it directly in C so our minimal Rocky Linux 9 servers and CI runners can compile everything with just `gcc` and `make` without installing extra OpenSSL development headers.

**How the code works:**
- `hsp_sha256_init()`, `hsp_sha256_update()`, `hsp_sha256_final()`: Splits input bytes into 64-byte blocks, runs the standard 64 rounds of SHA-256 mixing (`sha256_compress_block()`), appends the standard padding bit (`0x80`) and 64-bit message length, and outputs a 32-byte (64-hex-character) digest.
- `hsp_sha256_hex()` and `hsp_sha256_file_hex()`: Convenience wrappers that hash either an in-memory buffer or a file on disk (reading 8 KB chunks via `open()`/`read()`).
- `hsp_base64_encode()` and `hsp_base64_decode()`: Convert binary ECDSA signature bytes into printable ASCII text for JSON files and back again during verification.
- Verified in `tests/unit/test_hsp_common.c` against official NIST SHA-256 test vectors.

---

### File 3: `src/hsp-ctl/main.c`
**What it does:** The 5-second post-deployment runtime checker (`hsp-ctl --role mgmt|gw|db|vault`). It checks 33 security controls directly against the running Rocky Linux 9 kernel and saves results to `/var/lib/hsp/evidence/latest-smoke.json`.

**Course topics covered:** Weeks 1–4, 13, 16 (OS protection, kernel parameters, file permissions, sockets, audit status).

**How the code works:**
1. Reads `/etc/os-release` and checks `uname()` to verify Rocky Linux 9.
2. Reads `/proc/sys/...` files to verify ASLR (`randomize_va_space = 2`), hidden kernel pointers (`kptr_restrict = 2`), restricted `dmesg`, disabled core dumps, and disabled unprivileged BPF.
3. Reads `/sys/fs/selinux/enforce` (must equal `1`) and `/etc/selinux/config`.
4. Calls `stat()` on `/etc/passwd`, `/etc/shadow`, `/etc/group`, `/etc/sudoers`, and `/etc/ssh/sshd_config` to check exact permission bits (for example, `/etc/shadow` must not be world-readable).
5. Reads `/proc/net/tcp` to verify that only ports allowed for the machine's role are listening, runs `nft list ruleset` and `auditctl -s` via `hsp_exec_capture()`, and prints a clean JSON/text summary.

---

### File 4: `src/hsp-backend/main.c`
**What it does:** Replaces `profiles/roles/role-gw/hsp-backend.py` with a fast, multithreaded C11 HTTP backend listening strictly on loopback `127.0.0.1:8080` behind Nginx on `hsp-gw`. (The Python file now automatically hands off to `/usr/local/bin/hsp-backend` via `os.execv()` on Linux.)

**Course topics covered:** Week 4 (signals), Week 5 (client-server TCP sockets), Week 6 (multithreading), Week 10 (deadlock prevention), Weeks 11–12 (Producer-Consumer synchronization with mutex and counting semaphores).

**How the code works:**
1. `main()` registers a `SIGINT`/`SIGTERM` handler using `sigaction()`, initializes two counting semaphores (`g_empty_slots = 16`, `g_filled_slots = 0`), creates a TCP socket with `socket()`, binds it to `127.0.0.1:8080`, calls `listen()`, and spawns 4 worker threads with `pthread_create()`.
2. The main thread acts as the **Producer**: it waits in `accept()` for incoming connections and calls `queue_push(client_fd)` to place each connected socket into a 16-slot circular array.
3. The 4 worker threads act as **Consumers**: each calls `queue_pop()`, reads the HTTP request line, builds the JSON response (including its `worker_id` and total `requests_served` counter updated inside `g_queue_mutex`), writes the HTTP 200 response back to the client, and closes the socket.
4. When `SIGTERM` or `SIGINT` arrives, `main()` pushes four `-1` sentinel values into the queue so every worker thread wakes up, exits cleanly, and gets joined with `pthread_join()`.

---

### File 5: `src/hsp-heartbeat/main.c`
**What it does:** Native C11 implementation of `scripts/hsp-heartbeat.py`. Runs periodically on each host to build, digitally sign, and send a status heartbeat to `hsp-vault`.

**Course topics covered:** Week 3 (system calls & boot ID), Week 4 (`fork`/`execve`/`waitpid`), Week 5 (pipes & `syslog()` UNIX socket IPC), Week 16 (`flock` file locking & `fsync`).

**How the code works:**
1. Collects live host identity and health directly from the OS: `gethostname()`, `/etc/hsp/role`, `/proc/sys/kernel/random/boot_id`, `/sys/fs/selinux/enforce`, and `/sbin/auditctl -s` (via `hsp_exec_capture()`).
2. Calls `next_sequence_number()`: opens `/run/hsp-heartbeat.seq`, locks it exclusively with `flock(fd, LOCK_EX)`, increments the counter, rewrites the file with `lseek()` + `ftruncate()` + `write()` + `fsync()`, and unlocks it. This guarantees monotonic sequence numbers even if two timers overlap.
3. Builds an alphabetically sorted canonical JSON string and sends it over two POSIX pipes (`hsp_exec_pipe_io()`) to `/usr/bin/openssl dgst -sha256 -sign <key>`. If the key is missing, it **fails closed** (exits with code `2`) rather than sending an unsigned heartbeat.
4. Encodes the raw signature in Base64 and sends the signed JSON either to stdout (`--stdout-only`) or directly to the system logger via POSIX `openlog()` and `syslog(LOG_INFO, ...)`.

---

### File 6: `src/hsp-vault-sealer/main.c`
**What it does:** Native C11 implementation of `scripts/hsp-vault-sealer.py`. Runs on `hsp-vault` in two modes: `--seal` (turns incoming logs into tamper-evident SHA-256 hash-chained segments) and `--verify` (re-checks every file hash, chain link, and ECDSA signature, failing immediately if even 1 byte was altered).

**Course topics covered:** Weeks 4–5 (pipe IPC to OpenSSL), Weeks 10–11 (exclusive file locking), Week 16 (directory scanning, random-access `lseek`, crash-safe `fsync` + atomic `rename`).

**How the code works:**
1. In `seal_once()`, it opens `.sealer.lock` and calls `flock(lock_fd, LOCK_EX)` so overlapping timer runs cannot seal the same bytes twice.
2. It scans the ingest folder with `opendir()` and `readdir()`, sorts `.jsonl` files, checks each file's size with `stat()`, and uses `lseek()` to jump to the byte offset where sealing last stopped.
3. It searches backward for the last newline (`'\n'`) so it never cuts a JSON log line in half while `rsyslog` is still writing.
4. It writes the slice to a read-only (`0440`) file under `segments/00000001-<host>.jsonl` + `fsync()`, hashes it with `hsp_sha256_hex()`, computes the chained hash `SHA256(seq|receipt_utc|host|seg_hash|prev_hash)`, signs `chain_hash` via `hsp_exec_pipe_io()`, appends the record to `chain-ledger.jsonl` + `fsync()`, and updates `offsets.json` atomically (`offsets.json.tmp` -> `fsync()` -> `rename()`).
5. In `verify_chain()`, it walks `chain-ledger.jsonl` from sequence `1` to the end, re-hashes every segment file on disk with `hsp_sha256_file_hex()`, checks `prev_hash` linkage, and verifies every signature with `/usr/bin/openssl dgst -sha256 -verify`. Any mismatch prints `[FAIL] TAMPER DETECTED` and exits non-zero.

---

### File 7: `src/hsp-sysmon/main.c`
**What it does:** Native C11 multithreaded Operating Systems monitor integrated into `scripts/hsp-status.sh`. It displays live CPU scheduling, Virtual Memory paging/swap, and Mass Storage disk scheduler data in human-readable or `--json` format.

**Course topics covered:** Weeks 6, 7–8, 11, 13–14, 15, 16 (threads, mutexes, CPU scheduling, demand paging/page faults, disk I/O schedulers, filesystem mounts).

**How the code works:**
1. Spawns three POSIX threads simultaneously (`pthread_create()`):
   - **Thread 1 (`collect_cpu_and_scheduling`):** Reads `/proc/loadavg`, opens `/proc` with `opendir()` to scan every numeric PID's `/proc/<pid>/stat` and count Running (`R`), Sleeping (`S`), I/O-Blocked (`D`), and Zombie (`Z`) processes, and checks process scheduling priority via `getpriority(PRIO_PROCESS, 0)`.
   - **Thread 2 (`collect_memory_and_vm`):** Reads `/proc/meminfo` (Total/Available RAM, Page Cache, Swap) and `/proc/vmstat` (`pgfault` minor page faults, `pgmajfault` major demand-paging faults, `pswpin`/`pswpout` swap counters).
   - **Thread 3 (`collect_storage_and_fs`):** Calls `statvfs("/")` for disk block size and free megabytes, reads `/sys/block/<dev>/queue/scheduler` to see the live kernel disk I/O scheduler (e.g., `mq-deadline`, `bfq`, `none`), and scans `/proc/mounts` to verify `noexec` protection on `/dev/shm` and `/tmp`.
2. Each thread locks `g_report_mutex` (`pthread_mutex_lock`), writes its fields into the shared `g_report` struct, and unlocks. `main()` waits for all three threads with `pthread_join()` and prints the combined report.

---

## 5. Advanced C concepts used (taught simply)

Basic C++ knowledge gets you through 80% of these files (`if`, loops, structs, arrays, `snprintf`). In seven specific places, basic C++ syntax was not enough to interact safely with the Linux kernel or stay fast without external libraries. Here is each one explained simply so you can defend it easily in your viva:

### 1. Bidirectional POSIX pipes (`pipe()`, `fork()`, `dup2()`, `execve()`)
Used in `hsp_exec_pipe_io()` (`src/common/hsp_common.c`).
- A **pipe** is a one-way memory buffer inside the Linux kernel with two file descriptors: `fd[0]` (read end) and `fd[1]` (write end).
- Because we need to *send* a hash into `openssl` AND *read* its signature back, we create **two** pipes: `in_pipe` (parent writes -> child reads as `stdin`) and `out_pipe` (child writes as `stdout` -> parent reads).
- **Important rule (why we close unused ends):** After `fork()`, both parent and child hold copies of all four descriptors. The parent must immediately `close(in_pipe[0])` and `close(out_pipe[1])`, and after writing its payload, it must `close(in_pipe[1])`. If the parent forgets to close `in_pipe[1]`, `openssl` never sees End-of-File (`EOF`) and waits forever—a classic pipe deadlock.

### 2. Producer-Consumer synchronization (`pthread_mutex_t` + `sem_t`) and deadlock prevention
Used in `src/hsp-backend/main.c`.
- A **mutex** (`pthread_mutex_t`) is a lock that allows only one thread inside a critical section at a time (protecting `g_head`, `g_tail`, and `g_requests_served`).
- A **counting semaphore** (`sem_t`) is a thread-safe integer counter that puts a thread to sleep when it tries to decrement (`sem_wait`) below `0`, and wakes a sleeping thread when another thread increments (`sem_post`).
- We use two semaphores: `g_empty_slots` starts at `16` (buffer capacity) and `g_filled_slots` starts at `0`.
- **Deadlock trap we avoided:** Never call `pthread_mutex_lock()` *before* `sem_wait()`. Suppose the queue is full and the producer locks the mutex first, then sleeps inside `sem_wait(&g_empty_slots)`. Now the consumer threads need that same mutex to remove an item and call `sem_post(&g_empty_slots)`, so everyone freezes forever (circular wait). Calling `sem_wait()` first and locking the mutex second makes that deadlock impossible.

### 3. Signal handling with `sigaction()` and `volatile sig_atomic_t`
Used in `src/hsp-backend/main.c`.
- When you press `Ctrl+C` (`SIGINT`) or `systemctl stop` sends `SIGTERM`, the Linux kernel pauses your program and jumps into `handle_shutdown_signal()`.
- Why `volatile sig_atomic_t g_running = 1;` instead of a plain `int`?
  - `volatile` tells the C compiler: "Do not cache this variable in a CPU register inside the `while (g_running)` loop, because a signal handler can change it at any instant."
  - `sig_atomic_t` guarantees the CPU reads and writes the variable in a single uninterruptible step.
- We use `sigaction()` without `SA_RESTART` so that if the main thread is sleeping inside `accept()`, the signal interrupts `accept()` immediately and lets the server shut down cleanly.

### 4. File locking (`flock`) and atomic file replacement (`fsync` + `rename`)
Used in `src/hsp-heartbeat/main.c` and `src/hsp-vault-sealer/main.c`.
- `flock(fd, LOCK_EX)` asks the kernel for an exclusive advisory lock on a file. If a second copy of the sealer starts while the first is still running, the second copy waits cleanly until the first calls `flock(fd, LOCK_UN)`.
- When saving `offsets.json`, overwriting the file directly is risky: if power fails halfway through, the file becomes half-written corrupt JSON. Instead, we write to `offsets.json.tmp`, force the kernel to flush disk buffers with `fsync()`, and call `rename("offsets.json.tmp", "offsets.json")`. On Linux filesystems, `rename()` inside the same directory is **atomic**: readers always see either the complete old file or the complete new file, never a half-written one.

### 5. Network byte order (`htons()`, `htonl()`, `struct sockaddr_in`)
Used in `src/hsp-backend/main.c`.
- Intel/AMD x86 CPUs store multi-byte integers in **little-endian** order (least significant byte first in RAM), while TCP/IP networking standards require **big-endian** order (most significant byte first).
- `htons(8080)` ("host to network short") flips port `8080` into big-endian bytes, and `htonl(INADDR_LOOPBACK)` converts `127.0.0.1` into big-endian format before passing `struct sockaddr_in` to `bind()`.

### 6. Fixed-width unsigned integers and bitwise rotation in SHA-256
Used in `src/common/hsp_sha256.c`.
- Normal C `int` is signed and can overflow in undefined ways. Cryptography needs exact 32-bit unsigned modular arithmetic (`uint32_t` from `<stdint.h>`).
- SHA-256 mixes bits using right-rotation: `rotr32(v, n) = (v >> n) | (v << (32u - n))`. This shifts bits to the right by `n` places and wraps the bits that fall off the right side back onto the left side, combined with XOR (`^`) and AND (`&`).

### 7. Security compiler flags in `Makefile`
Every C binary is compiled with:
- `-fPIE -pie`: Position-Independent Executable, so Linux ASLR can randomize where the program's code loads in RAM on every run.
- `-fstack-protector-strong`: Places a hidden guard value ("canary") on the stack before each function's return address to catch stack buffer overflows before execution jumps to attacker code.
- `-Wl,-z,relro,-z,now`: Marks the program's symbol lookup table (GOT) read-only after startup so attackers cannot overwrite function pointers in memory.
- `-Wall -Wextra -Werror`: Turns every compiler warning into a hard build error so subtle bugs cannot slip through.

---

## 6. How ZeroBlind Sentinel AI copilot works

ZeroBlind Sentinel AI lives inside the Light-Clay Control Panel (`/console`) and is powered by `scripts/hsp-ai-analyst.py` plus our SSH portal bridge (`scripts/hsp-ssh-portal-bridge.py`). Unlike a generic chatbot that makes up security advice, Sentinel AI works in three grounded layers:

1. **Statistical anomaly checks (run deterministically in Python before any LLM call):**
   - **Command entropy check:** Calculates Shannon entropy `H(X) = -sum(p * log2(p))` across recorded commands. Normal Linux commands (`ls -la`, `systemctl status nginx`) repeat common letters and spaces, scoring around `3.2–3.9` bits per character. Encoded or obfuscated attack payloads (such as Base64 reverse shells) use high character variety and score `4.45` bits per character or higher, triggering an anomaly flag.
   - **Outbound data spike check:** Uses a median-based Z-score (Median Absolute Deviation) across outbound traffic logs so sudden large data transfers stand out cleanly without getting skewed by earlier outliers.
2. **Live evidence retrieval (RAG — Retrieval-Augmented Generation):**
   - Whenever you ask a question in `/console`, the bridge pulls the live status from `hsp-mgmt` (`127.0.0.1:9443/api/status` and `/api/ai/insights`): live SELinux mode (`Enforcing`), all **33/33 live passing `hsp-ctl` kernel checks** from `/var/lib/hsp/evidence/latest-smoke.json`, active anomaly metrics, and any sealed Evidence Pack files.
3. **Gemini synthesis + air-gapped offline fallback:**
   - The bridge sends your question plus that live JSON telemetry to Google's **Gemini API** (`gemini-3-flash-preview`, with automatic failover to `gemini-3.1-flash-lite-preview`) directly from your Windows workstation. That way, **the API key never touches the Linux VM disks** and `hsp-mgmt` keeps its strict default-deny outbound firewall.
   - Every response displays clickable artifact badges (`latest-smoke.json`, `/sys/fs/selinux/enforce`, `99-hsp.rules`) showing where the facts came from.
   - If the internet is disconnected during a demo, Sentinel AI automatically switches to its built-in offline multi-intent responder in `scripts/hsp-ai-analyst.py`, so the demo still works with zero errors.

---

## 7. Complete step-by-step live demonstration guide

Follow these exact steps in order during your presentation to Ma'am Amna Sarwar.

### Step 1: Make sure all 4 Rocky Linux 9.9 Hyper-V VMs are running
Open **PowerShell as Administrator** on Windows and run:
```powershell
Get-VM -Name "hsp-*" | Select-Object Name, State
```
If any of the four (`hsp-vault`, `hsp-mgmt`, `hsp-gw`, `hsp-db`) is `Off` or `Saved`, start them:
```powershell
Start-VM -Name "hsp-vault", "hsp-mgmt", "hsp-gw", "hsp-db"
```
Wait about 30 seconds for UEFI Secure Boot + TPM 2.0 LUKS2 auto-unlock to finish booting all four VMs.

### Step 2: Run the one-command automated proof script (`7/7` live VM probes + `14/14` crypto tests)
In PowerShell:
```powershell
cd D:\EyadOS-Linux\Hardened-Server-Platform
.\scripts\hsp-quick-verify.ps1
```
**What to point out on screen:**
- `[1/4]` All 149 repository policies, SELinux modules, Kickstart files, and C sources pass verification.
- `[2/4]` All 14 cryptographic Flight Recorder, tamper-detection, and Sentinel AI unit tests pass.
- `[4/4]` Live 4-VM network probe passes `7/7`:
  - `hsp-vault` mTLS `:6514` is **OPEN**, while `hsp-vault` SSH `:22` is **CLOSED** (`False`).
  - `hsp-gw` HTTPS `:443` is **OPEN**.
  - `hsp-db` PostgreSQL `:5432` is **BLOCKED** (`False`) on the management network (accessible only on private VLAN 30).

### Step 3: Demonstrate the 5 native C11 OS binaries live on `hsp-mgmt`
Open an SSH shell to `hsp-mgmt` using our launcher's `-ShellOnly` flag:
```powershell
D:\EyadOS-Linux\Open-HSP-Portal-And-Bastion.ps1 -ShellOnly
```
Inside the Rocky Linux 9.9 bastion shell, run the live C demonstrations:
```bash
cd ~/c-build-test

# 1. Show all 5 compiled C11 binaries
ls -lh build/bin/

# 2. Run the multithreaded OS monitor (CPU scheduling, demand paging, disk scheduler)
./build/bin/hsp-sysmon

# 3. Run the multithreaded Producer-Consumer TCP backend briefly and query it
./build/bin/hsp-backend --port 18080 >/tmp/be.log 2>&1 &
BE_PID=$!
sleep 0.5
curl -sS http://127.0.0.1:18080/demo
kill -TERM $BE_PID

# 4. Run the full C11 build + heartbeat + vault sealing + 1-byte tamper rejection demo
bash ./test-c-build.sh
```
**What to point out on screen:**
- Live Linux kernel CPU load, process state counts (`R/S/D/Z`), RAM/Swap, minor & major page faults, and active disk scheduler (`mq-deadline`/`bfq`/`none`) read directly from `/proc` and `/sys` by three `pthread` threads.
- Live JSON response from `hsp-backend` showing `worker_id` from the semaphore-synchronized thread pool.
- `hsp-vault-sealer` sealing a log segment, verifying it (`VERIFIED OK`), and immediately catching a 1-byte edit (`[FAIL] TAMPER DETECTED`).

Type `exit` to leave the SSH shell.

### Step 4: Launch the ZeroBlind Dual-UI (3D Pitch -> Light-Clay Control Panel + Sentinel AI)
In PowerShell (regular or Administrator), run:
```powershell
D:\EyadOS-Linux\Open-HSP-Portal-And-Bastion.ps1
```
Keep this PowerShell window open—it runs our single-SSH stdio bridge (`hsp-ssh-portal-bridge.py`) to `hsp-mgmt` while keeping CIS `DisableForwarding yes` intact. Your browser opens automatically to **`http://127.0.0.1:9443/`**.

**Recommended presentation flow in the browser:**
1. **3D Pitch Surface (`/`):**
   - Start at the hero section showing the ZeroBlind emblem, OpenSCAP `41% -> 94%` pass rate, `60s` sealing, `0` SSH ports on `hsp-vault`, and the interactive 3D 4-layer stack (move the mouse over it to tilt).
   - Scroll slowly through the **3D Architecture** section so the four isolation planes separate as you explain each layer.
   - Stop at **Breach Simulation**: click **"Replay Root-Wipe Attack"** and **"Test Lateral Firewall Drop"** to show how wiping `/var/log` blinds the guest while `hsp-vault` preserves the commands and `hsp-db` stays untouched.
   - Click **"Enter ZeroBlind Control Panel"** (or **"Open Control Panel"** in the top bar) to transition smoothly to `/console`.
2. **Light-Clay Control Panel (`/console`):**
   - Point to the top-right live badge: **`hsp-mgmt · Enforcing`** and the top KPI cards (**`Enforcing · -e 2`**, **`33/33 PASS`**, **`NOMINAL (0/100)`**).
   - Click the **Controls** tab to show all **33 live-verified Rocky Linux 9.9 kernel, Secure Boot, ASLR, SELinux, SSH, and `nftables` checks** passing.
   - Click the **Nodes** tab to show the cluster addressing and role isolation.
   - Return to **Sentinel AI** and ask a live question—for example: *"Summarize our live Rocky Linux 9 security posture and explain why an attacker cannot wipe hsp-vault."* Watch Gemini answer using live `hsp-mgmt` telemetry with verified evidence file citations.

When finished, close the browser tab and press **`Ctrl+C`** in the PowerShell window to close the SSH bridge cleanly.
