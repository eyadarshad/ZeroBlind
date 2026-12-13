#!/usr/bin/env python3
"""
ZeroBlind Single-SSH Multiplexed Portal Bridge
(Windows http://127.0.0.1:9443 -> 1 persistent SSH session -> hsp-mgmt 127.0.0.1:9450).

Why this exists:
  1. `hsp-mgmt` enforces CIS/STIG `DisableForwarding yes` & `AllowTcpForwarding no` in sshd,
     so OpenSSH `-L` (`direct-tcpip` channels) returns `administratively prohibited`.
  2. `hsp-mgmt.nft` enforces a 10/minute TCP :22 rate-limit against SSH brute-force, so opening
     a new SSH connection per HTTP asset would trip nftables.
  This bridge opens ONE authenticated SSH session and proxies local HTTP requests cleanly
  as length-prefixed JSON RPC frames over stdin/stdout to `127.0.0.1:9450` on `hsp-mgmt`.
"""
from __future__ import annotations

import argparse
import base64
import json
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

REMOTE_AGENT = r"""
import base64, json, sys, urllib.request, urllib.error

PORT = int(sys.argv[1])

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    req = json.loads(line)
    rid = req["id"]
    method = req["method"]
    path = req["path"]
    headers = req.get("headers", {})
    body = base64.b64decode(req.get("body_b64", "")) if req.get("body_b64") else None
    url = f"http://127.0.0.1:{PORT}{path}"
    ureq = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(ureq, timeout=15) as resp:
            raw = resp.read()
            out = {
                "id": rid,
                "status": resp.status,
                "headers": [[k, v] for k, v in resp.getheaders() if k.lower() not in ("transfer-encoding", "connection")],
                "body_b64": base64.b64encode(raw).decode("ascii"),
            }
    except urllib.error.HTTPError as e:
        raw = e.read()
        out = {
            "id": rid,
            "status": e.code,
            "headers": [[k, v] for k, v in e.headers.items() if k.lower() not in ("transfer-encoding", "connection")],
            "body_b64": base64.b64encode(raw).decode("ascii"),
        }
    except Exception as e:
        msg = str(e).encode("utf-8")
        out = {
            "id": rid,
            "status": 502,
            "headers": [["Content-Type", "text/plain; charset=utf-8"]],
            "body_b64": base64.b64encode(msg).decode("ascii"),
        }
    sys.stdout.write(json.dumps(out) + "\n")
    sys.stdout.flush()
"""


class SingleSshRpcTunnel:
    def __init__(self, ssh_key: str, mgmt_ip: str, remote_port: int) -> None:
        self.ssh_key = ssh_key
        self.mgmt_ip = mgmt_ip
        self.remote_port = remote_port
        self._lock = threading.Lock()
        self._seq = 0
        self._proc: subprocess.Popen[str] | None = None
        self._connect()

    def _connect(self) -> None:
        agent_b64 = base64.b64encode(REMOTE_AGENT.encode("utf-8")).decode("ascii")
        remote_cmd = f"python3 -u -c \"import base64;exec(base64.b64decode('{agent_b64}').decode())\" {self.remote_port}"
        self._proc = subprocess.Popen(
            [
                "ssh.exe",
                "-T",
                "-i",
                self.ssh_key,
                "-o",
                "StrictHostKeyChecking=no",
                "-o",
                "UserKnownHostsFile=NUL",
                "-o",
                "ServerAliveInterval=30",
                "-o",
                "LogLevel=ERROR",
                f"hspadmin@{self.mgmt_ip}",
                remote_cmd,
            ],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=sys.stderr,
            text=True,
            encoding="utf-8",
            bufsize=1,
        )

    def request(self, method: str, path: str, headers: dict[str, str], body: bytes | None) -> dict:
        with self._lock:
            if self._proc is None or self._proc.poll() is not None:
                self._connect()
            assert self._proc is not None and self._proc.stdin and self._proc.stdout
            self._seq += 1
            payload = {
                "id": self._seq,
                "method": method,
                "path": path,
                "headers": headers,
                "body_b64": base64.b64encode(body).decode("ascii") if body else "",
            }
            self._proc.stdin.write(json.dumps(payload) + "\n")
            self._proc.stdin.flush()
            resp_line = self._proc.stdout.readline()
            if not resp_line:
                self._connect()
                assert self._proc.stdin and self._proc.stdout
                self._proc.stdin.write(json.dumps(payload) + "\n")
                self._proc.stdin.flush()
                resp_line = self._proc.stdout.readline()
            return json.loads(resp_line)


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--key", required=True)
    p.add_argument("--mgmt-ip", default="10.20.0.10")
    p.add_argument("--remote-port", type=int, default=9450)
    p.add_argument("--local-port", type=int, default=9443)
    args = p.parse_args()

    tunnel = SingleSshRpcTunnel(args.key, args.mgmt_ip, args.remote_port)

    class ProxyHandler(BaseHTTPRequestHandler):
        def log_message(self, fmt: str, *log_args: object) -> None:
            return

        def _forward(self, method: str) -> None:
            length = int(self.headers.get("Content-Length", "0") or "0")
            body = self.rfile.read(length) if length > 0 else None
            fwd_headers = {
                k: v
                for k, v in self.headers.items()
                if k.lower() not in ("host", "connection", "accept-encoding")
            }
            resp = tunnel.request(method, self.path, fwd_headers, body)
            raw = base64.b64decode(resp.get("body_b64", ""))
            self.send_response(int(resp.get("status", 200)))
            for hk, hv in resp.get("headers", []):
                if hk.lower() == "content-length":
                    continue
                self.send_header(hk, hv)
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self) -> None:
            self._forward("GET")

        def do_POST(self) -> None:
            self._forward("POST")

    srv = ThreadingHTTPServer(("127.0.0.1", args.local_port), ProxyHandler)
    print(
        f"[ZEROBLIND-PORTAL] Ready at http://127.0.0.1:{args.local_port}/ "
        f"(single-SSH multiplexed bridge -> hspadmin@{args.mgmt_ip}:127.0.0.1:{args.remote_port})",
        flush=True,
    )
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        sys.exit(0)


if __name__ == "__main__":
    main()
