from lib import *

B = []
B.append(cover(
    "Product Requirements Document",
    "Folium<br>Word-class documents,<br>without the fight.",
    "What Folium must do to match Microsoft Word for everyday and long-form writing, how it fixes the problems "
    "Word users complain about most, and where Claude-powered AI fits in.",
    [("Product", "Folium: a web-first collaborative document editor"),
     ("Document", "Product Requirements Document (PRD)"),
     ("Version", "1.1 (Folium brand colours and logo; first full PRD after the Phase 22 rebuild)"),
     ("Date", "2 December 2026"),
     ("Owner", "Muhammad Ahmad Malik (product, design and engineering), working with Claude"),
     ("Status", "Draft for approval"),
     ("Companion documents", "Frontend Specification · Screen Flow, Backend &amp; Database Plan · Development Plan")]))

B.append("<h1>Contents</h1><div class='toc'>" + "".join(f"<div>{t}</div>" for t in [
    "1 Executive summary", "2 The problem", "3 Who Folium is for", "4 Features: must-have and nice-to-have",
    "5 User journey", "6 V1 scope (the release)", "7 User-interface requirements", "8 AI requirements",
    "9 Technical requirements", "10 Success measures (KPIs)", "11 What we are not building, and the roadmap",
    "12 Risks", "13 Design principles and tone of voice", "14 Glossary and references"]) + "</div>")

# 1
B.append("<h2>1 Executive summary</h2>")
B.append("<h3>1.1 Vision</h3><p>Folium is the document editor people reach for when a document matters: as capable as "
         "Microsoft Word for real documents (reports, theses, proposals, contracts), but calm, predictable and "
         "collaborative by default, with an AI partner that helps you write and format without ever taking the wheel.</p>")
B.append("<h3>1.2 Mission</h3><p>Remove the fight from writing documents. Every formatting decision should be visible, "
         "every change undoable, every document shareable in one step, and every AI change reviewable before it lands.</p>")
B.append("<h3>1.3 Value proposition</h3>")
B.append(table(["For", "Folium gives you", "Instead of"], [
    ["Writers of long documents", "Real pages, headers/footers, page numbers, footnotes, captions and a table of contents that update themselves", "Fields that go stale, numbering that restarts, images that jump pages"],
    ["Teams", "Live co-editing, comments, suggestions and version history in one link", "Emailing <code>final_v7_REAL.docx</code> back and forth"],
    ["Everyone", "A command palette and plain-language AI that finds or does any feature", "Hunting through ribbon tabs for a feature you know exists"],
    ["People who need Word files", "Clean .docx import and export, plus PDF and Markdown", "Being locked into one app or a subscription to open your own files"],
], ["24%", "42%", "34%"]))
B.append(callout("Where Folium is today",
    "<p>Folium is live (web app on Vercel, API on Render, database and sign-in on Supabase). The rebuild delivered 22 phases: "
    "rich-text editing with autosave, folders, stars, search, trash, templates, sharing with view/comment/edit roles, "
    "comments with mentions and notifications, version history with diff and restore, attachments, live collaboration, "
    "tables, checklists, a slash menu, find and replace, outline, word count, fonts and colours, page size and margins, "
    "bookmarks, cross-references, a table of contents, Markdown/PDF export and publishing to GitHub.</p>"
    "<p><b>Biggest gaps against Word:</b> real pagination, headers and footers, page numbers, footnotes, track changes, "
    "a style system, .docx import/export, image layout, citations, and any AI.</p>"))

# 2
B.append("<h1 class='newpage'>2 The problem</h1>")
B.append("<p>Word is the standard, and it is powerful. Its problems are not missing features; they are surprise, hidden "
         "state and overload. Help sites, books and forums return to the same complaints again and again:</p>")
