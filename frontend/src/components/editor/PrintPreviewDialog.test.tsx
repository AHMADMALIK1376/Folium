import { Editor, type JSONContent } from "@tiptap/core";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { baseExtensions } from "@/lib/editor/extensions";
import { emptyHeaderFooter, withHeaderFooterDefaults } from "@/lib/editor/headerFooter";
import { Pagination, paginationKey, type PageBreak } from "@/lib/editor/pagination";
import { PRINT_HIDDEN_ATTR, PrintRange } from "@/lib/editor/printRangeDom";

import type { DocumentView } from "./PageView";
import { PrintPreviewDialog } from "./PrintPreviewDialog";

const print = vi.fn();
let editors: { editor: Editor; element: HTMLElement }[] = [];

beforeEach(() => {
  vi.stubGlobal("print", print);
  print.mockClear();
  editors = [];
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const { editor, element } of editors) {
    element.remove();
    editor.destroy();
  }
});

const p = (text: string): JSONContent => ({
  type: "paragraph",
  attrs: { textAlign: null },
  content: [{ type: "text", text }],
});

/** Four paragraphs, two per page once paginated: enough for All / Current /
 *  Custom to mean something different from each other. Mounted into the
 *  document (unlike printRangeDom.test.ts's detached element) so a test can
 *  look for the print-hidden attribute the ordinary way, via `document`. */
function makeEditor() {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const editor = new Editor({
    element,
    extensions: [...baseExtensions({ withHistory: true }), Pagination.configure({ enabled: false }), PrintRange],
    content: { type: "doc", content: [p("A"), p("B"), p("C"), p("D")] },
  });
  editors.push({ editor, element });
  return editor;
}

function breakAt(pos: number, page: number): PageBreak {
  return { pos, page, height: 0, inline: false, bandTop: 0, collapse: 0, section: 0 };
}

/** Owns the editor and the view, like DocumentEditor does: requirePageView
 *  both switches the stored view and turns pagination on, then (after a
 *  tick, as the real plugin measures asynchronously) hands it synthetic
 *  breaks splitting the document into two pages. */
function Harness({ headerFooter = null as ReturnType<typeof emptyHeaderFooter> | null }) {
  const editorRef = useRef(makeEditor());
  const [view, setView] = useState<DocumentView>("continuous");
  const [open, setOpen] = useState(true);

  const requirePageView = () => {
    const editor = editorRef.current;
    setView("page");
    editor.commands.setPagination({ enabled: true });
    requestAnimationFrame(() => {
      const offsets: number[] = [];
      editor.state.doc.forEach((_n, offset) => offsets.push(offset));
      editor.view.dispatch(editor.state.tr.setMeta(paginationKey, { breaks: [breakAt(offsets[2], 2)] }));
    });
  };

  return (
    <PrintPreviewDialog
      editor={editorRef.current}
      open={open}
      onOpenChange={setOpen}
      view={view}
      onRequirePageView={requirePageView}
      documentTitle="Q4 Proposal"
      headerFooter={headerFooter}
    />
  );
}

describe("PrintPreviewDialog", () => {
  it("says it is preparing the preview before pagination has measured", () => {
    render(<Harness />);
    expect(screen.getAllByText(/preparing the preview/i).length).toBeGreaterThan(0);
  });

  it("forces page view and shows the page count once pagination measures", async () => {
    render(<Harness />);

    await waitFor(() => expect(screen.getByText("2 pages")).toBeInTheDocument());
    expect(screen.queryByText(/preparing/i)).not.toBeInTheDocument();
  });

  it("defaults to All pages, with the whole count in the Print button", async () => {
    render(<Harness />);

    expect(await screen.findByRole("button", { name: /print — 2 pages/i })).toBeInTheDocument();
  });

  it("limits the Print button to one page in Current page mode", async () => {
    render(<Harness />);
    await screen.findByText("2 pages");

    await userEvent.click(screen.getByRole("radio", { name: /current page/i }));

    expect(await screen.findByRole("button", { name: /print — 1 page$/i })).toBeInTheDocument();
  });

  it("disables Print for a reversed custom range, with an explanation", async () => {
    render(<Harness />);
    await screen.findByText("2 pages");

    await userEvent.click(screen.getByRole("radio", { name: /custom range/i }));
    await userEvent.clear(screen.getByLabelText(/from page/i));
    await userEvent.type(screen.getByLabelText(/from page/i), "2");
    await userEvent.clear(screen.getByLabelText(/to page/i));
    await userEvent.type(screen.getByLabelText(/to page/i), "1");

    expect(screen.getByRole("button", { name: /^print$/i })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(/earlier page to a later one/i);
  });

  it("disables Print for a custom range past the last page", async () => {
    render(<Harness />);
    await screen.findByText("2 pages");

    await userEvent.click(screen.getByRole("radio", { name: /custom range/i }));
    await userEvent.clear(screen.getByLabelText(/to page/i));
    await userEvent.type(screen.getByLabelText(/to page/i), "9");

    expect(screen.getByRole("button", { name: /^print$/i })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(/only has 2 pages/i);
  });

  it("prints only the pages in a valid custom range, and restores the rest afterward", async () => {
    render(<Harness />);
    await screen.findByText("2 pages");

    await userEvent.click(screen.getByRole("radio", { name: /custom range/i }));
    await userEvent.clear(screen.getByLabelText(/to page/i));
    await userEvent.type(screen.getByLabelText(/to page/i), "1");

    await userEvent.click(screen.getByRole("button", { name: /^print — 1 page$/i }));

    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    // A moment after the click, not in the same tick: this is exactly the gap
    // in which the earlier, DOM-attribute version of this feature lost its
    // marks to the editor's own view reconciliation (see printRangeDom.ts).
    await waitFor(() => expect(document.querySelectorAll(`[${PRINT_HIDDEN_ATTR}]`).length).toBeGreaterThan(0));

    window.dispatchEvent(new Event("afterprint"));
    await waitFor(() => expect(document.querySelectorAll(`[${PRINT_HIDDEN_ATTR}]`)).toHaveLength(0));
  });

  it("shows the document's own header and footer text on each page", async () => {
    const hf = withHeaderFooterDefaults({
      footer: { left: [], center: [{ type: "text", text: "Acme Workspace Migration" }], right: [] },
    });
    render(<Harness headerFooter={hf} />);

    await screen.findByText("2 pages");

    expect(screen.getAllByText("Acme Workspace Migration").length).toBeGreaterThan(0);
  });
});
