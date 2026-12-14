#define _POSIX_C_SOURCE 200809L
#define _DEFAULT_SOURCE

/*
 * hsp-backend — Multithreaded Loopback HTTP Backend (127.0.0.1:8080)
 *
 * Replaces profiles/roles/role-gw/hsp-backend.py with a native C11 server.
 * Demonstrates core Operating Systems concepts in production behind Nginx:
 *   - Client-Server TCP sockets: socket(), bind(), listen(), accept(), read(), write()
 *   - Multithreading: fixed worker thread pool via pthread_create() / pthread_join()
 *   - Producer-Consumer synchronization: bounded circular queue protected by
 *     pthread_mutex_t + two POSIX counting semaphores (empty_slots, filled_slots)
 *   - Deadlock prevention: strict lock ordering (sem_wait always precedes mutex_lock)
 *   - Signal handling: graceful shutdown via sigaction() on SIGINT / SIGTERM
 */

#include "hsp_common.h"

#include <arpa/inet.h>
#include <errno.h>
#include <netinet/in.h>
#include <pthread.h>
#include <semaphore.h>
#include <signal.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

#define DEFAULT_PORT   8080
#define WORKER_COUNT   4
#define QUEUE_CAPACITY 16

/* Shared bounded buffer for incoming client sockets (Producer-Consumer pattern) */
static int             g_client_queue[QUEUE_CAPACITY];
static int             g_head = 0;
static int             g_tail = 0;
static unsigned long   g_requests_served = 0;

static pthread_mutex_t g_queue_mutex = PTHREAD_MUTEX_INITIALIZER;
static sem_t           g_empty_slots;
static sem_t           g_filled_slots;

static volatile sig_atomic_t g_running = 1;
static int g_server_fd = -1;

static void handle_shutdown_signal(int signo) {
    (void)signo;
    g_running = 0;
}

/* Push a connected client socket into the bounded queue (Producer) */
static void queue_push(int client_fd) {
    /* Lock order rule (prevents deadlock): always acquire semaphore BEFORE mutex */
    while (sem_wait(&g_empty_slots) != 0) {
        if (errno == EINTR && !g_running) {
            if (client_fd >= 0) close(client_fd);
            return;
        }
    }

    pthread_mutex_lock(&g_queue_mutex);
    g_client_queue[g_tail] = client_fd;
    g_tail = (g_tail + 1) % QUEUE_CAPACITY;
    pthread_mutex_unlock(&g_queue_mutex);

    sem_post(&g_filled_slots);
}

/* Pop a client socket from the bounded queue (Consumer); returns -1 on shutdown */
static int queue_pop(void) {
    while (sem_wait(&g_filled_slots) != 0) {
        if (errno == EINTR && !g_running) {
            return -1;
        }
    }

    pthread_mutex_lock(&g_queue_mutex);
    int fd = g_client_queue[g_head];
    g_head = (g_head + 1) % QUEUE_CAPACITY;
    pthread_mutex_unlock(&g_queue_mutex);

    sem_post(&g_empty_slots);
    return fd;
}

/* Parse the request path from the first line: "GET /some/path HTTP/1.1" */
static void parse_http_path(const char *request, char *path_out, size_t path_cap) {
    snprintf(path_out, path_cap, "/");
    const char *sp1 = strchr(request, ' ');
    if (!sp1) return;
    sp1++;
    const char *sp2 = strchr(sp1, ' ');
    if (!sp2 || sp2 <= sp1) return;

    size_t len = (size_t)(sp2 - sp1);
    if (len >= path_cap) len = path_cap - 1;
    memcpy(path_out, sp1, len);
    path_out[len] = '\0';
}

