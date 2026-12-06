import logging
import re
import unicodedata
from typing import Any, Literal
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Response

from app.api.deps import CurrentUser, DbSession
from app.core.exceptions import NotFoundError
from app.schemas.page_setup import PageSetup
from app.schemas.styles import merged_with_defaults
from app.services import attachments as attachments_service
from app.services import documents as service
from app.services.storage import StorageUnavailableError
from app.utils.docx_export import export_docx
from app.utils.import_file import doc_to_markdown

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/documents/{document_id}/export", tags=["documents"])

DOCX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

# `/api/v1/documents/{document_id}/attachments/{attachment_id}/raw` -- the
# exact shape `uploads.py`'s `.docx` importer gives a newly-stored image (#67),
# and the only kind of `src` this export can resolve to bytes. Anything
# else -- a URL pasted from elsewhere, say -- is simply left out of the file,
# the same "a document someone can still open beats a 500" choice
# `docx_export.py` makes for an image it cannot read at all.
_ATTACHMENT_SRC = re.compile(r"^/api/v1/documents/([0-9a-fA-F-]{36})/attachments/([0-9a-fA-F-]{36})/raw$")

# Anything a filesystem or a Content-Disposition header would object to.
_UNSAFE = re.compile(r"[^\w\-. ]+", re.UNICODE)
_MAX_STEM = 96


def safe_filename(title: str, extension: str = "md") -> str:
    """Turn a document title into a filename a browser will accept.

    Kept separate from the route so it can be tested directly, because the
    interesting cases are the ugly ones: a title made only of punctuation would
    otherwise produce ".md", which browsers refuse to save, and a very long one
    would exceed what some filesystems allow.

    `\\w` is Unicode-aware, so a title in any script keeps its own letters. That
    is the name people should get, and `content_disposition` is what carries it
    safely. `extension` defaults to "md" so every call site from before .docx
    export (#68) existed keeps behaving exactly as it did.
    """
    cleaned = _UNSAFE.sub("", title or "")
    cleaned = "-".join(cleaned.split())
    # Stripped again after truncation: cutting at the cap can expose a trailing
    # separator, and a trailing "." would produce "...ext".
    cleaned = cleaned.strip("-.")[:_MAX_STEM].strip("-.")

    return f"{cleaned or 'document'}.{extension}"


def _ascii_fallback(filename: str) -> str:
    """An ASCII-only form of `filename`, for the plain `filename=` parameter.

    HTTP header values are encoded latin-1, but a title may be written in any
    script — so the Unicode name cannot go there unescaped. It raises on encode,
    and the export of a document whose only fault is not being in English
    becomes a 500.

    Accents decompose to their base letters, so "Café" stays recognisable.
    Anything with no ASCII form at all — Urdu, Chinese, Cyrillic — drops out
    entirely, and a name left empty falls back rather than becoming a bare
    extension.
    """
    stem, _, extension = filename.rpartition(".")
    stripped = unicodedata.normalize("NFKD", stem).encode("ascii", "ignore").decode("ascii")

    return f"{stripped.strip('-. ') or 'document'}.{extension or 'md'}"


def content_disposition(filename: str) -> str:
    """Build the header, carrying the name twice as RFC 6266 requires.

    `filename*` is the UTF-8 form every current browser prefers, percent-encoded
    so the header stays ASCII; `filename=` is the plain fallback for anything
    that does not understand it. Sending only the first would lose the name on
    old clients, and only the second would lose the script.
    """
    quoted = quote(filename, safe="")

    return f"attachment; filename=\"{_ascii_fallback(filename)}\"; filename*=UTF-8''{quoted}"


def _image_srcs(node: dict[str, Any]) -> set[str]:
    found: set[str] = set()
    if node.get("type") == "image":
        src = (node.get("attrs") or {}).get("src")
        if isinstance(src, str):
            found.add(src)
    for child in node.get("content") or []:
        if isinstance(child, dict):
            found |= _image_srcs(child)
    return found


async def _resolve_images(
    db: DbSession, document_id: UUID, content: dict[str, Any]
) -> dict[str, bytes]:
    """Every image `src` in `content` this process can actually fetch bytes
    for, keyed by that exact `src` -- `docx_export.py` looks each one up by
    the same string, so a `src` missing here is simply an image it leaves
    out, never a reason to fail the whole export."""
    images: dict[str, bytes] = {}
    for src in _image_srcs(content):
        match = _ATTACHMENT_SRC.match(src)
        if not match or match.group(1).lower() != str(document_id).lower():
            continue
        try:
            images[src] = await attachments_service.attachment_bytes(
                db, document_id, UUID(match.group(2))
            )
        except (NotFoundError, StorageUnavailableError) as exc:
            logger.info("docx export: an image could not be fetched for %s (%s)", document_id, exc)
    return images


@router.get("")
async def export_document(
    document_id: UUID,
    db: DbSession,
    user: CurrentUser,
    # A Literal, so FastAPI rejects anything else with a 422 before the handler
    # runs. PDF is deliberately absent: the browser makes those from a print
    # stylesheet, and offering it here would imply a renderer that does not
    # exist.
    format: Literal["markdown", "docx"] = "markdown",
) -> Response:
    """Download a document as Markdown or .docx (#68).

    Follows *view* permission — get_document raises the usual 404 for anyone
    else. Someone who can open the document can already read every word of it,
    so letting them keep a copy discloses nothing more.
    """
    document, _ = await service.get_document(db, document_id, user.id)

    if format == "docx":
        images = await _resolve_images(db, document_id, document.content or {})
        page_setup = PageSetup.model_validate(document.page_setup) if document.page_setup else PageSetup()
        styles = merged_with_defaults(document.styles)
        body = export_docx(document.content or {}, styles=styles, page_setup=page_setup, images=images)
        return Response(
            content=body,
            media_type=DOCX_MEDIA_TYPE,
            headers={
                "Content-Disposition": content_disposition(safe_filename(document.title, "docx"))
            },
        )

    body = doc_to_markdown(document.content)

    return Response(
        content=body,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": content_disposition(safe_filename(document.title))},
    )
