#!/usr/bin/env bash
# Hardened Server Platform (HSP) — Vault WORM & Off-Site Object-Lock Enforcement
# Enforces layered Write-Once-Read-Many (WORM) protection on hsp-vault:
#   1. Filesystem Immutability: chattr +a (append-only) on active ledgers and chattr +i (immutable)
#      on sealed log segments (.jsonl) & RFC 3161 timestamp tokens (.tsr).
#   2. Restic Append-Only WORM Server: Configures restic/rest-server --append-only --tls.
#   3. Off-Site S3 / MinIO Object Lock Replication: Pushes sealed segments with COMPLIANCE-mode
#      Object Lock retention (default 365 days) when HSP_S3_WORM_BUCKET is configured.
set -euo pipefail

CMD="${1:---enforce-fs}"
VAULT_DIR="${2:-/var/lib/hsp-vault/chain}"
RETENTION_DAYS="${HSP_WORM_RETENTION_DAYS:-365}"

case "$CMD" in
    --enforce-fs)
        mkdir -p "$VAULT_DIR/segments" "$VAULT_DIR/anchors"
        if command -v chattr >/dev/null 2>&1; then
            for ledger in "$VAULT_DIR/chain-ledger.jsonl" "$VAULT_DIR/chain-of-custody.jsonl" "$VAULT_DIR/merkle-checkpoints.jsonl"; do
                touch "$ledger"
                chattr +a "$ledger" 2>/dev/null || true
            done
            find "$VAULT_DIR/segments" -maxdepth 1 -type f -name '*.jsonl' -exec chattr +i {} + 2>/dev/null || true
            find "$VAULT_DIR/anchors" -maxdepth 1 -type f -name '*.tsr' -exec chattr +i {} + 2>/dev/null || true
            echo "[HSP-WORM] Applied chattr +a (ledgers) and chattr +i (sealed segments & TSRs) under $VAULT_DIR"
        else
            echo "[HSP-WORM] WARNING: chattr unavailable on this filesystem."
        fi
        ;;
    --setup-rest-server)
        REPO_ROOT="${HSP_REST_SERVER_DIR:-/var/lib/hsp-vault/restic-worm}"
        mkdir -p "$REPO_ROOT"
        chmod 0700 "$REPO_ROOT"
        cat > /etc/systemd/system/hsp-restic-worm.service <<EOF
[Unit]
Description=HSP Append-Only WORM Restic Backup & Forensic Server
After=network-online.target

[Service]
Type=simple
ExecStart=/usr/local/bin/rest-server --path ${REPO_ROOT} --listen 10.20.0.18:8443 --append-only --private-repos --tls --tls-cert /etc/hsp/tls/hsp-vault.crt --tls-key /etc/hsp/tls/hsp-vault.key
Restart=on-failure
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ReadWritePaths=${REPO_ROOT}

[Install]
WantedBy=multi-user.target
EOF
        systemctl daemon-reload || true
        echo "[HSP-WORM] Configured hsp-restic-worm.service (--append-only --private-repos --tls)."
        ;;
    --replicate-s3-lock)
        BUCKET="${HSP_S3_WORM_BUCKET:-}"
        ENDPOINT="${HSP_S3_ENDPOINT:-}"
        if [[ -z "$BUCKET" ]]; then
            echo "[HSP-WORM] HSP_S3_WORM_BUCKET not set; skipping off-site S3 Object Lock sync."
            exit 0
        fi
        if ! command -v aws >/dev/null 2>&1; then
            echo "[HSP-WORM] ERROR: aws CLI required for S3 Object Lock replication." >&2
            exit 70
        fi
        UNTIL_UTC=$(date -u -d "+${RETENTION_DAYS} days" +"%Y-%m-%dT%H:%M:%SZ" 2>/dev/null || date -u +"%Y-%m-%dT%H:%M:%SZ")
        EP_ARGS=()
        [[ -n "$ENDPOINT" ]] && EP_ARGS=(--endpoint-url "$ENDPOINT")
        for f in "$VAULT_DIR/segments/"*.jsonl "$VAULT_DIR/chain-ledger.jsonl" "$VAULT_DIR/merkle-checkpoints.jsonl"; do
            [[ -f "$f" ]] || continue
            key="hsp-vault/$(basename "$f")"
            aws "${EP_ARGS[@]}" s3api put-object \
                --bucket "$BUCKET" \
                --key "$key" \
                --body "$f" \
                --object-lock-mode COMPLIANCE \
                --object-lock-retain-until-date "$UNTIL_UTC" >/dev/null
        done
        echo "[HSP-WORM] Replicated vault segments to s3://$BUCKET with COMPLIANCE Object Lock until $UNTIL_UTC"
        ;;
    *)
        echo "Usage: $0 [--enforce-fs [vault-dir] | --setup-rest-server | --replicate-s3-lock]" >&2
        exit 64 ;;
esac
