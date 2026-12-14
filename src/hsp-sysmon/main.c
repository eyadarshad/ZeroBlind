#define _POSIX_C_SOURCE 200809L
#define _DEFAULT_SOURCE

/*
 * hsp-sysmon — Native C11 Multithreaded OS Telemetry Collector (CPU, VM, Storage & FS)
 *
 * Powers scripts/hsp-status.sh with direct Linux kernel telemetry across the core
 * Operating Systems subsystems:
 *   - Threads & Synchronization: 3 POSIX threads (pthread_create / pthread_join)
 *     writing concurrently into a shared struct guarded by pthread_mutex_t
 *   - CPU & Process Scheduling: /proc/loadavg, /proc/<pid>/stat state counts (R/S/D/Z),
 *     and current scheduling nice value via getpriority(PRIO_PROCESS, 0)
 *   - Main Memory & Virtual Memory: /proc/meminfo (RAM & Swap) + /proc/vmstat
 *     (minor page faults, major demand-paging faults, swap-in/out counters)
 *   - Mass Storage & File Systems: statvfs("/") block geometry, /sys/block/<dev>/queue/scheduler
 *     active kernel disk scheduler, and /proc/mounts security flags (noexec/nosuid/nodev)
 */

#include "hsp_common.h"

#include <ctype.h>
#include <dirent.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <pthread.h>
#include <sys/resource.h>
#include <sys/statvfs.h>
#include <sys/utsname.h>
#include <unistd.h>

typedef struct {
    /* CPU & Process Scheduling */
    double load_1m;
    double load_5m;
    double load_15m;
    int    procs_total;
    int    procs_running;
    int    procs_sleeping;
    int    procs_blocked_io;
    int    procs_zombie;
    int    self_nice;

    /* Main Memory & Virtual Memory */
    unsigned long mem_total_kb;
    unsigned long mem_avail_kb;
    unsigned long mem_cached_kb;
    unsigned long swap_total_kb;
    unsigned long swap_free_kb;
    unsigned long pgfault_minor;
    unsigned long pgfault_major;
    unsigned long pswpin;
    unsigned long pswpout;

    /* Mass Storage & File Systems */
    unsigned long fs_block_size;
    unsigned long fs_total_mb;
    unsigned long fs_free_mb;
    char          disk_device[64];
    char          disk_scheduler[128];
    bool          shm_noexec;
    bool          tmp_noexec;
} sysmon_report_t;

static sysmon_report_t g_report;
static pthread_mutex_t g_report_mutex = PTHREAD_MUTEX_INITIALIZER;

static bool is_numeric_name(const char *s) {
    if (!s || s[0] == '\0') return false;
    for (; *s; ++s) {
        if (!isdigit((unsigned char)*s)) return false;
    }
    return true;
}

/* Thread 1: Collect CPU load average, process states, and scheduling nice value */
static void *collect_cpu_and_scheduling(void *arg) {
    (void)arg;
    double l1 = 0.0, l5 = 0.0, l15 = 0.0;
    char buf[256];
    if (hsp_read_file_small("/proc/loadavg", buf, sizeof(buf)) > 0) {
        sscanf(buf, "%lf %lf %lf", &l1, &l5, &l15);
    }

    int total = 0, running = 0, sleeping = 0, blocked = 0, zombie = 0;
    DIR *proc = opendir("/proc");
    if (proc) {
        struct dirent *ent;
        while ((ent = readdir(proc)) != NULL) {
            if (!is_numeric_name(ent->d_name)) continue;
            char stat_path[300];
            snprintf(stat_path, sizeof(stat_path), "/proc/%s/stat", ent->d_name);
            char stat_line[512];
            if (hsp_read_file_small(stat_path, stat_line, sizeof(stat_line)) <= 0) continue;

            /* Format: pid (comm) state ... — find closing ')' to safely read state char */
            char *rparen = strrchr(stat_line, ')');
            if (!rparen || rparen[1] != ' ' || rparen[2] == '\0') continue;
            char state = rparen[2];
            total++;
            if (state == 'R') running++;
            else if (state == 'S' || state == 'I') sleeping++;
            else if (state == 'D') blocked++;
            else if (state == 'Z') zombie++;
        }
        closedir(proc);
    }

    int nice_val = getpriority(PRIO_PROCESS, 0);

    pthread_mutex_lock(&g_report_mutex);
    g_report.load_1m = l1;
    g_report.load_5m = l5;
    g_report.load_15m = l15;
    g_report.procs_total = total;
    g_report.procs_running = running;
    g_report.procs_sleeping = sleeping;
    g_report.procs_blocked_io = blocked;
    g_report.procs_zombie = zombie;
    g_report.self_nice = nice_val;
    pthread_mutex_unlock(&g_report_mutex);
    return NULL;
}

