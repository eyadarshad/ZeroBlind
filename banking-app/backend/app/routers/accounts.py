"""Account inspection, lookup, limits, statement export, and personal security history."""
from __future__ import annotations

import csv
import io
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import desc, or_, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Account, ApplicationAuditEvent, Transaction, User
from app.schemas import (
    AccountResponse,
    AccountSummaryResponse,
    AuditEventResponse,
    DailyLimitUpdateRequest,
    RecipientLookupResponse,
    TransactionResponse,
)
from app.security import get_current_user
from app.services.ledger import get_today_transferred_pkr
from app.vault_audit import record_security_event

router = APIRouter(prefix="/api/accounts", tags=["accounts"])


def csv_safe_cell(value: object) -> str:
    """Neutralize spreadsheet formula prefixes (=, +, -, @) for safe CSV downloads."""
    text = "" if value is None else str(value)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + text
    return text


def serialize_transaction(tx: Transaction, viewer_account_id: int | None = None) -> TransactionResponse:
    sender_num = tx.sender_account.account_number if tx.sender_account else None
    receiver_num = tx.receiver_account.account_number if tx.receiver_account else None
    if tx.transaction_type == "deposit":
        direction = "credit"
    elif tx.transaction_type == "withdrawal":
        direction = "debit"
    elif viewer_account_id is not None and tx.sender_account_id == viewer_account_id:
        direction = "debit"
    else:
        direction = "credit"

    return TransactionResponse(
        id=tx.id,
        reference=tx.reference,
        related_reference=tx.related_reference,
        transaction_type=tx.transaction_type,
        amount=tx.amount,
        currency="PKR",
        status=tx.status,
        description=tx.description,
        sender_account_number=sender_num,
        receiver_account_number=receiver_num,
        direction=direction,
        created_at=tx.created_at,
    )


def _get_own_account(db: Session, current_user: User) -> Account:
    account = db.execute(select(Account).where(Account.user_id == current_user.id)).scalar_one_or_none()
    if account is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No account found for this user.")
    return account


