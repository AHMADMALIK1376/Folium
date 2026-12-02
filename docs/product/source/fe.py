from lib import *

def rgb(h):
    h = h.lstrip("#"); return ", ".join(str(int(h[i:i+2], 16)) for i in (0, 2, 4))

def sw(rows):
    return table(["", "Token", "Hex", "RGB", "Use"], [[f"<span class='swatch' style='background:{hx};width:22px;height:16px'></span>", f"<code>{t}</code>", hx, rgb(hx), u] for t, hx, u in rows], ["7%", "22%", "12%", "17%", "42%"])

B = []
B.append(cover("Frontend Specification", "Folium<br>Frontend<br>Specification",
    "The design system, components, editor interactions, AI interface, accessibility and responsive rules for the Word-class Folium web app.",
    [("Product", "Folium web app (Next.js 15, TipTap 3)"), ("Document", "Frontend Specification"), ("Version", "1.1 (Folium brand colours and logo)"),
     ("Date", "2 December 2026"), ("Owner", "Muhammad Ahmad Malik, with Claude"), ("Status", "Draft for sign-off"),
     ("Applies to", "Every screen in the Screen Flow plan (A, H, E, I, S, N, P)"),
     ("Related", "Product Requirements Document v1.1 · Screen Flow, Backend &amp; Database Plan v1.1")]))

B.append("<h1>Document information</h1>")
B.append(kv([("Purpose", "Single source of truth for how Folium looks and behaves in the browser."),
             ("Audience", "The developer (Ahmad) and Claude when building or reviewing UI."),
             ("Codebase", "<code>frontend/</code>: Next.js App Router, Tailwind, shadcn/ui, TipTap 3, Yjs"),
             ("Token source", "<code>frontend/src/app/globals.css</code> (CSS variables) mapped in <code>tailwind.config.ts</code>"),
             ("Change rule", "Any new colour, size or component is added here first, then in code.")]))

B.append("<h2>1 Executive summary</h2>")
B.append("<p>Folium's interface has one job: get out of the way of the page while making every Word-class power one keystroke away. "
         "This specification replaces the rebuild's default shadcn look with a Folium design system: paper-on-canvas layout, a single "
         "carmine-red accent taken from the Folium logo, the logo's mint reserved for AI, and a small set of components that every screen shares.</p>")
B.append("<h3>1.1 Design philosophy</h3>")
B.append(table(["Principle", "What it means for the UI"], [
    ["Page first", "The page sits centred on a soft canvas; chrome is quiet grey; colour is spent on the content and the next action."],
    ["Nothing hidden", "Modes appear as chips; formatting is explainable in the Format Inspector; automatic changes show an undo toast."],
    ["Progressive power", "Toolbar shows the common 80%; the command palette and context bars hold the rest."],
    ["AI is one colour", "Mint means ‘Claude did or will do this’. Nowhere else uses mint, so AI is always recognisable."],
    ["Keyboard equal to mouse", "Every action has a shortcut or palette entry; focus is always visible."]], ["24%", "76%"]))

# 2 design system
B.append("<h1 class='newpage'>2 Design system</h1>")
B.append("<h2>2.1 Colour palette</h2><h3>Primary</h3>")
B.append(sw([("carmine-700", "#8C1419", "Headings, destructive actions (existing token)"), ("carmine-600", "#B01A20", "Pressed / hover primary (existing token)"), ("carmine-500", C["leaf"], "Primary buttons, links, focus ring, logo (existing token)"),
             ("carmine-100", C["leaf100"], "Selected rows, active nav item"), ("carmine-50", C["leaf50"], "Hover backgrounds, callouts (existing token)")]))
B.append("<h3>AI</h3>")
B.append(sw([("mint-700", C["ai"], "AI text, AI buttons, AI suggestion underline (contrast-safe)"), ("mint-400", "#95D9CD", "Logo mint: AI icons, AI panel border, highlights"), ("mint-100", C["ai100"], "AI preview background, AI chip")]))
B.append("<h3>Neutral</h3>")
B.append(sw([("ink-900", C["ink"], "Primary text"), ("ink-600", C["ink2"], "Secondary text, icons"), ("ink-400", C["ink3"], "Placeholder, captions"),
             ("line", C["line"], "Borders, dividers"), ("canvas", C["canvas"], "App background behind pages"), ("paper", "#FFFFFF", "Page, cards, dialogs")]))
