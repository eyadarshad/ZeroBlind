#define _POSIX_C_SOURCE 200809L
#define _DEFAULT_SOURCE

/*
 * hsp-vault-sealer — Native C11 Rolling SHA-256 Hash-Chain Sealer & Verifier
 *
 * Implements the same cryptographic hash-chain format as scripts/hsp-vault-sealer.py,
 * using basic POSIX File System, Locking, Process, and Pipe IPC system calls:
 *   - Exclusive critical-section file lock: open(".sealer.lock") + flock(LOCK_EX)
 *   - Directory traversal: opendir() / readdir() scanning ingest/<host>.jsonl
 *   - Line-atomic slicing: lseek() + read() sliced strictly on '\n' so live rsyslog
 *     writes are never torn mid-record
 *   - Durable storage writes: open() + write() + fsync() + atomic rename()
 *   - Cryptographic chaining: SHA-256(seq|receipt_utc|host|segment_sha256|prev_hash)
 *   - Hardware/ECDSA signing & fail-closed verification via fork()/pipe()/execve()
 *     to /usr/bin/openssl dgst -sha256
 */

#include "hsp_common.h"
#include "hsp_sha256.h"

#include <ctype.h>
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <unistd.h>

#define GENESIS_HASH "0000000000000000000000000000000000000000000000000000000000000000"
#define MAX_OFFSETS  64

typedef struct {
    char  filename[256];
    off_t offset;
} offset_entry_t;

static offset_entry_t g_offsets[MAX_OFFSETS];
static size_t         g_offset_count = 0;

static void ensure_dir(const char *path) {
    struct stat st;
    if (stat(path, &st) != 0) {
        mkdir(path, 0750);
    }
}

static int write_all_and_sync(int fd, const void *buf, size_t len) {
    const uint8_t *p = (const uint8_t *)buf;
    size_t sent = 0;
    while (sent < len) {
        ssize_t n = write(fd, p + sent, len - sent);
        if (n < 0) {
            if (errno == EINTR) continue;
            return -1;
        }
        sent += (size_t)n;
    }
    fsync(fd);
    return 0;
}

static bool json_get_string(const char *line, const char *key, char *out, size_t cap) {
    char pat[64];
    snprintf(pat, sizeof(pat), "\"%s\"", key);
    const char *p = strstr(line, pat);
    if (!p) return false;
    p = strchr(p + strlen(pat), ':');
    if (!p) return false;
    const char *q1 = strchr(p, '"');
    if (!q1) return false;
    const char *q2 = strchr(q1 + 1, '"');
    if (!q2) return false;
    size_t len = (size_t)(q2 - (q1 + 1));
    if (len >= cap) len = cap - 1;
    memcpy(out, q1 + 1, len);
    out[len] = '\0';
    return true;
}

static bool json_get_long(const char *line, const char *key, long *out) {
    char pat[64];
    snprintf(pat, sizeof(pat), "\"%s\"", key);
    const char *p = strstr(line, pat);
    if (!p) return false;
    p = strchr(p + strlen(pat), ':');
    if (!p) return false;
    p++;
    while (*p == ' ' || *p == '\t') p++;
    if (!isdigit((unsigned char)*p) && *p != '-') return false;
    *out = strtol(p, NULL, 10);
    return true;
}

static void normalize_host_label(const char *filename, char *out, size_t cap) {
    char stem[256];
    snprintf(stem, sizeof(stem), "%s", filename);
    char *dot = strstr(stem, ".jsonl");
    if (dot) *dot = '\0';

    if (strcmp(stem, "10.20.0.10") == 0) { snprintf(out, cap, "hsp-mgmt"); return; }
    if (strcmp(stem, "10.20.0.11") == 0) { snprintf(out, cap, "hsp-gw"); return; }
    if (strcmp(stem, "10.20.0.12") == 0) { snprintf(out, cap, "hsp-dns"); return; }
    if (strcmp(stem, "10.20.0.15") == 0) { snprintf(out, cap, "hsp-idp"); return; }
    if (strcmp(stem, "10.20.0.16") == 0) { snprintf(out, cap, "hsp-app"); return; }
    if (strcmp(stem, "10.20.0.18") == 0) { snprintf(out, cap, "hsp-vault"); return; }
    if (strcmp(stem, "10.20.0.19") == 0) { snprintf(out, cap, "hsp-tap"); return; }
    if (strcmp(stem, "10.20.0.20") == 0) { snprintf(out, cap, "hsp-db"); return; }

    size_t w = 0;
    for (size_t i = 0; stem[i] != '\0' && w + 1 < cap; ++i) {
        unsigned char c = (unsigned char)stem[i];
        out[w++] = (isalnum(c) || c == '.' || c == '_' || c == '-') ? (char)c : '_';
    }
    out[w] = '\0';
    if (w == 0) snprintf(out, cap, "unknown-peer");
}

