# ZeroBlind Digital Banking System

Academic simulated digital banking application built as an isolated extension on top of the existing ZeroBlind Rocky Linux 9.9 environment.

---

## Architecture and Separation of Responsibilities

All four layers run on separated roles while preserving every existing ZeroBlind firewall, SELinux, TLS, and vault control:

```text
Browser (HTTPS :443)
   |
   v
HSP-GW (10.20.0.11 / 10.30.0.11)
   |-- Nginx TLS 1.2/1.3 serves built React frontend (/var/www/hsp-app)
   |-- Preserves existing C11 sample backend on 127.0.0.1:8080 (/hsp-sample)
   |-- Proxies /api/* -> 127.0.0.1:8000 (FastAPI systemd unit: hsp-bank-api)
   |
   +--> Private VLAN 30 (10.30.0.20:5432, TLS + scram-sha-256) --> HSP-DB (PostgreSQL 13, hsp_app_db)
   |
   +--> Local /dev/log (local6) -> host rsyslog mTLS (10.20.0.18:6514) --> HSP-Vault (Zero-SSH Witness)
```

Key design invariants:
- Fixed decimal precision (`NUMERIC(14, 2)` in PostgreSQL and Python `Decimal`) is used for every PKR amount; binary floating point is never used for money.
- Transfers lock sender and recipient account rows inside one database transaction in ascending account ID order (`SELECT ... FOR UPDATE`), debiting and crediting together or rolling back both on failure.
- Ownership and admin checks run strictly on the backend from signed JWT tokens; browser-supplied balances or user IDs are ignored.
- Application database audit rows (`application_audit_events`) record honest forwarding status (`queued_for_mtls_syslog` in production, `local_dev_stub_only` in local testing) separately from the authoritative sealed hash-chain store on `hsp-vault`.

---

## Directory Structure

| Path | Purpose |
|---|---|
| `banking-app/backend/` | FastAPI modular monolith (`app/`), Alembic migrations (`alembic/`), demo seeding (`app/seed.py`), and `pytest` suite (`tests/`) |
| `banking-app/frontend/` | React + TypeScript + Motion scroll-driven 3D Clay/Apple UI with light default + radial ink-spread dark toggle |
| `banking-app/deploy/` | `hsp-bank-api.service` systemd unit, proposed minimal Nginx gateway config, and least-privilege PostgreSQL setup SQL |

---

## Environment Variables (`banking-app/backend/.env.example`)

Copy `banking-app/backend/.env.example` to `.env` for local development or `/etc/hsp-bank/backend.env` (`chmod 0600`) for deployment. Do not commit real secrets.

| Variable | Example | Description |
|---|---|---|
| `ENVIRONMENT` | `production` | Rejects missing `JWT_SECRET_KEY` when set to `production` |
| `DATABASE_URL` | `postgresql+psycopg://hsp_app_user:PASS@10.30.0.20:5432/hsp_app_db?sslmode=verify-ca&sslrootcert=/etc/hsp/tls/hsp-ca.crt` | Private-VLAN TLS PostgreSQL connection string |
| `JWT_SECRET_KEY` | `$(openssl rand -hex 32)` | Secret key for signing short-lived JWT access tokens |
| `JWT_EXPIRE_MINUTES` | `30` | Token lifetime in minutes |
| `CORS_ORIGINS` | `https://10.20.0.11,http://127.0.0.1:5173` | Allowed origins for direct dev testing |
| `VAULT_TRANSPORT_MODE` | `syslog_mtls` | `syslog_mtls` emits to `/dev/log` (`local6`) for host mTLS forwarding; `local_stub` writes local JSONL for dev/tests |
| `VAULT_STUB_LOG_PATH` | `./dev-vault-stub.jsonl` | Target file when `VAULT_TRANSPORT_MODE=local_stub` |

---

## Database Schema and Migrations

