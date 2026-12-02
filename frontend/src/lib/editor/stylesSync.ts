/** Styles through Yjs: a change one person makes reaches everyone in the room.
 *
 * The styles are not in the ProseMirror document, so y-prosemirror does not
 * carry them. They travel in a map of their own on the same Y.Doc — the whole
 * set under "styles", and under "stylesChange" who changed what, so the others
 * can be told. Only the person who made a change saves it; the others apply it
 * without saving, so the server gets one write, not one per person.
 */
import type { Editor } from "@tiptap/core";
import type * as Y from "yjs";

import { changesStyles, REMOTE_STYLES, stylesIn } from "./documentStyles";
import type { Styles } from "./styles";

export const STYLES_MAP = "folium";

export type StylesChange = { by: string; style: string };

/** Connects an editor's styles to a Y.Doc. Returns the disconnect. */
export function syncStyles(
  editor: Editor,
  doc: Y.Doc,
  me: string,
  onRemoteChange?: (change: StylesChange | null) => void,
  /** False for someone who may only read: they follow the room's styles and
   *  never write them. */
  canWrite = true,
): () => void {
  const map = doc.getMap<unknown>(STYLES_MAP);
  const origin = { styles: me };

  // In: someone else's change.
  const observe = (event: Y.YMapEvent<unknown>, tx: Y.Transaction) => {
    if (tx.origin === origin || !event.keysChanged.has("styles")) return;
    const remote = map.get("styles") as Styles | undefined;
    if (!remote) return;
    if (editor.isDestroyed) return;
    if (editor.commands.setStyles(remote, { remote: true })) {
      onRemoteChange?.((map.get("stylesChange") as StylesChange | undefined) ?? null);
    }
  };
  map.observe(observe);

  // Out: this person's change, named by the style that differs.
  const onTransaction = ({ transaction }: { transaction: import("@tiptap/pm/state").Transaction }) => {
    if (!changesStyles(transaction) || transaction.getMeta(REMOTE_STYLES)) return;
    const before = (map.get("styles") as Styles | undefined) ?? {};
    const now = stylesIn(editor.state);
    const changed = Object.keys(now).find((id) => JSON.stringify(now[id]) !== JSON.stringify(before[id]));
    doc.transact(() => {
      map.set("styles", now);
      map.set("stylesChange", { by: me, style: changed ? now[changed].name : "a style" });
    }, origin);
  };
  editor.on("transaction", onTransaction);

  // On joining: the room's styles win if it has some; otherwise this
  // document's become the room's.
  const existing = map.get("styles") as Styles | undefined;
  if (existing) editor.commands.setStyles(existing, { remote: true });
  else if (canWrite) doc.transact(() => map.set("styles", stylesIn(editor.state)), origin);
  if (!canWrite) editor.off("transaction", onTransaction);

  return () => {
    map.unobserve(observe);
    editor.off("transaction", onTransaction);
  };
}
