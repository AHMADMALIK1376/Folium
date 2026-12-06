#!/usr/bin/env python3
"""Builds the 30-document .docx test set for #66, plus the baseline coverage
report that goes with it.

Run from anywhere:

    python backend/tests/fixtures/docx/generate.py

It is deterministic (no randomness) and idempotent: running it again
regenerates the exact same 30 files and BASELINE.md, so changing this script
and re-running it is how the fixture set is ever changed -- the .docx files
and the report are committed output, not meant to be hand-edited.

Every document here is synthetic: invented topics, invented names, invented
numbers. None of it is -- or is derived from -- anyone's real thesis,
proposal, letter or form.

## Why footnotes and hyperlinks are built by hand

python-docx (the library used throughout) has no API for footnotes, and no
helper for inserting a hyperlink run -- both are added here by building the
handful of OOXML elements a Word-compatible .docx needs for them:

- A **hyperlink** is a `<w:hyperlink r:id="...">` element wrapping a run,
  where the relationship id points at an external-URL relationship on the
  paragraph's part. `add_hyperlink()` below does exactly that and nothing
  more -- no visited-link tracking, no bookmark anchors.
- A **footnote** is two things: a `<w:footnoteReference w:id="n"/>` run where
  the mark appears in the body, and a matching `<w:footnote w:id="n">` in a
  separate `word/footnotes.xml` part, related to the main document part with
  the `.../relationships/footnotes` relationship type. `FootnoteWriter`
  collects the notes as they're added to paragraphs and writes that part
  once, in `flush()`, right before the document is saved -- a footnotes.xml
  with no footnotes in it is invalid, so a document that never calls `add()`
  never calls `flush()` either.

Both recipes are exercised directly, against hand-built documents, in
`backend/tests/test_docx_fidelity.py`.
"""

from __future__ import annotations

import io
from pathlib import Path

import docx
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_BREAK
from docx.opc.constants import CONTENT_TYPE as CT
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.opc.packuri import PackURI
from docx.opc.part import Part
from docx.oxml.ns import qn
from docx.shared import Inches
from lxml import etree
from PIL import Image, ImageDraw

HERE = Path(__file__).parent
import sys

sys.path.insert(0, str(HERE.parents[2]))  # backend/ on sys.path for app.utils

from app.utils.docx_fidelity import coverage, inventory

# --------------------------------------------------------------- oxml helpers


def add_page_break(doc_or_paragraph) -> None:
    paragraph = doc_or_paragraph if hasattr(doc_or_paragraph, "add_run") else doc_or_paragraph.add_paragraph()
    paragraph.add_run().add_break(WD_BREAK.PAGE)


def add_hyperlink(paragraph, url: str, text: str) -> None:
    r_id = paragraph.part.relate_to(url, RT.HYPERLINK, is_external=True)
    hyperlink = etree.SubElement(paragraph._p, qn("w:hyperlink"))
    hyperlink.set(qn("r:id"), r_id)
    run = etree.SubElement(hyperlink, qn("w:r"))
    rpr = etree.SubElement(run, qn("w:rPr"))
    etree.SubElement(rpr, qn("w:u")).set(qn("w:val"), "single")
    color = etree.SubElement(rpr, qn("w:color"))
    color.set(qn("w:val"), "1155CC")
    t = etree.SubElement(run, qn("w:t"))
    t.text = text


class FootnoteWriter:
    """Collects footnotes added to a single document and writes them as one
    footnotes.xml part on flush(). See the module docstring for the recipe."""

    def __init__(self, doc: docx.Document):
        self.doc = doc
        self._notes: list[tuple[int, str]] = []
        self._next_id = 1
        if not any(s.name == "Footnote Text" for s in doc.styles):
            doc.styles.add_style("Footnote Text", WD_STYLE_TYPE.PARAGRAPH)
            doc.styles.add_style("Footnote Reference", WD_STYLE_TYPE.CHARACTER)

    def add(self, paragraph, text: str) -> None:
        note_id = self._next_id
        self._next_id += 1
        run = paragraph.add_run()
        rpr = run._element.get_or_add_rPr()
        rstyle = etree.SubElement(rpr, qn("w:rStyle"))
        rstyle.set(qn("w:val"), "FootnoteReference")
        ref = etree.SubElement(run._element, qn("w:footnoteReference"))
        ref.set(qn("w:id"), str(note_id))
        self._notes.append((note_id, text))

    def flush(self) -> None:
        if not self._notes:
            return
        parts = [
            '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>',
            (
                '<w:footnote w:type="continuationSeparator" w:id="0">'
                "<w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>"
            ),
        ]
        for note_id, text in self._notes:
            parts.append(
                f'<w:footnote w:id="{note_id}"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr>'
                '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>'
                f'<w:r><w:t xml:space="preserve"> {text}</w:t></w:r></w:p></w:footnote>'
            )
        xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            + "".join(parts)
            + "</w:footnotes>"
        ).encode("utf-8")
        part = Part(PackURI("/word/footnotes.xml"), CT.WML_FOOTNOTES, xml, self.doc.part.package)
        self.doc.part.relate_to(part, RT.FOOTNOTES)


