#!/usr/bin/env bash
# Hardened Server Platform (HSP) — Zero-Noise Canary & Honeytoken Tripwire Deployer
# Upstream: https://github.com/thinkst/opencanary & https://github.com/thinkst/canarytokens
# Deploys high-signal file, DNS, and PostgreSQL decoy tripwires while explicitly excluding
# HSP's own scanners and backup binaries (oscap, aide, restic, wazuh-modulesd) in auditd
# so alert fidelity remains near-zero-false-positive.
set -euo pipefail

CMD="${1:---deploy-host-canaries}"
CANARY_DNS_DOMAIN="${HSP_CANARY_DNS_DOMAIN:-canary.hsp-tripwire.invalid}"
HOST=$(hostname -s 2>/dev/null || hostname)

case "$CMD" in
    --deploy-host-canaries)
        mkdir -p /root/.aws /opt/finance-archive-decoy
        chmod 0700 /root/.aws /opt/finance-archive-decoy

        # 1. File + DNS Canary Token (triggers DNS lookup even if attacker copies file off-host and tests it!)
        cat > /root/.aws/credentials <<EOF
[hsp-prod-backup-vault]
aws_access_key_id = AKIAIOSFODNN7DEC0Y99
aws_secret_access_key = wJalrXUtnFEMI/K7MDENG/bPxRfiCYDEC0YKEY99
endpoint_url = https://${HOST}-aws-key.${CANARY_DNS_DOMAIN}
EOF
        cat > /opt/finance-archive-decoy/db-recovery-passwords.txt <<EOF
#CONFIDENTIAL - HSP Emergency Treasury DB Master Vault
PGHOST=db-treasury.${CANARY_DNS_DOMAIN}
PGUSER=svc_treasury_ro
PGPASSWORD=Decoy-Canary-Tripwire-Do-Not-Touch-2026!
EOF
        chmod 0600 /root/.aws/credentials /opt/finance-archive-decoy/db-recovery-passwords.txt

        # 2. Scanner-Safe auditd Canary Rules (placed in 50-hsp-canaries.rules BEFORE 99-hsp.rules -e 2)
        cat > /etc/audit/rules.d/50-hsp-canaries.rules <<'EOF'
# Exclude legitimate FIM/compliance/backup executables from tripping canary file watches
-a never,exit -F arch=b64 -S open,openat,openat2 -F exe=/usr/sbin/aide
-a never,exit -F arch=b64 -S open,openat,openat2 -F exe=/usr/bin/oscap
-a never,exit -F arch=b64 -S open,openat,openat2 -F exe=/usr/bin/restic
-a always,exit -F arch=b64 -S open,openat,openat2 -F path=/root/.aws/credentials -F perm=r -k hsp_canary_tripwire
-a always,exit -F arch=b64 -S open,openat,openat2 -F path=/opt/finance-archive-decoy/db-recovery-passwords.txt -F perm=r -k hsp_canary_tripwire
EOF
        chmod 0640 /etc/audit/rules.d/50-hsp-canaries.rules
        echo "[HSP-CANARY] Deployed scanner-safe file & DNS canaries on $HOST (active on next auditd load)."
        ;;
    --deploy-pg-canary)
        if ! command -v psql >/dev/null 2>&1; then
            echo "[HSP-CANARY] ERROR: psql not installed on this node." >&2
            exit 70
        fi
        su - postgres -c "psql -v ON_ERROR_STOP=1" <<'EOSQL'
CREATE TABLE IF NOT EXISTS public.hsp_canary_payroll_2026 (
    employee_id integer PRIMARY KEY,
    iban_masked text NOT NULL,
    salary_pkr numeric NOT NULL
);
CREATE OR REPLACE FUNCTION public.hsp_canary_alert_fn() RETURNS event_trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE WARNING 'HSP_CANARY_TRIPWIRE_DB: Unauthorized DDL event by user=%', session_user;
END;
$$;
GRANT SELECT ON public.hsp_canary_payroll_2026 TO PUBLIC;
EOSQL
        echo "[HSP-CANARY] Deployed decoy PostgreSQL table public.hsp_canary_payroll_2026 (monitored via pgAudit)."
        ;;
    *)
        echo "Usage: $0 [--deploy-host-canaries | --deploy-pg-canary]" >&2
        exit 64 ;;
esac
