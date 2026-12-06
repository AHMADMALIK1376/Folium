"""The gate-call-log sequence every AI feature follows (#70's rewrite,
#71's ask and summarise): the kill switch, the daily limit, reserving the
attempt, the call to Claude, and logging the outcome -- never the content.

Factored out here once a second feature needed it, so a third (#73 onward)
is a system prompt and a user message away, not a copy of this sequence with
one new bug of its own.
"""

import logging
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import AiRequest
from app.services.ai import limiter
from app.services.ai.client import open_stream
from app.services.ai.sse import sse_event

logger = logging.getLogger(__name__)


async def run(
    db: AsyncSession,
    *,
    user_id: UUID,
    document_id: UUID,
    feature: str,
    instruction: str | None,
    system: str,
    user_text: str,
) -> AsyncIterator[bytes]:
    """The SSE body for one AI call. Always ends with exactly one of a
    `done` event or an `error` event -- never a bare stream close, so a
    client is never left guessing whether the connection or the request
    failed.
    """
    if not settings.ai_available:
        yield sse_event("error", {"code": "ai_disabled"})
        return

    now = datetime.now(UTC)
    status = await limiter.check(db, user_id=user_id, limit=settings.ai_daily_limit, now=now)
    if status.limit_reached:
        yield sse_event("error", {"code": "limit_reached", "resets_at": status.resets_at.isoformat()})
        return

    # Reserved before the call, not recorded after it: two requests racing
    # under the same near-exhausted limit must not both see room. A row
    # logged here is a slot spent, whatever happens to the call next.
    log = AiRequest(user_id=user_id, document_id=document_id, feature=feature, instruction=instruction)
    db.add(log)
    await db.commit()
    await db.refresh(log)

    try:
        async with open_stream(system=system, user_text=user_text) as stream:
            async for delta in stream.text_stream:
                yield sse_event("delta", {"text": delta})
            message = await stream.get_final_message()
    except Exception:
        # Never the passage, never the instruction's own wording -- only
        # that a call failed, and to which document/user.
        logger.exception(
            "AI %s upstream call failed (document_id=%s, user_id=%s)", feature, document_id, user_id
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
