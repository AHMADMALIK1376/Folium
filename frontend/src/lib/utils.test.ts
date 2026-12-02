import { describe, expect, it } from "vitest";

import { cn, TYPE_SCALE } from "@/lib/utils";

describe("cn", () => {
  it.each(TYPE_SCALE)("keeps text-%s beside a text colour", (size) => {
    expect(cn(`text-${size}`, "text-carmine-700")).toBe(`text-${size} text-carmine-700`);
  });

  it("still lets a later size win over an earlier one", () => {
    expect(cn("text-micro", "text-body")).toBe("text-body");
  });
});