B.append(table(["#", "What Word users run into", "Why it happens", "What it costs"], [
    ["P1", "<b>Formatting that changes by itself</b>: AutoCorrect and AutoFormat rewrite text, lists and styles", "Automatic behaviours are on by default and are hard to find to switch off", "Lost trust; time spent undoing"],
    ["P2", "<b>Images that jump</b> to another page or drag text with them", "Floating images are anchored to a paragraph; when the paragraph moves the image moves", "Broken layouts, especially near deadlines"],
    ["P3", "<b>Numbering that breaks</b>: lists restart, headings renumber wrongly", "Hidden list definitions shared across paragraphs", "Manual renumbering, errors in legal and academic work"],
    ["P4", "<b>“Why does it look like this?”</b>: inherited formatting nobody can see", "Direct formatting layered over styles layered over the template", "Inconsistent documents; ‘clear formatting’ as the only fix"],
    ["P5", "<b>Feature overload</b>: hundreds of commands across ribbon tabs", "Features grew for decades; the ribbon groups them by area, not by task", "Users ask for features that already exist"],
    ["P6", "<b>Hidden modes</b>: overtype, field codes shown, formatting marks, odd views", "A key press switches a mode with only a tiny status cue", "“Everything in front of my cursor is disappearing”"],
    ["P7", "<b>Versions by email</b>: <code>report_final_v3.docx</code>", "Desktop files are copies; co-editing needs extra setup", "Merge work and lost edits"],
    ["P8", "<b>Track changes clutter</b>: red lines everywhere, hard to review", "Markup is shown inline, mixed with the text", "Slow reviews; changes accepted by mistake"],
    ["P9", "<b>Long-document upkeep</b>: table of contents, cross-references and captions go stale", "Fields only refresh when asked", "Wrong page numbers in final copies"],
    ["P10", "<b>Compatibility shifts</b>: a file looks different on another machine or version", "Fonts, versions and web vs desktop feature differences", "Re-formatting before every send"],
], ["5%", "37%", "33%", "25%"]))
B.append(callout("Evidence that the problem is discovery, not features",
    "<p>When Microsoft redesigned Office in 2007, its own research showed that about 90% of feature requests were for features "
    "that were already in the product. A study of 53 Word users found people want unused functions tucked away but are "
    "uncomfortable having them removed. Folium's answer is the same: keep the power, change how you find it.</p>"))
B.append("<h3>2.1 Current solutions and their gaps</h3>")
B.append(table(["Product", "Strength", "Gap Folium targets"], [
    ["Microsoft Word (desktop)", "Complete layout and long-document features; the .docx standard", "Overload, hidden state, image and numbering surprises; collaboration depends on OneDrive setup"],
    ["Word for the web", "Free co-editing in the browser", "Many advanced features (wrapping, some layout) are limited compared with desktop"],
    ["Google Docs", "Excellent real-time collaboration and sharing", "Weak pagination and print layout; limited styles; .docx round-trips lose detail"],
    ["Notion / block editors", "Pleasant writing; flexible blocks", "Not a page-layout tool: no real pages, footnotes or print fidelity"],
], ["24%", "34%", "42%"]))
B.append("<h3>2.2 How Folium solves it</h3>")
B.append(table(["Problem", "Folium answer"], [
    ["P1 Auto-changes", "Every automatic change shows a small ‘Undo / Turn off’ toast the first time it fires. Autoformat rules are listed in one settings page in plain words."],
    ["P2 Jumping images", "Images are blocks with an explicit placement (in line, wide, float left/right, pinned to page). A visible pin shows what an image is attached to; drag shows snap guides."],
    ["P3 Broken numbering", "Lists and heading numbers show ‘Continue from …’ or ‘Restart at …’ as a visible chip you can click."],
    ["P4 Invisible formatting", "The Format Inspector shows exactly where a look comes from: style → overrides, with one click to reset or to update the style to match."],
    ["P5 Overload", "Command palette (Ctrl+K) searches every command by name and synonym; the toolbar stays small and changes with context; ‘Ask Folium’ can find or do a command."],
    ["P6 Hidden modes", "No overtype mode. Any active mode (Suggesting, Focus, Show marks) appears as a coloured chip in the status bar with an ✕."],
    ["P7 Email versions", "One shared link, live co-editing, automatic versions with named checkpoints and restore."],
    ["P8 Track-changes clutter", "Suggest mode with a review panel: accept/reject one by one or by author, and a ‘clean view’ toggle."],
    ["P9 Stale fields", "Table of contents, cross-references, captions, page numbers and footnotes update live."],
    ["P10 Compatibility", "Web fonts embedded in exports; .docx import report lists anything that could not be kept."],
], ["24%", "76%"]))

