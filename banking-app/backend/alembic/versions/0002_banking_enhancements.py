"""Add daily transfer limits, idempotency keys, reversals, and saved beneficiaries.

Revision ID: 0002_banking_enhancements
Revises: 0001_initial_schema
Create Date: 2026-12-17
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0002_banking_enhancements"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("accounts", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                "daily_transfer_limit",
                sa.Numeric(precision=14, scale=2),
                nullable=False,
                server_default="100000.00",
            )
        )
        batch_op.create_check_constraint("ck_accounts_daily_limit_positive", "daily_transfer_limit > 0")

    with op.batch_alter_table("transactions", schema=None) as batch_op:
        batch_op.add_column(sa.Column("idempotency_key", sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column("related_reference", sa.String(length=40), nullable=True))
        batch_op.drop_constraint("ck_transactions_type_valid", type_="check")
        batch_op.drop_constraint("ck_transactions_status_valid", type_="check")
        batch_op.create_check_constraint(
            "ck_transactions_type_valid",
            "transaction_type IN ('deposit', 'withdrawal', 'transfer', 'reversal')",
        )
        batch_op.create_check_constraint(
            "ck_transactions_status_valid",
            "status IN ('completed', 'failed', 'reversed')",
        )

    op.create_index("ix_transactions_idempotency_key", "transactions", ["idempotency_key"], unique=True)
    op.create_index("ix_transactions_related_reference", "transactions", ["related_reference"], unique=False)

    op.create_table(
        "beneficiaries",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("owner_user_id", sa.Integer(), nullable=False),
        sa.Column("recipient_account_id", sa.Integer(), nullable=False),
        sa.Column("nickname", sa.String(length=80), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["owner_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["recipient_account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("owner_user_id", "recipient_account_id", name="uq_beneficiaries_owner_recipient"),
    )
    op.create_index("ix_beneficiaries_owner_user_id", "beneficiaries", ["owner_user_id"], unique=False)
    op.create_index("ix_beneficiaries_recipient_account_id", "beneficiaries", ["recipient_account_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_beneficiaries_recipient_account_id", table_name="beneficiaries")
    op.drop_index("ix_beneficiaries_owner_user_id", table_name="beneficiaries")
    op.drop_table("beneficiaries")

    op.drop_index("ix_transactions_related_reference", table_name="transactions")
    op.drop_index("ix_transactions_idempotency_key", table_name="transactions")

    with op.batch_alter_table("transactions", schema=None) as batch_op:
        batch_op.drop_constraint("ck_transactions_status_valid", type_="check")
        batch_op.drop_constraint("ck_transactions_type_valid", type_="check")
        batch_op.create_check_constraint(
            "ck_transactions_type_valid",
            "transaction_type IN ('deposit', 'withdrawal', 'transfer')",
        )
        batch_op.create_check_constraint(
            "ck_transactions_status_valid",
            "status IN ('completed', 'failed')",
        )
        batch_op.drop_column("related_reference")
        batch_op.drop_column("idempotency_key")

    with op.batch_alter_table("accounts", schema=None) as batch_op:
        batch_op.drop_constraint("ck_accounts_daily_limit_positive", type_="check")
        batch_op.drop_column("daily_transfer_limit")
