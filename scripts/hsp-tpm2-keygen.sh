#!/usr/bin/env bash
# Hardened Server Platform (HSP) — Hardware TPM 2.0 Key Provisioner (OpenSSL 3 tpm2-openssl Provider)
# Upstream: https://github.com/tpm2-software/tpm2-openssl
# Generates non-exportable hardware-backed ECDSA P-256 signing keys inside /dev/tpmrm0 on Rocky Linux 9
# so even root compromise cannot exfiltrate the vault sealing key or host heartbeat identity key.
# Cleanly falls back to 0600 software ECDSA keys in container/CI environments lacking a vTPM.
set -euo pipefail

KEY_OUT="${1:-/etc/hsp-vault/keys/vault-online-signing.key}"
PUB_OUT="${2:-/etc/hsp-vault/keys/vault-online-signing.pub}"
ENV_OUT="${3:-/etc/hsp-vault/tpm2-signing.env}"

mkdir -p "$(dirname "$KEY_OUT")" "$(dirname "$PUB_OUT")" "$(dirname "$ENV_OUT")"
chmod 0700 "$(dirname "$KEY_OUT")"

if [[ -f "$KEY_OUT" && -f "$PUB_OUT" ]]; then
    echo "[HSP-TPM2] Existing signing keypair preserved: $KEY_OUT"
    exit 0
fi

USE_TPM2=0
if [[ -c /dev/tpmrm0 ]] && openssl list -providers -provider tpm2 -provider default >/dev/null 2>&1; then
    echo "[HSP-TPM2] Hardware/vTPM (/dev/tpmrm0) + OpenSSL 3 tpm2 provider detected."
    if openssl genpkey -provider tpm2 -provider default -algorithm EC -pkeyopt group:P-256 -out "$KEY_OUT" 2>/dev/null; then
        openssl pkey -provider tpm2 -provider default -in "$KEY_OUT" -pubout -out "$PUB_OUT"
        USE_TPM2=1
        echo "[HSP-TPM2] Provisioned hardware-bound non-exportable TPM2 P-256 key: $KEY_OUT"
    fi
fi

if [[ $USE_TPM2 -eq 0 ]]; then
    echo "[HSP-TPM2] No tpm2-openssl provider or /dev/tpmrm0 available; generating 0600 software ECDSA P-256 key."
    openssl ecparam -name prime256v1 -genkey -noout -out "$KEY_OUT"
    openssl ec -in "$KEY_OUT" -pubout -out "$PUB_OUT" 2>/dev/null
fi

chmod 0600 "$KEY_OUT"
chmod 0644 "$PUB_OUT"
cat > "$ENV_OUT" <<EOF
HSP_TPM2_PROVIDER=${USE_TPM2}
HSP_VAULT_SIGNING_KEY=${KEY_OUT}
EOF
chmod 0600 "$ENV_OUT"