# 3
B.append("<h1 class='newpage'>3 Who Folium is for</h1>")
B.append("<div class='grid3'>" + "".join(f"<div class='card'><h3>{n}</h3><p class='small'><b>{r}</b></p>{ul(pts)}</div>" for n, r, pts in [
    ("Ayesha, 26: the researcher", "Master's student writing a 90-page thesis",
     ["Needs headings, numbered figures, footnotes, citations and a table of contents", "Supervisor reviews in Word; she must send .docx", "<b>Pain:</b> numbering and captions break the night before submission", "<b>Wins with:</b> live fields, clean .docx export, AI proofread as suggestions"]),
    ("Bilal, 34: the consultant", "Runs a small consulting business",
     ["Writes proposals and reports from templates", "Shares drafts with clients who comment", "<b>Pain:</b> rebuilding the same document structure; email version chaos", "<b>Wins with:</b> templates, share links, AI draft from notes, PDF export"]),
    ("Dana, 41: the reviewer", "Team lead who reviews and approves documents",
     ["Reads more than she writes; leaves comments and edits", "Needs to see who changed what", "<b>Pain:</b> track-changes clutter; accepting changes by mistake", "<b>Wins with:</b> Suggest mode, review panel, AI summary of changes"]),
]) + "</div>")
B.append("<h3>3.1 Secondary users</h3>" + ul([
    "<b>Teachers and students</b> writing assignments with page limits and formatting rules.",
    "<b>Office and admin staff</b> producing letters, forms and policies from templates.",
    "<b>Writers</b> drafting long pieces who want focus mode and clean export."]))
B.append("<h3>3.2 Demographics and context</h3>")
B.append(table(["Attribute", "Primary target"], [
    ["Age", "18–55"], ["Device", "Laptop or desktop browser first (Chrome, Edge, Safari, Firefox); tablet for reading and comments"],
    ["Skill", "Comfortable with Word basics; not power users of styles or fields"],
    ["Language", "English first; right-to-left and Urdu support planned (V2)"],
    ["Price sensitivity", "High: a generous free tier is required; AI usage is the paid lever"]], ["26%", "74%"]))

# 4
B.append("<h1 class='newpage'>4 Features: must-have and nice-to-have</h1>")
B.append("<p>Status: " + tag("DONE", "done") + " already in Folium · " + tag("V1") + " required for the Word-class release · "
         + tag("V2", "v2") + " next · " + tag("AI", "aitag") + " uses Claude.</p>")
must = [
    ("Writing &amp; formatting", [
        ("Rich text, headings, lists, tables, checklists, links, colours, fonts", "DONE"),
        ("Paragraph spacing, indents, line spacing, alignment, tab stops and ruler", "V1"),
        ("Style system: editable paragraph and character styles; Format Inspector", "V1"),
        ("List and heading numbering with visible continue/restart", "V1"),
        ("Clear, visible autoformat with undo toast", "V1")]),
    ("Page layout", [
        ("Page size and margins", "DONE"),
        ("True paginated page view with page breaks", "V1"),
        ("Headers, footers, page numbers (different first page, odd/even)", "V1"),
        ("Section breaks with per-section orientation and margins", "V1"),
        ("Image placement: in line, wide, float, pinned; captions", "V1"),
        ("Columns (2–3)", "V2")]),
    ("Long documents", [
        ("Table of contents, bookmarks, cross-references", "DONE"),
        ("Footnotes and endnotes", "V1"),
        ("Figure and table captions with auto-numbering", "V1"),
        ("Citations and bibliography (APA, MLA, Chicago, IEEE)", "V2")]),
    ("Review &amp; collaboration", [
        ("Share with view/comment/edit; comments; mentions; notifications", "DONE"),
        ("Live co-editing with presence", "DONE"),
        ("Version history with diff and restore", "DONE"),
        ("Suggest mode (track changes) with review panel", "V1"),
        ("Named versions (checkpoints)", "V1")]),
    ("Files", [
        ("Import .txt/.md; export Markdown/PDF; attachments", "DONE"),
        ("Import and export .docx with fidelity report", "V1"),
        ("Print with print preview", "V1")]),
    ("Finding things", [
        ("Search, find and replace, outline, slash menu", "DONE"),
        ("Command palette (Ctrl+K) for every command", "V1"),
        ("Template gallery with categories", "V1")]),
    ("AI", [
        ("Ask Folium side panel grounded in the open document", "AI V1"),
        ("Rewrite selection: clearer, shorter, longer, tone, fix grammar", "AI V1"),
        ("Draft from a prompt, outline or notes", "AI V1"),
        ("Summarise document or selection", "AI V1"),
        ("Proofread whole document as reviewable suggestions", "AI V1"),
        ("‘Do it for me’: plain-language formatting commands (e.g. ‘make all captions italic’)", "AI V2")]),
]
rows = []
for area, items in must:
    for i, (f, s) in enumerate(items):
        tags = "".join(tag(x, {"DONE": "done", "V1": "v1", "V2": "v2", "AI": "aitag"}[x]) + " " for x in s.split())
        rows.append([f"<b>{area}</b>" if i == 0 else "", f, tags])
