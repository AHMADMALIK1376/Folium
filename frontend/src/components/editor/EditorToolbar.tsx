"use client";

import type { Editor } from "@tiptap/react";
import { useRef, useState } from "react";
import {
  AlignLeftIcon,
  LockIcon,
  ChevronDownIcon,
  ListChecksIcon,
  ListIcon,
  ListOrderedIcon,
  MoreHorizontalIcon,
  Redo2Icon,
  RemoveFormattingIcon,
  Undo2Icon,
  LayoutTemplateIcon as LayoutIcon,
} from "lucide-react";

import { AlignmentControls, FormattingControls } from "@/components/editor/FormattingControls";
import { ImageButton } from "@/components/editor/ImageButton";
import { InsertControls } from "@/components/editor/InsertControls";
import { LinkDialog } from "@/components/editor/LinkDialog";
import { IconButton } from "@/components/ui/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { IndentIcon, SpacingIcon, SpacingMenu } from "@/components/editor/ParagraphControls";
import { Tooltip } from "@/components/ui/tooltip";
import { changeCase } from "@/lib/editor/document";
import { cn } from "@/lib/utils";

/** One formatting control.
 *
 * `onMouseDown` is prevented so pressing the button does not move focus out of
 * the editor and collapse the selection being formatted — without it, clicking
 * Bold with text selected bolds nothing.
 *
 * `aria-pressed` rather than a class alone: the active state is information, not
 * decoration, and a screen reader has no other way to learn that the caret sits
 * in bold text.
 */
function ToolbarButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "flex h-8 min-w-8 shrink-0 items-center justify-center rounded-sm px-1.5 text-sm transition-colors",
        "hover:bg-carmine-50 hover:text-ink-900 focus-visible:outline-2 focus-visible:outline-carmine-500",
        active ? "bg-carmine-100 font-semibold text-carmine-700 hover:bg-carmine-100" : "text-ink-600",
      )}
    >
      {children}
    </button>
  );
}

/** A pen with a plus: suggesting a change rather than making it. */
function SuggestIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M4 20h4L19 9l-4-4L4 16v4z" />
      <path d="M14 6l4 4" />
      <path d="M16 18h5M18.5 15.5v5" />
    </svg>
  );
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-line" />;
}

/** Every type the editor's schema permits, and no more.
 *
 * This list used to stop at the marks the Markdown converter understood, on the
 * reasoning that offering more would export as nothing. The reasoning was sound
 * and the conclusion was wrong: `StarterKit` enables blockquote, code blocks,
 * inline code, strikethrough, rules and hard breaks regardless of what the
 * toolbar shows, reachable by shortcut, by input rule (`> `, ` ``` `, `---`) and
 * by paste. Leaving them out of the toolbar hid them from the person writing,
 * not from the document — and export dropped them in silence.
 *
 * So the rule is now the opposite one: what the schema allows, the toolbar
 * shows and the converter carries. `editor-schema.json` holds that contract and
 * both sides are tested against it.
 */
