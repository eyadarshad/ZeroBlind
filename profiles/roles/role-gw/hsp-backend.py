#!/usr/bin/env python3
"""
HSP Role A Sample Internal Application Backend (127.0.0.1:8080 only).
Demonstrates end-to-end TLS reverse proxy traffic through hardened Nginx on hsp-gw.
"""
import json
import os
import socket
import sys
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer


NATIVE_C_BIN = "/usr/local/bin/hsp-backend"


class BackendHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        payload = {
            "service": "hsp-sample-backend",
            "message": "Served safely behind HSP Role A Hardened Nginx TLS Web Gateway",
            "host": socket.gethostname(),
            "path": self.path,
            "timestamp_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "upstream_direct_exposure": False,
        }
        body = json.dumps(payload, indent=2).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        return


if __name__ == "__main__":
    if os.name == "posix" and os.path.isfile(NATIVE_C_BIN) and os.access(NATIVE_C_BIN, os.X_OK):
        os.execv(NATIVE_C_BIN, [NATIVE_C_BIN] + sys.argv[1:])
    HTTPServer(("127.0.0.1", 8080), BackendHandler).serve_forever()