B.append(table(["Area", "Feature", "Status"], rows, ["20%", "64%", "16%"]))
B.append("<h3>4.1 Nice-to-have (after V1)</h3>")
B.append(table(["Feature", "Why it waits"], [
    ["Equations editor", "Valuable for STEM users but a large component; V2."],
    ["Mail merge", "Used by a narrow group; needs data-source handling; V3."],
    ["Shapes, SmartArt-style diagrams", "Embed diagrams as images or attachments first; V3."],
    ["Line numbering, watermarks, page borders", "Small but low demand; V2 batch."],
    ["Offline editing and desktop app", "Planned as V2 (web first, desktop later)."],
    ["Right-to-left and Urdu", "Needs editor and export work end to end; V2."],
    ["Macros / scripting", "Not planned: security and support cost; AI commands cover common automation."],
], ["34%", "66%"]))

# 5
B.append("<h1 class='newpage'>5 User journey</h1>")
B.append("<p>Bilal's journey from first visit to a sent proposal shows every V1 touch-point. The coloured lane shows where AI helps.</p>")
stages = ["Discover", "Sign up", "Start", "Write", "Format", "Review", "Share &amp; export"]
xs = [20 + i * 100 for i in range(7)]
nodes = {}
for i, s in enumerate(["Discover", "Sign up", "Start", "Write", "Format", "Review", "Share/export"]):
    nodes[f"s{i}"] = (xs[i], 30, 90, 30, s, "dark")
acts = ["Landing page,\nsample doc", "Email or\nGoogle; verify", "Pick template\nor blank", "Type, slash\nmenu, tables", "Styles, page\nview, images", "Comments,\nsuggestions", "Link, .docx,\nPDF"]
ai = ["", "", "Draft from\nnotes", "Rewrite,\ncontinue", "‘Make it\nconsistent’", "Summarise\nchanges", "Proofread\nbefore send"]
feel = ["Curious", "Quick", "Unblocked", "Flow", "In control", "Clear", "Confident"]
for i in range(7):
    nodes[f"a{i}"] = (xs[i], 80, 90, 40, acts[i], "leaf")
    if ai[i]:
        nodes[f"i{i}"] = (xs[i], 140, 90, 36, ai[i], "ai")
    nodes[f"f{i}"] = (xs[i], 196, 90, 24, feel[i], "white")
edges = [(f"s{i}", f"s{i+1}", "", {}) for i in range(6)]
svg = diagram(730, 236, nodes, edges, lanes=[(10, 132, 712, 52, "", "ai")],
              notes=[(12, 22, "STAGE", 8, C["ink3"]), (12, 76, "WHAT BILAL DOES", 8, C["ink3"]), (12, 130, "CLAUDE HELPS", 8, C["ai"]), (12, 192, "HOW IT FEELS", 8, C["ink3"])])
