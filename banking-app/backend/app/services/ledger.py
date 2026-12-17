"""
Atomic banking ledger operations (deposit, withdrawal, transfer).

All balance updates run inside a single database transaction:
  - Fixed-precision `Decimal` math only (no binary float).
  - Never trusts balances or user IDs provided by the browser.
  - Uses `SELECT ... FOR UPDATE` row locking ordered by account ID on transfers
    so concurrent opposite-direction transfers cannot deadlock.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Callable, Optional

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Account, Transaction, User


def generate_account_number() -> str:
    """Create a readable demo PKR account number like ZB-PKR-49182736."""
    return f"ZB-PKR-{uuid.uuid4().hex[:8].upper()}"


def generate_tx_reference() -> str:
    """Create a unique safe transaction reference like TX-8F3A19C042."""
    return f"TX-{uuid.uuid4().hex[:10].upper()}"


def _lock_account_by_id(db: Session, account_id: int) -> Optional[Account]:
    stmt = select(Account).where(Account.id == account_id).with_for_update()
    return db.execute(stmt).scalar_one_or_none()


def _ensure_account_usable(account: Optional[Account], label: str) -> Account:
    if account is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"{label} account not found.",
        )
    if account.status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"{label} account is disabled and cannot participate in transactions.",
        )
    return account


def _lookup_idempotent_tx(
    db: Session,
    idempotency_key: Optional[str],
    tx_type: str,
    account_id: int,
) -> Optional[Transaction]:
    if not idempotency_key:
        return None
    existing = db.execute(
        select(Transaction).where(Transaction.idempotency_key == idempotency_key)
    ).scalar_one_or_none()
    if existing is None:
        return None
    owner_match = (
        existing.transaction_type == tx_type
        and (
            (tx_type == "deposit" and existing.receiver_account_id == account_id)
            or (tx_type in ("withdrawal", "transfer") and existing.sender_account_id == account_id)
        )
    )
    if not owner_match:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This request reference has already been used for a different operation.",
        )
    return existing


def get_today_transferred_pkr(db: Session, account_id: int) -> Decimal:
    now = datetime.now(timezone.utc)
    day_start = datetime(now.year, now.month, now.day, tzinfo=timezone.utc)
    raw = db.execute(
        select(func.coalesce(func.sum(Transaction.amount), 0)).where(
            Transaction.sender_account_id == account_id,
            Transaction.transaction_type == "transfer",
            Transaction.status == "completed",
            Transaction.created_at >= day_start,
        )
    ).scalar_one()
    return Decimal(raw).quantize(Decimal("0.01"))


def deposit_funds(
    db: Session,
    current_user: User,
    amount: Decimal,
    description: str,
    idempotency_key: Optional[str] = None,
) -> tuple[Transaction, bool]:
    """Credit positive simulated PKR funds into the signed-in user's own active account."""
    own = db.execute(select(Account).where(Account.user_id == current_user.id)).scalar_one_or_none()
    if own is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    replayed = _lookup_idempotent_tx(db, idempotency_key, "deposit", own.id)
    if replayed is not None:
        return replayed, True

    try:
        locked = _ensure_account_usable(_lock_account_by_id(db, own.id), "Account")
        locked.balance = (Decimal(locked.balance) + amount).quantize(Decimal("0.01"))

        tx = Transaction(
            reference=generate_tx_reference(),
            idempotency_key=idempotency_key,
            sender_account_id=None,
            receiver_account_id=locked.id,
            transaction_type="deposit",
            amount=amount,
            status="completed",
            description=description or "Simulated PKR deposit",
        )
        db.add(tx)
        db.commit()
        db.refresh(tx)
        return tx, False
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def withdraw_funds(
    db: Session,
    current_user: User,
    amount: Decimal,
    description: str,
    idempotency_key: Optional[str] = None,
) -> tuple[Transaction, bool]:
    """Debit simulated PKR funds from the signed-in user's own account if balance covers it."""
    own = db.execute(select(Account).where(Account.user_id == current_user.id)).scalar_one_or_none()
    if own is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    replayed = _lookup_idempotent_tx(db, idempotency_key, "withdrawal", own.id)
    if replayed is not None:
        return replayed, True

    try:
        locked = _ensure_account_usable(_lock_account_by_id(db, own.id), "Account")
        current_bal = Decimal(locked.balance)
        if current_bal < amount:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Insufficient funds for withdrawal.",
            )

        locked.balance = (current_bal - amount).quantize(Decimal("0.01"))
        tx = Transaction(
            reference=generate_tx_reference(),
            idempotency_key=idempotency_key,
            sender_account_id=locked.id,
            receiver_account_id=None,
            transaction_type="withdrawal",
            amount=amount,
            status="completed",
            description=description or "Simulated PKR withdrawal",
        )
        db.add(tx)
        db.commit()
        db.refresh(tx)
        return tx, False
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def transfer_funds(
    db: Session,
    current_user: User,
    recipient_account_number: str,
    amount: Decimal,
    description: str,
    after_debit_hook: Optional[Callable[[], None]] = None,
    idempotency_key: Optional[str] = None,
) -> tuple[Transaction, bool]:
    """
    Atomically debit the sender's account and credit the recipient's account.
    If any validation check or database step fails, both balance changes roll back.
    """
    sender_lookup = db.execute(
        select(Account).where(Account.user_id == current_user.id)
    ).scalar_one_or_none()
    if sender_lookup is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sender account not found.")

    replayed = _lookup_idempotent_tx(db, idempotency_key, "transfer", sender_lookup.id)
    if replayed is not None:
        return replayed, True

    receiver_lookup = db.execute(
        select(Account).where(Account.account_number == recipient_account_number)
    ).scalar_one_or_none()
    if receiver_lookup is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recipient account not found.")

    if sender_lookup.id == receiver_lookup.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot transfer funds to your own account.",
        )

    try:
        # Lock rows in ascending ID order to prevent deadlocks on simultaneous transfers
        first_id = min(sender_lookup.id, receiver_lookup.id)
        second_id = max(sender_lookup.id, receiver_lookup.id)
        first_acc = _lock_account_by_id(db, first_id)
        second_acc = _lock_account_by_id(db, second_id)

        sender = first_acc if first_id == sender_lookup.id else second_acc
        receiver = second_acc if second_id == receiver_lookup.id else first_acc

        sender = _ensure_account_usable(sender, "Sender")
        receiver = _ensure_account_usable(receiver, "Recipient")

        # Also check that the recipient user record is active
        recipient_user = db.get(User, receiver.user_id)
        if recipient_user is None or not recipient_user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Recipient account is disabled and cannot receive transfers.",
            )

        # Enforce per-account daily transfer limit
        daily_limit = Decimal(sender.daily_transfer_limit).quantize(Decimal("0.01"))
        spent_today = get_today_transferred_pkr(db, sender.id)
        if spent_today + amount > daily_limit:
            remaining = max(Decimal("0.00"), daily_limit - spent_today)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Daily transfer limit exceeded. Remaining limit today: PKR {remaining:,.2f}.",
            )

        sender_bal = Decimal(sender.balance)
        if sender_bal < amount:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Insufficient funds for transfer.",
            )

        sender.balance = (sender_bal - amount).quantize(Decimal("0.01"))
        db.flush()

        # Optional test hook used strictly by unit tests to verify atomic rollback
        if after_debit_hook is not None:
            after_debit_hook()

        receiver.balance = (Decimal(receiver.balance) + amount).quantize(Decimal("0.01"))

        tx = Transaction(
            reference=generate_tx_reference(),
            idempotency_key=idempotency_key,
            sender_account_id=sender.id,
            receiver_account_id=receiver.id,
            transaction_type="transfer",
            amount=amount,
            status="completed",
            description=description or f"Transfer to {receiver.account_number}",
        )
        db.add(tx)
        db.commit()
        db.refresh(tx)
        return tx, False
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def reverse_transfer(
    db: Session,
    reference: str,
    reason: str,
) -> Transaction:
    """Admin-only atomic reversal of a completed transfer (returns funds if recipient holds enough balance)."""
    orig = db.execute(select(Transaction).where(Transaction.reference == reference)).scalar_one_or_none()
    if orig is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction reference not found.")
    if orig.transaction_type != "transfer":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only transfers can be reversed.")
    if orig.status == "reversed":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This transfer has already been reversed.")
    if orig.sender_account_id is None or orig.receiver_account_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Incomplete transfer endpoints.")

    try:
        first_id = min(orig.sender_account_id, orig.receiver_account_id)
        second_id = max(orig.sender_account_id, orig.receiver_account_id)
        first_acc = _lock_account_by_id(db, first_id)
        second_acc = _lock_account_by_id(db, second_id)

        orig_sender = first_acc if first_id == orig.sender_account_id else second_acc
        orig_receiver = second_acc if second_id == orig.receiver_account_id else first_acc
        if orig_sender is None or orig_receiver is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Linked accounts not found.")

        amount = Decimal(orig.amount).quantize(Decimal("0.01"))
        if Decimal(orig_receiver.balance) < amount:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Recipient account does not hold sufficient balance to cover reversal.",
            )

        orig_receiver.balance = (Decimal(orig_receiver.balance) - amount).quantize(Decimal("0.01"))
        orig_sender.balance = (Decimal(orig_sender.balance) + amount).quantize(Decimal("0.01"))
        orig.status = "reversed"

        reversal_tx = Transaction(
            reference=generate_tx_reference(),
            related_reference=orig.reference,
            sender_account_id=orig_receiver.id,
            receiver_account_id=orig_sender.id,
            transaction_type="reversal",
            amount=amount,
            status="completed",
            description=reason or f"Admin reversal of {orig.reference}",
        )
        db.add(reversal_tx)
        db.commit()
        db.refresh(reversal_tx)
        return reversal_tx
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
