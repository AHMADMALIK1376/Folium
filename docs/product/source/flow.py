from lib import *

B = []
key = ("<table><thead><tr><th>Colour key used in every diagram</th><th></th></tr></thead><tbody>"
       f"<tr><td><span class='swatch' style='background:{C['leaf100']};border-color:{C['leaf']}'></span>Folium screens and services that exist today or are redesigned</td>"
       f"<td><span class='swatch' style='background:{C['ai100']};border-color:{C['ai']}'></span>AI (Claude) screens, calls and data</td></tr>"
       f"<tr><td><span class='swatch' style='background:{C['blue100']};border-color:{C['blue']}'></span>New in V1 (non-AI)</td>"
       f"<td><span class='swatch' style='background:{C['amber100']};border-color:{C['amber']}'></span>External service or V2 item</td></tr></tbody></table>")
B.append(cover("Screen Flow, Backend &amp; Database Plan", "Folium<br>Screen Flow,<br>Backend &amp; Database",
    "Every screen with an ID, the order to design them, how screens connect, how data travels between the browser, the API, "
    "Supabase, y-sweet and Claude, and the database changes V1 needs.",
    [("Version", "1.1 · December 2026 (Folium brand colours and logo)"), ("Owner", "Muhammad Ahmad Malik, with Claude"),
     ("Builds on", "Folium main branch after Phase 22 (live at folium-steel.vercel.app)"),
     ("Read with", "Product Requirements Document v1.1 · Frontend Specification v1.1 · Development Plan v1.1")]) .replace("</section>", key + "</section>"))

# 1 short answers
B.append("<h1>1 Short answers</h1>")
B.append(table(["Question", "Answer"], [
    ["How many screens?", "<b>44</b> screen IDs: 39 in V1 (21 exist today and are redesigned, 18 are new) and 5 in V2."],
    ["What do I design first?", "The design system and the Editor (E1), then Home (H1). Everything else reuses their parts (§4)."],
    ["Where does AI live?", "In four places only: the Ask Folium panel (I1), the selection AI menu (I2), Draft with AI (I3) and Proofread inside Review (I4)."],
    ["Does the browser talk to Claude?", "No. The browser talks to the Folium API; the API talks to Claude and streams the answer back (§2, §10)."],
    ["How many new database tables?", "<b>4</b>: <code>user_preferences</code>, <code>ai_requests</code>, <code>ai_threads</code>, <code>ai_messages</code>; plus new columns on <code>documents</code> and <code>document_versions</code> (§11)."],
    ["Where are suggestions, footnotes and headers stored?", "Inside the document's TipTap JSON (and its Yjs copy), not in separate tables, so they move with copy, version and export."],
    ["What changes on the servers?", "New FastAPI routers for AI, .docx conversion, preferences and templates; one new secret (<code>ANTHROPIC_API_KEY</code>) on Render."]], ["30%", "70%"]))
B.append(callout("Advice", "<p>Do not design 44 screens before building. Design one round (§4), build it, use it for a week, then design the next round. "
                 "Most V1 screens are panels and dialogs that sit on the Editor, so getting E1 right makes the rest quick.</p>"))
B.append(callout("Time", "<p>Design rounds take about 1 week each with Claude producing first drafts in code. The full build plan is about 26 weeks (see the Development Plan).</p>", "warn"))

B.append("<h2>Glossary</h2>" + table(["Word", "Meaning here"], [
    ["Screen ID", "Short code (letter + number) used in designs, code comments, issues and tests, e.g. <code>E5</code> = Review panel."],
    ["Panel", "A screen that opens on the right side of the Editor without leaving it."],
    ["SSE", "Server-Sent Events: one-way stream from API to browser used for AI text."],
    ["Yjs / y-sweet", "Shared document data for live co-editing / the server that syncs it."],
    ["TipTap JSON", "How Folium stores a document: a tree of nodes (paragraphs, headings…) with marks (bold, suggestion…)."],
    ["RLS / permission check", "The API checks the user's role (owner, edit, comment, view) on every request."]], ["24%", "76%"]))

# 2 data travel
B.append("<h1 class='newpage'>2 How data travels</h1>")
B.append("<p>Example: Bilal selects a paragraph, chooses <b>AI → Shorter</b>, and accepts the result while Dana is editing the same document.</p>")
cols = [("Browser", 70, "leaf"), ("Folium API\n(Render)", 200, "leaf"), ("Postgres\n(Supabase)", 330, "leaf"), ("Claude API\n(Anthropic)", 460, "ai"), ("y-sweet", 590, "amber"), ("Dana's\nbrowser", 690, "white")]
seq = [f'<svg viewBox="0 0 740 430" width="740" xmlns="http://www.w3.org/2000/svg" font-family="Inter">',
       f'<defs><marker id="m" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="{C["ink2"]}"/></marker>'
       f'<marker id="ma" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="{C["ai"]}"/></marker></defs>']
for name, x, k in cols:
    bg, st = FILL[k]
    seq.append(f'<rect x="{x-50}" y="6" width="100" height="34" rx="6" fill="{bg}" stroke="{st}"/>')
    for i, ln in enumerate(name.split("\n")):
        seq.append(f'<text x="{x}" y="{20+i*11 + (5 if chr(10) not in name else 0)}" font-size="9" font-weight="650" text-anchor="middle" fill="{C["ink"]}">{ln}</text>')
    seq.append(f'<line x1="{x}" y1="40" x2="{x}" y2="420" stroke="{C["line"]}" stroke-width="1.5" stroke-dasharray="3 3"/>')
