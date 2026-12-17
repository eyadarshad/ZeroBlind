"""Shared pytest fixtures using an isolated temporary SQLite database and local vault stub log."""
from __future__ import annotations

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker


@pytest.fixture()
def test_env(tmp_path: Path):
    db_file = tmp_path / "test_banking.db"
    stub_file = tmp_path / "vault_stub.jsonl"

    os.environ["ENVIRONMENT"] = "development"
    os.environ["DATABASE_URL"] = f"sqlite:///{db_file}"
    os.environ["JWT_SECRET_KEY"] = "test-suite-jwt-secret-key-do-not-reuse"
    os.environ["VAULT_TRANSPORT_MODE"] = "local_stub"
    os.environ["VAULT_STUB_LOG_PATH"] = str(stub_file)

    from app.db import Base, get_db
    from app.main import create_app
    from app.security import login_rate_limiter

    login_rate_limiter.reset_all()

    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    Base.metadata.create_all(bind=engine)

    app = create_app()

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as client:
        yield {
            "client": client,
            "session_factory": TestingSession,
            "stub_file": stub_file,
        }

    engine.dispose()