static void serve_client(int client_fd, int worker_id) {
    char req_buf[2048];
    ssize_t n = read(client_fd, req_buf, sizeof(req_buf) - 1);
    if (n <= 0) {
        close(client_fd);
        return;
    }
    req_buf[n] = '\0';

    char raw_path[256];
    char safe_path[512];
    parse_http_path(req_buf, raw_path, sizeof(raw_path));
    hsp_json_escape(raw_path, safe_path, sizeof(safe_path));

    char hostname[256];
    if (gethostname(hostname, sizeof(hostname) - 1) != 0) {
        snprintf(hostname, sizeof(hostname), "unknown");
    }
    hostname[sizeof(hostname) - 1] = '\0';

    char ts[64];
    hsp_utc_timestamp(ts, sizeof(ts));

    /* Update shared counter safely inside critical section */
    pthread_mutex_lock(&g_queue_mutex);
    g_requests_served++;
    unsigned long req_num = g_requests_served;
    pthread_mutex_unlock(&g_queue_mutex);

    char body[1024];
    int body_len = snprintf(
        body, sizeof(body),
        "{\n"
        "  \"service\": \"hsp-sample-backend\",\n"
        "  \"engine\": \"c11-pthread-pool\",\n"
        "  \"message\": \"Served safely behind HSP Role A Hardened Nginx TLS Web Gateway\",\n"
        "  \"host\": \"%s\",\n"
        "  \"path\": \"%s\",\n"
        "  \"timestamp_utc\": \"%s\",\n"
        "  \"worker_id\": %d,\n"
        "  \"requests_served\": %lu,\n"
        "  \"upstream_direct_exposure\": false\n"
        "}\n",
        hostname, safe_path, ts, worker_id, req_num
    );
    if (body_len < 0) {
        close(client_fd);
        return;
    }

    char response[1536];
    int resp_len = snprintf(
        response, sizeof(response),
        "HTTP/1.1 200 OK\r\n"
        "Content-Type: application/json\r\n"
        "Content-Length: %d\r\n"
        "Connection: close\r\n"
        "\r\n"
        "%s",
        body_len, body
    );

    if (resp_len > 0) {
        size_t total_sent = 0;
        while (total_sent < (size_t)resp_len) {
            ssize_t w = write(client_fd, response + total_sent, (size_t)resp_len - total_sent);
            if (w <= 0) {
                if (w < 0 && errno == EINTR) continue;
                break;
            }
            total_sent += (size_t)w;
        }
    }
    close(client_fd);
}

static void *worker_thread_main(void *arg) {
    int worker_id = *(int *)arg;
    for (;;) {
        int client_fd = queue_pop();
        if (client_fd < 0) {
            /* Shutdown sentinel received */
            break;
        }
        serve_client(client_fd, worker_id);
    }
    return NULL;
}

int main(int argc, char **argv) {
    int port = DEFAULT_PORT;
    for (int i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--port") == 0 && i + 1 < argc) {
            port = atoi(argv[++i]);
        } else if (strcmp(argv[i], "--help") == 0) {
            printf("Usage: %s [--port 8080]\n", argv[0]);
            return 0;
        }
    }
    if (port <= 0 || port > 65535) {
        fprintf(stderr, "[hsp-backend] Invalid port: %d\n", port);
        return 64;
    }

    /* Install clean signal handlers (without SA_RESTART so accept() wakes on SIGTERM) */
    struct sigaction sa;
    memset(&sa, 0, sizeof(sa));
    sa.sa_handler = handle_shutdown_signal;
    sigaction(SIGINT, &sa, NULL);
    sigaction(SIGTERM, &sa, NULL);
    signal(SIGPIPE, SIG_IGN);

    if (sem_init(&g_empty_slots, 0, QUEUE_CAPACITY) != 0 ||
        sem_init(&g_filled_slots, 0, 0) != 0) {
        perror("sem_init");
        return 1;
    }

    /* Create TCP IPv4 socket bound strictly to loopback 127.0.0.1 */
    g_server_fd = socket(AF_INET, SOCK_STREAM, 0);
    if (g_server_fd < 0) {
        perror("socket");
        return 1;
    }

    int opt = 1;
    setsockopt(g_server_fd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_port = htons((uint16_t)port);
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK); /* 127.0.0.1 only */

    if (bind(g_server_fd, (struct sockaddr *)&addr, sizeof(addr)) != 0) {
        perror("bind");
        close(g_server_fd);
        return 1;
    }
    if (listen(g_server_fd, 32) != 0) {
        perror("listen");
        close(g_server_fd);
        return 1;
    }

    pthread_t workers[WORKER_COUNT];
    int worker_ids[WORKER_COUNT];
    for (int i = 0; i < WORKER_COUNT; ++i) {
        worker_ids[i] = i + 1;
        if (pthread_create(&workers[i], NULL, worker_thread_main, &worker_ids[i]) != 0) {
            perror("pthread_create");
            close(g_server_fd);
            return 1;
        }
    }

    printf("[hsp-backend] Listening on 127.0.0.1:%d with %d worker threads\n", port, WORKER_COUNT);
    fflush(stdout);

    while (g_running) {
        int client_fd = accept(g_server_fd, NULL, NULL);
        if (client_fd < 0) {
            if (errno == EINTR) continue;
            break;
        }
        queue_push(client_fd);
    }

    /* Wake all worker threads with sentinel -1 so they exit cleanly */
    for (int i = 0; i < WORKER_COUNT; ++i) {
        queue_push(-1);
    }
    for (int i = 0; i < WORKER_COUNT; ++i) {
        pthread_join(workers[i], NULL);
    }

    close(g_server_fd);
    sem_destroy(&g_empty_slots);
    sem_destroy(&g_filled_slots);
    pthread_mutex_destroy(&g_queue_mutex);
    return 0;
}