X = {n.split("\n")[0]: x for n, x, _ in cols}
steps = [("Browser", "Folium API", "1  POST /documents/{id}/ai/rewrite  (selection, ‘shorter’) + JWT", "g"),
         ("Folium API", "Postgres", "2  check role ≥ edit, AI enabled, daily limit", "g"),
         ("Folium API", "Postgres", "3  read stored content → selected text + outline", "g"),
         ("Folium API", "Claude API", "4  messages.create(stream=true) with prompt", "ai"),
         ("Claude API", "Folium API", "5  text deltas", "ai"),
         ("Folium API", "Browser", "6  SSE: delta … delta … done(request_id, usage)", "ai"),
         ("Folium API", "Postgres", "7  INSERT ai_requests (feature, tokens, no content)", "g"),
         ("Browser", "Browser", "8  user clicks Replace → applied as suggestion mark", "g"),
         ("Browser", "y-sweet", "9  Yjs update", "g"),
         ("y-sweet", "Dana's", "10  Dana sees the suggestion live", "g"),
         ("Browser", "Folium API", "11  PATCH ai_requests/{id} outcome=accepted · autosave snapshot", "g")]
y = 66
for a, b, label, col in steps:
    xa, xb = X[a], X[b]
    stroke = C["ai"] if col == "ai" else C["ink2"]
    mk = "ma" if col == "ai" else "m"
    if xa == xb:
        seq.append(f'<path d="M{xa},{y} h40 v14 h-38" fill="none" stroke="{stroke}" stroke-width="1.3" marker-end="url(#{mk})"/>')
        seq.append(f'<text x="{xa+46}" y="{y+10}" font-size="8.3" fill="{C["ink"]}">{esc(label)}</text>')
        y += 34; continue
    seq.append(f'<line x1="{xa}" y1="{y}" x2="{xb + (-3 if xb > xa else 3)}" y2="{y}" stroke="{stroke}" stroke-width="1.3" marker-end="url(#{mk})"/>')
    lx = min(xa, xb) + 6
    seq.append(f'<text x="{lx}" y="{y-5}" font-size="8.3" fill="{C["ink"]}">{esc(label)}</text>')
    y += 32
seq.append("</svg>")
B.append(figure("".join(seq), "Figure 1. AI rewrite from click to collaborator: who talks to whom, in order."))
B.append(callout("Three rules this diagram enforces", ul([
    "The API reads the selected text from the stored document (step 3), so a user can't send text from a document they cannot read.",
    "AI output reaches the document only when the user accepts it (step 8), and as a suggestion others can see and reject.",
    "Only counts are logged (step 7): feature, token counts, outcome, timing. The text sent to Claude is not stored."]), "ai"))

# 3 screens
B.append("<h1 class='newpage'>3 All screens</h1>")
B.append("<p>" + tag("V1") + " required for the Word-class release · " + tag("V2", "v2") + " later · <b>Exists</b> = built in Phases 1–22, to be redesigned · <b>New</b> = not built yet.</p>")
S = [
    ("A1", "Sign in", "Email/password, Google, ‘Forgot password’", "Exists", "V1"),
    ("A2", "Sign up", "Name, email, password; terms link", "Exists", "V1"),
    ("A3", "Check your email", "Waiting screen with resend; can continue to a first draft", "New", "V1"),
    ("A4", "Reset password", "Request link and set new password", "Exists", "V1"),
    ("A5", "Onboarding", "What will you write? → suggested templates → first document", "New", "V1"),
    ("H1", "Home", "Continue writing, new from template, recent, shared with me", "Exists", "V1"),
    ("H2", "All documents", "Folders, list/grid, sort, bulk move/trash", "Exists", "V1"),
    ("H3", "Starred", "Starred documents", "Exists", "V1"),
    ("H4", "Shared with me", "Documents others shared, grouped by person", "New", "V1"),
    ("H5", "Trash", "Restore, delete forever, 30-day notice", "Exists", "V1"),
    ("H6", "Search results", "Full-text results with snippets and filters", "Exists", "V1"),
    ("H7", "Template gallery", "Categories, preview, ‘Use template’, my templates", "New", "V1"),
    ("E1", "Editor", "Top bar, toolbar, page view, outline, right panel, status bar", "Exists", "V1"),
    ("E2", "Command palette", "Ctrl+K: every command, document, setting and help", "New", "V1"),
    ("E3", "Format Inspector", "Style + overrides of the selection; reset / update style; edit styles", "New", "V1"),
    ("E4", "Comments panel", "Threads, mentions, resolve, filter", "Exists", "V1"),
    ("E5", "Review panel", "Suggestions by author, accept/reject, clean view, Proofread with AI", "New", "V1"),
    ("E6", "Outline", "Headings tree, drag to reorder sections", "Exists", "V1"),
    ("E7", "Version history", "Timeline, named versions, diff, restore", "Exists", "V1"),
    ("E8", "Share dialog", "People and roles, link access, copy link", "Exists", "V1"),
    ("E9", "Import / Export", ".docx, PDF, Markdown, .txt; fidelity report", "Exists", "V1"),
    ("E10", "Layout panel", "Page size, margins, orientation, headers/footers, page numbers, sections", "Exists", "V1"),
    ("E11", "Image bar", "Placement, size, caption, alt text, pin", "New", "V1"),
    ("E12", "Print preview", "Paged preview, printer settings, page range", "New", "V1"),
    ("E13", "Attachments", "Files attached to the document", "Exists", "V1"),
    ("E14", "Find &amp; replace", "Match case/whole word, replace all", "Exists", "V1"),
    ("E15", "Focus mode", "Chrome hidden, typewriter scrolling", "New", "V1"),
    ("E16", "Insert reference", "Footnote, endnote, caption, cross-reference, table of contents", "Exists", "V1"),
    ("I1", "Ask Folium", "Chat panel grounded in the document, suggested prompts, Suggest edit", "New", "V1"),
    ("I2", "AI menu + preview", "Selection actions; streamed preview card with Replace/Insert", "New", "V1"),
    ("I3", "Draft with AI", "Prompt/outline box on new or empty documents", "New", "V1"),
    ("I4", "Proofread results", "AI suggestions listed in Review (E5) under ‘Claude’", "New", "V1"),
    ("I5", "AI limit &amp; off states", "Daily limit reached; AI off for user/document", "New", "V1"),
    ("S1", "Account", "Name, email, password, delete account", "Exists", "V1"),
    ("S2", "Preferences", "Theme, default font/style, autoformat rules, AI on/off, language", "New", "V1"),
    ("S3", "Notification settings", "Email/in-app per event", "New", "V1"),
    ("S4", "Keyboard shortcuts", "Searchable list; Word-compatible", "Exists", "V1"),
    ("N1", "Notifications", "Popover: mentions, shares, comment replies", "Exists", "V1"),
    ("P1", "Landing page", "What Folium is, live sample document, sign up", "New", "V1"),
    ("S5", "Plan &amp; AI usage", "Usage history, upgrade", "New", "V2"),
    ("P2", "Public link view", "Read-only document for anyone with the link", "New", "V2"),
    ("E17", "Citations", "Source library, insert citation, bibliography", "New", "V2"),
    ("D1", "Desktop app shell", "Window chrome, offline banner, file open", "New", "V2"),
    ("W1", "Team workspace", "Members, shared folders, admin", "New", "V2"),
]
B.append(table(["ID", "Screen", "What it holds", "State", "Release"],
    [[f"<b>{i}</b>", n, w, s, tag(r, "v1" if r == "V1" else "v2")] for i, n, w, s, r in S], ["7%", "20%", "53%", "10%", "10%"]))

