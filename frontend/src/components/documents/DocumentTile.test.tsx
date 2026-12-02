import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DocumentSummary } from "@/lib/api/types";

import { DocumentTile, editedAgo, splitForHome } from "./DocumentTile";

const NOW = new Date("2026-12-02T12:00:00Z").getTime();

function doc(id: string, minutesAgo: number): DocumentSummary {
  return {
    id,
    title: `Doc ${id}`,
    updated_at: new Date(NOW - minutesAgo * 60_000).toISOString(),
  } as DocumentSummary;
}

describe("editedAgo", () => {
  it.each([
    [0, "Edited just now"],
    [5, "Edited 5 min ago"],
    [180, "Edited 3 h ago"],
    [60 * 24, "Edited yesterday"],
    [60 * 24 * 3, "Edited 3 days ago"],
  ])("%i minutes ago reads %s", (minutes, words) => {
    expect(editedAgo(new Date(NOW - minutes * 60_000).toISOString(), NOW)).toBe(words);
  });
});

describe("splitForHome", () => {
  const fifty = Array.from({ length: 50 }, (_, i) => doc(String(i), (i * 37) % 50));

  it("puts the newest four in cards, newest first", () => {
    const { cards } = splitForHome(fifty, false, 4);
    const times = cards.map((d) => new Date(d.updated_at).getTime());
    expect(cards).toHaveLength(4);
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    const newestOverall = Math.max(...fifty.map((d) => new Date(d.updated_at).getTime()));
    expect(times[0]).toBe(newestOverall);
  });

  it("shows every document exactly once", () => {
    const { cards, rest } = splitForHome(fifty, false, 4);
    const ids = [...cards, ...rest].map((d) => d.id);
    expect(ids).toHaveLength(50);
    expect(new Set(ids).size).toBe(50);
  });

  it("is a plain list inside a folder", () => {
    const { cards, rest } = splitForHome(fifty, true, 4);
    expect(cards).toEqual([]);
    expect(rest).toBe(fifty);
  });
});

describe("DocumentTile", () => {
  it("opens the document from the whole card, with its actions outside the link", () => {
    render(
      <ul>
        <DocumentTile document={doc("a", 5)} action={<button type="button">Star</button>} />
      </ul>,
    );
    const link = screen.getByRole("link", { name: "Doc a" });
    expect(link).toHaveAttribute("href", "/documents/a");
    expect(link).not.toContainElement(screen.getByRole("button", { name: "Star" }));
  });
});
