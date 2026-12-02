from lib import *

B = []
B.append(cover("Development Plan", "Folium<br>Development Plan",
    "How one developer and Claude take Folium from the Phase 22 rebuild to a Word-class editor with Claude-powered AI: milestones, build steps, "
    "rules, test scenarios, review points and risks.",
    [("Version", "1.1 (Folium brand colours and logo)"), ("Date", "2 December 2026"), ("Owner", "Muhammad Ahmad Malik"),
     ("Team", "Ahmad (product, design, engineering) + Claude (AI pair)"),
     ("Starts", "Week 1 = Monday 7 December 2026"), ("V1 target", "Public beta in week 26 (early June 2027)"),
     ("Read with", "PRD v1.1 · Frontend Specification v1.1 · Screen Flow, Backend &amp; Database Plan v1.1")]))

B.append(callout("For Claude: how to use this plan", ol([
    "Work one <b>step</b> at a time (e.g. <code>M2.3</code>). Before coding, open a GitHub issue named <code>[M2.3] …</code>, assigned to AHMADMALIK1376, with the plan, rules and scenarios copied from §4.",
    "Use the screen IDs (E1, I2…) and table names from the Screen Flow plan in code comments, issues and tests.",
    "Test locally (backend pytest, frontend vitest, Playwright e2e against the local Postgres and fake Supabase). Do not run CI; commit with <code>[skip ci]</code>.",
    "Open a PR that closes the issue; Ahmad reviews and merges. Never merge, force-push or delete branches yourself.",
    "Never put secrets in code, issues or chat. Ahmad pastes keys into Render, Vercel and Supabase himself.",
    "If a step turns out bigger than its estimate, stop and propose a split before continuing.",
    "After each milestone, fill in the review (§8) before starting the next one."])))

B.append("<h1>1 Team</h1>")
B.append(table(["Who", "Role", "Owns"], [
    ["Muhammad Ahmad Malik", "Product owner, designer, developer, reviewer", "Priorities, design decisions, PR review and merge, production settings, beta users"],
    ["Claude", "AI pair (planning, code, tests, docs)", "Issue plans, implementation, local testing, documentation, first-draft designs in code"],
    ["Beta users (from M7)", "10–50 invited users", "Feedback through in-app form and short calls"]], ["26%", "30%", "44%"]))

B.append("<h2>2 How every step is built</h2>")
B.append(ol([
    "<b>Issue</b>: goal, plan, rules, scenarios, definition of done.",
    "<b>Branch</b>: <code>m2-3-headers-footers</code> from <code>main</code>.",
    "<b>Tests first for rules</b>: write failing tests for each rule and scenario that can be automated.",
    "<b>Build</b>: smallest change that passes; follow the Frontend Specification tokens and components.",
    "<b>Local check</b>: run backend and frontend test suites and the e2e flow touched; look at the screen in the browser.",
    "<b>PR</b>: summary, screenshots, test results, ‘Closes #n’, <code>[skip ci]</code>.",
    "<b>Review and merge</b> by Ahmad; Vercel and Render deploy from <code>main</code>.",
    "<b>Smoke test</b> on the live site for user-visible steps."]))
B.append(callout("Definition of done (every step)", ul([
    "All rules have tests; all scenarios pass by hand or by e2e.",
    "Works in Chrome and Safari at lg and sm widths; keyboard reachable; no contrast failures.",
    "No new console errors; no regression in the existing suites.",
    "Docs updated where behaviour changed (README, ARCHITECTURE, DEPLOY)."])))

B.append("<h2>3 Phase 0: setup</h2>")
B.append(table(["Task", "Who", "Status"], [
    ["Phases 1–22 rebuild merged into main", "Ahmad + Claude", tag("DONE", "done")],
    ["Production: Vercel (web), Render (API), Supabase (DB, Auth, Storage)", "Ahmad + Claude", tag("DONE", "done")],
    ["Close launch issue #35: README live link, DEPLOY.md for the single Supabase project", "Claude", tag("WEEK 1")],
    ["Separate Supabase project for local/e2e or keep using local Postgres + fake Supabase only", "Ahmad", tag("WEEK 1")],
    ["Anthropic Console account, API key, monthly spend limit", "Ahmad", tag("BEFORE M6")],
    ["Upgrade Render plan (no sleep, longer timeouts)", "Ahmad", tag("BEFORE M7")],
    ["Add these four documents to <code>docs/product/</code>", "Claude", tag("WEEK 1")]], ["62%", "20%", "18%"]))