/* Thread 2: Collect Main Memory (RAM/Swap) & Virtual Memory (demand paging fault stats) */
static void *collect_memory_and_vm(void *arg) {
    (void)arg;
    unsigned long mem_total = 0, mem_avail = 0, cached = 0, swap_total = 0, swap_free = 0;
    FILE *fp = fopen("/proc/meminfo", "r");
    if (fp) {
        char line[256];
        while (fgets(line, sizeof(line), fp) != NULL) {
            unsigned long val = 0;
            if (sscanf(line, "MemTotal: %lu kB", &val) == 1) mem_total = val;
            else if (sscanf(line, "MemAvailable: %lu kB", &val) == 1) mem_avail = val;
            else if (sscanf(line, "Cached: %lu kB", &val) == 1) cached = val;
            else if (sscanf(line, "SwapTotal: %lu kB", &val) == 1) swap_total = val;
            else if (sscanf(line, "SwapFree: %lu kB", &val) == 1) swap_free = val;
        }
        fclose(fp);
    }

    unsigned long pgfault = 0, pgmajfault = 0, pswpin = 0, pswpout = 0;
    fp = fopen("/proc/vmstat", "r");
    if (fp) {
        char line[256];
        while (fgets(line, sizeof(line), fp) != NULL) {
            unsigned long val = 0;
            if (sscanf(line, "pgfault %lu", &val) == 1) pgfault = val;
            else if (sscanf(line, "pgmajfault %lu", &val) == 1) pgmajfault = val;
            else if (sscanf(line, "pswpin %lu", &val) == 1) pswpin = val;
            else if (sscanf(line, "pswpout %lu", &val) == 1) pswpout = val;
        }
        fclose(fp);
    }

    pthread_mutex_lock(&g_report_mutex);
    g_report.mem_total_kb = mem_total;
    g_report.mem_avail_kb = mem_avail;
    g_report.mem_cached_kb = cached;
    g_report.swap_total_kb = swap_total;
    g_report.swap_free_kb = swap_free;
    g_report.pgfault_minor = pgfault;
    g_report.pgfault_major = pgmajfault;
    g_report.pswpin = pswpin;
    g_report.pswpout = pswpout;
    pthread_mutex_unlock(&g_report_mutex);
    return NULL;
}

/* Thread 3: Collect Mass Storage geometry, disk I/O scheduler, and mount flags */
static void *collect_storage_and_fs(void *arg) {
    (void)arg;
    unsigned long block_sz = 0, total_mb = 0, free_mb = 0;
    struct statvfs vfs;
    if (statvfs("/", &vfs) == 0) {
        block_sz = (unsigned long)vfs.f_frsize;
        total_mb = (unsigned long)(((unsigned long long)vfs.f_blocks * vfs.f_frsize) / (1024ULL * 1024ULL));
        free_mb  = (unsigned long)(((unsigned long long)vfs.f_bavail * vfs.f_frsize) / (1024ULL * 1024ULL));
    }

    char dev_name[64] = "none";
    char sched_name[128] = "unknown";
    DIR *blk = opendir("/sys/block");
    if (blk) {
        struct dirent *ent;
        while ((ent = readdir(blk)) != NULL) {
            if (ent->d_name[0] == '.') continue;
            if (strncmp(ent->d_name, "loop", 4) == 0 || strncmp(ent->d_name, "sr", 2) == 0) continue;
            char spath[320];
            snprintf(spath, sizeof(spath), "/sys/block/%s/queue/scheduler", ent->d_name);
            char raw[256];
            if (hsp_read_file_small(spath, raw, sizeof(raw)) > 0) {
                snprintf(dev_name, sizeof(dev_name), "%.63s", ent->d_name);
                char *clean = hsp_trim(raw);
                snprintf(sched_name, sizeof(sched_name), "%s", clean ? clean : "unknown");
                break;
            }
        }
        closedir(blk);
    }

    bool shm_noexec = false, tmp_noexec = false;
    FILE *mfp = fopen("/proc/mounts", "r");
    if (mfp) {
        char line[1024];
        while (fgets(line, sizeof(line), mfp) != NULL) {
            char dev[128], mnt[256], fstype[64], opts[512];
            if (sscanf(line, "%127s %255s %63s %511s", dev, mnt, fstype, opts) == 4) {
                if (strcmp(mnt, "/dev/shm") == 0 && strstr(opts, "noexec") != NULL) shm_noexec = true;
                if (strcmp(mnt, "/tmp") == 0 && strstr(opts, "noexec") != NULL) tmp_noexec = true;
            }
        }
        fclose(mfp);
    }

    pthread_mutex_lock(&g_report_mutex);
    g_report.fs_block_size = block_sz;
    g_report.fs_total_mb = total_mb;
    g_report.fs_free_mb = free_mb;
    snprintf(g_report.disk_device, sizeof(g_report.disk_device), "%s", dev_name);
    snprintf(g_report.disk_scheduler, sizeof(g_report.disk_scheduler), "%s", sched_name);
    g_report.shm_noexec = shm_noexec;
    g_report.tmp_noexec = tmp_noexec;
    pthread_mutex_unlock(&g_report_mutex);
    return NULL;
}

