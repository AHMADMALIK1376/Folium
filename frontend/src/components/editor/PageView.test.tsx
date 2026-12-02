import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useDocumentView, ViewToggle } from "./PageView";

afterEach(() => window.localStorage.clear());

describe("useDocumentView", () => {
  it("starts in page view", () => {
    const { result } = renderHook(() => useDocumentView());
    expect(result.current.view).toBe("page");
  });

  it("remembers the choice in this browser", () => {
    const first = renderHook(() => useDocumentView());
    act(() => first.result.current.setView("continuous"));
    first.unmount();

    const again = renderHook(() => useDocumentView());
    expect(again.result.current.view).toBe("continuous");
  });
});

describe("ViewToggle", () => {
  it("shows which view is on, and switches", async () => {
    const onChange = vi.fn();
    render(<ViewToggle view="page" onChange={onChange} />);

    expect(screen.getByRole("group", { name: "View" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Page" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Continuous" })).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(screen.getByRole("button", { name: "Continuous" }));
    expect(onChange).toHaveBeenCalledWith("continuous");
  });
});
