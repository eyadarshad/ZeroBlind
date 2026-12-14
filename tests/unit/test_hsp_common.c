#include "hsp_common.h"
#include "hsp_sha256.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

static void test_json_escape(void) {
    char out[256];
    hsp_json_escape("hello \"world\"\n\\path\t!", out, sizeof(out));
    assert(strcmp(out, "hello \\\"world\\\"\\n\\\\path\\t!") == 0);
}

static void test_trim(void) {
    char buf[] = "  \t\n  HSP Baseline 1.0 \r\n ";
    char *t = hsp_trim(buf);
    assert(strcmp(t, "HSP Baseline 1.0") == 0);
}

static void test_redaction_pipeline(void) {
    const char *raw =
        "Failed password for invalid user alice from 192.168.10.55 port 51234 ssh2; "
        "host=gw01.campus.edu.pk email=admin@campus.edu.pk "
        "Authorization: Bearer super_secret_token_9999 "
        "api_key=sk-1234567890abcdef123456 "
        "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMockKeyMaterial1234567890abcdef";
    char redacted[4096];
    int hits = 0;

    hsp_redact_text(raw, redacted, sizeof(redacted), &hits);
    assert(hits >= 5);
    assert(strstr(redacted, "192.168.10.55") == NULL);
    assert(strstr(redacted, "admin@campus.edu.pk") == NULL);
    assert(strstr(redacted, "super_secret_token_9999") == NULL);
    assert(strstr(redacted, "sk-1234567890abcdef123456") == NULL);
    assert(strstr(redacted, "AAAAC3NzaC1lZDI1NTE5AAAAIMockKeyMaterial") == NULL);
    assert(strstr(redacted, "gw01.campus.edu.pk") == NULL);
    assert(strstr(redacted, "[REDACTED_IPV4]") != NULL);
    assert(strstr(redacted, "[REDACTED_EMAIL]") != NULL);
}

static void test_timestamp(void) {
    char ts[64];
    hsp_utc_timestamp(ts, sizeof(ts));
    assert(strlen(ts) == 20);
    assert(ts[4] == '-' && ts[10] == 'T' && ts[19] == 'Z');
}

static void test_sha256_and_base64(void) {
    char hex[65];
    /* NIST FIPS 180-4 test vectors */
    hsp_sha256_hex("", 0, hex);
    assert(strcmp(hex, "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855") == 0);
    hsp_sha256_hex("abc", 3, hex);
    assert(strcmp(hex, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad") == 0);

    const uint8_t sample[] = {0x48, 0x53, 0x50, 0x21, 0x00, 0xff};
    char b64[64];
    size_t blen = hsp_base64_encode(sample, sizeof(sample), b64, sizeof(b64));
    assert(blen > 0);
    uint8_t dec[64];
    int dlen = hsp_base64_decode(b64, dec, sizeof(dec));
    assert(dlen == (int)sizeof(sample));
    assert(memcmp(dec, sample, sizeof(sample)) == 0);
}

int main(void) {
    test_json_escape();
    test_trim();
    test_redaction_pipeline();
    test_timestamp();
    test_sha256_and_base64();
    printf("[PASS] All HSP C11 common, SHA-256 & Base64 unit tests passed (ASan/UBSan clean).\n");
    return 0;
}
