# Folium

A collaborative document editor — create, format, and edit rich-text documents in the browser, and
share them with other people.

**Live:** https://folium-steel.vercel.app · **Product plan:** [docs/product](docs/product/) — the
roadmap to a Word-class editor with Claude-powered AI.

> **Status: the rebuild is complete. The roadmap is finished, and there is no v1 code left.**
> Folium began as a timeboxed interview assignment and has been rebuilt as a real product: a Next.js
> frontend and a FastAPI backend on PostgreSQL, with real authentication through Supabase, documents
> stored as TipTap JSON, sharing with permission levels, soft delete with a trash folder, file
> import and export, version history with restore, attachments, and live collaborative editing.
>
> **Folium is for design documents only. Do not store patient or personal health data in it.** It is
> hosted outside the country where Curavine's patients live, which is acceptable for design work and
> not for health data. The app says so on the sign-up page and in a banner on every page.
>
> Three features are optional and configuration-gated, by design rather than by omission: **live
> collaboration** needs a y-sweet server, **attachments** need a Supabase Storage bucket and a
> service-role key, and **publishing to GitHub** needs a token (below). Without either, the rest of the app is unchanged — without y-sweet the editor
> falls back to single-user autosave, and two people editing at once overwrite each other, which is
> what version history exists to rescue.

---

## Rebuild progress

| Phase | Deliverable | Status |
|---|---|---|
| [1](docs/superpowers/plans/2026-07-25-phase-1-foundation.md) | Split frontend and backend; PostgreSQL, SQLAlchemy + Alembic, document/sharing/import APIs, CI | Done |
| [2A](docs/superpowers/plans/2026-07-27-phase-2a-backend-auth.md) | Backend verifies Supabase JWTs; no development bypass | Done |
| [2B](docs/superpowers/plans/2026-07-28-phase-2b-frontend-auth.md) | Design system, sign-up / sign-in / password reset, route guard, `/account` | Done |
| [2C-i](docs/superpowers/plans/2026-07-28-phase-2c-i-dashboard.md) | Dashboard and trash on FastAPI: create, delete, restore | Done |
| [2C-ii](docs/superpowers/plans/2026-07-30-phase-2c-ii-editor.md) | The editor: open a document, edit it, rename it, autosave as TipTap JSON | Done |
| [2C-iii](docs/superpowers/plans/2026-07-30-phase-2c-iii-sharing-import.md) | Sharing with permission levels, file import, and deleting all v1 code | Done |
| [3](docs/superpowers/plans/2026-08-01-phase-3-version-history.md) | Version history: snapshots as you edit, preview, and restore | Done |
| [4-i](docs/superpowers/plans/2026-08-01-phase-4-i-live-collaboration.md) | Live collaboration: shared editing with cursors, over y-sweet | Done |
| [4-ii](docs/superpowers/plans/2026-08-01-phase-4-ii-collaboration-durability.md) | Cursor identity, a connection indicator, and repairing stale documents | Done |
| [5-i](docs/superpowers/plans/2026-08-01-phase-5-i-export.md) | Export: download as Markdown, or print as a PDF | Done |
| [5-ii](docs/superpowers/plans/2026-08-15-phase-5-ii-attachments.md) | Attachments, stored in Supabase Storage | Done |
| [6-i](docs/superpowers/plans/2026-08-15-phase-6-i-editor-parity.md) | Editor parity: every type the editor makes survives export | Done |
| [6-ii](docs/superpowers/plans/2026-08-16-phase-6-ii-links-tasks.md) | Links and checklists | Done |
| [6-iii](docs/superpowers/specs/2026-08-16-phase-6-iii-slash-menu-tables-design.md) | A `/` menu for inserting any block | Done |
| 6-iv | Tables | Done |
| [7-i](docs/superpowers/specs/2026-08-16-phase-7-i-search-design.md) | Search across titles and bodies | Done |
| 7-ii | Combined marks round-trip losslessly | Done |
| 8 | A sidebar, and starred documents | Done |
| 9 | Colour, fonts and alignment — with export stated as lossy | Done |
| [10](docs/superpowers/specs/2026-08-17-phase-10-version-diff-design.md) | See what changed between versions | Done |
| 11 | Faster authenticated requests, and a phone-usable editor | Done |
| [12](docs/superpowers/specs/2026-08-17-phase-12-inline-images-design.md) | Images inline in the document, served from a stable URL | Done |
| [13](docs/superpowers/specs/2026-08-17-phase-13-folders-design.md) | Folders: organisation, not access | Done |
| [14](docs/superpowers/specs/2026-08-20-phase-14-comments-design.md) | Comments, anchored to a passage — and the `comment` permission finally means something | Done |
| [15](docs/superpowers/specs/2026-08-20-phase-15-notifications-design.md) | Notifications and mentions | Done |
| [16](docs/superpowers/specs/2026-08-20-phase-16-writing-tools-design.md) | Find and replace, document outline, word count, change case | Done |
| 17 | Performance: a resolved user is cached, not re-fetched on every request | Done |
| [18](docs/superpowers/specs/2026-08-20-phase-18-templates-design.md) | Duplicate a document; templates | Done |
| [19](docs/superpowers/specs/2026-08-30-phase-19-rich-formatting-design.md) | A colour palette, font size, and justify | Done |
| [20](docs/superpowers/specs/2026-08-30-phase-20-page-setup-design.md) | A real page: size, orientation and margins | Done |
| [21](docs/superpowers/specs/2026-08-30-phase-21-insert-design.md) | Insert: symbols, dates, bookmarks, cross-references, contents | Done |
| [22](docs/superpowers/specs/2026-10-29-phase-22-publish-to-github-design.md) | Publish a document to GitHub as Markdown; a features endpoint; a data notice | Done |

See the [foundation design spec](docs/superpowers/specs/2026-07-25-folium-foundation-design.md) for
the full v2 design.

## What the rebuild changed

v1 was a single Next.js app with mocked auth and a local SQLite file. None of it remains.

| | v1 | Today |
|---|---|---|
| Architecture | One Next.js app, frontend + API together | Separate Next.js frontend and FastAPI backend |
| Auth | Mocked — 3 seeded accounts, no passwords | Real sign-up via Supabase Auth |
| Database | Local SQLite file | PostgreSQL on Supabase |
| Content storage | HTML string | TipTap JSON |
| Sharing | Binary — has access or doesn't | View / comment / edit permissions |
| Deletion | Permanent | Soft delete with a trash folder |
| Collaboration | Autosave, refresh to see others' edits | Live shared editing with cursors |
| History | None | Version snapshots with restore |

## What it does

- Create, rename, and edit rich-text documents — bold, italic, underline, strikethrough, inline code,
  links, headings, quotes, code blocks, rules, checklists, tables, and bulleted/numbered lists — with
  autosave. Type `/` on an empty line to insert any of them without reaching for the toolbar.
- **Find and replace** inside a document (Ctrl+F, Ctrl+H), with a match count, match-case, and
  Replace All as a single undo step.
- **Numbered lists continue or restart only when you say so.** A chip beside a list that follows
  another offers Continue numbering, Restart at 1 or Start at any number (Alt+Shift+N); pasting a
  list never renumbers anything, and the toast offers to continue it. **Headings can be numbered**
  1 / 1.1 / 1.1.1 from the style menu, and the outline and contents list show the same numbers.
- **Autoformat you can see and switch off.** Typing `1. `, `- `, `## `, `**bold**` and the other
  shortcuts still formats as you type; the first time each one does, a toast says what changed, with
  **Undo** (puts back exactly what you typed, even after more typing) and **Turn off**. Every rule is
  listed in plain words on **Preferences**, with a switch, and follows your account everywhere.
- **Paragraph layout as in Word**: line spacing (Single, 1.15, 1.5, Double), space before and after,
  left, right, first-line and hanging indents, and tab stops (left, centre, right, decimal) — from the
  toolbar, the Paragraph dialog (Ctrl+Alt+P), or the **ruler** above the page in page view. Tab at the
  start of a paragraph indents it and types a tab elsewhere; Esc then Tab leaves the document.