# 4 design order
B.append("<h2>4 Design order (rounds)</h2>")
B.append(table(["Round", "Screens", "Why this order"], [
    ["1 Foundation", "Design system, E1, H1", "Every other screen is a panel or dialog on these two."],
    ["2 Page &amp; format", "E10, E3, E11, E16, E12", "The Word-class core: pages, styles, images, references, print."],
    ["3 Review &amp; collaborate", "E5, E4, E7, E8, N1", "Suggest mode changes the meaning of comments, history and share roles."],
    ["4 AI", "I1, I2, I3, I4, I5", "Built on Review: AI edits are suggestions."],
    ["5 Start &amp; files", "A1–A5, H7, E2, E9, P1", "Onboarding needs templates and the palette to show off the product."],
    ["6 The rest", "H2–H6, E6, E13–E15, S1–S4", "Mostly re-skins of existing screens with the new system."]], ["20%", "34%", "46%"]))

# 5 screen maps
B.append("<h1>5 Screen maps</h1>")
n = {
    "P1": (10, 150, 90, 40, "P1 Landing", "blue"),
    "A2": (130, 90, 90, 40, "A2 Sign up", "leaf"), "A1": (130, 210, 90, 40, "A1 Sign in", "leaf"),
    "A4": (130, 290, 90, 40, "A4 Reset\npassword", "leaf"),
    "A3": (250, 90, 90, 40, "A3 Check\nemail", "blue"), "A5": (250, 160, 90, 40, "A5 Onboarding", "blue"),
    "H1": (380, 190, 100, 50, "H1 Home", "leaf"),
    "H2": (530, 20, 95, 34, "H2 All docs", "leaf"), "H3": (530, 64, 95, 34, "H3 Starred", "leaf"),
    "H4": (530, 108, 95, 34, "H4 Shared\nwith me", "blue"), "H5": (530, 152, 95, 34, "H5 Trash", "leaf"),
    "H6": (530, 196, 95, 34, "H6 Search", "leaf"), "H7": (530, 240, 95, 34, "H7 Templates", "blue"),
    "N1": (530, 284, 95, 34, "N1 Notifications", "leaf"), "S": (530, 328, 95, 34, "S1–S4 Settings", "leaf"),
    "E1": (650, 160, 80, 60, "E1 Editor", "dark"),
}
e = [("P1", "A2", "", {"a": "r", "b": "l"}), ("P1", "A1", "", {"a": "r", "b": "l"}), ("A2", "A3", "", {}), ("A3", "A5", "verified", {"a": "b", "b": "t"}),
     ("A1", "A4", "forgot", {"a": "b", "b": "t"}), ("A5", "H1", "", {"a": "r", "b": "l"}), ("A1", "H1", "", {"a": "r", "b": "l"}),
     ("A3", "E1", "first draft", {"a": "t", "b": "t", "via": [(295, 8), (690, 8)], "dash": True, "ly": 10})]
for k in ["H2", "H3", "H4", "H5", "H6", "H7", "N1", "S"]:
    e.append(("H1", k, "", {"a": "r", "b": "l", "via": [(505, 215), (505, n[k][1] + 17)]}))