B.append("<h3>Semantic</h3>")
B.append(sw([("success", C["green"], "Saved, accepted"), ("warning", C["amber"], "Offline, import warnings"), ("danger", C["red"], "Delete, errors (same as carmine-700, as in the code today)"),
             ("info", C["blue"], "Tips, links in help"), ("suggest-add", "#1F7A4D", "Inserted text in Suggest mode (underline)"), ("suggest-del", "#B4352C", "Deleted text in Suggest mode (strike)")]))
B.append("<p class='small'>Dark mode: canvas <code>#191515</code>, surfaces <code>#221D1D</code>, text <code>#EEE9E9</code>, carmine-500 lightens to <code>#F0565C</code>, mint-700 to <code>#95D9CD</code>. "
         "Pages stay white unless ‘Dark pages’ is switched on. All pairs meet 4.5:1.</p>")

B.append("<h2>2.2 Typography</h2>")
B.append("<p><b>Interface:</b> Inter (variable, 400–700). <b>Documents:</b> Source Serif 4, Inter, Lora, IBM Plex Mono and the system fonts already offered, plus Carlito/Caladea as metric-compatible stand-ins for Calibri/Cambria in .docx imports.</p>")
B.append(table(["Style", "Font / weight", "Size / line", "Use"], [
    ["display", "Inter Display 700", "28 / 34", "Empty states, onboarding"], ["title", "Inter 650", "18 / 24", "Dialog and page titles"],
    ["heading", "Inter 600", "14 / 20", "Panel titles, section labels"], ["body", "Inter 400", "14 / 20", "Interface text"],
    ["small", "Inter 400", "12.5 / 18", "Meta, hints, table cells"], ["micro", "Inter 600, +2% tracking", "11 / 14", "Chips, badges, keyboard hints"],
    ["doc-body", "Source Serif 4 400", "11 pt / 1.5", "Default ‘Normal’ style in new documents"],
    ["doc-h1…h3", "Inter 700/650/650", "20 / 16 / 13 pt", "Default heading styles in new documents"]], ["16%", "28%", "18%", "38%"]))

B.append("<h2>2.3 Spacing, radius, elevation</h2>")
B.append(table(["Token", "Value", "Use"], [
    ["space-1 … space-8", "4, 8, 12, 16, 20, 24, 32, 48 px", "4-px grid for all padding and gaps"],
    ["radius-sm / md / lg", "6 / 8 / 12 px", "Inputs and chips / buttons and cards / dialogs and panels"],
    ["shadow-page", "0 1px 3px rgba(0,0,0,.08), 0 8px 24px rgba(0,0,0,.06)", "Document pages on the canvas"],
    ["shadow-pop", "0 8px 28px rgba(16,24,20,.16)", "Menus, popovers, command palette"],
    ["z-index", "toolbar 20 · panel 30 · popover 40 · dialog 50 · toast 60", "Fixed stacking order"]], ["24%", "38%", "38%"]))

# components
B.append("<h2>2.4 Components</h2>")
btn = lambda bg, fg, bd, t: f"<span style='display:inline-block;padding:5px 12px;border-radius:8px;background:{bg};color:{fg};border:1px solid {bd};font-weight:600;font-size:9pt;margin-right:6px'>{t}</span>"
B.append("<div class='card' style='margin-bottom:8pt'>" + btn(C['leaf'], '#fff', C['leaf'], 'Share') + btn('#fff', C['ink'], C['line'], 'Cancel')
         + btn('transparent', C['ink2'], 'transparent', 'Ghost') + btn(C['ai'], '#fff', C['ai'], '✦ Ask Claude') + btn(C['red'], '#fff', C['red'], 'Delete forever')
         + "<span style='display:inline-block;padding:2px 8px;border-radius:10px;background:" + C['amber100'] + ";color:" + C['amber'] + ";font-size:8pt;font-weight:700'>Suggesting ✕</span></div>")
