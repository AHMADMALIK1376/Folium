import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { emptyHeaderFooter } from "@/lib/editor/headerFooter";

import { HeaderFooterBar } from "./HeaderFooter";

function setup() {
  const onChange = vi.fn();
  const onInsert = vi.fn();
  const onClose = vi.fn();
  render(<HeaderFooterBar hf={emptyHeaderFooter()} onChange={onChange} onInsert={onInsert} onClose={onClose} />);
  return { onChange, onInsert, onClose };
}

describe("HeaderFooterBar", () => {
  it("turns on a different first page, and odd and even pages", async () => {
    const { onChange } = setup();

    await userEvent.click(screen.getByRole("checkbox", { name: "Different first page" }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ different_first: true }));

    await userEvent.click(screen.getByRole("checkbox", { name: "Different odd & even pages" }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ different_odd_even: true }));
  });

  it("inserts 'Page x of y' as two fields, not typed numbers", async () => {
    const { onInsert } = setup();

    await userEvent.click(screen.getByRole("button", { name: "Page x of y" }));

    expect(onInsert).toHaveBeenCalledWith([
      { type: "text", text: "Page " },
      { type: "pageNumber" },
      { type: "text", text: " of " },
      { type: "pageCount" },
    ]);
  });

  it("inserts page numbers with the chosen options", async () => {
    const { onChange } = setup();

    await userEvent.click(screen.getByRole("button", { name: /^Page number/ }));
    const form = await screen.findByRole("form", { name: "Page numbers" });
    await userEvent.click(within(form).getByRole("button", { name: "Top" }));
    await userEvent.click(within(form).getByRole("button", { name: "Left" }));
    await userEvent.click(within(form).getByRole("button", { name: "Insert" }));

    const next = onChange.mock.lastCall![0];
    expect(next.header.left).toEqual([{ type: "pageNumber" }]);
    expect(next.footer.left).toEqual([]);
  });

  it("closes", async () => {
    const { onClose } = setup();
    await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
    expect(onClose).toHaveBeenCalled();
  });
});