for k in ["H2", "H3", "H4", "H6", "H7"]:
    e.append((k, "E1", "", {"a": "r", "b": "l", "via": [(638, n[k][1] + 17), (638, 190)]}))
B.append(figure(diagram(740, 370, n, e), "Figure 2. Map A: from the landing page to a document. Every list screen opens the Editor (E1)."))

m = {
    "E1": (300, 150, 130, 70, "E1 Editor", "dark", "page view · toolbar"),
    "E2": (20, 20, 110, 32, "E2 Command\npalette", "blue"), "E14": (20, 64, 110, 32, "E14 Find &\nreplace", "leaf"),
    "E15": (20, 108, 110, 32, "E15 Focus mode", "blue"), "E6": (20, 152, 110, 32, "E6 Outline", "leaf"),
    "E16": (20, 196, 110, 32, "E16 Insert\nreference", "leaf"), "E11": (20, 240, 110, 32, "E11 Image bar", "blue"),
    "E10": (20, 284, 110, 32, "E10 Layout panel", "leaf"), "E12": (160, 300, 110, 32, "E12 Print preview", "blue"),
    "E3": (600, 20, 120, 32, "E3 Format\nInspector", "blue"), "E4": (600, 64, 120, 32, "E4 Comments", "leaf"),
    "E5": (600, 108, 120, 32, "E5 Review", "blue"), "E7": (600, 152, 120, 32, "E7 History", "leaf"),
    "E8": (600, 196, 120, 32, "E8 Share", "leaf"), "E9": (600, 240, 120, 32, "E9 Import/\nexport", "leaf"),
    "E13": (600, 284, 120, 32, "E13 Attachments", "leaf"),
    "I2": (250, 20, 110, 36, "I2 AI menu\n+ preview", "ai"), "I1": (380, 20, 110, 36, "I1 Ask Folium", "ai"),
    "I3": (330, 300, 100, 32, "I3 Draft\nwith AI", "ai"), "I4": (600, 330, 120, 32, "I4 Proofread\nresults", "ai"),
    "I5": (440, 300, 120, 32, "I5 Limit / off", "ai", "shown in I1–I3 when blocked"),
}
ee = []
for k in ["E2", "E14", "E15", "E6", "E16", "E11", "E10"]:
    ee.append(("E1", k, "", {"a": "l", "b": "r", "via": [(200, 185), (200, m[k][1] + 16)]}))
for k in ["E3", "E4", "E5", "E7", "E8", "E9", "E13"]:
    ee.append(("E1", k, "", {"a": "r", "b": "l", "via": [(530, 185), (530, m[k][1] + 16)]}))
ee += [("E10", "E12", "print", {"a": "r", "b": "l", "via": [(145, 300), (145, 316)]}),
       ("E1", "I2", "select text", {"a": "t", "b": "b", "via": [(340, 110), (305, 110)], "color": "ai"}),
       ("E1", "I1", "Ctrl+J", {"a": "t", "b": "b", "via": [(395, 110), (435, 110)], "color": "ai"}),
       ("E1", "I3", "empty doc", {"a": "b", "b": "t", "color": "ai"}),
       ("E5", "I4", "Proofread", {"a": "r", "b": "r", "via": [(734, 124), (734, 346)], "color": "ai", "lx": -22})]
B.append(figure(diagram(740, 372, m, ee), "Figure 3. Map B: everything that opens from the Editor. Left: tools on the page. Right: side panels. Mint: AI."))

# 6 buttons
B.append("<h1 class='newpage'>6 Button connections</h1>")
B.append("<h3>H1 Home</h3>" + table(["Button / element", "Goes to", "Notes"], [
    ["New document", "E1 (blank) with I3 prompt shown", "Primary button; Ctrl+Alt+N"], ["Template card", "E1 with template copy", "‘See all’ → H7"],
    ["Recent document card", "E1", "Opens at last cursor position"], ["Sidebar: All / Starred / Shared / Trash", "H2 / H3 / H4 / H5", ""],
    ["Search box", "H6", "Ctrl+K opens E2 with documents first"], ["Bell", "N1", "Badge = unread count"], ["Avatar", "S1–S4 menu", "Sign out at the bottom"]], ["34%", "30%", "36%"]))
B.append("<h3>E1 Editor: top bar and status bar</h3>" + table(["Button / element", "Goes to", "Notes"], [
    ["Folium logo", "H1", "Saves first if needed"], ["Title", "Inline rename", "Enter saves, Esc cancels"],
    ["Save state", "E7", "Click ‘Saved’ to see history"], ["Avatars", "Scroll to that person's cursor", ""],
    ["✦ Ask", "I1", "Ctrl+J"], ["Share", "E8", "Primary button"], ["⋯ menu", "E9, E12, E10, E13, S2", "File-type actions"],
    ["Mode chip ✕ (Suggesting/Focus/Marks)", "Turns mode off", "Always visible when a mode is on"],
    ["Page x of y", "Go to page box", ""], ["View ▾", "Page / Continuous / Focus (E15)", ""]], ["34%", "30%", "36%"]))
