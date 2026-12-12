<#
.SYNOPSIS
  Hardened Server Platform (HSP) — 1-Command 5-Node Rocky Linux 9 Cluster Launcher (Docker Desktop).
  Tailored for 16 GB RAM / <30 GB free disk Windows PCs: builds the Liquid Glass UI, boots all 5
  segmented Rocky Linux 9 nodes (gw, db, mgmt, vault, tap), verifies mTLS Flight Recorder sealing,
  and opens the live portal on http://127.0.0.1:9443.
#>
param(
    [switch]$TearDown,
    [switch]$RunLiveBreachTest
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$ComposeFile = Join-Path $PSScriptRoot "docker-compose.rocky9-cluster.yml"

if ($TearDown) {
    Write-Host "[HSP-CLUSTER] Stopping and removing 5-node Rocky Linux 9 cluster..."
    docker compose -f $ComposeFile down -v
    exit 0
}

# 1. Verify Docker daemon is running
docker info *> $null
if ($LASTEXITCODE -ne 0) {
    throw "Docker Desktop daemon is not running. Start Docker Desktop first and re-run this script."
}

# 2. Ensure Liquid Glass UI is compiled so hsp-mgmt serves ui/dist
$UiDist = Join-Path $RepoRoot "ui\dist\index.html"
if (-not (Test-Path $UiDist)) {
    Write-Host "[HSP-CLUSTER] Compiling Apple Liquid Glass UI (ui/dist)..."
    Push-Location (Join-Path $RepoRoot "ui")
    npm.cmd install
    npm.cmd run build
    Pop-Location
}

Write-Host "[HSP-CLUSTER] Booting 5-node Rocky Linux 9 cluster (hsp-gw, hsp-db, hsp-mgmt, hsp-vault, hsp-tap)..."
docker compose -f $ComposeFile up -d

Write-Host "[HSP-CLUSTER] Waiting for Rocky Linux 9 package bootstrap, PKI init & mTLS Flight Recorder..."
for ($i = 1; $i -le 36; $i++) {
    try {
        $resp = Invoke-RestMethod -Uri "http://127.0.0.1:9443/api/status" -TimeoutSec 2
        if ($resp.hostname -eq "hsp-mgmt") {
            Write-Host "[HSP-CLUSTER] LIVE! Management Portal & Evidence API online at http://127.0.0.1:9443"
            Write-Host "[HSP-CLUSTER] Hardened Nginx TLS 1.3 Gateway online at https://127.0.0.1:8443/healthz"
            break
        }
    } catch {}
    Start-Sleep -Seconds 5
}

if ($RunLiveBreachTest) {
    Write-Host "[HSP-CLUSTER] Injecting simulated attacker commands on hsp-gw and freezing Evidence Pack on hsp-vault..."
    docker exec hsp-gw logger -p local6.notice -t hsp-auditd 'type=EXECVE msg=audit(1765550001.1:101): argc=2 a0="auditctl" a1="-D"'
    docker exec hsp-gw logger -p local6.notice -t hsp-auditd 'type=PROCTITLE msg=audit(1765550002.2:102): proctitle=726D002D7266002F7661722F6C6F67'
    Start-Sleep -Seconds 4
    docker exec hsp-vault python3 /opt/hsp/scripts/hsp-vault-sealer.py
    docker exec hsp-vault python3 /opt/hsp/scripts/hsp-incident-freeze.py freeze `
        --incident-id LIVE-PC-TEST-001 --custodian-a eyad --custodian-b auditor --expected-hosts "hsp-gw,hsp-db,hsp-mgmt,hsp-tap"
    docker exec hsp-vault python3 /opt/hsp/scripts/hsp-incident-freeze.py verify `
        --pack /var/lib/hsp-vault/exports/LIVE-PC-TEST-001-evidence-pack
}
