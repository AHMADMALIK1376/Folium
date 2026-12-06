"""The daily request limit (#70): "limit reached" is a per-user count against
`ai_requests` since midnight UTC, reset at the next midnight UTC.

UTC rather than the caller's own time zone, for the same reason the editor's
page numbering and everything else server-authoritative does: the server has
no reliable notion of "the user's day" without asking the browser, and a limit
that moved with a spoofable header would not be a limit.
"""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AiRequest


def next_reset(now: datetime) -> datetime:
    """Midnight UTC strictly after `now` -- including when `now` IS midnight,
    so a request logged at 00:00:00.000000 counts toward the day that just
    started, not the one that ended a moment before."""
    start_of_today = now.astimezone(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    return start_of_today + timedelta(days=1)


@dataclass(frozen=True)
class LimitStatus:
    remaining: int
    resets_at: datetime

    @property
    def limit_reached(self) -> bool:
        return self.remaining <= 0


async def check(db: AsyncSession, *, user_id: UUID, limit: int, now: datetime) -> LimitStatus:
    """How many of today's requests this user has left.

    Counts rather than caching: `ai_requests` rows are cheap, the count is one
    indexed query (idx_ai_requests_user_time), and a count derived straight
    from the log can never drift from what it is supposed to summarise.
    """
    start_of_today = now.astimezone(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    result = await db.execute(
        select(func.count())
        .select_from(AiRequest)
        .where(AiRequest.user_id == user_id, AiRequest.created_at >= start_of_today)
    )
    used = result.scalar_one()
    return LimitStatus(remaining=max(0, limit - used), resets_at=next_reset(now))