B.append(table(["Component", "Variants", "Rules"], [
    ["Button", "primary · secondary · ghost · ai · danger; sizes sm 28 / md 32 / lg 40 px", "One primary per view. Icon-only buttons need a tooltip with shortcut. Danger only for irreversible actions."],
    ["Input", "text, search, select, number with stepper (font size, spacing)", "Label above; error text below in danger colour; never placeholder-only labels."],
    ["Toolbar button", "toggle, split (button + menu), colour picker", "32 px square; pressed state uses carmine-100 fill; group dividers between groups."],
    ["Chip", "mode, style, status, AI", "Mode chips (Suggesting, Focus, Show marks) always have ✕; style chips open the Format Inspector."],
    ["Menu / popover", "context menu, dropdown, slash menu", "Keyboard navigable; type-ahead filter; shows shortcut on the right."],
    ["Command palette", "global (Ctrl+K)", "Fuzzy search over commands, documents and help; recent commands first; Enter runs."],
    ["Dialog", "sm 400 / md 560 / lg 800 px", "Esc closes; focus trapped; primary on the right."],
    ["Side panel", "Comments, Review, Ask Folium, Inspector, Outline, History", "360 px, resizable 300–520; one open at a time on the right, outline on the left."],
    ["Toast", "info, success, undo, error", "Bottom-centre; 5 s; undo toasts carry an Undo button and pause on hover."],
    ["Card", "document card, template card", "Thumbnail of first page, title, owner avatar, modified time; whole card clickable."],
    ["Avatar / presence", "user, collaborator cursor", "Initials on a colour from an 8-colour presence set; cursor label fades after 2 s idle."],
    ["Empty state", "trash, search, starred", "Illustration-free: one line of text, one action."]], ["17%", "33%", "50%"]))

B.append("<h2>2.5 Icons</h2><p>Lucide icons (already in the codebase), 1.75 px stroke, 16 px in toolbars and 20 px in navigation. AI actions use the four-point ‘✦’ spark only; "
         "no other icon may use the mint colour. Every icon button has an <code>aria-label</code> and tooltip.</p>")
B.append("<h2>2.6 Layout</h2>")
# editor wireframe
W = 720
wf = [f'<svg viewBox="0 0 {W} 420" width="{W}" xmlns="http://www.w3.org/2000/svg" font-family="Inter">',
      f'<rect x="0" y="0" width="{W}" height="420" rx="10" fill="{C["canvas"]}" stroke="{C["line"]}"/>',
      f'<rect x="0" y="0" width="{W}" height="40" rx="10" fill="#fff" stroke="{C["line"]}"/>',
      f'<image x="13" y="9" width="18" height="22" href="data:image/png;base64,{LOGO_B64}"/>',
      f'<text x="42" y="25" font-size="11" font-weight="650" fill="{C["ink"]}">Q4 Proposal — Acme</text>',
      f'<text x="170" y="25" font-size="9" fill="{C["ink3"]}">Saved</text>',
      f'<circle cx="540" cy="20" r="9" fill="#E8A33D"/><circle cx="556" cy="20" r="9" fill="#4C8BD6"/>',
      f'<rect x="575" y="10" width="62" height="20" rx="6" fill="{C["ai"]}"/><text x="606" y="24" font-size="9" fill="#fff" text-anchor="middle" font-weight="600">✦ Ask</text>',
      f'<rect x="645" y="10" width="62" height="20" rx="6" fill="{C["leaf"]}"/><text x="676" y="24" font-size="9" fill="#fff" text-anchor="middle" font-weight="600">Share</text>',
      f'<rect x="0" y="40" width="{W}" height="34" fill="#fff" stroke="{C["line"]}"/>']
tb = ["Normal ▾", "Inter ▾", "11 ▾", "B", "I", "U", "A", "⁝≡", "1≡", "⇤⇥", "🔗", "▦", "🖼", "⋯"]
x = 14
for t in tb:
    w = 50 if "▾" in t else 24
    wf.append(f'<rect x="{x}" y="46" width="{w}" height="22" rx="5" fill="{C["leaf50"]}"/><text x="{x+w/2}" y="61" font-size="9" text-anchor="middle" fill="{C["ink2"]}">{t}</text>')
    x += w + 6
wf.append(f'<text x="{x+10}" y="61" font-size="8.5" fill="{C["ink3"]}">Ctrl+K  Search commands…</text>')
wf.append(f'<rect x="10" y="84" width="130" height="300" rx="8" fill="#fff" stroke="{C["line"]}"/><text x="20" y="102" font-size="9" font-weight="650" fill="{C["ink"]}">Outline</text>')
for i, t in enumerate(["1 Summary", "2 Scope", "  2.1 Phases", "3 Pricing", "4 Terms"]):
    wf.append(f'<text x="20" y="{122+i*16}" font-size="8.5" fill="{C["ink2"]}">{t}</text>')