Tables created by `alembic/versions/0001_initial_banking_schema.py` and `0002_banking_enhancements.py`:
- `users`: `id`, `full_name`, `email` (unique), `password_hash` (bcrypt), `role` (`user`/`admin`), `is_active`, `created_at`
- `accounts`: `id`, `user_id`, `account_number` (unique), `balance` (`NUMERIC(14,2)` >= 0), `daily_transfer_limit` (`NUMERIC(14,2)` > 0), `currency` (`PKR`), `status` (`active`/`disabled`), `created_at`
- `transactions`: `id`, `reference` (unique), `idempotency_key` (unique, nullable), `related_reference` (nullable), `sender_account_id`, `receiver_account_id`, `transaction_type` (`deposit`/`withdrawal`/`transfer`/`reversal`), `amount` (`NUMERIC(14,2)` > 0), `status` (`completed`/`failed`/`reversed`), `description`, `created_at`
- `beneficiaries`: `id`, `owner_user_id`, `recipient_account_id`, `nickname`, `created_at`
- `application_audit_events`: `id`, `actor_user_id`, `event_type`, `target_type`, `target_id`, `created_at`, `delivery_status`, `vault_reference`

Run migrations:

```bash
cd banking-app/backend
alembic upgrade head
python -m app.seed
```

---

## API Reference

| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Lightweight service health status |
| `GET` | `/api/ready` | Public | Database connectivity and vault transport readiness |
| `POST` | `/api/auth/register` | Public | Creates active demo user + `PKR` account (`0.00` balance) and returns JWT |
| `POST` | `/api/auth/login` | Public | Verifies bcrypt password, checks `is_active`, emits vault login event |
| `POST` | `/api/auth/logout` | Authenticated | Records logout security event |
| `PATCH` | `/api/auth/password` | Authenticated | Verifies current password and rotates bcrypt hash cleanly |
| `GET` | `/api/auth/me` | Authenticated | Returns signed-in user profile |
| `GET` | `/api/accounts/lookup` | Authenticated | Resolves recipient account number to owner name & active/disabled state |
| `GET` | `/api/accounts/me` | Owner | Returns caller's own account number, balance, daily limit, and status |
| `GET` | `/api/accounts/me/summary` | Owner | Returns deposits, transfers in/out, and remaining UTC daily transfer limit |
| `PATCH` | `/api/accounts/me/limits` | Owner | Updates account daily transfer limit (`PKR 1,000.00` – `500,000.00`) |
| `GET` | `/api/accounts/me/transactions` | Owner | Filterable transaction history (`tx_type`, `direction`, `q`, pagination) |
| `GET` | `/api/accounts/me/transactions/{reference}` | Owner | Single owner-scoped transaction receipt |
| `GET` | `/api/accounts/me/statement.csv` | Owner | Downloads formula-safe UTF-8 CSV statement |
| `GET` | `/api/accounts/me/security-events` | Owner | Lists user's personal sign-in, password, limit, and export audit entries |
| `GET` | `/api/beneficiaries` | Owner | Lists saved transfer recipients |
| `POST` | `/api/beneficiaries` | Owner | Saves a recipient account with a friendly nickname |
| `DELETE` | `/api/beneficiaries/{id}` | Owner | Removes a saved recipient |
| `POST` | `/api/transactions/deposit` | Owner | Atomically credits positive `PKR` amount (supports `idempotency_key`) |
| `POST` | `/api/transactions/withdraw` | Owner | Atomically debits if sufficient balance exists (supports `idempotency_key`) |
| `POST` | `/api/transactions/transfer` | Owner | Atomically debits sender and credits recipient inside one locked transaction + daily limit check |
| `GET` | `/api/admin/summary` | Admin | Returns counts of users, accounts, transactions, and total PKR volume |
| `GET` | `/api/admin/users` | Admin | Lists or searches users (`?q=`) and linked account balances/limits |
| `PATCH` | `/api/admin/users/{user_id}/status` | Admin | Disables or re-enables a user and linked account |
| `PATCH` | `/api/admin/users/{user_id}/limit` | Admin | Overrides a user's daily transfer limit |
| `GET` | `/api/admin/transactions` | Admin | Searches and filters transactions across all demo accounts |
| `POST` | `/api/admin/transactions/{reference}/reverse` | Admin | Atomically reverses a completed transfer if recipient holds sufficient balance |
| `GET` | `/api/admin/audit-events` | Admin | Searches application audit records with vault delivery status |
| `GET` | `/api/admin/audit-events/export.csv` | Admin | Exports audit events as CSV |

---

## Local Development and Automated Tests

### 1. Run Backend Tests

```bash
cd banking-app/backend
pip install -r requirements-dev.txt
pytest -v
```

