from uuid import UUID

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from app.api.deps import CurrentUser, DbSession
from app.schemas.ai import AskRequest, RewriteRequest
from app.services import documents as documents_service
from app.services.ai.ask import stream_ask
from app.services.ai.rewrite import stream_rewrite

router = APIRouter(prefix="/documents/{document_id}/ai", tags=["ai"])

# Shared by both routes below: an SSE response must reach the client as it is
# written, or "streamed" becomes "buffered until done" -- the one behaviour
# this response type cannot survive losing, in any proxy this app runs behind.
_SSE_HEADERS = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}


@router.post("/rewrite")
async def rewrite(
    document_id: UUID, body: RewriteRequest, db: DbSession, user: CurrentUser
) -> StreamingResponse:
    """Stream a rewritten passage as Server-Sent Events (Frontend
    Specification §3.1).

    Access is checked before the stream opens, exactly as collab.py's own
    session endpoint checks first and mints second: `get_document` 404s a
    document this user may not see before anything AI-specific runs. A
    viewer may preview a rewrite the same as an editor -- nothing here
    writes to the document; only #72's own accept/insert does that, and it
    enforces its own permission when it does.
    """
    document, _ = await documents_service.get_document(db, document_id, user.id)

    return StreamingResponse(
        stream_rewrite(db, document=document, user=user, request=body),
        media_type="text/event-stream",
        headers=_SSE_HEADERS,
    )


@router.post("/ask")
async def ask(
    document_id: UUID, body: AskRequest, db: DbSession, user: CurrentUser
) -> StreamingResponse:
    """Stream an answer, or a summary, as Server-Sent Events -- the same
    shape as /rewrite (#71).

    View access is enough, same reasoning as /rewrite and the PRD's own
    rule: "Users with view-only access can ask questions."
    """
    document, _ = await documents_service.get_document(db, document_id, user.id)

    return StreamingResponse(
        stream_ask(db, document=document, user=user, request=body),
        media_type="text/event-stream",
        headers=_SSE_HEADERS,
    )