B.append(figure(svg, "Figure 1. Journey map: first visit to a sent proposal."))
B.append(table(["Stage", "Moment that matters", "Requirement it creates"], [
    ["Discover", "Sees a real document, not a marketing screenshot", "Landing page opens a live sample document in view mode"],
    ["Sign up", "Under 60 seconds to the editor", "Email + password or Google; verification does not block a first draft"],
    ["Start", "Blank page anxiety", "Template gallery and ‘Draft with AI’ on every new document"],
    ["Write", "Never loses work", "Autosave indicator always visible; offline-tolerant save queue"],
    ["Format", "Understands why text looks the way it does", "Format Inspector; style chips; page view"],
    ["Review", "Knows what changed and by whom", "Suggest mode, review panel, version diff"],
    ["Share &amp; export", "Client opens it without trouble", ".docx/PDF export with fidelity report; share links with roles"],
], ["15%", "38%", "47%"]))

# 6
B.append("<h1 class='newpage'>6 V1 scope (the Word-class release)</h1>")
B.append("<h3>6.1 V1 checklist</h3>")
B.append(table(["#", "Capability", "Done when"], [
    ["1", "New design system and app shell", "Every screen uses the new tokens and components; dark mode works"],
    ["2", "Page view and pagination", "A 100-page document scrolls at 60 fps; page breaks match the PDF export"],
    ["3", "Headers, footers and page numbers", "Different first page and odd/even work; numbers appear in export"],
    ["4", "Section breaks", "Portrait and landscape sections in one document"],
    ["5", "Style system and Format Inspector", "Changing ‘Heading 2’ updates every Heading 2; inspector explains any selection"],
    ["6", "Numbering controls", "Continue/restart chips; multilevel heading numbers"],
    ["7", "Suggest mode", "Suggestions by several users can be accepted/rejected singly or in bulk"],
    ["8", "Footnotes, endnotes, captions", "Renumber live; export to .docx as real footnotes"],
    ["9", "Image placement", "Image stays where it is pinned when text above changes"],
    ["10", ".docx import/export, print", "Round-trip test set of 30 real documents passes the fidelity bar (§9.3)"],
    ["11", "Command palette and templates", "Every toolbar and menu command is reachable from Ctrl+K"],
    ["12", "AI: Ask panel, rewrite, draft, summarise, proofread", "All AI edits arrive as suggestions; usage limits enforced"],
    ["13", "Onboarding", "New users reach a first document in under 60 seconds"],
], ["5%", "40%", "55%"]))
B.append("<h3>6.2 Explicitly out of V1</h3>" + ul([
    "Desktop and mobile apps (web is responsive; native apps are V2/V3).",
    "Citations manager, equations, columns, mail merge, macros.",
    "Team workspaces, billing and admin console (free beta; AI usage capped per user).",
    "AI image generation and AI that edits without review."]))
B.append("<h3>6.3 Success criteria for V1</h3>" + ul([
    "50 beta users write at least one document over 10 pages.",
    "90% of the .docx round-trip test set passes without visible layout change.",
    "AI suggestions accepted at least 40% of the time.",
    "No data-loss incident; p95 autosave under 1 second."]))
B.append("<h3>6.4 Timeline</h3><p>About 26 weeks of solo development with Claude, in 11 milestones (see the Development Plan). "
         "Private beta after milestone 7 (AI), public beta after milestone 11.</p>")

# 7
B.append("<h1 class='newpage'>7 User-interface requirements</h1>")
B.append("<h3>7.1 Visual direction</h3>")
B.append(table(["Element", "Requirement"], [
    ["Feel", "Calm paper on a soft canvas. Chrome recedes; the page is the hero."],
    ["Colour", "Folium Carmine <span class='swatch' style='background:#D41F26'></span><code>#D41F26</code> (the logo red) for primary actions; Folium Mint <span class='swatch' style='background:#95D9CD'></span><code>#95D9CD</code> with deep mint <code>#1F7A6C</code> used only for AI."],
    ["Type", "Inter for interface; document default font Source Serif 4 (11 pt) or Inter, chosen per template."],
    ["Toolbar", "One row, about 14 controls, contextual groups appear for tables, images and AI selections."],
    ["Density", "Comfortable by default; compact option for small screens."],
    ["Modes", "Light and dark interface; the page stays white in dark mode unless the user opts in."]], ["22%", "78%"]))
