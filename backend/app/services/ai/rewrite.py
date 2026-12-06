"""POST /documents/{id}/ai/rewrite's own logic.

Permission is the router's job (`get_document` runs, and refuses, before
this is ever reached) -- what belongs here is picking the text a rewrite
should see (#71's context selector) and composing it with the chosen
preset (#71's prompt presets) before handing both to the shared
gate-call-log pipeline every AI feature shares.

#70 shipped this sending the whole document as context, documented there as
a deliberate, temporary scope cut. #71 is that cut resolved: the passage is
now read, by ProseMirror position, from exactly what the caller selected.
"""

from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import Document, User
from app.schemas.ai import RewriteRequest
from app.services.ai import pipeline
from app.services.ai.context import (
    DEFAULT_CAPS,
    SelectionContext,
    SelectionTooLongError,
    selection_context,
)
from app.services.ai.presets import rewrite_system_prompt
from app.services.ai.sse import sse_event


def compose_user_text(ctx: SelectionContext) -> str:
    """What Claude actually reads: the outline for orientation, the
    surrounding text for continuity, then the passage to act on -- labelled,
    so the model never has to guess which part is the one to rewrite.
    """
    parts = []
    if ctx.outline:
        parts.append("Document outline:\n" + "\n".join(f"- {h}" for h in ctx.outline))
    if ctx.neighbours:
        parts.append("Surrounding text:\n" + ctx.neighbours)
    parts.append("Passage to rewrite:\n" + ctx.selection)
    return "\n\n".join(parts)


async def stream_rewrite(
    db: AsyncSession, *, document: Document, user: User, request: RewriteRequest
) -> AsyncIterator[bytes]:
    # Checked here too, cheaply, before any document work: off means off
    # before the selection is even parsed, not just before the call to
    # Claude. pipeline.run checks it again -- correct either way this is
    # reached, just wasted work avoided when it's the reason to stop at all.
    if not settings.ai_available:
        yield sse_event("error", {"code": "ai_disabled"})
        return

    try:
        ctx = selection_context(document.content, request.selection.from_, request.selection.to, caps=DEFAULT_CAPS)
    except (SelectionTooLongError, ValueError):
        # Both land on the wire contract's own `too_long`: a selection the
        # document can't actually support -- too big, or (the schema checks
        # shape but not against a real document) past its end, most likely
        # because the document changed underneath a stale selection -- is
        # "this selection doesn't work" either way, and the contract has no
        # second code to spend on telling them apart.
        yield sse_event("error", {"code": "too_long"})
        return

    system = rewrite_system_prompt(request.instruction, request.tone, request.detail)
    user_text = compose_user_text(ctx)

    async for frame in pipeline.run(
        db,
        user_id=user.id,
        document_id=document.id,
        feature="rewrite",
        instruction=request.instruction,
        system=system,
        user_text=user_text,
    ):
        yield frame
