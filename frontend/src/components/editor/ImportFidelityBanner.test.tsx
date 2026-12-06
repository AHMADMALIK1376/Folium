import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ImportFidelityBanner } from "./ImportFidelityBanner";
import type { ImportReport } from "@/lib/api/types";

const REPORT: ImportReport = {
  source_filename: "Q4-proposal.docx",
  issues: [
    { feature: "footnotes", label: "Footnotes", count: 3, detail: "Kept as bracketed text at the reference point." },
    { feature: "custom_style", label: "Custom paragraph styles", count: 1, detail: 'Mapped to the closest style, Normal, since "Pull Quote" isn’t one of yours.' },
  ],
};

describe("ImportFidelityBanner", () => {
  it("counts the kinds of things, not the occurrences", () => {
    render(<ImportFidelityBanner report={REPORT} onDismiss={() => {}} />);

    expect(screen.getByRole("status")).toHaveTextContent("2 things couldn't be kept");
    expect(screen.getByRole("status")).toHaveTextContent("Q4-proposal.docx");
  });

  it("says \"thing\", singular, for exactly one issue", () => {
    const single: ImportReport = { source_filename: "notes.docx", issues: [REPORT.issues[0]] };
    render(<ImportFidelityBanner report={single} onDismiss={() => {}} />);

    expect(screen.getByRole("status")).toHaveTextContent("1 thing couldn't be kept");
  });

  it("opens the report on \"See what changed\", listing every issue with its count", async () => {
    render(<ImportFidelityBanner report={REPORT} onDismiss={() => {}} />);

    await userEvent.click(screen.getByRole("button", { name: /see what changed/i }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Footnotes");
    expect(dialog).toHaveTextContent("3");
    expect(dialog).toHaveTextContent("Custom paragraph styles");
    expect(dialog).toHaveTextContent(/kept as bracketed text/i);
  });

  it("does not show a count badge for a single occurrence", async () => {
    const single: ImportReport = {
      source_filename: "notes.docx",
      issues: [{ feature: "custom_style", label: "Custom paragraph styles", count: 1, detail: "x" }],
    };
    render(<ImportFidelityBanner report={single} onDismiss={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /see what changed/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByText("1")).not.toBeInTheDocument();
  });

  it("calls onDismiss when the dismiss button is clicked", async () => {
    const onDismiss = vi.fn();
    render(<ImportFidelityBanner report={REPORT} onDismiss={onDismiss} />);

    await userEvent.click(screen.getByRole("button", { name: /dismiss/i }));

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
