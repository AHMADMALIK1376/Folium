from fastapi import APIRouter

from app.api.deps import CurrentUser, DbSession
from app.models.preferences import UserPreferences
from app.schemas.preferences import Autoformat, Preferences
from app.schemas.user import UserOut

router = APIRouter(tags=["users"])


@router.get("/me", response_model=UserOut)
async def read_me(user: CurrentUser) -> UserOut:
    return UserOut.model_validate(user)


def _out(row: UserPreferences | None) -> Preferences:
    return Preferences(autoformat=Autoformat.model_validate(row.autoformat) if row and row.autoformat else Autoformat())


@router.get("/users/me/preferences", response_model=Preferences)
async def read_preferences(db: DbSession, user: CurrentUser) -> Preferences:
    # Nothing is written on a read: no row reads as the defaults, and the row
    # is made by the first change.
    return _out(await db.get(UserPreferences, user.id))


@router.put("/users/me/preferences", response_model=Preferences)
async def write_preferences(body: Preferences, db: DbSession, user: CurrentUser) -> Preferences:
    row = await db.get(UserPreferences, user.id)
    if row is None:
        row = UserPreferences(user_id=user.id)
        db.add(row)
    row.autoformat = body.autoformat.model_dump()
    await db.commit()
    return body