# 4 milestones
B.append("<h1 class='newpage'>4 V1 milestones</h1>")
MS = [
    ("M1", "Design system &amp; new shell", "1.1–1.4", "1–2", "E1, H1 + tokens"),
    ("M2", "Page view &amp; pagination", "2.1–2.5", "3–5", "E1, E10"),
    ("M3", "Styles, inspector, numbering", "3.1–3.4", "6–7", "E3"),
    ("M4", "Suggest mode &amp; review", "4.1–4.4", "8–10", "E5, E8"),
    ("M5", ".docx, print, export", "5.1–5.4", "11–13", "E9, E12"),
    ("M6", "AI foundation", "6.1–6.4", "14–15", "I1, I2, I5"),
    ("M7", "AI writing &amp; proofread", "7.1–7.3", "16–17", "I3, I4 · private beta"),
    ("M8", "Long-document tools", "8.1–8.4", "18–20", "E16"),
    ("M9", "Images &amp; layout", "9.1–9.3", "21–22", "E11"),
    ("M10", "Start, palette, templates", "10.1–10.4", "23–24", "A3, A5, E2, H7, P1"),
    ("M11", "Hardening &amp; public beta", "11.1–11.4", "25–26", "S2, S3, all"),
]
B.append(table(["Milestone", "Name", "Steps", "Weeks", "Screens"], [[f"<b>{a}</b>", b, c, d, e] for a, b, c, d, e in MS], ["12%", "34%", "14%", "12%", "28%"]))
# gantt
g = [f'<svg viewBox="0 0 720 270" width="720" xmlns="http://www.w3.org/2000/svg" font-family="Inter">']
x0, wk = 150, 21
for w in range(1, 27):
    x = x0 + (w - 1) * wk
    g.append(f'<rect x="{x}" y="14" width="{wk}" height="{len(MS)*21+6}" fill="{"#fff" if w % 2 else C["leaf50"]}"/>')
    if w % 2 or w == 26:
        g.append(f'<text x="{x + wk/2}" y="10" font-size="7.5" text-anchor="middle" fill="{C["ink3"]}">{w}</text>')
for i, (a, b, c, d, e) in enumerate(MS):
    lo, hi = (int(v) for v in d.split("–"))
    y = 18 + i * 21
    ai = a in ("M6", "M7")
    col = C["ai"] if ai else C["leaf"]
    g.append(f'<text x="6" y="{y+11}" font-size="7.9" fill="{C["ink"]}"><tspan font-weight="700">{a}</tspan> {esc(b.replace("&amp;", "&"))}</text>')
    g.append(f'<rect x="{x0 + (lo-1)*wk + 1}" y="{y}" width="{(hi-lo+1)*wk - 2}" height="15" rx="4" fill="{col}"/>')
for w, label in [(17.5, "Private beta"), (26.5, "Public beta")]:
    x = x0 + (w - 1) * wk + wk / 2
    g.append(f'<line x1="{x}" y1="14" x2="{x}" y2="{len(MS)*21+24}" stroke="{C["amber"]}" stroke-width="1.5" stroke-dasharray="3 2"/>')
    g.append(f'<text x="{x - 3}" y="{len(MS)*21+34}" font-size="8" text-anchor="end" fill="{C["amber"]}" font-weight="700">{label} ▲</text>')
g.append("</svg>")
B.append(figure("".join(g), "Figure 1. V1 timeline in weeks (week 1 = 7 Dec 2026). Mint: AI milestones."))
B.append(callout("Why this order", ul([
    "Pagination (M2) is the riskiest technical piece and everything layout-related depends on it, so it comes first after the shell.",
    "Suggest mode (M4) comes before AI (M6–M7) because every AI edit is delivered as a suggestion.",
    ".docx (M5) comes before the private beta because beta users will bring real Word files.",
    "Long-document tools and images (M8–M9) build on pages and styles and are tested by beta users as they land."]), "warn"))