static void load_offsets(const char *path) {
    g_offset_count = 0;
    char buf[16384];
    ssize_t n = hsp_read_file_small(path, buf, sizeof(buf));
    if (n <= 0) return;

    const char *p = buf;
    while ((p = strchr(p, '"')) != NULL && g_offset_count < MAX_OFFSETS) {
        const char *q2 = strchr(p + 1, '"');
        if (!q2) break;
        const char *colon = strchr(q2 + 1, ':');
        if (!colon) break;
        size_t klen = (size_t)(q2 - (p + 1));
        if (klen > 0 && klen < sizeof(g_offsets[0].filename)) {
            memcpy(g_offsets[g_offset_count].filename, p + 1, klen);
            g_offsets[g_offset_count].filename[klen] = '\0';
            g_offsets[g_offset_count].offset = (off_t)strtoll(colon + 1, NULL, 10);
            g_offset_count++;
        }
        p = colon + 1;
    }
}

static off_t get_offset(const char *filename) {
    for (size_t i = 0; i < g_offset_count; ++i) {
        if (strcmp(g_offsets[i].filename, filename) == 0) {
            return g_offsets[i].offset;
        }
    }
    return 0;
}

static void set_offset(const char *filename, off_t off) {
    for (size_t i = 0; i < g_offset_count; ++i) {
        if (strcmp(g_offsets[i].filename, filename) == 0) {
            g_offsets[i].offset = off;
            return;
        }
    }
    if (g_offset_count < MAX_OFFSETS) {
        snprintf(g_offsets[g_offset_count].filename, sizeof(g_offsets[0].filename), "%s", filename);
        g_offsets[g_offset_count].offset = off;
        g_offset_count++;
    }
}

/* Atomically save offsets.json using temp file + fsync() + rename() */
static void save_offsets_atomic(const char *offsets_path) {
    char tmp_path[HSP_MAX_PATH + 16];
    snprintf(tmp_path, sizeof(tmp_path), "%s.tmp", offsets_path);

    int fd = open(tmp_path, O_WRONLY | O_CREAT | O_TRUNC | O_CLOEXEC, 0640);
    if (fd < 0) return;

    char buf[16384];
    size_t w = 0;
    w += (size_t)snprintf(buf + w, sizeof(buf) - w, "{\n");
    for (size_t i = 0; i < g_offset_count && w + 320 < sizeof(buf); ++i) {
        w += (size_t)snprintf(buf + w, sizeof(buf) - w, "  \"%s\": %lld%s\n",
                              g_offsets[i].filename,
                              (long long)g_offsets[i].offset,
                              (i + 1 < g_offset_count) ? "," : "");
    }
    w += (size_t)snprintf(buf + w, sizeof(buf) - w, "}\n");

    write_all_and_sync(fd, buf, w);
    close(fd);
    rename(tmp_path, offsets_path);
}

static void load_chain_tip(const char *ledger_path, long *seq_out, char prev_hash_out[65]) {
    *seq_out = 0;
    snprintf(prev_hash_out, 65, "%s", GENESIS_HASH);

    FILE *fp = fopen(ledger_path, "r");
    if (!fp) return;

    char line[4096];
    char last_nonempty[4096] = "";
    while (fgets(line, sizeof(line), fp) != NULL) {
        char *t = hsp_trim(line);
        if (t && t[0] != '\0') {
            snprintf(last_nonempty, sizeof(last_nonempty), "%s", t);
        }
    }
    fclose(fp);

    if (last_nonempty[0] != '\0') {
        long s = 0;
        char h[65] = "";
        if (json_get_long(last_nonempty, "seq", &s) &&
            json_get_string(last_nonempty, "chain_hash", h, sizeof(h))) {
            *seq_out = s;
            snprintf(prev_hash_out, 65, "%s", h);
        }
    }
}

