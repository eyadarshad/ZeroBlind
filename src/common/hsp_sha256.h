#ifndef HSP_SHA256_H
#define HSP_SHA256_H

#include <stddef.h>
#include <stdint.h>

/*
 * Clean, self-contained SHA-256 and Base64 helpers in standard C11.
 * Avoids external libcrypto header dependencies on minimal Rocky Linux 9 hosts.
 */

typedef struct {
    uint32_t state[8];
    uint64_t bit_count;
    uint8_t  buffer[64];
    size_t   buffer_len;
} hsp_sha256_ctx_t;

void hsp_sha256_init(hsp_sha256_ctx_t *ctx);
void hsp_sha256_update(hsp_sha256_ctx_t *ctx, const uint8_t *data, size_t len);
void hsp_sha256_final(hsp_sha256_ctx_t *ctx, uint8_t digest[32]);

/* Compute lowercase 64-char hex SHA-256 digest of a memory buffer (out_hex must hold >= 65 bytes) */
void hsp_sha256_hex(const void *data, size_t len, char out_hex[65]);

/* Compute lowercase 64-char hex SHA-256 digest of a file using open()/read(); returns 0 on success */
int hsp_sha256_file_hex(const char *path, char out_hex[65]);

/* Encode binary bytes to NUL-terminated Base64 string; returns output length or 0 if buffer too small */
size_t hsp_base64_encode(const uint8_t *in, size_t in_len, char *out, size_t out_cap);

/* Decode Base64 string into binary buffer; returns decoded byte count or -1 on invalid Base64 */
int hsp_base64_decode(const char *in, uint8_t *out, size_t out_cap);

#endif /* HSP_SHA256_H */
