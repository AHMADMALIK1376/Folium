# Spike #53: pagination by measuring and decorating

**Verdict: GO, with conditions.** Measure-and-decorate gives real pages on screen, and the PDF breaks exactly where the screen does. Ordinary keystrokes cost nothing extra. The keystrokes that add or remove a line still cost too much. M2.2 has to fix that before pagination is switched on for everyone (see "Conditions").

## What was built

- `frontend/src/lib/editor/pagination.ts`: a TipTap extension. After an edit it measures the laid-out document and places a widget decoration wherever a page ends. The widget is a spacer as tall as the rest of the page, plus the bottom margin, the gap between sheets and the next page's top margin, and it paints the gap in the canvas colour. **The document itself is never changed**, so saving, collaboration, history and export are unaffected.
  - **Where pages break.** Breaks fall between leaf blocks. A paragraph that crosses a page end is split at a line, as Word does.
  - **Layout rules, matching Word's defaults:** widow and orphan control (2 lines), keep-heading-with-next, and a block's top margin is kept at the top of a new page.
  - **Lists stay whole across a break.** A break goes before a list, not inside its first item, so a bullet never lands on the page above its text.
  - **Measurement.** Layout is read once per frame and converted to "natural" coordinates (where the content would sit with no breaks) by subtracting the heights of the widgets above it. This needs one pass to place the breaks and one to confirm them.
  - **Cheaper measuring while typing.** If the document is the same height as before, the measurement is skipped. If it changed, measuring stops one page below the viewport. Either way, a full pass runs 300 ms after typing pauses.
  - **Print.** Each widget collapses to nothing and forces a page break, and Chrome's keep-together rules are switched off for a paginated sheet. The PDF therefore follows the screen and doesn't make its own choices.
- `frontend/src/lib/editor/paginationFixture.ts`: a deterministic long document. It has headings, short paragraphs, and paragraphs longer than a page, plus lists, quotes, tables and code blocks.
- `/spike/pagination`: a harness page, development only (404 in production unless `FOLIUM_DESIGN_PAGE=1`).
- `frontend/scripts/pagination-bench.mjs` (`npm run bench:pagination`): loads the 100-page fixture and types 266 keys in the middle of it, with and without pagination. It also prints the paginated page to PDF and checks every printed page against the screen.

**Not wired into the editor.** Nothing in the product changes in this spike.

## Results

Machine: a 2-vCPU cloud container running headless Chrome with software rendering. This machine is slow: **even without pagination, 56–68% of keystrokes take longer than 16 ms here.** Compare the columns rather than reading the numbers as absolute.

The fixture came out at 141 A4 pages (100 pages' worth of words plus headings, tables and spacing).

| | No pagination | Paginated, block breaks only | Paginated, line splitting |
|---|---|---|---|
| Keys over 16 ms (key to paint) | 56–68% | 58–71% | 47–58% |
| Key latency p95 | 24 ms | 40 ms | 56–72 ms |
| Measure, when it runs (median / p95) | n/a | 3 / 10 ms | 6 / 15–19 ms |
| Measures during 266 keys | n/a | 14 | 15 |

Opening the document: first measure ~20 ms, settled after two passes.

| Print (A4, Normal margins) | Result |
|---|---|
| Pages on screen | 141 |
| Pages in the PDF | 141 |
| PDF pages that start where the screen page starts | **140 / 140** |
| Lines the screen fitted that print could not | **0** |

Before the last fix, the PDF ran to 145 pages and 7 lines overflowed. The cause was a paragraph taller than a page, which the extension moved but didn't split. It's fixed now.

## Against the rules in the issue

- **Breaks match the PDF within ±1 line: met.** The match is exact (0 lines), because print follows the screen's breaks and makes no decisions of its own. Without the forced breaks, Chrome's own print layout lands somewhere quite different: 166 pages instead of 141, because of its keep-together rules. So forcing the breaks is necessary, not optional.
- **Typing under 16 ms per key: met for ordinary keys, not yet for keys that change the line count.**
  - About 95% of keystrokes don't change the document's height. They skip measuring entirely and cost the same as with no pagination (the overhead is within noise).
  - The other ~5% add or remove a line: wrapping, Enter, Backspace across lines. Each moves every break below it, and costs about +30–50 ms at p95 on this machine.
  - This container can't show whether a real laptop meets 16 ms. The baseline here already misses it.

## Conditions for M2.2 (making it real)

1. **Make line changes cheap.**
   - Measure from the page being edited, not from the top of the document.
   - Give each widget a stable key and change its height in place, instead of rebuilding the DOM node each time a height changes. Rebuilding is most of the 4–50 ms dispatch cost.
   - Re-run the benchmark on a real laptop in Chrome and Safari. The target is p95 under 16 ms.
2. **Test the caret and selection across a break.**
   - Arrow keys, Shift-select, double-click and drag across an inline break widget.
   - Find & replace scrolling, and comment and suggestion highlights that span a break.
3. **Handle tables and images taller than a page.** For now a table moves to the next page whole and may still overflow it. M2.2 needs row-level splitting with a repeated header row.
4. **Collaboration.** Breaks are local decorations, so each person computes their own. Check that a remote edit above the viewport doesn't make the page jump.
5. **Fallback if (1) fails on real hardware:** the read-only page view. Pages are drawn only in a Print layout or Reading view, and editing stays in the continuous sheet.

Not attempted in this spike: page numbers, headers and footers, mirrored margins, section breaks, and Safari.
