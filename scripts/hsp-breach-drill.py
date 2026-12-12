#!/usr/bin/env python3
"""
Hardened Server Platform (HSP) — 1-Click Purple-Team Cyber-Insurance Breach Simulator
Inspired by: https://github.com/redcanaryco/atomic-red-team

Executes a safe, deterministic, end-to-end adversary emulation and post-breach forensic
reconstruction drill producing a cryptographically verified Incident Evidence Pack:
  - Simulates web/daemon RCE (auid=unset), canary tripwire access (/root/.aws/credentials),
    auditctl -D rejection (-e 2), 1.0 MiB outbound exfiltration from hsp-gw captured by
    Out-of-Band Zeek tap (while proving 0 unauthorized sessions & 0 bytes from hsp-db!),
    hex-encoded kernel PROCTITLE 'rm -rf /var/log', and permanent telemetry kill.
  - Seals segments into both the SHA-256 hash chain AND an RFC 6962 / C2SP Merkle Transparency
    Log (verifying O(log N) Merkle inclusion & append-only consistency proofs!).
  - Generates an Underwriter-Ready Evidence Pack and runs full fail-closed cryptographic verification.
"""
import argparse
import importlib.util
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"


def _load(name: str):
    p = SCRIPTS / name
    spec = importlib.util.spec_from_file_location(p.stem.replace("-", "_"), p)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _gen_ec(priv: Path, pub: Path):
    subprocess.run(["openssl", "ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", str(priv)], check=True)
    subprocess.run(["openssl", "ec", "-in", str(priv), "-pubout", "-out", str(pub)], check=True, stderr=subprocess.DEVNULL)


