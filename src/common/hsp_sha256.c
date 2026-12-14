#define _POSIX_C_SOURCE 200809L

#include "hsp_sha256.h"

#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

/* Standard FIPS 180-4 SHA-256 round constants (first 32 bits of cube roots of first 64 primes) */
static const uint32_t SHA256_K[64] = {
    0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u,
    0x3956c25bu, 0x59f111f1u, 0x923f82a4u, 0xab1c5ed5u,
    0xd807aa98u, 0x12835b01u, 0x243185beu, 0x550c7dc3u,
    0x72be5d74u, 0x80deb1feu, 0x9bdc06a7u, 0xc19bf174u,
    0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu,
    0x2de92c6fu, 0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau,
    0x983e5152u, 0xa831c66du, 0xb00327c8u, 0xbf597fc7u,
    0xc6e00bf3u, 0xd5a79147u, 0x06ca6351u, 0x14292967u,
    0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu, 0x53380d13u,
    0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u,
    0xa2bfe8a1u, 0xa81a664bu, 0xc24b8b70u, 0xc76c51a3u,
    0xd192e819u, 0xd6990624u, 0xf40e3585u, 0x106aa070u,
    0x19a4c116u, 0x1e376c08u, 0x2748774cu, 0x34b0bcb5u,
    0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu, 0x682e6ff3u,
    0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u,
    0x90befffau, 0xa4506cebu, 0xbef9a3f7u, 0xc67178f2u
};

/* Rotate a 32-bit unsigned integer right by n bits */
static uint32_t rotr32(uint32_t value, unsigned int bits) {
    return (value >> bits) | (value << (32u - bits));
}

static void sha256_compress_block(hsp_sha256_ctx_t *ctx, const uint8_t block[64]) {
    uint32_t w[64];
    for (int i = 0; i < 16; ++i) {
        w[i] = ((uint32_t)block[i * 4] << 24)
             | ((uint32_t)block[i * 4 + 1] << 16)
             | ((uint32_t)block[i * 4 + 2] << 8)
             | ((uint32_t)block[i * 4 + 3]);
    }
    for (int i = 16; i < 64; ++i) {
        uint32_t s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >> 3);
        uint32_t s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >> 10);
        w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }

    uint32_t a = ctx->state[0];
    uint32_t b = ctx->state[1];
    uint32_t c = ctx->state[2];
    uint32_t d = ctx->state[3];
    uint32_t e = ctx->state[4];
    uint32_t f = ctx->state[5];
    uint32_t g = ctx->state[6];
    uint32_t h = ctx->state[7];

    for (int i = 0; i < 64; ++i) {
        uint32_t S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
        uint32_t ch = (e & f) ^ ((~e) & g);
        uint32_t temp1 = h + S1 + ch + SHA256_K[i] + w[i];
        uint32_t S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
        uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
        uint32_t temp2 = S0 + maj;

        h = g;
        g = f;
        f = e;
        e = d + temp1;
        d = c;
        c = b;
        b = a;
        a = temp1 + temp2;
    }

    ctx->state[0] += a;
    ctx->state[1] += b;
    ctx->state[2] += c;
    ctx->state[3] += d;
    ctx->state[4] += e;
    ctx->state[5] += f;
    ctx->state[6] += g;
    ctx->state[7] += h;
}

void hsp_sha256_init(hsp_sha256_ctx_t *ctx) {
    ctx->state[0] = 0x6a09e667u;
    ctx->state[1] = 0xbb67ae85u;
    ctx->state[2] = 0x3c6ef372u;
    ctx->state[3] = 0xa54ff53au;
    ctx->state[4] = 0x510e527fu;
    ctx->state[5] = 0x9b05688cu;
    ctx->state[6] = 0x1f83d9abu;
    ctx->state[7] = 0x5be0cd19u;
    ctx->bit_count = 0;
    ctx->buffer_len = 0;
}

void hsp_sha256_update(hsp_sha256_ctx_t *ctx, const uint8_t *data, size_t len) {
    for (size_t i = 0; i < len; ++i) {
        ctx->buffer[ctx->buffer_len++] = data[i];
        if (ctx->buffer_len == 64) {
            sha256_compress_block(ctx, ctx->buffer);
            ctx->bit_count += 512;
            ctx->buffer_len = 0;
        }
    }
}

void hsp_sha256_final(hsp_sha256_ctx_t *ctx, uint8_t digest[32]) {
    uint64_t total_bits = ctx->bit_count + ((uint64_t)ctx->buffer_len * 8u);

    /* Append single 1-bit (0x80) followed by zero padding */
    ctx->buffer[ctx->buffer_len++] = 0x80u;
    if (ctx->buffer_len > 56) {
        while (ctx->buffer_len < 64) {
            ctx->buffer[ctx->buffer_len++] = 0x00u;
        }
        sha256_compress_block(ctx, ctx->buffer);
        ctx->buffer_len = 0;
    }
    while (ctx->buffer_len < 56) {
        ctx->buffer[ctx->buffer_len++] = 0x00u;
    }

    /* Append 64-bit big-endian message length */
    for (int i = 7; i >= 0; --i) {
        ctx->buffer[ctx->buffer_len++] = (uint8_t)((total_bits >> (i * 8)) & 0xffu);
    }
    sha256_compress_block(ctx, ctx->buffer);

    for (int i = 0; i < 8; ++i) {
        digest[i * 4]     = (uint8_t)((ctx->state[i] >> 24) & 0xffu);
        digest[i * 4 + 1] = (uint8_t)((ctx->state[i] >> 16) & 0xffu);
        digest[i * 4 + 2] = (uint8_t)((ctx->state[i] >> 8) & 0xffu);
        digest[i * 4 + 3] = (uint8_t)(ctx->state[i] & 0xffu);
    }
}