B.append("<h3>E1 Editor: toolbar, selection bar, slash menu</h3>" + table(["Button / element", "Goes to", "Notes"], [
    ["Style ▾", "Apply style; ‘Edit styles…’ → E3", "Live preview on hover"], ["Style chip in status/inspector", "E3", ""],
    ["Insert ▸ Image", "File picker → E11", "Paste and drop also work"], ["Insert ▸ Footnote / Caption / Cross-ref / TOC", "E16", ""],
    ["Layout button", "E10", "Header/footer double-click also opens it"], ["Review button", "E5", "Ctrl+Shift+E toggles Suggest mode"],
    ["Comment (selection bar)", "E4 with new thread", "Ctrl+Alt+M"], ["✦ (selection bar)", "I2", "Hidden if AI off (I5)"],
    ["/draft (slash menu)", "I3 inline", ""], ["Find", "E14", "Ctrl+F / Ctrl+H"], ["⋯ overflow", "E2 filtered to the group", ""]], ["34%", "30%", "36%"]))
B.append("<h3>I1 / I2 AI</h3>" + table(["Button / element", "Goes to", "Notes"], [
    ["Suggested prompt chip", "Sends prompt", "Chips change with selection"], ["Suggest edit", "E5 with new Claude suggestion", "View-only users don't see it"],
    ["Insert", "Inserts at cursor as suggestion", ""], ["Source paragraph link", "Scrolls page to paragraph", ""],
    ["Stop", "Ends stream; keeps partial text in preview", ""], ["Try again", "New request (counts toward limit)", ""],
    ["Limit footer", "S5 (V2) / tooltip with reset time (V1)", ""]], ["34%", "30%", "36%"]))
B.append("<h3>E8 Share</h3>" + table(["Button / element", "Goes to", "Notes"], [
    ["Add people", "Email field with role ▾", "Sends N1 notification and email"], ["Role ▾ on a person", "View / Comment / Suggest / Edit / Remove", "Suggest is new: edits forced into Suggest mode"],
    ["Link access ▾", "Restricted / Anyone with link (V2)", ""], ["Copy link", "Clipboard + toast", ""], ["Done", "Back to E1", ""]], ["34%", "30%", "36%"]))

# 7 detailed flows
B.append("<h1 class='newpage'>7 Detailed flows</h1>")
f1 = {
    "s": (10, 30, 100, 36, "Select text", "leaf"), "m": (135, 30, 100, 36, "AI menu (I2)", "ai"),
    "ok": (260, 30, 110, 36, "AI allowed?\nrole · limit · on", "white"),
    "off": (260, 110, 110, 36, "I5 message", "ai", "no action sent"),
    "st": (395, 30, 100, 36, "Stream preview", "ai"), "d": (520, 30, 100, 36, "User decides", "white"),
    "rep": (645, 0, 90, 30, "Replace", "leaf", "as suggestion"), "ins": (645, 40, 90, 30, "Insert below", "leaf"),
    "dis": (645, 80, 90, 30, "Discard", "grey"),
    "log": (520, 120, 100, 36, "Log outcome", "white", "ai_requests"),
}
fe1 = [("s", "m"), ("m", "ok"), ("ok", "st", "yes"), ("ok", "off", "no", {"a": "b", "b": "t"}), ("st", "d"),
       ("d", "rep", "", {"a": "r", "b": "l"}), ("d", "ins", "", {"a": "r", "b": "l"}), ("d", "dis", "", {"a": "r", "b": "l"}),
       ("d", "log", "", {"a": "b", "b": "t", "dash": True})]
B.append("<h3>7.1 AI rewrite</h3>" + figure(diagram(740, 165, f1, fe1), "Figure 4. AI rewrite. Partial or discarded output never touches the document."))
f2 = {
    "a": (10, 30, 110, 36, "Dana turns on\nSuggest mode", "blue"), "b": (145, 30, 100, 36, "Types / deletes", "leaf"),
    "c": (270, 30, 120, 36, "Suggestion marks\n(author, time)", "blue"), "d": (415, 30, 100, 36, "Yjs sync", "amber"),
    "e": (540, 30, 90, 36, "Owner opens\nE5 Review", "blue"),
    "acc": (655, 0, 80, 30, "Accept", "leaf"), "rej": (655, 40, 80, 30, "Reject", "red"), "all": (655, 80, 80, 30, "Accept all\nby Dana", "leaf"),
    "v": (540, 115, 110, 36, "Auto version\n‘Review applied’", "leaf"),
}
fe2 = [("a", "b"), ("b", "c"), ("c", "d"), ("d", "e"), ("e", "acc", "", {"a": "r", "b": "l"}), ("e", "rej", "", {"a": "r", "b": "l"}), ("e", "all", "", {"a": "r", "b": "l"}),
       ("e", "v", "", {"a": "b", "b": "t", "dash": True})]
B.append("<h3>7.2 Suggest and review</h3>" + figure(diagram(740, 160, f2, fe2), "Figure 5. Suggestions are marks in the shared document, so they sync, version and export with it."))
f3 = {
    "a": (10, 30, 100, 36, "Choose .docx\n(E9 / drop)", "leaf"), "b": (135, 30, 110, 36, "POST /import\n(multipart)", "leaf"),
    "c": (270, 30, 120, 36, "mammoth → HTML\n→ TipTap JSON", "blue"), "d": (415, 30, 120, 36, "Map styles,\nheaders, notes", "blue"),
    "e": (560, 30, 80, 36, "New doc", "leaf"), "f": (660, 30, 75, 36, "Open E1", "dark"),
    "g": (415, 110, 120, 36, "Fidelity report", "amber", "what was dropped"), "h": (560, 110, 175, 36, "Banner in E1: ‘2 things\ncouldn't be kept · See’", "amber"),
}
fe3 = [("a", "b"), ("b", "c"), ("c", "d"), ("d", "e"), ("e", "f"), ("d", "g", "", {"a": "b", "b": "t"}), ("g", "h")]
B.append("<h3>7.3 Import a Word file</h3>" + figure(diagram(740, 160, f3, fe3), "Figure 6. .docx import. Export runs the same mapping in reverse with python-docx."))