B.append("<h3>7.2 Key screens</h3>")
B.append(table(["Screen", "Must show"], [
    ["Home", "Continue where you left off, new from template, recent documents, shared with me"],
    ["Editor", "Top bar (title, save state, presence, Share), toolbar, page canvas, status bar (page x/y, words, mode chips), right panel (comments, review, AI, inspector)"],
    ["Ask Folium", "Chat grounded in the document, suggested prompts, insert/replace buttons, sources (which paragraphs it used)"],
    ["Share dialog", "People with roles, link access, copy link"],
    ["Review panel", "Suggestions grouped by author with accept/reject; clean-view toggle"]], ["22%", "78%"]))
B.append("<h3>7.3 Accessibility</h3>" + ul([
    "WCAG 2.2 AA: contrast 4.5:1 for text, focus visible on every control, all features keyboard-reachable.",
    "Screen-reader labels for toolbar, page structure and AI output; live region announces save state and AI completion.",
    "Respects reduced-motion and 200% zoom without horizontal scrolling of the interface."]))

# 8
B.append("<h1 class='newpage'>8 AI requirements (Claude)</h1>")
B.append(callout("Principle: AI proposes, you decide",
    "<p>Claude never changes the document silently. Every AI edit arrives as a suggestion (the same as a human suggestion) "
    "or as a preview with Insert / Replace. Nothing is sent to the AI until the user asks.</p>", "ai"))
B.append(table(["Feature", "Trigger", "Output", "Version"], [
    ["Ask Folium", "Side panel, Ctrl+J", "Answers about the document; can propose edits as suggestions", tag("V1")],
    ["Rewrite", "Select text → AI menu", "Preview of clearer/shorter/longer/tone/grammar version; Replace or Insert below", tag("V1")],
    ["Draft", "New document or empty line → ‘Draft with AI’", "Streamed draft using document styles", tag("V1")],
    ["Continue writing", "Ctrl+Enter on empty paragraph", "One paragraph in the document's voice", tag("V1")],
    ["Summarise", "Panel action or selection", "Summary in the panel; Insert as section", tag("V1")],
    ["Proofread", "Review → Proofread with AI", "Spelling, grammar and clarity suggestions in Suggest mode", tag("V1")],
    ["Explain / how do I", "Ask panel or command palette", "Explains or runs the Folium command", tag("V1")],
    ["Make consistent", "Ask panel", "Proposes style fixes (e.g. stray fonts) as suggestions", tag("V2", "v2")],
    ["Summarise changes", "Review panel", "What changed since a version, by author", tag("V2", "v2")],
    ["Translate", "Selection or document", "Translated copy as new document", tag("V2", "v2")],
], ["17%", "24%", "47%", "12%"]))
B.append("<h3>8.1 AI rules</h3>" + ul([
    "Calls go from the Folium backend to the Claude API; the API key never reaches the browser.",
    "Only the selection and the context the feature needs are sent (outline plus nearby paragraphs, or the whole document for summaries, within a size limit).",
    "Users with view-only access can ask questions but cannot apply edits.",
    "Per-user daily limits; clear message and reset time when reached.",
    "Each request is logged with feature, size and outcome (accepted/rejected), never the content, for quality measurement.",
    "A user setting turns all AI features off; a document can be marked ‘No AI’ by its owner.",
    "Streaming responses with a Stop button; partial output is never applied automatically."]))

# 9
B.append("<h1 class='newpage'>9 Technical requirements</h1>")
B.append("<h3>9.1 Stack</h3>")
B.append(table(["Layer", "Technology", "Status"], [
    ["Web app", "Next.js 15 (App Router), React, TypeScript, Tailwind, shadcn/ui", tag("DONE", "done")],
    ["Editor", "TipTap 3 (ProseMirror) with custom extensions; Yjs for collaboration", tag("DONE", "done")],
    ["Pagination", "Folium layout engine: measures blocks and inserts visual page boundaries", tag("V1")],
    ["API", "FastAPI, SQLAlchemy (async), Alembic, Python 3.12", tag("DONE", "done")],
    ["Database &amp; auth", "PostgreSQL and Auth on Supabase", tag("DONE", "done")],
    ["Files", "Supabase Storage for attachments, images and exports", tag("DONE", "done")],
    ["Realtime", "y-sweet server for Yjs documents", tag("DONE", "done")],
    ["Conversion", ".docx import (mammoth → HTML → TipTap) and export (python-docx), PDF rendered from the paginated page view", tag("V1")],
    ["AI", "Claude API (Anthropic) through a backend AI service with streaming", tag("V1")],
    ["Hosting", "Vercel (web), Render (API), Supabase (data)", tag("DONE", "done")]], ["18%", "66%", "16%"]))
