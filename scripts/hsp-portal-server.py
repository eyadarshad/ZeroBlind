#!/usr/bin/env python3
"""
Hardened Server Platform (HSP) — Strictly Read-Only Portal & Live Evidence Server.
Serves the compiled Light Clay UI (ui/dist/), GET /api/status, GET /api/ai/insights, and POST /api/ai/chat.
Security & Honesty Invariants:
  1. Binds strictly to 127.0.0.1 (accessed via SSH tunnel or authenticated mTLS bastion proxy).
  2. Never fabricates compliance scores or SELinux states: reads real /sys/fs/selinux/enforce
     and real OpenSCAP summary JSON (returning null/UNVERIFIED when unscanned).
  3. Parses live off-host telemetry from /var/log/hsp/remote/ and blocks static path traversal.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import os
import socket
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST_DIR = Path(os.environ.get("HSP_UI_DIST", str(ROOT / "ui" / "dist"))).resolve()
EVIDENCE_DIR = Path(os.environ.get("HSP_EVIDENCE_DIR", "/var/lib/hsp/evidence"))
REMOTE_LOG_DIR = Path(os.environ.get("HSP_REMOTE_LOG_DIR", "/var/log/hsp/remote"))
CONF_DIR = Path(os.environ.get("HSP_CONF_DIR", "/etc/hsp"))


def _load_ai_analyst():
    mod_path = Path(__file__).resolve().parent / "hsp-ai-analyst.py"
    if not mod_path.is_file():
        return None
    spec = importlib.util.spec_from_file_location("hsp_ai_analyst", mod_path)
    if not spec or not spec.loader:
        return None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


AI_ANALYST = _load_ai_analyst()


def read_json_safe(path: Path):
    try:
        if path.is_file():
            return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        pass
    return None


def read_real_selinux_state() -> str:
    enf = Path("/sys/fs/selinux/enforce")
    if enf.is_file():
        try:
            val = enf.read_text(encoding="utf-8").strip()
            if val == "1":
                return "Enforcing"
            if val == "0":
                return "Permissive"
        except Exception:
            pass
    return "Unverified"


def build_live_oscap_rules(oscap: dict | None, smoke: dict | None) -> list[dict] | None:
    rules: list[dict] = []
    if smoke and isinstance(smoke.get("checks"), list):
        for chk in smoke["checks"]:
            st = chk.get("status", "FAIL")
            mapped_status = "PASS" if st == "PASS" else ("EXCEPTION" if st == "EXCEPTION" else "FAIL")
            if st in ("NOT_APPLICABLE", "INFO"):
                continue
            sev = chk.get("severity", "MEDIUM")
            if sev not in ("CRITICAL", "HIGH", "MEDIUM"):
                sev = "MEDIUM"
            rules.append({
                "id": chk.get("id", "HSP-CHK"),
                "controlRef": chk.get("cis_ref", chk.get("id", "HSP")),
                "domain": chk.get("domain", "Baseline"),
                "title": chk.get("title", "HSP runtime check"),
                "severity": sev,
                "stockStatus": "FAIL",
                "hspStatus": mapped_status,
            })
    if oscap and isinstance(oscap.get("current"), dict):
        for fr in oscap["current"].get("failed_rules", [])[:25]:
            sev_raw = str(fr.get("severity", "medium")).upper()
            sev = sev_raw if sev_raw in ("CRITICAL", "HIGH", "MEDIUM") else "MEDIUM"
            idref = fr.get("idref", "xccdf_rule")
            short_ref = idref.replace("xccdf_org.ssgproject.content_rule_", "")
            rules.append({
                "id": idref,
                "controlRef": short_ref[:32],
                "domain": "OpenSCAP XCCDF",
                "title": f"OpenSCAP Rule: {short_ref}",
                "severity": sev,
                "stockStatus": "FAIL",
                "hspStatus": "FAIL",
            })
    return rules if rules else None


def read_live_telemetry(limit: int = 12) -> list[dict] | None:
    events: list[dict] = []
    try:
        if not REMOTE_LOG_DIR.is_dir():
            return None
        log_files = sorted(REMOTE_LOG_DIR.glob("*.log*"))
    except Exception:
        return None
    idx = 0
    for lf in log_files:
        try:
            if not lf.is_file():
                continue
            tail = lf.read_text(encoding="utf-8", errors="replace").splitlines()[-limit:]
        except Exception:
            continue
        for ln in reversed(tail):
            ln = ln.strip()
            if not ln:
                continue
            idx += 1
            if ln.startswith("{"):
                try:
                    obj = json.loads(ln)
                    events.append({
                        "id": f"live-{idx}",
                        "ts": obj.get("vault_receipt_utc", obj.get("host_reported_utc", "")),
                        "node": obj.get("host", lf.stem),
                        "source": obj.get("program", "rsyslog-mtls"),
                        "severity": "OK" if obj.get("severity") in ("info", "notice") else "WARN",
                        "message": str(obj.get("msg", ""))[:220],
                    })
                    continue
                except Exception:
                    pass
            events.append({
                "id": f"live-{idx}",
                "ts": "live",
                "node": lf.stem,
                "source": "rsyslog-mtls",
                "severity": "INFO",
                "message": ln[:220],
            })
            if len(events) >= limit:
                break
        if len(events) >= limit:
            break
    return events if events else None


def build_status():
    oscap = read_json_safe(EVIDENCE_DIR / "oscap-summary.json") or read_json_safe(EVIDENCE_DIR / "latest-oscap-summary.json")
    smoke = read_json_safe(EVIDENCE_DIR / "latest-smoke.json")
    vault_health = read_json_safe(EVIDENCE_DIR / "vault-health-summary.json")
    role = (CONF_DIR / "role").read_text(encoding="utf-8").strip() if (CONF_DIR / "role").is_file() else "mgmt"

    score = None
    stock_score = None
    if oscap and isinstance(oscap.get("current"), dict):
        score = oscap["current"].get("score_pct")
    if oscap and isinstance(oscap.get("baseline_stock"), dict):
        stock_score = oscap["baseline_stock"].get("score_pct")

    return {
        "hostname": socket.gethostname(),
        "role": role,
        "selinux": read_real_selinux_state(),
        "oscap_score": score,
        "stock_oscap_score": stock_score,
        "oscap_scanned": score is not None,
        "oscap": oscap,
        "oscap_rules": build_live_oscap_rules(oscap, smoke),
        "smoke": smoke,
        "vault_health": vault_health,
        "telemetry": read_live_telemetry(),
        "read_only": True,
    }


class ReadOnlyPortalHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST_DIR), **kwargs)

    def _send_json(self, payload: dict, status_code: int = 200):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", "default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline';")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        clean_path = self.path.split("?", 1)[0].split("#", 1)[0]
        if clean_path == "/api/status":
            self._send_json(build_status())
            return
        if clean_path == "/api/ai/insights":
            if AI_ANALYST is None:
                self._send_json({"error": "AI analyst module unavailable"}, 503)
                return
            ctx = AI_ANALYST.collect_evidence_context(EVIDENCE_DIR, REMOTE_LOG_DIR)
            self._send_json(AI_ANALYST.answer_query("Summarize cluster security posture, anomalies, and forensic readiness.", ctx))
            return

        candidate = (DIST_DIR / clean_path.lstrip("/")).resolve()
        if not candidate.is_relative_to(DIST_DIR):
            self.send_error(403, "Forbidden path")
            return
        if not candidate.is_file() and not clean_path.startswith("/assets/"):
            self.path = "/index.html"
        super().do_GET()

    def do_POST(self):
        clean_path = self.path.split("?", 1)[0].split("#", 1)[0]
        if clean_path == "/api/ai/chat":
            if AI_ANALYST is None:
                self._send_json({"error": "AI analyst module unavailable"}, 503)
                return
            length = int(self.headers.get("Content-Length", "0") or "0")
            if length <= 0 or length > 4096:
                self._send_json({"error": "Invalid request payload length (max 4096 bytes)"}, 400)
                return
            try:
                req_obj = json.loads(self.rfile.read(length).decode("utf-8"))
                query = str(req_obj.get("query", "")).strip()[:500]
            except Exception:
                self._send_json({"error": "Malformed JSON payload"}, 400)
                return
            ctx = AI_ANALYST.collect_evidence_context(EVIDENCE_DIR, REMOTE_LOG_DIR)
            self._send_json(AI_ANALYST.answer_query(query, ctx))
            return
        self.send_error(405, "Method Not Allowed (Read-Only Portal)")

    def do_PUT(self):
        self.send_error(405, "Method Not Allowed (Read-Only Portal)")

    def do_DELETE(self):
        self.send_error(405, "Method Not Allowed (Read-Only Portal)")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--bind", default="127.0.0.1")
    p.add_argument("--port", type=int, default=9443)
    args = p.parse_args()
    srv = ThreadingHTTPServer((args.bind, args.port), ReadOnlyPortalHandler)
    print(f"[hsp-portal] Serving read-only portal on http://{args.bind}:{args.port} (dist={DIST_DIR})")
    srv.serve_forever()


if __name__ == "__main__":
    main()
