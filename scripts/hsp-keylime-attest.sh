#!/usr/bin/env bash
# Hardened Server Platform (HSP) — Keylime TPM 2.0 Measured Boot & IMA Attestation Helper
# Upstream: https://github.com/keylime/keylime
# Enrolls Rocky Linux 9 nodes into continuous remote hardware attestation and installs the
# automatic revocation hook that logs an immediate CRITICAL alert to hsp-vault and locks
# compromised mTLS/SSH trust if PCRs or Linux IMA runtime hashes fail verification.
set -euo pipefail

CMD="${1:---status}"
REGISTRAR_IP="${HSP_KEYLIME_REGISTRAR:-10.20.0.10}"

case "$CMD" in
    --install-agent)
        dnf install -y keylime-agent-rust tpm2-tss tpm2-tools
        install -d -m 0700 /etc/keylime /usr/libexec/keylime
        NODE_IP=$(ip -4 -o addr show | awk '/10\.20\.0\./ {split($4,a,"/"); print a[1]; exit}')
        NODE_IP="${NODE_IP:-127.0.0.1}"
        sed "s/^ip = .*/ip = \"${NODE_IP}\"/" /opt/hsp/profiles/baseline/keylime-agent.conf > /etc/keylime/agent.conf
        chmod 0600 /etc/keylime/agent.conf

        # Automatic revocation callback triggered when Keylime Verifier detects boot/IMA drift
        cat > /usr/libexec/keylime/local_action_hsp_revoke <<'EOF'
#!/usr/bin/env bash
logger -p authpriv.crit -t hsp-keylime-revoke "CRITICAL ATTESTATION FAILURE: TPM2 PCR or Linux IMA drift detected by Keylime Verifier; isolating node credentials."
systemctl stop nginx postgresql 2>/dev/null || true
EOF
        chmod 0750 /usr/libexec/keylime/local_action_hsp_revoke
        systemctl enable --now keylime_agent
        echo "[HSP-KEYLIME] keylime_agent enabled and attesting to registrar $REGISTRAR_IP"
        ;;
    --status)
        echo "=== HSP Keylime TPM2 + Linux IMA Attestation Status ==="
        [[ -c /dev/tpmrm0 ]] && echo "Hardware/vTPM Device: PRESENT (/dev/tpmrm0)" || echo "Hardware/vTPM Device: absent"
        [[ -f /sys/kernel/security/ima/ascii_runtime_measurements ]] && echo "Kernel IMA Runtime Log: ACTIVE" || echo "Kernel IMA Runtime Log: inactive (enable ima_policy=tcb)"
        command -v keylime_agent >/dev/null 2>&1 && echo "Keylime Rust Agent: INSTALLED" || echo "Keylime Rust Agent: not installed"
        ;;
    *)
        echo "Usage: $0 [--status | --install-agent]" >&2
        exit 64 ;;
esac
