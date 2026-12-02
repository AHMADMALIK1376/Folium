// SPIKE (#53): benchmark for measure-and-decorate pagination.
//
//   node scripts/pagination-bench.mjs [baseUrl] [outDir]
//
// Needs a running build with FOLIUM_DESIGN_PAGE=1 (the harness lives at
// /spike/pagination), Playwright's chromium (or CHROME_PATH), and pdftotext.
// Measures: page count and measure time on load; key-to-paint latency while
// typing on page ~50, with and without pagination; and where page breaks fall
// against Chrome's own print layout, in lines.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const base = process.argv[2] ?? "http://localhost:3100";
const out = process.argv[3] ?? "/tmp/pagination-bench";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ["--no-proxy-server"],
});

const pct = (xs, p) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const norm = (s) => s.replace(/\s+/g, " ").trim();

async function open(query) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(() => {
    window.__events = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (["keydown", "keypress", "keyup", "beforeinput", "input"].includes(e.name)) {
          window.__events.push({ name: e.name, duration: e.duration, processing: e.processingEnd - e.processingStart, id: e.interactionId });
        }
      }
    }).observe({ type: "event", durationThreshold: 16, buffered: true });
  });
  const started = Date.now();
  await page.goto(`${base}/spike/pagination?${query}`);
  await page.waitForSelector(".folium-prose");
  if (!query.includes("paginate=0")) {
    await page.waitForFunction(() => (window.__pagination?.runs.length ?? 0) > 0 && window.__pagination.stats.pages > 1);
    // Let it settle: fonts arriving and a second pass.
    await page.waitForTimeout(1500);
  }
  return { page, loadMs: Date.now() - started };
}

async function typing(page, label) {
  // A paragraph roughly halfway down.
  const target = await page.evaluateHandle(() => {
    const ps = [...document.querySelectorAll(".folium-prose > p")];
    return ps[Math.floor(ps.length / 2)];
  });
  await target.asElement().scrollIntoViewIfNeeded();
  await target.asElement().click();
  await page.keyboard.press("End");
  await page.evaluate(() => {
    window.__events = [];
    if (window.__pagination) {
      window.__pagination.runs = [];
      window.__pagination.dispatches = [];
    }
  });
  const text = "the quick brown fox jumps over the lazy dog and keeps on typing ".repeat(4);
  await page.keyboard.type(text, { delay: 40 });
  // A few Enters too: they move every break below them.
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press("Enter");
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(500);
  const { events, runs, dispatches } = await page.evaluate(() => ({
    events: window.__events,
    runs: window.__pagination?.runs ?? [],
    dispatches: window.__pagination?.dispatches ?? [],
  }));
  // Event Timing reports only events at or over the 16 ms threshold; every
  // key that is missing finished under it.
  const keys = text.length + 10;
  const slow = events.filter((e) => e.name === "keydown");
  return {
    label,
    keys,
    keysOver16ms: slow.length,
    shareOver16ms: +(slow.length / keys).toFixed(3),
    keydownP95ms: slow.length ? pct(slow.map((e) => e.duration), 95) : "<16",
    keydownMaxms: slow.length ? Math.max(...slow.map((e) => e.duration)) : "<16",
    measureRuns: runs.length,
    measureMedianMs: +pct(runs, 50).toFixed(2),
    measureP95Ms: +pct(runs, 95).toFixed(2),
    measureMaxMs: +(runs.length ? Math.max(...runs) : 0).toFixed(2),
    dispatches: dispatches.length,
    dispatchMedianMs: +pct(dispatches, 50).toFixed(2),
    dispatchP95Ms: +pct(dispatches, 95).toFixed(2),
  };
}

function pdfPages(file) {
  const txt = execFileSync("pdftotext", [file, "-"]).toString();
  return txt.split("\f").filter((p, i, a) => i < a.length - 1 || p.trim()).map((p) => p.split("\n").map(norm).filter(Boolean));
}

async function printBreaks() {
  // Our predicted page starts, from the paginated screen.
  const { page } = await open("");
  const predicted = await page.evaluate(() =>
    [...document.querySelectorAll(".folium-page-break")].map((el) => {
      const r = document.createRange();
      r.setStartAfter(el);
      r.setEndAfter(document.querySelector(".folium-prose").lastChild);
      return { page: Number(el.dataset.page), inline: el.classList.contains("folium-page-break-inline"), text: r.toString().replace(/\s+/g, " ").trim().slice(0, 24) };
    }),
  );
  const stats = await page.evaluate(() => window.__pagination.stats);
  await page.pdf({ path: `${out}/forced.pdf`, preferCSSPageSize: true, printBackground: false });
  await page.close();

  // Chrome's own print layout, no pagination at all.
  const native = await open("paginate=0");
  await native.page.pdf({ path: `${out}/native.pdf`, preferCSSPageSize: true, printBackground: false });
  await native.page.close();

  const nativePages = pdfPages(`${out}/native.pdf`);
  const forcedPages = pdfPages(`${out}/forced.pdf`);
  // Printed with our breaks forced, every PDF page should start where the
  // screen said a page starts. A page that does not is overflow: the screen
  // fitted more on the page before it than print could, by that many lines.
  const starts = (line, snippet) => {
    const n = Math.min(18, line.length, snippet.length);
    return n > 0 && line.slice(0, n) === snippet.slice(0, n);
  };
  const overflow = [];
  let next = 0;
  for (let i = 1; i < forcedPages.length; i++) {
    // List markers are text in the PDF and not in the document.
    const first = (forcedPages[i][0] ?? "").replace(/^(\d+\.|[•●◦▪‣-])\s*/, "");
    if (next < predicted.length && starts(first, predicted[next].text)) {
      next += 1;
      continue;
    }
    overflow.push({ afterScreenPage: next + 1, lines: forcedPages[i].length, first: first.slice(0, 30) });
  }
  const overflowLines = overflow.reduce((s, o) => s + o.lines, 0);
  return {
    screenPages: stats.pages,
    forcedPdfPages: forcedPages.length,
    nativePdfPages: nativePages.length,
    pageStartsMatched: `${next}/${predicted.length}`,
    overflowPages: overflow.length,
    overflowLines,
    overflow: overflow.slice(0, 10),
  };
}

const results = {};
{
  const { page, loadMs } = await open("");
  const s = await page.evaluate(() => window.__pagination);
  results.load = { loadMs, pages: s.stats.pages, breaks: s.stats.breaks.length, firstMeasureMs: +s.runs[0].toFixed(1), lastMeasureMs: +s.runs.at(-1).toFixed(1), passes: s.runs.length };
  results.typingPaginated = await typing(page, "paginated, line splitting");
  await page.close();
}
{
  const { page } = await open("split=0");
  results.typingBlockOnly = await typing(page, "paginated, block breaks only");
  await page.close();
}
{
  const { page } = await open("paginate=0");
  results.typingBaseline = await typing(page, "no pagination (baseline)");
  await page.close();
}
if (process.env.BENCH_PRINT !== "0") results.print = await printBreaks();
await browser.close();
writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
