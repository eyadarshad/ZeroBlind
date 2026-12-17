"""Authentication routes: demo user registration, login, logout, and current session info."""
from __future__ import annotations

from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import Account, User
from app.schemas import (
    AccountResponse,
    AuthResponse,
    LoginRequest,
    PasswordChangeRequest,
    RegisterRequest,
    UserResponse,
)
from app.security import (
    create_access_token,
    get_current_user,
    hash_password,
    login_rate_limiter,
    verify_password,
)
from app.services.ledger import generate_account_number
from app.vault_audit import record_security_event

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    existing = db.execute(select(User).where(User.email == payload.email)).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        full_name=payload.full_name,
        email=payload.email,
        password_hash=hash_password(payload.password),
        role="user",
        is_active=True,
    )
    db.add(user)
    db.flush()

    account = Account(
        user_id=user.id,
        account_number=generate_account_number(),
        balance=Decimal("0.00"),
        currency="PKR",
        status="active",
    )
    db.add(account)
    db.commit()
    db.refresh(user)
    db.refresh(account)

    record_security_event(
        db,
        actor_user_id=user.id,
        event_type="auth.register",
        target_type="account",
        target_id=account.account_number,
        outcome="ok",
    )

    settings = get_settings()
    token = create_access_token(user.id, user.role)
    return AuthResponse(
        access_token=token,
        expires_in_minutes=settings.jwt_expire_minutes,
        user=UserResponse.model_validate(user),
        account=AccountResponse.model_validate(account),
    )


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    client_host = request.client.host if request.client else "unknown"
    rate_key = f"{client_host}:{payload.email}"

    if login_rate_limiter.is_blocked(rate_key):
        record_security_event(
            db,
            actor_user_id=None,
            event_type="auth.login_rate_limited",
            target_type="user",
            target_id=payload.email[:64],
            outcome="rate_limited",
        )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed login attempts. Wait two minutes before trying again.",
        )

    user = db.execute(select(User).where(User.email == payload.email)).scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash):
        login_rate_limiter.record_failure(rate_key)
        record_security_event(
            db,
            actor_user_id=user.id if user else None,
            event_type="auth.login_failed",
            target_type="user",
            target_id=str(user.id) if user else "unknown",
            outcome="rejected",
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not user.is_active:
        record_security_event(
            db,
            actor_user_id=user.id,
            event_type="auth.login_blocked_disabled",
            target_type="user",
            target_id=str(user.id),
            outcome="blocked",
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is disabled. Contact an administrator.",
        )

    login_rate_limiter.clear(rate_key)
    account = db.execute(select(Account).where(Account.user_id == user.id)).scalar_one_or_none()
    record_security_event(
        db,
        actor_user_id=user.id,
        event_type="auth.login_success",
        target_type="user",
        target_id=str(user.id),
        outcome="ok",
    )

    settings = get_settings()
    token = create_access_token(user.id, user.role)
    return AuthResponse(
        access_token=token,
        expires_in_minutes=settings.jwt_expire_minutes,
        user=UserResponse.model_validate(user),
        account=AccountResponse.model_validate(account) if account else None,
    )


@router.patch("/password")
def change_password(
    payload: PasswordChangeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user.password_hash):
        record_security_event(
            db,
            actor_user_id=current_user.id,
            event_type="auth.password_change_failed",
            target_type="user",
            target_id=str(current_user.id),
            outcome="rejected",
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    if payload.current_password == payload.new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must differ from your current password.",
        )
    current_user.password_hash = hash_password(payload.new_password)
    db.commit()
    record_security_event(
        db,
        actor_user_id=current_user.id,
        event_type="auth.password_changed",
        target_type="user",
        target_id=str(current_user.id),
        outcome="ok",
    )
    return {"status": "password_updated"}


@router.post("/logout")
def logout(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    record_security_event(
        db,
        actor_user_id=current_user.id,
        event_type="auth.logout",
        target_type="user",
        target_id=str(current_user.id),
        outcome="ok",
    )
    return {"status": "logged_out"}


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return UserResponse.model_validate(current_user)
