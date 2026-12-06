import { describe, expect, it } from "vitest";

import { isFullRange, isWellFormedCustomRange, resolvePrintRange } from "./printRange";

describe("isWellFormedCustomRange", () => {
  it("accepts a plain ascending range", () => {
    expect(isWellFormedCustomRange(1, 9)).toBe(true);
    expect(isWellFormedCustomRange(3, 3)).toBe(true);
  });

  it("rejects a reversed range", () => {
    expect(isWellFormedCustomRange(5, 2)).toBe(false);
  });

  it("rejects zero, negative and non-integer bounds", () => {
    expect(isWellFormedCustomRange(0, 3)).toBe(false);
    expect(isWellFormedCustomRange(-1, 3)).toBe(false);
    expect(isWellFormedCustomRange(1.5, 3)).toBe(false);
  });
});

describe("resolvePrintRange", () => {
  it("resolves \"all\" to every page", () => {
    expect(resolvePrintRange({ mode: "all", from: 1, to: 1 }, 9, 3)).toEqual({ from: 1, to: 9 });
  });

  it("resolves \"current\" to the caret's page", () => {
    expect(resolvePrintRange({ mode: "current", from: 1, to: 1 }, 9, 4)).toEqual({ from: 4, to: 4 });
  });

  it("clamps \"current\" into bounds if the caret's page is stale", () => {
    expect(resolvePrintRange({ mode: "current", from: 1, to: 1 }, 9, 50)).toEqual({ from: 9, to: 9 });
    expect(resolvePrintRange({ mode: "current", from: 1, to: 1 }, 9, 0)).toEqual({ from: 1, to: 1 });
  });

  it("resolves a well-formed custom range inside the document", () => {
    expect(resolvePrintRange({ mode: "custom", from: 2, to: 5 }, 9, 1)).toEqual({ from: 2, to: 5 });
  });

  it("rejects a custom range reaching past the last page", () => {
    expect(resolvePrintRange({ mode: "custom", from: 2, to: 50 }, 9, 1)).toBeNull();
  });

  it("rejects a reversed custom range", () => {
    expect(resolvePrintRange({ mode: "custom", from: 5, to: 2 }, 9, 1)).toBeNull();
  });

  it("rejects every mode when there are no pages", () => {
    expect(resolvePrintRange({ mode: "all", from: 1, to: 1 }, 0, 1)).toBeNull();
    expect(resolvePrintRange({ mode: "current", from: 1, to: 1 }, 0, 1)).toBeNull();
    expect(resolvePrintRange({ mode: "custom", from: 1, to: 1 }, 0, 1)).toBeNull();
  });
});

describe("isFullRange", () => {
  it("is true for a span covering the whole document", () => {
    expect(isFullRange({ from: 1, to: 9 }, 9)).toBe(true);
  });

  it("is false for any narrower span", () => {
    expect(isFullRange({ from: 1, to: 8 }, 9)).toBe(false);
    expect(isFullRange({ from: 2, to: 9 }, 9)).toBe(false);
    expect(isFullRange({ from: 4, to: 4 }, 9)).toBe(false);
  });
});
