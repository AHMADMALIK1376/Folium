import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/errors";
import type { VersionSummary } from "@/lib/api/types";

const listVersions = vi.fn();
const getVersion = vi.fn();
const restoreVersion = vi.fn();
const diffVersion = vi.fn();
const nameVersion = vi.fn();
const renameVersion = vi.fn();
vi.mock("@/lib/api/documents", () => ({
  nameVersion: (...a: unknown[]) => nameVersion(...a),
  renameVersion: (...a: unknown[]) => renameVersion(...a),
  listVersions: (...a: unknown[]) => listVersions(...a),
  getVersion: (...a: unknown[]) => getVersion(...a),
  restoreVersion: (...a: unknown[]) => restoreVersion(...a),
  // Selecting a version now fetches its content and its diff together, so a
  // mock missing this leaves the pane empty and every assertion below fails.
  diffVersion: (...a: unknown[]) => diffVersion(...a),
}));

const { HistoryDialog } = await import("./HistoryDialog");
const { ToastProvider } = await import("@/components/ui/toast");

/** The dialog toasts after a restore, so it needs the provider above it. */
const renderDialog = (ui: React.ReactElement) => render(ui, { wrapper: ToastProvider });

function version(overrides: Partial<VersionSummary> = {}): VersionSummary {
  return {
    id: "v1",
    created_at: new Date(Date.now() - 90 * 60 * 1000).toISOString(),
    created_by: "u1",
    author_name: "Alice Chen",
    kind: "auto",
    label: null,
    ...overrides,
  };
}

function doc(text: string) {
  return {
    type: "doc" as const,
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  };
}

async function open(canEdit = true, onRestored = vi.fn()) {
  renderDialog(
    <HistoryDialog documentId="doc-1" canEdit={canEdit} onRestored={onRestored} />,
  );
  await userEvent.click(screen.getByRole("button", { name: /history/i }));
  await screen.findByRole("dialog");
  return onRestored;
}

