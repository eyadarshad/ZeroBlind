"""Admin-only oversight routes: metrics, user search, enable/disable, ledger, and audit feed."""
from __future__ import annotations

from decimal import Decimal
import csv
import io
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import desc, func, or_, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Account, ApplicationAuditEvent, Transaction, User
from app.routers.accounts import csv_safe_cell, serialize_transaction
from app.schemas import (
    AdminSummaryResponse,
    AdminUserSummaryResponse,
    AuditEventResponse,
    DailyLimitUpdateRequest,
    TransactionResponse,
    TransactionReversalRequest,
    UserStatusUpdateRequest,
)
from app.security import require_admin
from app.services.ledger import reverse_transfer
from app.vault_audit import record_security_event

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/summary", response_model=AdminSummaryResponse)
def get_summary(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    total_users = db.execute(select(func.count(User.id))).scalar_one()
    active_users = db.execute(select(func.count(User.id)).where(User.is_active.is_(True))).scalar_one()
    total_accounts = db.execute(select(func.count(Account.id))).scalar_one()
    active_accounts = db.execute(select(func.count(Account.id)).where(Account.status == "active")).scalar_one()
    total_transactions = db.execute(select(func.count(Transaction.id))).scalar_one()
    raw_vol = db.execute(select(func.coalesce(func.sum(Transaction.amount), 0))).scalar_one()

    return AdminSummaryResponse(
        total_users=int(total_users),
        active_users=int(active_users),
        total_accounts=int(total_accounts),
        active_accounts=int(active_accounts),
        total_transactions=int(total_transactions),
        total_volume_pkr=Decimal(raw_vol).quantize(Decimal("0.01")),
    )


@router.get("/users", response_model=list[AdminUserSummaryResponse])
def list_users(
    q: Optional[str] = Query(default=None, max_length=100),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    stmt = select(User).order_by(User.id.asc())
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.full_name.ilike(pattern), User.email.ilike(pattern)))
    users = db.execute(stmt).scalars().all()

    out: list[AdminUserSummaryResponse] = []
    for u in users:
        acc = u.accounts[0] if u.accounts else None
        out.append(
            AdminUserSummaryResponse(
                id=u.id,
                full_name=u.full_name,
                email=u.email,
                role=u.role,
                is_active=u.is_active,
                created_at=u.created_at,
                account_number=acc.account_number if acc else None,
                balance=Decimal(acc.balance).quantize(Decimal("0.01")) if acc else None,
                daily_transfer_limit=Decimal(acc.daily_transfer_limit).quantize(Decimal("0.01")) if acc else None,
                account_status=acc.status if acc else None,
            )
        )
    return out


@router.patch("/users/{user_id}/status", response_model=AdminUserSummaryResponse)
def update_user_status(
    user_id: int,
    payload: UserStatusUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if user_id == admin.id and not payload.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Administrators cannot disable their own active session account.",
        )

    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    target.is_active = payload.is_active
    acc = db.execute(select(Account).where(Account.user_id == target.id)).scalar_one_or_none()
    if acc is not None:
        acc.status = "active" if payload.is_active else "disabled"

    db.commit()
    db.refresh(target)
    if acc is not None:
        db.refresh(acc)

    record_security_event(
        db,
        actor_user_id=admin.id,
        event_type="admin.user_enabled" if payload.is_active else "admin.user_disabled",
        target_type="user",
        target_id=str(target.id),
        outcome="ok",
    )

    return AdminUserSummaryResponse(
        id=target.id,
        full_name=target.full_name,
        email=target.email,
        role=target.role,
        is_active=target.is_active,
        created_at=target.created_at,
        account_number=acc.account_number if acc else None,
        balance=Decimal(acc.balance).quantize(Decimal("0.01")) if acc else None,
        daily_transfer_limit=Decimal(acc.daily_transfer_limit).quantize(Decimal("0.01")) if acc else None,
        account_status=acc.status if acc else None,
    )


