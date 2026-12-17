"""
Isolated HSP-Vault security event emitter and application audit logger.

How ZeroBlind's real HSP-Vault interface works (verified from repository config):
  - HSP-Vault (10.20.0.18:6514) has NO HTTP API and NO SSH listener.
  - Managed Rocky Linux hosts run root rsyslogd (/etc/rsyslog.d/90-hsp-forward-tls.conf),
    which forwards `local6.*` and `authpriv.*` messages over mutual TLS (GnuTLS x509/name)
    to `10.20.0.18:6514`, where HSP-Vault stamps `vault_receipt_utc` and seals segments.
  - Because `syslog_mtls` transport is fire-and-forget into the host's disk-backed rsyslog queue
    (no application-level HTTP acknowledgment comes back from hsp-vault), this adapter NEVER
    falsely claims confirmed vault receipt on behalf of the app DB: it records exact
    honest `delivery_status` (`queued_for_mtls_syslog` on Linux, or `local_dev_stub_only` off-VM).
"""
from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import ApplicationAuditEvent

try:
    import syslog as posix_syslog
except ImportError:
    posix_syslog = None


def _emit_to_host_syslog(event_payload: dict) -> tuple[str, Optional[str]]:
    """Send sanitized JSON event to local /dev/log (local6) for rsyslog mTLS forwarding."""
    if posix_syslog is None:
        return "syslog_unavailable_on_host_os", None
    try:
        posix_syslog.openlog("zeroblind-bank", posix_syslog.LOG_PID, posix_syslog.LOG_LOCAL6)
        posix_syslog.syslog(posix_syslog.LOG_NOTICE, json.dumps(event_payload, separators=(",", ":")))
        posix_syslog.closelog()
        return "queued_for_mtls_syslog", event_payload.get("vault_reference")
    except Exception:
        return "syslog_emit_failed", None


def _emit_to_local_dev_stub(event_payload: dict, stub_path: str) -> tuple[str, Optional[str]]:
    """Explicit local development/test stub when running on Windows or in pytest."""
    try:
        path = Path(stub_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(event_payload, separators=(",", ":")) + "\n")
        return "local_dev_stub_only", event_payload.get("vault_reference")
    except Exception:
        return "local_dev_stub_failed", None


def record_security_event(
    db: Session,
    *,
    actor_user_id: Optional[int],
    event_type: str,
    target_type: str,
    target_id: str,
    outcome: str = "ok",
    reference: Optional[str] = None,
) -> ApplicationAuditEvent:
    """
    Record an application audit row and forward a sanitized event to HSP-Vault.
    Never include passwords, tokens, full names, or secrets in event payloads.
    """
    settings = get_settings()
    vault_ref = f"ZB-EV-{uuid.uuid4().hex[:12].upper()}"

    payload = {
        "component": "zeroblind-banking-api",
        "event_type": event_type,
        "outcome": outcome,
        "actor_user_id": actor_user_id,
        "target_type": target_type,
        "target_id": str(target_id),
        "tx_reference": reference,
        "vault_reference": vault_ref,
        "app_timestamp_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }

    if settings.vault_transport_mode == "syslog_mtls":
        delivery_status, stored_ref = _emit_to_host_syslog(payload)
    else:
        delivery_status, stored_ref = _emit_to_local_dev_stub(payload, settings.vault_stub_log_path)

    row = ApplicationAuditEvent(
        actor_user_id=actor_user_id,
        event_type=event_type,
        target_type=target_type,
        target_id=str(target_id),
        delivery_status=delivery_status,
        vault_reference=stored_ref,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row