describe("HistoryDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listVersions.mockResolvedValue([version()]);
    getVersion.mockResolvedValue({ ...version(), content: doc("An earlier draft") });
    diffVersion.mockResolvedValue({ added: 0, removed: 0, segments: [] });
  });

  it("names the version list, so it can be addressed without knowing an author", async () => {
    // The end-to-end test reaches a version through this label. It used to
    // reach it through the author's name, which is a generated email local
    // part -- and when the address format changed, the selector matched
    // nothing and two tests spent three minutes each timing out instead of
    // failing. A label is a contract, so it is worth one assertion here where
    // breaking it costs two seconds to find rather than six minutes.
    await open();

    const list = await screen.findByRole("list", { name: /earlier versions/i });
    expect(within(list).getByRole("button", { name: /alice chen/i })).toBeInTheDocument();
  });

  it("lists versions with their author and age", async () => {
    await open();

    expect(await screen.findByText(/alice chen/i)).toBeInTheDocument();
    expect(screen.getByText(/1 hour ago/i)).toBeInTheDocument();
    expect(listVersions).toHaveBeenCalledWith("doc-1");
  });

  it("renders a deleted author as Unknown rather than crashing", async () => {
    // created_by is ON DELETE SET NULL, so history outlives the account.
    listVersions.mockResolvedValue([version({ created_by: null, author_name: null })]);

    await open();

    expect(await screen.findByText(/unknown/i)).toBeInTheDocument();
  });

  it("explains an empty history instead of rendering a blank panel", async () => {
    listVersions.mockResolvedValue([]);

    await open();

    expect(await screen.findByText(/no earlier versions/i)).toBeInTheDocument();
  });

  it("previews a version's content, so nobody restores blind", async () => {
    await open();

    await userEvent.click(await screen.findByRole("button", { name: /alice chen/i }));

    expect(await screen.findByText(/an earlier draft/i)).toBeInTheDocument();
    expect(getVersion).toHaveBeenCalledWith("doc-1", "v1");
  });

  it("hands the restored content back to the editor", async () => {
    const restored = doc("An earlier draft");
    restoreVersion.mockResolvedValue({ id: "doc-1", content: restored });

    const onRestored = await open();
    await userEvent.click(await screen.findByRole("button", { name: /alice chen/i }));
    await userEvent.click(await screen.findByRole("button", { name: /^restore$/i }));

    await waitFor(() => expect(restoreVersion).toHaveBeenCalledWith("doc-1", "v1"));
    // The editor holds the content, so it has to be told — a reload would be the
    // alternative, and it would throw away the user's scroll position for
    // nothing.
    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(restored));
  });

  it("offers a viewer no way to restore", async () => {
    // The backend 404s their restore regardless; a button that only ever errors
    // is worse than no button.
    await open(false);

    await userEvent.click(await screen.findByRole("button", { name: /alice chen/i }));

    expect(screen.queryByRole("button", { name: /^restore$/i })).not.toBeInTheDocument();
    // They can still read the history and the preview.
    expect(await screen.findByText(/an earlier draft/i)).toBeInTheDocument();
  });

  it("re-reads the list when a restore fails as gone", async () => {
    restoreVersion.mockRejectedValue(new ApiError(404, "Version not found"));

    await open();
    await userEvent.click(await screen.findByRole("button", { name: /alice chen/i }));
    await userEvent.click(await screen.findByRole("button", { name: /^restore$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/no longer/i);
    // Leaving the vanished entry on screen would invite a second attempt at
    // something that cannot work.
    await waitFor(() => expect(listVersions).toHaveBeenCalledTimes(2));
  });

  it("shows the sign-in message for an expired session", async () => {
    restoreVersion.mockRejectedValue(new ApiError(401, "Not authenticated"));

    await open();
    await userEvent.click(await screen.findByRole("button", { name: /alice chen/i }));
    await userEvent.click(await screen.findByRole("button", { name: /^restore$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/session has expired/i);
  });

  it("disables restore while the request is in flight", async () => {
    let release: (v: unknown) => void = () => {};
    restoreVersion.mockReturnValue(new Promise((r) => (release = r)));

    await open();
    await userEvent.click(await screen.findByRole("button", { name: /alice chen/i }));
    const button = await screen.findByRole("button", { name: /^restore$/i });
    await userEvent.click(button);

    expect(button).toBeDisabled();
    release({ id: "doc-1", content: doc("x") });
  });
});


describe("named versions (#65)", () => {
  const named = version({ id: "v2", kind: "named", label: "Sent to Acme" });
  const review = version({ id: "v3", kind: "review", label: "3 accepted, 1 rejected" });

  beforeEach(() => {
    vi.clearAllMocks();
    listVersions.mockResolvedValue([review, named, version()]);
    getVersion.mockImplementation((_d: string, id: string) =>
      Promise.resolve({ ...[review, named, version()].find((v) => v.id === id), content: doc("Text") }),
    );
    diffVersion.mockResolvedValue({ added: 0, removed: 0, segments: [] });
  });

  it("shows names, review entries, and filters to named ones", async () => {
    await open();
    const list = await screen.findByRole("list", { name: /earlier versions/i });
    expect(within(list).getByText("Sent to Acme")).toBeInTheDocument();
    expect(within(list).getByText("Review applied")).toBeInTheDocument();
    expect(within(list).getByText(/3 accepted, 1 rejected/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Named only" }));
    expect(within(list).getAllByRole("button")).toHaveLength(1);
  });

  it("names the current version", async () => {
    nameVersion.mockResolvedValue(named);
    await open();
    await userEvent.click(screen.getByRole("button", { name: /Name current version/ }));
    await userEvent.type(screen.getByRole("textbox", { name: "Name for the current version" }), "  Sent to Acme {Enter}");
    await waitFor(() => expect(nameVersion).toHaveBeenCalledWith("doc-1", "Sent to Acme"));
    expect(listVersions).toHaveBeenCalledTimes(2);
  });

  it("renames, and removes a name", async () => {
    renameVersion.mockResolvedValue({ ...named, label: "Final" });
    await open();
    await userEvent.click(await screen.findByRole("button", { name: /Sent to Acme/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Rename" }));
    const field = screen.getByRole("textbox", { name: "Version name" });
    await userEvent.clear(field);
    await userEvent.type(field, "Final{Enter}");
    await waitFor(() => expect(renameVersion).toHaveBeenCalledWith("doc-1", "v2", "Final"));
    renameVersion.mockResolvedValue({ ...named, kind: "auto", label: null });
    await userEvent.click(await screen.findByRole("button", { name: "Remove name" }));
    await waitFor(() => expect(renameVersion).toHaveBeenCalledWith("doc-1", "v2", null));
  });

  it("Esc in the name field cancels without closing the dialog", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: /Name current version/ }));
    await userEvent.type(screen.getByRole("textbox", { name: "Name for the current version" }), "x{Escape}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Name for the current version" })).toBeNull();
  });

  it("offers Restore back after a restore", async () => {
    restoreVersion.mockResolvedValue({ content: doc("Text") });
    const onRestored = await open();
    await userEvent.click(await screen.findByRole("button", { name: /Sent to Acme/ }));
    await userEvent.click(await screen.findByRole("button", { name: /^restore$/i }));
    expect(onRestored).toHaveBeenCalled();
    const back = await screen.findByRole("button", { name: "Restore back" });
    expect(screen.getByText(/Restored “Sent to Acme” · your text before is kept as a version/)).toBeInTheDocument();
    listVersions.mockResolvedValue([version({ id: "v9", kind: "restore", label: "Before restoring “Sent to Acme”" }), named]);
    await userEvent.click(back);
    await waitFor(() => expect(restoreVersion).toHaveBeenLastCalledWith("doc-1", "v9"));
  });
});
