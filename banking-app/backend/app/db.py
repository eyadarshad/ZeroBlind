"""Database engine and session helpers using SQLAlchemy 2.x."""
from __future__ import annotations

from typing import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings


class Base(DeclarativeBase):
    """Base class inherited by all database table models."""


def create_db_engine(database_url: str | None = None):
    url = database_url or get_settings().database_url
    connect_args = {}
    if url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    return create_engine(url, pool_pre_ping=True, future=True, connect_args=connect_args)


engine = create_db_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    """Yield one database session per HTTP request and always close it cleanly."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_ready(db: Session) -> bool:
    """Verify PostgreSQL / SQLite responds to a lightweight SELECT 1 query."""
    try:
        db.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