static void compute_chain_hash(long seq, const char *receipt_utc, const char *host,
                               const char *seg_sha256, const char *prev_hash,
                               char out_hex[65]) {
    char preimage[1024];
    int len = snprintf(preimage, sizeof(preimage), "%ld|%s|%s|%s|%s",
                       seq, receipt_utc, host, seg_sha256, prev_hash);
    if (len < 0) len = 0;
    hsp_sha256_hex(preimage, (size_t)len, out_hex);
}

static int sign_chain_hash(const char *chain_hash, const char *key_path, bool use_tpm2,
                           char *sig_b64_out, size_t sig_b64_cap) {
    bool is_tpm = use_tpm2 ||
                  strncmp(key_path, "handle:", 7) == 0 ||
                  strncmp(key_path, "tpm2:", 5) == 0;
    if (!is_tpm) {
        struct stat st;
        if (stat(key_path, &st) != 0 || !S_ISREG(st.st_mode)) {
            fprintf(stderr, "[HSP-VAULT-SEALER] FAIL: signing key missing (fail-closed): %s\n", key_path);
            return -1;
        }
    }

    const char *argv[12];
    int idx = 0;
    argv[idx++] = "/usr/bin/openssl";
    argv[idx++] = "dgst";
    argv[idx++] = "-sha256";
    if (is_tpm) {
        argv[idx++] = "-provider";
        argv[idx++] = "tpm2";
        argv[idx++] = "-provider";
        argv[idx++] = "default";
    }
    argv[idx++] = "-sign";
    argv[idx++] = key_path;
    argv[idx++] = NULL;

    uint8_t raw_sig[1024];
    size_t raw_len = 0;
    int rc = hsp_exec_pipe_io(argv, (const uint8_t *)chain_hash, strlen(chain_hash),
                              raw_sig, sizeof(raw_sig), &raw_len);
    if (rc != 0 || raw_len == 0) {
        fprintf(stderr, "[HSP-VAULT-SEALER] FAIL: openssl sign exited with %d\n", rc);
        return -1;
    }
    if (hsp_base64_encode(raw_sig, raw_len, sig_b64_out, sig_b64_cap) == 0) {
        return -1;
    }
    return 0;
}

static bool verify_chain_sig(const char *chain_hash, const char *sig_b64, const char *pubkey_path) {
    if (!pubkey_path || pubkey_path[0] == '\0' || !sig_b64 ||
        sig_b64[0] == '\0' || strcmp(sig_b64, "unsigned-no-key") == 0) {
        return false;
    }
    struct stat st;
    if (stat(pubkey_path, &st) != 0 || !S_ISREG(st.st_mode)) {
        return false;
    }

    uint8_t sig_bytes[1024];
    int sig_len = hsp_base64_decode(sig_b64, sig_bytes, sizeof(sig_bytes));
    if (sig_len <= 0) {
        return false;
    }

    char tmp_sig[] = "/tmp/hsp-sig-XXXXXX";
    int fd = mkstemp(tmp_sig);
    if (fd < 0) {
        return false;
    }
    int wr_ok = write_all_and_sync(fd, sig_bytes, (size_t)sig_len);
    close(fd);
    if (wr_ok != 0) {
        unlink(tmp_sig);
        return false;
    }

    const char *argv[] = {
        "/usr/bin/openssl", "dgst", "-sha256",
        "-verify", pubkey_path,
        "-signature", tmp_sig,
        NULL
    };
    int rc = hsp_exec_pipe_io(argv, (const uint8_t *)chain_hash, strlen(chain_hash), NULL, 0, NULL);
    unlink(tmp_sig);
    return rc == 0;
}

static int compare_str(const void *a, const void *b) {
    return strcmp(*(const char *const *)a, *(const char *const *)b);
}