def placeholder_image(label: str, color: tuple[int, int, int]) -> io.BytesIO:
    """A small solid-colour placeholder with a caption-sized label, standing
    in for a real figure -- good enough to exercise image import/export,
    pointless to make any more realistic than this."""
    img = Image.new("RGB", (480, 270), color)
    draw = ImageDraw.Draw(img)
    draw.rectangle([8, 8, 471, 261], outline=(255, 255, 255), width=3)
    draw.text((20, 20), label, fill=(255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return buf


def set_header_footer_text(doc: docx.Document, header: str, footer: str) -> None:
    section = doc.sections[0]
    section.header.is_linked_to_previous = False
    section.header.paragraphs[0].text = header
    section.footer.is_linked_to_previous = False
    section.footer.paragraphs[0].text = footer


# ------------------------------------------------------------------ builders


def _ensure_list_styles_present(doc: docx.Document) -> None:
    # python-docx's default template already defines "List Bullet" and
    # "List Number"; nothing to do, kept as a hook in case that ever changes.
    _ = doc


THESES = [
    ("renewable-microgrids", "Dispatch Strategies for Islanded Renewable Microgrids"),
    ("urban-mobility", "Modal Shift Effects of Protected Bicycle Lanes in Mid-Sized Cities"),
    ("crop-yield-ml", "Gradient-Boosted Forecasting of Smallholder Crop Yield"),
    ("coastal-erosion", "Sediment Transport Modelling Along Eroding Barrier Islands"),
    ("workplace-wellbeing", "Remote Work Arrangements and Reported Burnout in Knowledge Workers"),
    ("polymer-degradation", "Accelerated Weathering of Marine-Grade Biodegradable Polymers"),
    ("language-acquisition", "Code-Switching Patterns in Early Bilingual Language Acquisition"),
    ("supply-chain-risk", "Resilience Scoring for Multi-Tier Electronics Supply Chains"),
]

PROPOSALS = [
    ("intranet-redesign", "Redesigning the Internal Knowledge Base for Faster Onboarding"),
    ("wellness-program", "A Quarterly Employee Wellness Program"),
    ("warehouse-automation", "Phased Automation of the Riverside Distribution Warehouse"),
    ("customer-feedback-loop", "A Closed-Loop Customer Feedback Pipeline"),
    ("solar-retrofit", "Rooftop Solar Retrofit for the Maple Street Facility"),
    ("mentorship-scheme", "A Cross-Team Engineering Mentorship Scheme"),
    ("data-retention-policy", "Revised Data Retention Policy for Customer Records"),
    ("community-garden", "A Community Garden on the Vacant East Lot"),
]

LETTERS = [
    ("cover-letter", "cover letter for a data analyst role"),
    ("resignation", "resignation letter giving four weeks' notice"),
    ("reference", "reference letter for a former teammate"),
    ("complaint", "complaint letter about a delayed shipment"),
    ("invitation", "invitation to a department's year-end gathering"),
    ("apology", "apology letter to a client for a missed deadline"),
    ("inquiry", "inquiry letter requesting a product catalogue"),
]

FORMS = [
    ("event-registration", "Event Registration Form"),
    ("feedback-survey", "Service Feedback Form"),
    ("client-intake", "New Client Intake Form"),
    ("field-trip-permission", "Field Trip Permission Slip"),
    ("purchase-order", "Internal Purchase Order Form"),
    ("weekly-timesheet", "Weekly Timesheet"),
    ("volunteer-application", "Volunteer Application Form"),
]

PARAGRAPH_BANK = [
    (
        "The approach taken here favours a small number of well-understood "
        "mechanisms over a larger model that would be harder to validate with "
        "the data on hand."
    ),
    (
        "Earlier attempts at this problem tended to assume conditions that do "
        "not hold once the system is under real, variable load."
    ),
    (
        "What follows is organised so that each section can be read with only "
        "the previous one in mind, rather than requiring the whole piece at once."
    ),
    (
        "A recurring theme is that the obvious first measurement is rarely the "
        "one that explains the behaviour everyone actually cares about."
    ),
    (
        "None of this should be read as a final answer; it is a record of what "
        "was tried, what held up, and what did not."
    ),
]


def paragraph_text(i: int) -> str:
    return PARAGRAPH_BANK[i % len(PARAGRAPH_BANK)]


def build_thesis(slug: str, title: str, *, with_section_break: bool, with_hyperlink: bool) -> docx.Document:
    doc = docx.Document()
    notes = FootnoteWriter(doc)
    set_header_footer_text(doc, title, "Page")
    text = iter(paragraph_text(i) for i in range(1000))

    doc.add_heading(title, level=0)
    doc.add_paragraph("A thesis submitted in partial fulfilment of the requirements for the degree.")
    add_page_break(doc)

    doc.add_heading("Chapter 1: Introduction", level=1)
    for i in range(2):
        p = doc.add_paragraph(next(text))
        if i == 1:
            notes.add(p, "See the methods appendix for the full derivation.")
    doc.add_heading("1.1 Background", level=2)
    doc.add_paragraph(next(text))
    doc.add_heading("1.1.1 Prior approaches", level=3)
    p = doc.add_paragraph()
    p.add_run("Three approaches recur in the literature: ")
    p.add_run("analytic, ").bold = True
    p.add_run("empirical, ").italic = True
    p.add_run("and hybrid.").underline = True
    doc.add_paragraph("Typical ordering of concerns, in the order this thesis addresses them:")
    for item in ["Problem framing", "Data collection", "Model selection", "Validation"]:
        doc.add_paragraph(item, style="List Number")

    add_page_break(doc)
    doc.add_heading("Chapter 2: Method", level=1)
    doc.add_paragraph(next(text))
    doc.add_heading("2.1 Materials", level=2)
    for item in ["Field sensors", "Reference dataset", "Control group"]:
        doc.add_paragraph(item, style="List Bullet")

    doc.add_paragraph("Figure 1 summarises the overall pipeline.")
    doc.add_picture(placeholder_image("Figure 1", (70, 90, 160)), width=Inches(4))
    doc.add_paragraph("Figure 1. Overall pipeline, from raw input to final estimate.")

    table = doc.add_table(rows=1, cols=3)
    table.style = "Light Grid Accent 1"
    hdr = table.rows[0].cells
    hdr[0].text, hdr[1].text, hdr[2].text = "Run", "Condition", "Outcome"
    for n, condition, outcome in [("1", "Baseline", "0.61"), ("2", "Treatment", "0.74"), ("3", "Control", "0.59")]:
        row = table.add_row().cells
        row[0].text, row[1].text, row[2].text = n, condition, outcome

    if with_hyperlink:
        p = doc.add_paragraph("The dataset used throughout is archived at ")
        add_hyperlink(p, "https://data.example.org/dataset", "data.example.org/dataset")
        p.add_run(".")

    if with_section_break:
        section = doc.add_section()
        section.start_type = __import__("docx").enum.section.WD_SECTION.NEW_PAGE
        from docx.enum.section import WD_ORIENT

        section.orientation = WD_ORIENT.LANDSCAPE
        section.page_width, section.page_height = section.page_height, section.page_width
        doc.add_heading("Appendix: Full Results Table", level=1)
        wide = doc.add_table(rows=1, cols=5)
        wide.style = "Light List Accent 1"
        for i, label in enumerate(["Run", "Condition", "Trial A", "Trial B", "Trial C"]):
            wide.rows[0].cells[i].text = label

    notes.flush()
    return doc


def build_proposal(slug: str, title: str, *, with_hyperlink: bool) -> docx.Document:
    doc = docx.Document()
    set_header_footer_text(doc, title, "Internal use only")

    doc.add_heading(title, level=0)
    doc.add_paragraph(paragraph_text(0))

    doc.add_heading("Problem", level=1)
    doc.add_paragraph(paragraph_text(1))

    doc.add_heading("Proposed approach", level=1)
    doc.add_paragraph("Rolled out in three phases:")
    for item in ["Pilot with one team", "Expand to the wider department", "Company-wide rollout"]:
        doc.add_paragraph(item, style="List Number")

    doc.add_heading("Requirements", level=1)
    for item in ["Sponsorship from department lead", "Budget approval", "A two-week pilot window"]:
        doc.add_paragraph(item, style="List Bullet")

    doc.add_heading("Budget", level=1)
    table = doc.add_table(rows=1, cols=2)
    table.style = "Light Grid Accent 2"
    table.rows[0].cells[0].text, table.rows[0].cells[1].text = "Item", "Cost"
    for item, cost in [("Pilot materials", "$1,200"), ("Facilitator time", "$3,000"), ("Contingency", "$600")]:
        row = table.add_row().cells
        row[0].text, row[1].text = item, cost

    p = doc.add_paragraph()
    p.add_run("Recommendation: ").bold = True
    p.add_run("proceed with the pilot in Q2.").italic = True

    if with_hyperlink:
        p = doc.add_paragraph("Background reading: ")
        add_hyperlink(p, "https://intranet.example.org/proposals/prior-art", "related proposals")

    return doc


def build_letter(slug: str, topic: str, *, with_list: bool) -> docx.Document:
    doc = docx.Document()
    doc.add_paragraph("December 6, 2026")
    doc.add_paragraph()
    p = doc.add_paragraph()
    p.add_run("Dear Hiring Manager,").bold = "cover" in slug
    doc.add_paragraph(f"This letter is a {topic}, written for illustration only.")
    doc.add_paragraph(paragraph_text(0))
    if with_list:
        doc.add_paragraph("A few specifics worth noting:")
        for item in ["Order reference 48217", "Expected delivery: three weeks ago", "No communication since"]:
            doc.add_paragraph(item, style="List Bullet")
    p = doc.add_paragraph()
    p.add_run("Please let me know if ")
    p.add_run("anything further").underline = True
    p.add_run(" is needed.")
    doc.add_paragraph()
    doc.add_paragraph("Sincerely,")
    doc.add_paragraph("A. Example")
    return doc


def build_form(slug: str, title: str) -> docx.Document:
    doc = docx.Document()
    doc.add_heading(title, level=1)
    doc.add_paragraph("Please complete every field below in block letters.")

    table = doc.add_table(rows=0, cols=2)
    table.style = "Table Grid"
    fields = ["Full name", "Date", "Department", "Signature"]
    for field in fields:
        row = table.add_row().cells
        row[0].text = field
        row[1].text = ""

    doc.add_paragraph("Options (check all that apply):")
    for option in ["Morning session", "Afternoon session", "Dietary restrictions"]:
        p = doc.add_paragraph(style="List Bullet")
        p.add_run("☐ ")
        p.add_run(option)

    p = doc.add_paragraph()
    p.add_run("Office use only").bold = True
    p.add_run(" -- do not write below this line.").italic = True
    return doc


# --------------------------------------------------------------------- main


def generate() -> dict[str, Path]:
    written: dict[str, Path] = {}

    for i, (slug, title) in enumerate(THESES):
        doc = build_thesis(slug, title, with_section_break=(i % 2 == 0), with_hyperlink=(i % 3 == 0))
        path = HERE / f"thesis-{i + 1:02d}-{slug}.docx"
        doc.save(path)
        written[path.name] = path

    for i, (slug, title) in enumerate(PROPOSALS):
        doc = build_proposal(slug, title, with_hyperlink=(i % 2 == 0))
        path = HERE / f"proposal-{i + 1:02d}-{slug}.docx"
        doc.save(path)
        written[path.name] = path

    for i, (slug, topic) in enumerate(LETTERS):
        doc = build_letter(slug, topic, with_list=(slug == "complaint"))
        path = HERE / f"letter-{i + 1:02d}-{slug}.docx"
        doc.save(path)
        written[path.name] = path

    for i, (slug, title) in enumerate(FORMS):
        doc = build_form(slug, title)
        path = HERE / f"form-{i + 1:02d}-{slug}.docx"
        doc.save(path)
        written[path.name] = path

    return written


def write_baseline_report(written: dict[str, Path]) -> None:
    inventories = {name: inventory(path) for name, path in sorted(written.items())}
    report = coverage(inventories)

    lines = [
        "<!-- Generated by generate.py -- do not edit by hand; re-run the script instead. -->",
        "# .docx test set: baseline feature coverage",
        "",
        (
            f"{len(written)} documents: {len(THESES)} theses, {len(PROPOSALS)} proposals, "
            f"{len(LETTERS)} letters, {len(FORMS)} forms."
        ),
        "",
        "`.docx` import (#67) now exists and is cross-checked against this same",
        "inventory over this same set (see `test_docx_import_fixture_set.py`).",
        "`.docx` export (#68) does not yet, so a full round trip isn't possible yet --",
        "this remains the baseline inventory of what the set itself contains.",
        "",
        "## Per-feature coverage",
        "",
        "| Feature | Covered | Example |",
        "|---|---|---|",
    ]
    for feature, result in report.items():
        mark = "✅" if result.present else "❌"
        lines.append(f"| `{feature}` | {mark} | {result.example or '—'} |")

    missing = [f for f, r in report.items() if not r.present]
    lines += [
        "",
        "## Result",
        "",
        "Every tracked feature is exercised by at least one document."
        if not missing
        else f"**Missing:** {', '.join(missing)} -- not exercised by any document in the set.",
        "",
        "## Per-document inventory",
        "",
    ]
    for name, inv in inventories.items():
        present = [f"{k}={v}" for k, v in inv.items() if v not in (0, False)]
        lines.append(f"- `{name}`: {', '.join(present) if present else '(nothing notable)'}")

    (HERE / "BASELINE.md").write_text("\n".join(lines) + "\n")

    if missing:
        raise SystemExit(f"Fixture set is missing coverage for: {', '.join(missing)}")


if __name__ == "__main__":
    written = generate()
    write_baseline_report(written)
    print(f"Wrote {len(written)} fixtures and BASELINE.md to {HERE}")
