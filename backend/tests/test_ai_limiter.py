import uuid
from datetime import UTC, datetime, timedelta

from app.db.session import AsyncSessionLocal
from app.models import AiRequest, User
from app.services.ai import limiter


async def _make_user() -> uuid.UUID:
    async with AsyncSessionLocal() as session:
        user = User(email=f"{uuid.uuid4()}@example.com", display_name="Limiter Test")
        session.add(user)
        await session.commit()
        return user.id


async def _log(user_id: uuid.UUID, *, created_at: datetime) -> None:
    async with AsyncSessionLocal() as session:
        session.add(
            AiRequest(
                user_id=user_id,
                feature="rewrite",
                instruction="shorter",
                created_at=created_at,
            )
        )
        await session.commit()


def test_next_reset_is_the_following_midnight_utc():
    now = datetime(2026, 12, 3, 14, 30, tzinfo=UTC)
    assert limiter.next_reset(now) == datetime(2026, 12, 4, 0, 0, tzinfo=UTC)


def test_next_reset_at_exactly_midnight_is_the_next_day():
    """A request logged at 00:00:00.000 must count toward *today*, so the
    boundary belongs to the day that just started, not the one that ended."""
    now = datetime(2026, 12, 3, 0, 0, 0, tzinfo=UTC)
    assert limiter.next_reset(now) == datetime(2026, 12, 4, 0, 0, tzinfo=UTC)


async def test_a_fresh_user_has_the_full_limit_remaining():
    user_id = await _make_user()
    async with AsyncSessionLocal() as session:
        status = await limiter.check(session, user_id=user_id, limit=20, now=datetime.now(UTC))
    assert status.remaining == 20
    assert status.limit_reached is False


async def test_todays_requests_count_against_the_limit():
    user_id = await _make_user()
    now = datetime.now(UTC)
    for _ in range(3):
        await _log(user_id, created_at=now)

    async with AsyncSessionLocal() as session:
        status = await limiter.check(session, user_id=user_id, limit=20, now=now)
    assert status.remaining == 17


async def test_the_limit_is_reached_at_exactly_the_configured_count():
    user_id = await _make_user()
    now = datetime.now(UTC)
    for _ in range(5):
        await _log(user_id, created_at=now)

    async with AsyncSessionLocal() as session:
        status = await limiter.check(session, user_id=user_id, limit=5, now=now)
    assert status.remaining == 0
    assert status.limit_reached is True
    assert status.resets_at == limiter.next_reset(now)


async def test_yesterdays_requests_do_not_count():
    user_id = await _make_user()
    now = datetime.now(UTC)
    yesterday = now - timedelta(days=1)
    for _ in range(5):
        await _log(user_id, created_at=yesterday)

    async with AsyncSessionLocal() as session:
        status = await limiter.check(session, user_id=user_id, limit=5, now=now)
    assert status.remaining == 5
    assert status.limit_reached is False


async def test_one_users_requests_do_not_count_against_another():
    first = await _make_user()
    second = await _make_user()
    now = datetime.now(UTC)
    for _ in range(5):
        await _log(first, created_at=now)

    async with AsyncSessionLocal() as session:
        status = await limiter.check(session, user_id=second, limit=5, now=now)
    assert status.remaining == 5
    assert status.limit_reached is False