wf.append(f'<rect x="170" y="88" width="310" height="300" fill="#fff" stroke="{C["line"]}"/>')
wf.append(f'<text x="190" y="104" font-size="7" fill="{C["ink3"]}">HEADER · Acme Ltd — Confidential</text>')
wf.append(f'<text x="190" y="132" font-size="15" font-weight="700" fill="{C["ink"]}">1 Summary</text>')
for i in range(7):
    wf.append(f'<rect x="190" y="{146+i*12}" width="{270 - (i%3)*30}" height="5" rx="2" fill="#D8DEDA"/>')
wf.append(f'<rect x="230" y="160" width="150" height="7" fill="{C["ai100"]}"/><line x1="230" y1="168" x2="380" y2="168" stroke="{C["ai"]}" stroke-width="1.5" stroke-dasharray="3 2"/>')
wf.append(f'<rect x="190" y="240" width="130" height="80" rx="3" fill="{C["leaf100"]}"/><text x="255" y="284" font-size="8" text-anchor="middle" fill="{C["leaf600"]}">Image · float left 📌</text>')
for i in range(5):
    wf.append(f'<rect x="330" y="{244+i*12}" width="130" height="5" rx="2" fill="#D8DEDA"/>')
wf.append(f'<text x="325" y="380" font-size="7" text-anchor="middle" fill="{C["ink3"]}">Page 1 of 9</text>')
wf.append(f'<rect x="500" y="84" width="210" height="300" rx="8" fill="#fff" stroke="{C["ai"]}"/><rect x="500" y="84" width="210" height="26" rx="8" fill="{C["ai100"]}"/>')
wf.append(f'<text x="512" y="101" font-size="9" font-weight="650" fill="{C["ai"]}">✦ Ask Folium</text>')
wf.append(f'<rect x="512" y="122" width="186" height="34" rx="6" fill="{C["canvas"]}"/><text x="520" y="137" font-size="8" fill="{C["ink2"]}">Make the summary shorter</text><text x="520" y="149" font-size="8" fill="{C["ink2"]}">and more confident.</text>')
wf.append(f'<rect x="512" y="164" width="186" height="80" rx="6" fill="#fff" stroke="{C["line"]}"/>')
for i in range(4):
    wf.append(f'<rect x="520" y="{174+i*11}" width="{160-(i%2)*30}" height="5" rx="2" fill="#D8DEDA"/>')
wf.append(f'<rect x="520" y="222" width="56" height="16" rx="4" fill="{C["ai"]}"/><text x="548" y="233" font-size="7.5" fill="#fff" text-anchor="middle">Suggest edit</text>')
wf.append(f'<rect x="582" y="222" width="40" height="16" rx="4" fill="#fff" stroke="{C["line"]}"/><text x="602" y="233" font-size="7.5" text-anchor="middle" fill="{C["ink2"]}">Insert</text>')
wf.append(f'<rect x="512" y="352" width="186" height="22" rx="6" fill="#fff" stroke="{C["line"]}"/><text x="520" y="366" font-size="8" fill="{C["ink3"]}">Ask about this document…</text>')
wf.append(f'<rect x="0" y="394" width="{W}" height="26" fill="#fff" stroke="{C["line"]}"/>')
wf.append(f'<text x="14" y="411" font-size="8.5" fill="{C["ink2"]}">Page 1 of 9 · 2,341 words · English (UK)</text>')
wf.append(f'<rect x="240" y="400" width="80" height="15" rx="7" fill="{C["amber100"]}"/><text x="280" y="411" font-size="8" text-anchor="middle" fill="{C["amber"]}" font-weight="700">Suggesting ✕</text>')
wf.append(f'<text x="700" y="411" font-size="8.5" text-anchor="end" fill="{C["ink2"]}">Page view ▾   100% ▾</text></svg>')
B.append(figure("".join(wf), "Figure 1. Editor layout (E1): top bar, toolbar, outline, page canvas, right panel (Ask Folium), status bar with mode chip."))
B.append(table(["Region", "Size", "Behaviour"], [
    ["Top bar", "48 px", "Title (rename inline), save state, presence avatars, Ask, Share, account menu"],
    ["Toolbar", "40 px", "Single row; overflow ‘⋯’ on narrow widths; contextual groups for table/image/AI selection"],
    ["Left rail", "220 px (collapsible)", "Outline / navigation; Ctrl+\\ toggles"],
    ["Canvas", "fills", "Pages centred, 24 px gap between pages; zoom 50–200%"],
    ["Right panel", "360 px", "One panel at a time; remembers the last panel per user"],
    ["Status bar", "28 px", "Page x of y, words, language, mode chips, view and zoom"]], ["18%", "22%", "60%"]))

