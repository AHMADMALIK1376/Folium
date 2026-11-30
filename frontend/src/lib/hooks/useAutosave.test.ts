import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAutosave } from "./useAutosave";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Advance past the debounce and let the resulting promise settle. */
async function settle(ms = 800) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
}

describe("useAutosave", () => {
  it("coalesces a burst of changes into one save", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useAutosave({ save }));

    // Eight keystrokes in quick succession must not be eight PATCHes.
    act(() => {
      for (const text of ["a", "ab", "abc", "abcd", "abcde", "abcdef", "abcdefg", "h"]) {
        result.current.schedule({ title: text });
      }
    });
    await settle();

    expect(save).toHaveBeenCalledTimes(1);
  });

  it("saves the newest change, not the one that started the timer", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useAutosave({ save }));

    act(() => {
      result.current.schedule({ title: "first" });
      result.current.schedule({ title: "second" });
    });
    await settle();

    expect(save).toHaveBeenCalledWith({ title: "second" }, undefined);
  });

  it("merges different fields changed in the same window", async () => {
    // Renaming and typing within the debounce is one PATCH carrying both, not a
    // title save that discards the content edit.
    const save = vi.fn().mockResolvedValue(undefined);
    const content = { type: "doc" as const, content: [] };
    const { result } = renderHook(() => useAutosave({ save }));

    act(() => {
      result.current.schedule({ title: "Renamed" });
      result.current.schedule({ content });
    });
    await settle();

    expect(save).toHaveBeenCalledWith({ title: "Renamed", content }, undefined);
  });

  it("reports unsaved, then saving, then saved", async () => {
    let release: () => void = () => {};
    const save = vi.fn().mockReturnValue(new Promise<void>((r) => (release = r)));
    const { result } = renderHook(() => useAutosave({ save }));

    expect(result.current.status).toBe("saved");

    act(() => result.current.schedule({ title: "x" }));
    expect(result.current.status).toBe("unsaved");

    await settle();
    expect(result.current.status).toBe("saving");

    await act(async () => {
      release();
    });
    expect(result.current.status).toBe("saved");
  });

  it("never reads as saved when the save failed", async () => {
    // The one thing an autosaving editor must not do is tell the user their work
    // is safe when it is not.
    const save = vi.fn().mockRejectedValue(new Error("boom"));
    const { result } = renderHook(() => useAutosave({ save }));

    act(() => result.current.schedule({ title: "x" }));
    await settle();

    expect(result.current.status).toBe("failed");
    expect(result.current.error).toBeInstanceOf(Error);
  });

  it("clears a failure once a later save succeeds", async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useAutosave({ save }));

    act(() => result.current.schedule({ title: "x" }));
    await settle();
    expect(result.current.status).toBe("failed");

    act(() => result.current.schedule({ title: "y" }));
    await settle();

    expect(result.current.status).toBe("saved");
    expect(result.current.error).toBeNull();
  });

  it("flushes a pending change immediately, with keepalive", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useAutosave({ save }));

    act(() => result.current.schedule({ title: "pending" }));
    // No timer advance: the flush must not wait for the debounce, because the
    // page is going away.
    await act(async () => {
      result.current.flush();
    });

    expect(save).toHaveBeenCalledWith({ title: "pending" }, { keepalive: true });
  });

  it("does not flush when nothing is pending", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useAutosave({ save }));

    await act(async () => {
      result.current.flush();
    });

    expect(save).not.toHaveBeenCalled();
  });

  it("does not flush the same change twice", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useAutosave({ save }));

    act(() => result.current.schedule({ title: "once" }));
    await act(async () => {
      result.current.flush();
    });
    // The debounced timer must have been cancelled by the flush.
    await settle();

    expect(save).toHaveBeenCalledTimes(1);
  });

  it("saves a pending change when unmounted rather than dropping it", async () => {
    // Clicking a link inside the app is a client-side navigation: no unload
    // event fires, so the unmount is the only signal there is. Cancelling here
    // silently discarded whatever was typed in the last 800ms — renaming a
    // document and clicking straight back to the dashboard lost the rename.
    const save = vi.fn().mockResolvedValue(undefined);
    const { result, unmount } = renderHook(() => useAutosave({ save }));

    act(() => result.current.schedule({ title: "x" }));
    unmount();

    expect(save).toHaveBeenCalledWith({ title: "x" }, { keepalive: true });
  });

  it("fires nothing on unmount when everything is already saved", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { result, unmount } = renderHook(() => useAutosave({ save }));

    act(() => result.current.schedule({ title: "x" }));
    await settle();
    expect(save).toHaveBeenCalledTimes(1);

    unmount();

    // The pending patch was cleared by the successful save, so unmounting must
    // not repeat it.
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("does not fire a stale save after the timer was already cancelled", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { unmount } = renderHook(() => useAutosave({ save }));

    unmount();
    await settle();

    expect(save).not.toHaveBeenCalled();
  });

  it("discards a pending field without saving it", async () => {
    // A restore writes content through its own route; a content save still in
    // the debounce would put the pre-restore text straight back.
    const save = vi.fn().mockResolvedValue(undefined);
    const content = { type: "doc" as const, content: [] };
    const { result } = renderHook(() => useAutosave({ save }));

    act(() => {
      result.current.schedule({ content });
      result.current.discard("content");
    });
    await settle();

    expect(save).not.toHaveBeenCalled();
    expect(result.current.status).toBe("saved");
  });

  it("keeps the other pending fields when one is discarded", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const content = { type: "doc" as const, content: [] };
    const { result } = renderHook(() => useAutosave({ save }));

    act(() => {
      result.current.schedule({ title: "Renamed", content });
      result.current.discard("content");
    });
    await settle();

    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ title: "Renamed" }, undefined);
  });

  it("discarding with nothing pending changes nothing", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useAutosave({ save }));

    act(() => result.current.discard("content"));
    await settle();

    expect(save).not.toHaveBeenCalled();
    expect(result.current.status).toBe("saved");
  });
});
