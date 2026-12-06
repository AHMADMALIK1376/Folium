"""The .docx half of POST /documents/import (#67), against a fake Storage --
see test_attachments_api.py for why the real client is replaced wholesale
rather than skipped.
"""

from __future__ import annotations

import io
import uuid

import docx
import pytest
from httpx import AsyncClient
from PIL import Image

from app.config import settings
from app.services import storage
from tests.conftest import auth_headers


@pytest.fixture
def alice() -> dict[str, str]:
    return auth_headers(f"alice-{uuid.uuid4()}@example.com")


@pytest.fixture
def fake_storage(monkeypatch):
    stored: dict[str, bytes] = {}

    async def upload(path, data, content_type):
        stored[path] = data

    async def signed_url(path, expires_in=300):
        return f"https://storage.test/signed/{path}?token=abc"

    async def remove(paths):
        for path in paths:
            stored.pop(path, None)

    monkeypatch.setattr(settings, "supabase_url", "https://test.supabase.co")
    monkeypatch.setattr(settings, "supabase_service_role_key", "service-key")
    monkeypatch.setattr(storage, "upload", upload)
    monkeypatch.setattr(storage, "signed_url", signed_url)
    monkeypatch.setattr(storage, "remove", remove)

    return stored


def _docx_bytes(build=None) -> bytes:
    doc = docx.Document()
    if build:
        build(doc)
    else:
        doc.add_heading("Report", level=1)
        doc.add_paragraph("A fixed fee covers phases one and two.")
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


async def test_imports_a_docx_with_no_report_when_nothing_was_dropped(client: AsyncClient, alice):
    files = {
        "file": (
            "Q4 Proposal.docx",
            _docx_bytes(),
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        )
    }

    response = await client.post("/api/v1/documents/import", files=files, headers=alice)

    assert response.status_code == 201
    body = response.json()
    assert body["title"] == "Q4 Proposal"
    assert body["content"]["content"][0]["type"] == "heading"
    assert body.get("import_report") is None


async def test_imports_a_docx_with_a_footnote_and_reports_it(client: AsyncClient, alice):
    def build(doc):
        from docx.enum.style import WD_STYLE_TYPE
        from docx.opc.constants import CONTENT_TYPE as CT
        from docx.opc.constants import RELATIONSHIP_TYPE as RT
        from docx.opc.packuri import PackURI
        from docx.opc.part import Part
        from docx.oxml.ns import qn

        doc.styles.add_style("Footnote Reference", WD_STYLE_TYPE.CHARACTER)
        p = doc.add_paragraph("A claim that needs support")
        run = p.add_run()
        ref = run._element.makeelement(qn("w:footnoteReference"), {})
        ref.set(qn("w:id"), "1")
        run._element.append(ref)

        xml = (
            b'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            b'<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            b'<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>'
            b'<w:footnote w:type="continuationSeparator" w:id="0">'
            b"<w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>"
            b'<w:footnote w:id="1"><w:p><w:r><w:t>Smith, 2019.</w:t></w:r></w:p></w:footnote>'
            b"</w:footnotes>"
        )
        part = Part(PackURI("/word/footnotes.xml"), CT.WML_FOOTNOTES, xml, doc.part.package)
        doc.part.relate_to(part, RT.FOOTNOTES)

    files = {"file": ("notes.docx", _docx_bytes(build), "application/octet-stream")}

    response = await client.post("/api/v1/documents/import", files=files, headers=alice)

    assert response.status_code == 201
    report = response.json()["import_report"]
    assert report is not None
    assert report["source_filename"] == "notes"
    footnote_row = next(i for i in report["issues"] if i["feature"] == "footnotes")
    assert footnote_row["count"] == 1
    assert "Smith, 2019." in response.json()["content"]["content"][0]["content"][-1]["text"]


async def test_an_image_becomes_a_stable_attachment_url(client: AsyncClient, alice, fake_storage):
    def build(doc):
        image = io.BytesIO()
        Image.new("RGB", (4, 4), color=(10, 20, 30)).save(image, format="PNG")
        image.seek(0)
        doc.add_paragraph("before")
        doc.add_picture(image)
        doc.add_paragraph("after")

    files = {"file": ("with-image.docx", _docx_bytes(build), "application/octet-stream")}

    response = await client.post("/api/v1/documents/import", files=files, headers=alice)

    assert response.status_code == 201
    body = response.json()
    document_id = body["id"]
    image_nodes = [n for n in body["content"]["content"] if n["type"] == "image"]
    assert len(image_nodes) == 1
    src = image_nodes[0]["attrs"]["src"]
    assert src == f"/api/v1/documents/{document_id}/attachments/{src.rsplit('/', 2)[1]}/raw"
    assert not src.startswith("pending-image:")
    assert len(fake_storage) == 1  # the bytes really were uploaded
    assert body.get("import_report") is None  # one image, successfully stored: nothing to report


async def test_an_image_that_cannot_be_stored_is_left_out_and_reported(client: AsyncClient, alice):
    """No fake_storage fixture here: attachments are unconfigured, same as a
    deployment with no Supabase bucket -- the documented, intentional gap."""

    def build(doc):
        image = io.BytesIO()
        Image.new("RGB", (4, 4), color=(10, 20, 30)).save(image, format="PNG")
        image.seek(0)
        doc.add_picture(image)

    files = {"file": ("with-image.docx", _docx_bytes(build), "application/octet-stream")}

    response = await client.post("/api/v1/documents/import", files=files, headers=alice)

    assert response.status_code == 201
    body = response.json()
    assert not any(n["type"] == "image" for n in body["content"]["content"])
    report = body["import_report"]
    assert report is not None
    row = next(i for i in report["issues"] if i["feature"] == "images_not_stored")
    assert row["count"] == 1


async def test_a_header_and_footer_come_back_as_page_setup(client: AsyncClient, alice):
    def build(doc):
        section = doc.sections[0]
        section.header.is_linked_to_previous = False
        section.header.paragraphs[0].text = "Acme Quarterly Report"
        doc.add_paragraph("Body")

    files = {"file": ("with-header.docx", _docx_bytes(build), "application/octet-stream")}

    response = await client.post("/api/v1/documents/import", files=files, headers=alice)

    assert response.status_code == 201
    page_setup = response.json()["page_setup"]
    assert page_setup is not None
    assert page_setup["header_footer"]["header"]["left"][0]["text"] == "Acme Quarterly Report"


async def test_rejects_a_file_that_is_not_actually_a_docx(client: AsyncClient, alice):
    files = {"file": ("fake.docx", b"not a real docx file", "application/octet-stream")}

    response = await client.post("/api/v1/documents/import", files=files, headers=alice)

    assert response.status_code == 422


async def test_docx_import_still_accepts_markdown_and_text(client: AsyncClient, alice):
    files = {"file": ("notes.md", b"# Title\n\nSome **bold** text", "text/markdown")}

    response = await client.post("/api/v1/documents/import", files=files, headers=alice)

    assert response.status_code == 201
    assert response.json().get("import_report") is None