@router.get("/lookup", response_model=RecipientLookupResponse)
def lookup_recipient(
    account_number: str = Query(..., min_length=6, max_length=24),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cleaned = account_number.strip().upper()
    acc = db.execute(select(Account).where(Account.account_number == cleaned)).scalar_one_or_none()
    if acc is None or acc.owner is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No account matches that number.")
    effective_status = "active" if (acc.status == "active" and acc.owner.is_active) else "disabled"
    return RecipientLookupResponse(
        account_number=acc.account_number,
        owner_name=acc.owner.full_name,
        status=effective_status,
    )


@router.get("/me", response_model=AccountResponse)
def get_my_account(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return AccountResponse.model_validate(_get_own_account(db, current_user))


@router.get("/me/summary", response_model=AccountSummaryResponse)
def get_my_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    account = _get_own_account(db, current_user)
    rows = db.execute(
        select(Transaction).where(
            or_(
                Transaction.sender_account_id == account.id,
                Transaction.receiver_account_id == account.id,
            )
        )
    ).scalars().all()

    total_dep = Decimal("0.00")
    total_wd = Decimal("0.00")
    total_out = Decimal("0.00")
    total_in = Decimal("0.00")
    for tx in rows:
        amt = Decimal(tx.amount)
        if tx.transaction_type == "deposit":
            total_dep += amt
        elif tx.transaction_type == "withdrawal":
            total_wd += amt
        elif tx.transaction_type in ("transfer", "reversal"):
            if tx.sender_account_id == account.id:
                total_out += amt
            if tx.receiver_account_id == account.id:
                total_in += amt

    limit_pkr = Decimal(account.daily_transfer_limit).quantize(Decimal("0.01"))
    today_spent = get_today_transferred_pkr(db, account.id)
    remaining = max(Decimal("0.00"), limit_pkr - today_spent)

    return AccountSummaryResponse(
        account_number=account.account_number,
        balance_pkr=Decimal(account.balance).quantize(Decimal("0.01")),
        daily_transfer_limit_pkr=limit_pkr,
        today_transferred_pkr=today_spent,
        remaining_daily_limit_pkr=remaining.quantize(Decimal("0.01")),
        total_deposits_pkr=total_dep.quantize(Decimal("0.01")),
        total_withdrawals_pkr=total_wd.quantize(Decimal("0.01")),
        total_transfers_out_pkr=total_out.quantize(Decimal("0.01")),
        total_transfers_in_pkr=total_in.quantize(Decimal("0.01")),
        transaction_count=len(rows),
    )


@router.patch("/me/limits", response_model=AccountResponse)
def update_my_daily_limit(
    payload: DailyLimitUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    account = _get_own_account(db, current_user)
    if account.status != "active":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Disabled accounts cannot change limits.")
    account.daily_transfer_limit = payload.daily_transfer_limit
    db.commit()
    db.refresh(account)
    record_security_event(
        db,
        actor_user_id=current_user.id,
        event_type="account.limit_updated",
        target_type="account",
        target_id=account.account_number,
        outcome="ok",
    )
    return AccountResponse.model_validate(account)


@router.get("/me/transactions", response_model=list[TransactionResponse])
def get_my_transactions(
    limit: int = Query(default=25, ge=1, le=200),
    offset: int = Query(default=0, ge=0, le=2000),
    tx_type: Optional[str] = Query(default=None, pattern="^(deposit|withdrawal|transfer|reversal)$"),
    direction: Optional[str] = Query(default=None, pattern="^(credit|debit)$"),
    q: Optional[str] = Query(default=None, max_length=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    account = _get_own_account(db, current_user)
    stmt = select(Transaction).where(
        or_(
            Transaction.sender_account_id == account.id,
            Transaction.receiver_account_id == account.id,
        )
    )
    if tx_type:
        stmt = stmt.where(Transaction.transaction_type == tx_type)
    if direction == "debit":
        stmt = stmt.where(Transaction.sender_account_id == account.id)
    elif direction == "credit":
        stmt = stmt.where(Transaction.receiver_account_id == account.id)
    if q and q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(or_(Transaction.reference.ilike(pat), Transaction.description.ilike(pat)))

    stmt = stmt.order_by(desc(Transaction.created_at), desc(Transaction.id)).offset(offset).limit(limit)
    rows = db.execute(stmt).scalars().all()
    return [serialize_transaction(tx, account.id) for tx in rows]


@router.get("/me/transactions/{reference}", response_model=TransactionResponse)
def get_my_transaction_receipt(
    reference: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    account = _get_own_account(db, current_user)
    cleaned = reference.strip().upper()
    tx = db.execute(select(Transaction).where(Transaction.reference == cleaned)).scalar_one_or_none()
    if tx is None or (tx.sender_account_id != account.id and tx.receiver_account_id != account.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction receipt not found.")
    return serialize_transaction(tx, account.id)


@router.get("/me/statement.csv")
def export_my_statement_csv(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    account = _get_own_account(db, current_user)
    rows = db.execute(
        select(Transaction)
        .where(
            or_(
                Transaction.sender_account_id == account.id,
                Transaction.receiver_account_id == account.id,
            )
        )
        .order_by(desc(Transaction.created_at), desc(Transaction.id))
        .limit(500)
    ).scalars().all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Reference",
            "Type",
            "Direction",
            "Amount (PKR)",
            "Status",
            "Sender Account",
            "Recipient Account",
            "Description",
            "Timestamp (UTC)",
        ]
    )
    for tx in rows:
        item = serialize_transaction(tx, account.id)
        writer.writerow(
            [
                csv_safe_cell(item.reference),
                csv_safe_cell(item.transaction_type),
                csv_safe_cell(item.direction),
                f"{Decimal(item.amount):.2f}",
                csv_safe_cell(item.status),
                csv_safe_cell(item.sender_account_number or "-"),
                csv_safe_cell(item.receiver_account_number or "-"),
                csv_safe_cell(item.description),
                item.created_at.isoformat(),
            ]
        )

    record_security_event(
        db,
        actor_user_id=current_user.id,
        event_type="account.statement_exported",
        target_type="account",
        target_id=account.account_number,
        outcome="ok",
    )
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="zeroblind-statement-{account.account_number}.csv"'},
    )


@router.get("/me/security-events", response_model=list[AuditEventResponse])
def get_my_security_events(
    limit: int = Query(default=25, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(ApplicationAuditEvent)
        .where(ApplicationAuditEvent.actor_user_id == current_user.id)
        .order_by(desc(ApplicationAuditEvent.created_at), desc(ApplicationAuditEvent.id))
        .limit(limit)
    ).scalars().all()
    return [AuditEventResponse.model_validate(r) for r in rows]
