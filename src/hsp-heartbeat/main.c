#define _POSIX_C_SOURCE 200809L
#define _DEFAULT_SOURCE

/*
 * hsp-heartbeat — Native C11 Signed Host Heartbeat Emitter (Flight Recorder)
 *
 * Emits an ECDSA/TPM2-signed JSON heartbeat to syslog (streamed via mTLS to hsp-vault).
 * Demonstrates core Operating Systems concepts:
 *   - System calls & kernel files: gethostname(), open(), read(), write(), lseek(), fsync()
 *   - Reading kernel virtual filesystems: /proc/sys/kernel/random/boot_id & /sys/fs/selinux/enforce
 *   - File locking for critical sections: flock(LOCK_EX) on /run/hsp-heartbeat.seq
 *   - Process creation & pipe IPC: fork()/dup2()/execve()/waitpid() via hsp_exec_capture()
 *     and hsp_exec_pipe_io() to call /sbin/auditctl and /usr/bin/openssl without a shell
 *   - POSIX syslog IPC: openlog() / syslog() over /dev/log UNIX domain socket
 */

#include "hsp_common.h"
#include "hsp_sha256.h"

#include <errno.h>
#include <fcntl.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <syslog.h>
#include <unistd.h>

#define DEFAULT_STATE_PATH "/run/hsp-heartbeat.seq"
#define DEFAULT_HB_KEY     "/etc/hsp/keys/heartbeat-signing.key"
#define FALLBACK_TLS_KEY   "/etc/hsp/tls/node.key"
#define ROLE_PATH          "/etc/hsp/role"

/* Read a small text file and trim whitespace; use fallback string if unreadable */
static void read_trimmed_or_default(const char *path, char *out, size_t out_cap, const char *fallback) {
    char raw[512];
    ssize_t n = hsp_read_file_small(path, raw, sizeof(raw));
    if (n <= 0) {
        snprintf(out, out_cap, "%s", fallback);
        return;
    }
    char *clean = hsp_trim(raw);
    if (!clean || clean[0] == '\0') {
        snprintf(out, out_cap, "%s", fallback);
        return;
    }
    snprintf(out, out_cap, "%s", clean);
}

/* Atomically increment and persist the sequence number using flock() */
static long next_sequence_number(const char *state_path) {
    int fd = open(state_path, O_RDWR | O_CREAT | O_CLOEXEC, 0600);
    if (fd < 0) {
        return 1;
    }
    if (flock(fd, LOCK_EX) != 0) {
        close(fd);
        return 1;
    }

    char buf[64];
    ssize_t n = read(fd, buf, sizeof(buf) - 1);
    long seq = 1;
    if (n > 0) {
        buf[n] = '\0';
        long prev = strtol(buf, NULL, 10);
        if (prev > 0) {
            seq = prev + 1;
        }
    }

    char out_buf[64];
    int out_len = snprintf(out_buf, sizeof(out_buf), "%ld\n", seq);
    if (lseek(fd, 0, SEEK_SET) == 0 && ftruncate(fd, 0) == 0 && out_len > 0) {
        ssize_t ignored = write(fd, out_buf, (size_t)out_len);
        (void)ignored;
        fsync(fd);
    }

    flock(fd, LOCK_UN);
    close(fd);
    return seq;
}

/* Query /sbin/auditctl -s via fork()+execve()+pipe() to verify auditd -e 2 lock */
static void get_audit_enabled_state(char *out, size_t out_cap) {
    snprintf(out, out_cap, "unknown");
    const char *argv[] = {"/sbin/auditctl", "-s", NULL};
    char buf[2048];
    if (hsp_exec_capture(argv, buf, sizeof(buf)) != 0) {
        return;
    }
    char *line = strtok(buf, "\n");
    while (line != NULL) {
        if (strncmp(line, "enabled ", 8) == 0) {
            char *val = hsp_trim(line + 8);
            if (val && val[0] != '\0') {
                snprintf(out, out_cap, "%s", val);
            }
            return;
        }
        line = strtok(NULL, "\n");
    }
}

static bool is_tpm_handle_ref(const char *key_ref) {
    return strncmp(key_ref, "handle:", 7) == 0 ||
           strncmp(key_ref, "tpm2:", 5) == 0 ||
           strncmp(key_ref, "object:", 7) == 0;
}

/* Sign canonical JSON bytes using /usr/bin/openssl over bidirectional POSIX pipes */
static int sign_canonical_json(const char *canonical, const char *key_ref, bool use_tpm2,
                               char *sig_b64_out, size_t sig_b64_cap) {
    bool tpm_mode = use_tpm2 || is_tpm_handle_ref(key_ref);
    if (!tpm_mode) {
        struct stat st;
        if (stat(key_ref, &st) != 0 || !S_ISREG(st.st_mode)) {
            fprintf(stderr, "[HSP-HEARTBEAT] FATAL: signing key missing: %s\n", key_ref);
            return -1;
        }
    }

    const char *argv[12];
    int idx = 0;
    argv[idx++] = "/usr/bin/openssl";
    argv[idx++] = "dgst";
    argv[idx++] = "-sha256";
    if (tpm_mode) {
        argv[idx++] = "-provider";
        argv[idx++] = "tpm2";
        argv[idx++] = "-provider";
        argv[idx++] = "default";
    }
    argv[idx++] = "-sign";
    argv[idx++] = key_ref;
    argv[idx++] = NULL;

    uint8_t raw_sig[1024];
    size_t raw_len = 0;
    int rc = hsp_exec_pipe_io(argv, (const uint8_t *)canonical, strlen(canonical),
                              raw_sig, sizeof(raw_sig), &raw_len);
    if (rc != 0 || raw_len == 0) {
        fprintf(stderr, "[HSP-HEARTBEAT] FATAL: openssl sign failed (rc=%d)\n", rc);
        return -1;
    }

    if (hsp_base64_encode(raw_sig, raw_len, sig_b64_out, sig_b64_cap) == 0) {
        fprintf(stderr, "[HSP-HEARTBEAT] FATAL: base64 encoding buffer too small\n");
        return -1;
    }
    return 0;
}

