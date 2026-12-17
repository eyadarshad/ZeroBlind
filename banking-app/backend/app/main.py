"""FastAPI application entrypoint for ZeroBlind Digital Banking System (Academic Simulation)."""
from __future__ import annotations

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.routers import accounts, admin, auth, beneficiaries, health, transactions


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        description="Simulated academic digital banking API deployed on the ZeroBlind Rocky Linux cluster.",
    )

    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_credentials=False,
            allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
            allow_headers=["Authorization", "Content-Type"],
        )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(_request: Request, exc: RequestValidationError):
        first_err = exc.errors()[0] if exc.errors() else {}
        msg = str(first_err.get("msg", "Invalid input values.")).replace("Value error, ", "")
        return JSONResponse(
            status_code=422,
            content={"detail": msg},
        )

    @app.exception_handler(Exception)
    async def safe_internal_exception_handler(_request: Request, _exc: Exception):
        # Never leak stack traces, SQL text, or environment details to browsers
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "An unexpected error occurred while processing the request."},
        )

    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(accounts.router)
    app.include_router(beneficiaries.router)
    app.include_router(transactions.router)
    app.include_router(admin.router)
    return app


app = create_app()
