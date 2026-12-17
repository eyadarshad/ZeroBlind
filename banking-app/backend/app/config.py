"""Application configuration loaded from environment variables."""
from __future__ import annotations

import os
from dataclasses import dataclass
from typing import List


def _load_dotenv_if_present() -> None:
    """Load simple KEY=VALUE pairs from a local .env file without overwriting real env vars."""
    env_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), ".env")
    if not os.path.isfile(env_path):
        return
    with open(env_path, "r", encoding="utf-8") as handle:
        for raw_line in handle:
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val


_load_dotenv_if_present()


@dataclass(frozen=True)
class Settings:
    app_name: str
    environment: str
    database_url: str
    jwt_secret_key: str
    jwt_algorithm: str
    jwt_expire_minutes: int
    cors_origins: List[str]
    vault_transport_mode: str
    vault_host_ip: str
    vault_host_port: int
    vault_stub_log_path: str


def get_settings() -> Settings:
    raw_origins = os.getenv("CORS_ORIGINS", "http://127.0.0.1:5173,http://localhost:5173")
    origins = [item.strip() for item in raw_origins.split(",") if item.strip()]

    secret = os.getenv("JWT_SECRET_KEY", "").strip()
    env_name = os.getenv("ENVIRONMENT", "development").strip()
    if not secret:
        if env_name == "production":
            raise RuntimeError("JWT_SECRET_KEY must be set in production.")
        # Development/test fallback only — never used in production
        secret = "dev-only-ephemeral-secret-change-in-production"

    return Settings(
        app_name=os.getenv("APP_NAME", "ZeroBlind Digital Banking System"),
        environment=env_name,
        database_url=os.getenv("DATABASE_URL", "sqlite:///./zeroblind_bank_dev.db"),
        jwt_secret_key=secret,
        jwt_algorithm=os.getenv("JWT_ALGORITHM", "HS256"),
        jwt_expire_minutes=int(os.getenv("JWT_EXPIRE_MINUTES", "30")),
        cors_origins=origins,
        vault_transport_mode=os.getenv("VAULT_TRANSPORT_MODE", "local_stub"),
        vault_host_ip=os.getenv("VAULT_HOST_IP", "10.20.0.18"),
        vault_host_port=int(os.getenv("VAULT_HOST_PORT", "6514")),
        vault_stub_log_path=os.getenv("VAULT_STUB_LOG_PATH", "./dev-vault-stub.jsonl"),
    )