static int seal_once(const char *ingest_dir, const char *vault_dir, const char *key_path, bool use_tpm2) {
    ensure_dir(vault_dir);
    char seg_dir[HSP_MAX_PATH], lock_path[HSP_MAX_PATH], offsets_path[HSP_MAX_PATH], ledger_path[HSP_MAX_PATH];
    snprintf(seg_dir, sizeof(seg_dir), "%s/segments", vault_dir);
    snprintf(lock_path, sizeof(lock_path), "%s/.sealer.lock", vault_dir);
    snprintf(offsets_path, sizeof(offsets_path), "%s/offsets.json", vault_dir);
    snprintf(ledger_path, sizeof(ledger_path), "%s/chain-ledger.jsonl", vault_dir);
    ensure_dir(seg_dir);

    /* Acquire exclusive POSIX file lock so overlapping timers cannot corrupt offsets */
    int lock_fd = open(lock_path, O_RDWR | O_CREAT | O_CLOEXEC, 0600);
    if (lock_fd < 0) {
        perror("open(.sealer.lock)");
        return 1;
    }
    if (flock(lock_fd, LOCK_EX) != 0) {
        perror("flock(.sealer.lock)");
        close(lock_fd);
        return 1;
    }

    load_offsets(offsets_path);
    long seq = 0;
    char prev_hash[65];
    load_chain_tip(ledger_path, &seq, prev_hash);

    DIR *dir = opendir(ingest_dir);
    if (!dir) {
        flock(lock_fd, LOCK_UN);
        close(lock_fd);
        fprintf(stderr, "[HSP-VAULT-SEALER] Ingest directory not found: %s\n", ingest_dir);
        return 1;
    }

    char *files[MAX_OFFSETS];
    size_t file_count = 0;
    struct dirent *ent;
    while ((ent = readdir(dir)) != NULL && file_count < MAX_OFFSETS) {
        size_t nlen = strlen(ent->d_name);
        if (nlen > 6 && strcmp(ent->d_name + nlen - 6, ".jsonl") == 0) {
            files[file_count] = strdup(ent->d_name);
            if (files[file_count]) file_count++;
        }
    }
    closedir(dir);
    qsort(files, file_count, sizeof(char *), compare_str);

    int sealed_count = 0;
    int rc = 0;

    for (size_t i = 0; i < file_count; ++i) {
        char src_path[HSP_MAX_PATH];
        snprintf(src_path, sizeof(src_path), "%s/%s", ingest_dir, files[i]);

        struct stat st;
        if (stat(src_path, &st) != 0 || !S_ISREG(st.st_mode)) continue;

        off_t prev_off = get_offset(files[i]);
        if (st.st_size < prev_off) prev_off = 0;
        if (st.st_size == prev_off) continue;

        size_t to_read = (size_t)(st.st_size - prev_off);
        uint8_t *raw = malloc(to_read);
        if (!raw) { rc = 1; break; }

        int sfd = open(src_path, O_RDONLY | O_CLOEXEC);
        if (sfd < 0 || lseek(sfd, prev_off, SEEK_SET) != prev_off) {
            if (sfd >= 0) close(sfd);
            free(raw);
            continue;
        }

        size_t got = 0;
        while (got < to_read) {
            ssize_t n = read(sfd, raw + got, to_read - got);
            if (n < 0 && errno == EINTR) continue;
            if (n <= 0) break;
            got += (size_t)n;
        }
        close(sfd);

        /* Slice strictly on the last '\n' byte so incomplete live writes stay buffered */
        ssize_t last_nl = -1;
        for (ssize_t k = (ssize_t)got - 1; k >= 0; --k) {
            if (raw[k] == '\n') {
                last_nl = k;
                break;
            }
        }
        if (last_nl < 0) {
            free(raw);
            continue;
        }
        size_t chunk_len = (size_t)(last_nl + 1);

        seq++;
        char host[128], receipt_utc[64], seg_name[256], seg_path[HSP_MAX_PATH + 300];
        normalize_host_label(files[i], host, sizeof(host));
        hsp_utc_timestamp(receipt_utc, sizeof(receipt_utc));
        snprintf(seg_name, sizeof(seg_name), "%08ld-%s.jsonl", seq, host);
        snprintf(seg_path, sizeof(seg_path), "%s/%s", seg_dir, seg_name);

        int out_fd = open(seg_path, O_WRONLY | O_CREAT | O_TRUNC | O_CLOEXEC, 0440);
        if (out_fd < 0 || write_all_and_sync(out_fd, raw, chunk_len) != 0) {
            if (out_fd >= 0) close(out_fd);
            free(raw);
            rc = 1;
            break;
        }
        close(out_fd);

        char seg_hash[65], chain_hash[65], sig_b64[2048];
        hsp_sha256_hex(raw, chunk_len, seg_hash);
        free(raw);

        compute_chain_hash(seq, receipt_utc, host, seg_hash, prev_hash, chain_hash);
        if (sign_chain_hash(chain_hash, key_path, use_tpm2, sig_b64, sizeof(sig_b64)) != 0) {
            rc = 2;
            break;
        }

        char rec_line[4096];
        int rec_len = snprintf(
            rec_line, sizeof(rec_line),
            "{\"seq\":%ld,\"receipt_utc\":\"%s\",\"host\":\"%s\",\"source_ingest\":\"%s\","
            "\"segment_file\":\"%s\",\"byte_len\":%zu,\"segment_sha256\":\"%s\","
            "\"prev_hash\":\"%s\",\"chain_hash\":\"%s\",\"vault_sig_b64\":\"%s\","
            "\"tsa_status\":\"not_configured\",\"tsr_file\":null}\n",
            seq, receipt_utc, host, files[i], seg_name, chunk_len,
            seg_hash, prev_hash, chain_hash, sig_b64
        );

        int lfd = open(ledger_path, O_WRONLY | O_CREAT | O_APPEND | O_CLOEXEC, 0640);
        if (lfd < 0 || rec_len <= 0 || write_all_and_sync(lfd, rec_line, (size_t)rec_len) != 0) {
            if (lfd >= 0) close(lfd);
            rc = 1;
            break;
        }
        close(lfd);

        snprintf(prev_hash, sizeof(prev_hash), "%s", chain_hash);
        set_offset(files[i], prev_off + (off_t)chunk_len);
        sealed_count++;
    }

    for (size_t i = 0; i < file_count; ++i) free(files[i]);
    save_offsets_atomic(offsets_path);

    flock(lock_fd, LOCK_UN);
    close(lock_fd);

    if (rc == 0) {
        printf("[HSP-VAULT-SEALER-C] Sealed %d segment(s); head seq=%ld hash=%.16s...\n",
               sealed_count, seq, prev_hash);
    }
    return rc;
}

