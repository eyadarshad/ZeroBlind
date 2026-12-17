"""
Explicit demo user & account seeding CLI (run manually during setup, never hardcoded in app routes).

Reads passwords from environment variables (DEMO_ADMIN_PASSWORD, DEMO_USER_PASSWORD,
DEMO_PEER_PASSWORD) or generates fresh random passwords and prints them once to stdout.
"""
from __future__ import annotations

import os
import secrets
from decimal import Decimal

from sqlalchemy import select

from app.db import SessionLocal
from app.models import Account, User
from app.security import hash_password


def _pick_password(env_name: str) -> str:
    val = os.getenv(env_name, "").strip()
    if val and not val.startswith("CHANGE_ME"):
        return val
    return f"ZB-{secrets.token_urlsafe(10)}"


def seed_demo_accounts() -> None:
    specs = [
        {
            "full_name": "System Administrator",
            "email": os.getenv("DEMO_ADMIN_EMAIL", "admin@zeroblind.local").strip().lower(),
            "password": _pick_password("DEMO_ADMIN_PASSWORD"),
            "role": "admin",
            "account_number": "ZB-PKR-ADMIN001",
            "balance": Decimal("50000.00"),
        },
        {
            "full_name": "Ayesha Siddiqui",
            "email": os.getenv("DEMO_USER_EMAIL", "ayesha@zeroblind.local").strip().lower(),
            "password": _pick_password("DEMO_USER_PASSWORD"),
            "role": "user",
            "account_number": "ZB-PKR-10000001",
            "balance": Decimal("25000.00"),
        },
        {
            "full_name": "Bilal Tariq",
            "email": os.getenv("DEMO_PEER_EMAIL", "bilal@zeroblind.local").strip().lower(),
            "password": _pick_password("DEMO_PEER_PASSWORD"),
            "role": "user",
            "account_number": "ZB-PKR-10000002",
            "balance": Decimal("12000.00"),
        },
    ]

    db = SessionLocal()
    try:
        for item in specs:
            existing = db.execute(select(User).where(User.email == item["email"])).scalar_one_or_none()
            if existing is not None:
                acc = db.execute(select(Account).where(Account.user_id == existing.id)).scalar_one_or_none()
                print(f"[SEED] Existing: {existing.email} (role={existing.role}, account={acc.account_number if acc else 'none'})")
                continue

            user = User(
                full_name=item["full_name"],
                email=item["email"],
                password_hash=hash_password(item["password"]),
                role=item["role"],
                is_active=True,
            )
            db.add(user)
            db.flush()

            account = Account(
                user_id=user.id,
                account_number=item["account_number"],
                balance=item["balance"],
                currency="PKR",
                status="active",
            )
            db.add(account)
            db.commit()
            print(
                f"[SEED] Created: {user.email} | role={user.role} | "
                f"account={account.account_number} | balance={account.balance} PKR | "
                f"password={item['password']}"
            )
    finally:
        db.close()


if __name__ == "__main__":
    seed_demo_accounts()
