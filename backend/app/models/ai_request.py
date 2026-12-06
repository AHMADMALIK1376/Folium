import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AiRequest(Base):
    """One call to Claude. No content columns, by design (#70) -- the PRD's
    own AI rule is "logged with feature, size and outcome ... never the
    content". `instruction` is the category the caller picked (`shorter`,
    `fix_grammar`, ...), never free text, so even a custom instruction's
    wording never lands here.

    user_id is CASCADE: deleting an account removes its AI logs along with its
    documents (PRD 9.4). document_id is SET NULL rather than CASCADE -- unlike
    publications, which are a document's own history, this is a per-user usage
    log, and the count a daily limit is checked against must not shrink just
    because a document involved in it was later deleted.
    """

    __tablename__ = "ai_requests"

    id: Mapped[uuid.UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("documents.id", ondelete="SET NULL"), nullable=True
    )
    # "rewrite" for now (#70); "summarise" / "ask" / "draft" / "proofread"
    # join once their own issues land (M6.2-M7.2).
    feature: Mapped[str] = mapped_column(String(30), nullable=False)
    # The category the caller picked (shorter · longer · clearer · fix_grammar
    # · tone · custom), never the instruction's own wording.
    instruction: Mapped[str | None] = mapped_column(String(30), nullable=True)
    input_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    output_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # None until something sets it: "error" if the call itself failed; accepted
    # / rejected arrive with #72's editor-side accept/insert/discard actions,
    # which is the first place that outcome is actually known.
    outcome: Mapped[str | None] = mapped_column(String(20), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    # The daily limiter's own query: how many rows this user has since
    # midnight UTC. Composite rather than two single-column indexes, so that
    # query is one index scan instead of a bitmap AND of two.
    __table_args__ = (Index("idx_ai_requests_user_time", "user_id", "created_at"),)