void hsp_sha256_hex(const void *data, size_t len, char out_hex[65]) {
    static const char HEX[] = "0123456789abcdef";
    hsp_sha256_ctx_t ctx;
    uint8_t digest[32];

    hsp_sha256_init(&ctx);
    if (data && len > 0) {
        hsp_sha256_update(&ctx, (const uint8_t *)data, len);
    }
    hsp_sha256_final(&ctx, digest);

    for (int i = 0; i < 32; ++i) {
        out_hex[i * 2]     = HEX[(digest[i] >> 4) & 0x0fu];
        out_hex[i * 2 + 1] = HEX[digest[i] & 0x0fu];
    }
    out_hex[64] = '\0';
}

int hsp_sha256_file_hex(const char *path, char out_hex[65]) {
    static const char HEX[] = "0123456789abcdef";
    int fd = open(path, O_RDONLY | O_CLOEXEC);
    if (fd < 0) {
        return -1;
    }

    hsp_sha256_ctx_t ctx;
    hsp_sha256_init(&ctx);

    uint8_t chunk[8192];
    for (;;) {
        ssize_t n = read(fd, chunk, sizeof(chunk));
        if (n < 0) {
            if (errno == EINTR) continue;
            close(fd);
            return -1;
        }
        if (n == 0) break;
        hsp_sha256_update(&ctx, chunk, (size_t)n);
    }
    close(fd);

    uint8_t digest[32];
    hsp_sha256_final(&ctx, digest);
    for (int i = 0; i < 32; ++i) {
        out_hex[i * 2]     = HEX[(digest[i] >> 4) & 0x0fu];
        out_hex[i * 2 + 1] = HEX[digest[i] & 0x0fu];
    }
    out_hex[64] = '\0';
    return 0;
}

size_t hsp_base64_encode(const uint8_t *in, size_t in_len, char *out, size_t out_cap) {
    static const char B64[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    size_t needed = 4 * ((in_len + 2) / 3) + 1;
    if (!out || out_cap < needed) {
        return 0;
    }

    size_t w = 0;
    for (size_t i = 0; i < in_len; i += 3) {
        uint32_t oct_a = in[i];
        uint32_t oct_b = (i + 1 < in_len) ? in[i + 1] : 0;
        uint32_t oct_c = (i + 2 < in_len) ? in[i + 2] : 0;
        uint32_t triple = (oct_a << 16) | (oct_b << 8) | oct_c;

        out[w++] = B64[(triple >> 18) & 0x3fu];
        out[w++] = B64[(triple >> 12) & 0x3fu];
        out[w++] = (i + 1 < in_len) ? B64[(triple >> 6) & 0x3fu] : '=';
        out[w++] = (i + 2 < in_len) ? B64[triple & 0x3fu] : '=';
    }
    out[w] = '\0';
    return w;
}

static int b64_val(unsigned char c) {
    if (c >= 'A' && c <= 'Z') return c - 'A';
    if (c >= 'a' && c <= 'z') return c - 'a' + 26;
    if (c >= '0' && c <= '9') return c - '0' + 52;
    if (c == '+') return 62;
    if (c == '/') return 63;
    return -1;
}

int hsp_base64_decode(const char *in, uint8_t *out, size_t out_cap) {
    if (!in || !out) return -1;
    size_t len = strlen(in);
    if (len == 0 || (len % 4) != 0) return -1;

    size_t w = 0;
    for (size_t i = 0; i < len; i += 4) {
        int a = b64_val((unsigned char)in[i]);
        int b = b64_val((unsigned char)in[i + 1]);
        int c = (in[i + 2] == '=') ? 0 : b64_val((unsigned char)in[i + 2]);
        int d = (in[i + 3] == '=') ? 0 : b64_val((unsigned char)in[i + 3]);
        if (a < 0 || b < 0 || c < 0 || d < 0) return -1;

        uint32_t triple = ((uint32_t)a << 18) | ((uint32_t)b << 12) | ((uint32_t)c << 6) | (uint32_t)d;
        if (w >= out_cap) return -1;
        out[w++] = (uint8_t)((triple >> 16) & 0xffu);
        if (in[i + 2] != '=') {
            if (w >= out_cap) return -1;
            out[w++] = (uint8_t)((triple >> 8) & 0xffu);
        }
        if (in[i + 3] != '=') {
            if (w >= out_cap) return -1;
            out[w++] = (uint8_t)(triple & 0xffu);
        }
    }
    return (int)w;
}
