"""Add ai_requests

Revision ID: f1a9d4e7c832
Revises: e3b7a2c94f10
Create Date: 2026-12-07

#70 (M6.1). No content columns: feature, the instruction's category (never its
wording), token counts and an outcome, so the daily limiter and future quality
logging never have Claude-sent text to protect. user_id CASCADEs with the
account; document_id SETs NULL so the usage log outlives any one document.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "f1a9d4e7c832"
down_revision = "e3b7a2c94f10"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "ai_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("document_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("feature", sa.String(30), nullable=False),
        sa.Column("instruction", sa.String(30), nullable=True),
        sa.Column("input_tokens", sa.Integer(), nullable=True),
        sa.Column("output_tokens", sa.Integer(), nullable=True),
        sa.Column("outcome", sa.String(20), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["document_id"], ["documents.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_ai_requests_user_time", "ai_requests", ["user_id", "created_at"])


def downgrade() -> None:
    op.drop_index("idx_ai_requests_user_time", table_name="ai_requests")
    op.drop_table("ai_requests")
