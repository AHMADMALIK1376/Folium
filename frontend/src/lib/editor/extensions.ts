import type { AnyExtension } from "@tiptap/core";
import Highlight from "@tiptap/extension-highlight";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { Color, FontFamily, TextStyle } from "@tiptap/extension-text-style";
import StarterKit from "@tiptap/starter-kit";

import { gated } from "./autoformat";
import { BookmarkMark } from "./bookmarks";
import { Caption, ListOfCaptions } from "./captions";
import { FontSize } from "./fontSize";
import { PageBreak } from "./pageBreak";
import { SectionBreak } from "./sectionBreak";
import { StyleAttribute } from "./documentStyles";
import { ListNumberingAttributes } from "./listNumbering";
import { ParagraphFormatAttributes } from "./paragraphFormat";
import { SuggestionDelete, SuggestionFormat, SuggestionInsert } from "./suggestions";
import { TableOfContents } from "./tableOfContents";

/** The protocols a link may use.
 *
 * Kept in step with ALLOWED_PROTOCOLS in backend/app/utils/import_file.py, and
 * enforced in both places on purpose: a `.md` file is untrusted input and the
 * importer is a second door into the same document, so a filter that lived only
 * here would be decoration.
 *
 * The reason this list is short: a link is the first content type where the
 * author supplies something the *reader's* browser will act on. `javascript:`
 * in an href is script execution in the reader's session, on a document they may
 * only be allowed to view — stored XSS in a collaborative editor, which is the
 * worst shape it comes in.
 */
export const ALLOWED_LINK_PROTOCOLS = ["http", "https", "mailto"] as const;

/** Every extension the editor is built with, in one place.
 *
 * Shared with `editorSchema.test.ts` deliberately. That test asserts the
 * editor's schema matches `editor-schema.json`, and it used to read its own
 * hardcoded list — which could drift from what DocumentEditor actually used,
 * leaving the contract checking something nothing rendered. Reading the same
 * array closes that gap.
 *
 * @param withHistory TipTap's own undo stack. Must be off under Collaboration,
 * which brings a Yjs-aware undo manager; running both means undo either skips
 * your own edits or reverts someone else's.
 */
/** The extension with some of its attributes removed.
 *
 * TipTap 3 added attributes Folium has no use for yet: `title` on links,
 * `width` and `height` on images, `align` on table cells. Nothing in the editor
 * sets them, but pasted HTML would, and then the Markdown export would drop
 * them without the lossy warning knowing they exist, and stored documents
 * would gain fields the converters were never taught. Removing them keeps the
 * schema exactly what it was under TipTap 2. Supporting one is a feature with
 * its own converter work, not something to inherit from an upgrade. */
function withoutAttributes<T extends AnyExtension>(
  extension: T,
  names: string[],
): T {
  return extension.extend({
    addAttributes() {
      // `this` is typed per kind of extension; this generic helper only needs
      // the parent's attributes, which every kind has.
      const parent = (this as { parent?: () => Record<string, unknown> }).parent;
      const attributes = { ...(parent?.() ?? {}) };
      for (const name of names) delete attributes[name];
      return attributes;
    },
  }) as T;
}

/** StarterKit's extensions with autoformat rules, gated by their own names. */
const STARTER_RULES = new Set([
  "bold",
  "italic",
  "strike",
  "code",
  "heading",
  "blockquote",
  "codeBlock",
  "horizontalRule",
  "bulletList",
  "orderedList",
]);