@router.patch("/users/{user_id}/limit", response_model=AdminUserSummaryResponse)
def admin_update_user_limit(
    user_id: int,
    payload: DailyLimitUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    acc = db.execute(select(Account).where(Account.user_id == target.id)).scalar_one_or_none()
    if acc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found for this user.")

    acc.daily_transfer_limit = payload.daily_transfer_limit
    db.commit()
    db.refresh(acc)
    record_security_event(
        db,
        actor_user_id=admin.id,
        event_type="admin.limit_updated",
        target_type="account",
        target_id=acc.account_number,
        outcome="ok",
    )
    return AdminUserSummaryResponse(
        id=target.id,
        full_name=target.full_name,
        email=target.email,
        role=target.role,
        is_active=target.is_active,
        created_at=target.created_at,
        account_number=acc.account_number,
        balance=Decimal(acc.balance).quantize(Decimal("0.01")),
        daily_transfer_limit=Decimal(acc.daily_transfer_limit).quantize(Decimal("0.01")),
        account_status=acc.status,
    )


@router.get("/transactions", response_model=list[TransactionResponse])
def list_all_transactions(
    limit: int = Query(default=100, ge=1, le=250),
    tx_type: Optional[str] = Query(default=None, pattern="^(deposit|withdrawal|transfer|reversal)$"),
    q: Optional[str] = Query(default=None, max_length=100),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    stmt = select(Transaction)
    if tx_type:
        stmt = stmt.where(Transaction.transaction_type == tx_type)
    if q and q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(or_(Transaction.reference.ilike(pat), Transaction.description.ilike(pat)))
    stmt = stmt.order_by(desc(Transaction.created_at), desc(Transaction.id)).limit(limit)
    rows = db.execute(stmt).scalars().all()
    return [serialize_transaction(tx) for tx in rows]


@router.post("/transactions/{reference}/reverse", response_model=TransactionResponse, status_code=status.HTTP_201_CREATED)
def admin_reverse_transfer(
    reference: str,
    payload: TransactionReversalRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    cleaned = reference.strip().upper()
    try:
        rev_tx = reverse_transfer(db, cleaned, payload.reason)
        record_security_event(
            db,
            actor_user_id=admin.id,
            event_type="admin.tx_reversed",
            target_type="transaction",
            target_id=cleaned,
            outcome="ok",
            reference=rev_tx.reference,
        )
        return serialize_transaction(rev_tx)
    except HTTPException as exc:
        record_security_event(
            db,
            actor_user_id=admin.id,
            event_type="admin.tx_reverse_rejected",
            target_type="transaction",
            target_id=cleaned,
            outcome=f"rejected_{exc.status_code}",
        )
        raise


@router.get("/audit-events", response_model=list[AuditEventResponse])
def list_audit_events(
    limit: int = Query(default=100, ge=1, le=250),
    event_type: Optional[str] = Query(default=None, max_length=64),
    q: Optional[str] = Query(default=None, max_length=100),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    stmt = select(ApplicationAuditEvent)
    if event_type and event_type.strip():
        stmt = stmt.where(ApplicationAuditEvent.event_type.ilike(f"%{event_type.strip()}%"))
    if q and q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                ApplicationAuditEvent.event_type.ilike(pat),
                ApplicationAuditEvent.target_id.ilike(pat),
                ApplicationAuditEvent.vault_reference.ilike(pat),
            )
        )
    stmt = stmt.order_by(desc(ApplicationAuditEvent.created_at), desc(ApplicationAuditEvent.id)).limit(limit)
    rows = db.execute(stmt).scalars().all()
    return [AuditEventResponse.model_validate(item) for item in rows]


@router.get("/audit-events/export.csv")
def export_audit_events_csv(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(ApplicationAuditEvent)
        .order_by(desc(ApplicationAuditEvent.created_at), desc(ApplicationAuditEvent.id))
        .limit(500)
    ).scalars().all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Event", "Actor User ID", "Target Type", "Target ID", "Vault Status", "Witness Ref", "Time (UTC)"])
    for ev in rows:
        writer.writerow(
            [
                csv_safe_cell(ev.event_type),
                csv_safe_cell(ev.actor_user_id),
                csv_safe_cell(ev.target_type),
                csv_safe_cell(ev.target_id),
                csv_safe_cell(ev.delivery_status),
                csv_safe_cell(ev.vault_reference or ""),
                ev.created_at.isoformat(),
            ]
        )
    record_security_event(
        db,
        actor_user_id=admin.id,
        event_type="admin.audit_exported",
        target_type="audit_log",
        target_id="application_audit_events",
        outcome="ok",
    )
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="zeroblind-audit-events.csv"'},
    )