def run_simulation(out_base: Path, drill_id: str) -> Path:
    sealer = _load("hsp-vault-sealer.py")
    freezer = _load("hsp-incident-freeze.py")
    hb_mod = _load("hsp-heartbeat.py")
    zeek_mod = _load("hsp-zeek-exfil-summarizer.py")
    merkle = _load("hsp-merkle-transparency.py")

    out_base.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        td = Path(tmp)
        ingest = td / "ingest"
        vault = td / "vault"
        keys = td / "keys"
        host_pubs = td / "host-keys"
        for d in (ingest, vault, keys, host_pubs):
            d.mkdir()

        vault_priv, vault_pub = keys / "vault.key", out_base / f"{drill_id}-vault-verify.pub"
        gw_priv, gw_pub = keys / "gw.key", host_pubs / "hsp-gw.pub"
        db_priv, db_pub = keys / "db.key", host_pubs / "hsp-db.pub"
        mgmt_priv, mgmt_pub = keys / "mgmt.key", host_pubs / "hsp-mgmt.pub"
        _gen_ec(vault_priv, vault_pub)
        _gen_ec(gw_priv, gw_pub)
        _gen_ec(db_priv, db_pub)
        _gen_ec(mgmt_priv, mgmt_pub)

        # Stage 1: Healthy pre-breach baseline across gw, db, mgmt -> Checkpoint T1
        for host, ip, priv, role in (
            ("hsp-gw", "10.20.0.11", gw_priv, "gw"),
            ("hsp-db", "10.20.0.20", db_priv, "db"),
            ("hsp-mgmt", "10.20.0.10", mgmt_priv, "mgmt"),
        ):
            hb = hb_mod.build_heartbeat(
                priv, td / f"{host}.seq",
                host_override=host, role_override=role,
                boot_id_override=f"boot-{host}-01", selinux_override="1", audit_override="2",
                host_utc_override="2026-12-12T14:00:00Z",
            )
            (ingest / f"{ip}.jsonl").write_text(json.dumps({
                "vault_receipt_utc": "2026-12-12T14:00:00Z",
                "peer_ip": ip,
                "host": host,
                "program": "hsp-heartbeat",
                "msg": json.dumps(hb),
            }) + "\n", encoding="utf-8")

        sealer.seal_once(ingest, vault, vault_priv, "")
        segs_t1 = [p.read_bytes() for p in sorted((vault / "segments").glob("*.jsonl"))]
        root_t1 = merkle.compute_merkle_root(segs_t1)
        size_t1 = len(segs_t1)

        # Stage 2: Simulated AI-speed intrusion on hsp-gw (while hsp-db & hsp-mgmt stay healthy)
        rm_hex = b"rm\x00-rf\x00/var/log".hex().upper()
        gw_attack_events = [
            json.dumps({
                "vault_receipt_utc": "2026-12-12T14:01:12Z",
                "peer_ip": "10.20.0.11",
                "host": "hsp-gw",
                "program": "hsp-auditd",
                "msg": 'type=SYSCALL key="hsp_canary_tripwire" exe="/usr/bin/cat" path="/root/.aws/credentials" auid=4294967295',
            }),
            json.dumps({
                "vault_receipt_utc": "2026-12-12T14:01:18Z",
                "peer_ip": "10.20.0.11",
                "host": "hsp-gw",
                "program": "hsp-auditd",
                "msg": 'type=EXECVE msg=audit(1765548078.11:901): argc=2 a0="auditctl" a1="-D"',
            }),
            json.dumps({
                "vault_receipt_utc": "2026-12-12T14:01:26Z",
                "peer_ip": "10.20.0.11",
                "host": "hsp-gw",
                "program": "hsp-laurel",
                "msg": '{"SYSCALL":{"key":"hsp_tamper_exec"},"EXECVE":{"ARGV":["systemctl","stop","rsyslog"]}}',
            }),
            json.dumps({
                "vault_receipt_utc": "2026-12-12T14:01:27Z",
                "peer_ip": "10.20.0.11",
                "host": "hsp-gw",
                "program": "hsp-auditd",
                "msg": f"type=PROCTITLE msg=audit(1765548087.44:909): proctitle={rm_hex}",
            }),
        ]
        with (ingest / "10.20.0.11.jsonl").open("a", encoding="utf-8") as fp:
            fp.write("\n".join(gw_attack_events) + "\n")

        # Continuous heartbeats on hsp-db & hsp-mgmt through 14:04:00Z (hsp-gw goes permanently silent!)
        for host, ip, priv, role in (
            ("hsp-db", "10.20.0.20", db_priv, "db"),
            ("hsp-mgmt", "10.20.0.10", mgmt_priv, "mgmt"),
        ):
            lines = []
            for ts in ("2026-12-12T14:01:00Z", "2026-12-12T14:02:00Z", "2026-12-12T14:03:00Z", "2026-12-12T14:03:45Z"):
                hb = hb_mod.build_heartbeat(
                    priv, td / f"{host}.seq",
                    host_override=host, role_override=role,
                    boot_id_override=f"boot-{host}-01", selinux_override="1", audit_override="2",
                    host_utc_override=ts,
                )
                lines.append(json.dumps({
                    "vault_receipt_utc": ts,
                    "peer_ip": ip,
                    "host": host,
                    "program": "hsp-heartbeat",
                    "msg": json.dumps(hb),
                }))
            with (ingest / f"{ip}.jsonl").open("a", encoding="utf-8") as fp:
                fp.write("\n".join(lines) + "\n")

        sealer.seal_once(ingest, vault, vault_priv, "")

        # Stage 3: Verify RFC 6962 Merkle Transparency Consistency (T1 -> T2) & Inclusion Proofs
        seg_paths = sorted((vault / "segments").glob("*.jsonl"))
        segs_t2 = [p.read_bytes() for p in seg_paths]
        root_t2 = merkle.compute_merkle_root(segs_t2)
        size_t2 = len(segs_t2)
        cons_proof = merkle.consistency_proof(segs_t2, size_t1, size_t2)
        assert merkle.verify_consistency_proof(size_t1, size_t2, root_t1, root_t2, cons_proof), "Merkle consistency failed!"

        inc_proofs = {}
        for idx, sp in enumerate(seg_paths):
            proof = merkle.inclusion_proof(segs_t2, idx)
            assert merkle.verify_inclusion_proof(segs_t2[idx], idx, size_t2, root_t2, proof), "Merkle inclusion failed!"
            inc_proofs[sp.name] = {"leaf_index": idx, "audit_path_sha256": proof}

        c2sp_note = merkle.format_c2sp_checkpoint("hsp-vault.hsp.local/merkle-v1", size_t2, root_t2)
        c2sp_sig = sealer.sign_hash(root_t2, vault_priv)

        # Stage 4: Out-of-Band Zeek Flow Capture (1.0 MiB exfil from hsp-gw; 0 unauthorized bytes on hsp-db!)
        zeek_conn = td / "conn.log"
        zeek_conn.write_text("\n".join([
            json.dumps({
                "ts": 1765548065.0,
                "id.orig_h": "10.20.0.11",
                "id.resp_h": "198.51.100.77",
                "id.resp_p": 443,
                "proto": "tcp",
                "orig_ip_bytes": 1048576,
                "resp_ip_bytes": 4096,
            }),
            json.dumps({
                "ts": 1765548010.0,
                "id.orig_h": "10.30.0.11",
                "id.resp_h": "10.30.0.20",
                "id.resp_p": 5432,
                "proto": "tcp",
                "orig_ip_bytes": 2048,
                "resp_ip_bytes": 8192,
            }),
        ]) + "\n", encoding="utf-8")
        zeek_summary = zeek_mod.summarize_zeek_conn_logs([zeek_conn])
        zeek_json = td / "zeek-summary.json"
        zeek_json.write_text(json.dumps(zeek_summary, indent=2), encoding="utf-8")

        # Write Merkle transparency artifact into vault prior to freeze
        (vault / "merkle-transparency.json").write_text(json.dumps({
            "standard": "RFC 6962 Binary Merkle Tree + C2SP tlog-checkpoint",
            "checkpoint_t1": {"tree_size": size_t1, "root_sha256": root_t1},
            "checkpoint_t2": {"tree_size": size_t2, "root_sha256": root_t2, "c2sp_note": c2sp_note, "vault_sig_b64": c2sp_sig},
            "append_only_consistency_proof_t1_to_t2": cons_proof,
            "segment_inclusion_proofs": inc_proofs,
        }, indent=2), encoding="utf-8")

        # Stage 5: Freeze & Cryptographically Verify Cyber-Insurance Evidence Pack
        args = type("Args", (), {
            "incident_id": drill_id,
            "custodian_a": "ciso-drill-custodian-1",
            "custodian_b": "dfir-drill-custodian-2",
            "reason": "Automated Purple-Team Annual Cyber-Insurance Readiness Drill",
            "from_utc": "2026-12-12T13:59:00Z",
            "to_utc": "2026-12-12T14:04:00Z",
            "vault_dir": str(vault),
            "out_dir": str(out_base),
            "signing_key": str(vault_priv),
            "tpm2": False,
            "host_pubkeys_dir": str(host_pubs),
            "expected_hosts": "hsp-gw,hsp-db,hsp-mgmt",
            "zeek_flows": str(zeek_json),
            "oscap_report": "",
            "last_clean_backup": "restic-worm-snap-20261212T1300Z",
            "rto_minutes": 14,
            "rpo_hours": 1,
            "max_gap": 90,
        })()
        freezer.freeze_pack(args)
        pack_dir = out_base / f"{drill_id}-evidence-pack"
        freezer.verify_pack(pack_dir, vault_pub)
        return pack_dir


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--drill-id", default="DRILL-2026-UNDERWRITER")
    p.add_argument("--out-dir", default=str(ROOT / "build" / "release-evidence"))
    args = p.parse_args()

    pack = run_simulation(Path(args.out_dir), args.drill_id)
    print(f"[HSP-BREACH-DRILL] SUCCESS: Underwriter Readiness Evidence Pack verified at {pack}")


if __name__ == "__main__":
    main()
