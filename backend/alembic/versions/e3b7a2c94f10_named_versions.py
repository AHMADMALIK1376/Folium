"""Named versions: document_versions.kind and label

Revision ID: e3b7a2c94f10
Revises: d81f3c5a2e70
Create Date: 2026-12-03

Every existing version is an autosave snapshot, so `kind` defaults to 'auto'
and `label` to null: nothing to backfill (#65).
"""

import sqlalchemy as sa

from alembic import op

revision = "e3b7a2c94f10"
down_revision = "d81f3c5a2e70"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "document_versions", sa.Column("kind", sa.String(20), nullable=False, server_default="auto")
    )
    op.add_column("document_versions", sa.Column("label", sa.String(120), nullable=True))
    op.create_check_constraint(
        "ck_version_kind",
        "document_versions",
        "kind IN ('auto', 'named', 'review', 'before_review', 'restore')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_version_kind", "document_versions", type_="check")
    op.drop_column("document_versions", "label")
    op.drop_column("document_versions", "kind")
