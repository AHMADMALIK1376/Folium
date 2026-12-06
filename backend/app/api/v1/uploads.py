import logging
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, File, UploadFile, status

from app.api.deps import CurrentUser, DbSession
from app.core.exceptions import ValidationError
from app.schemas.document import DocumentCreate, DocumentImportOut, DocumentOut, DocumentUpdate
from app.schemas.import_report import ImportIssueOut, ImportReportOut
from app.schemas.page_setup import PageSetup
from app.schemas.user import UserOut
from app.services import attachments as attachments_service
from app.services import documents as service
from app.services.storage import StorageUnavailableError
from app.utils.docx_import import apply_image_results, import_docx
from app.utils.import_file import markdown_to_doc, plain_text_to_doc, title_from_filename

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/documents", tags=["documents"])

MAX_BYTES = 2 * 1024 * 1024
MAX_TITLE_LENGTH = 500  # Matches DocumentCreate.title max_length; truncate long filenames to avoid pydantic ValidationError
MARKDOWN_SUFFIXES = {".md", ".markdown"}
TEXT_SUFFIXES = MARKDOWN_SUFFIXES | {".txt"}
DOCX_SUFFIXES = {".docx"}
ALLOWED_SUFFIXES = TEXT_SUFFIXES | DOCX_SUFFIXES


@router.post("/import", response_model=DocumentImportOut, status_code=status.HTTP_201_CREATED)
async def import_document(
    db: DbSession, user: CurrentUser, file: Annotated[UploadFile, File()]
) -> DocumentOut | DocumentImportOut:
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in ALLOWED_SUFFIXES:
        raise ValidationError("Only .docx, .txt and .md files are supported")

    raw = await file.read()
    title = title_from_filename(file.filename or "")[:MAX_TITLE_LENGTH]

    if suffix in DOCX_SUFFIXES:
        return await _import_docx(db, user, raw, title)

    if len(raw) > MAX_BYTES:
        raise ValidationError("File is larger than the 2MB limit")

    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise ValidationError("File must be UTF-8 encoded text") from exc

    content = markdown_to_doc(text) if suffix in MARKDOWN_SUFFIXES else plain_text_to_doc(text)
    data = DocumentCreate(title=title, content=content)
    document = await service.create_document(db, user.id, data)
    owner = await service.load_owner(db, document.owner_id)

    return DocumentOut(
        id=document.id,
        title=document.title,
        owner_id=document.owner_id,
        created_at=document.created_at,
        updated_at=document.updated_at,
        content=document.content,
        permission="owner",
        owner=UserOut.model_validate(owner),
    )


async def _import_docx(db: DbSession, user: CurrentUser, raw: bytes, title: str) -> DocumentImportOut:
    """The .docx half of `/documents/import` (#67).

    Importing a picture needs a document to attach it to, so this creates
    the document first, with the converted text already in place, then
    uploads each picture as an attachment of that document and patches in
    the real URLs -- the same two-step shape `attachments.create_attachment`
    already requires of every other caller. A picture that fails to upload
    (most often: attachments are not configured in this deployment) is
    dropped from the document rather than left pointing at nothing, and is
    added to the report exactly where a dropped footnote or an unmapped
    style is: one more row saying what didn't make it across.
    """
    result = import_docx(raw)  # raises ValidationError for a file that isn't a .docx at all

    data = DocumentCreate(title=title, content=result.content)
    document = await service.create_document(db, user.id, data)

    url_for: dict[str, str | None] = {}
    for image in result.images:
        try:
            attachment = await attachments_service.create_attachment(
                db, document.id, user.id, image.filename, image.data
            )
            url_for[image.placeholder] = f"/api/v1/documents/{document.id}/attachments/{attachment.id}/raw"
        except (ValidationError, StorageUnavailableError) as exc:
            logger.info("docx import: an image could not be stored (%s)", exc)
            url_for[image.placeholder] = None

    dropped_images = sum(1 for url in url_for.values() if url is None)
    content = apply_image_results(result.content, url_for) if url_for else result.content

    page_setup = PageSetup(header_footer=result.header_footer) if result.header_footer else None

    update = DocumentUpdate(
        content=content,
        **({"page_setup": page_setup} if page_setup is not None else {}),
    )
    document, _ = await service.update_document(db, document.id, user.id, update)
    owner = await service.load_owner(db, document.owner_id)

    issues = list(result.issues)
    if dropped_images:
        issues.append(
            ImportIssueOut(
                feature="images_not_stored",
                label="Images",
                count=dropped_images,
                detail="Couldn't be stored in this deployment and were left out.",
            )
        )

    report = ImportReportOut(source_filename=title, issues=issues) if issues else None

    return DocumentImportOut(
        id=document.id,
        title=document.title,
        owner_id=document.owner_id,
        created_at=document.created_at,
        updated_at=document.updated_at,
        content=document.content,
        permission="owner",
        owner=UserOut.model_validate(owner),
        page_setup=document.page_setup,
        styles=document.styles,
        import_report=report,
    )
