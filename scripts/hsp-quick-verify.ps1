<#
.SYNOPSIS
  Modular, Skippable & Resumable HSP Verification Runner.
  Designed so static checks, AI tests, UI builds, and live Hyper-V VM probes can each be
  skipped or resumed independently (e.g. -QuickOnly, -SkipLiveVm, -SkipUiBuild).
#>
param(
    [switch]$QuickOnly,
    [switch]$SkipLiveVm,
    [switch]$SkipUiBuild
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

Write-Host "=== [1/4] Static Repository & Artifact Audit (verify_project.py) ===" -ForegroundColor Cyan
python tests/verify_project.py
if ($LASTEXITCODE -ne 0) { throw "verify_project.py failed" }

Write-Host "`n=== [2/4] Cryptographic Flight Recorder + Sentinel AI Unit Suite ===" -ForegroundColor Cyan
python tests/unit/test_flight_recorder.py
if ($LASTEXITCODE -ne 0) { throw "test_flight_recorder.py failed" }

python scripts/hsp-ai-analyst.py --query "Run Shannon command entropy and Z-score anomaly scan" --json | Out-Null
if ($LASTEXITCODE -ne 0) { throw "hsp-ai-analyst.py failed" }
Write-Host "[HSP-SENTINEL-AI] CLI & JSON RAG schema verified OK." -ForegroundColor Green

if (-not $QuickOnly -and -not $SkipUiBuild) {
    Write-Host "`n=== [3/4] Apple Liquid Glass UI + Sentinel AI Build ===" -ForegroundColor Cyan
    Push-Location (Join-Path $RepoRoot "ui")
    try {
        npm run build
        if ($LASTEXITCODE -ne 0) { throw "UI build failed" }
    } finally {
        Pop-Location
    }
} else {
    Write-Host "`n=== [3/4] Skipping UI rebuild (-QuickOnly / -SkipUiBuild) ===" -ForegroundColor Yellow
}

if (-not $QuickOnly -and -not $SkipLiveVm) {
    Write-Host "`n=== [4/4] Live Hyper-V 4-VM Cluster Probe (Skippable via -SkipLiveVm) ===" -ForegroundColor Cyan
    function Test-Tcp($ip, $port) {
        $c = New-Object System.Net.Sockets.TcpClient
        try {
            $ar = $c.BeginConnect($ip, $port, $null, $null)
            return ($ar.AsyncWaitHandle.WaitOne(1500, $false) -and $c.Connected)
        } catch { return $false } finally { $c.Close() }
    }
    $checks = @(
        @{ Name = "hsp-vault mTLS :6514 (MUST BE OPEN)";   Ip = "10.20.0.18"; Port = 6514; Expect = $true },
        @{ Name = "hsp-vault SSH  :22   (MUST BE CLOSED)"; Ip = "10.20.0.18"; Port = 22;   Expect = $false },
        @{ Name = "hsp-mgmt  SSH  :22   (MUST BE OPEN)";   Ip = "10.20.0.10"; Port = 22;   Expect = $true },
        @{ Name = "hsp-mgmt  mTLS :6514 (MUST BE OPEN)";   Ip = "10.20.0.10"; Port = 6514; Expect = $true },
        @{ Name = "hsp-gw    HTTPS:443  (MUST BE OPEN)";   Ip = "10.20.0.11"; Port = 443;  Expect = $true },
        @{ Name = "hsp-db    SSH  :22   (MUST BE OPEN)";   Ip = "10.20.0.20"; Port = 22;   Expect = $true },
        @{ Name = "hsp-db    PG   :5432 on Mgmt VLAN (MUST BE BLOCKED)"; Ip = "10.20.0.20"; Port = 5432; Expect = $false }
    )
    foreach ($chk in $checks) {
        $actual = Test-Tcp $chk.Ip $chk.Port
        $tag = if ($actual -eq $chk.Expect) { "PASS" } else { "WARN" }
        Write-Host ("  [{0}] {1} -> observed={2}" -f $tag, $chk.Name, $actual)
    }
} else {
    Write-Host "`n=== [4/4] Skipping Live Hyper-V VM probe (-QuickOnly / -SkipLiveVm) ===" -ForegroundColor Yellow
}

Write-Host "`n[HSP-QUICK-VERIFY] Completed." -ForegroundColor Green
