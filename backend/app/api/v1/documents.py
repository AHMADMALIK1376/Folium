from uuid import UUID

from fastapi import APIRouter, Response, status

from app.api.deps import CurrentUser, DbSession
from app.schemas.document import (
    DocumentCreate,
    DocumentListItem,
    DocumentListOut,
    DocumentOut,
    DocumentSummary,
    DocumentUpdate,
)
from app.schemas.user import UserOut
from app.services import documents as service
from app.services import duplication
from app.services import stars as stars_service

router = APIRouter(prefix="/documents", tags=["documents"])


async def _to_out(db: DbSession, document, permission: str) -> DocumentOut:
    owner = await service.load_owner(db, document.owner_id)
    return DocumentOut(
        id=document.id,
        title=document.title,
        owner_id=document.owner_id,
        created_at=document.created_at,
        updated_at=document.updated_at,
        content=document.content,
        permission=permission,
        owner=UserOut.model_validate(owner),
        is_template=document.is_template,
        # Built field by field, so a new column returns its default until it is
        # named here. Two tests caught that for is_template; this line exists
        # because the ledger says so.
        page_setup=document.page_setup,
        styles=document.styles,
    )


@router.get("", response_model=DocumentListOut)
async def list_documents(db: DbSession, user: CurrentUser) -> DocumentListOut:
    owned, shared = await service.list_documents(db, user.id)

    # One query for the whole page rather than one per row, and one request
    # rather than two: the dashboard previously fetched stars separately, which
    # cost it a second authenticated round trip.
    starred = await stars_service.starred_ids(
        db, user.id, [d.id for d in owned] + [d.id for d in shared]
    )

    def item(document) -> DocumentListItem:
        return DocumentListItem(
            **DocumentSummary.model_validate(document).model_dump(),
            starred=document.id in starred,
            folder_id=document.folder_id,
            is_template=document.is_template,
        )

    return DocumentListOut(
        owned=[item(d) for d in owned],
        shared=[item(d) for d in shared],
    )


@router.post(
    "/{document_id}/duplicate",
    response_model=DocumentOut,
    status_code=status.HTTP_201_CREATED,
)
async def duplicate_document(
    document_id: UUID,
    db: DbSession,
    user: CurrentUser,
    as_copy: bool = True,
) -> DocumentOut:
    """Copy a document into the caller's account.

    A POST to the original rather than a create-with-a-source, because the thing
    being described is an act on an existing document.

    Anyone who can see it may copy it: they can already export it as Markdown
    and import the file back, which produces a worse copy through more steps.

    `as_copy=false` drops the "Copy of" prefix, which is how a template becomes
    a document under its own name.
    """
    copy = await duplication.duplicate(db, document_id, user.id, as_copy=as_copy)

    return await _to_out(db, copy, "owner")


@router.post("", response_model=DocumentOut, status_code=status.HTTP_201_CREATED)
async def create_document(
    data: DocumentCreate, db: DbSession, user: CurrentUser
) -> DocumentOut:
    document = await service.create_document(db, user.id, data)
    return await _to_out(db, document, "owner")


@router.get("/trash", response_model=list[DocumentSummary])
async def list_trash(db: DbSession, user: CurrentUser) -> list[DocumentSummary]:
    """Must stay above `/{document_id}`.

    FastAPI matches in declaration order, so if the dynamic route came first,
    `"trash"` would be parsed as a document id and fail UUID validation with a
    422. `test_trash_route_is_not_parsed_as_a_document_id` guards this.
    """
    documents = await service.list_trash(db, user.id)
    return [DocumentSummary.model_validate(d) for d in documents]


@router.get("/{document_id}", response_model=DocumentOut)
async def read_document(
    document_id: UUID, db: DbSession, user: CurrentUser
) -> DocumentOut:
    document, permission = await service.get_document(db, document_id, user.id)
    return await _to_out(db, document, permission.value)


@router.patch("/{document_id}", response_model=DocumentOut)
async def update_document(
    document_id: UUID, data: DocumentUpdate, db: DbSession, user: CurrentUser
) -> DocumentOut:
    document, permission = await service.update_document(db, document_id, user.id, data)
    return await _to_out(db, document, permission.value)


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    document_id: UUID, db: DbSession, user: CurrentUser
) -> Response:
    await service.soft_delete_document(db, document_id, user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{document_id}/restore", response_model=DocumentOut)
async def restore_document(
    document_id: UUID, db: DbSession, user: CurrentUser
) -> DocumentOut:
    document = await service.restore_document(db, document_id, user.id)
    return await _to_out(db, document, "owner")
