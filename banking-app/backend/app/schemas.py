"""Pydantic request and response schemas with fixed-decimal money validation."""
from __future__ import annotations

from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _validate_money_amount(value: object) -> Decimal:
    """Ensure money inputs are finite, positive, and have at most 2 decimal places."""
    if isinstance(value, bool):
        raise ValueError("Amount must be a valid decimal number.")
    try:
        dec = Decimal(str(value).strip())
    except (InvalidOperation, ValueError):
        raise ValueError("Amount must be a valid decimal number.")
    if not dec.is_finite():
        raise ValueError("Amount must be finite.")
    if dec <= Decimal("0"):
        raise ValueError("Amount must be greater than zero.")
    if dec > Decimal("1000000000.00"):
        raise ValueError("Amount exceeds the maximum allowed single transaction limit.")
    # Reject more than 2 decimal places (for example, 10.123)
    if dec.as_tuple().exponent < -2:
        raise ValueError("Amount cannot have more than two decimal places.")
    return dec.quantize(Decimal("0.01"))


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("full_name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = " ".join(v.split())
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
            raise ValueError("Provide a valid email address.")
        return cleaned


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()


class DepositWithdrawRequest(BaseModel):
    amount: Decimal
    description: str = Field(default="", max_length=240)
    idempotency_key: Optional[str] = Field(default=None, max_length=64)

    @field_validator("amount", mode="before")
    @classmethod
    def check_amount(cls, v: object) -> Decimal:
        return _validate_money_amount(v)

    @field_validator("description")
    @classmethod
    def clean_desc(cls, v: str) -> str:
        return v.strip()

    @field_validator("idempotency_key")
    @classmethod
    def clean_idem(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None


class TransferRequest(BaseModel):
    recipient_account_number: str = Field(..., min_length=6, max_length=24)
    amount: Decimal
    description: str = Field(default="", max_length=240)
    idempotency_key: Optional[str] = Field(default=None, max_length=64)

    @field_validator("recipient_account_number")
    @classmethod
    def clean_account_num(cls, v: str) -> str:
        return v.strip().upper()

    @field_validator("amount", mode="before")
    @classmethod
    def check_amount(cls, v: object) -> Decimal:
        return _validate_money_amount(v)

    @field_validator("description")
    @classmethod
    def clean_desc(cls, v: str) -> str:
        return v.strip()

    @field_validator("idempotency_key")
    @classmethod
    def clean_idem(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None


class UserStatusUpdateRequest(BaseModel):
    is_active: bool


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)


class DailyLimitUpdateRequest(BaseModel):
    daily_transfer_limit: Decimal

    @field_validator("daily_transfer_limit", mode="before")
    @classmethod
    def check_limit(cls, v: object) -> Decimal:
        dec = _validate_money_amount(v)
        if dec < Decimal("1000.00") or dec > Decimal("500000.00"):
            raise ValueError("Daily transfer limit must be between PKR 1,000.00 and PKR 500,000.00.")
        return dec


class BeneficiaryCreateRequest(BaseModel):
    account_number: str = Field(..., min_length=6, max_length=24)
    nickname: str = Field(..., min_length=2, max_length=80)

    @field_validator("account_number")
    @classmethod
    def clean_acc(cls, v: str) -> str:
        return v.strip().upper()

    @field_validator("nickname")
    @classmethod
    def clean_nick(cls, v: str) -> str:
        cleaned = " ".join(v.split())
        if len(cleaned) < 2:
            raise ValueError("Nickname must be at least 2 characters.")
        return cleaned


class TransactionReversalRequest(BaseModel):
    reason: str = Field(default="", max_length=200)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, v: str) -> str:
        return v.strip()


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    role: str
    is_active: bool
    created_at: datetime


class AccountResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    account_number: str
    balance: Decimal
    daily_transfer_limit: Decimal = Decimal("100000.00")
    currency: str
    status: str
    created_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in_minutes: int
    user: UserResponse
    account: Optional[AccountResponse] = None


class TransactionResponse(BaseModel):
    id: int
    reference: str
    related_reference: Optional[str] = None
    transaction_type: str
    amount: Decimal
    currency: str = "PKR"
    status: str
    description: str
    sender_account_number: Optional[str] = None
    receiver_account_number: Optional[str] = None
    direction: str
    created_at: datetime


class AccountSummaryResponse(BaseModel):
    account_number: str
    balance_pkr: Decimal
    daily_transfer_limit_pkr: Decimal
    today_transferred_pkr: Decimal
    remaining_daily_limit_pkr: Decimal
    total_deposits_pkr: Decimal
    total_withdrawals_pkr: Decimal
    total_transfers_out_pkr: Decimal
    total_transfers_in_pkr: Decimal
    transaction_count: int


class RecipientLookupResponse(BaseModel):
    account_number: str
    owner_name: str
    status: str


class BeneficiaryResponse(BaseModel):
    id: int
    account_number: str
    owner_name: str
    nickname: str
    account_status: str
    created_at: datetime


class AdminUserSummaryResponse(BaseModel):
    id: int
    full_name: str
    email: str
    role: str
    is_active: bool
    created_at: datetime
    account_number: Optional[str] = None
    balance: Optional[Decimal] = None
    daily_transfer_limit: Optional[Decimal] = None
    account_status: Optional[str] = None


class AdminSummaryResponse(BaseModel):
    total_users: int
    active_users: int
    total_accounts: int
    active_accounts: int
    total_transactions: int
    total_volume_pkr: Decimal


class AuditEventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    actor_user_id: Optional[int]
    event_type: str
    target_type: str
    target_id: str
    created_at: datetime
    delivery_status: str
    vault_reference: Optional[str]
