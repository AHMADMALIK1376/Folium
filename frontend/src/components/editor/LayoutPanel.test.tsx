import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { emptyHeaderFooter } from "@/lib/editor/headerFooter";
import type { Section, SectionSetup } from "@/lib/editor/sections";

import { LayoutPanel, marginProblem } from "./LayoutPanel";

const A4: SectionSetup = { size: "a4", orientation: "portrait", margins: { top: 1, right: 1, bottom: 1, left: 1 } };
const LANDSCAPE: SectionSetup = { ...A4, orientation: "landscape" };

function setup(sections: Section[] = [{ setup: A4, from: 0 }], caretSection = 0) {
  const props = {
    onChangeSection: vi.fn(),
    onChangeHeaderFooter: vi.fn(),
    onEditHeaderFooter: vi.fn(),
    onGoToSection: vi.fn(),
    onInsertSectionBreak: vi.fn(),
    onRemoveSectionBreak: vi.fn(),
  };
  render(
    <LayoutPanel
      sections={sections}
      caretSection={caretSection}
      pageRanges={sections.map(() => "")}
      headerFooter={emptyHeaderFooter()}
      {...props}
    />,
  );
  return props;
}

describe("LayoutPanel", () => {
  it("changes the paper and the orientation", async () => {
    const { onChangeSection } = setup();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Page size" }), "letter");
    expect(onChangeSection).toHaveBeenLastCalledWith(0, { ...A4, size: "letter" });

    await userEvent.click(screen.getByRole("button", { name: "Landscape" }));
    expect(onChangeSection).toHaveBeenLastCalledWith(0, { ...A4, orientation: "landscape" });
  });

  it("offers Word's presets and marks the one in force", async () => {
    const { onChangeSection } = setup();
    const presets = screen.getByRole("group", { name: "Margin presets" });
    expect(presets).toHaveTextContent(/Normal.*Narrow.*Moderate.*Wide/);
    expect(screen.getByRole("button", { name: /^Normal/ })).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(screen.getByRole("button", { name: /^Narrow/ }));
    expect(onChangeSection).toHaveBeenLastCalledWith(0, { ...A4, margins: { top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 } });
  });

  it("commits a custom margin on blur, not on every keystroke", async () => {
    const { onChangeSection } = setup();
    const field = screen.getByRole("spinbutton", { name: "Left margin" });
    await userEvent.clear(field);
    await userEvent.type(field, "1.5");
    expect(onChangeSection).not.toHaveBeenCalled();

    await userEvent.tab();
    expect(onChangeSection).toHaveBeenCalledWith(0, { ...A4, margins: { ...A4.margins, left: 1.5 } });
  });

  it("refuses a margin it cannot use, and says why, keeping the old one", async () => {
    const { onChangeSection } = setup();
    const field = screen.getByRole("spinbutton", { name: "Left margin" });
    await userEvent.clear(field);
    await userEvent.type(field, "5");
    await userEvent.tab();

    expect(screen.getByRole("alert")).toHaveTextContent("Margins are between 0 and 3 inches");
    expect(onChangeSection).not.toHaveBeenCalled();
  });

  it("follows the caret's section, and says the change is that section's", () => {
    setup(
      [
        { setup: A4, from: 0 },
        { setup: LANDSCAPE, from: 9 },
      ],
      1,
    );
    expect(screen.getByRole("combobox", { name: "Applies to" })).toHaveValue("1");
    expect(screen.getByRole("button", { name: "Landscape" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/applies to section 2 only/)).toBeInTheDocument();
  });

  it("lists sections, goes to one, and inserts or removes a break", async () => {
    const props = setup(
      [
        { setup: A4, from: 0 },
        { setup: LANDSCAPE, from: 9 },
      ],
      1,
    );
    await userEvent.click(screen.getByRole("button", { name: /^1A4 · Portrait/ }));
    expect(props.onGoToSection).toHaveBeenCalledWith(0);
    await userEvent.click(screen.getByRole("button", { name: "Remove this break" }));
    expect(props.onRemoveSectionBreak).toHaveBeenCalledWith(1);
    await userEvent.click(screen.getByRole("button", { name: "Insert section break" }));
    expect(props.onInsertSectionBreak).toHaveBeenCalled();
  });

  it("opens the header and footer for editing", async () => {
    const { onEditHeaderFooter, onChangeHeaderFooter } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Edit footer" }));
    expect(onEditHeaderFooter).toHaveBeenCalledWith("footer");
    await userEvent.click(screen.getByRole("checkbox", { name: "Different first page" }));
    expect(onChangeHeaderFooter).toHaveBeenCalledWith(expect.objectContaining({ different_first: true }));
  });
});

describe("marginProblem", () => {
  it("accepts margins that leave an inch of text either way", () => {
    expect(marginProblem(A4, A4.margins)).toBeNull();
    expect(marginProblem(A4, { top: 6, bottom: 5, left: 1, right: 1 })).toMatch(/Top and bottom/);
    expect(marginProblem(A4, { top: 1, bottom: 1, left: 4, right: 4 })).toMatch(/Left and right/);
  });
});
