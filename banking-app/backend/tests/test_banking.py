"""Comprehensive tests for authentication, permissions, money operations, vault audit, and atomic rollback."""
from __future__ import annotations

from datetime import timedelta
from decimal import Decimal

import pytest

from app.models import Account, Transaction, User
from app.security import create_access_token, hash_password
from app.services.ledger import transfer_funds


def _register_user(client, full_name: str, email: str, password: str = "StrongPass123!"):
    resp = client.post(
        "/api/auth/register",
        json={"full_name": full_name, "email": email, "password": password},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def _create_admin(session_factory, email: str = "admin@test.local", password: str = "AdminPass123!"):
    db = session_factory()
    try:
        user = User(
            full_name="Test Admin",
            email=email,
            password_hash=hash_password(password),
            role="admin",
            is_active=True,
        )
        db.add(user)
        db.flush()
        acc = Account(
            user_id=user.id,
            account_number="ZB-PKR-ADMIN999",
            balance=Decimal("1000.00"),
            currency="PKR",
            status="active",
        )
        db.add(acc)
        db.commit()
        return user.id
    finally:
        db.close()


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_health_and_ready_endpoints(test_env):
    client = test_env["client"]
    r1 = client.get("/api/health")
    assert r1.status_code == 200
    assert r1.json()["simulation"] is True

    r2 = client.get("/api/ready")
    assert r2.status_code == 200
    assert r2.json()["database"] == "connected"


def test_registration_login_token_expiry_and_safe_errors(test_env):
    client = test_env["client"]
    reg = _register_user(client, "Ayesha Siddiqui", "ayesha@example.com", "MySecretPass1")
    assert reg["user"]["role"] == "user"
    assert reg["account"]["currency"] == "PKR"
    assert Decimal(reg["account"]["balance"]) == Decimal("0.00")

    # Duplicate email returns clean 409 conflict
    dup = client.post(
        "/api/auth/register",
        json={"full_name": "Ayesha Two", "email": "ayesha@example.com", "password": "MySecretPass1"},
    )
    assert dup.status_code == 409

    # Wrong password returns 401 and logs failed attempt cleanly (no password in stub log)
    bad = client.post("/api/auth/login", json={"email": "ayesha@example.com", "password": "WrongPassword"})
    assert bad.status_code == 401

    stub_text = test_env["stub_file"].read_text(encoding="utf-8")
    assert "WrongPassword" not in stub_text
    assert "MySecretPass1" not in stub_text
    assert "auth.login_failed" in stub_text

    # Valid login + /api/auth/me works
    good = client.post("/api/auth/login", json={"email": "ayesha@example.com", "password": "MySecretPass1"})
    assert good.status_code == 200
    token = good.json()["access_token"]
    me = client.get("/api/auth/me", headers=_auth_header(token))
    assert me.status_code == 200
    assert me.json()["email"] == "ayesha@example.com"

    # Expired JWT token is rejected with 401
    expired = create_access_token(reg["user"]["id"], "user", expires_delta=timedelta(minutes=-5))
    exp_resp = client.get("/api/accounts/me", headers=_auth_header(expired))
    assert exp_resp.status_code == 401


def test_deposit_withdraw_insufficient_funds_and_decimal_validation(test_env):
    client = test_env["client"]
    reg = _register_user(client, "Zainab Noor", "zainab@example.com")
    hdr = _auth_header(reg["access_token"])

    # Invalid negative, zero, and 3-decimal amounts must be rejected
    assert client.post("/api/transactions/deposit", json={"amount": "0"}, headers=hdr).status_code == 422
    assert client.post("/api/transactions/deposit", json={"amount": "-50"}, headers=hdr).status_code == 422
    assert client.post("/api/transactions/deposit", json={"amount": "12.345"}, headers=hdr).status_code == 422

    # Valid deposit
    dep = client.post(
        "/api/transactions/deposit",
        json={"amount": "1500.25", "description": "Lab stipend"},
        headers=hdr,
    )
    assert dep.status_code == 201
    assert Decimal(dep.json()["amount"]) == Decimal("1500.25")

    # Insufficient funds withdrawal rejected without changing balance
    over = client.post("/api/transactions/withdraw", json={"amount": "2000.00"}, headers=hdr)
    assert over.status_code == 400

    # Valid withdrawal succeeds
    wd = client.post("/api/transactions/withdraw", json={"amount": "500.00"}, headers=hdr)
    assert wd.status_code == 201

    acc = client.get("/api/accounts/me", headers=hdr).json()
    assert Decimal(acc["balance"]) == Decimal("1000.25")


def test_atomic_transfer_and_invalid_recipient_or_self_transfer(test_env):
    client = test_env["client"]
    alice = _register_user(client, "Alice Khan", "alice@example.com")
    bob = _register_user(client, "Bob Malik", "bob@example.com")
    h_alice = _auth_header(alice["access_token"])
    h_bob = _auth_header(bob["access_token"])

    client.post("/api/transactions/deposit", json={"amount": "5000.00"}, headers=h_alice)

    # Self-transfer must be rejected
    self_tx = client.post(
        "/api/transactions/transfer",
        json={"recipient_account_number": alice["account"]["account_number"], "amount": "100.00"},
        headers=h_alice,
    )
    assert self_tx.status_code == 400

    # Non-existent recipient must return 404
    missing_tx = client.post(
        "/api/transactions/transfer",
        json={"recipient_account_number": "ZB-PKR-NOPE9999", "amount": "100.00"},
        headers=h_alice,
    )
    assert missing_tx.status_code == 404

    # Valid transfer debits Alice and credits Bob atomically
    ok_tx = client.post(
        "/api/transactions/transfer",
        json={
            "recipient_account_number": bob["account"]["account_number"],
            "amount": "1250.50",
            "description": "Tuition split",
        },
        headers=h_alice,
    )
    assert ok_tx.status_code == 201
    assert ok_tx.json()["direction"] == "debit"

    alice_acc = client.get("/api/accounts/me", headers=h_alice).json()
    bob_acc = client.get("/api/accounts/me", headers=h_bob).json()
    assert Decimal(alice_acc["balance"]) == Decimal("3749.50")
    assert Decimal(bob_acc["balance"]) == Decimal("1250.50")

    bob_hist = client.get("/api/accounts/me/transactions", headers=h_bob).json()
    assert len(bob_hist) == 1
    assert bob_hist[0]["direction"] == "credit"
    assert Decimal(bob_hist[0]["amount"]) == Decimal("1250.50")


def test_atomic_rollback_on_mid_transfer_failure(test_env):
    client = test_env["client"]
    alice = _register_user(client, "Sender User", "sender@example.com")
    bob = _register_user(client, "Receiver User", "receiver@example.com")
    h_alice = _auth_header(alice["access_token"])

    client.post("/api/transactions/deposit", json={"amount": "3000.00"}, headers=h_alice)

    db = test_env["session_factory"]()
    try:
        sender_user = db.get(User, alice["user"]["id"])

        def crash_after_debit():
            raise RuntimeError("Simulated database error mid-transfer!")

        with pytest.raises(RuntimeError):
            transfer_funds(
                db,
                sender_user,
                bob["account"]["account_number"],
                Decimal("1000.00"),
                "Should roll back",
                after_debit_hook=crash_after_debit,
            )

        # Verify sender was NOT debited, receiver was NOT credited, and NO transaction row persisted
        sender_acc = db.get(Account, alice["account"]["id"])
        receiver_acc = db.get(Account, bob["account"]["id"])
        assert Decimal(sender_acc.balance) == Decimal("3000.00")
        assert Decimal(receiver_acc.balance) == Decimal("0.00")
        tx_count = db.query(Transaction).filter(Transaction.transaction_type == "transfer").count()
        assert tx_count == 0
    finally:
        db.close()


def test_admin_permissions_and_disabled_account_isolation(test_env):
    client = test_env["client"]
    alice = _register_user(client, "Normal User", "normal@example.com")
    bob = _register_user(client, "Target User", "target@example.com")
    h_alice = _auth_header(alice["access_token"])
    h_bob = _auth_header(bob["access_token"])

    client.post("/api/transactions/deposit", json={"amount": "4000.00"}, headers=h_alice)

    # Normal user CANNOT access any admin endpoint
    assert client.get("/api/admin/summary", headers=h_alice).status_code == 403
    assert client.get("/api/admin/users", headers=h_alice).status_code == 403
    assert client.get("/api/admin/transactions", headers=h_alice).status_code == 403
    assert client.get("/api/admin/audit-events", headers=h_alice).status_code == 403
    assert (
        client.patch(
            f"/api/admin/users/{bob['user']['id']}/status",
            json={"is_active": False},
            headers=h_alice,
        ).status_code
        == 403
    )

    # Create admin and sign in
    _create_admin(test_env["session_factory"], "boss@zeroblind.local", "BossPass123!")
    admin_login = client.post("/api/auth/login", json={"email": "boss@zeroblind.local", "password": "BossPass123!"})
    assert admin_login.status_code == 200
    h_admin = _auth_header(admin_login.json()["access_token"])

    summary = client.get("/api/admin/summary", headers=h_admin)
    assert summary.status_code == 200
    assert summary.json()["total_users"] == 3

    # Admin disables Bob; Bob can no longer operate OR receive transfers
    dis = client.patch(
        f"/api/admin/users/{bob['user']['id']}/status",
        json={"is_active": False},
        headers=h_admin,
    )
    assert dis.status_code == 200
    assert dis.json()["is_active"] is False
    assert dis.json()["account_status"] == "disabled"

    # Bob's existing token is immediately rejected on backend
    assert client.get("/api/accounts/me", headers=h_bob).status_code == 403
    assert client.post("/api/transactions/deposit", json={"amount": "100.00"}, headers=h_bob).status_code == 403

    # Alice cannot transfer to disabled Bob
    tx_to_disabled = client.post(
        "/api/transactions/transfer",
        json={"recipient_account_number": bob["account"]["account_number"], "amount": "50.00"},
        headers=h_alice,
    )
    assert tx_to_disabled.status_code == 403

    # Audit feed shows sanitized events & vault delivery status distinct from transaction records
    audits = client.get("/api/admin/audit-events", headers=h_admin)
    assert audits.status_code == 200
    assert any(ev["event_type"] == "admin.user_disabled" for ev in audits.json())
    assert all(ev["delivery_status"] == "local_dev_stub_only" for ev in audits.json())


def test_beneficiaries_lookup_idempotency_and_daily_limits(test_env):
    client = test_env["client"]
    alice = _register_user(client, "Alice Beneficiary", "alice.ben@example.com")
    bob = _register_user(client, "Bob Recipient", "bob.ben@example.com")
    h_alice = _auth_header(alice["access_token"])

    client.post("/api/transactions/deposit", json={"amount": "15000.00"}, headers=h_alice)

    # Recipient preview lookup returns display name & status only (never balance)
    lookup = client.get(f"/api/accounts/lookup?account_number={bob['account']['account_number']}", headers=h_alice)
    assert lookup.status_code == 200
    l_data = lookup.json()
    assert l_data["owner_name"] == "Bob Recipient"
    assert l_data["status"] == "active"
    assert "balance" not in l_data

    # Save beneficiary & enforce duplicate/self rejection
    ben = client.post(
        "/api/beneficiaries",
        json={"account_number": bob["account"]["account_number"], "nickname": "Lab Partner Bob"},
        headers=h_alice,
    )
    assert ben.status_code == 201
    ben_id = ben.json()["id"]
    assert client.post(
        "/api/beneficiaries",
        json={"account_number": bob["account"]["account_number"], "nickname": "Dup Bob"},
        headers=h_alice,
    ).status_code == 409
    assert client.post(
        "/api/beneficiaries",
        json={"account_number": alice["account"]["account_number"], "nickname": "Self"},
        headers=h_alice,
    ).status_code == 400
    assert len(client.get("/api/beneficiaries", headers=h_alice).json()) == 1

    # Idempotent transfer with identical key returns the same transaction and debits only once
    idem = "idem-transfer-test-001"
    tx1 = client.post(
        "/api/transactions/transfer",
        json={
            "recipient_account_number": bob["account"]["account_number"],
            "amount": "1200.00",
            "description": "Idempotent test",
            "idempotency_key": idem,
        },
        headers=h_alice,
    )
    tx2 = client.post(
        "/api/transactions/transfer",
        json={
            "recipient_account_number": bob["account"]["account_number"],
            "amount": "1200.00",
            "description": "Idempotent test",
            "idempotency_key": idem,
        },
        headers=h_alice,
    )
    assert tx1.status_code == 201
    assert tx2.status_code == 201
    assert tx1.json()["reference"] == tx2.json()["reference"]
    assert Decimal(client.get("/api/accounts/me", headers=h_alice).json()["balance"]) == Decimal("13800.00")

    # Daily transfer limit adjustment & enforcement
    lim = client.patch("/api/accounts/me/limits", json={"daily_transfer_limit": "2000.00"}, headers=h_alice)
    assert lim.status_code == 200
    over_limit = client.post(
        "/api/transactions/transfer",
        json={"recipient_account_number": bob["account"]["account_number"], "amount": "900.00"},
        headers=h_alice,
    )
    assert over_limit.status_code == 400
    assert "Daily transfer limit exceeded" in over_limit.json()["detail"]

    # Summary & delete beneficiary
    summary = client.get("/api/accounts/me/summary", headers=h_alice).json()
    assert Decimal(summary["today_transferred_pkr"]) == Decimal("1200.00")
    assert Decimal(summary["remaining_daily_limit_pkr"]) == Decimal("800.00")
    assert client.delete(f"/api/beneficiaries/{ben_id}", headers=h_alice).status_code == 204


def test_receipts_csv_export_password_change_rate_limit_and_reversal(test_env):
    client = test_env["client"]
    alice = _register_user(client, "Alice Receipt", "alice.rec@example.com")
    bob = _register_user(client, "Bob Receipt", "bob.rec@example.com")
    h_alice = _auth_header(alice["access_token"])
    h_bob = _auth_header(bob["access_token"])

    client.post("/api/transactions/deposit", json={"amount": "5000.00", "description": "Initial cash"}, headers=h_alice)
    tr = client.post(
        "/api/transactions/transfer",
        json={
            "recipient_account_number": bob["account"]["account_number"],
            "amount": "1500.00",
            "description": "=CMD|calc",
        },
        headers=h_alice,
    )
    assert tr.status_code == 201
    tx_ref = tr.json()["reference"]

    # Single receipt lookup is owner-scoped
    assert client.get(f"/api/accounts/me/transactions/{tx_ref}", headers=h_alice).status_code == 200
    assert client.get(f"/api/accounts/me/transactions/{tx_ref}", headers=h_bob).status_code == 200
    carol = _register_user(client, "Carol Outsider", "carol@example.com")
    assert client.get(f"/api/accounts/me/transactions/{tx_ref}", headers=_auth_header(carol["access_token"])).status_code == 404

    # Filtered history + safe CSV export neutralizes '=' formula prefix
    filtered = client.get("/api/accounts/me/transactions?tx_type=transfer&q=calc", headers=h_alice).json()
    assert len(filtered) == 1
    csv_resp = client.get("/api/accounts/me/statement.csv", headers=h_alice)
    assert csv_resp.status_code == 200
    assert "'=CMD|calc" in csv_resp.text

    # Password change + personal security events
    pw = client.patch(
        "/api/auth/password",
        json={"current_password": "StrongPass123!", "new_password": "NewStrongPass2!"},
        headers=h_alice,
    )
    assert pw.status_code == 200
    assert client.post("/api/auth/login", json={"email": "alice.rec@example.com", "password": "NewStrongPass2!"}).status_code == 200
    sec_events = client.get("/api/accounts/me/security-events", headers=h_alice).json()
    assert any(e["event_type"] == "auth.password_changed" for e in sec_events)

    # Login brute-force rate limit returns 429 after 5 failed attempts
    for _ in range(5):
        r = client.post("/api/auth/login", json={"email": "carol@example.com", "password": "WrongPassword!"})
        assert r.status_code == 401
    blocked = client.post("/api/auth/login", json={"email": "carol@example.com", "password": "StrongPass123!"})
    assert blocked.status_code == 429

    # Admin atomic transfer reversal restores sender & debits recipient
    _create_admin(test_env["session_factory"], "revadmin@zeroblind.local", "AdminPass123!")
    h_admin = _auth_header(
        client.post("/api/auth/login", json={"email": "revadmin@zeroblind.local", "password": "AdminPass123!"}).json()[
            "access_token"
        ]
    )
    rev = client.post(
        f"/api/admin/transactions/{tx_ref}/reverse",
        json={"reason": "Duplicate transfer dispute"},
        headers=h_admin,
    )
    assert rev.status_code == 201
    assert rev.json()["transaction_type"] == "reversal"
    assert rev.json()["related_reference"] == tx_ref
    assert Decimal(client.get("/api/accounts/me", headers=h_alice).json()["balance"]) == Decimal("5000.00")
    assert Decimal(client.get("/api/accounts/me", headers=h_bob).json()["balance"]) == Decimal("0.00")
    # Second reversal of the same transfer must return 409 Conflict
    assert (
        client.post(f"/api/admin/transactions/{tx_ref}/reverse", json={"reason": "Again"}, headers=h_admin).status_code
        == 409
    )
