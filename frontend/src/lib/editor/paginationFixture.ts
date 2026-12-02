/** SPIKE (#53): a deterministic long document for the pagination benchmark.
 *  Roughly `pages` A4 pages at Normal margins: headings, paragraphs of mixed
 *  length (some longer than half a page, so lines split), bullet and numbered
 *  lists, quotes, a code block and a table every few pages. */
import type { JSONContent } from "@tiptap/core";

const WORDS = (
  "folium page margin draft review comment version share sheet layout line break " +
  "paragraph heading table export print colour carmine mint editor writer office " +
  "document report chapter section figure note quote summary plan policy budget " +
  "the a of and to in is for on with as by at from that this it be are was were"
).split(" ");

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export function paginationFixture(pages = 100, seed = 53): JSONContent {
  const r = rng(seed);
  const words = (n: number) => {
    const out: string[] = [];
    for (let i = 0; i < n; i++) out.push(WORDS[Math.floor(r() * WORDS.length)]);
    const s = out.join(" ");
    return s[0].toUpperCase() + s.slice(1) + ".";
  };
  const para = (n: number): JSONContent => ({ type: "paragraph", content: [{ type: "text", text: words(n) }] });
  const content: JSONContent[] = [];
  // About 520 words fill an A4 page at Normal margins in the house style.
  const target = pages * 520;
  let total = 0;
  let section = 0;
  while (total < target) {
    section += 1;
    content.push({ type: "heading", attrs: { level: 1 + (section % 3) }, content: [{ type: "text", text: `Section ${section}` }] });
    const roll = r();
    if (roll < 0.1) {
      const n = 3 + Math.floor(r() * 5);
      content.push({
        type: r() < 0.5 ? "bulletList" : "orderedList",
        content: Array.from({ length: n }, () => ({ type: "listItem", content: [para(8 + Math.floor(r() * 30))] })),
      });
      total += n * 25;
    } else if (roll < 0.15) {
      content.push({ type: "blockquote", content: [para(40 + Math.floor(r() * 60))] });
      total += 70;
    } else if (roll < 0.18) {
      content.push({
        type: "table",
        content: Array.from({ length: 6 }, (_, row) => ({
          type: "tableRow",
          content: Array.from({ length: 3 }, () => ({
            type: row === 0 ? "tableHeader" : "tableCell",
            content: [para(3 + Math.floor(r() * 6))],
          })),
        })),
      });
      total += 90;
    } else if (roll < 0.2) {
      content.push({
        type: "codeBlock",
        content: [{ type: "text", text: Array.from({ length: 8 }, (_, i) => `line ${i}: ${words(5)}`).join("\n") }],
      });
      total += 60;
    }
    const paras = 1 + Math.floor(r() * 4);
    for (let i = 0; i < paras; i++) {
      // One in eight is long enough to cross a page boundary on its own.
      const n = r() < 0.125 ? 250 + Math.floor(r() * 300) : 30 + Math.floor(r() * 120);
      content.push(para(n));
      total += n;
    }
  }
  return { type: "doc", content };
}
