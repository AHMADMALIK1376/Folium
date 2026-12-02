import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BoldIcon } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ComponentGallery } from "@/components/design/ComponentGallery";
import { Providers } from "@/components/Providers";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { IconButton } from "@/components/ui/icon-button";
import { Panel } from "@/components/ui/panel";
import { TOAST_DURATION, useToast } from "@/components/ui/toast";

const wrap = (ui: React.ReactNode) => render(<Providers>{ui}</Providers>);

afterEach(() => vi.useRealTimers());

describe("Button", () => {
  it("marks its variant, so 'one primary per view' can be checked on a page", () => {
    wrap(
      <>
        <Button>Share</Button>
        <Button variant="ai">✦ Ask</Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "Share" })).toHaveAttribute("data-variant", "default");
    expect(screen.getByRole("button", { name: "✦ Ask" })).toHaveAttribute("data-variant", "ai");
  });
});

describe("IconButton", () => {
  it("is named by its label and shortcut", () => {
    wrap(
      <IconButton label="Bold" shortcut="Ctrl+B">
        <BoldIcon />
      </IconButton>,
    );
    expect(screen.getByRole("button", { name: "Bold (Ctrl+B)" })).toBeInTheDocument();
  });

  it("shows a tooltip with the shortcut when focused from the keyboard", async () => {
    const user = userEvent.setup();
    wrap(
      <IconButton label="Bold" shortcut="Ctrl+B">
        <BoldIcon />
      </IconButton>,
    );
    await user.tab();
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("Bold");
    expect(tip).toHaveTextContent("Ctrl B");
  });

  it("reports a pressed toggle", () => {
    wrap(
      <IconButton label="Bold" pressed>
        <BoldIcon />
      </IconButton>,
    );
    expect(screen.getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Chip", () => {
  it("gives a mode chip a button that turns the mode off", async () => {
    const user = userEvent.setup();
    const off = vi.fn();
    wrap(
      <Chip variant="mode" onDismiss={off}>
        Suggesting
      </Chip>,
    );
    await user.click(screen.getByRole("button", { name: "Turn off Suggesting" }));
    expect(off).toHaveBeenCalledOnce();
  });

  it("has no button when there is nothing to dismiss", () => {
    wrap(<Chip tone="success">Saved</Chip>);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("Panel", () => {
  it("is a named region with a labelled close button", async () => {
    const user = userEvent.setup();
    const close = vi.fn();
    wrap(
      <Panel title="Review" count={3} onClose={close}>
        <p>Body</p>
      </Panel>,
    );
    expect(screen.getByRole("complementary", { name: "Review" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close panel (Esc)" }));
    expect(close).toHaveBeenCalledOnce();
  });

  it("closes on Escape from inside it", async () => {
    const user = userEvent.setup();
    const close = vi.fn();
    wrap(
      <Panel title="Comments" onClose={close}>
        <button type="button">Reply</button>
      </Panel>,
    );
    screen.getByRole("button", { name: "Reply" }).focus();
    await user.keyboard("{Escape}");
    expect(close).toHaveBeenCalledOnce();
  });
});

function ToastTrigger({ onUndo }: { onUndo: () => void }) {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast({ message: "Moved to trash", actions: [{ label: "Undo", onClick: onUndo }] })}>
      Delete
    </button>
  );
}

describe("Toast", () => {
  it("offers Undo, and closes when it is used", async () => {
    const user = userEvent.setup();
    const undo = vi.fn();
    wrap(<ToastTrigger onUndo={undo} />);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("status")).toHaveTextContent("Moved to trash");
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(undo).toHaveBeenCalledOnce();
    expect(screen.queryByText("Moved to trash")).toBeNull();
  });

  it("goes after five seconds, but not while the pointer is on it", async () => {
    vi.useFakeTimers();
    wrap(<ToastTrigger onUndo={() => {}} />);
    act(() => screen.getByRole("button", { name: "Delete" }).click());
    const toast = screen.getByRole("status");

    act(() => toast.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })));
    act(() => vi.advanceTimersByTime(TOAST_DURATION * 2));
    expect(screen.getByText("Moved to trash")).toBeInTheDocument();

    act(() => toast.dispatchEvent(new MouseEvent("mouseout", { bubbles: true })));
    act(() => vi.advanceTimersByTime(TOAST_DURATION));
    expect(screen.queryByText("Moved to trash")).toBeNull();
  });
});

describe("the component gallery, by keyboard only", () => {
  it("reaches every control with Tab, and every one has a name", async () => {
    const user = userEvent.setup();
    wrap(<ComponentGallery />);
    // Disabled controls are skipped by Tab on purpose.
    const controls = screen
      .getAllByRole("button")
      .concat(screen.getAllByRole("textbox"))
      .filter((c) => !(c as HTMLButtonElement).disabled);
    const reached = new Set<Element>();
    for (let i = 0; i < controls.length + 2; i++) {
      await user.tab();
      if (document.activeElement) reached.add(document.activeElement);
    }
    for (const control of controls) {
      expect(reached.has(control), `not reachable: ${control.outerHTML.slice(0, 80)}`).toBe(true);
      expect(control).toHaveAccessibleName();
    }
  });

  it("has exactly one primary button", () => {
    const { container } = wrap(<ComponentGallery />);
    expect(container.querySelectorAll('[data-slot="button"][data-variant="default"]:not(:disabled)')).toHaveLength(1);
  });
});
