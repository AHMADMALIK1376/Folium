import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SidePanel, usePanel } from "./SidePanel";

beforeEach(() => window.localStorage.clear());

describe("usePanel", () => {
  it("opens Comments the first time", () => {
    const { result } = renderHook(() => usePanel(["comments", "attachments"]));
    expect(result.current.panel).toBe("comments");
  });

  it("keeps one panel open at a time", () => {
    const { result } = renderHook(() => usePanel(["comments", "attachments"]));
    act(() => result.current.toggle("attachments"));
    expect(result.current.panel).toBe("attachments");
    act(() => result.current.toggle("attachments"));
    expect(result.current.panel).toBeNull();
  });

  it("remembers the choice, including none", () => {
    const first = renderHook(() => usePanel(["comments", "attachments"]));
    act(() => first.result.current.setPanel("attachments"));
    first.unmount();
    expect(renderHook(() => usePanel(["comments", "attachments"])).result.current.panel).toBe("attachments");

    const second = renderHook(() => usePanel(["comments"]));
    act(() => second.result.current.setPanel(null));
    second.unmount();
    expect(renderHook(() => usePanel(["comments"])).result.current.panel).toBeNull();
  });

  it("ignores a remembered panel this document does not have", () => {
    window.localStorage.setItem("folium.editor.panel", "attachments");
    // No storage on this deployment, so no Attachments panel to reopen.
    expect(renderHook(() => usePanel(["comments"])).result.current.panel).toBe("comments");
  });
});

describe("SidePanel", () => {
  it("is a named region with a close button, and Escape closes it", async () => {
    const user = userEvent.setup();
    const close = vi.fn();
    render(
      <SidePanel label="Comments" onClose={close}>
        <button type="button">Reply</button>
      </SidePanel>,
    );
    expect(screen.getByRole("complementary", { name: "Comments panel" })).toBeInTheDocument();
    screen.getByRole("button", { name: "Reply" }).focus();
    await user.keyboard("{Escape}");
    expect(close).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Close comments (Esc)" }));
    expect(close).toHaveBeenCalledTimes(2);
  });
});