# 4.1 build steps
B.append("<h1 class='newpage'>4.1 Build steps</h1>")
B.append("<p>Each row becomes one GitHub issue and one PR. Rules are what must always be true; scenarios are what we test.</p>")
steps = [
    ("M1 Design system &amp; new shell", [
        ("1.1", "Design tokens (colour, type, spacing, radius, shadows; light + dark) in CSS variables and Tailwind", "No raw hex in components; dark mode passes 4.5:1", "Toggle theme on every existing page; snapshot of token page"),
        ("1.2", "Primitives: Button, Chip, Input, Menu, Dialog, Panel, Toast restyled", "One primary per view; icon buttons have aria-label + tooltip", "Keyboard-only walk through each primitive page"),
        ("1.3", "New editor shell E1: top bar, single-row toolbar with overflow, status bar with mode chips, right-panel host", "Only one right panel open; panel choice remembered", "Open each panel; resize window from xl to sm"),
        ("1.4", "Home H1 redesign: continue writing, templates strip, recent, shared with me", "Cards fully clickable; empty states have one action", "New user sees empty state; user with 50 docs sees recents in order")]),
    ("M2 Page view &amp; pagination", [
        ("2.1", "Spike: measure-and-decorate pagination on a 100-page fixture; go/no-go report", "Typing &lt; 16 ms per key; breaks match PDF ±1 line", "100-page fixture typing benchmark; compare to print"),
        ("2.2", "Page view: pages on canvas, page breaks, ‘Page x of y’, continuous view toggle", "Manual page break always starts a new page", "Insert break; delete break; switch views without losing cursor"),
        ("2.3", "Headers and footers with page numbers (first-page and odd/even options)", "Header edits apply to all pages of the section", "Different first page; ‘Page 3 of 9’ field updates while typing"),
        ("2.4", "Section breaks with per-section orientation and margins", "Section settings never leak to other sections", "Landscape table section in a portrait report"),
        ("2.5", "Layout panel E10 (page setup + header/footer + sections in one place)", "Changes are one undo step each", "Change A4 → Letter on a 20-page doc; undo")]),
    ("M3 Styles, inspector, numbering", [
        ("3.1", "Style system: <code>documents.styles</code>, default style set, apply/modify styles, style dropdown with previews", "Changing a style updates every paragraph using it", "Change Heading 2 font; all H2s update; collaborator sees it"),
        ("3.2", "Format Inspector E3: style + overrides, reset, ‘update style to match’", "Inspector always explains the current selection", "Select text with 3 overrides; reset one at a time"),
        ("3.3", "Lists and heading numbering with continue/restart chip; multilevel 1 / 1.1 / 1.1.1", "Numbering never changes unless the user asks", "Paste a list between two lists; restart at 5"),
        ("3.4", "Paragraph spacing, indents, line spacing, tab stops, ruler; autoformat toasts and S2 rules", "Every autoformat can be undone in one click", "Type ‘1. ’ → list → Undo from toast → Turn off")]),
    ("M4 Suggest mode &amp; review", [
        ("4.1", "Suggestion mark (insert/delete/format) with author and time, stored in content and Yjs", "Suggestions survive reload, version restore and collaboration", "Two browsers suggesting at once; reload both"),
        ("4.2", "Suggest toggle, mode chip, forced suggest for new <code>suggest</code> share role", "Suggest-role users cannot make direct edits", "Suggest-role user tries paste, delete, format"),
        ("4.3", "Review panel E5: filter, accept/reject, bulk, clean view", "Accept/reject is one undo step; bulk &gt; 20 asks first", "Accept all by one author; undo"),
        ("4.4", "Named versions + automatic ‘Review applied’ version; share dialog E8 role update", "Restoring a version never deletes later versions", "Name a version; restore; restore back")]),
    ("M5 .docx, print, export", [
        ("5.1", "Build a 30-document .docx test set (theses, proposals, letters, forms) and a fidelity checker", "Test set is versioned in the repo (no private data)", "Checker reports per-feature pass/fail"),
        ("5.2", ".docx import (mammoth → TipTap) with style, list, table, image, header/footer, footnote mapping and fidelity report", "Import never fails silently; report lists every dropped item", "Import each test document; open banner report"),
        ("5.3", ".docx export (python-docx) including suggestions as tracked changes and footnotes", "Exported files open in Word without repair prompts", "Round-trip test set ≥ 90% pass"),
        ("5.4", "Print preview E12 and PDF export from page view", "PDF page count equals page view page count", "Print a 20-page document with headers")]),
    ("M6 AI foundation", [
        ("6.1", "Backend AI service: Anthropic SDK, settings, kill switch, <code>ai_requests</code> table, daily limiter, SSE endpoint", "API key only on the server; no content in logs", "Limit reached returns <code>limit_reached</code>; kill switch hides AI"),
        ("6.2", "Context selector and prompt presets (rewrite, summarise, ask) with tests on fixed documents", "Only text the user can read is sent; size caps enforced", "View-only user asks; 200-page doc summary stays within cap"),
        ("6.3", "AI menu and preview card I2 (stream, stop, replace as suggestion, insert, discard)", "Nothing reaches the document before Replace/Insert", "Stop mid-stream; discard; replace in a shared doc becomes a suggestion"),
        ("6.4", "Ask Folium panel I1 with threads, cited paragraphs, Suggest edit; I5 states; <code>user_preferences.ai_enabled</code>", "AI off = AI controls hidden everywhere", "Turn AI off in S2; document marked No AI")]),
    ("M7 AI writing &amp; proofread", [
        ("7.1", "Draft with AI I3 and Continue writing (Ctrl+Enter) using the document's styles", "Draft streams into a marked block until accepted", "Draft from outline; reject; accept"),
        ("7.2", "Proofread I4: document chunks → suggestions authored by Claude in E5", "Proofread never changes text directly; re-running doesn't duplicate", "Proofread a 30-page doc; accept half"),
        ("7.3", "Quality loop: outcome logging, prompt tuning on the test set, private beta invite flow", "Acceptance rate visible per feature", "Invite 10 users; collect first feedback")]),
    ("M8 Long-document tools", [
        ("8.1", "Footnotes and endnotes (insert, renumber, notes area per page or document end)", "Numbering is always sequential", "Move a paragraph with a footnote; numbers update"),
        ("8.2", "Captions for figures and tables with auto-numbering and list of figures", "Caption numbers follow document order", "Insert a figure before Figure 3; all renumber"),
        ("8.3", "Cross-references to captions, headings, footnotes and pages update live (extends existing bookmarks)", "No stale references; broken targets flagged", "Delete a referenced heading; see warning"),
        ("8.4", "Table of contents with page numbers from page view; insert reference dialog E16 update", "TOC page numbers equal page view numbers", "Add a section; TOC updates")]),
    ("M9 Images &amp; layout", [
        ("9.1", "Image placement: in line, wide, float left/right, pin to page; image bar E11; alt text", "A pinned image never moves when text changes", "Type above a pinned image across a page break"),
        ("9.2", "Drag with snap guides, resize with aspect lock, anchor pin indicator", "Undo restores exact position", "Drag between pages; undo"),
        ("9.3", "Image export mapping (.docx anchors, PDF positions)", "Positions match within 2 mm in export", "Export test set images")]),
    ("M10 Start, palette, templates", [
        ("10.1", "Command palette E2: registry of all commands with synonyms, shortcuts, recents", "Every toolbar/menu command is in the registry (test enforces)", "Search ‘landscape’, ‘track changes’, ‘page numbers’"),
        ("10.2", "Template gallery H7 with categories and 12 starter templates (thesis, proposal, letter, resume…)", "Templates carry styles and page setup", "Create from each template; export .docx"),
        ("10.3", "Onboarding A3/A5: check email screen, ‘what will you write’, first document in &lt; 60 s", "Verification never blocks a first draft", "Time new-user flow"),
        ("10.4", "Landing page P1 with live sample document", "Sample is view-only, no account needed", "Lighthouse ≥ 90 performance and accessibility")]),
    ("M11 Hardening &amp; public beta", [
        ("11.1", "Performance pass: 300-page document, virtualised pages, bundle budgets", "Budgets in Frontend Spec §6.1 met", "Benchmarks recorded in PR"),
        ("11.2", "Accessibility audit (NVDA, VoiceOver) and fixes; S2/S3/S4 settings screens", "WCAG 2.2 AA on core flows", "Screen-reader script: sign in → write → AI rewrite → share"),
        ("11.3", "Monitoring: error tracking, uptime, AI cost dashboard, backups check", "Alerts reach Ahmad's email", "Kill API; alert arrives"),
        ("11.4", "Public beta launch: docs, README, changelog, feedback form", "Rollback plan written", "Fresh sign-up on production end to end")]),
]
for name, rows in steps:
    B.append(f"<h3>{name}</h3>" + table(["Step", "What to build", "Rules", "Scenarios"], [[f"<b>{s}</b>", w, r, sc] for s, w, r, sc in rows], ["7%", "41%", "26%", "26%"]))

