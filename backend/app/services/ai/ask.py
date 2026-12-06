"""POST /documents/{id}/ai/ask's own logic (#71): answers a question about
the whole document, or summarises it -- the same endpoint, because both are
"Ask Folium" surfaces (#73's own panel offers a free-text box and a
Summarise action side by side, per the Frontend Specification's side-panel
list) and both read the same whole-document context.

Reachable by anyone who may view the document (PRD 8.1: "Users with
view-only access can ask questions") -- the router enforces that the same
way it does for rewrite; nothing here writes to the document.
"""

from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Document, User
from app.schemas.ai import AskRequest
from app.services.ai import pipeline
from app.services.ai.context import DEFAULT_CAPS, whole_document_context
from app.services.ai.presets import ASK_SYSTEM_PROMPT, SUMMARISE_SYSTEM_PROMPT


async def stream_ask(
    db: AsyncSession, *, document: Document, user: User, request: AskRequest
) -> AsyncIterator[bytes]:
    text = whole_document_context(document.content_text or "", caps=DEFAULT_CAPS)

    if request.mode == "summarise":
        system = SUMMARISE_SYSTEM_PROMPT
        user_text = text
        feature = "summarise"
    else:
        system = ASK_SYSTEM_PROMPT
        user_text = f"Document:\n{text}\n\nQuestion: {request.question}"
        feature = "ask"

    async for frame in pipeline.run(
        db,
        user_id=user.id,
        document_id=document.id,
        feature=feature,
        instruction=None,
        system=system,
        user_text=user_text,
    ):
        yield frame
