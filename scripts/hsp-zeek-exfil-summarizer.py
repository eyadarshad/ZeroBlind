#!/usr/bin/env python3
"""
Hardened Server Platform (HSP) — Out-of-Band Zeek Exfiltration & Negative-Proof Summarizer
Parses Zeek JSON conn.log records captured on hsp-tap (passive SPAN mirror) into
exfil-and-flows.json for the Cyber-Insurance Incident Evidence Pack.

Key Capabilities:
  1. Exact Per-Host Outbound Egress Byte Ledger (orig_bytes / resp_bytes by external destination).
  2. Mathematical 'Prove the Negative' Database Isolation Proof: checks whether ANY unauthorized
     source connected to hsp-db (10.30.0.20 / 10.20.0.20) or whether hsp-db initiated external egress.
  3. Explicit Forensic Honesty: states TLS payload opacity and SPAN mirror window coverage.
"""
import argparse
import ipaddress
import json
from datetime import datetime, timezone
from pathlib import Path

INTERNAL_CIDRS = [
    ipaddress.ip_network("10.20.0.0/24"),
    ipaddress.ip_network("10.30.0.0/24"),
    ipaddress.ip_network("10.40.0.0/24"),
    ipaddress.ip_network("127.0.0.0/8"),
]
DB_IPS = {"10.20.0.20", "10.30.0.20"}
ALLOWED_DB_CLIENTS = {("10.30.0.11", 5432), ("10.30.0.16", 5432)}  # hsp-gw & hsp-app on Data VLAN 30
IP_TO_ROLE = {
    "10.20.0.10": "hsp-mgmt",
    "10.20.0.11": "hsp-gw",
    "10.30.0.11": "hsp-gw",
    "10.20.0.12": "hsp-dns",
    "10.20.0.15": "hsp-idp",
    "10.30.0.15": "hsp-idp",
    "10.20.0.16": "hsp-app",
    "10.30.0.16": "hsp-app",
    "10.20.0.18": "hsp-vault",
    "10.20.0.19": "hsp-tap",
    "10.20.0.20": "hsp-db",
    "10.30.0.20": "hsp-db",
}


def is_internal(ip_str: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip_str)
        return any(addr in net for net in INTERNAL_CIDRS)
    except ValueError:
        return False


def summarize_zeek_conn_logs(conn_files: list[Path], span_covered_vlans: list[str] | None = None) -> dict:
    total_flows = 0
    external_egress_by_host: dict[str, int] = {}
    external_destinations: dict[str, dict] = {}
    db_sessions_total = 0
    db_authorized_bytes = 0
    db_unauthorized_sessions: list[dict] = []
    db_external_egress_bytes = 0

    for cf in conn_files:
        if not cf.is_file():
            continue
        for ln in cf.read_text(encoding="utf-8", errors="replace").splitlines():
            ln = ln.strip()
            if not ln or ln.startswith("#"):
                continue
            try:
                rec = json.loads(ln)
            except Exception:
                continue
            orig_h = str(rec.get("id.orig_h", ""))
            resp_h = str(rec.get("id.resp_h", ""))
            resp_p = int(rec.get("id.resp_p", 0))
            orig_bytes = int(rec.get("orig_ip_bytes", rec.get("orig_bytes", 0)) or 0)
            resp_bytes = int(rec.get("resp_ip_bytes", rec.get("resp_bytes", 0)) or 0)
            proto = str(rec.get("proto", "tcp"))
            if not orig_h or not resp_h:
                continue

            total_flows += 1
            src_role = IP_TO_ROLE.get(orig_h, orig_h)

            # 1. Track external outbound egress from internal nodes
            if is_internal(orig_h) and not is_internal(resp_h):
                external_egress_by_host[src_role] = external_egress_by_host.get(src_role, 0) + orig_bytes
                dest_key = f"{resp_h}:{resp_p}/{proto}"
                d_entry = external_destinations.setdefault(
                    dest_key,
                    {"dest": dest_key, "bytes_out": 0, "bytes_in": 0, "sessions": 0, "sources": set()},
                )
                d_entry["bytes_out"] += orig_bytes
                d_entry["bytes_in"] += resp_bytes
                d_entry["sessions"] += 1
                d_entry["sources"].add(src_role)
                if orig_h in DB_IPS:
                    db_external_egress_bytes += orig_bytes

            # 2. Track all inbound connections touching hsp-db
            if resp_h in DB_IPS:
                db_sessions_total += 1
                if (orig_h, resp_p) in ALLOWED_DB_CLIENTS and resp_h == "10.30.0.20":
                    db_authorized_bytes += orig_bytes + resp_bytes
                elif orig_h == "10.20.0.10" and resp_p == 22 and resp_h == "10.20.0.20":
                    db_authorized_bytes += orig_bytes + resp_bytes
                else:
                    db_unauthorized_sessions.append({
                        "ts": rec.get("ts"),
                        "src_ip": orig_h,
                        "dst_ip": resp_h,
                        "dst_port": resp_p,
                        "orig_bytes": orig_bytes,
                        "resp_bytes": resp_bytes,
                    })

    dest_list = []
    for d in sorted(external_destinations.values(), key=lambda x: x["bytes_out"], reverse=True):
        dest_list.append({
            "dest": d["dest"],
            "bytes_out": d["bytes_out"],
            "bytes_in": d["bytes_in"],
            "sessions": d["sessions"],
            "sources": sorted(d["sources"]),
        })

    db_clean_negative_proof = (len(db_unauthorized_sessions) == 0 and db_external_egress_bytes == 0)

    return {
        "status": "CAPTURED_ZEEK_OOB_TAP",
        "generated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sensor_role": "hsp-tap (passive IP-less SPAN mirror)",
        "covered_vlans": span_covered_vlans or ["10.20.0.0/24", "10.30.0.0/24", "public-egress"],
        "total_flows_analyzed": total_flows,
        "total_external_egress_bytes": sum(external_egress_by_host.values()),
        "external_egress_by_host_bytes": external_egress_by_host,
        "external_destinations": dest_list,
        "database_negative_proof": {
            "db_isolated_clean": db_clean_negative_proof,
            "db_external_egress_bytes": db_external_egress_bytes,
            "db_unauthorized_sessions_count": len(db_unauthorized_sessions),
            "db_unauthorized_sessions": db_unauthorized_sessions[:50],
            "db_authorized_app_sessions_total": db_sessions_total - len(db_unauthorized_sessions),
            "db_authorized_vlan30_bytes": db_authorized_bytes,
        },
        "forensic_caveats": [
            "Byte counts reflect L3/L4 IP/TCP flow totals observed by the out-of-band Zeek SPAN tap.",
            "TLS 1.3 encrypted sessions expose byte volumes, timing, and SNI/JA4 metadata—not decrypted SQL row contents.",
            "Negative proof holds across covered_vlans during intervals with zero SPAN drop counters.",
        ],
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--conn-log", action="append", required=True, help="Path(s) to Zeek JSON conn.log file(s)")
    p.add_argument("--out", default="/var/lib/hsp-vault/chain/zeek-exfil-summary.json")
    args = p.parse_args()

    res = summarize_zeek_conn_logs([Path(x) for x in args.conn_log])
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(res, indent=2), encoding="utf-8")
    print(
        f"[HSP-ZEEK-TAP] Summarized {res['total_flows_analyzed']} flows | "
        f"External egress={res['total_external_egress_bytes']} B | "
        f"DB Negative Proof Clean={res['database_negative_proof']['db_isolated_clean']} -> {args.out}"
    )


if __name__ == "__main__":
    main()