int main(int argc, char **argv) {
    const char *key_path = getenv("HSP_HEARTBEAT_KEY");
    if (!key_path || key_path[0] == '\0') {
        key_path = getenv("HSP_NODE_KEY");
    }
    if (!key_path || key_path[0] == '\0') {
        struct stat st;
        key_path = (stat(DEFAULT_HB_KEY, &st) == 0) ? DEFAULT_HB_KEY : FALLBACK_TLS_KEY;
    }

    const char *state_path = DEFAULT_STATE_PATH;
    const char *host_override = NULL;
    const char *role_override = NULL;
    bool use_tpm2 = (getenv("HSP_TPM2_PROVIDER") != NULL && strcmp(getenv("HSP_TPM2_PROVIDER"), "1") == 0);
    bool stdout_only = false;

    for (int i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--key") == 0 && i + 1 < argc) {
            key_path = argv[++i];
        } else if (strcmp(argv[i], "--state") == 0 && i + 1 < argc) {
            state_path = argv[++i];
        } else if (strcmp(argv[i], "--host") == 0 && i + 1 < argc) {
            host_override = argv[++i];
        } else if (strcmp(argv[i], "--role") == 0 && i + 1 < argc) {
            role_override = argv[++i];
        } else if (strcmp(argv[i], "--tpm2") == 0) {
            use_tpm2 = true;
        } else if (strcmp(argv[i], "--stdout-only") == 0) {
            stdout_only = true;
        } else if (strcmp(argv[i], "--help") == 0) {
            printf("Usage: %s [--key PATH] [--state PATH] [--tpm2] [--stdout-only]\n", argv[0]);
            return 0;
        }
    }

    char host[256], role[128], boot_id[128], selinux[64], audit_enabled[64], host_utc[64];
    if (host_override) {
        snprintf(host, sizeof(host), "%s", host_override);
    } else if (gethostname(host, sizeof(host) - 1) != 0) {
        snprintf(host, sizeof(host), "unknown");
    }
    host[sizeof(host) - 1] = '\0';

    if (role_override) {
        snprintf(role, sizeof(role), "%s", role_override);
    } else {
        read_trimmed_or_default(ROLE_PATH, role, sizeof(role), "unknown");
    }
    read_trimmed_or_default("/proc/sys/kernel/random/boot_id", boot_id, sizeof(boot_id), "unknown");
    read_trimmed_or_default("/sys/fs/selinux/enforce", selinux, sizeof(selinux), "unknown");
    get_audit_enabled_state(audit_enabled, sizeof(audit_enabled));
    hsp_utc_timestamp(host_utc, sizeof(host_utc));
    long seq = next_sequence_number(state_path);

    char e_host[512], e_role[256], e_boot[256], e_se[128], e_aud[128];
    hsp_json_escape(host, e_host, sizeof(e_host));
    hsp_json_escape(role, e_role, sizeof(e_role));
    hsp_json_escape(boot_id, e_boot, sizeof(e_boot));
    hsp_json_escape(selinux, e_se, sizeof(e_se));
    hsp_json_escape(audit_enabled, e_aud, sizeof(e_aud));

    /* Keys are alphabetically sorted to match hsp-vault-watchdog canonical verification */
    char canonical[2048];
    snprintf(
        canonical, sizeof(canonical),
        "{\"auditd_enabled\":\"%s\",\"boot_id\":\"%s\",\"event\":\"hsp_heartbeat\","
        "\"host\":\"%s\",\"host_utc\":\"%s\",\"role\":\"%s\","
        "\"selinux_enforce\":\"%s\",\"seq\":%ld}",
        e_aud, e_boot, e_host, host_utc, e_role, e_se, seq
    );

    char sig_b64[2048];
    if (sign_canonical_json(canonical, key_path, use_tpm2, sig_b64, sizeof(sig_b64)) != 0) {
        return 2; /* Fail-closed: never emit unsigned heartbeats */
    }

    char final_json[4096];
    snprintf(
        final_json, sizeof(final_json),
        "{\"auditd_enabled\":\"%s\",\"boot_id\":\"%s\",\"event\":\"hsp_heartbeat\","
        "\"host\":\"%s\",\"host_utc\":\"%s\",\"role\":\"%s\","
        "\"selinux_enforce\":\"%s\",\"seq\":%ld,\"sig_b64\":\"%s\"}",
        e_aud, e_boot, e_host, host_utc, e_role, e_se, seq, sig_b64
    );

    if (stdout_only) {
        printf("%s\n", final_json);
    } else {
        openlog("hsp-heartbeat", LOG_PID, LOG_AUTHPRIV);
        syslog(LOG_INFO, "%s", final_json);
        closelog();
    }
    return 0;
}