# 8 simplicity rules
B.append("<h2>8 Simplicity rules</h2>" + table(["Rule", "Example"], [
    ["One primary button per screen", "E1: Share. H1: New document. E8: Done."],
    ["Panels, not pages", "Comments, Review, AI, History open beside the document; the user never loses their place."],
    ["Every mode is a chip with ✕", "Suggesting ✕, Focus ✕, Show marks ✕."],
    ["Every automatic change can be undone in one click", "Autoformat toast; Move to trash toast."],
    ["AI is mint and only mint", "No other feature uses the AI colour or the ✦ icon."],
    ["No dead ends", "Empty states have one action; errors have Retry; limits say when they reset."],
    ["Names, not jargon", "‘Suggest changes’, not ‘Track revisions’; ‘Pin to page’, not ‘Fix position on page’."]], ["36%", "64%"]))

# 9 screen spec
B.append("<h1>9 Screen specs: E5 Review and I2 AI menu</h1>")
B.append("<h3>E5 Review panel</h3>" + table(["Element", "Behaviour"], [
    ["Header", "‘Review’ + count; toggle ‘Suggest changes’ (same as Ctrl+Shift+E); ‘Clean view’ eye toggle"],
    ["Filter", "All · by author (avatars) · Claude · Formatting only"],
    ["Suggestion card", "Author, time, ‘Inserted “…”’ / ‘Deleted “…”’ / ‘Formatted: Bold’; ✓ Accept, ✕ Reject; click scrolls to it"],
    ["Bulk", "Accept all shown · Reject all shown (confirm when &gt; 20)"],
    ["Proofread with AI", "Button at the bottom; runs I4; new cards appear under author ‘Claude’"],
    ["Permissions", "Edit role: accept/reject all. Suggest role: can only withdraw own. Comment/view: read only"],
    ["Empty", "‘No suggestions. Turn on Suggest changes to propose edits.’"]], ["24%", "76%"]))
B.append("<h3>I2 AI menu and preview card</h3>" + table(["Element", "Behaviour"], [
    ["Trigger", "✦ in the selection bar, Ctrl+Alt+J, or right-click → AI"],
    ["Menu items", "Improve writing · Make shorter · Make longer · Fix spelling &amp; grammar · Change tone ▸ (Professional, Friendly, Confident, Simple) · Custom…"],
    ["Custom", "One-line instruction field; Enter sends"],
    ["Preview card", "Under the selection, mint border; streams text; word-level diff toggle"],
    ["Actions", "Replace (as suggestion when the document is shared, direct otherwise, with Undo) · Insert below · Try again · Stop · Discard (Esc)"],
    ["Limits", "Selection over 8,000 words: ‘Select less text or use Ask Folium’"],
    ["Errors", "Upstream error: ‘Claude didn't answer. Try again’ (doesn't count to limit)"]], ["24%", "76%"]))

# 10 backend
B.append("<h1 class='newpage'>10 Backend architecture</h1>")
bn = {
    "br": (10, 150, 110, 50, "Browser", "leaf", "Next.js app · TipTap · Yjs"),
    "vc": (10, 40, 110, 44, "Vercel", "amber", "static + SSR"),
    "api": (230, 120, 170, 110, "Folium API (FastAPI)", "dark", "auth · documents · shares\ncomments · versions · search\n+ ai · convert · prefs · templates"),
    "pg": (500, 30, 130, 44, "Postgres", "leaf", "Supabase"), "au": (500, 90, 130, 40, "Supabase Auth", "leaf", "JWT / JWKS"),
    "stg": (500, 146, 130, 40, "Supabase Storage", "leaf", "images · attachments"),
    "cl": (500, 205, 130, 44, "Claude API", "ai", "Anthropic"),
    "ys": (230, 280, 170, 40, "y-sweet", "amber", "live collaboration"),
    "gh": (500, 268, 130, 40, "GitHub", "amber", "publish (existing)"),
}
be = [("vc", "br", "", {"a": "b", "b": "t"}), ("br", "api", "HTTPS + JWT\nSSE for AI", {"a": "r", "b": "l"}),
      ("api", "pg", "SQL", {"a": "r", "b": "l", "via": [(450, 175), (450, 52)]}), ("api", "au", "", {"a": "r", "b": "l", "via": [(450, 175), (450, 110)]}),
      ("api", "stg", "", {"a": "r", "b": "l", "via": [(450, 175), (450, 166)]}), ("api", "cl", "messages\n(stream)", {"a": "r", "b": "l", "via": [(450, 175), (450, 227)], "color": "ai"}),
      ("api", "gh", "", {"a": "r", "b": "l", "via": [(450, 175), (450, 288)], "dash": True}),
      ("api", "ys", "issue token", {"a": "b", "b": "t"}), ("br", "ys", "websocket", {"a": "b", "b": "l", "via": [(65, 300)]}),
      ("br", "au", "sign in", {"a": "t", "b": "t", "via": [(100, 10), (565, 10)], "dash": True})]