static int verify_chain(const char *vault_dir, const char *pubkey_path) {
    if (!pubkey_path || pubkey_path[0] == '\0') {
        fprintf(stderr, "[FAIL] Vault public key missing (fail-closed)\n");
        return 1;
    }
    struct stat pst;
    if (stat(pubkey_path, &pst) != 0 || !S_ISREG(pst.st_mode)) {
        fprintf(stderr, "[FAIL] Vault public key unreadable (fail-closed): %s\n", pubkey_path);
        return 1;
    }

    char ledger_path[HSP_MAX_PATH];
    snprintf(ledger_path, sizeof(ledger_path), "%s/chain-ledger.jsonl", vault_dir);
    FILE *fp = fopen(ledger_path, "r");
    if (!fp) {
        fprintf(stderr, "[FAIL] Missing ledger: %s\n", ledger_path);
        return 1;
    }

    char expected_prev[65];
    snprintf(expected_prev, sizeof(expected_prev), "%s", GENESIS_HASH);
    long expected_seq = 0;
    char line[4096];

    while (fgets(line, sizeof(line), fp) != NULL) {
        char *t = hsp_trim(line);
        if (!t || t[0] == '\0') continue;

        expected_seq++;
        long seq = 0;
        char receipt_utc[64], host[128], seg_file[256], seg_sha[65], prev_hash[65], chain_hash[65], sig_b64[2048];
        if (!json_get_long(t, "seq", &seq) ||
            !json_get_string(t, "receipt_utc", receipt_utc, sizeof(receipt_utc)) ||
            !json_get_string(t, "host", host, sizeof(host)) ||
            !json_get_string(t, "segment_file", seg_file, sizeof(seg_file)) ||
            !json_get_string(t, "segment_sha256", seg_sha, sizeof(seg_sha)) ||
            !json_get_string(t, "prev_hash", prev_hash, sizeof(prev_hash)) ||
            !json_get_string(t, "chain_hash", chain_hash, sizeof(chain_hash)) ||
            !json_get_string(t, "vault_sig_b64", sig_b64, sizeof(sig_b64))) {
            fprintf(stderr, "[FAIL] Malformed JSONL ledger entry at seq=%ld\n", expected_seq);
            fclose(fp);
            return 1;
        }

        if (seq != expected_seq || strcmp(prev_hash, expected_prev) != 0) {
            fprintf(stderr, "[FAIL] Chain continuity broken at seq=%ld\n", seq);
            fclose(fp);
            return 1;
        }

        char seg_path[HSP_MAX_PATH], actual_sha[65];
        snprintf(seg_path, sizeof(seg_path), "%s/segments/%s", vault_dir, seg_file);
        if (hsp_sha256_file_hex(seg_path, actual_sha) != 0) {
            fprintf(stderr, "[FAIL] Missing or unreadable segment: %s\n", seg_path);
            fclose(fp);
            return 1;
        }
        if (strcmp(actual_sha, seg_sha) != 0) {
            fprintf(stderr, "[FAIL] TAMPER DETECTED in %s: expected %s, got %s\n",
                    seg_file, seg_sha, actual_sha);
            fclose(fp);
            return 1;
        }

        char recomputed_chain[65];
        compute_chain_hash(seq, receipt_utc, host, actual_sha, prev_hash, recomputed_chain);
        if (strcmp(recomputed_chain, chain_hash) != 0) {
            fprintf(stderr, "[FAIL] Chain hash mismatch at seq=%ld\n", seq);
            fclose(fp);
            return 1;
        }

        if (!verify_chain_sig(chain_hash, sig_b64, pubkey_path)) {
            fprintf(stderr, "[FAIL] Cryptographic signature invalid at seq=%ld\n", seq);
            fclose(fp);
            return 1;
        }

        snprintf(expected_prev, sizeof(expected_prev), "%s", chain_hash);
    }

    fclose(fp);
    printf("[HSP-VAULT-VERIFY-C] VERIFIED OK (%ld sealed segments, head=%.16s...)\n",
           expected_seq, expected_prev);
    return 0;
}

