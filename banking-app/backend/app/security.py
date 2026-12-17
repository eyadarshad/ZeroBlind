"""Password hashing, JWT session tokens, login rate limiting, and role/ownership dependencies."""
from __future__ import annotations

from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from threading import Lock
from typing import Deque, Optional

import bcrypt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import User

bearer_scheme = HTTPBearer(auto_error=False)


class SlidingWindowRateLimiter:
    """Thread-safe per-key sliding-window attempt tracker for login protection."""

    def __init__(self, max_attempts: int = 5, window_seconds: int = 120) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._attempts: dict[str, Deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def _prune(self, dq: Deque[float], now_ts: float) -> None:
        cutoff = now_ts - self.window_seconds
        while dq and dq[0] < cutoff:
            dq.popleft()

    def is_blocked(self, key: str) -> bool:
        now_ts = datetime.now(timezone.utc).timestamp()
        with self._lock:
            dq = self._attempts[key]
            self._prune(dq, now_ts)
            return len(dq) >= self.max_attempts

    def record_failure(self, key: str) -> int:
        now_ts = datetime.now(timezone.utc).timestamp()
        with self._lock:
            dq = self._attempts[key]
            self._prune(dq, now_ts)
            dq.append(now_ts)
            return len(dq)

    def clear(self, key: str) -> None:
        with self._lock:
            self._attempts.pop(key, None)

    def reset_all(self) -> None:
        with self._lock:
            self._attempts.clear()


login_rate_limiter = SlidingWindowRateLimiter(max_attempts=5, window_seconds=120)


def hash_password(plain_password: str) -> str:
    """Hash a password with bcrypt using a fresh random per-user salt."""
    raw_bytes = plain_password.encode("utf-8")
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(raw_bytes, salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a password against its stored bcrypt hash safely."""
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: int, role: str, expires_delta: Optional[timedelta] = None) -> str:
    """Create a short-lived signed JWT token containing user ID and role."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    expire = now + (expires_delta or timedelta(minutes=settings.jwt_expire_minutes))
    payload = {
        "sub": str(user_id),
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict:
    """Validate JWT signature and expiry; raise 401 on any invalid or expired token."""
    settings = get_settings()
    try:
        return jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        )


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Authenticate the caller from the Bearer token and reject disabled accounts."""
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    payload = decode_access_token(credentials.credentials)
    raw_sub = payload.get("sub")
    try:
        user_id = int(raw_sub)
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed authentication token.",
        )

    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is currently disabled.",
        )
    return user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """Allow access only to active users whose stored role is 'admin'."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access is required.",
        )
    return current_user
