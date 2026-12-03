import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class DocumentVersion(Base):
    __tablename__ = "document_versions"

    id: Mapped[uuid.UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    document_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False
    )
    content: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    # What made it (#65): an autosave snapshot, a name someone gave it, the text
    # before or after a review, or the text a restore replaced. Named versions
    # are never pruned.
    kind: Mapped[str] = mapped_column(String(20), nullable=False, server_default="auto", default="auto")
    # A named version's name; for the others, a description ("3 accepted").
    label: Mapped[str | None] = mapped_column(String(120), nullable=True)

    __table_args__ = (
        Index("idx_versions_document_created", "document_id", "created_at"),
        CheckConstraint(
            "kind IN ('auto', 'named', 'review', 'before_review', 'restore')", name="ck_version_kind"
        ),
    )
