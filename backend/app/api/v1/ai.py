from uuid import UUID

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from app.api.deps import CurrentUser, DbSession
from app.schemas.ai import RewriteRequest
from app.services import documents as documents_service
from app.services.ai.rewrite import stream_rewrite

router = APIRouter(prefix="/documents/{document_id}/ai", tags=["ai"])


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
        headers={
            # Every proxy this app runs behind must pass bytes through as they
            # arrive, or "streamed" becomes "buffered until done" -- the one
            # behaviour an SSE response cannot survive losing.
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