# 5 later phases
B.append("<h1 class='newpage'>5 V2: desktop and depth (H2 2027)</h1>")
B.append(table(["Item", "Notes"], [
    ["Desktop app (Windows, macOS)", "Wrap the web app (Tauri preferred for size); local cache for offline editing with Yjs sync on reconnect; open/save .docx from disk"],
    ["Citations and bibliography (E17)", "Source library per user; APA, MLA, Chicago, IEEE via citation-style data; .docx field export"],
    ["Columns, equations, line numbering, watermark, page borders", "Batch of layout features requested in beta"],
    ["Right-to-left and Urdu", "Editor direction per paragraph, fonts, export"],
    ["AI ‘do it for me’ and ‘Make consistent’", "Claude proposes formatting commands from plain language; uses the command registry from M10"],
    ["Team workspaces and paid plan (S5, W1)", "Shared folders, member roles, AI usage tiers, billing"],
    ["Public link view (P2)", "Anyone-with-link read-only access"]], ["34%", "66%"]))
B.append("<h2>6 V3: everywhere (2028)</h2>" + ul([
    "Mobile apps for reading, commenting and light editing.", "Mail merge, shapes and simple diagrams.",
    "Admin console, SSO, audit log.", "Integrations: Google Drive and OneDrive import/export, Slack notifications."]))

