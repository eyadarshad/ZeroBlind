"""Health and database readiness probes."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import check_database_ready, get_db

router = APIRouter(tags=["health"])


@router.get("/api/health")
def health():
    settings = get_settings()
    return {
        "status": "ok",
        "service": "zeroblind-banking-api",
        "environment": settings.environment,
        "simulation": True,
    }


@router.get("/api/ready")
def ready(db: Session = Depends(get_db)):
    if not check_database_ready(db):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is not ready.",
        )
    settings = get_settings()
    return {
        "status": "ready",
        "database": "connected",
        "vault_mode": settings.vault_transport_mode,
    }
