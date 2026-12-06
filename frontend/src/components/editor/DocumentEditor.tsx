"use client";

import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import { EditorContent, useEditor, type JSONContent } from "@tiptap/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HistoryIcon, ListChecksIcon, LockIcon, MessageSquareIcon, MoreHorizontalIcon, PaperclipIcon } from "lucide-react";
import type { Editor } from "@tiptap/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ApiErrorMessage } from "@/components/documents/ApiErrorMessage";
import { Logo } from "@/components/Logo";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { IconButton } from "@/components/ui/icon-button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/tooltip";
import { ShareDialog } from "@/components/documents/ShareDialog";
import { AttachmentsPanel } from "@/components/editor/AttachmentsPanel";
import { CommentsPanel } from "@/components/editor/CommentsPanel";
import { DocumentOutline } from "@/components/editor/DocumentOutline";
import { DocumentStats } from "@/components/editor/DocumentStats";
import { ConnectionStatus } from "@/components/editor/ConnectionStatus";
import { EditorToolbar } from "@/components/editor/EditorToolbar";
import { ExportDialog } from "@/components/editor/ExportDialog";
import { PrintPreviewDialog } from "@/components/editor/PrintPreviewDialog";
import { AttachmentsOffNote, CollaborationOffNote } from "@/components/editor/FeatureNotes";
import { PublishDialog } from "@/components/editor/PublishDialog";
import { ImportFidelityBanner } from "@/components/editor/ImportFidelityBanner";
import { PublishedNote } from "@/components/editor/PublishedNote";
import { FindReplaceBar } from "@/components/editor/FindReplaceBar";
import { SidePanel, usePanel, type PanelId } from "@/components/editor/SidePanel";
import {
  PAGE_SIZE_LABELS,
  presetNameFor,
  pageSetupCss,
  withDefaults,
  type PageSetup,
} from "@/lib/editor/pageSetup";
import {
  PageIndicator,
  PaperLayer,
  switchView,
  useDocumentView,
  ViewToggle,
  type DocumentView,
} from "@/components/editor/PageView";
import {
  columns,
  describeSection,
  geometryOfSection,
  sectionSetupOf,
  type SectionSetup,
} from "@/lib/editor/sections";
import { pageName, SectionLayout, sectionAtCaret, sectionsIn } from "@/lib/editor/sectionLayout";
import { changesPageSetup, onlyPageSetup, PageSetupState, pageSetupIn } from "@/lib/editor/pageSetupState";
import { LayoutPanel } from "@/components/editor/LayoutPanel";
import { FormatInspector } from "@/components/editor/FormatInspector";
import { StyleDialog, StyleMenu, styleBoxText } from "@/components/editor/StyleMenu";
import { changesStyles, DocumentStyles, onlyStyles, REMOTE_STYLES, stylesIn } from "@/lib/editor/documentStyles";
import {
  hasOwnFormatting,
  newStyleId,
  styleAtSelection,
  stylesCss,
  headingsNumbered,
  topHeadingLevel,
  styleUsage,
  withDefaultStyles,
  type StyleDef,
  type Styles,
} from "@/lib/editor/styles";
import { syncStyles } from "@/lib/editor/stylesSync";
import { parseFontSize } from "@/lib/editor/fontSize";
import { useToast } from "@/components/ui/toast";
import type { Transaction } from "@tiptap/pm/state";
import {
  HeaderFooterBar,
  HeaderFooterOverlay,
  SheetEdges,
  useHeaderFooterSync,
  type HeaderFooterTarget,
} from "@/components/editor/HeaderFooter";
import {
  headerFooterPrintCss,
  withHeaderFooterDefaults,
  type HeaderFooter,
} from "@/lib/editor/headerFooter";
import { HistoryDialog } from "@/components/editor/HistoryDialog";
import { SaveStatus } from "@/components/editor/SaveStatus";
import { ShortcutsDialog } from "@/components/editor/ShortcutsDialog";
import { SlashMenu } from "@/components/editor/SlashMenu";
import { useTemplateToggle } from "@/components/editor/TemplateToggle";
import { TableControls } from "@/components/editor/TableControls";
import { updateDocument, type DocumentPatch } from "@/lib/api/documents";
import type { DocumentDetail, ImportReport, StylesWire, TipTapDoc } from "@/lib/api/types";
import { takeImportReport } from "@/lib/editor/importReport";
// Aliased: TipTap's Collaboration extension already owns that name here.
import type { Collaboration as CollaborationState } from "@/lib/collab/useCollaboration";
import { cursorColor } from "@/lib/collab/color";
import { decideOnSync } from "@/lib/collab/reconcile";
import { useCollaboration } from "@/lib/collab/useCollaboration";
import { CommentHighlights } from "@/lib/editor/commentHighlights";
import { FindReplace } from "@/lib/editor/findReplace";
import { baseExtensions } from "@/lib/editor/extensions";
import { listById, ListNumbering, type PastedList } from "@/lib/editor/listNumbering";
import { Autoformat, undoFired, type Fired } from "@/lib/editor/autoformat";
import { ParagraphFormat } from "@/lib/editor/paragraphFormat";
import { isSuggesting, Suggestions } from "@/lib/editor/suggestions";
import { ParagraphDialog } from "@/components/editor/ParagraphControls";
import { Ruler } from "@/components/editor/Ruler";
import { ReviewPanel } from "@/components/editor/ReviewPanel";
import { suggestionsIn } from "@/lib/editor/review";
import { loadPreferences, preferences, updatePreferences } from "@/lib/preferences";
import { NumberingChip } from "@/components/editor/NumberingChip";
import { Pagination, pagesOf, type PageGeometry } from "@/lib/editor/pagination";
import { PrintRange } from "@/lib/editor/printRangeDom";
import { useAutosave } from "@/lib/hooks/useAutosave";

/** The sheet the pagination measures against, in CSS pixels. */
function geometryOf(setup: PageSetup | SectionSetup): PageGeometry {
  return { ...geometryOfSection(setup), gap: 24 };
}

/** Named pages for print, one per section: each prints on its own paper. */
function sectionPrintCss(sections: { setup: SectionSetup }[]) {
  if (sections.length < 2) return "";
  return sections
    .map(({ setup }, i) => {
      const m = setup.margins;
      return `@page ${pageName(i)} { size: ${setup.size} ${setup.orientation}; margin: ${m.top}in ${m.right}in ${m.bottom}in ${m.left}in; }`;
    })
    .join("\n");
}

/** Whether the document itself may be changed.
 *
 * `comment` is not editing: a commenter writes in the panel and never in the
 * document. This mirrors the backend's `can_edit`, which is the real boundary —
 * a PATCH from anyone else gets a 404 whatever this returns. */
function canEdit(document: DocumentDetail) {
  return document.permission === "owner" || document.permission === "edit";
}

