"""Saved recipient beneficiary book routes (strictly owner-scoped)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Account, Beneficiary, User
from app.schemas import BeneficiaryCreateRequest, BeneficiaryResponse
from app.security import get_current_user
from app.vault_audit import record_security_event

router = APIRouter(prefix="/api/beneficiaries", tags=["beneficiaries"])


def _serialize(item: Beneficiary) -> BeneficiaryResponse:
    acc = item.recipient_account
    owner_name = acc.owner.full_name if acc and acc.owner else "Unknown"
    return BeneficiaryResponse(
        id=item.id,
        account_number=acc.account_number if acc else "",
        owner_name=owner_name,
        nickname=item.nickname,
        account_status=acc.status if acc else "disabled",
        created_at=item.created_at,
    )


@router.get("", response_model=list[BeneficiaryResponse])
def list_beneficiaries(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(Beneficiary)
        .where(Beneficiary.owner_user_id == current_user.id)
        .order_by(Beneficiary.nickname.asc(), Beneficiary.id.asc())
    ).scalars().all()
    return [_serialize(r) for r in rows]


@router.post("", response_model=BeneficiaryResponse, status_code=status.HTTP_201_CREATED)
def add_beneficiary(
    payload: BeneficiaryCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    own_acc = db.execute(select(Account).where(Account.user_id == current_user.id)).scalar_one_or_none()
    target_acc = db.execute(
        select(Account).where(Account.account_number == payload.account_number)
    ).scalar_one_or_none()
    if target_acc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recipient account not found.")
    if own_acc is not None and target_acc.id == own_acc.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot save your own account as a beneficiary.",
        )

    existing = db.execute(
        select(Beneficiary).where(
            Beneficiary.owner_user_id == current_user.id,
            Beneficiary.recipient_account_id == target_acc.id,
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This recipient account is already saved in your beneficiaries.",
        )

    row = Beneficiary(
        owner_user_id=current_user.id,
        recipient_account_id=target_acc.id,
        nickname=payload.nickname,
    )
    db.add(row)
    db.commit()
    db.refresh(row)

    record_security_event(
        db,
        actor_user_id=current_user.id,
        event_type="beneficiary.added",
        target_type="account",
        target_id=target_acc.account_number,
        outcome="ok",
    )
    return _serialize(row)


@router.delete("/{beneficiary_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_beneficiary(
    beneficiary_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.get(Beneficiary, beneficiary_id)
    if row is None or row.owner_user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Saved recipient not found.")
    acc_num = row.recipient_account.account_number if row.recipient_account else str(beneficiary_id)
    db.delete(row)
    db.commit()
    record_security_event(
        db,
        actor_user_id=current_user.id,
        event_type="beneficiary.removed",
        target_type="account",
        target_id=acc_num,
        outcome="ok",
    )
