"""Give a document its own set of paragraph styles

Revision ID: c5e7a91b3d24
Revises: b8d3f2a60c17
Create Date: 2026-12-03

Null until someone changes a style: a document that never has keeps following
the application's default set, as page_setup does. One jsonb column, because a
style set is read and written whole and nothing queries inside it; its shape is
enforced by app/schemas/styles.py.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "c5e7a91b3d24"
down_revision = "b8d3f2a60c17"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("documents", sa.Column("styles", postgresql.JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("documents", "styles")