export function baseExtensions({ withHistory }: { withHistory: boolean }) {
  return [
    // TipTap 3's StarterKit also carries Link, Underline, ListKeymap and
    // TrailingNode. Underline is taken from it; Link is registered below
    // instead, because it needs an attribute removed. ListKeymap and
    // TrailingNode are off: TrailingNode appends an empty paragraph to any
    // document that ends in a heading, list or table, which would rewrite
    // stored documents just by opening them, and ListKeymap changes how
    // Backspace behaves in a list. Neither is a change this upgrade makes.
    // Every rule that changes text as you type is named and switchable
    // (autoformat.ts): StarterKit's extensions keep their order and settings,
    // and each one's input rules ask before firing.
    StarterKit.extend({
      addExtensions() {
        const parent = (this as unknown as { parent?: () => AnyExtension[] }).parent;
        return (parent?.() ?? []).map((ext) => (STARTER_RULES.has(ext.name) ? gated(ext, ext.name) : ext));
      },
    }).configure({
      undoRedo: withHistory ? {} : false,
      listKeymap: false,
      trailingNode: false,
      underline: {},
      link: false,
    }),
    withoutAttributes(Link, ["title"]).configure({
      // The editor does not follow links on click — a click places the caret,
      // because this is a document being written, not read.
      openOnClick: false,
      // Off deliberately. Autolink turns anything URL-shaped into a link as you
      // type and on paste, which creates links the author never asked for and
      // is a surprise in a document that legitimately mentions one as text.
      autolink: false,
      protocols: [...ALLOWED_LINK_PROTOCOLS],
      HTMLAttributes: {
        // noopener is not decoration: without it the opened page can reach back
        // through window.opener and navigate the tab it came from.
        rel: "noopener noreferrer",
        target: "_blank",
      },
    }),
    // Markdown has no spelling for these three, so they travel as HTML tags —
    // the same exception underline has had since Phase 5-i, and for the same
    // reason: the editor offers them, and dropping them on export would lose
    // something the author deliberately applied. <mark>, <sub> and <sup> are
    // understood by every renderer that matters.
    gated(Highlight, "highlight").configure({
      // Colours, not one fixed yellow. The mark still exports as <mark>; the
      // colour rides on it as a style attribute and is the part Markdown
      // cannot carry, which lossy.ts reports before an export drops it.
      multicolor: true,
    }),
    Subscript,
    Superscript,
    gated(withoutAttributes(Image, ["width", "height"]), "image").configure({
      // Block-level only. An inline image inside a paragraph has no Markdown
      // spelling that survives a round trip cleanly, and the editor gains
      // little from it.
      inline: false,
      // Every image is an attachment of its own document, so its src is always
      // a Folium URL. Base64 in the document would put a 2MB photo into the
      // JSONB column and into every version snapshot of it.
      allowBase64: false,
    }),
    TaskList,
    // Nesting is out of scope this phase, and the Markdown converters would have
    // to learn indentation to carry it.
    gated(TaskItem, "taskItem").configure({ nested: false }),
    Table.configure({
      // GFM has no column widths, so a resized column would look right in the
      // editor and vanish on export — a difference the author never asked for
      // and would only discover later.
      resizable: false,
    }),
    TableRow,
    withoutAttributes(TableHeader, ["align"]),
    withoutAttributes(TableCell, ["align"]),
    // --- Formatting Markdown cannot carry ---
    //
    // Deliberately accepted as LOSSY on Markdown export, which is a change of
    // policy rather than an oversight. Everything above round-trips exactly;
    // these do not, because Markdown has no way to say "this is red" or "this
    // paragraph is centred" and inventing HTML for it would mean the importer
    // needing a real HTML parser.
    //
    // The trade was made openly: TipTap JSON is the storage format and the
    // record of truth, Markdown is one export among several, and requiring
    // Markdown parity capped the editor at what Markdown can express. What must
    // never happen is losing it SILENTLY — so `editor-schema.json` lists these
    // as `lossy`, a test asserts they drop cleanly rather than corrupting text,
    // and the export dialog warns before writing a .md file that omits them.
    //
    // PDF export keeps all of it, because that is the browser rendering what is
    // on screen.
    TextStyle,
    Color,
    FontFamily,
    // Another attribute on textStyle rather than a mark of its own -- see the
    // note in fontSize.ts for why that distinction matters to the schema.
    FontSize,
    // Names a passage so a link can point at it. A cross-reference is an
    // ordinary link with a "#name" href, so it needs nothing of its own here.
    BookmarkMark,
    // Holds nothing: the entries are read out of the document every time it
    // renders, which is why it round-trips as a bare "<!-- toc -->" marker.
    TableOfContents,
    // An editable paragraph numbered "Figure N"/"Table N" by CSS counters
    // (globals.css), not stored — deleting a figure above renumbers every one
    // after it for free (captions.ts). Its own list (below) reads the numbers
    // back out the same way the table of contents reads headings.
    Caption,
    ListOfCaptions,
    // A new page starts after it. Like the contents list it holds nothing, so
    // it round-trips through Markdown as a bare "<!-- pagebreak -->" marker.
    PageBreak,
    // A new page and a new section with its own paper and margins, which the
    // break carries. Markdown spells it "<!-- section: a4 landscape 1 1 1 1 -->".
    SectionBreak,
    // Which paragraph style a paragraph or heading uses, when it is not the one
    // its type implies (styles.ts). Lost on Markdown export, and said so.
    StyleAttribute,
    // Which list a numbered list continues, and the id other lists continue
    // it by (listNumbering.ts). Its start number travels in Markdown; the
    // link does not, and the export says so.
    ListNumberingAttributes,
    // Indents, spacing, line spacing and tab stops set on a paragraph itself
    // (paragraphFormat.ts). Lost on Markdown export, and said so.
    ParagraphFormatAttributes,
    // Suggestions (suggestions.ts): proposed insertions, deletions and
    // formatting, with who and when. Markdown exports the text as if they
    // were accepted, and says so first.
    SuggestionInsert,
    SuggestionDelete,
    SuggestionFormat,
    TextAlign.extend({
      // Not Ctrl+Shift+E: that turns Suggest mode on and off, as the spec and
      // Word have it (#63). Centre stays one click away, in Alignment.
      addKeyboardShortcuts() {
        const parent = (this as unknown as { parent?: () => Record<string, unknown> }).parent;
        const keys = { ...(parent?.() ?? {}) };
        delete keys["Mod-Shift-e"];
        return keys as never;
      },
    }).configure({
      // Headings and paragraphs only. Alignment on a list item or a table cell
      // is a different question with its own answers, and this is wide enough.
      types: ["heading", "paragraph"],
    }),
  ];
}