- **Suggest changes** (the toolbar's Suggest toggle, Ctrl+Shift+E, or the ⋯ menu): while on, what you type is underlined green, what you delete stays,
  struck red, and formatting is recorded with what it replaced — each with who and when, and an
  author-coloured bar in the margin. A "Suggesting ✕" chip shows the mode is on. Suggestions are part
  of the document, so they survive reload, version restore and live collaboration. Markdown and
  search read them as accepted.
- **Review** (top bar): every suggestion, by author, to accept or reject one at a time (A / R from the
  keyboard) or all at once, each one undo step; more than 20 at once asks first. **Clean view** shows
  the text as if every suggestion were accepted, without changing it. Suggesters may withdraw their own.
- **Named versions** in History: name the current text, or any version; named ones are kept for good
  (the 50-version limit only drops unnamed ones). Restoring keeps what it replaced as a version, so
  "Restore back" is one click, and never deletes anything later. Applying a review keeps the text
  before and after, labelled "Review applied · 3 accepted, 1 rejected".
- **Captions for figures and tables** (toolbar's Caption menu): an editable line numbered "Figure N"
  or "Table N" by the browser as you type, never stored — move or delete one and every number after
  it is right again with nothing to update. **List of figures** and **List of tables** read the whole
  document's captions and jump to any of them; both stay in step the same way the table of contents
  does.
- **Jump by heading** with the document outline, and see **word count, character count and reading
  time** — for the whole document, or for whatever is selected.
- **Change the case** of a selection: upper, lower, or Title Case that leaves the small words alone.
- **Duplicate any document you can see** — including one shared with you. The copy is yours,
  carries the content and the attachments, and leaves the shares, comments, history and stars behind.
- **Start from a template**: three built in (meeting notes, weekly update, project brief), plus any
  document of your own you mark as one.
- Import a `.txt` or `.md` file as a new document.
- Export a document as Markdown, or print it as a PDF, with a print preview and a page range (all,
  current page, or a custom range) — including documents shared with you.
- Attach files to a document — images, PDFs, and text — and download them again, when a storage
  bucket is configured. **Place an image inline** in the text, where it survives export and reload.
- Share a document by email with **view, comment, suggest or edit** access (suggest: every change
  is a suggestion, enforced by the server too), change someone's level, or
  revoke it. The dashboard separates documents you own from documents shared with you.
- **Comment on a document, or on a passage inside it** — reply, resolve, reopen. A commenter can
  join the discussion without being able to change a word of the document.
- **Be told when it happens.** A bell in the header counts what you have not read: comments on your
  documents, replies to your threads, mentions of you, and documents shared with you. Type `@` in a
  comment to address someone who can already see the document.
- Edit a document with someone else at the same time, seeing their cursor and their text as they
  type — when a collaboration server is configured.
- Browse a document's version history, preview an earlier draft, **see exactly what changed**, and
  restore it.
- Search your documents by any word in a title or a body, including ones shared with you.
- Star any document you can see — including one shared with you — and reach it from the sidebar.
  Stars are private: starring a shared document does not star it for everyone.
- **Put your own documents in folders** and filter the dashboard to one. Folders are organisation,
  not access: filing a document changes nothing about who can read it, and deleting a folder keeps
  its documents.
- Delete a document and restore it from the trash.
- Everything persists and survives a refresh or a server restart.

## The v2 stack

| Layer | Technology |
|---|---|
| Frontend | Next.js (React) + TypeScript |
| Styling | Tailwind CSS + shadcn/ui |
| Editor | TipTap |
| Backend | Python + FastAPI |
| Database | PostgreSQL on Supabase |
| DB access | SQLAlchemy 2.0 (async) + Alembic |
| Auth | Supabase Auth |
| Real-time | Managed collaboration service |
| Hosting | Vercel (frontend) + Render or Fly.io (backend) |

Real-time uses [y-sweet](https://github.com/jamsocket/y-sweet), an MIT-licensed Yjs host that can be
self-hosted or run on Jamsocket. It is optional: with no server configured, editing is last-write-wins
and everything else is unchanged.

Note that **Next.js is React** — it is a framework built on top of React, not an alternative to it.

## Running it locally

Requires **Python 3.12+** and **Node 22.5+**. Docker is optional. The backend needs a Supabase
project — see [Development](#development) below for that and for the database setup, then start the
frontend:

```bash
cd frontend && npm install && npm run dev
```

Open http://localhost:3000. There are no seeded accounts and no click-to-continue login: sign up
with an email and a password, and you land on your dashboard.

**`npm run dev` is slow on the first visit to each page, and that is the dev server, not the app.**
Next compiles a route the first time it is requested, and the editor route is the heaviest in the
app — TipTap, ProseMirror, Yjs and every extension. Measured on this machine, cold:

| | `npm run dev` | production build |
|---|---|---|
| Sign up | 19.6s | 9.0s |
| **Open a document — first visit** | **13.3s** | **2.9s** |
| Open the same document again | 2.0s | 1.9s |

The second visit is fast in both, because by then the route is compiled. If the app feels like it
takes twenty seconds to open a document, build it and run it:

```bash
cd frontend && npm run build && npm run start
```

Frontend tests:

```bash
cd frontend && npm test
```

Vitest, over the components, hooks, and API clients. `npm run e2e` runs Playwright — see
[End-to-end tests](#end-to-end-tests).

### Left over from v1

Nothing in the codebase. If you ran v1 before, delete its database file — nothing reads it any more:

```bash
rm -rf data/
```

## File import

Supported types: **`.txt`, `.md`/`.markdown`, and `.docx`** — checked in the browser for a fast
rejection and enforced by the backend, which does the conversion. The text formats are capped at
2MB; `.docx` at 20MB, since a real Word file is a zip archive that can carry embedded images.

- `.txt` files split into paragraphs on blank lines.
- `.md` files pass through a small dependency-free converter. It is **not** a full CommonMark parser,
  and it handles exactly what the editor can produce — see the table below.
- `.docx` files are read directly as OOXML and mapped onto the editor's schema — see below.

### What the converters carry

Import and export are inverses, and the set is not a matter of taste: it is **every node and mark the
editor's schema permits**, which is recorded in [`editor-schema.json`](editor-schema.json) and checked
from both sides by tests. Add a TipTap extension and those tests fail until the converter is taught
what to do with it.

| | Markdown |
|---|---|
| Headings | `#`, `##`, `###` |
| Bold, italic | `**`, `*` |
| Underline | `<u>` — Markdown has no underline and the editor offers one |
| Several marks at once | Nested, e.g. `***bold italic***`, `[**a link**](url)` |
| Highlight, sub/superscript | `<mark>`, `<sub>`, `<sup>` |
| Strikethrough | `~~` |
| Inline code | `` ` `` — **contents are never escaped** |
| Code blocks | fenced, with the language preserved |
| Blockquotes | `>` |
| Suggestions | Not carried: exported as if accepted (struck text out, inserted text in); the export warns first |
| Indents, spacing, tab stops | Not carried: the export warns first. Tab characters survive as text |
| Lists | `-` and numbered; a numbered list keeps the number it starts at (`4.` stays 4). Which list it continues is not carried, and the export says so |
| Horizontal rules | `---` |
| Line breaks | trailing `\` |
| Links | `[text](url)` |
| Checklists | `- [ ]`, `- [x]` |
| Tables | GFM pipe tables, with column alignment |

Still unsupported, in both directions: images, nested lists, lists inside quotes, and merged table
cells — GFM cannot express `colspan` at all.

**Links carry a protocol allow-list — `http`, `https`, `mailto` — enforced in the editor *and* the
importer.** This is a security boundary, not tidiness: a link is the only content type where the
author supplies something the *reader's* browser will act on, so `javascript:` in an `href` would be
script execution in the reader's session, on a document they may only be permitted to view. A `.md`
file is untrusted input, which is why the importer checks too rather than trusting the browser. A
refused link keeps its text and loses only the mark. Links render with `rel="noopener noreferrer"`.

Autolinking is off: it would turn anything URL-shaped into a link as you type and on paste, creating
links the author never asked for.

> **A bug worth recording.** Until Phase 6-i, `StarterKit` enabled blockquotes, code blocks,
> strikethrough and hard breaks — reachable by shortcut, by input rule and by paste — while the
> converter handled only headings, paragraphs and lists, and skipped everything else in silence. A
> document whose body was a quote **exported as an empty file**. The round-trip test could not catch
> it: it started from Markdown, so it only ever exercised what the *importer* could produce, and
> underline, blockquote and code blocks were invisible to it by construction. The tests now run the
> other direction too — document to Markdown and back.

### `.docx` import

The issue that asked for this named `mammoth → HTML → TipTap` as the pipeline. Folium reads the
OOXML directly with `python-docx` instead, and skips mammoth and the HTML stage entirely: mammoth's
job is converting `.docx` to HTML, and its conversion drops footnotes, headers and footers before
Folium would ever see them — exactly the things this feature exists to carry over. Reading the XML
directly is the only way to reach them at all.

What's mapped (`app/utils/docx_import.py`):

| `.docx` | Folium |
|---|---|
| Heading styles | `heading1`–`heading3` (a `Heading 4+` style is clamped to `heading3` and reported) |
| Bold, italic, underline | Same marks |
| `Title`, `Subtitle` | Mapped via `styleId`, same as the editor's own style picker |
| Bullet and numbered lists | Flat lists only — **not nested**, matching the Markdown importer's existing scope cut and the editor's own `editor-schema.json` |
| `Quote`, `Intense Quote` | Blockquote |
| Any other custom paragraph style | Falls back to `Normal`, and the fidelity report says so by name |
| Tables | Including header-row detection (`w:tblHeader`) and empty cells |
| Hyperlinks | Carried, through the same `http`/`https`/`mailto` allow-list as Markdown import |
| Images | Extracted and re-uploaded as attachments; the document is created first so each image has somewhere to attach to, then its placeholder `src` is patched to the real `/attachments/{id}/raw` route. Capped at 20 images per file |
| Page breaks | Carried |
| Headers and footers | Mapped onto `page_setup.header_footer` — the same model the editor's own header/footer UI reads and writes |
| Footnotes | **Not a real node** — none exists yet in `editor-schema.json` (tracked separately: #77). Each reference becomes inline bracketed text at the point it appears, e.g. `" [1: Smith, 2019.]"`, so the note's text is never lost, only reshaped |
| Content-control form fields (`w:sdt`) | Flattened to their plain text |
| Calculated fields (`PAGE`, `NUMPAGES`, …) | Word caches the last-computed value inside the field itself, which survives as ordinary run text — so no field-evaluation code was needed, just a one-time report that a field was present |

**Import never fails silently.** Everything the table above calls a fallback, a flattening, or "not a
real node" is also a line in the fidelity report returned alongside the document — one row per *kind*
of thing affected (not one per occurrence), each with a plain-language reason. The editor shows it as
a dismissible banner with a "See what changed" dialog right after import; the report exists only on
that one response and is handed to the editor page via a one-time `sessionStorage` entry
(`frontend/src/lib/editor/importReport.ts`), since the two are reached by separate page loads and
the report is never persisted. No report at all — not an empty one — means nothing had to be
reshaped.

An image that can't be stored (no Supabase bucket configured, the 20MB/20-image/content-type limits)
is dropped and reported rather than failing the whole import, the same "degrade, don't fail" choice
made everywhere else attachments are optional.

### The `.docx` fidelity report

`backend/app/utils/docx_fidelity.py` (built for #66, before import existed) inventories a `.docx`
file's features independently of the importer above. `backend/tests/test_docx_import_fixture_set.py`
runs both modules over the same 30-document corpus and asserts their footnote and image counts agree
exactly — two separately-written readers of the same files landing on the same numbers is a stronger
correctness signal than either module's own tests alone.

## Export

The other half of the import door: **Export** in the editor header offers three formats, and is
available to anyone who can open the document, viewers included — exporting is reading.

**Markdown** downloads a `.md` file converted by the backend. The converter is the exact inverse of
the importer above and lives beside it, so exporting a document and re-importing it reproduces the
original — a round-trip test enforces that, because a converter is where quiet asymmetries live.
Two details are deliberate:

- Markdown has no underline and the editor has one, so an underlined run is emitted as `<u>text</u>`
  rather than being silently dropped.
- Markdown's own characters are escaped in text, so a paragraph mentioning `*` survives instead of
  turning into emphasis.

The filename comes from the title — spaces to hyphens, characters a filesystem would refuse removed.
A title made only of symbols falls back to `document.md` rather than producing a file called `.md`,
which browsers refuse to save (the `.docx` export below falls back to `document.docx` the same way).

**`.docx`** (`app/utils/docx_export.py`, #68) is the reverse of `.docx` import above, built to match
its scope rather than go further on the way out: a flat list stays flat, and a footnote that import
turned into bracketed text (because there is no footnote node yet — #77) is recognised by that exact
shape and turned back into a real `<w:footnoteReference>`. Suggestions — import's `suggestionInsert` /
`suggestionDelete` / `suggestionFormat` marks, the document's only representation of "suggest" mode —
become real Word tracked changes (`<w:ins>` / `<w:del>`, and `<w:rPrChange>` recording the formatting a
change is suggested *away from*), so a reviewer opens the file with Track Changes already showing
exactly what was proposed. A custom paragraph style someone actually defined is written out as a real
Word style, built-in style IDs (`title`, `heading1`, …) map onto Word's own built-in styles, images are
embedded at their native size (clamped to the page), and multi-section documents, headers/footers, and
page-number fields all carry over. What's deliberately left out: numbered-list items are plain text
rather than a live Word numbering definition, and `different_odd_even` (separate even-page headers) has
no `python-docx` API to write to. `backend/tests/test_docx_export_roundtrip.py` runs every fixture in
the `.docx` test set below through import and back out through export and compares
`docx_fidelity.inventory()` before and after — 99% of tracked features survive the round trip; the one
known shortfall (`section_breaks`) is import's, not export's: `docx_import.py` does not yet read a
source file's own multiple sections (a pre-existing, out-of-scope gap, same as the one above it).

**PDF** is your browser's print dialog, where every current OS offers *Save as PDF*. There is no PDF
library on either side. The cost is that the browser chooses the filename and output varies slightly
between browsers; what it buys is nothing added to the deployment — server-side rendering would mean
GTK system libraries for a feature most people use rarely — and output that matches what you are
looking at, because it *is* what you are looking at. A print stylesheet does the real work: the app
header, toolbar, status indicators, dialogs, and collaboration cursors all disappear, leaving the
title and the document on a white page that breaks between blocks rather than through a heading.

**Print preview** (`PrintPreviewDialog`, #69, the editor's `⋯` menu and Export's own "Print or save as
PDF" both open it) shows the paged document before anything reaches the browser's own print dialog,
with an **All / Current page / Custom range** choice. It forces Page view first and waits for a real
layout pass — pagination only measures there, continuous view has no page breaks to show or print —
so the page count on screen, the count a chosen range is checked against, and the page count the PDF
comes out with are all the same number by construction, not by coincidence. A range outside the
document is rejected before Print is offered, rather than producing a blank page. Restricting to a
range marks the pages outside it with a ProseMirror decoration (`printRangeDom.ts`) that a print-only
stylesheet rule turns into `display: none`, so nothing changes on screen and the mark is always cleared
again, even if the dialog closes before `window.print()` returns.

Exporting a specific version from history is not supported; history restores in place instead.

## Publish to GitHub

Design documents are written here and read by the team's Claude from a private GitHub repository.
**Publish to GitHub**, beside Export, converts the document to Markdown (the same converter as Export)
and commits it through the GitHub Contents API.

- **Who:** the owner and anyone with *edit* permission. Viewers and commenters do not see the button,
  and the backend refuses them with 403 regardless. Anyone who can open the document sees *Last
  published ... by ...* on it.
- **Where:** the first publish asks for a path in the repository, pre-filled from the title
  (`docs/tech-stack.md`). It is saved on the document, so later publishes go to the same file; change
  it and the next publish goes to a new file.
- **What:** a small YAML header (`folium_document_id`, `title`, `published_at`, `published_by`,
  `folium_version_id`) followed by the Markdown. The commit message is `Publish: <title> (by <name>)`.
  Formatting Markdown cannot carry is warned about in the dialog, as with Export.
- **A snapshot, not a mirror:** edits after publishing reach GitHub only on the next publish.
- **Conflicts:** Folium remembers the blob sha GitHub returned. If the file there is different on the
  next publish -- someone edited it in GitHub, or a file you never published already sits at that
  path -- nothing is written and the dialog offers **Cancel** or **Overwrite**.
- **History:** every publish is recorded in a `publications` table (who, which path, which commit).

Set `GITHUB_TOKEN` (a fine-grained token with *Contents: read/write* on one repository),
`GITHUB_REPO` (`owner/name`), and optionally `GITHUB_BRANCH` and `GITHUB_BASE_PATH` in the backend
environment -- see [DEPLOY.md](DEPLOY.md). The token never leaves the backend. Without it the button
is hidden and the endpoint answers 503.

`GET /api/v1/features` reports, as booleans only, whether collaboration, attachments and GitHub
publishing are configured. The editor uses it to say so when live editing is off ("edits by two
people at the same time can overwrite each other") or attachments are unavailable, instead of
silently falling back.

Publishing a whole folder at once is not built: it needs a path scheme per document and honest
reporting of partial failure, and is better done as its own phase.

## Attachments

Files attached to a document, listed below the editor. Optional, and off unless the backend has
`SUPABASE_SERVICE_ROLE_KEY` set — without it the panel is absent entirely, because an unconfigured
feature is not a broken one.

| | |
|---|---|
| Types | PNG, JPEG, GIF, WebP, PDF, `.txt`, `.md`, `.csv` |
| Maximum size | 10MB per file |
| Maximum per document | 20 |
| Upload, remove | Requires **edit** permission |
| List, download | Requires **view** — anyone who can read the document |

**SVG is deliberately not allowed**, despite being an image: it is a document format that can carry
script, and attachments are served from a URL the user is invited to open. Nothing else on the list
can execute.

The **content type comes from the file's extension, never from the request** — a browser-supplied
type is a claim by the uploader, and storing it unchecked would serve the bytes back under a type
they are not. The stored path contains no part of the filename either, only two ids, so a name like
`../../etc/passwd.png` cannot escape anywhere. The original name is kept in the database for display.

Uploads go through the backend, which checks permission and validates the file before forwarding it.
Downloads do not: the backend returns a **short-lived signed URL** and the browser fetches from
Supabase Storage directly, so a free-tier Python host never streams file bytes. Those URLs are minted
per download rather than with the list, because they expire.

Deleting a document does **not** delete its attachments. `DELETE /documents/{id}` is a soft delete
into the trash and is meant to be undone, so the files have to outlive it — a restore that returned a
document without its attachments would be the worse bug.

### Setting it up

One bucket per Supabase project, created once:

```bash
cd backend && .venv/Scripts/python scripts/create_storage_bucket.py
```

Then put the **service_role** key from *Project Settings → API* into `backend/.env` as
`SUPABASE_SERVICE_ROLE_KEY` and restart the backend. That key bypasses row-level security — treat it
like a database password, keep it out of git, and use your development project's key locally.

It is the backend's alone; the browser never sees it. Letting the browser upload straight to Storage
would need no key, but access would then be enforced by SQL policies on `storage.objects` — a second
implementation of Folium's ownership-and-shares rules, in another language, to keep in step by hand.
One source of truth is worth one secret.

## Live collaboration

Optional, and off unless the backend has `Y_SWEET_CONNECTION_STRING` set. With it, two people editing
one document see each other's text and cursors as they type; without it, the editor behaves exactly as
it does alone. A viewer receives a **read-only room token**, so the server itself refuses their writes
rather than trusting the browser.

Each person's caret carries their own name and a colour derived from their user id, so they are the
same colour to everyone and after a reload. The editor also says whether it is **Live**, connecting,
or offline — separately from the save indicator, because "my work is in the database" and "other
people can see it" are different questions that fail independently.

Postgres stays the record of truth: the client that made a change still saves the merged document
through the API, so version history, the dashboard, and everything else are unaffected. If everyone
closes their browser before autosave fires, the merged text lives only in the room — so when a client
next syncs and finds the room ahead of the database, it writes it back. The next person to open the
document repairs the record.

To run one locally, in a third terminal:

```bash
cd frontend && npm run collab
```

Then set `Y_SWEET_CONNECTION_STRING=ys://127.0.0.1:8080` in `backend/.env` and restart the backend.
Use `127.0.0.1`, not `localhost` — on Windows the latter tries IPv6 first and costs about two seconds
per call, which the editor pays twice before it opens.

That script exists rather than calling the binary directly because of two Windows quirks: the
published binary has no `.exe` extension, so PowerShell offers to *open* it rather than run it, and
the package's own wrapper exits immediately in some shells while reporting success.

## AI

The backend service every AI feature calls through — no feature has its own screen yet (that starts
with #72's apply flow and #73's Ask Folium panel), so this lands first as plumbing: settings, a kill
switch, a daily limit, a context selector, and two working endpoints to prove the rest against.

Optional and off unless `ANTHROPIC_API_KEY` is set on the backend — the browser never holds a key or
calls Claude directly, only `POST /documents/{id}/ai/rewrite` and `POST /documents/{id}/ai/ask`, both
over Server-Sent Events, exactly as the Frontend Specification's own streaming contract describes.
`AI_ENABLED` is a second, independent switch, on by default: pulling a key out of a deployment's
secrets to stop a cost spike is slow and touches something sensitive, flipping one boolean is neither —
this is the one an operator reaches for in an emergency, not one anyone has to turn on. `GET /features`
reports the combination as a single `ai` boolean, the same shape as `attachments` and `collaboration`
above, so the frontend hides every AI entry point without needing to know why.

**`AI_DAILY_LIMIT`** (default 20) caps requests per user per day, counted from `ai_requests` — a log
with, deliberately, no column that could hold content: a feature name, the instruction's *category*
(`shorter`, `fix_grammar`, …, never a custom instruction's own wording, and never a question's own
wording for ask), token counts, and an outcome. A row is written the moment a request clears the limit
check, before the call to Claude, not after — two requests racing under a near-exhausted limit must not
both see room. Reaching the limit, and the kill switch being off, are both reported as an `error` event
*inside* the stream (`limit_reached` with a `resets_at`, or `ai_disabled`) rather than a different HTTP
status: the endpoint always answers 200 and opens a stream, same as a real call, so a client has
exactly one shape to parse regardless of why a request didn't go through. `GET /features` is how the UI
avoids ever being in that position in the first place.

**What reaches Claude, and from where (#71, M6.2):**

- **Rewrite** reads exactly the caller's selection out of the *stored* document, by ProseMirror
  position — never a string the client supplies — plus the one or two blocks immediately around it for
  continuity and the document's heading outline for orientation. `services/ai/context.py` walks the
  document's own position scheme (a text node's size is its text length; any other node costs 2 for an
  open/close token pair plus its children) to find exactly which blocks a selection and its
  neighbours cover. An oversized selection is rejected (`too_long`), never silently trimmed — cutting a
  passage someone explicitly chose would rewrite only part of it without telling them.
- **Ask and Summarise** share one endpoint (`POST .../ai/ask`, `mode: "ask" | "summarise"`) because the
  Frontend Specification's panel inventory has one "Ask Folium" surface, not two. Both read the
  document's maintained plain-text column, capped from the start at a fixed size regardless of how long
  the document actually is — simple and deterministic, good enough for "a summary grounded in most of a
  very long document." Anyone who can view a document can ask or summarise; nothing here writes to it.
- All four context pieces (selection, neighbours, outline, whole-document text) are capped
  independently, so one very long document can never turn one request into an unbounded one.
- `rewrite`'s five fixed instructions (`shorter`, `longer`, `clearer`, `fix_grammar`, `tone`) and its
  `custom` instruction's own free text (the `detail` field — what the person actually typed) are turned
  into a system prompt by `services/ai/presets.py`, kept separate from the orchestration code so the
  wording behind the wire contract stays reviewable and testable on its own.
- The gate-call-log sequence (kill switch → daily limit → reserve a log row → call Claude → stream →
  log the outcome) is shared by both endpoints via `services/ai/pipeline.py`, so a third AI feature is a
  system prompt and a user message away, not a copy of this sequence with its own new bug.

## Version history

Every document keeps earlier drafts, saved as you edit. Open one and click **History** to preview a
version and restore it; restoring is itself recorded, so restoring the wrong draft is undoable.

Snapshots are deliberately not taken on every save — autosave fires roughly every 800ms, and doing so
would put hundreds of full-document copies per session into a free-tier database. A version is written
when:

- the document has no history yet, **or**
- the newest version is more than five minutes old, **or**
- someone other than the last author is editing.

That last rule is the one that matters most: two collaborators overwriting each other is exactly what
history exists to rescue, and time alone would let one silently replace the other inside a single
window.

Each document keeps its newest 50 versions. Changing only the title records nothing. Anyone who can
view a document can read its history; only someone who can edit it can restore.

## Folders

Folders group **the documents you own**, and nothing else. Create one from the `+` beside **Folders**
in the sidebar; file a document with the small control on its card; click a folder to filter the
dashboard to it. **Unfiled** is the complement.

**Filing is organisation, not access.** Putting a document in a folder changes nothing about who can
read it. The alternative — a shared folder whose contents everyone sees — gives a document two
sources of truth about its permissions, its shares and its folder, and every way of resolving a
disagreement between them surprises somebody. The surprise is always "a document I thought was
private is not".

A document shared *with* you therefore has no folder control. It is not yours to file, and the
backend refuses it with a 404 — the same rule the whole app follows, so the API never confirms that
someone else's folder exists.

| | |
|---|---|
| Owner | One user, always |
| Contains | Documents that user owns |
| Nesting | None. One level |
| A document | Is in at most one folder, or none |
| Deleting a folder | Keeps its documents. They become unfiled |

**Deleting a folder does not delete its documents** (`ON DELETE SET NULL`). Reorganising should never
destroy work, and there is already a trash for deleting.

One implementation note worth knowing: filing rides on the document `PATCH` rather than earning its
own route, and `folder_id: null` means "unfile" while **omitting the key** means "leave the folder
alone". The backend tells them apart with Pydantic's `model_fields_set`. Without that, every
title-only autosave — which the editor sends constantly — would read as an unfile, and documents
would silently fall out of their folders while being typed in.

## Comments

Comment on a document, or select a passage and comment on that. Reply one level deep, resolve a
thread, reopen it. Anyone who can view a document can read its discussion; writing needs **comment**
access or better, which the share dialog now offers.

**The interesting decision is where a comment's anchor lives**, and only one answer survives the
constraint this app already had.

| | Why not |
|---|---|
| A mark in the document | Applying a mark is a **content write**, and the `comment` permission exists precisely for someone who may not write the content. Disqualifying, not merely awkward |
| Character offsets | Drift on any edit above them, continuously under live collaboration. A comment that silently points at the wrong sentence is worse than one that admits it lost its place |
| Yjs relative positions | The right tool, and unavailable: the Yjs document only exists when y-sweet is configured, and collaboration is optional here |

So an anchor is a **text quote selector** — the quoted text plus about sixty characters either side,
as in the W3C Web Annotation model. The passage is found by looking for it, scoring each occurrence
by how much of the recorded context still surrounds it, and the highlight is drawn as a ProseMirror
**decoration**: a view-layer overlay that never touches the document. Nothing about commenting writes
content, which is what makes the permission enforceable at the only place that counts.

Editing elsewhere in the document does not move a comment. Rewriting the passage itself **detaches**
it: the thread stays, quoting the text it was about, and the highlight disappears rather than
reattaching to whatever is nearest. Losing a highlight is recoverable; pointing confidently at the
wrong paragraph is not.

Two smaller rules worth knowing:

- **The owner can delete any comment and edit none.** Deleting is moderation — it is their document.
  Changing someone's words while their name stays on them is forgery, so no interface offers it.
- **A discussion outlives the account that took part in it.** `author_id` is `ON DELETE SET NULL`,
  and a comment from a deleted account renders as "Unknown" rather than vanishing.

## Notifications and mentions

A bell in the header counts what you have not read. Four things reach it, and nothing else:

| Event | Who hears |
|---|---|
| A comment on a document | Its owner |
| A reply to a thread | Whoever started the thread |
| A mention in a comment | The person mentioned |
| A document is shared with you | You |

**Never yourself.** Commenting on your own document, replying to your own thread and mentioning
yourself all produce nothing.

**One event, one notification.** A reply that also mentions the thread's author is a mention and not
both, because "Ada mentioned you" says everything "Ada replied" says and more.

Nothing is sent for edits, resolutions, deletions or filings. Each is either routine or already
known to whoever did it, and a list that fills with things nobody wanted is one people stop reading —
at which point the four that matter are lost with the rest.

**A notification never outlives the access it was created under.** The row holds a document title,
so one written while a document was shared with you and read after your share was revoked would leak
it. Every read re-checks access rather than relying on a cleanup job at revocation time, because a
cleanup job fails silently the first time someone adds another way to lose access.

Type `@` in a comment to address someone. The picker offers only people who can already see the
document — anyone else would be either a leak or a promise of a link they cannot open — and mentions
are recorded as rows rather than scraped back out of the text, because display names contain spaces
and "where does `@Ada Lovelace` end?" has no reliable answer. Delete the `@Ada` from your text before
posting and the mention goes with it.

**Delivery is polling, once a minute**, and that is a decision rather than a shortcut. The
collaboration server exists but is per-document and optional; a second realtime system would be a
second thing to operate, deploy and debug for a feature whose whole requirement is "within a minute
is fine". The count also refreshes immediately after anything that could change it, so the common
case never waits for a tick.

## Insert

The Insert row holds things that go *into* a document rather than change how it
reads.

**Symbols.** A searchable picker of the characters a keyboard does not have —
punctuation, mathematics, currency, arrows, marks and Greek letters. Searchable
by how you would type them rather than what they are called: `x` finds ×, `->`
finds →, `!=` finds ≠. Pasting a character in finds it too, which is how you ask
"what is this and can I have another one".

**Date and time**, in several formats plus ISO 8601. Inserted as **text and then
frozen** — Word's "update automatically" makes a date change under whoever opens
the document next, which is useful on a letterhead and quietly wrong on a dated
record. The menu says which behaviour it has.

**Bookmarks and cross-references.** Name a passage, then link to it from
anywhere in the document. The name is slugified so it can be both an `id` and a
URL fragment, and the slug is shown as you type it rather than discovered later.
A name that would slugify to nothing, or that is already used, is refused with a
reason on screen.

**A table of contents** that lists the document's headings and follows them.
Rename a heading and the list changes; there is no "update field" step, because
there is nothing stored to update.

**Captions** for figures and tables follow the same rule for the one thing that
really could go stale: the *number*. "Figure 3" is never written down anywhere —
it is counted, by CSS in the editor and by a plain function everywhere else — so
inserting or deleting a figure above renumbers every one after it for free.
Unlike the contents list, a caption is not an atom: the words themselves are an
ordinary editable paragraph, round-tripping as `<!-- caption:figure -->` or
`<!-- caption:table -->` followed by the text. **List of figures** and **list of
tables** are atoms, the same shape as the contents list, and round-trip as bare
`<!-- lof -->` / `<!-- lot -->` markers.

### Why these were cheap

Every node or mark added to the editor has to be taught to the Markdown
converters in both directions, with an exact round trip — see
[editor-schema.json](editor-schema.json). So the first question for each of
these was whether it needed to be in the schema at all, and three of the five
did not:

| | Schema cost |
|---|---|
| Symbol | None — a character is not a node |
| Date and time | None — inserted as text |
| Cross-reference | None — it is a link whose href is `#name` |
| Bookmark | One mark |
| Table of contents | One node |

The contents list stores **nothing** — its entries are read out of the document
each time it renders — which is both why it cannot fall out of step and why it
round-trips as a bare `<!-- toc -->` marker, the same one `markdown-toc` uses.

## The page

A document is drawn as a sheet of paper: its real width, its margins, a white
sheet on a grey surround. **Page setup** in the editor offers A4, Letter and Legal,
portrait or landscape, and Word's margin presets — Normal, Narrow, Moderate, Wide,
Office 2003 Default — plus custom margins in inches.

Inches rather than millimetres because the presets are stated in inches and this
exists to match them: 0.75in is exact where 19.05mm is a rounding artefact of it.

**What you see is what prints.** The same setting drives an `@page` rule, which is
the only thing the browser's print dialog obeys — without it a PDF comes out on
whatever paper the printer defaults to, whatever the document says.

### What it does not do

**Folium does not paginate, and this is a real limit rather than a missing
afternoon's work.** Word knows where page 2 begins because it lays text into
fixed-height boxes; a `contenteditable` is one continuous flow, and nothing in
CSS can tell the editor where a page would end.

So there are no visible page boundaries while editing, no repeating headers or
footers, and no page numbers. **Mirrored margins are absent for the same
reason**: inside/outside only means something once you know whether a page is odd
or even. Offering it would draw something identical to Normal and claim to be
doing more.

The control says this on screen, where the setting is chosen, rather than leaving
it to be found when a printed page does not match.

Page setup is stored per document and **anyone who can edit may change it** —
unlike filing and templates, which are the owner's. Those are organisation; page
size and margins are formatting, the same kind of decision as alignment. A
duplicate keeps the page setup, because a template whose margins do not survive
being used is a template that does not work.

## Text formatting

The formatting row under the main toolbar holds the things Markdown cannot carry.

**Colour is a palette, not a list of colour names.** Twelve swatches for text and twelve for
highlight, each opened from its own toolbar button. The palette is fixed rather than a full picker:
every text swatch is legible on white, and every highlight swatch is pale enough to sit behind black
text. That is a deliberate limit — a picker invites pale yellow on a white page, and a document
nobody can read is not more expressive.

**There is one Highlight control.** An earlier build had two — a plain yellow toggle in the
Formatting row and the palette beside it — and two buttons with the same name doing different things
is worse than one button that costs an extra click. Yellow is the first swatch.

**Font size** offers Word's ladder (8 to 72pt) plus grow and shrink buttons. Both halves earn their
place: the list is how you reach 24 in one action, the nudges are how you find the size that looks
right without knowing its number.

| Situation | Behaviour |
|---|---|
| Nothing selected has a size | The box shows the document's own size, not an empty field |
| Grow, with no size set | Goes to 14 — the ladder is entered at the document's size, not at its bottom |
| A document imported at 13pt | 13 is added to the list, so the box never shows a value the text is not |
| Grow at 72, shrink at 8 | Stays there rather than running off the end |

**Alignment** offers all four, justify included, and each button draws the shape it produces rather
than the same glyph four times over.

Size is stored as an attribute on the same `textStyle` mark that colour and font family use, not as
a mark of its own. A coloured, sized, Georgia run is therefore one mark with three attributes, and
the editor's schema does not grow — which is why the Markdown converters needed no change.

## Writing tools

The editor's formatting has been Word-like since Phase 9. These are the things Word gives you for
working on a document rather than a paragraph.

**Find and replace.** `Ctrl+F` to find, `Ctrl+H` to find and replace, `Enter` and `Shift+Enter` to
step through matches, `Escape` to close — or the **Find** button in the header, which is there
because nobody discovers an intercepted shortcut.

Ctrl+F is taken over deliberately, and that is a debt the feature has to repay: the browser's own
find searches only what is laid out, cannot replace, and cannot tell the editor where it landed.
Having taken the shortcut, what replaces it has to be better.

| Decision | Why |
|---|---|
| Literal matching, not regex | A find bar that accepts regex turns a stray `(` into an error the user did not ask to debug |
| Case-insensitive by default | What people mean by "find the" is almost never "find exactly lowercase the" |
| The current match is a different colour | "3 of 17" is only useful if you can see which one is 3 |
| Replace All is one undo step | Otherwise undoing a 200-match replace is 200 keystrokes |
| `0 results` rather than silence | After typing, nothing on screen is indistinguishable from a control that has stopped working |

Matches are **ProseMirror decorations** — a view-layer overlay — so searching a document cannot
change it. Only Replace writes, and only for someone who may edit: a viewer and a commenter get
find, which is the useful half.

**The outline** lists every heading and jumps to one, and hides itself entirely when the document
has none rather than promising a structure it has not got.

**Statistics** — words, characters and reading time — sit below the editor, and follow the selection
when there is one. Reading time uses 238 words per minute, from Brysbaert's 2019 meta-analysis of
silent reading rates; the number matters less than not inventing one.

**Change case** cycles a selection through upper, lower and Title Case. Title Case leaves the small
words alone except as the first or last word, so "the rise and fall of the roman empire" becomes
"The Rise and Fall of the Roman Empire" rather than the naive version with a capital And.

**Keyboard shortcuts** are listed under **Shortcuts** in the header — an editor with thirty
shortcuts and no list of them has thirty secrets.

## Performance, and where the time actually goes

Two different problems get called "the app is slow", and they have nothing to do with each other.

**The dev server.** See [Running it locally](#running-it-locally) — `next dev` compiles each route on
its first request, and the editor route takes about 13 seconds to compile. A production build has no
compile step, and the same navigation takes 2.9s.

**The database is in another region.** Every authenticated request costs a round trip to a hosted
Postgres, and that is the floor under everything. `backend/scripts/measure_endpoints.py` measures it
against the real database rather than guessing:

```bash
cd backend && ./.venv/Scripts/python.exe scripts/measure_endpoints.py
```

It reports each endpoint cold and warm, interleaved — because the network drifts, so two separate
runs are not comparable with each other.

### What the app does about it

**Resolved users are cached for a minute.** Every authenticated request has to answer "who is this",
and that was a `SELECT` on the users table — measured at **~480ms**, which was the floor for
`GET /me`, an endpoint that does nothing else. A document page makes six or seven authenticated
calls, so the app paid around three seconds of pure identity before any of them did their own work.
It is now **4ms** on a warm cache.

That is only safe because of what the cache checks. Email, display name and avatar are the only
mutable fields, and all three arrive **in the token** — so a cache hit compares them and falls
through to the database the moment they differ. What the one-minute window really bounds is a user
row deleted out from under a live session, which self-heals and is not something the app does.

**The dashboard is one request, not two.** Stars used to be fetched separately; the list carries the
flag (Phase 11).

**The mention list is fetched when you start writing a comment, not when the page loads.** Only the
mention picker reads it, and the picker cannot open until the compose box has focus — so an eager
fetch cost every reader of every document a request they would probably never make.

**Nothing polls faster than it needs to.** The notification count is asked once on load and once a
minute after that; see [Notifications](#notifications-and-mentions) for why polling rather than a
second realtime system.

### What is still slow, honestly

Roughly 600ms per endpoint, and most of that is distance. A document page still makes several calls,
each paying its own round trip to `ap-south-1`. The remaining levers are moving Postgres closer to
the backend and folding more of what one page needs into fewer responses — not more code in front of
the same queries.

## Duplication and templates

**Duplicate any document you can see**, including one shared with you. That is not a loosening of
anything: anyone who can read a document can already export it as Markdown and import the file back,
which produces a worse copy through more steps. The button removes the detour.

The copy is yours and fresh:

| Carried over | Left behind | Why |
|---|---|---|
| Title, prefixed "Copy of" | Shares | A copy is not a re-share; who sees it is the copier's decision |
| Content | Comments | A discussion is about the document it happened on |
| Attachments | Version history | The copy has no past |
| | Stars | A private bookmark, not a property of the document |
| | The template flag | A copy of a template is a document, which is the point of using one |

**Attachments are copied and the content is rewritten to point at the copies.** This is the part it
would be tempting to skip, and skipping it produces a document whose images work today and break the
moment the original is deleted or unshared — a duplicate that quietly rots, which is worse than no
duplicate. Storage copies the objects server-side, so the bytes never travel through the backend. A
file that cannot be copied is skipped rather than failing the whole duplication, and its reference is
left pointing where it already worked.

**A template is a document with a flag on it**, not a separate kind of thing. It is written in the
same editor, kept in the same list and exported the same way; the flag only says "offer this when
starting something new". Mark one with **Save as template** in its editor — owner only, because an
editor may change what a document says but whether it is offered as a starting point is the owner's
call.

**New from template** on the dashboard offers your own alongside three built-in ones — meeting
notes, weekly update, project brief. The built-ins live in the app as content rather than as rows:
they are identical for everyone and never change without a deploy, so a row per user per template
would be a migration and a seeding job to say what a constant already says.

Using a template creates the document under the template's own name, not "Copy of" — and the new
document is not itself a template, which is the entire point.

## Troubleshooting

### Everything returns 401 and the app says your session has expired

**Check the machine's clock first.** If it is more than a minute out of step with
Supabase, every token that project issues can look wrong to the machine
verifying it, and the symptom gives no hint of the cause: the sign-in succeeds,
Supabase is happy, the middleware lets you through, and then every single API
call comes back 401 with one deliberately opaque message.

```bash
cd backend && ./.venv/Scripts/python.exe scripts/diagnose_auth.py
```

That signs up a throwaway account, gets a genuine token, and runs it through the
real verifier with the reason printed — the API itself returns one identical
body for every authentication failure on purpose, so it will never tell you.

To fix the clock on Windows, from an **administrator** terminal:

```bash
w32tm /resync
```

The verifier no longer rejects a token for being issued in the future, so a
skewed clock does not lock you out any more. It is still worth fixing: `exp` is
checked against the same wrong clock, so a machine an hour behind will keep
accepting tokens for an hour after they expire.

### The first visit to a page takes 20 seconds

That is `next dev` compiling the route. See
[Running it locally](#running-it-locally) — a production build has no compile
step.

## Repository layout

```
frontend/               Next.js application
  src/app/(auth)/          sign-in, sign-up, password reset, OAuth callback
  src/app/(app)/           dashboard, trash, editor, account — behind the route guard
  src/components/          React components (ui/ is shadcn, on React 18 refs)
  src/lib/                 API clients, Supabase clients, hooks, validation
  src/middleware.ts        route guard — must live in src/, not the project root
  e2e/                     Playwright specs
backend/                FastAPI application
  app/api/                 route handlers
  app/core/                exceptions, constants
  app/db/                  session, base
  app/models/              SQLAlchemy models
  app/schemas/             pydantic request/response schemas
  app/services/            business logic
  app/utils/               file import, conversions
  alembic/                 database migrations
  tests/                   backend test suite
docs/
  superpowers/specs/      design specs for the v2 rebuild
  superpowers/plans/      implementation plans for the v2 rebuild
  archive/                original interview submission artifacts
.github/workflows/      CI pipelines
docker-compose.yml      local PostgreSQL for development
ARCHITECTURE.md         architecture, v1 and v2
DEPLOY.md               deployment guide
```

## Known limitations

- **Real-time collaboration needs a y-sweet server.** Without one the editor still works, but two
  people editing at once overwrite each other — recoverable from version history, not prevented.
- **Offline edits are held but unannounced.** Yjs keeps what you type while disconnected and merges it
  on reconnect, and the editor says it is offline — but nothing tells you that those particular edits
  have not yet reached anyone else.
- **Version history is automatic, not manual.** A snapshot is kept at most every five minutes per
  author, and only the newest 50 per document, so the very last keystrokes before a mistake may not
  have their own version.
- **Markdown import and export cover what the editor can produce, and no more** — see the table under
  File import. The two match deliberately, so a round trip is lossless. Images, nested lists and
  merged table cells are unsupported in both directions.
- **A table cell holds inline text only.** GFM cannot express a list inside a cell, so cell content is
  flattened on export. This is the one place the converters knowingly lose structure, and it is why
  tables took their own phase rather than riding along with links.
- **Colour, font size, fonts and text alignment do not survive Markdown export.** They are supported
  in the editor, and Markdown has no spelling for any of them — so the `.md` file omits them. This is
  a deliberate trade rather than a bug, and the export dialog says so **before** you press the button;
  **PDF keeps everything**, because it is the browser rendering what is on screen. The formatting is
  never lost from the document itself: TipTap JSON is the record of truth.
- **A highlight survives Markdown export; its colour does not.** Different in kind from the line
  above, and worth stating separately: the `<mark>` comes back, so a yellow and a pink highlight
  return identical. The export warning names it.
- **PDF export is the browser's print dialog**, so the browser chooses the filename and the output
  varies slightly between browsers. There is no server-side renderer.
- **Sharing needs an existing account.** There are no pending invitations, so sharing with an address
  that has not signed up fails rather than waiting for them.
- **An inline image is a link, not the bytes.** The document stores a stable route
  (`/attachments/{id}/raw`) that authorises the caller and redirects to a freshly-signed URL. A
  signed URL written into the content would expire and the document would rot; a public bucket would
  make every attachment readable by anyone who guessed a path. Non-image attachments remain a list
  below the editor.
- **Attachments are not versioned**, and restoring an earlier draft does not restore the files that
  were attached at the time.
- **Attachments are not scanned.** The defence is the extension allow-list, the exclusion of SVG, and
  the fact that files are served from a signed URL on a different origin.
- **Deleting a document leaves its attachments in storage**, because the delete is reversible. There
  is no permanent delete, so nothing removes them.
- **Search is lexical, not semantic.** It matches words, not meaning: searching "money" will not
  find "revenue". Worth stating, because the alternative is concluding search is broken.
- **Folders do not nest, are not shared, and hold only documents you own.** A shared folder gives a
  document two sources of truth about who may read it. One level answers the actual need and can
  become a tree later; a tree cannot become simple again.
- **A comment's anchor is a quote, not a position.** It survives edits elsewhere in the document,
  and when its own passage is rewritten the comment says so rather than reattaching to whatever text
  is nearest. See the Comments section for why every other option was worse.
- **Notifications are in-app only.** No email: it needs a sending service, deliverability,
  templates and an unsubscribe story, none of which is a notification feature — it is a mail feature
  wearing one.
- **Notifications arrive by polling, once a minute.** The collaboration server exists but is
  per-document and optional; a second realtime system would be a second thing to operate for a
  feature whose whole requirement is "within a minute is fine".
- **You can only mention people who can already see the document.** Anyone else would be either a
  leak or a promise of a link they cannot open, and the backend refuses rather than silently
  dropping the mention.
- **No per-kind preferences, digests or muting**, and nothing is sent for edits, resolutions or
  deletions — each is either routine or already known to whoever did it.
- **Find is literal and within one document.** No regex, and no find-across-documents — that is
  search, and it lives on the dashboard.
- **No footnotes.** Bookmarks and cross-references exist (see [Insert](#insert)); a footnote needs
  numbering and placement at the foot of a page, and Folium has no pages to place it on. A `.docx`
  file's footnotes still come through on import — as inline bracketed text, not a real footnote node
  (see `.docx` import) — rather than being dropped.
- **`.docx` import has no matching export.** Lists stay flat (no nesting) on the way in, same as
  Markdown. An unrecognized custom paragraph style falls back to `Normal` rather than being invented
  on the fly. Both are named in the per-import fidelity report, not silent.
- **Templates have no variables or placeholders.** Something that gets filled in on use is a form
  wearing a template's clothes, and a different feature.
- **A folder cannot be duplicated**, and a duplicate carries no comments.
- **No pagination, headers, footers or page numbers.** Page size, orientation and margins exist
  (see [The page](#the-page)), but the editor is one continuous flow with no page boundaries, so
  anything that depends on knowing where a page ends — including mirrored margins — is absent.
- **A comment cannot be reattached by hand** once its passage is gone.
- **AI rewrite is not yet scoped to what you selected.** The backend service (#70) sends the whole
  document as context; reading exactly the selected range out of the stored document is #71's job.
  There is also no AI screen yet — this first lands as a backend endpoint for #72's own editor UI to
  call.

## Development

Requires Python 3.12+ and Node 22.5+. Docker is optional.

### Database

Local development uses a **separate Supabase project** — not the production one. The test suite
creates dozens of users and documents on every run, and pointing it at production would accumulate
that in the database holding real user data.

Create a second free project (e.g. `folium-dev`) in the same region as production, then copy
`backend/.env.example` to `backend/.env` and fill in `DATABASE_URL` and `SUPABASE_URL` from it. That
file is gitignored. Read the comments in `.env.example` first — two details bite otherwise: use the
**session** pooler rather than the transaction pooler, and change the URL prefix Supabase gives you
from `postgresql://` to `postgresql+asyncpg://`.

Apply migrations and run the backend:

```bash
cd backend && python -m venv .venv && .venv/Scripts/python -m pip install -e ".[dev]" && .venv/Scripts/python -m alembic upgrade head && .venv/Scripts/python -m uvicorn app.main:app --reload
```

Interactive API docs are served at http://localhost:8000/docs — only when `ENVIRONMENT=development`.

### Faster tests, optionally

The suite takes about 4 seconds against a local database and a minute or two over the network. If
that matters, run PostgreSQL locally instead:

```bash
docker compose up -d
```

Then set `DATABASE_URL=postgresql+asyncpg://folium:folium@localhost:5433/folium`. Nothing else
changes. CI does not use this — it starts its own PostgreSQL service and needs no credentials.

### Clearing test data

Development and tests should point at their own Supabase project (see [Database](#database)), never
production. Each full test run still leaves roughly fifty throwaway accounts in whichever database it
used. To remove them:

```bash
cd backend && .venv/Scripts/python scripts/clean_test_data.py
```

That reports what it would delete and changes nothing. Add `--yes` to actually delete. It only ever
removes accounts on `example.com`, `example.org`, and `example.net` — domains RFC 2606 reserves so
they can never belong to a real person — and their documents and shares go with them via cascade.

### The .docx test set

`backend/tests/fixtures/docx/` holds 30 synthetic `.docx` files — 8 theses, 8 proposals, 7 letters,
7 forms — built by `generate.py`, which also writes the `BASELINE.md` report committed alongside them.
Nothing in the set is or is derived from anyone's real document; the people, topics and numbers in it
are invented. `app/utils/docx_fidelity.py` inventories one file's features (headings by level, lists,
tables, images, footnotes, headers/footers, page and section breaks, hyperlinks, bold/italic/underline)
and reports, across the whole set, whether each tracked feature is exercised anywhere — the per-feature
pass/fail M5.1 asks for. `.docx` import (M5.2) and export (M5.3) both exist now and are each
cross-checked against this same module and corpus — see "The `.docx` fidelity report" under File
import for import's half, and the round-trip test described under Export for the full round trip
through both directions. To change the set, edit `generate.py` and re-run it — the `.docx` files and
`BASELINE.md` are generated output, not meant to be hand-edited.

### End-to-end tests

Playwright drives a real browser through sign-up, sign-in, the route guard, and sign-out; creating a
document, deleting it, finding it in the trash, and restoring it; and opening a document, typing,
reloading to prove the text persisted, and renaming it — all against a real Supabase project. It runs locally only — CI holds no Supabase credentials, and supplying them
would mean putting a database password into GitHub secrets and letting every run create accounts.

```bash
cd frontend && npm run e2e:install
```

Start the backend in a second terminal, then:

```bash
cd frontend && npm run e2e
```

Playwright builds and starts the frontend itself — a production build, not `next dev`, so no route
pays a first-request compile mid-test. The backend it does not start, and every page behind the
guard calls it.

Forgetting the backend does not produce an error that mentions the backend. Sign-up still works,
because that is Supabase and the browser talks to it directly, and the dashboard shell still
renders; only the document list fails. The failure arrives as a missing **New document** button.
The page snapshot Playwright writes to `test-results/**/error-context.md` shows the real message,
`Could not load your documents.`

Run the suite through `npm run e2e` rather than `npx playwright test`: the script pins
`PLAYWRIGHT_BROWSERS_PATH` to the browsers `npm run e2e:install` put in `.playwright-browsers/`.
A machine with that variable already set globally — some tools set it to a shared cache — will
otherwise fail with `Executable doesn't exist`.

The timeouts are raised above Playwright's defaults on purpose: each protected page is server-rendered
from a FastAPI call to a hosted database, and the App Router commits a URL only once the destination's
payload has arrived, so a sign-in landing legitimately takes several seconds.

One timeout is set *down* rather than up. Playwright gives actions no deadline by default, so
`click()` on a selector that matches nothing does not fail — it waits until the whole test runs out,
and then reports a test timeout, which reads as an application that has become slow rather than a
selector that has gone stale. `actionTimeout` is 15s, matching the assertion timeout, so a stale
selector says what it was waiting for while the reason is still obvious.

Browsers download to `frontend/.playwright-browsers/`, and npm's cache to `frontend/.npm-cache/`
(set in `frontend/.npmrc`) — both inside the repository, so they land on whichever drive the
checkout is on rather than the system drive, and both are gitignored. The paths are relative and set
in the npm scripts and `.npmrc`, so they work in any shell and on any machine without a machine-wide
variable.

Two prerequisites live in the Supabase dashboard, not the code:

- **Confirm email must be off** (*Authentication → Sign Up / User Signups → Confirm email*), or a new
  account cannot sign in until a link in a real inbox is clicked. Re-enable before launch.
- Free-tier email is rate-limited to a handful per hour, which is why the tests use password sign-up
  rather than magic links.

Each run creates a real account with a unique `@example.com` address, so runs never collide. Clear
them with `backend/scripts/clean_test_data.py`.

### Authentication

Requests must carry a Supabase-issued JWT as `Authorization: Bearer <token>`. There is no
development bypass — the tests mint their own signed tokens against a local keypair, so the suite
needs neither network access nor Supabase credentials.

Interactive API docs are then served at http://localhost:8000/docs.

Run the backend tests:

```bash
cd backend && .venv/Scripts/python -m pytest -v
```

### Branching

`main` is always deployable and deploys automatically. Work on short-lived
branches named `feat/<phase>-<thing>` and merge via pull request — CI gates the
merge, and Vercel builds a preview deployment for every PR.

## Documentation

- [docs/product/](docs/product/) — product documents for the next stage: requirements, frontend
  specification, screen flow / backend / database plan, and the development plan behind the
  `[M1.1]`–`[M11.4]` issues
- [ARCHITECTURE.md](ARCHITECTURE.md) — architecture decisions for both versions
- [DEPLOY.md](DEPLOY.md) — deployment guide
- [Foundation design spec](docs/superpowers/specs/2026-07-25-folium-foundation-design.md) — the full
  v2 design
- [docs/superpowers/specs/](docs/superpowers/specs/) — a design spec per phase
- [docs/superpowers/plans/](docs/superpowers/plans/) — the implementation plan each phase was built
  from, task by task
- [docs/archive/](docs/archive/) — original interview submission notes