export function EditorToolbar({
  editor,
  documentId,
  layout,
  paragraph,
  suggest,
  styles,
}: {
  editor: Editor;
  documentId: string;
  /** The Layout panel's toggle, showing the paper and margins in force ("A4 ·
   *  Normal"). Omitted in tests that only exercise the formatting buttons. */
  layout?: { label: string; open: boolean; onToggle: () => void };
  /** Line spacing, indents and the Paragraph dialog. Omitted in tests that
   *  only exercise the formatting buttons. */
  paragraph?: { onOpenSettings: () => void };
  /** The Suggest toggle (#63): on, off, or locked on for a suggester. */
  suggest?: { on: boolean; locked: boolean; onToggle: () => void };
  /** The document's styles (StyleMenu), and what the style box says. Omitted
   *  in tests that only exercise the formatting buttons. */
  styles?: {
    menu: React.ReactNode;
    label: string;
    /** The paragraph has formatting of its own on top of its style: a "+"
     *  beside the box opens the Format Inspector. */
    own?: boolean;
    onInspect?: () => void;
  };
}) {
  const block = currentBlock(editor);

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      data-print-hide
      /* One row (Frontend Specification §2.6). The common controls sit in it;
         headings, alignment, inserts and the rarer marks live one click away in
         the four groups. On a phone the row scrolls rather than wrapping, so
         the document stays on screen. */
      className="flex items-center gap-0.5 overflow-x-auto px-2 py-1 [scrollbar-width:thin]"
    >
      <IconButton
        label="Undo"
        shortcut="Ctrl+Z"
        size="icon-sm"
        disabled={!editor.can().undo()}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor.chain().focus().undo().run()}
      >
        <Undo2Icon />
      </IconButton>
      <IconButton
        label="Redo"
        shortcut="Ctrl+Y"
        size="icon-sm"
        disabled={!editor.can().redo()}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor.chain().focus().redo().run()}
      >
        <Redo2Icon />
      </IconButton>

      <Divider />

      <ToolbarGroup label="Paragraph style" text={styles?.label ?? block} wide closeOnPick>
        {styles ? (
          <div className="grid gap-1">
            {styles.menu}
            {/* Blocks rather than styles: a quote and a code block are kinds
                of container, and Markdown knows them. */}
            <div className="flex gap-1 border-t border-line px-1.5 pt-1.5">
              <ToolbarButton
                label="Quote"
                active={editor.isActive("blockquote")}
                onClick={() => editor.chain().focus().toggleBlockquote().run()}
              >
                &rdquo;
              </ToolbarButton>
              <ToolbarButton
                label="Code block"
                active={editor.isActive("codeBlock")}
                onClick={() => editor.chain().focus().toggleCodeBlock().run()}
              >
                <span className="font-mono text-xs">{"{ }"}</span>
              </ToolbarButton>
            </div>
          </div>
        ) : (
          <>
            <ToolbarButton
              label="Paragraph"
              active={editor.isActive("paragraph")}
              onClick={() => editor.chain().focus().setParagraph().run()}
            >
              ¶
            </ToolbarButton>
            {([1, 2, 3] as const).map((level) => (
              <ToolbarButton
                key={level}
                label={`Heading ${level}`}
                active={editor.isActive("heading", { level })}
                onClick={() => editor.chain().focus().toggleHeading({ level }).run()}
              >
                H{level}
              </ToolbarButton>
            ))}
            <ToolbarButton
              label="Quote"
              active={editor.isActive("blockquote")}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
            >
              &rdquo;
            </ToolbarButton>
            <ToolbarButton
              label="Code block"
              active={editor.isActive("codeBlock")}
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
            >
              <span className="font-mono text-xs">{"{ }"}</span>
            </ToolbarButton>
          </>
        )}
      </ToolbarGroup>
      {styles?.own && styles.onInspect && (
        <button
          type="button"
          aria-label="Formatting of its own: open the Format inspector"
          title="Formatting of its own on top of the style (Ctrl+Alt+I)"
          onMouseDown={(event) => event.preventDefault()}
          onClick={styles.onInspect}
          className="-ml-0.5 flex h-5 shrink-0 items-center rounded-sm bg-carmine-100 px-1.5 text-micro font-bold text-carmine-700 hover:bg-carmine-50 focus-visible:outline-2 focus-visible:outline-carmine-500"
        >
          +
        </button>
      )}

      <FormattingControls editor={editor} />

      <Divider />

      <ToolbarButton
        label="Bold"
        active={editor.isActive("bold")}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <span className="font-bold">B</span>
      </ToolbarButton>
      <ToolbarButton
        label="Italic"
        active={editor.isActive("italic")}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <span className="italic">I</span>
      </ToolbarButton>
      <ToolbarButton
        label="Underline"
        active={editor.isActive("underline")}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <span className="underline">U</span>
      </ToolbarButton>
      <LinkDialog editor={editor} />

      <Divider />

      <ToolbarGroup label="Alignment" icon={<AlignLeftIcon />} closeOnPick>
        <AlignmentControls editor={editor} />
      </ToolbarGroup>
      {paragraph && (
        <>
          <ToolbarGroup label="Line and paragraph spacing" icon={<SpacingIcon />} closeOnPick>
            <SpacingMenu editor={editor} onOpenSettings={paragraph.onOpenSettings} />
          </ToolbarGroup>
          <ToolbarButton
            label="Decrease indent"
            active={false}
            onClick={() => editor.chain().focus().indentParagraph(-0.5).run()}
          >
            <IndentIcon out />
          </ToolbarButton>
          <ToolbarButton
            label="Increase indent"
            active={false}
            onClick={() => editor.chain().focus().indentParagraph(0.5).run()}
          >
            <IndentIcon />
          </ToolbarButton>
        </>
      )}
      <ToolbarButton
        label="Bulleted list"
        active={editor.isActive("bulletList")}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <ListIcon className="size-4" aria-hidden />
      </ToolbarButton>
      <ToolbarButton
        label="Numbered list"
        active={editor.isActive("orderedList")}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrderedIcon className="size-4" aria-hidden />
      </ToolbarButton>
      <ToolbarButton
        label="Checklist"
        active={editor.isActive("taskList")}
        onClick={() => editor.chain().focus().toggleTaskList().run()}
      >
        <ListChecksIcon className="size-4" aria-hidden />
      </ToolbarButton>

      <Divider />

      <ImageButton editor={editor} documentId={documentId} />
      <ToolbarGroup label="Insert" text="Insert">
        <ToolbarButton
          // Not a toggle: a rule is inserted at the caret and has no active
          // state, so aria-pressed stays false rather than lying.
          label="Divider"
          active={false}
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
        >
          &mdash;
        </ToolbarButton>
        <InsertControls editor={editor} />
      </ToolbarGroup>
      {suggest && (
        <>
          <Divider />
          <button
            type="button"
            aria-pressed={suggest.on}
            aria-disabled={suggest.locked || undefined}
            aria-label={suggest.locked ? "Suggesting only: you can suggest changes to this document" : "Suggest changes (Ctrl+Shift+E)"}
            title={suggest.locked ? "You can suggest changes; the owner or an editor accepts them" : "Suggest changes (Ctrl+Shift+E)"}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => !suggest.locked && suggest.onToggle()}
            className={cn(
              "flex h-[30px] shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[13px] transition-colors",
              "focus-visible:outline-2 focus-visible:outline-carmine-500",
              suggest.on ? "bg-carmine-100 font-semibold text-carmine-700" : "text-ink-600 hover:bg-carmine-50",
              suggest.locked && "cursor-default",
            )}
          >
            <SuggestIcon />
            {suggest.on ? "Suggesting" : "Suggest"}
            {suggest.locked && <LockIcon className="size-3" aria-hidden />}
          </button>
        </>
      )}
      {layout && (
        <button
          type="button"
          aria-label="Layout"
          aria-pressed={layout.open}
          title="Paper, margins, headers and footers, sections"
          onClick={layout.onToggle}
          className={cn(
            "flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs transition-colors",
            "focus-visible:ring-2 focus-visible:ring-carmine-500 focus-visible:outline-none",
            layout.open ? "bg-carmine-100 font-semibold text-carmine-700" : "text-ink-600 hover:bg-neutral-100",
          )}
        >
          <LayoutIcon className="size-4" aria-hidden />
          {layout.label}
        </button>
      )}
      <ToolbarGroup label="More formatting" icon={<MoreHorizontalIcon />} closeOnPick>
        <ToolbarButton
          label="Strikethrough"
          active={editor.isActive("strike")}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <span className="line-through">S</span>
        </ToolbarButton>
        <ToolbarButton
          label="Inline code"
          active={editor.isActive("code")}
          onClick={() => editor.chain().focus().toggleCode().run()}
        >
          <span className="font-mono text-xs">&lt;&gt;</span>
        </ToolbarButton>
        <ToolbarButton
          label="Subscript"
          active={editor.isActive("subscript")}
          onClick={() => editor.chain().focus().toggleSubscript().run()}
        >
          x<sub className="text-[0.7em]">2</sub>
        </ToolbarButton>
        <ToolbarButton
          label="Superscript"
          active={editor.isActive("superscript")}
          onClick={() => editor.chain().focus().toggleSuperscript().run()}
        >
          x<sup className="text-[0.7em]">2</sup>
        </ToolbarButton>
        <ToolbarButton
          // Not a toggle, so aria-pressed stays false rather than lying about a
          // state this control does not have.
          label="Clear formatting"
          active={false}
          onClick={() => editor.chain().focus().unsetAllMarks().run()}
        >
          <RemoveFormattingIcon className="size-4" aria-hidden />
        </ToolbarButton>
        <ChangeCaseButton editor={editor} />
      </ToolbarGroup>
    </div>
  );
}

