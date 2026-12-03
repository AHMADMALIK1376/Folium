"""Add user_preferences: one row per person, autoformat first

Revision ID: a7c4e2d91f53
Revises: c5e7a91b3d24
Create Date: 2026-12-03

Made by the first change, so existing people need no backfill. No row, or null
autoformat, means the defaults: every rule on, none announced yet.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "a7c4e2d91f53"
down_revision = "c5e7a91b3d24"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "user_preferences",
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("autoformat", postgresql.JSONB(), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("user_preferences")
