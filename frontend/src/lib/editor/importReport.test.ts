import { beforeEach, describe, expect, it } from "vitest";

import { stashImportReport, takeImportReport } from "./importReport";
import type { ImportReport } from "@/lib/api/types";

const REPORT: ImportReport = {
  source_filename: "Q4 Proposal",
  issues: [{ feature: "footnotes", label: "Footnotes", count: 2, detail: "Kept as bracketed text." }],
};

describe("importReport", () => {
  beforeEach(() => sessionStorage.clear());

  it("hands a stashed report back once", () => {
    stashImportReport("doc-1", REPORT);

    expect(takeImportReport("doc-1")).toEqual(REPORT);
    expect(takeImportReport("doc-1")).toBeNull();
  });

  it("keeps reports for different documents apart", () => {
    const other: ImportReport = { source_filename: "Other.docx", issues: [] };
    stashImportReport("doc-1", REPORT);
    stashImportReport("doc-2", other);

    expect(takeImportReport("doc-2")).toEqual(other);
    expect(takeImportReport("doc-1")).toEqual(REPORT);
  });

  it("returns null when nothing was ever stashed", () => {
    expect(takeImportReport("doc-never-imported")).toBeNull();
  });
});
