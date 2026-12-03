"use client";

import type { Editor } from "@tiptap/react";
import { CheckIcon, XIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { ago, review, suggestionsIn, summary, type Suggestion } from "@/lib/editor/review";
import { authorColour } from "@/lib/editor/suggestions";
import { cn } from "@/lib/utils";

/** Above this many, a bulk accept or reject asks first. */
export const CONFIRM_ABOVE = 20;

function Dot({ id }: { id: string }) {
  return <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: authorColour(id) }} />;
}

function ActionButton({
  label,
  primary,
  icon,
  onClick,
  children,
}: {
  label: string;
  primary?: boolean;
  icon: React.ReactNode;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[12.5px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-carmine-500",
        primary ? "bg-carmine-500 text-on-carmine hover:bg-carmine-600" : "border border-line bg-paper text-ink-900 hover:bg-carmine-50",
      )}
    >
      {icon}
      {children}
    </button>
  );
}

/**
 * E5, the Review panel: every suggestion in the document, by author, to
 * accept or reject one at a time or all at once. Each action is one undo step;
 * more than twenty at once asks first. Clean view shows the text as if every
 * suggestion were accepted, without changing it.
 *
 * The owner and editors review. Anyone else reads the list; a suggester may
 * withdraw their own suggestions.
 */