B.append(figure(diagram(650, 330, bn, be), "Figure 7. Runtime architecture. Mint: the only path to Claude goes through the API."))
B.append(table(["Part", "New in V1", "Details"], [
    ["<code>api/v1/ai.py</code>", "Router", "<code>POST /documents/{id}/ai/{rewrite|draft|summarize|proofread|ask}</code> (SSE) · <code>PATCH /ai/requests/{id}</code> (outcome) · <code>GET /ai/usage</code>"],
    ["<code>services/ai/</code>", "Service", "Anthropic Python SDK; prompt builder per feature; context selector (selection + outline + neighbours); daily limiter; model choice per feature (fast model for rewrite, larger for proofread/draft)"],
    ["<code>api/v1/convert.py</code>", "Router", "<code>POST /import</code> accepts .docx (existing .txt/.md stay) · <code>GET /documents/{id}/export?format=docx</code>"],
    ["<code>services/docx/</code>", "Service", "mammoth (import) and python-docx (export); style, list, header/footer, footnote and suggestion mapping; fidelity report"],
    ["<code>api/v1/preferences.py</code>", "Router", "<code>GET/PUT /users/me/preferences</code>"],
    ["<code>api/v1/templates.py</code>", "Router", "<code>GET /templates</code> (system + mine, by category) — builds on <code>is_template</code>"],
    ["versions", "Change", "<code>PATCH /versions/{id}</code> to name a version; automatic version on ‘Review applied’"],
    ["Config", "Env vars", "<code>ANTHROPIC_API_KEY</code>, <code>AI_DAILY_LIMIT</code> (default 50), <code>AI_ENABLED</code> (kill switch), <code>AI_MODEL_FAST</code>, <code>AI_MODEL_SMART</code>"],
    ["Ops", "Hosting", "Render upgraded from Free before beta (no sleeping; SSE needs a warm instance); request timeout ≥ 120 s for AI streams"]], ["22%", "12%", "66%"]))

# 11 database
B.append("<h1 class='newpage'>11 Database</h1>")
def er(tables, rels, w, h):
    o = [f'<svg viewBox="0 0 {w} {h}" width="{w}" xmlns="http://www.w3.org/2000/svg" font-family="Inter">']
    pos = {}
    for name, (x, y, kind, cols) in tables.items():
        bg, st = FILL[kind]
        hh = 18 + 11 * len(cols) + 4
        pos[name] = (x, y, 128, hh)
    for a, b, sa, sb in rels:
        ax, ay, aw, ah = pos[a]; bx, by, bw, bh = pos[b]
        pa = {"l": (ax, ay + 9), "r": (ax + aw, ay + 9), "t": (ax + aw / 2, ay), "b": (ax + aw / 2, ay + ah)}[sa]
        pb = {"l": (bx, by + 9), "r": (bx + bw, by + 9), "t": (bx + bw / 2, by), "b": (bx + bw / 2, by + bh)}[sb]
        if sa in "lr" and sb in "lr":
            mx = (pa[0] + pb[0]) / 2; d = f"M{pa[0]},{pa[1]} H{mx} V{pb[1]} H{pb[0]}"
        elif sa in "tb" and sb in "tb":
            my = (pa[1] + pb[1]) / 2; d = f"M{pa[0]},{pa[1]} V{my} H{pb[0]} V{pb[1]}"
        else:
            d = f"M{pa[0]},{pa[1]} H{pb[0]} V{pb[1]}" if sa in "lr" else f"M{pa[0]},{pa[1]} V{pb[1]} H{pb[0]}"
        o.append(f'<path d="{d}" fill="none" stroke="{C["ink3"]}" stroke-width="1"/>')
        o.append(f'<circle cx="{pa[0]}" cy="{pa[1]}" r="2.8" fill="{C["ink2"]}"/>')
    for name, (x, y, kind, cols) in tables.items():
        bg, st = FILL[kind]
        _, _, bw, hh = pos[name]
        o.append(f'<rect x="{x}" y="{y}" width="{bw}" height="{hh}" rx="5" fill="#fff" stroke="{st}" stroke-width="1.2"/>')
        o.append(f'<path d="M{x},{y+18} V{y+5} Q{x},{y} {x+5},{y} H{x+bw-5} Q{x+bw},{y} {x+bw},{y+5} V{y+18} Z" fill="{st}"/>')
        o.append(f'<text x="{x+6}" y="{y+12.5}" font-size="8.6" font-weight="700" fill="#fff">{name}</text>')
        for i, c in enumerate(cols):
            bold = c.startswith("*"); c = c.lstrip("*")
            col = C["ai"] if c.startswith("+") else C["ink"]
            o.append(f'<text x="{x+6}" y="{y+29+i*11}" font-size="7.6" fill="{col}" font-weight="{700 if bold else 400}">{esc(c.lstrip("+"))}{" (new)" if c.startswith("+") else ""}</text>')
    o.append("</svg>")
    return "".join(o)