/** The block the caret is in, named as the Style group's trigger shows it. */
function currentBlock(editor: Editor): string {
  for (const level of [1, 2, 3] as const) {
    if (editor.isActive("heading", { level })) return `Heading ${level}`;
  }
  if (editor.isActive("blockquote")) return "Quote";
  if (editor.isActive("codeBlock")) return "Code block";
  return "Normal";
}

/** A toolbar button that opens a small group of further controls.
 *
 * The group's buttons keep their own names, so "Heading 1" is still the
 * Heading 1 button — it is simply one click further away than Bold. */
function ToolbarGroup({
  label,
  text,
  icon,
  wide,
  closeOnPick,
  children,
}: {
  label: string;
  text?: string;
  icon?: React.ReactNode;
  wide?: boolean;
  /** Close once a button inside is pressed: a style or an alignment is one
   *  choice. Insert stays open, since its buttons open pickers of their own. */
  closeOnPick?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // Set when the group closes because something in it was chosen: focus then
  // stays in the document (the command already put it there) instead of going
  // back to this button, which would swallow the next keystroke.
  const picked = useRef(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip label={label}>
        <PopoverTrigger
          aria-label={text && text !== label ? `${label}: ${text}` : label}
          onMouseDown={(event) => event.preventDefault()}
          className={cn(
            "flex h-8 shrink-0 items-center gap-1 rounded-sm px-2 text-[13px] text-ink-900 transition-colors",
            "hover:bg-carmine-50 focus-visible:outline-2 focus-visible:outline-carmine-500 aria-expanded:bg-carmine-50",
            wide && "min-w-24 justify-between",
          )}
        >
          {icon ? <span className="text-ink-600 [&_svg]:size-4">{icon}</span> : text}
          <ChevronDownIcon className="size-3 text-ink-600" aria-hidden />
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent
        className="flex max-w-[min(32rem,calc(100vw-2rem))] flex-wrap items-center gap-1"
        onClick={(event) => {
          // A button marked data-keep-open opens more of the group (a style's
          // options) rather than choosing something.
          if (closeOnPick && (event.target as HTMLElement).closest("button:not([data-keep-open])")) {
            picked.current = true;
            setOpen(false);
          }
        }}
        onCloseAutoFocus={(event) => {
          if (picked.current) event.preventDefault();
          picked.current = false;
        }}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

/** Word's Change Case, cycling upper → lower → title.
 *
 * One button rather than a menu: three items behind a dropdown is more clicks
 * than pressing one button up to three times, and the result is visible
 * immediately so cycling is self-explanatory.
 *
 * Disabled without a selection, because "change the case of nothing" has no
 * meaning and a control that silently does nothing is worse than one that says
 * it cannot.
 */
function ChangeCaseButton({ editor }: { editor: Editor }) {
  const { from, to } = editor.state.selection;
  const hasSelection = to > from;

  const apply = () => {
    const { from, to } = editor.state.selection;
    if (to <= from) return;

    const text = editor.state.doc.textBetween(from, to, "\n");
    const next =
      text === text.toUpperCase()
        ? "lower"
        : text === text.toLowerCase()
          ? "title"
          : "upper";

    // insertContentAt rather than a mark: case is the text, not a decoration on
    // it, so this genuinely rewrites the characters — and the selection is kept
    // so the button can be pressed again to cycle.
    editor
      .chain()
      .focus()
      .insertContentAt({ from, to }, changeCase(text, next))
      .setTextSelection({ from, to: from + text.length })
      .run();
  };

  return (
    <button
      type="button"
      aria-label="Change case"
      title="Change case (upper, lower, title)"
      disabled={!hasSelection}
      onMouseDown={(event) => event.preventDefault()}
      onClick={apply}
      className={cn(
        "flex h-8 min-w-8 shrink-0 items-center justify-center rounded-sm px-1.5 text-sm transition-colors",
        "hover:bg-carmine-50 focus-visible:outline-2 focus-visible:outline-carmine-500",
        "text-ink-600 disabled:opacity-40 disabled:hover:bg-transparent",
      )}
    >
      <span className="text-xs">Aa</span>
    </button>
  );
}