### 2. Run Locally (Backend + Frontend)

Terminal 1 (FastAPI):
```bash
cd banking-app/backend
cp .env.example .env
# Edit .env: ENVIRONMENT=development, VAULT_TRANSPORT_MODE=local_stub, DATABASE_URL=sqlite:///./zeroblind_bank_dev.db
alembic upgrade head
python -m app.seed
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Terminal 2 (React Frontend):
```bash
cd banking-app/frontend
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

---

## Production Deployment Steps (ZeroBlind Cluster)

1. **Create least-privilege PostgreSQL database on `hsp-db` (`10.30.0.20`):**
   ```bash
   sudo -u postgres psql -v app_pass="'REPLACE_WITH_STRONG_PASSWORD'" -f banking-app/deploy/db-init-least-privilege.sql
   ```
   Existing `/var/lib/pgsql/data/pg_hba.conf` already permits `hostssl hsp_app_db hsp_app_user 10.30.0.0/24 scram-sha-256`.

2. **Install FastAPI service on `hsp-gw` (`127.0.0.1:8000`):**
   ```bash
   sudo useradd --system --shell /sbin/nologin --home-dir /nonexistent hspbank
   sudo mkdir -p /opt/hsp-bank /etc/hsp-bank
   # Copy banking-app/backend to /opt/hsp-bank/backend, create Python venv, install requirements.txt
   # Populate /etc/hsp-bank/backend.env with chmod 0600 and chown hspbank:hspbank
   sudo -u hspbank bash -c 'cd /opt/hsp-bank/backend && set -a && source /etc/hsp-bank/backend.env && /opt/hsp-bank/venv/bin/alembic upgrade head && /opt/hsp-bank/venv/bin/python -m app.seed'
   sudo cp banking-app/deploy/hsp-bank-api.service /etc/systemd/system/
   sudo systemctl daemon-reload && sudo systemctl enable --now hsp-bank-api
   ```

3. **Build frontend & update Nginx gateway (`hsp-gw`):**
   ```bash
   cd banking-app/frontend && npm install && npm run build
   sudo cp -r dist/* /var/www/hsp-app/
   sudo semanage port -m -t http_port_t -p tcp 8000
   sudo cp /etc/nginx/conf.d/hsp-gateway.conf /etc/nginx/conf.d/hsp-gateway.conf.bak
   sudo cp banking-app/deploy/hsp-gateway-banking.conf.proposed /etc/nginx/conf.d/hsp-gateway.conf
   sudo nginx -t && sudo systemctl reload nginx
   ```

4. **End-to-End Demo Verification:**
   - Open `https://10.20.0.11/` in a browser -> verify 3D landing experience and light/dark ink toggle.
   - Sign in as demo customer (`ayesha@zeroblind.local`), deposit `PKR 2,000.00`, withdraw `PKR 500.00`, save `ZB-PKR-10000002` as a beneficiary, verify live recipient name lookup, and transfer `PKR 1,500.00` (`bilal@zeroblind.local`).
   - Open any transaction row for a printable receipt and export `statement.csv`.
   - Sign in as admin (`admin@zeroblind.local`) -> inspect user balances, transaction history, test atomic transfer reversal, review activity feed, and disable `bilal@zeroblind.local` to confirm blocked transfers.
   - Inspect `/var/log/hsp-vault/ingest/10.20.0.11.jsonl` on `hsp-vault` console to confirm `zeroblind-bank` security events arrived over mTLS `:6514`.

---

## Temporary Public Demonstration Mode ("Public Demo, Private Infrastructure")

To let an examiner browse from their own laptop without exposing internal ZeroBlind infrastructure:
- PostgreSQL (`:5432`), Vault syslog (`:6514`), SSH (`:22`), and interactive OS terminals/test runners stay **private** (`HTTP 403` when `--public-demo-readonly` is active).
- Only HTTPS routes for the banking demo (`/`, `/api/*` rate-limited) and/or the read-only ZeroBlind dashboard (`/portal/`) are exposed temporarily during the session.
- Use `banking-app/deploy/hsp-gateway-public-demo.conf.proposed` behind a temporary tunnel or gateway, or run `Start-Public-Demo.ps1` locally during the viva and stop it immediately afterwards (`Ctrl+C`).
