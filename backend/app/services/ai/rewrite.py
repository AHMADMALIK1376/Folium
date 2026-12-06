"""POST /documents/{id}/ai/rewrite's own logic.

Permission is the router's job (`get_document` runs, and refuses, before this
is ever reached) -- what belongs here is what is specific to AI: the kill
switch, the daily limit, the call to Claude, and logging the attempt without
ever logging its content.

Scope cut, documented rather than silently shipped: reading exactly the text
a user selected out of the stored document -- not the whole thing -- is #71's
job ("Context selector and prompt presets"). This first cut sends the whole
document's plain text (`content_text`, already maintained for search) as
context, so the service, the limiter and the SSE contract can be built and
tested end to end without waiting on real selection-to-text mapping. The
practical effect: the rewrite this produces is not yet reliably scoped to
only what the caller selected.
"""

import logging
from collections.abc import AsyncIterator
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import AiRequest, Document, User
from app.schemas.ai import RewriteRequest
from app.services.ai import limiter
from app.services.ai.client import open_stream
from app.services.ai.sse import sse_event

logger = logging.getLogger(__name__)

# Provisional prompt presets -- #71 replaces these with the real "prompt
# presets" the issue names; this first cut exists so there is an instruction
# behind the wire contract to test against. "custom" has no free-text payload
# yet (RewriteRequest carries none), so it falls back to a generic rewrite.
_INSTRUCTIONS: dict[str, str] = {
    "shorter": "Rewrite the passage to be noticeably shorter while keeping its meaning.",
    "longer": "Rewrite the passage with more detail while keeping its meaning and voice.",
    "clearer": "Rewrite the passage to be clearer and easier to read.",
    "fix_grammar": "Fix spelling and grammar in the passage without changing its meaning or voice.",
    "tone": "Rewrite the passage in a {tone} tone, keeping its meaning.",
    "custom": "Rewrite the passage to read better, keeping its meaning.",
}


def _system_prompt(request: RewriteRequest) -> str:
    template = _INSTRUCTIONS[request.instruction]
    body = template.format(tone=request.tone) if request.instruction == "tone" else template
    return (
        "You are rewriting a passage from a document in the Folium editor. "
        + body
        + " Reply with only the rewritten passage: no preamble, no quotation marks, no explanation."
    )


async def stream_rewrite(
    db: AsyncSession, *, document: Document, user: User, request: RewriteRequest
) -> AsyncIterator[bytes]:
    """The SSE body for one rewrite call. Always ends with exactly one of a
    `done` event or an `error` event -- never a bare stream close, so a client
    is never left guessing whether the connection or the request failed.
    """
    if not settings.ai_available:
        yield sse_event("error", {"code": "ai_disabled"})
        return

    now = datetime.now(UTC)
    status = await limiter.check(db, user_id=user.id, limit=settings.ai_daily_limit, now=now)
    if status.limit_reached:
        yield sse_event("error", {"code": "limit_reached", "resets_at": status.resets_at.isoformat()})
        return

    # Reserved before the call, not recorded after it: two requests racing
    # under the same near-exhausted limit must not both see room. A row
    # logged here is a slot spent, whatever happens to the call next.
    log = AiRequest(
        user_id=user.id,
        document_id=document.id,
        feature="rewrite",
        instruction=request.instruction,
    )
    db.add(log)
    await db.commit()
    await db.refresh(log)

    system = _system_prompt(request)
    context = document.content_text or ""

    try:
        async with open_stream(system=system, user_text=context) as stream:
            async for delta in stream.text_stream:
                yield sse_event("delta", {"text": delta})
            message = await stream.get_final_message()
    except Exception:
        # Never the passage, never the instruction's own wording -- only that
        # a call failed, and to which document/user, which is already what
        # every other error in this codebase logs.
        logger.exception(
            "AI rewrite upstream call failed (document_id=%s, user_id=%s)", document.id, user.id
        )
        log.outcome = "error"
        await db.commit()
        yield sse_event("error", {"code": "upstream_error"})
        return

    log.input_tokens = message.usage.input_tokens
    log.output_tokens = message.usage.output_tokens
    await db.commit()

    yield sse_event(
        "done",
        {
            "request_id": str(log.id),
            "usage": {"input": message.usage.input_tokens, "output": message.usage.output_tokens},
            "remaining_today": max(0, status.remaining - 1),
        },
    )
