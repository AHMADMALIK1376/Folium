import { describe, expect, it } from "vitest";

import { paginationFixture } from "./paginationFixture";

describe("paginationFixture", () => {
  it("is the same document every time, so benchmark runs compare", () => {
    expect(paginationFixture(10)).toEqual(paginationFixture(10));
  });

  it("is sized by page count, at roughly 520 words a page", () => {
    const words = (pages: number) =>
      JSON.stringify(paginationFixture(pages))
        .match(/"text":"([^"]*)"/g)!
        .join(" ")
        .split(/\s+/).length;
    expect(words(100)).toBeGreaterThan(100 * 520);
    expect(words(100)).toBeLessThan(100 * 520 * 1.2);
  });

  it("has every block the paginator has to handle", () => {
    const types = new Set(paginationFixture(100).content!.map((n) => n.type));
    for (const t of ["heading", "paragraph", "bulletList", "orderedList", "blockquote", "table", "codeBlock"]) {
      expect(types).toContain(t);
    }
  });
});