/** The editor itself, mounted only once collaboration has resolved one way or
 *  the other.
 *
 *  That is the whole reason this is a separate component. When the collaboration
 *  state arrived while this was already mounted, the extension list changed,
 *  TipTap tore the editor down and built a new one — and everything typed in the
 *  intervening seconds went with it. Deciding first and mounting once means the
 *  editor is built with its final configuration and never rebuilt. */
function DocumentEditorSurface({
  document,
  collab,
}: {
  document: DocumentDetail;
  collab: CollaborationState;
}) {
  const router = useRouter();
  // Who may type in the document: editors, and suggesters (#63), whose every
  // change is recorded as a suggestion. Only editors change the rest: the
  // title, layout, headers and footers, styles, attachments, versions.
  const suggestOnly = document.permission === "suggest";
  const editable = canEdit(document) || suggestOnly;
  const fullEdit = canEdit(document);
  const [title, setTitle] = useState(document.title);
  // Set when a highlight in the document is clicked, so the panel can bring
  // that thread to the reader rather than making them find it.
  const [openComment, setOpenComment] = useState<string | null>(null);
  // Raised by Ctrl+F and by the Find button. Held here because both need it.
  const [finding, setFinding] = useState(false);
  // Bumped after a publish so the last-published line re-reads itself.
  const [publishedTick, setPublishedTick] = useState(0);
  // Set once, from sessionStorage, if this page load is the one landing
  // straight after a `.docx` import that couldn't keep everything — see
  // importReport.ts. null forever after either the import had nothing to
  // report or the banner has been dismissed.
  const [importReport, setImportReport] = useState<ImportReport | null>(null);
  useEffect(() => {
    setImportReport(takeImportReport(document.id));
  }, [document.id]);
  // Dialogs opened from the More menu, which cannot be their own triggers.
  const [exporting, setExporting] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [showingShortcuts, setShowingShortcuts] = useState(false);
  const template = useTemplateToggle(document.id, document.is_template);
  // The right-hand panel: one at a time, remembered per browser.
  // Layout is for those who may change the document's pages.
  const available: PanelId[] = [
    "comments",
    // Everyone sees the suggestions; the owner and editors accept them.
    "review",
    ...(document.attachments_enabled ? (["attachments"] as const) : []),
    ...(canEdit(document) ? (["layout"] as const) : []),
    // Anyone may ask why text looks as it does; only editors get the resets.
    "format",
  ];
  const { panel, setPanel, toggle: togglePanel } = usePanel(available);
  // Clean view (#64): the text as if every suggestion were accepted. Only how
  // it looks; reading, not editing, while it is on.
  const [clean, setClean] = useState(false);
  // Clicking a highlighted passage brings its thread forward, so the panel
  // has to be the one showing.
  useEffect(() => {
    if (openComment) setPanel("comments");
  }, [openComment, setPanel]);

  // A review applied since the last save (#65), counted until it is saved.
  const pendingReview = useRef<{ accepted: number; rejected: number } | null>(null);

  const save = useCallback(
    async (patch: DocumentPatch, init?: RequestInit) => {
      const saved = await updateDocument(document.id, patch, init);
      if (patch.review) pendingReview.current = null;

      // Only for a rename, and only after it succeeded. The dashboard shows
      // titles, and Next serves it from the client Router Cache — prefetched
      // when this page loaded, so from before the rename. Without this,
      // renaming and clicking straight back showed the old title.
      //
      // Not done for content saves: nothing outside this page displays the body,
      // and refreshing on every keystroke batch would re-run the server render
      // mid-edit for no one's benefit.
      if (patch.title !== undefined) router.refresh();

      return saved;
    },
    [document.id, router],
  );
  const { status, error, schedule, flush, discard } = useAutosave({ save });

  // Held in state as well as saved, so the page redraws as the setting changes
  // rather than after the round trip. Seeded from the document, widened once
  // here: null from the API means "never set up", and everything below wants a
  // complete setup rather than a question.
  // The document's paragraph styles, kept in the editor's state (so a change
  // is one undo step) and mirrored here for the stylesheet and the menu.
  const [styles, setStyles] = useState<Styles>(() => withDefaultStyles(document.styles as Styles | null));
  const [styleDialog, setStyleDialog] = useState<{ open: boolean; id: string | null; draft: StyleDef }>({
    open: false,
    id: null,
    draft: { name: "New style" },
  });

  const [pageSetup, setPageSetup] = useState<PageSetup>(() =>
    withDefaults(document.page_setup),
  );

  // The editor, for the setup changes made before it exists in this scope.
  const editorRef = useRef<Editor | null>(null);

  /** Changes the document's page setup as an editing step (pageSetupState.ts):
   *  one step of the undo history, unless `history` is false. The state and
   *  the save follow from the transaction, below, so undo saves too. */
  const changePageSetup = useCallback(
    (next: PageSetup, options?: { history?: boolean }) => {
      const current = editorRef.current;
      if (current && !current.isDestroyed) {
        current.commands.changePageSetup(next, options);
        return;
      }
      setPageSetup(next);
      // Through the same autosave as everything else, so it is debounced with
      // the typing around it and flushed on unload by machinery that already
      // works.
      schedule({ page_setup: next });
    },
    [schedule],
  );

  // Page view or continuous, remembered per browser.
  const { view, setView } = useDocumentView();
  const toast = useToast();

  // Headers and footers live in the page setup and save with it.
  const headerFooter = useMemo(
    () => withHeaderFooterDefaults(pageSetup.header_footer),
    [pageSetup.header_footer],
  );
  const changeHeaderFooter = useCallback(
    (next: HeaderFooter, options?: { history?: boolean }) =>
      changePageSetup({ ...pageSetup, header_footer: next }, options),
    [changePageSetup, pageSetup],
  );
  // The header or footer open for editing, if any, and the place in it last
  // typed in, which the bar's Page x of y and Date insert into.
  const [hfTarget, setHfTarget] = useState<HeaderFooterTarget | null>(null);
  const hfSlot = useRef<Editor | null>(null);
  const sheetArea = useRef<HTMLDivElement>(null);
  // The paste toast, set once the editor exists (it needs the editor).
  const pastedList = useRef<((list: PastedList) => void) | null>(null);
  // An edit Suggest mode could not record: said once in a while, not on
  // every keystroke.
  const refusedSuggestion = useRef<(() => void) | null>(null);
  // Who suggestions are recorded as: the signed-in person, once known.
  const suggestAuthor = useRef({ id: "", name: "Someone" });
  suggestAuthor.current = { id: collab.user?.id ?? "", name: collab.user?.display_name || "Someone" };
  // The first-time autoformat toast, likewise.
  const autoformatFired = useRef<((fired: Fired) => void) | null>(null);

  const editor = useEditor({
    extensions: [
      // Shared with editorSchema.test.ts, which asserts this schema matches
      // editor-schema.json. Reading the same array is what stops the contract
      // describing an editor nobody renders.
      ...baseExtensions({ withHistory: !collab.enabled }),
      // Not part of baseExtensions, deliberately: that array is the schema
      // contract checked against editor-schema.json, and this contributes no
      // nodes and no marks. Highlights are decorations — a view-layer overlay
      // that never touches content, which is exactly why a commenter who may
      // not write the document can still see and make them.
      CommentHighlights.configure({ onSelect: (id) => setOpenComment(id) }),
      // Also outside baseExtensions, and for the same reason: find draws
      // decorations and contributes no nodes or marks. Searching a document
      // must not be able to change it, and a decoration cannot.
      FindReplace,
      // Page view. Decorations only, so it is outside baseExtensions too: the
      // pages are drawn over the document and never stored in it. Starts with
      // the sheet as loaded; changes reach it through setPagination below.
      Pagination.configure({ ...geometryOf(pageSetup), enabled: view === "page", headerFooter }),
      // Print preview's page range (#69, E12): decorations only, like the
      // two above, toggled by PrintPreviewDialog around a single
      // window.print() call and never otherwise on.
      PrintRange,
      // The page setup as part of the editing state: changes undo with Ctrl+Z.
      PageSetupState.configure({ initial: pageSetup }),
      // The styles, likewise: changing one is an editing step.
      DocumentStyles.configure({ initial: styles }),
      // Continue, restart and start-at for numbered lists, and a paste that
      // never renumbers: the pasted list keeps its numbers, and the toast
      // offers to continue it instead.
      ListNumbering.configure({ onPastedList: (list) => pastedList.current?.(list) }),
      // Autoformat: each rule asks the person's preferences before it fires,
      // and the first time each fires it says so, with Undo and Turn off.
      // Tab, Shift+Tab and tabs drawn to their stops.
      ParagraphFormat,
      // Suggest mode: edits recorded as suggestions, with who made them.
      Suggestions.configure({
        author: () => ({ id: suggestAuthor.current.id, name: suggestAuthor.current.name }),
        // Someone who may only suggest is always suggesting (#63).
        locked: document.permission === "suggest",
        onRefused: () => refusedSuggestion.current?.(),
      }),
      Autoformat.configure({
        isOn: (id) => !preferences().autoformat.off.includes(id),
        onFired: (fired) => autoformatFired.current?.(fired),
      }),
      // Each section's text at its own width, when there is more than one.
      SectionLayout.configure({ base: sectionSetupOf(pageSetup) }),
      ...(collab.enabled && collab.doc
        ? [
            Collaboration.configure({ document: collab.doc }),
            CollaborationCaret.configure({
              provider: collab.provider,
              // The signed-in user, not the document's owner. Labelling every
              // caret with the owner meant that on a shared document everyone
              // appeared as the person who created it.
              user: {
                name: collab.user?.display_name || "Someone",
                color: cursorColor(collab.user?.id ?? ""),
              },
            }),
          ]
        : []),
    ],
    // Seeded once, and only when editing alone. Re-seeding from props on
    // re-render would move the caret out from under the user: from mount onward
    // the editor owns its own content.
    //
    // Under collaboration the Y.Doc is the source of truth, and seeding here as
    // well would insert the document a second time — once from props and once
    // from the room. The room is seeded separately, after sync, and only if it
    // is genuinely empty.
    //
    // The cast is the one place the loose wire type meets TipTap's own. Our
    // TipTapDoc deliberately does not restate the node tree — the backend
    // validates every write against it — so nothing here can narrow it
    // truthfully; TipTap rejects malformed content at parse time regardless.
    content: collab.enabled ? undefined : (document.content as JSONContent),
    editable,
    // TipTap renders synchronously by default, producing server markup the
    // client cannot match. Required for any editor inside a Server Component
    // tree, which this always is.
    immediatelyRender: false,
    // TipTap 3 stops re-rendering on every transaction by default. The toolbar,
    // formatting controls and table controls read `editor.isActive(...)` while
    // rendering, so without this Bold would stop lighting up under the caret.
    // This keeps TipTap 2's behaviour; moving those reads to useEditorState is
    // the optimisation, not the upgrade.
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        // No padding of its own any more. The sheet around it carries the
        // document's margins, and padding here would add to them -- an inch
        // of margin plus a quarter of editor chrome is not an inch.
        class: "folium-prose min-h-[40vh] outline-none",
        // ProseMirror sets only contenteditable, which confers no role of its
        // own — assistive technology and role-based test queries alike see a
        // plain div. Declaring textbox + aria-multiline is the documented
        // pattern for a rich-text region, and makes the editor addressable by
        // what it is rather than by a CSS class.
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Document body",
      },
    },
    onUpdate: ({ editor, transaction }) => {
      // Yjs applies remote edits as transactions here too. Without this filter
      // every connected client would PATCH every keystroke everyone typed,
      // multiplying writes by the number of people in the room and racing them
      // against each other.
      if (collab.enabled && transaction.getMeta("y-sync$")) return;
      // Only a change to the document is an edit. TipTap also emits `update`
      // with an empty transaction from `setEditable` and `setOptions`, and
      // saving on one of those writes the loaded content back unprompted.
      if (!transaction.docChanged) return;
      // A page setup change is saved as one (below), not as content.
      if (onlyPageSetup(transaction) || onlyStyles(transaction)) return;
      schedule({ content: editor.getJSON() as TipTapDoc });
    },
  },
  // Constant for this component's lifetime: it mounts only after collaboration
  // has resolved, so these never change and the editor is never rebuilt. Listed
  // anyway, because the configuration above genuinely depends on them.
  [collab.enabled, collab.doc, collab.provider]);

  useEffect(() => {
    if (!editor) return;
    // Permission cannot change without a fresh server render today, but keeping
    // these in step means a future change cannot leave an editable editor on a
    // document the backend will refuse to save.
    // `false`: toggling editability is not an edit. TipTap's default emits an
    // `update`, which the handler above used to take for one — so every open
    // of a document saved it, and a version restored in the next 800ms was
    // overwritten by that save.
    // Not while a header is open: the body steps back and only the header
    // takes typing.
    editor.setEditable(editable && !hfTarget && !clean, false);
  }, [editable, editor, hfTarget, clean]);
  // How many suggestions the document holds, for the Review button.
  const suggestionCount = useMemo(() => (editor ? suggestionsIn(editor.state.doc).length : 0),
    // The document is what it is counted from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, editor?.state.doc]);

  useHeaderFooterSync(editor, headerFooter);

  const closeHeaderFooter = useCallback(() => {
    setHfTarget(null);
    hfSlot.current = null;
    editor?.commands.focus(null, { scrollIntoView: false });
  }, [editor]);

  /** Opens a header for editing: the one double-clicked, or page one's. */
  const openHeaderFooter = (target: HeaderFooterTarget) => {
    if (!fullEdit) return;
    if (view !== "page") setView("page");
    setHfTarget(target);
  };

  // A new paper size, orientation or margins: measure the pages again.
  // Style changes, undos and collaborators' included, reach the stylesheet
  // here — and the server, unless a collaborator made them (they saved it).
  useEffect(() => {
    if (!editor) return;
    const onTransaction = ({ transaction }: { transaction: Transaction }) => {
      if (!changesStyles(transaction)) return;
      const next = stylesIn(editor.state);
      setStyles(next);
      if (!transaction.getMeta(REMOTE_STYLES)) schedule({ styles: next as StylesWire });
    };
    editor.on("transaction", onTransaction);
    return () => {
      editor.off("transaction", onTransaction);
    };
  }, [editor, schedule]);

  // With collaboration on, styles travel through the room too.
  useEffect(() => {
    if (!collab.enabled || !collab.doc || !collab.provider || !editor) return;
    const told = (change: { by: string; style: string } | null) => {
      if (change) toast({ message: `${change.by} changed ${change.style}` });
    };
    const me = collab.user?.display_name || "Someone";
    // A reader follows the room's styles from the start and never writes them,
    // so it has no need to wait for the room — and must not seed it.
    if (!fullEdit) {
      const stop = syncStyles(editor, collab.doc, me, told, false);
      return stop;
    }
    let stop: (() => void) | null = null;
    const start = (synced: boolean) => {
      if (!synced || stop) return;
      stop = syncStyles(editor, collab.doc!, me, told);
    };
    collab.provider.on("synced", start);
    return () => {
      collab.provider?.off("synced", start);
      stop?.();
    };
    // toast is stable; listed values are what the connection depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collab.enabled, collab.doc, collab.provider, editor, fullEdit]);

  useEffect(() => {
    if (!editor) return;
    pastedList.current = (list) => {
      const range = list.first === list.last ? `${list.first}` : `${list.first}–${list.last}`;
      toast({
        message: `Pasted list kept its own numbers (${range})`,
        actions:
          list.continueAt != null
            ? [
                {
                  label: `Continue from ${list.continueAt - 1}`,
                  onClick: () => {
                    const at = listById(editor.state.doc, list.listId);
                    if (at) editor.chain().focus(null, { scrollIntoView: false }).continueList(at.pos).run();
                  },
                },
              ]
            : undefined,
      });
    };
    return () => {
      pastedList.current = null;
    };
    // toast is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  // Autoformat: the person's rules, and the toast the first time each fires.
  useEffect(() => {
    void loadPreferences();
  }, []);
  useEffect(() => {
    if (!editor) return;
    autoformatFired.current = (fired) => {
      const { rule } = fired;
      // Once per rule per person: after that it happens quietly, and Ctrl+Z or
      // Backspace straight after undoes it.
      if (preferences().autoformat.announced.includes(rule.id)) return;
      void updatePreferences((p) => ({
        ...p,
        autoformat: { ...p.autoformat, announced: [...p.autoformat.announced, rule.id] },
      })).catch(() => undefined);
      const undo = () => {
        if (!undoFired(editor, fired)) toast({ message: "The text has changed since. Use Ctrl+Z to undo it." });
        editor.commands.focus(null, { scrollIntoView: false });
      };
      toast({
        message: rule.changed,
        actions: [
          { label: "Undo", onClick: undo },
          {
            label: "Turn off",
            onClick: () => {
              undo();
              const turnOn = () =>
                void updatePreferences((p) => ({
                  ...p,
                  autoformat: { ...p.autoformat, off: p.autoformat.off.filter((id) => id !== rule.id) },
                })).catch(() => undefined);
              updatePreferences((p) => ({
                ...p,
                autoformat: { ...p.autoformat, off: [...new Set([...p.autoformat.off, rule.id])] },
              })).then(
                () =>
                  toast({
                    message: `${rule.name} autoformat off`,
                    actions: [
                      { label: "Undo", onClick: turnOn },
                      { label: "Settings", onClick: () => router.push("/preferences") },
                    ],
                  }),
                () => toast({ message: "Could not turn it off. Try again in Preferences." }),
              );
            },
          },
        ],
      });
    };
    return () => {
      autoformatFired.current = null;
    };
    // toast and router are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  // The Paragraph dialog, from the spacing menu or Ctrl+Alt+P.
  const [paragraphDialog, setParagraphDialog] = useState(false);
  useEffect(() => {
    if (!fullEdit) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.altKey && !event.shiftKey && !event.metaKey && event.code === "KeyP") {
        event.preventDefault();
        setParagraphDialog(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullEdit]);
  const sheetScroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let last = 0;
    refusedSuggestion.current = () => {
      if (Date.now() - last < 8000) return;
      last = Date.now();
      toast({
        message: "Suggest mode records text and formatting. New paragraphs, lists and headings can't be suggested yet.",
      });
    };
    return () => {
      refusedSuggestion.current = null;
    };
    // toast is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ctrl+Alt+I opens or closes the Format Inspector. Not Ctrl+Shift+I, which
  // Chrome and Edge keep for their developer tools before a page sees it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.altKey && !event.shiftKey && !event.metaKey && event.code === "KeyI") {
        event.preventDefault();
        togglePanel("format");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePanel]);

  /** Changes styles as one undo step, with a toast offering Undo. */
  const changeStyles = (next: Styles, message: string) => {
    if (!editor?.commands.setStyles(next)) return;
    toast({ message, actions: [{ label: "Undo", onClick: () => editor.chain().focus().undo().run() }] });
  };
  const usage = editor ? styleUsage(editor.state.doc) : {};
  const changedMessage = (id: string, name: string) => {
    const n = usage[id] ?? 0;
    return `${name} changed · ${n} paragraph${n === 1 ? "" : "s"} updated`;
  };
  /** The formatting at the selection, as a style: where a new one starts. */
  const draftFromSelection = (): StyleDef => {
    const at = editor ? styleAtSelection(editor.state) : null;
    const attrs = editor?.getAttributes("textStyle") ?? {};
    const draft: StyleDef = { name: "New style" };
    if (at && at !== "mixed") draft.based_on = at;
    if (attrs.fontFamily) draft.font_family = attrs.fontFamily as string;
    const size = parseFontSize(attrs.fontSize as string | undefined);
    if (size) draft.font_size = size;
    if (editor?.isActive("bold")) draft.font_weight = 700;
    if (editor?.isActive("italic")) draft.italic = true;
    return draft;
  };

  // Page setup changes, undos included, reach the page and the server here.
  useEffect(() => {
    editorRef.current = editor;
    if (!editor) return;
    const onTransaction = ({ transaction }: { transaction: Transaction }) => {
      if (!changesPageSetup(transaction)) return;
      const next = pageSetupIn(editor.state);
      if (!next) return;
      setPageSetup(next);
      schedule({ page_setup: next });
    };
    editor.on("transaction", onTransaction);
    return () => {
      editor.off("transaction", onTransaction);
    };
  }, [editor, schedule]);

  // Keyed on the paper alone: a header edit also changes the page setup, and
  // must not make every page be measured again.
  const geometry = useMemo(
    () => geometryOf({ size: pageSetup.size, orientation: pageSetup.orientation, margins: pageSetup.margins }),
    [pageSetup.size, pageSetup.orientation, pageSetup.margins],
  );
  useEffect(() => {
    editor?.commands.setPagination({ geometry });
    editor?.commands.setSectionBase(
      sectionSetupOf({ size: pageSetup.size, orientation: pageSetup.orientation, margins: pageSetup.margins }),
    );
    // Keyed on geometry, which follows exactly these three.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, geometry]);

  // Sections, read from the document on every render (cheap: top-level only).
  const sections = editor ? sectionsIn(editor.state) : [];
  const caretSection = editor ? sectionAtCaret(editor.state) : null;
  const layout = sections.length > 1 ? columns(sections.map((s) => geometryOfSection(s.setup))) : null;
  // The page setup the toolbar shows and changes: the caret's section's.
  const shownSetup: PageSetup =
    caretSection && caretSection.index > 0 ? { ...pageSetup, ...caretSection.section.setup } : pageSetup;
  /** Changes one section's paper or margins: the document's own setup for the
   *  first, its break for any other. One undo step either way, and a moment
   *  to take it back when the paper itself changed, which moves every page. */
  const changeSection = (index: number, next: SectionSetup) => {
    const before = (sections[index] ?? { setup: pageSetup }).setup;
    if (index > 0) editor?.commands.setSectionSetup(index, next);
    else changePageSetup({ ...pageSetup, ...next });
    if (before.size !== next.size || before.orientation !== next.orientation) {
      toast({
        message: `${sections.length > 1 ? `Section ${index + 1}: paper` : "Paper"} changed to ${describeSection(next)}`,
        actions: [{ label: "Undo", onClick: () => editor?.chain().focus().undo().run() }],
      });
    }
  };

  // Where the first header and the last footer go.
  const pages = editor ? pagesOf(editor.state) : null;
  const lastSection = pages?.pageSections.at(-1) ?? 0;
  // Which pages each section runs over, in page view.
  const pageRanges = sections.map((_, i) => {
    const numbers = (pages?.pageSections ?? []).flatMap((s, p) => (s === i ? [p + 1] : []));
    if (!numbers.length) return "";
    return numbers.length === 1 ? `Page ${numbers[0]}` : `Pages ${numbers[0]}–${numbers.at(-1)}`;
  });  const edgeOf = (index: number, which: "top" | "bottom") => {
    const g = geometryOfSection((sections[index] ?? { setup: pageSetup }).setup);
    if (layout) {
      const c = layout.columns[index];
      return { margin: which === "top" ? g.marginTop : g.marginBottom, left: c.left, width: c.width };
    }
    return {
      margin: which === "top" ? g.marginTop : g.marginBottom,
      left: g.marginLeft,
      width: g.pageWidth - g.marginLeft - g.marginRight,
    };
  };

  // The stored view arrives after mount; the switch arrives from the status
  // bar and the More menu. Either way the caret stays where it is on screen.
  useEffect(() => {
    if (editor) switchView(editor, view);
  }, [editor, view]);

  const changeView = (next: DocumentView) => {
    setView(next);
    // Back to the text, without scrolling to it: switchView keeps it in place.
    editor?.commands.focus(null, { scrollIntoView: false });
  };

  useEffect(() => {
    if (!collab.enabled || !collab.provider || !editor || !editable) return;

    // Reconcile the room and the database — but only after the provider says it
    // has synced.
    //
    // This is the trap the whole feature turns on. Before sync, every client's
    // Y.Doc is empty, so seeding on mount means each one inserts the document
    // and the text appears two or three times. After sync, "empty" means
    // genuinely empty: nobody has ever opened this document collaboratively,
    // and the copy in Postgres is the one to start from.
    const reconcile = (synced: boolean) => {
      if (!synced) return;

      const roomContent = editor.getJSON() as TipTapDoc;
      switch (decideOnSync(editor.isEmpty, roomContent, document.content)) {
        case "seed":
          // emitUpdate: false, as TipTap 2 did by default. Seeding is loading
          // the document, not editing it, and must not schedule a save.
          editor.commands.setContent(document.content as JSONContent, { emitUpdate: false });
          break;
        case "save":
          // The room is ahead of the database — everyone left before autosave
          // fired. Through the normal save path, so Phase 3 snapshots it like
          // any other edit rather than smuggling content past version history.
          schedule({ content: roomContent });
          break;
        case "none":
          break;
      }
    };

    collab.provider.on("synced", reconcile);
    return () => collab.provider?.off("synced", reconcile);
  }, [collab.enabled, collab.provider, editor, editable, document.content, schedule]);

  useEffect(() => {
    if (!editable) return;

    // Two listeners, not one: beforeunload does not fire when mobile Safari
    // discards a backgrounded tab, and visibilitychange does not fire on a
    // same-tab navigation in every browser. Both are cheap, and flush() is a
    // no-op when nothing is pending.
    const onBeforeUnload = () => flush();
    const onVisibilityChange = () => {
      // `document` here is the prop, so the global needs qualifying.
      if (window.document.visibilityState === "hidden") flush();
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    window.document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [editable, flush]);

  const onTitleChange = (value: string) => {
    setTitle(value);
    // A blank title is a 422 from the backend, so it is never sent. The input
    // stays empty while typing — clearing it to retype is normal — and reverts
    // on blur.
    if (value.trim() !== "") schedule({ title: value });
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink-900 print:block print:min-h-0 print:bg-transparent">
      {/* E1 top bar (Frontend Specification §2.6): the document's name and
          state on the left, its actions on the right, Share as the one
          primary. Hidden in print, which gets its own heading below. */}
      <header
        data-print-hide
        className="flex min-h-13 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-paper px-4 py-1.5"
      >
        <Link href="/dashboard" prefetch={false} aria-label="Folium home" className="shrink-0 rounded-sm">
          <Logo size="sm" withWordmark={false} />
        </Link>

        <div className="flex min-w-0 flex-1 flex-col">
          {fullEdit ? (
            <input
              value={title}
              aria-label="Document title"
              onChange={(event) => onTitleChange(event.target.value)}
              onBlur={() => title.trim() === "" && setTitle(document.title)}
              className="w-full max-w-xl min-w-0 rounded-sm border border-transparent px-1 text-[15px] font-semibold text-ink-900 hover:border-line focus-visible:border-carmine-500 focus-visible:outline-none"
            />
          ) : (
            <h1 className="truncate px-1 text-[15px] font-semibold text-ink-900">{document.title}</h1>
          )}
          <div className="flex flex-wrap items-center gap-x-2 px-1 text-small text-ink-600">
            <Link
              href="/dashboard"
              // Not prefetched, deliberately. A prefetch of the dashboard happens
              // when this page loads — before anything is renamed — and Next would
              // then serve that payload on click, showing the old title.
              prefetch={false}
              className="hover:text-carmine-500"
            >
              Documents
            </Link>
            {editable && (
              <>
                <span aria-hidden>·</span>
                <SaveStatus status={status} />
              </>
            )}
            {/* Only when there is a room to be connected to. With collaboration off
                there is nothing to report, and an indicator would imply otherwise. */}
            {collab.enabled && <ConnectionStatus status={collab.status} />}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label={`Review suggestions (${suggestionCount})`}
            aria-pressed={panel === "review"}
            title="Review suggestions"
            onClick={() => togglePanel("review")}
            className={[
              "inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] focus-visible:outline-2 focus-visible:outline-carmine-500",
              panel === "review" ? "bg-carmine-100 font-semibold text-carmine-700" : "text-ink-600 hover:bg-carmine-50",
            ].join(" ")}
          >
            <ListChecksIcon className="size-4" aria-hidden />
            <span className="hidden sm:inline">Review</span>
            {suggestionCount > 0 && (
              <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-carmine-500 px-1 text-[11px] font-semibold text-on-carmine">
                {suggestionCount}
              </span>
            )}
          </button>
          <IconButton
            label="Comments"
            pressed={panel === "comments"}
            onClick={() => togglePanel("comments")}
          >
            <MessageSquareIcon />
          </IconButton>
          {document.attachments_enabled && (
            <IconButton
              label="Attachments"
              pressed={panel === "attachments"}
              onClick={() => togglePanel("attachments")}
            >
              <PaperclipIcon />
            </IconButton>
          )}
          <HistoryDialog
            documentId={document.id}
            canEdit={fullEdit}
            trigger={
              <IconButton label="Version history">
                <HistoryIcon />
              </IconButton>
            }
            onRestored={(content) => {
              // The one place the editor takes content after mount.
              //
              // 2C-ii seeds `content` once and never re-seeds from props, because
              // a re-render would move the caret out from under whoever is typing.
              // A restore is the legitimate exception: the content genuinely
              // changed, at this user's explicit request.
              //
              // A content save still waiting in the debounce holds the text from
              // *before* the restore; left alone, it would fire and undo it.
              discard("content");
              // emitUpdate: false — the restore route already wrote this content.
              editor?.commands.setContent(content as JSONContent, { emitUpdate: false });
            }}
          />

          {/* Owners and editors, and only where the deployment has a GitHub
              token; the dialog decides both, and the backend decides again. */}
          <PublishDialog
            documentId={document.id}
            permission={document.permission}
            content={editor?.getJSON()}
            onPublished={() => setPublishedTick((n) => n + 1)}
          />

          <Menu>
            <Tooltip label="More">
              <MenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="More document actions" className="rounded-sm">
                  <MoreHorizontalIcon />
                </Button>
              </MenuTrigger>
            </Tooltip>
            <MenuContent align="end">
              {/* Offered whatever the permission: exporting is reading. */}
              <MenuItem onSelect={() => setExporting(true)}>Export…</MenuItem>
              {/* Its own item (Screen Flow plan §6), not nested in Export:
                  Export's own PDF button opens this same dialog. */}
              <MenuItem onSelect={() => setPrintPreviewOpen(true)}>Print preview…</MenuItem>
              {/* Ctrl+F is the shortcut people already have, but it is the
                  browser's being taken over — so it is also offered here. */}
              <MenuItem shortcut="Ctrl+F" onSelect={() => setFinding(true)}>
                Find
              </MenuItem>
              {fullEdit && (
                <MenuItem onSelect={() => setPanel("layout")}>Layout</MenuItem>
              )}
              <MenuItem onSelect={() => setPanel("format")}>Format inspector</MenuItem>
              {editable && !suggestOnly && editor && (
                <MenuItem onSelect={() => editor.chain().focus().setSuggesting(!isSuggesting(editor.state)).run()}>
                  {isSuggesting(editor.state) ? "Stop suggesting" : "Suggest changes"}
                </MenuItem>
              )}
              {fullEdit && (
                <MenuItem onSelect={() => openHeaderFooter({ kind: "header", page: 1 })}>
                  Header &amp; footer
                </MenuItem>
              )}
              <MenuItem onSelect={() => changeView(view === "page" ? "continuous" : "page")}>
                {view === "page" ? "Continuous view" : "Page view"}
              </MenuItem>
              <MenuItem onSelect={() => setShowingShortcuts(true)}>Keyboard shortcuts</MenuItem>
              {/* Owners only: the backend answers 404 to anyone else. */}
              {document.permission === "owner" && (
                <>
                  <MenuSeparator />
                  <MenuItem disabled={template.busy} onSelect={() => void template.toggle()}>
                    {template.isTemplate ? "Stop offering as a template" : "Save as template"}
                  </MenuItem>
                </>
              )}
            </MenuContent>
          </Menu>
          <ExportDialog
            documentId={document.id}
            content={editor?.getJSON()}
            open={exporting}
            onOpenChange={setExporting}
            trigger={null}
            onPrintPreview={() => setPrintPreviewOpen(true)}
          />
          <PrintPreviewDialog
            editor={editor}
            open={printPreviewOpen}
            onOpenChange={setPrintPreviewOpen}
            view={view}
            onRequirePageView={() => changeView("page")}
            documentTitle={title}
            headerFooter={headerFooter}
          />
          <ShortcutsDialog open={showingShortcuts} onOpenChange={setShowingShortcuts} trigger={null} />
          <StyleDialog
            open={styleDialog.open}
            onOpenChange={(open) => setStyleDialog((d) => ({ ...d, open }))}
            styles={styles}
            id={styleDialog.id}
            draft={styleDialog.draft}
            usage={styleDialog.id ? (usage[styleDialog.id] ?? 0) : 0}
            onSave={(id, style) => {
              setStyleDialog((d) => ({ ...d, open: false }));
              if (id) {
                changeStyles({ ...styles, [id]: style }, changedMessage(id, style.name));
              } else {
                const newId = newStyleId(styles, style.name);
                changeStyles({ ...styles, [newId]: style }, `${style.name} created`);
                editor?.chain().focus().applyStyle(newId).run();
              }
            }}
          />

          <NotificationBell />

          {/* Owners only, not editors: the backend answers 404 to share mutations
              from anyone but the owner. */}
          {document.permission === "owner" && (
            <ShareDialog documentId={document.id} trigger={<Button className="ml-1">Share</Button>} />
          )}
        </div>
      </header>

      {editor && editable && (
        <div data-print-hide className="border-b border-line bg-paper">
          <EditorToolbar
            editor={editor}
            documentId={document.id}
            styles={{
              label: styleBoxText(styles, styleAtSelection(editor.state), false),
              own: hasOwnFormatting(editor.state),
              onInspect: () => setPanel("format"),
              menu: (
                <StyleMenu
                  editor={editor}
                  styles={styles}
                  usage={usage}
                  onChangeStyles={(next, message) => changeStyles(next, message)}
                  onModify={(id) =>
                    setStyleDialog({ open: true, id, draft: id ? styles[id] : draftFromSelection() })
                  }
                />
              ),
            }}
            paragraph={fullEdit ? { onOpenSettings: () => setParagraphDialog(true) } : undefined}
            suggest={{
              on: isSuggesting(editor.state),
              locked: suggestOnly,
              onToggle: () => editor.chain().focus().setSuggesting(!isSuggesting(editor.state)).run(),
            }}
            layout={fullEdit ? {
              label: `${PAGE_SIZE_LABELS[shownSetup.size]} · ${presetNameFor(shownSetup.margins) ?? "Custom"}`,
              open: panel === "layout",
              onToggle: () => togglePanel("layout"),
            } : undefined}
          />
          {/* Contextual: appears only while the caret is in a table. */}
          <TableControls editor={editor} />
          {hfTarget && (
            <HeaderFooterBar
              hf={headerFooter}
              onChange={(next) => changeHeaderFooter(next)}
              onInsert={(content) => hfSlot.current?.chain().focus().insertContent(content).run()}
              onClose={closeHeaderFooter}
            />
          )}
        </div>
      )}

      {/* Above the page, where a find bar belongs, and offered at every
          permission: finding is reading. Replace is the bar's own decision. */}
      <div data-print-hide>
        <FindReplaceBar editor={editor} canEdit={editable} open={finding} onOpenChange={setFinding} />
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row print:block">
        {/* Left rail: the outline. It hides itself when there are no headings. */}
        <div
          data-print-hide
          className="hidden shrink-0 border-r border-line bg-paper empty:hidden lg:block lg:w-56 lg:overflow-y-auto"
        >
          <DocumentOutline editor={editor} />
        </div>

        <main className="min-w-0 flex-1 print:block">
          <div data-print-hide className="grid gap-2 px-6 pt-3 empty:hidden">
            {importReport && (
              <ImportFidelityBanner report={importReport} onDismiss={() => setImportReport(null)} />
            )}
            <PublishedNote documentId={document.id} refreshKey={publishedTick} />
            <CollaborationOffNote editable={editable} />
            {!editable && (
              <p className="rounded-md border border-line bg-paper px-3 py-2 text-small text-ink-600">
                {document.permission === "comment" ? (
                  <>
                    {document.owner.display_name} shared this with you for commenting — you can
                    join the discussion in the Comments panel, but not change the document.
                  </>
                ) : (
                  <>
                    This document is read-only — {document.owner.display_name} shared it with you
                    for viewing.
                  </>
                )}
              </p>
            )}
            {status === "failed" && error != null && (
              <ApiErrorMessage
                error={error}
                fallback="Could not save your changes. They are still here — the next edit will try again."
              />
            )}
            {!document.attachments_enabled && <AttachmentsOffNote enabled={false} />}
          </div>

          {/* Screen shows the title in the top bar; print hides that, so the
              printed page needs a heading of its own. */}
          {/* Not in page view, which prints exactly the pages on screen: a
              heading above page one would push every page break down. */}
          {view !== "page" && (
            <h1 className="hidden pt-6 text-2xl font-semibold text-page-ink print:block">{title}</h1>
          )}

          {/* The document's own page rules, injected rather than written in the
              stylesheet: they differ per document, and @page in particular cannot
              be parameterised any other way. */}
          <style>{pageSetupCss(pageSetup)}</style>
          {/* Headers and footers on paper, as the page's own margin boxes. */}
          <style>{headerFooterPrintCss(headerFooter)}</style>
          <style>{sectionPrintCss(sections)}</style>
          {/* Every paragraph drawn from its style. */}
          <style>
            {stylesCss(styles, {
              // Heading numbers start at the highest level the document uses.
              topHeading: editor && headingsNumbered(styles) ? topHeadingLevel(editor.state.doc) : 1,
            })}
          </style>

          {/* Positioned relative so the slash menu can hang off the editor rather
              than the page, and rendered only for editors. */}
          {/* The ruler: page view, for anyone who may edit, on a screen wide
              enough for it. Sticky, so it stays in sight while writing. */}
          {editor && editable && view === "page" && !hfTarget && (
            <div data-print-hide className="sticky top-0 z-20 hidden bg-canvas/95 sm:block">
              <Ruler editor={editor} scroller={sheetScroller} />
            </div>
          )}
          <div ref={sheetScroller} className="overflow-x-auto print:overflow-visible">
            {/* On a large screen the area takes the sheet's width and scrolls
                sideways if it must: a landscape page beside an open panel is
                wider than the space left, and capping it there would print one
                size and show another. On a phone the sheet fits the screen. */}
            <div
              ref={sheetArea}
              // A double-click on a header or footer opens it, in page view,
              // for anyone who may edit.
              onDoubleClick={(event) => {
                const el = (event.target as HTMLElement).closest<HTMLElement>(".folium-hf");
                if (!el || view !== "page") return;
                event.preventDefault();
                openHeaderFooter({
                  kind: el.classList.contains("folium-hf-header") ? "header" : "footer",
                  page: Number(el.dataset.hfPage) || 1,
                });
              }}
              className="relative flex justify-center px-6 py-6 lg:w-max lg:min-w-full print:block print:w-auto print:bg-transparent print:p-0"
            >
              <div
                className={[
                  "folium-page relative bg-page shadow-page print:shadow-none",
                  view === "page" ? "is-paginated" : "",
                  layout ? "has-sections" : "",
                  fullEdit ? "can-edit-hf" : "",
                  hfTarget ? "is-editing-hf" : "",
                  clean ? "folium-clean-view" : "",
                ].join(" ")}
                style={layout ? ({ "--folium-sheet-width": `${layout.width}px` } as React.CSSProperties) : undefined}
              >
                {view === "page" && <PaperLayer
                    editor={editor}
                    sheetWidth={layout?.width ?? null}
                    sections={(sections.length ? sections : [{ setup: pageSetup }]).map((s) => geometryOfSection(s.setup))}
                  />}
                {/* Positioned, so it paints above the paper. */}
                <div className="relative">
                  <EditorContent editor={editor} />
                </div>
                {view === "page" && (
                  <SheetEdges
                    editor={editor}
                    hf={headerFooter}
                    first={edgeOf(0, "top")}
                    last={edgeOf(lastSection, "bottom")}
                  />
                )}
              </div>
              {hfTarget && view === "page" && (
                <HeaderFooterOverlay
                  target={hfTarget}
                  hf={headerFooter}
                  onChange={(next) => changeHeaderFooter(next, { history: false })}
                  onFocusSlot={(slot) => (hfSlot.current = slot)}
                  onClose={closeHeaderFooter}
                  container={sheetArea}
                />
              )}
              {editor && editable && <SlashMenu editor={editor} />}
              {editor && editable && !hfTarget && <NumberingChip editor={editor} container={sheetArea} />}
              {editor && fullEdit && (
                <ParagraphDialog editor={editor} open={paragraphDialog} onOpenChange={setParagraphDialog} />
              )}
            </div>
          </div>
        </main>

        {panel === "comments" && (
          <SidePanel label="Comments" onClose={() => setPanel(null)}>
            {/* Shown at every permission level, including view: reading a
                discussion about a document is part of reading the document. */}
            <CommentsPanel
              documentId={document.id}
              permission={document.permission}
              currentUserId={collab.user?.id ?? null}
              editor={editor}
              // The owner is mentionable and is not in the share list.
              owner={document.owner}
              openComment={openComment}
              onOpenedComment={() => setOpenComment(null)}
            />
          </SidePanel>
        )}
        {panel === "review" && editor && (
          <SidePanel
            label="Review"
            onClose={() => setPanel(null)}
            // A full-screen sheet on a phone, where the list needs the room.
            className="max-lg:fixed max-lg:inset-0 max-lg:z-50"
          >
            <ReviewPanel
              editor={editor}
              canReview={fullEdit}
              myId={collab.user?.id ?? null}
              clean={clean}
              onCleanChange={setClean}
              onReviewed={(accepted, rejected) => {
                // With the save of the reviewed text: the server keeps the
                // text before and after as versions, labelled.
                const sum = pendingReview.current ?? { accepted: 0, rejected: 0 };
                pendingReview.current = { accepted: sum.accepted + accepted, rejected: sum.rejected + rejected };
                schedule({ content: editor.getJSON() as TipTapDoc, review: { ...pendingReview.current } });
              }}
            />
          </SidePanel>
        )}
        {panel === "format" && editor && (
          <SidePanel label="Format" onClose={() => setPanel(null)}>
            <FormatInspector
              editor={editor}
              styles={styles}
              editable={fullEdit}
              usage={usage}
              onModifyStyle={(id) => setStyleDialog({ open: true, id, draft: styles[id] })}
              onUpdated={(name, taken) =>
                toast({
                  message: `${name} updated to match · ${usage[styleAtSelection(editor.state) ?? ""] ?? 0} paragraphs follow it`,
                  actions: [{ label: "Undo", onClick: () => editor.chain().focus().undo().run() }],
                })
              }
            />
          </SidePanel>
        )}

        {panel === "layout" && fullEdit && editor && (
          <SidePanel label="Layout" onClose={() => setPanel(null)}>
            <LayoutPanel
              sections={sections.length ? sections : [{ setup: sectionSetupOf(pageSetup), from: 0 }]}
              caretSection={caretSection?.index ?? 0}
              pageRanges={pageRanges}
              headerFooter={headerFooter}
              onChangeSection={changeSection}
              onChangeHeaderFooter={(next) => changeHeaderFooter(next)}
              onEditHeaderFooter={(kind) => openHeaderFooter({ kind, page: 1 })}
              onGoToSection={(i) => {
                const from = sections[i]?.from ?? 0;
                editor.chain().focus().setTextSelection(i === 0 ? 1 : from + 2).scrollIntoView().run();
              }}
              onInsertSectionBreak={() => editor.chain().focus().insertSectionBreak().run()}
              onRemoveSectionBreak={(i) => {
                const from = sections[i]?.from;
                if (from != null) editor.chain().focus().deleteRange({ from, to: from + 1 }).run();
              }}
            />
          </SidePanel>
        )}

        {panel === "attachments" && document.attachments_enabled && (
          <SidePanel label="Attachments" onClose={() => setPanel(null)}>
            <AttachmentsPanel documentId={document.id} canEdit={fullEdit} />
          </SidePanel>
        )}
      </div>

      {/* E1 status bar. */}
      {/* Held at the foot of the window, so "Page 3 of 9" and the view switch
          are there while scrolling rather than only at the document's end. */}
      <footer
        data-print-hide
        className="sticky bottom-0 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-paper px-4 py-1.5 text-small text-ink-600"
      >
        <PageIndicator editor={editor} />
        <DocumentStats editor={editor} />
        {clean && (
          <Chip variant="mode" onDismiss={() => setClean(false)}>
            Clean view
          </Chip>
        )}
        {/* No hidden modes: while suggesting, the chip says so and turns it
            off — or, for someone who may only suggest, says that instead. */}
        {editor && editable && isSuggesting(editor.state) &&
          (suggestOnly ? (
            <Chip variant="style">
              <LockIcon className="size-3" aria-hidden />
              Suggesting only
            </Chip>
          ) : (
            <Chip variant="mode" onDismiss={() => editor.chain().focus().setSuggesting(false).run()}>
              Suggesting
            </Chip>
          ))}
        <span role="status" aria-live="polite" className="sr-only">
          {editor && editable && isSuggesting(editor.state) ? "Suggesting on" : ""}
        </span>
        {!editable && (
          <Chip variant="style">{document.permission === "comment" ? "Commenting" : "Viewing"}</Chip>
        )}
        <span className="ml-auto">
          {sections.length > 1 && caretSection ? `Section ${caretSection.index + 1} · ` : ""}
          {describeSection(caretSection?.section.setup ?? pageSetup)}
        </span>
        {/* On a phone the switch lives in the More menu instead. */}
        <ViewToggle view={view} onChange={changeView} className="hidden md:flex" />
      </footer>
    </div>
  );
}

/** Decide whether this document is collaborative, then mount the editor.
 *
 * Nothing is rendered into the editing surface until that is known. The wait is
 * a network round trip to mint a room token — normally imperceptible, and
 * always preferable to mounting an editor that has to be replaced, which is how
 * typing got discarded before.
 */
export function DocumentEditor({ document }: { document: DocumentDetail }) {
  const collab = useCollaboration(document.id);

  if (collab.loading) {
    return (
      <div className="flex min-h-screen flex-col bg-canvas">
        <header className="flex min-h-13 items-center gap-3 border-b border-line bg-paper px-4 py-1.5">
          <Link href="/dashboard" prefetch={false} aria-label="Folium home" className="shrink-0 rounded-sm">
            <Logo size="sm" withWordmark={false} />
          </Link>
          <div className="flex min-w-0 flex-col">
            <h1 className="truncate px-1 text-[15px] font-semibold text-ink-900">{document.title}</h1>
            <Link href="/dashboard" prefetch={false} className="px-1 text-small text-ink-600 hover:text-carmine-500">
              Documents
            </Link>
          </div>
        </header>
        <p className="px-6 py-5 text-body text-ink-600">Opening…</p>
      </div>
    );
  }

  return <DocumentEditorSurface document={document} collab={collab} />;
}