B.append("<h2>2.7 Grid and breakpoints</h2>")
B.append(table(["Name", "Width", "Columns / gutter", "App shell"], [
    ["xs", "&lt; 640 px", "4 / 16 px", "Read, comment, light edit; toolbar becomes a bottom sheet"],
    ["sm", "640–1023", "8 / 16 px", "Panels open as full-height overlays"], ["md", "1024–1279", "12 / 24 px", "Left rail collapsed by default"],
    ["lg", "1280–1535", "12 / 24 px", "Full layout"], ["xl", "≥ 1536", "12 / 32 px", "Full layout; two-page spread option"]], ["10%", "18%", "22%", "50%"]))

# 3 integrations
B.append("<h1 class='newpage'>3 Services and integrations</h1>")
B.append(table(["Service", "Used for", "Client library", "Notes"], [
    ["Folium API (FastAPI)", "Documents, folders, sharing, comments, versions, AI, import/export", "<code>fetch</code> via <code>lib/api</code> + TanStack Query", "Bearer JWT from Supabase session"],
    ["Supabase Auth", "Sign up, sign in, reset, Google OAuth", "<code>@supabase/ssr</code>", "OAuth behind <code>NEXT_PUBLIC_ENABLE_OAUTH</code>"],
    ["Supabase Storage", "Images, attachments, export files", "Signed URLs from API", "Never public buckets"],
    ["y-sweet", "Live collaboration and presence", "<code>@y-sweet/react</code>, Yjs", "Optional; falls back to autosave"],
    ["Claude API", "All AI features", "Through Folium API only (SSE)", "No key or direct call from the browser"]], ["20%", "30%", "26%", "24%"]))
B.append("<h3>3.1 AI streaming contract</h3><p>The browser posts to the Folium API and reads a Server-Sent Events stream. The API calls Claude and forwards text deltas.</p>")
B.append("<pre>POST /api/v1/documents/{id}/ai/rewrite\n{ \"selection\": {\"from\": 120, \"to\": 388}, \"instruction\": \"shorter\", \"tone\": null }\n\n"
         "event: delta     data: {\"text\": \"Folium helps teams …\"}\n"
         "event: delta     data: {\"text\": \" write together.\"}\n"
         "event: done      data: {\"request_id\": \"air_9f2…\", \"usage\": {\"input\": 812, \"output\": 96}, \"remaining_today\": 37}\n"
         "event: error     data: {\"code\": \"limit_reached\", \"resets_at\": \"2026-12-03T00:00:00Z\"}</pre>")
B.append(table(["Field", "Direction", "Meaning"], [
    ["selection", "request", "ProseMirror positions; the API reads the text from the stored document, not from the client"],
    ["instruction", "request", "shorter · longer · clearer · fix_grammar · tone · custom"],
    ["delta.text", "response", "Append to preview; never to the document"],
    ["done.request_id", "response", "Sent back with accept/reject for quality logging"],
    ["error.code", "response", "limit_reached · too_long · ai_disabled · upstream_error"]], ["22%", "14%", "64%"]))
B.append("<h3>3.2 Intentional exclusions</h3>" + ul([
    "No analytics SDK that records keystrokes or document content; product analytics use event names only.",
    "No third-party AI calls from the browser; no browser extension dependencies.",
    "No Google Fonts at runtime in production; fonts are self-hosted via <code>next/font</code>."]))

# 4 UX guidelines
B.append("<h1 class='newpage'>4 UI and UX guidelines</h1>")
B.append("<h2>4.1 Navigation</h2>" + ul([
    "Home sidebar: Home, All documents (folders), Starred, Shared with me, Templates, Trash; New document is the single primary button.",
    "Inside a document the sidebar is replaced by the outline; the Folium logo returns home.",
    "Ctrl+K works everywhere: commands, documents, settings, help.",
    "Browser back closes panels and dialogs before leaving the document."]))
