"""Add the `suggest` share role

Revision ID: d81f3c5a2e70
Revises: a7c4e2d91f53
Create Date: 2026-12-03

Between comment and edit: someone who may propose changes as suggestions and
never make them directly (#63). Existing shares keep their role.
"""

from alembic import op

revision = "d81f3c5a2e70"
down_revision = "a7c4e2d91f53"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint("ck_share_permission", "document_shares", type_="check")
    op.create_check_constraint(
        "ck_share_permission", "document_shares", "permission IN ('view', 'comment', 'suggest', 'edit')"
    )


def downgrade() -> None:
    # Suggesters become commenters: the nearest role that cannot change the text.
    op.execute("UPDATE document_shares SET permission = 'comment' WHERE permission = 'suggest'")
    op.drop_constraint("ck_share_permission", "document_shares", type_="check")
    op.create_check_constraint(
        "ck_share_permission", "document_shares", "permission IN ('view', 'comment', 'edit')"
    )
