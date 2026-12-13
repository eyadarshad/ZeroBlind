<#
.SYNOPSIS
  Hardened Server Platform (HSP) — Native Windows Hyper-V 4-VM Rocky Linux 9 Lab Builder.
  Requires ZERO VMware license and ZERO third-party mkisofs.exe (uses built-in Windows IMAPI2 COM
  to author bootable OEMDRV Kickstart Seed ISOs with shared Cluster PKI!).
  Right-sized for a 16 GB RAM / ~30 GB free-disk Windows PC:
    - hsp-gw    (1536 MB RAM, Dynamic 24 GB VHDX, UEFI Secure Boot + vTPM)
    - hsp-db    (1536 MB RAM, Dynamic 24 GB VHDX, Zero public NIC, VLAN 20 + VLAN 30 only)
    - hsp-mgmt  (2048 MB RAM, Dynamic 28 GB VHDX, Bastion + Liquid Glass Portal)
    - hsp-vault (1536 MB RAM, Dynamic 28 GB VHDX, Ingest-Only Flight Recorder, sshd masked)
#>
param(
    [string]$LabRoot = "D:\EyadOS-Linux\HyperV-Lab",
    [string]$RockyIsoPath = "",
    [switch]$DownloadRockyIso,
    [switch]$BuildSeedIsosOnly
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

function New-NativeIsoFromDirectory {
    param(
        [Parameter(Mandatory)][string]$SourceDir,
        [Parameter(Mandatory)][string]$DestinationIso,
        [string]$VolumeName = "OEMDRV"
    )
    $fsi = New-Object -ComObject IMAPI2FS.MsftFileSystemImage
    $fsi.FileSystemsToCreate = 7 # ISO9660 + Joliet + UDF (readable by Linux Anaconda Kickstart!)
    $fsi.VolumeName = $VolumeName
    $fsi.FreeMediaBlocks = 0
    $fsi.Root.AddTree($SourceDir, $false)
    $result = $fsi.CreateResultImage()
    $stream = $result.ImageStream

    # Helper inline C# to stream COM IStream directly to disk without third-party tools
    if (-not ("HspIsoWriter" -as [type])) {
        Add-Type -TypeDefinition @"
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
public static class HspIsoWriter {
    public static void WriteStream(object comStream, string outPath) {
        IStream stream = (IStream)comStream;
        byte[] buf = new byte[65536];
        IntPtr pcbRead = Marshal.AllocHGlobal(sizeof(int));
        try {
            using (FileStream fs = new FileStream(outPath, FileMode.Create, FileAccess.Write)) {
                while (true) {
                    stream.Read(buf, buf.Length, pcbRead);
                    int read = Marshal.ReadInt32(pcbRead);
                    if (read <= 0) break;
                    fs.Write(buf, 0, read);
                }
            }
        } finally {
            Marshal.FreeHGlobal(pcbRead);
        }
    }
}
"@
    }
    try {
        [HspIsoWriter]::WriteStream($stream, $DestinationIso)
    } finally {
        if ($null -ne $stream) { [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($stream) }
        if ($null -ne $result) { [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($result) }
        if ($null -ne $fsi)    { [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($fsi) }
        [GC]::Collect()
        [GC]::WaitForPendingFinalizers()
    }
}

$SeedDir = Join-Path $LabRoot "seed-isos"
$IsoDir  = Join-Path $LabRoot "iso"
$VmDir   = Join-Path $LabRoot "vms"
$PkiDir  = Join-Path $LabRoot ".cluster-pki"
New-Item -ItemType Directory -Force -Path $SeedDir, $IsoDir, $VmDir, $PkiDir | Out-Null

# 1. Generate Unified Cluster Root CA + Isolated Per-Node Bundles via Git Bash + hsp-pki-init.sh
$GitBash = "C:\Program Files\Git\bin\bash.exe"
if (Test-Path $GitBash) {
    $PkiUnix = ($PkiDir -replace '\\', '/') -replace '^([A-Za-z]):', '/$1'
    $RepoUnix = ($RepoRoot -replace '\\', '/') -replace '^([A-Za-z]):', '/$1'
    & $GitBash -c "bash '$RepoUnix/scripts/hsp-pki-init.sh' '$PkiUnix'"
}

# 2. Build Native OEMDRV Kickstart Seed ISOs for all 4 core VMs + hsp-tap
$Roles = @("gw", "db", "mgmt", "vault", "tap")
foreach ($r in $Roles) {
    $vmName = "hsp-$r"
    $stage = Join-Path $env:TEMP "hsp-hyperv-seed-$vmName"
    if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
    New-Item -ItemType Directory -Force -Path (Join-Path $stage "hsp") | Out-Null

    Copy-Item (Join-Path $RepoRoot "build\kickstart\$vmName.ks") (Join-Path $stage "ks.cfg") -Force
    foreach ($dir in @("ansible", "build", "evidence", "policy", "profiles", "scripts", "src", "tests", "docs")) {
        $s = Join-Path $RepoRoot $dir
        if (Test-Path $s) { Copy-Item $s (Join-Path $stage "hsp\$dir") -Recurse -Force }
    }
    $uiDist = Join-Path $RepoRoot "ui\dist"
    if (Test-Path $uiDist) {
        New-Item -ItemType Directory -Force -Path (Join-Path $stage "hsp\ui") | Out-Null
        Copy-Item $uiDist (Join-Path $stage "hsp\ui\dist") -Recurse -Force
    }
    Copy-Item (Join-Path $RepoRoot "Makefile") (Join-Path $stage "hsp\Makefile") -Force

    $bundleSrc = Join-Path $PkiDir "bundles\$vmName"
    if (Test-Path $bundleSrc) {
        Copy-Item $bundleSrc (Join-Path $stage "hsp\pki-node") -Recurse -Force
    }

    $isoOut = Join-Path $SeedDir "$vmName-oemdrv.iso"
    New-NativeIsoFromDirectory -SourceDir $stage -DestinationIso $isoOut -VolumeName "OEMDRV"
    Remove-Item -Recurse -Force $stage
    Write-Host "[HSP-SEED-ISO] Created native OEMDRV Kickstart ISO: $isoOut"
}

if ($BuildSeedIsosOnly) {
    Write-Host "[HSP-SEED-ISO] All 5 OEMDRV Kickstart ISOs generated at $SeedDir"
    exit 0
}

# 3. Ensure Hyper-V PowerShell cmdlets & Administrator elevation
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    throw "Run PowerShell as Administrator to create Hyper-V Virtual Switches and Gen-2 UEFI VMs (OEMDRV Seed ISOs are already built at $SeedDir!)."
}
if (-not (Get-Command New-VM -ErrorAction SilentlyContinue)) {
    throw "Hyper-V PowerShell module not enabled. Run in Admin PowerShell: Enable-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V-All -All"
}

if ($DownloadRockyIso -and [string]::IsNullOrWhiteSpace($RockyIsoPath)) {
    $RockyIsoPath = Join-Path $IsoDir "Rocky-9-latest-x86_64-minimal.iso"
    if (-not (Test-Path $RockyIsoPath)) {
        $url = "https://download.rockylinux.org/pub/rocky/9/isos/x86_64/Rocky-9-latest-x86_64-minimal.iso"
        Write-Host "[HSP-HYPERV] Downloading Rocky Linux 9 Minimal ISO (~1.7 GB) to $RockyIsoPath ..."
        curl.exe -L -o $RockyIsoPath $url
    }
}

# 4. Create Isolated Hyper-V Virtual Switches (Mgmt VLAN 20, Private DB VLAN 30, Quarantine VLAN 999)
foreach ($sw in @("HSP-Mgmt-VLAN20", "HSP-Data-VLAN30", "HSP-Quarantine-VLAN999")) {
    if (-not (Get-VMSwitch -Name $sw -ErrorAction SilentlyContinue)) {
        $type = if ($sw -eq "HSP-Mgmt-VLAN20") { "Internal" } else { "Private" }
        New-VMSwitch -Name $sw -SwitchType $type | Out-Null
        Write-Host "[HSP-HYPERV] Created isolated virtual switch: $sw ($type)"
    }
}
$DefaultSwitch = if (Get-VMSwitch -Name "Default Switch" -ErrorAction SilentlyContinue) { "Default Switch" } else { "HSP-Mgmt-VLAN20" }

# 5. Provision 4 Core Gen-2 UEFI Secure Boot + vTPM VMs (6.5 GB total RAM footprint)
$Specs = @(
    @{ Name = "hsp-gw";    RamMB = 1536; DiskGB = 48; Switches = @($DefaultSwitch, "HSP-Mgmt-VLAN20", "HSP-Data-VLAN30") },
    @{ Name = "hsp-db";    RamMB = 1536; DiskGB = 48; Switches = @("HSP-Mgmt-VLAN20", "HSP-Data-VLAN30") },
    @{ Name = "hsp-mgmt";  RamMB = 2048; DiskGB = 48; Switches = @("HSP-Mgmt-VLAN20", $DefaultSwitch) },
    @{ Name = "hsp-vault"; RamMB = 1536; DiskGB = 48; Switches = @("HSP-Mgmt-VLAN20") }
)

foreach ($s in $Specs) {
    $n = $s.Name
    if (Get-VM -Name $n -ErrorAction SilentlyContinue) {
        Write-Host "[HSP-HYPERV] VM '$n' already exists; skipping creation."
        continue
    }
    $vhdx = Join-Path $VmDir "$n\$n.vhdx"
    New-Item -ItemType Directory -Force -Path (Split-Path $vhdx) | Out-Null
    New-VM -Name $n -Path $VmDir -Generation 2 -MemoryStartupBytes ($s.RamMB * 1MB) -NewVHDPath $vhdx -NewVHDSizeBytes ($s.DiskGB * 1GB) -SwitchName $s.Switches[0] | Out-Null
    Set-VMMemory -VMName $n -DynamicMemoryEnabled $false -StartupBytes ($s.RamMB * 1MB)
    Set-VM -VMName $n -AutomaticStopAction ShutDown
    Set-VMProcessor -VMName $n -Count 2
    Set-VMFirmware -VMName $n -EnableSecureBoot On -SecureBootTemplate "MicrosoftUEFICertificateAuthority"

    for ($idx = 1; $idx -lt $s.Switches.Count; $idx++) {
        Add-VMNetworkAdapter -VMName $n -SwitchName $s.Switches[$idx]
    }

    # Enable Hyper-V Virtual TPM 2.0 for LUKS2 Clevis PCR7 auto-unlock & tpm2-openssl vault signing
    try {
        $owner = Get-HgsGuardian -Name "UntrustedGuardian" -ErrorAction SilentlyContinue
        if (-not $owner) { $owner = New-HgsGuardian -Name "UntrustedGuardian" -GenerateCertificates }
        $kp = New-HgsKeyProtector -Owner $owner -AllowUntrustedRoot
        Set-VMKeyProtector -VMName $n -KeyProtector $kp.RawData
        Enable-VMTPM -VMName $n
    } catch {
        Write-Warning "vTPM setup skipped on $n ($($_.Exception.Message)); LUKS2 will fall back cleanly."
    }

    if ($RockyIsoPath -and (Test-Path $RockyIsoPath)) {
        Add-VMDvdDrive -VMName $n -Path $RockyIsoPath
    }
    Add-VMDvdDrive -VMName $n -Path (Join-Path $SeedDir "$n-oemdrv.iso")
    Write-Host "[HSP-HYPERV] Provisioned UEFI Secure Boot VM '$n' ($($s.RamMB) MB RAM, Dynamic $($s.DiskGB) GB VHDX)"
}

Write-Host "`n[HSP-HYPERV] Ready! Start VMs with: Start-VM hsp-vault, hsp-mgmt, hsp-db, hsp-gw"
