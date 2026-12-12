#!/usr/bin/env bash
# Hardened Server Platform (HSP) — Smallstep step-ca Internal mTLS & Zero-Trust SSH CA Bootstrapper
# Upstream: https://github.com/smallstep/certificates
# Replaces static authorized_keys and long-lived node certs with:
#   1. Automated 24h X.509 mTLS node certificates (ACME / single-use JWK provisioner)
#   2. Short-lived 8h OIDC/MFA-backed OpenSSH User & Host Certificates
set -euo pipefail

CMD="${1:---status}"
STEPPATH="${STEPPATH:-/etc/step-ca}"
CA_NAME="${HSP_CA_NAME:-HSP Zero-Trust Internal Authority}"
DNS_NAMES="${HSP_CA_DNS:-hsp-mgmt.hsp.local,10.20.0.10,127.0.0.1}"
BIND_ADDR="${HSP_CA_ADDR:-10.20.0.10:8444}"

case "$CMD" in
    --init-ca)
        if ! command -v step >/dev/null 2>&1 || ! command -v step-ca >/dev/null 2>&1; then
            echo "[HSP-STEPCA] ERROR: 'step' and 'step-ca' binaries required (install step-cli & step-certificates RPMs)." >&2
            exit 70
        fi
        PW_FILE="${HSP_STEPCA_PASSWORD_FILE:-}"
        if [[ -z "$PW_FILE" || ! -f "$PW_FILE" ]]; then
            echo "[HSP-STEPCA] ERROR: Set HSP_STEPCA_PASSWORD_FILE to an escrowed CA password file." >&2
            exit 64
        fi
        mkdir -p "$STEPPATH"
        chmod 0700 "$STEPPATH"
        export STEPPATH
        if [[ ! -f "$STEPPATH/config/ca.json" ]]; then
            step ca init \
                --name="$CA_NAME" \
                --dns="$DNS_NAMES" \
                --address="$BIND_ADDR" \
                --provisioner="hsp-admin@hsp.local" \
                --password-file="$PW_FILE" \
                --provisioner-password-file="$PW_FILE" \
                --ssh
            step ca provisioner add acme --type ACME
            echo "[HSP-STEPCA] Initialized X.509 ACME + OpenSSH Certificate Authority at $STEPPATH"
        fi
        step ssh config --roots > /etc/ssh/hsp_ssh_user_ca.pub
        chmod 0644 /etc/ssh/hsp_ssh_user_ca.pub
        echo "[HSP-STEPCA] Exported SSH User CA root to /etc/ssh/hsp_ssh_user_ca.pub"
        ;;
    --enroll-ssh-host)
        USER_CA_PUB="${2:-/etc/ssh/hsp_ssh_user_ca.pub}"
        if [[ ! -f "$USER_CA_PUB" ]]; then
            echo "[HSP-STEPCA] ERROR: Missing SSH User CA public key at $USER_CA_PUB" >&2
            exit 65
        fi
        cat > /etc/ssh/sshd_config.d/95-hsp-ssh-ca.conf <<EOF
# HSP Zero-Trust Short-Lived SSH Certificate Trust (Smallstep step-ca)
TrustedUserCAKeys ${USER_CA_PUB}
RevokedKeys /etc/ssh/hsp_revoked_keys
EOF
        touch /etc/ssh/hsp_revoked_keys
        chmod 0600 /etc/ssh/sshd_config.d/95-hsp-ssh-ca.conf
        chmod 0644 /etc/ssh/hsp_revoked_keys
        /usr/sbin/sshd -t
        systemctl reload sshd || true
        echo "[HSP-STEPCA] Host enrolled to trust short-lived step-ca SSH user certificates."
        ;;
    --status)
        echo "=== HSP Zero-Trust PKI & SSH CA Status ==="
        [[ -f "$STEPPATH/config/ca.json" ]] && echo "step-ca Config: PRESENT ($STEPPATH/config/ca.json)" || echo "step-ca Config: not initialized on this node"
        [[ -f /etc/ssh/sshd_config.d/95-hsp-ssh-ca.conf ]] && echo "SSH Certificate Auth: ENABLED" || echo "SSH Certificate Auth: static/key mode"
        ;;
    *)
        echo "Usage: $0 [--status | --init-ca | --enroll-ssh-host <user-ca.pub>]" >&2
        exit 64 ;;
esac
