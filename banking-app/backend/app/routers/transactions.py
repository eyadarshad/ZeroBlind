"""Deposit, withdrawal, and atomic transfer endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Account, User
from app.routers.accounts import serialize_transaction
from app.schemas import DepositWithdrawRequest, TransactionResponse, TransferRequest
from app.security import get_current_user
from app.services.ledger import deposit_funds, transfer_funds, withdraw_funds
from app.vault_audit import record_security_event

router = APIRouter(prefix="/api/transactions", tags=["transactions"])


@router.post("/deposit", response_model=TransactionResponse, status_code=status.HTTP_201_CREATED)
def deposit(
    payload: DepositWithdrawRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    own = db.execute(select(Account).where(Account.user_id == current_user.id)).scalar_one_or_none()
    try:
        tx, replayed = deposit_funds(
            db, current_user, payload.amount, payload.description, idempotency_key=payload.idempotency_key
        )
        if not replayed:
            record_security_event(
                db,
                actor_user_id=current_user.id,
                event_type="tx.deposit",
                target_type="account",
                target_id=own.account_number if own else "unknown",
                outcome="ok",
                reference=tx.reference,
            )
        return serialize_transaction(tx, own.id if own else None)
    except HTTPException as exc:
        record_security_event(
            db,
            actor_user_id=current_user.id,
            event_type="tx.deposit_rejected",
            target_type="account",
            target_id=own.account_number if own else "unknown",
            outcome=f"rejected_{exc.status_code}",
        )
        raise


@router.post("/withdraw", response_model=TransactionResponse, status_code=status.HTTP_201_CREATED)
def withdraw(
    payload: DepositWithdrawRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    own = db.execute(select(Account).where(Account.user_id == current_user.id)).scalar_one_or_none()
    try:
        tx, replayed = withdraw_funds(
            db, current_user, payload.amount, payload.description, idempotency_key=payload.idempotency_key
        )
        if not replayed:
            record_security_event(
                db,
                actor_user_id=current_user.id,
                event_type="tx.withdrawal",
                target_type="account",
                target_id=own.account_number if own else "unknown",
                outcome="ok",
                reference=tx.reference,
            )
        return serialize_transaction(tx, own.id if own else None)
    except HTTPException as exc:
        record_security_event(
            db,
            actor_user_id=current_user.id,
            event_type="tx.withdrawal_rejected",
            target_type="account",
            target_id=own.account_number if own else "unknown",
            outcome=f"rejected_{exc.status_code}",
        )
        raise


@router.post("/transfer", response_model=TransactionResponse, status_code=status.HTTP_201_CREATED)
def transfer(
    payload: TransferRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    own = db.execute(select(Account).where(Account.user_id == current_user.id)).scalar_one_or_none()
    try:
        tx, replayed = transfer_funds(
            db,
            current_user,
            payload.recipient_account_number,
            payload.amount,
            payload.description,
            idempotency_key=payload.idempotency_key,
        )
        if not replayed:
            record_security_event(
                db,
                actor_user_id=current_user.id,
                event_type="tx.transfer",
                target_type="account",
                target_id=payload.recipient_account_number,
                outcome="ok",
                reference=tx.reference,
            )
        return serialize_transaction(tx, own.id if own else None)
    except HTTPException as exc:
        record_security_event(
            db,
            actor_user_id=current_user.id,
            event_type="tx.transfer_rejected",
            target_type="account",
            target_id=payload.recipient_account_number,
            outcome=f"rejected_{exc.status_code}",
        )
        raise