export function ReviewPanel({
  editor,
  canReview,
  myId,
  clean,
  onCleanChange,
  onReviewed,
}: {
  editor: Editor;
  canReview: boolean;
  myId: string | null;
  clean: boolean;
  onCleanChange: (clean: boolean) => void;
  /** A review was applied by the owner or an editor: how many accepted and
   *  rejected, for the "Review applied" version (#65). */
  onReviewed?: (accepted: number, rejected: number) => void;
}) {
  const toast = useToast();
  const [items, setItems] = useState<Suggestion[]>(() => suggestionsIn(editor.state.doc));
  const [author, setAuthor] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ accept: boolean; items: Suggestion[]; label: string } | null>(null);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const refresh = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      if (transaction.docChanged) setItems(suggestionsIn(editor.state.doc));
    };
    editor.on("transaction", refresh);
    return () => {
      editor.off("transaction", refresh);
    };
  }, [editor]);

  const authors = useMemo(() => {
    const seen = new Map<string, { id: string; name: string; count: number }>();
    for (const s of items) {
      const a = seen.get(s.authorId) ?? { id: s.authorId, name: s.authorName, count: 0 };
      a.count++;
      seen.set(s.authorId, a);
    }
    return [...seen.values()];
  }, [items]);

  // The filter forgets an author with nothing left.
  const filterAuthor = author && authors.some((a) => a.id === author) ? author : null;
  const shown = filterAuthor ? items.filter((s) => s.authorId === filterAuthor) : items;
  const authorName = authors.find((a) => a.id === filterAuthor)?.name;

  const act = (chosen: Suggestion[], accept: boolean, label: string, record = true) => {
    if (!review(editor, chosen, accept)) return;
    if (record && canReview) onReviewed?.(accept ? chosen.length : 0, accept ? 0 : chosen.length);
    toast({
      message: label,
      actions: [{ label: "Undo", onClick: () => editor.chain().focus().undo().run() }],
    });
  };
  const one = (s: Suggestion, accept: boolean) =>
    act([s], accept, `${accept ? "Accepted" : "Rejected"}: ${summary(s)}`);
  // A suggester taking back their own is not a review.
  const withdraw = (s: Suggestion) => act([s], false, `Withdrawn: ${summary(s)}`, false);
  const bulk = (accept: boolean) => {
    const n = shown.length;
    const label = `${accept ? "Accepted" : "Rejected"} ${n} suggestion${n === 1 ? "" : "s"}${authorName ? ` by ${authorName}` : ""}`;
    if (n > CONFIRM_ABOVE) setConfirming({ accept, items: shown, label });
    else act(shown, accept, label);
  };

  const showInText = (s: Suggestion) => {
    editor.chain().focus().setTextSelection({ from: s.from, to: s.to }).scrollIntoView().run();
  };

  /** ↑ ↓ between suggestions; Enter shows one; A accepts; R rejects. */
  const onKey = (event: React.KeyboardEvent<HTMLLIElement>, s: Suggestion) => {
    const cards = [...(list.current?.querySelectorAll<HTMLElement>("[data-suggestion-card]") ?? [])];
    const i = cards.indexOf(event.currentTarget);
    const key = event.key.toLowerCase();
    if (key === "arrowdown" || key === "arrowup") {
      event.preventDefault();
      cards[(i + (key === "arrowdown" ? 1 : cards.length - 1)) % cards.length]?.focus();
    } else if (key === "enter" && event.target === event.currentTarget) {
      event.preventDefault();
      showInText(s);
    } else if (canReview && (key === "a" || key === "r") && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const next = cards[i + 1] ?? cards[i - 1];
      one(s, key === "a");
      requestAnimationFrame(() => next?.focus());
    }
  };

  return (
    <section aria-labelledby="review-heading" className="grid gap-3 p-4">
      <div className="flex items-center gap-2">
        <h2 id="review-heading" className="text-[15px] font-bold text-ink-900">
          Review
        </h2>
        <span className="text-small text-ink-600">
          {items.length} suggestion{items.length === 1 ? "" : "s"}
        </span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={clean}
        onClick={() => onCleanChange(!clean)}
        className="flex items-center gap-2 justify-self-start rounded-md py-0.5 text-[12.5px] text-ink-900 focus-visible:outline-2 focus-visible:outline-carmine-500"
      >
        <span
          aria-hidden
          className={cn("relative h-4 w-7 rounded-full transition-colors", clean ? "bg-carmine-500" : "bg-neutral-100 shadow-[inset_0_0_0_1px_var(--color-line)]")}
        >
          <span className={cn("absolute top-0.5 size-3 rounded-full transition-all", clean ? "left-3.5 bg-paper" : "left-0.5 bg-ink-600")} />
        </span>
        Clean view
        <span className="text-ink-600">· the text as if all were accepted</span>
      </button>

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line p-4 text-center text-[13px] leading-relaxed text-ink-600">
          No suggestions. Turn on <b className="text-ink-900">Suggest</b> (Ctrl+Shift+E) to propose changes others can
          accept.
        </p>
      ) : (
        <>
          <div role="group" aria-label="Filter by author" className="flex flex-wrap gap-1.5">
            {[{ id: null as string | null, name: "All", count: items.length }, ...authors].map((a) => {
              const on = filterAuthor === a.id;
              return (
                <button
                  key={a.id ?? "all"}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setAuthor(a.id)}
                  className={cn(
                    "inline-flex h-[26px] items-center gap-1.5 rounded-full px-2.5 text-[12px] focus-visible:outline-2 focus-visible:outline-carmine-500",
                    on ? "bg-carmine-100 font-semibold text-carmine-700" : "border border-line bg-paper text-ink-900 hover:bg-carmine-50",
                  )}
                >
                  {a.id != null && <Dot id={a.id} />}
                  {a.name}
                  <span className="font-normal text-ink-600">{a.count}</span>
                </button>
              );
            })}
          </div>

          {canReview && (
            <div className="flex items-center gap-1.5 rounded-lg border border-line bg-paper px-2.5 py-2">
              <span className="flex flex-1 items-center gap-1.5 text-[12.5px] text-ink-900">
                {filterAuthor && <Dot id={filterAuthor} />}
                {shown.length} {authorName ? `by ${authorName}` : `suggestion${shown.length === 1 ? "" : "s"}`}
              </span>
              <ActionButton
                label={authorName ? `Accept all by ${authorName}` : "Accept all"}
                primary
                icon={<CheckIcon className="size-3.5" aria-hidden />}
                onClick={() => bulk(true)}
              >
                Accept all
              </ActionButton>
              <ActionButton
                label={authorName ? `Reject all by ${authorName}` : "Reject all"}
                icon={<XIcon className="size-3.5" aria-hidden />}
                onClick={() => bulk(false)}
              >
                Reject all
              </ActionButton>
            </div>
          )}

          <ol ref={list} aria-label="Suggestions" className="grid gap-2">
            {shown.map((s) => {
              const mine = myId != null && s.authorId === myId;
              return (
                <li
                  key={s.key}
                  data-suggestion-card
                  tabIndex={0}
                  aria-label={`${summary(s)}, by ${s.authorName}`}
                  onKeyDown={(e) => onKey(e, s)}
                  onClick={(e) => {
                    if (!(e.target as HTMLElement).closest("button")) showInText(s);
                  }}
                  className="grid cursor-pointer gap-1.5 rounded-lg border border-line bg-paper px-3 py-2.5 focus-visible:bg-carmine-50 focus-visible:outline-2 focus-visible:outline-carmine-500"
                  style={{ borderLeft: `3px solid ${authorColour(s.authorId)}` }}
                >
                  <span className="flex items-center gap-1.5 text-[12px] text-ink-600">
                    <Dot id={s.authorId} />
                    <span className="font-semibold text-ink-900">{s.authorName}</span>
                    {s.at && <span>· {ago(s.at)}</span>}
                  </span>
                  <span className="text-[13.5px] text-ink-900">{summary(s)}</span>
                  <span className="font-serif text-[12.5px] leading-snug text-ink-600">{s.context}</span>
                  <span className="flex gap-1.5">
                    {canReview ? (
                      <>
                        <ActionButton label="Accept suggestion" primary icon={<CheckIcon className="size-3.5" aria-hidden />} onClick={() => one(s, true)}>
                          Accept
                        </ActionButton>
                        <ActionButton label="Reject suggestion" icon={<XIcon className="size-3.5" aria-hidden />} onClick={() => one(s, false)}>
                          Reject
                        </ActionButton>
                      </>
                    ) : mine ? (
                      <ActionButton label="Withdraw your suggestion" icon={<XIcon className="size-3.5" aria-hidden />} onClick={() => withdraw(s)}>
                        Withdraw
                      </ActionButton>
                    ) : (
                      <span className="text-[12px] text-ink-600">The owner or an editor accepts or rejects it.</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="text-[11.5px] text-ink-600">
            ↑ ↓ move · Enter shows it in the text{canReview ? " · A accept · R reject" : ""}. Each is one undo step.
          </p>
        </>
      )}

      <Dialog open={!!confirming} onOpenChange={(open) => !open && setConfirming(null)}>
        <DialogContent className="max-w-[420px]">
          <DialogHeader>
            <DialogTitle>
              {confirming?.accept ? "Accept" : "Reject"} {confirming?.items.length} suggestions?
            </DialogTitle>
            <DialogDescription>
              {confirming?.accept
                ? "Every one becomes part of the document."
                : "Every one is taken out: insertions removed, deletions kept, formatting put back."}{" "}
              It is one step: Ctrl+Z, or Undo in the toast, takes all {confirming?.items.length} back.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (confirming) act(confirming.items, confirming.accept, confirming.label);
                setConfirming(null);
              }}
            >
              {confirming?.accept ? "Accept" : "Reject"} {confirming?.items.length}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