B.append("<h3>9.2 Platform</h3><p>Web first: latest two versions of Chrome, Edge, Safari and Firefox on desktop; tablet browsers for "
         "reading, comments and light edits. A desktop app (wrapping the web app with offline support) follows in V2.</p>")
B.append("<h3>9.3 Performance and quality targets</h3>")
B.append(table(["Measure", "Target"], [
    ["Open a 20-page document", "Under 1.5 s on broadband (p75)"], ["Typing latency", "Under 16 ms per keystroke in a 100-page document"],
    ["Autosave", "p95 under 1 s; never lose more than 2 s of typing"], ["AI first token", "Under 2 s (p75)"],
    [".docx fidelity", "Text, styles, lists, tables, images, headers/footers, footnotes preserved for 90% of test set"],
    ["Availability", "99.5% monthly for API"]], ["40%", "60%"]))
B.append("<h3>9.4 Security and privacy</h3>" + ul([
    "Supabase Auth with verified email; JWT checked on every API call; row-level permission checks in the API.",
    "All traffic over HTTPS; database and storage encrypted at rest by the provider. Rate limits on auth, AI and export endpoints.",
    "Document content is sent to Claude only on user request; Anthropic's commercial terms do not use API data for training by default.",
    "Soft delete with 30-day trash; account deletion removes documents and AI logs."]))

# 10
B.append("<h2>10 Success measures (KPIs)</h2>")
B.append(table(["KPI", "Definition", "V1 target"], [
    ["Activation", "New users who create a document with 100+ words in their first session", "60%"],
    ["Week-4 retention", "Users active in week 4 after sign-up", "30%"],
    ["Long-document use", "Weekly active users with a document over 10 pages", "20%"],
    ["Collaboration", "Documents shared with at least one other person", "25%"],
    ["AI acceptance", "AI suggestions accepted ÷ shown", "40%"],
    ["Formatting rescue", "Format Inspector ‘reset’ or ‘update style’ uses per active user per week", "Tracked (baseline)"],
    ["Export success", ".docx/PDF exports completed without error", "99%"],
    ["Satisfaction", "In-app rating after 2 weeks", "4.3 / 5"]], ["22%", "56%", "22%"]))

# 11
B.append("<h1 class='newpage'>11 What we are not building, and the roadmap</h1>")
B.append(table(["Not building", "Reason"], [
    ["A spreadsheet or slides product", "Stay focused on documents; tables and embeds cover the need."],
    ["VBA-style macros", "Security risk; AI commands and templates cover common automation."],
    ["Pixel-perfect rendering of every legacy Word feature", "We aim for faithful round-trips of what people actually use, with a report for what is dropped."],
    ["AI that edits without review", "Breaks the ‘AI proposes, you decide’ principle."]], ["40%", "60%"]))
B.append(table(["Phase", "Window", "Focus"], [
    ["Phases 1–22 " + tag("DONE", "done"), "2026", "Rebuild: editor, sharing, history, collaboration, deployment"],
    ["V1: Word-class + AI", "Dec 2026 – Jun 2027", "Page layout, styles, suggest mode, .docx, long-document tools, Claude AI, new design"],
    ["V2: Desktop &amp; depth", "H2 2027", "Desktop app with offline, citations, columns, equations, RTL/Urdu, AI ‘do it for me’, team workspaces, paid plan"],
    ["V3: Everywhere", "2028", "Mobile apps, mail merge, shapes, admin console, integrations (Drive, OneDrive)"]], ["26%", "22%", "52%"]))

# 12
B.append("<h2>12 Risks</h2>")
def risk(cat, rows):
    return f"<h3>{cat}</h3>" + table(["Risk", "Probability", "Impact", "Mitigation"],
        [[r, tag(p, {"High": "hi", "Medium": "med", "Low": "lo"}[p]), tag(i, {"High": "hi", "Medium": "med", "Low": "lo"}[i]), m] for r, p, i, m in rows],
        ["30%", "11%", "11%", "48%"])