B.append("<h2>4.2 Editor interactions</h2>")
B.append(table(["Interaction", "Behaviour"], [
    ["Selecting text", "A floating bar appears above the selection after 300 ms: Bold, Italic, Link, Comment, Suggest, ✦ AI."],
    ["Slash menu", "‘/’ on an empty line or after a space: blocks, inserts, AI ‘Draft…’."],
    ["Styles", "Style dropdown shows live previews; right-click a style → ‘Update to match selection’."],
    ["Format Inspector", "Ctrl+Shift+I or click a style chip: shows style, then each override, each with Reset."],
    ["Images", "Drop or paste; placement bar: In line · Wide · Float left · Float right · Pin to page; drag shows snap guides and a pin icon on the anchor paragraph."],
    ["Lists", "Numbered lists show a ‘Continue from 4’ / ‘Restart at 1’ chip when the cursor is in the first item."],
    ["Autoformat", "First time any rule fires: toast ‘Changed to a bulleted list · Undo · Turn off’."],
    ["Suggest mode", "Ctrl+Shift+E toggles; inserted text underlined green, deleted struck red, author colour bar in margin."],
    ["Page view", "Default for documents with a page size; ‘Continuous’ for drafts; zoom with Ctrl +/−."],
    ["Headers/footers", "Double-click the header area; ‘Different first page’ and ‘Page number’ controls appear in the context bar."],
    ["Focus mode", "F11-style toggle hides chrome; status chip ‘Focus ✕’ remains."]], ["22%", "78%"]))
B.append("<h2>4.3 AI interface</h2>")
B.append(table(["Surface", "Spec"], [
    ["AI button in selection bar", "Opens a menu: Improve, Shorter, Longer, Fix grammar, Change tone ▸, Custom… Results stream into a mint preview card under the selection."],
    ["Preview card", "Shows the result with word diff; actions: Replace (as suggestion when others are editing), Insert below, Try again, Stop, Discard."],
    ["Ask Folium panel", "Chat with suggested prompts; each answer lists the paragraphs it used (click to scroll); edit proposals appear as ‘Suggest edit’ buttons."],
    ["Draft with AI", "On a new document: prompt box + ‘Use outline’ toggle; output streams into the page with a mint left border until accepted."],
    ["Proofread", "Runs over the document; results become suggestions authored by ‘Claude’ with the mint author colour."],
    ["Limits", "Panel footer shows ‘37 AI actions left today’; at zero, buttons disable with the reset time in the tooltip."],
    ["Off switch", "If AI is off for the user or document, AI controls are hidden, not disabled."]], ["24%", "76%"]))
B.append("<h2>4.4 Feedback and states</h2>" + table(["State", "Pattern"], [
    ["Saving", "Status text: ‘Saving…’ → ‘Saved’; ‘Offline: changes kept on this device’ in warning colour."],
    ["Loading", "Skeleton pages for documents, skeleton cards for lists; no spinners longer than 300 ms without text."],
    ["Errors", "Inline under the field; page-level errors as a banner with a Retry; never lose typed content."],
    ["Destructive", "Move to trash is instant with Undo toast; ‘Delete forever’ needs a confirm dialog."],
    ["Long tasks", "Import/export show progress in a toast with Cancel."]], ["20%", "80%"]))
B.append("<h2>4.5 Motion</h2><p>120 ms for hover and press, 180 ms ease-out for menus and panels, 240 ms for dialogs. No motion on typing. "
         "<code>prefers-reduced-motion</code> removes transforms and keeps fades under 100 ms.</p>")
B.append("<h2>4.6 Accessibility (WCAG 2.2 AA)</h2>" + ul([
    "Contrast 4.5:1 text, 3:1 large text and UI boundaries; focus ring 2 px carmine-500 (as in the code today) with 2 px offset.",
    "Toolbar uses the ARIA toolbar pattern (arrow keys inside, Tab between groups); menus use menu/menuitem roles.",
    "Editor exposes headings and lists to screen readers; suggestions announced as ‘inserted by …’ / ‘deleted by …’.",
    "AI stream: polite live region announces ‘Claude is writing’ and ‘Suggestion ready’; not every token.",
    "Targets at least 24×24 px; dialogs trap focus; all shortcuts listed in the Shortcuts dialog (S4)."]))