int main(int argc, char **argv) {
    const char *ingest_dir = "/var/log/hsp-vault/ingest";
    const char *vault_dir  = "/var/lib/hsp-vault/chain";
    const char *key_path   = getenv("HSP_VAULT_SIGNING_KEY");
    if (!key_path || key_path[0] == '\0') {
        key_path = "/etc/hsp-vault/keys/vault-online-signing.key";
    }
    const char *pubkey     = "/etc/hsp-vault/keys/vault-online-signing.pub";
    bool verify_mode = false;
    bool use_tpm2 = (getenv("HSP_TPM2_PROVIDER") != NULL && strcmp(getenv("HSP_TPM2_PROVIDER"), "1") == 0);

    for (int i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--ingest-dir") == 0 && i + 1 < argc) ingest_dir = argv[++i];
        else if (strcmp(argv[i], "--vault-dir") == 0 && i + 1 < argc) vault_dir = argv[++i];
        else if ((strcmp(argv[i], "--key") == 0 || strcmp(argv[i], "--signing-key") == 0) && i + 1 < argc) key_path = argv[++i];
        else if (strcmp(argv[i], "--pubkey") == 0 && i + 1 < argc) pubkey = argv[++i];
        else if (strcmp(argv[i], "--verify") == 0) verify_mode = true;
        else if (strcmp(argv[i], "--seal") == 0) verify_mode = false;
        else if (strcmp(argv[i], "--tpm2") == 0) use_tpm2 = true;
        else if (strcmp(argv[i], "--help") == 0) {
            printf("Usage: %s [--seal|--verify] [--ingest-dir DIR] [--vault-dir DIR] [--signing-key KEY] [--pubkey PUB]\n", argv[0]);
            return 0;
        }
    }

    if (verify_mode) {
        return verify_chain(vault_dir, pubkey);
    }
    return seal_once(ingest_dir, vault_dir, key_path, use_tpm2);
}