B.append(risk("Technical", [
    ("Pagination in a browser editor is slow or inaccurate", "High", "High", "Build it first as a spike; measure-and-decorate approach; keep a ‘continuous’ view fallback"),
    (".docx round-trip loses formatting", "High", "Medium", "Fixed test set of 30 documents; fidelity report to users; prioritise by usage"),
    ("Suggest mode conflicts with live collaboration", "Medium", "High", "Store suggestions as marks in the Yjs document; test with two clients from day one"),
    ("Free hosting tiers sleep or hit limits", "Medium", "Medium", "Upgrade Render before beta; health checks; budget alert")]))
B.append(risk("Product", [
    ("Trying to match all of Word delays launch", "High", "High", "V1 list is fixed; new ideas go to V2 backlog"),
    ("AI feels gimmicky", "Medium", "Medium", "Ship only features tied to pains P1–P10; measure acceptance"),
    ("Users expect Word shortcuts", "Medium", "Low", "Adopt Word's shortcuts where they don't clash with the browser")]))
B.append(risk("Business", [
    ("AI costs grow faster than users", "Medium", "High", "Daily limits, smaller model for simple tasks, prompt caching, usage dashboard"),
    ("Solo developer capacity", "High", "Medium", "Claude as pair; small steps with tests; milestone reviews to cut scope early")]))

# 13
B.append("<h1>13 Design principles and tone of voice</h1>")
B.append(table(["Principle", "In practice"], [
    ["Nothing hidden", "Every mode, style and automatic change is visible and reversible."],
    ["The page is the hero", "Interface recedes while typing; tools appear when relevant."],
    ["Find anything by name", "Command palette and AI answer ‘where is …?’"],
    ["AI proposes, you decide", "Suggestions and previews, never silent edits."],
    ["Your files are yours", "Export to open formats any time, at any plan."],
    ["Fast is a feature", "Typing, opening and saving feel instant even in long documents."]], ["28%", "72%"]))
B.append("<h3>13.1 Tone of voice</h3>")
B.append(table(["Do", "Don't"], [
    ["“Saved”", "“Your document has been successfully saved to the cloud.”"],
    ["“Images stay where you pin them.”", "“Leverage our revolutionary layout engine.”"],
    ["“Claude suggested 12 fixes. Review them?”", "“AI magic applied!”"],
    ["“We couldn't keep 2 things from this .docx: see what.”", "“Import completed with warnings.”"]], ["50%", "50%"]))

# 14
B.append("<h2>14 Glossary and references</h2>")
B.append(table(["Term", "Meaning"], [
    ["Block", "A paragraph-level element in the editor: paragraph, heading, list, table, image, etc."],
    ["Suggest mode", "Folium's track changes: edits are recorded as suggestions others accept or reject."],
    ["Format Inspector", "Panel explaining where the formatting of the selection comes from."],
    ["Page view", "Paginated view of the document as it will print or export."],
    ["Claude API", "Anthropic's API used by Folium's backend for AI features."],
    ["TipTap / ProseMirror", "The editor framework Folium is built on."],
    ["y-sweet / Yjs", "The real-time collaboration server and data structure."]], ["24%", "76%"]))
B.append("<h3>References</h3>" + ul([
    "Microsoft Support: Welcome to Copilot in Word (draft, refine, comprehend). support.microsoft.com/word/welcome-to-copilot-in-word",
    "TechRepublic: 10 annoying Word features (and how to turn them off). techrepublic.com",
    "John D. Cook: 90% of Office feature requests were for existing features. johndcook.com/blog/?p=3948",
    "McGrenere (2002), UBC dissertation: study of 53 Microsoft Word users on bloat and personalisation. cs.ubc.ca",
    "WPS / Office Watch articles on Word image anchoring and wrapping (2026).",
    "Folium repository: ARCHITECTURE.md, README.md, DEPLOY.md (github.com/AHMADMALIK1376/Folium)."]))

write("prd", "Folium Product Requirements Document", "".join(B))