# 5 responsive
B.append("<h1 class='newpage'>5 Responsive design</h1>")
B.append(table(["Component", "xs / sm (phone, small tablet)", "md+ (laptop, desktop)"], [
    ["Home", "Single column list; bottom ‘New’ button", "Sidebar + card grid"],
    ["Toolbar", "Collapsed to a bottom formatting sheet; most-used 6 controls visible", "Full single row"],
    ["Pages", "Fit to width, page view optional", "Centred at 100%"],
    ["Right panels", "Full-screen sheet with back button", "Docked 360 px"],
    ["Command palette", "Full-screen", "Centred 640 px"],
    ["Selection bar", "Native selection + compact bar above keyboard", "Floating bar"]], ["22%", "39%", "39%"]))

B.append("<h2>6 Implementation notes</h2><h3>6.1 Performance</h3>" + ul([
    "Pagination: measure block heights in a hidden layer with ResizeObserver, insert page-break decorations; re-measure only changed blocks.",
    "Virtualise off-screen pages in documents over 30 pages (keep ProseMirror DOM, hide paint with <code>content-visibility: auto</code>).",
    "Code-split heavy panels (History diff, Export, AI) with <code>next/dynamic</code>.",
    "Budgets: JS for editor route &lt; 350 KB gzip; LCP &lt; 2.0 s; typing INP &lt; 50 ms."]))
B.append("<h3>6.2 State management</h3>" + table(["State", "Where"], [
    ["Server data (documents, shares, comments, versions)", "TanStack Query with keys per resource"],
    ["Document content", "TipTap editor + Yjs doc when collaborative; autosave hook otherwise"],
    ["UI (open panel, view, zoom)", "Zustand store, persisted per user in localStorage (try/catch)"],
    ["Preferences (theme, autoformat rules, AI on/off)", "API <code>/users/me/preferences</code>, cached by Query"],
    ["AI streams", "Local component state; never written into the document until accepted"]], ["44%", "56%"]))
B.append("<h3>6.3 Code structure</h3><pre>frontend/src/\n  components/ui/        design-system primitives (Button, Chip, Dialog…)\n  components/editor/    toolbar, panels, dialogs (existing) + PageView, Inspector, ReviewPanel\n"
         "  components/ai/        AskPanel, AiMenu, PreviewCard, DraftBox\n  lib/editor/           TipTap extensions (+ pagination, suggestions, footnotes, styles)\n  lib/ai/               SSE client, prompt presets\n  app/(app)/            routes: dashboard, documents/[id], templates, settings</pre>")

# 7 visual references
B.append("<h2>7 Visual references and image prompts</h2>")
B.append("<p>Use these prompts to generate mood boards (not product art) and as a brief for any designer.</p>")
B.append(table(["Screen", "Prompt"], [
    ["Editor (light)", "“Calm web document editor, white A4 page centred on warm light-grey canvas, single slim toolbar, carmine-red accent, soft mint AI side panel, Inter font, lots of whitespace, flat, no gradients.”"],
    ["Editor (dark)", "“Same editor in dark mode, warm charcoal chrome, white page, soft shadows, muted icons.”"],
    ["Home", "“Document dashboard with sidebar, ‘Continue where you left off’ row with page thumbnails, template strip, minimalist.”"],
    ["AI preview", "“Text selection with a mint-bordered suggestion card below, showing word-level diff, Replace and Insert buttons.”"]], ["18%", "82%"]))

B.append("<h2>8 Appendix: test matrix</h2>")
B.append(table(["Device / browser", "Versions", "Level"], [
    ["Chrome (Windows, macOS)", "Latest 2", "Full"], ["Edge (Windows)", "Latest 2", "Full"], ["Safari (macOS)", "Latest 2", "Full"],
    ["Firefox", "Latest 2", "Full"], ["iPad Safari", "Latest", "Read, comment, light edit"], ["Android Chrome / iOS Safari", "Latest", "Read and comment"],
    ["Screen readers", "NVDA + Chrome, VoiceOver + Safari", "Core flows: sign in, edit, comment, share, AI rewrite"]], ["40%", "30%", "30%"]))
B.append("<h2>9 Sign-off</h2>")
B.append(table(["Role", "Name", "Date", "Signature"], [["Product &amp; design owner", "Muhammad Ahmad Malik", "", ""], ["Engineering", "Muhammad Ahmad Malik", "", ""], ["Reviewer", "Claude (AI pair)", "", "n/a"]], ["30%", "30%", "20%", "20%"]))

write("fe", "Folium Frontend Specification", "".join(B))
