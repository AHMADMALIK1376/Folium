"use client";

import { useCallback, useEffect, useState } from "react";

import { ApiErrorMessage } from "@/components/documents/ApiErrorMessage";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { diffVersion, getVersion, listVersions, nameVersion, renameVersion, restoreVersion } from "@/lib/api/documents";
import { useToast } from "@/components/ui/toast";
import { VersionDiff as VersionDiffView } from "@/components/editor/VersionDiff";
import type {
  TipTapDoc,
  VersionDetail,
  VersionDiff,
  VersionSummary,
} from "@/lib/api/types";
import { relativeTime } from "@/lib/format/relativeTime";
import { cn } from "@/lib/utils";

/** A pin: a named version, kept for good. */
function Pin() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden className="shrink-0 text-carmine-500">
      <path d="M12 17v5M8 3h8l-1 6 3 3H6l3-3-1-6z" />
    </svg>
  );
}

/** What a version is, in a few words, under its time. */
function kindNote(v: VersionSummary): string | null {
  if (v.kind === "review") return v.label;
  if (v.kind === "before_review") return "Before a review";
  if (v.kind === "restore") return v.label ?? "Before restoring";
  return null;
}

const NAME_INPUT =
  "h-8 min-w-0 flex-1 rounded-md border border-line bg-paper px-2 text-sm text-ink-900 focus-visible:border-carmine-500 focus-visible:outline-none";

/** A name, typed: Enter saves, Esc cancels (without closing the dialog). */
function NameField({
  initial,
  label,
  saveLabel,
  onSave,
  onCancel,
}: {
  initial: string;
  label: string;
  saveLabel: string;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const clean = value.trim();
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (clean && clean.length <= 120) onSave(clean);
      }}
    >
      <input
        autoFocus
        aria-label={label}
        value={value}
        maxLength={120}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          }
        }}
        className={NAME_INPUT}
      />
      <Button type="submit" size="sm" disabled={!clean}>
        {saveLabel}
      </Button>
    </form>
  );
}

/** Flatten a TipTap document to plain text for the preview.
 *
 * A preview, not a second editor: it exists so nobody restores blind, and
 * mounting a whole read-only TipTap instance to show a paragraph or two would
 * cost far more than it returns. Formatting is lost here and restored intact —
 * the JSON is what gets written back, not this text.
 */
function toPlainText(content: TipTapDoc | undefined): string {
  if (!content) return "";

  const walk = (node: unknown): string => {
    if (typeof node !== "object" || node === null) return "";
    const record = node as { type?: string; text?: string; content?: unknown[] };
    if (typeof record.text === "string") return record.text;
    if (!Array.isArray(record.content)) return "";
    const inner = record.content.map(walk).join("");
    // Block nodes each end a line; inline marks do not.
    return record.type === "paragraph" || record.type?.startsWith("heading")
      ? `${inner}\n`
      : inner;
  };

  return (content.content ?? []).map(walk).join("").trim();
}