int main(int argc, char **argv) {
    bool json_mode = false;
    for (int i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--json") == 0) json_mode = true;
        else if (strcmp(argv[i], "--help") == 0) {
            printf("Usage: %s [--json]\n", argv[0]);
            return 0;
        }
    }

    memset(&g_report, 0, sizeof(g_report));

    /* Launch 3 OS telemetry worker threads concurrently and wait with pthread_join() */
    pthread_t t_cpu, t_mem, t_io;
    pthread_create(&t_cpu, NULL, collect_cpu_and_scheduling, NULL);
    pthread_create(&t_mem, NULL, collect_memory_and_vm, NULL);
    pthread_create(&t_io,  NULL, collect_storage_and_fs, NULL);

    pthread_join(t_cpu, NULL);
    pthread_join(t_mem, NULL);
    pthread_join(t_io,  NULL);

    char host[256] = "unknown";
    if (gethostname(host, sizeof(host) - 1) != 0) snprintf(host, sizeof(host), "unknown");
    host[sizeof(host) - 1] = '\0';

    struct utsname uts;
    memset(&uts, 0, sizeof(uts));
    uname(&uts);

    char ts[64];
    hsp_utc_timestamp(ts, sizeof(ts));

    if (json_mode) {
        char safe_sched[256];
        hsp_json_escape(g_report.disk_scheduler, safe_sched, sizeof(safe_sched));
        printf(
            "{\n"
            "  \"timestamp_utc\": \"%s\",\n"
            "  \"hostname\": \"%s\",\n"
            "  \"kernel\": \"%s\",\n"
            "  \"cpu_scheduling\": {\"load_1m\": %.2f, \"load_5m\": %.2f, \"load_15m\": %.2f, "
            "\"procs_total\": %d, \"running\": %d, \"sleeping\": %d, \"blocked_io\": %d, \"zombie\": %d, \"self_nice\": %d},\n"
            "  \"virtual_memory\": {\"mem_total_mb\": %lu, \"mem_avail_mb\": %lu, \"cached_mb\": %lu, "
            "\"swap_total_mb\": %lu, \"swap_free_mb\": %lu, \"minor_page_faults\": %lu, \"major_page_faults\": %lu, \"swap_in\": %lu, \"swap_out\": %lu},\n"
            "  \"mass_storage_fs\": {\"root_block_bytes\": %lu, \"root_total_mb\": %lu, \"root_free_mb\": %lu, "
            "\"disk_device\": \"%s\", \"disk_scheduler\": \"%s\", \"dev_shm_noexec\": %s, \"tmp_noexec\": %s}\n"
            "}\n",
            ts, host, uts.release,
            g_report.load_1m, g_report.load_5m, g_report.load_15m,
            g_report.procs_total, g_report.procs_running, g_report.procs_sleeping,
            g_report.procs_blocked_io, g_report.procs_zombie, g_report.self_nice,
            g_report.mem_total_kb / 1024, g_report.mem_avail_kb / 1024, g_report.mem_cached_kb / 1024,
            g_report.swap_total_kb / 1024, g_report.swap_free_kb / 1024,
            g_report.pgfault_minor, g_report.pgfault_major, g_report.pswpin, g_report.pswpout,
            g_report.fs_block_size, g_report.fs_total_mb, g_report.fs_free_mb,
            g_report.disk_device, safe_sched,
            g_report.shm_noexec ? "true" : "false",
            g_report.tmp_noexec ? "true" : "false"
        );
    } else {
        printf("----------------------------------------------------------------\n");
        printf(" ZeroBlind C11 OS Kernel Monitor (hsp-sysmon) — %s\n", host);
        printf("----------------------------------------------------------------\n");
        printf(" CPU & Scheduling : load=%.2f %.2f %.2f | procs=%d (R=%d S=%d D=%d Z=%d) | nice=%d\n",
               g_report.load_1m, g_report.load_5m, g_report.load_15m,
               g_report.procs_total, g_report.procs_running, g_report.procs_sleeping,
               g_report.procs_blocked_io, g_report.procs_zombie, g_report.self_nice);
        printf(" Virtual Memory   : RAM=%lu/%lu MB avail (cache=%lu MB) | Swap=%lu/%lu MB free\n",
               g_report.mem_avail_kb / 1024, g_report.mem_total_kb / 1024, g_report.mem_cached_kb / 1024,
               g_report.swap_free_kb / 1024, g_report.swap_total_kb / 1024);
        printf(" Demand Paging    : minor_faults=%lu | major_faults=%lu | swap_in=%lu swap_out=%lu\n",
               g_report.pgfault_minor, g_report.pgfault_major, g_report.pswpin, g_report.pswpout);
        printf(" Mass Storage/FS  : / = %lu/%lu MB free (block=%lu B) | disk=%s sched=[%s]\n",
               g_report.fs_free_mb, g_report.fs_total_mb, g_report.fs_block_size,
               g_report.disk_device, g_report.disk_scheduler);
        printf(" Mount Protection : /dev/shm noexec=%s | /tmp noexec=%s\n",
               g_report.shm_noexec ? "YES" : "NO", g_report.tmp_noexec ? "YES" : "NO");
        printf("----------------------------------------------------------------\n");
    }

    pthread_mutex_destroy(&g_report_mutex);
    return 0;
}