T = {
    "users": (300, 10, "leaf", ["*id", "email", "display_name", "created_at"]),
    "folders": (20, 10, "leaf", ["*id", "owner_id → users", "name", "parent_id"]),
    "documents": (300, 120, "leaf", ["*id", "owner_id → users", "folder_id → folders", "content (JSONB)", "page_setup (JSONB)", "is_template, is_deleted", "+styles (JSONB)", "+ai_disabled", "+template_category"]),
    "document_versions": (20, 120, "leaf", ["*id", "document_id", "content", "created_by", "+label", "+kind"]),
    "document_shares": (20, 240, "leaf", ["*id", "document_id", "user_id", "role (+suggest)"]),
    "document_stars": (20, 330, "leaf", ["document_id", "user_id"]),
    "comments": (160, 300, "leaf", ["*id", "document_id", "author_id", "anchor, body", "resolved"]),
    "comment_mentions": (160, 400, "leaf", ["comment_id", "user_id"]),
    "attachments": (440, 300, "leaf", ["*id", "document_id", "storage_path"]),
    "publications": (440, 380, "leaf", ["*id", "document_id", "github_path"]),
    "notifications": (580, 10, "leaf", ["*id", "user_id", "kind, payload", "read_at"]),
    "user_preferences": (580, 100, "ai", ["*user_id → users", "theme, language", "ai_enabled", "autoformat (JSONB)", "default_style"]),
    "ai_requests": (580, 210, "ai", ["*id", "user_id, document_id", "feature, model", "input/output tokens", "outcome, latency_ms"]),
    "ai_threads": (580, 330, "ai", ["*id", "document_id", "user_id", "created_at"]),
    "ai_messages": (580, 410, "ai", ["*id", "thread_id", "role, content", "cited_ranges"]),
}
R = [("folders", "users", "r", "l"), ("documents", "users", "t", "b"), ("documents", "folders", "l", "b"),
     ("document_versions", "documents", "r", "l"), ("document_shares", "documents", "r", "l"), ("document_stars", "documents", "r", "l"),
     ("comments", "documents", "t", "b"), ("comment_mentions", "comments", "t", "b"), ("attachments", "documents", "t", "b"),
     ("publications", "documents", "l", "b"), ("notifications", "users", "l", "r"), ("user_preferences", "users", "l", "r"),
     ("ai_requests", "documents", "l", "r"), ("ai_threads", "documents", "l", "r"), ("ai_messages", "ai_threads", "t", "b")]
B.append(figure(er(T, R, 720, 476), "Figure 8. Entity diagram. Red: existing tables. Mint: new tables and columns. Dots mark the ‘many’ end."))
B.append(table(["Table / column", "Change", "Notes"], [
    ["<code>documents.styles</code>", "New JSONB", "The document's style set (Normal, Heading 1–6, Caption, Quote…); copied from the template on create"],
    ["<code>documents.ai_disabled</code>", "New bool", "Owner switch: no AI calls for this document"],
    ["<code>documents.template_category</code>", "New text", "Used by H7 gallery; only meaningful when <code>is_template</code>"],
    ["<code>documents.page_setup</code>", "Extended", "Adds header/footer defaults, page-number format, first-page/odd-even flags (sections live in content)"],
    ["<code>document_versions.label</code>, <code>kind</code>", "New", "Named versions; kind = auto · named · restore · review_applied"],
    ["<code>document_shares.role</code>", "New value", "<code>suggest</code> between comment and edit"],
    ["<code>user_preferences</code>", "New table", "One row per user; created lazily on first read"],
    ["<code>ai_requests</code>", "New table", "Usage and quality log; <b>no prompt or output text</b>; drives the daily limit (count today per user)"],
    ["<code>ai_threads</code>, <code>ai_messages</code>", "New tables", "Ask Folium history per user per document; user can clear; deleted with the document"],
    ["Content JSON", "New node/mark types", "<code>suggestion</code> mark (type, author, time), <code>footnote</code>, <code>endnote</code>, <code>caption</code>, <code>section_break</code>, <code>header</code>/<code>footer</code> per section, image <code>placement</code> attrs"]], ["30%", "14%", "56%"]))
B.append(callout("Privacy", ul([
    "Document text is sent to Claude only when the user starts an AI action; Anthropic's commercial API terms do not use inputs or outputs for model training by default.",
    "<code>ai_requests</code> stores counts, never text. <code>ai_messages</code> stores Ask Folium chat so the user can scroll back; it is visible only to that user and is removed with the document or account.",
    "AI is checked against the same role as the action: view and comment roles can Ask but not apply edits.",
    "Indexes: <code>ai_requests(user_id, created_at)</code> for limits; <code>ai_threads(document_id, user_id)</code>."]), "ai"))

# 12 change docs
B.append("<h2>12 What to change in existing docs</h2>" + table(["File", "Change"], [
    ["<code>ARCHITECTURE.md</code>", "Add AI service and Claude to the diagram; document suggestion marks, footnotes and sections in the content model; new tables"],
    ["<code>README.md</code>", "Live URL; feature list grouped like PRD §4; AI setup (optional, needs <code>ANTHROPIC_API_KEY</code>)"],
    ["<code>DEPLOY.md</code>", "Render env vars for AI; Render plan upgrade; timeout for SSE"],
    ["<code>.env.example</code> (backend)", "<code>ANTHROPIC_API_KEY=</code>, <code>AI_ENABLED=false</code>, <code>AI_DAILY_LIMIT=50</code>, model names"],
    ["<code>docs/product/</code>", "This document set (PRD, Frontend Specification, Screen Flow, Development Plan) as the product reference"]], ["30%", "70%"]))
B.append("<h3>Assumptions</h3>" + ul([
    "One developer working with Claude; no separate designer. Designs are made in code first (Storybook-style pages), not in a design tool.",
    "Supabase, Render and Vercel remain the hosting stack for V1; AI is optional and off by default when no key is set, like y-sweet and storage today.",
    "Word's own formats and shortcuts are the compatibility target; Google Docs import is out of scope for V1."]))

write("flow", "Folium Screen Flow, Backend and Database Plan", "".join(B))
