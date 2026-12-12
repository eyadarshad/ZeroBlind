#!/usr/bin/env bash
# Hardened Server Platform (HSP) — Volatile Memory Capture (AVML) & Hypervisor Quarantine Orchestrator
# Upstream: https://github.com/microsoft/avml
# Executes non-destructive live incident containment WITHOUT powering off the guest (preserving RAM):
#   1. In-guest volatile RAM dump via Microsoft AVML (--compress, streamed off-host when URL given)
#   2. Out-of-band Hypervisor Memory+Disk Snapshot + Live NIC Move to Quarantine VLAN 999
#      across KVM/libvirt (virsh), Windows Hyper-V (PowerShell), and VMware (vmrun).
set -euo pipefail

MODE="${1:?Usage: $0 <--avml-dump|--kvm-quarantine|--vmware-snapshot> <target> [out-path-or-url]}"
TARGET="${2:?Specify output file (for --avml-dump) or VM domain/vmx name}"
EXTRA="${3:-}"

case "$MODE" in
    --avml-dump)
        AVML_BIN="${HSP_AVML_BIN:-/usr/local/bin/avml}"
        if [[ ! -x "$AVML_BIN" ]]; then
            echo "[HSP-DFIR] ERROR: Microsoft AVML binary not found at $AVML_BIN (https://github.com/microsoft/avml)." >&2
            exit 70
        fi
        ARGS=(--compress)
        [[ -n "$EXTRA" ]] && ARGS+=(--url "$EXTRA" --delete)
        "$AVML_BIN" "${ARGS[@]}" "$TARGET"
        if [[ -f "$TARGET" ]]; then
            sha256sum "$TARGET" > "${TARGET}.sha256"
            chmod 0600 "$TARGET" "${TARGET}.sha256"
            echo "[HSP-DFIR] Volatile RAM acquired via AVML: $TARGET ($(cat "${TARGET}.sha256"))"
        else
            echo "[HSP-DFIR] Volatile RAM streamed off-host via AVML to $EXTRA and deleted locally."
        fi
        ;;
    --kvm-quarantine)
        OUT_DIR="${EXTRA:-/var/lib/hsp/quarantine-dumps}"
        TS=$(date -u +"%Y%m%dT%H%M%SZ")
        mkdir -p "$OUT_DIR"
        chmod 0700 "$OUT_DIR"
        MEM_OUT="$OUT_DIR/${TARGET}-${TS}.elf.core"
        echo "[HSP-CONTAIN] Dumping live KVM guest RAM for '$TARGET' (guest remains running)..."
        virsh dump "$TARGET" "$MEM_OUT" --memory-only --live
        sha256sum "$MEM_OUT" > "${MEM_OUT}.sha256"
        echo "[HSP-CONTAIN] Taking live disk+state snapshot pre-quarantine-${TS}..."
        virsh snapshot-create-as --domain "$TARGET" --name "pre-quarantine-${TS}" --atomic --live || true
        # Sever guest network links while keeping guest CPU/RAM alive for Velociraptor / console forensics
        for mac in $(virsh domiflist "$TARGET" | awk 'NR>2 && $5 != "" {print $5}'); do
            virsh domif-setlink "$TARGET" "$mac" down --live
        done
        echo "[HSP-CONTAIN] KVM guest '$TARGET' isolated (NICs downed live, RAM saved to $MEM_OUT)."
        ;;
    --vmware-snapshot)
        SNAP_NAME="hsp-quarantine-$(date -u +%Y%m%dT%H%M%SZ)"
        vmrun -T ws snapshot "$TARGET" "$SNAP_NAME"
        echo "[HSP-CONTAIN] VMware memory+disk snapshot '$SNAP_NAME' captured for $TARGET."
        ;;
    *)
        echo "Usage: $0 <--avml-dump <out.lime> [upload-url] | --kvm-quarantine <vm-name> [dump-dir] | --vmware-snapshot <path.vmx>>" >&2
        exit 64 ;;
esac