B.append("<h2>7 Parallel work alongside the build</h2>")
B.append(table(["When", "Product owner work (Ahmad)", "Testing and business"], [
    ["M1–M2", "Collect 30 real (shareable) Word files for the test set; write the PRD acceptance list", "Pick 10 private-beta users (students, consultants, reviewers)"],
    ["M3–M5", "Write the 12 starter templates' content", "Weekly self-test on one real document written in Folium"],
    ["M6–M7", "Review AI prompts and outputs for tone; set Anthropic spend limit", "Private beta opens after M7; 20-minute calls with 5 users"],
    ["M8–M10", "Landing page copy; help articles for top 20 tasks", "Track KPIs from PRD §10 weekly"],
    ["M11", "Launch post, changelog", "Public beta; decide V2 order from feedback"]], ["14%", "46%", "40%"]))

B.append("<div class='avoid'><h2>8 Milestone review</h2><p>At the end of every milestone, add a short review to the milestone's GitHub issue:</p>")
B.append(table(["Question", "Answer"], [
    ["What shipped (steps, PRs)?", ""], ["What slipped and why?", ""], ["Did any rule or scenario fail on the live site?", ""],
    ["Weeks used vs planned?", ""], ["What changes in the next milestone (scope, order)?", ""], ["KPI or beta feedback worth acting on?", ""]], ["50%", "50%"]) + "</div>")

B.append("<h2>9 Main risks</h2>")
def lvl(x): return tag(x, {"High": "hi", "Medium": "med", "Low": "lo"}[x])
B.append(table(["Risk", "Likelihood", "Impact", "What we do"], [
    ["Pagination spike (2.1) fails the performance bar", lvl("Medium"), lvl("High"), "Fallback: paginate in a read-only page view and keep editing continuous; revisit with a canvas layout in V2"],
    ["Suggestions and Yjs collaboration conflict", lvl("Medium"), lvl("High"), "Two-client tests from 4.1; marks only (no separate store)"],
    [".docx fidelity below 90%", lvl("High"), lvl("Medium"), "Prioritise by frequency in the test set; clear fidelity report"],
    ["AI cost higher than planned", lvl("Medium"), lvl("Medium"), "Daily limits, fast model for short tasks, prompt caching, spend limit in Console"],
    ["Solo capacity / burnout", lvl("High"), lvl("Medium"), "Fixed V1 list; 26 weeks include ~15% slack; cut M9 drag/snap before cutting quality"],
    ["Free hosting limits (sleep, timeouts)", lvl("High"), lvl("Medium"), "Upgrade Render before beta; Supabase usage alerts"]], ["30%", "12%", "11%", "47%"]))

B.append("<h2>10 Change log</h2>" + table(["Version", "Date", "Change"], [
    ["1.0", "2 Dec 2026", "First plan after Phase 22: V1 milestones M1–M11, V2/V3 outline"], ["1.1", "2 Dec 2026", "All four documents restyled in Folium carmine with the real logo; mint replaces violet as the AI colour"], ["1.1", "2 Dec 2026", "Correction: Folium has one logo (the white leaf on carmine); mint is the AI colour on its own, not taken from a logo"]], ["14%", "18%", "68%"]))

write("dev", "Folium Development Plan", "".join(B))