export function HistoryDialog({
  documentId,
  canEdit,
  onRestored,
  trigger,
}: {
  documentId: string;
  canEdit: boolean;
  onRestored: (content: TipTapDoc) => void;
  /** Replaces the default button, e.g. with the top bar's icon button. */
  trigger?: React.ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<VersionSummary[] | null>(null);
  const [selected, setSelected] = useState<VersionDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [diff, setDiff] = useState<VersionDiff | null>(null);
  // Which pane is showing. Preview answers "what did it say", changes
  // answers "what would restoring cost me" — different questions.
  const [view, setView] = useState<"preview" | "changes">("preview");
  const [error, setError] = useState<unknown>(null);
  // Named versions (#65): only them, or all; naming the current text; renaming.
  const [namedOnly, setNamedOnly] = useState(false);
  const [naming, setNaming] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const toast = useToast();

  const reload = useCallback(async () => {
    try {
      setVersions(await listVersions(documentId));
    } catch (e) {
      setError(e);
    }
  }, [documentId]);

  useEffect(() => {
    if (open) void reload();
  }, [open, reload]);

  const preview = async (versionId: string) => {
    setError(null);
    setBusy(true);
    try {
      // Both at once: the diff is what most people open history for, and
      // fetching it only when the tab is clicked makes that the slow path.
      const [version, changes] = await Promise.all([
        getVersion(documentId, versionId),
        diffVersion(documentId, versionId),
      ]);
      setSelected(version);
      setDiff(changes);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const nameCurrent = async (label: string) => {
    setError(null);
    try {
      await nameVersion(documentId, label);
      setNaming(false);
      await reload();
    } catch (e) {
      setError(e);
    }
  };

  const rename = async (label: string | null) => {
    if (!selected) return;
    setError(null);
    try {
      const next = await renameVersion(documentId, selected.id, label);
      setSelected({ ...selected, kind: next.kind, label: next.label });
      setRenaming(false);
      await reload();
    } catch (e) {
      setError(e);
    }
  };

  /** Restores the version a restore just made: what was there before it. */
  const restoreBack = async () => {
    try {
      const newest = (await listVersions(documentId)).find((v) => v.kind === "restore");
      if (!newest) return;
      const document = await restoreVersion(documentId, newest.id);
      onRestored(document.content);
      toast({ message: "Restored the text you had before" });
    } catch (e) {
      toast({ message: "Could not restore back. Open History to choose a version." });
      void e;
    }
  };

  const restore = async () => {
    if (!selected) return;
    setError(null);
    setBusy(true);
    try {
      const document = await restoreVersion(documentId, selected.id);
      onRestored(document.content);
      // What it replaced is now a version of its own: one click back.
      toast({
        message: `Restored${selected.kind === "named" && selected.label ? ` “${selected.label}”` : ""} · your text before is kept as a version`,
        actions: [{ label: "Restore back", onClick: () => void restoreBack() }],
      });
      setOpen(false);
      setSelected(null);
    } catch (e) {
      setError(e);
      // The version or the document is gone. Leaving the vanished entry on
      // screen would invite a second attempt at something that cannot work.
      await reload();
      setSelected(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setSelected(null);
          setError(null);
          setNaming(false);
          setRenaming(false);
        }
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline" size="sm">
            History
          </Button>
        )}
      </DialogTrigger>
      <DialogContent
        className="sm:max-w-2xl"
        // Esc while naming cancels the name, not the whole dialog.
        onEscapeKeyDown={(event) => {
          if (naming || renaming) {
            event.preventDefault();
            setNaming(false);
            setRenaming(false);
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Version history</DialogTitle>
          <DialogDescription>
            Earlier drafts, saved automatically as the document is edited. Name one to keep it for good.
          </DialogDescription>
        </DialogHeader>

        {canEdit &&
          (naming ? (
            <NameField
              initial=""
              label="Name for the current version"
              saveLabel="Name version"
              onSave={(name) => void nameCurrent(name)}
              onCancel={() => setNaming(false)}
            />
          ) : (
            <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setNaming(true)}>
              <Pin />
              Name current version…
            </Button>
          ))}

        {error != null && (
          <ApiErrorMessage
            error={error}
            notFoundMessage="That version is no longer available."
            fallback="Could not load the history. Try again."
          />
        )}

        <div className="grid gap-4 sm:grid-cols-[minmax(0,14rem)_1fr]">
          {/* Labelled, so the list can be addressed as a list. A screen reader
              otherwise meets an unnamed run of buttons inside the dialog, and a
              test has nothing to hold onto but whatever a version author
              happens to be called. */}
          <div className="grid content-start gap-2">
          <div role="group" aria-label="Show versions" className="flex gap-1.5">
            {([false, true] as const).map((only) => (
              <button
                key={String(only)}
                type="button"
                aria-pressed={namedOnly === only}
                onClick={() => setNamedOnly(only)}
                className={cn(
                  "h-[26px] rounded-full px-2.5 text-[12px] focus-visible:outline-2 focus-visible:outline-carmine-500",
                  namedOnly === only ? "bg-carmine-100 font-semibold text-carmine-700" : "border border-line bg-paper text-ink-900",
                )}
              >
                {only ? "Named only" : "All"}
              </button>
            ))}
          </div>
          <ul aria-label="Earlier versions" className="grid max-h-80 gap-1 overflow-y-auto">
            {namedOnly && versions?.length !== 0 && !versions?.some((v) => v.kind === "named") && (
              <li className="rounded-lg border border-dashed border-neutral-200 p-4 text-sm text-neutral-500">
                No named versions yet. Name the current one, or name one from the list.
              </li>
            )}
            {versions?.length === 0 && (
              <li className="rounded-lg border border-dashed border-neutral-200 p-4 text-sm text-neutral-500">
                No earlier versions yet. They appear here as you edit.
              </li>
            )}

            {versions?.filter((v) => !namedOnly || v.kind === "named").map((version) => (
              <li key={version.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void preview(version.id)}
                  className={cn(
                    "w-full rounded-md border p-2 text-left text-sm transition-colors",
                    selected?.id === version.id
                      ? "border-carmine-500 bg-carmine-50"
                      : "border-neutral-200 hover:bg-neutral-50",
                  )}
                >
                  {version.kind === "named" ? (
                    <span className="flex items-center gap-1.5 font-bold text-neutral-900">
                      <Pin />
                      {version.label}
                    </span>
                  ) : version.kind === "review" ? (
                    <span className="flex items-center gap-1.5">
                      <span className="rounded-full bg-neutral-100 px-1.5 py-px text-[11px] font-bold text-success">Review applied</span>
                    </span>
                  ) : (
                    <span className="block font-medium text-neutral-900">
                      {/* Null when the author's account was deleted. */}
                      {version.author_name ?? "Unknown"}
                    </span>
                  )}
                  <span className="block text-neutral-500">
                    {relativeTime(version.created_at)}
                    {version.kind === "named" || version.kind === "review" ? ` · ${version.author_name ?? "Unknown"}` : ""}
                    {kindNote(version) ? ` · ${kindNote(version)}` : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          </div>

          <div className="min-w-0">
            {selected ? (
              <>
                {/* Its name, and naming it. */}
                {renaming ? (
                  <div className="mb-2">
                    <NameField
                      initial={selected.kind === "named" ? (selected.label ?? "") : ""}
                      label="Version name"
                      saveLabel="Save"
                      onSave={(name) => void rename(name)}
                      onCancel={() => setRenaming(false)}
                    />
                  </div>
                ) : (
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    {selected.kind === "named" && (
                      <span className="flex items-center gap-1.5 text-[15px] font-bold text-ink-900">
                        <Pin />
                        {selected.label}
                      </span>
                    )}
                    {canEdit && (
                      <span className="ml-auto flex gap-1.5">
                        <Button variant="outline" size="sm" onClick={() => setRenaming(true)}>
                          {selected.kind === "named" ? "Rename" : "Name this version"}
                        </Button>
                        {selected.kind === "named" && (
                          <Button variant="outline" size="sm" onClick={() => void rename(null)}>
                            Remove name
                          </Button>
                        )}
                      </span>
                    )}
                  </div>
                )}
                <div role="tablist" aria-label="Version view" className="mb-2 flex gap-1">
                  {(["preview", "changes"] as const).map((pane) => (
                    <button
                      key={pane}
                      type="button"
                      role="tab"
                      aria-selected={view === pane}
                      onClick={() => setView(pane)}
                      className={
                        "rounded-md px-2.5 py-1 text-sm capitalize transition-colors " +
                        (view === pane
                          ? "bg-neutral-100 font-medium text-carmine-700"
                          : "text-neutral-600 hover:bg-neutral-50")
                      }
                    >
                      {pane}
                    </button>
                  ))}
                </div>

                {view === "preview" ? (
                  <pre className="max-h-72 overflow-auto rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-sm whitespace-pre-wrap text-neutral-800">
                    {toPlainText(selected.content) || "This version was empty."}
                  </pre>
                ) : diff ? (
                  <VersionDiffView
                    segments={diff.segments}
                    added={diff.added}
                    removed={diff.removed}
                  />
                ) : (
                  <p className="text-sm text-neutral-500">
                    Changes could not be compared for this version.
                  </p>
                )}
                {canEdit && (
                  <div className="mt-3 flex items-center justify-end gap-3">
                    <span className="mr-auto text-xs text-neutral-500">
                      Restoring keeps every version, this one and all later ones.
                    </span>
                    {/* Absent for a viewer: the backend 404s their restore, so
                        the button could only ever produce an error. */}
                    <Button onClick={restore} disabled={busy}>
                      {busy ? "Restoring…" : "Restore"}
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-neutral-500">
                Select a version to preview it.
              </p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
