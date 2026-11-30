/** The sizes offered, in points.
 *
 * Word's ladder, which is not an arbitrary choice: the gaps widen as the
 * numbers grow because a point matters less at 48 than at 9. A linear ladder
 * would spend twelve clicks crossing the range nobody uses.
 *
 * Points rather than pixels because this is the unit the control is borrowed
 * from and the one that means something on paper — and print is where a size
 * chosen here actually has to hold.
 */
export const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];

/** What text is when nobody has chosen a size. Matches the editor's own body. */
export const DEFAULT_FONT_SIZE = 12;

/** Read a stored size back to a number, or null if there isn't one.
 *
 * Stored values are what `renderHTML` wrote — "14pt" — but a document that
 * arrived through an import or an older version may hold anything, so this
 * refuses what it cannot read rather than producing NaN and rendering a
 * paragraph at no size at all.
 */
export function parseFontSize(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = /^(\d+(?:\.\d+)?)pt$/.exec(value.trim());
  if (!match) return null;

  const size = Number(match[1]);
  return Number.isFinite(size) && size > 0 ? size : null;
}

/** The next size up or down the ladder from `current`.
 *
 * `current` is what the selection has, which is very often nothing — so the
 * ladder is entered at the default rather than at its bottom rung, and the
 * first press of "grow" goes to 14 rather than to 9.
 *
 * A size that is not on the ladder still moves in the direction asked: growing
 * from an imported 13pt gives 14, shrinking gives 12. Snapping to the nearest
 * rung first would make one of those two directions do nothing, which reads as
 * a broken button.
 *
 * At either end it returns the end. A disabled button would be more honest and
 * also more fiddly for the person holding the key down, who simply stops
 * getting bigger.
 */
export function nextFontSize(
  current: string | number | null | undefined,
  direction: 1 | -1,
): number {
  const size =
    typeof current === "number" ? current : (parseFontSize(current) ?? DEFAULT_FONT_SIZE);

  if (direction === 1) {
    return FONT_SIZES.find((candidate) => candidate > size) ?? FONT_SIZES[FONT_SIZES.length - 1];
  }

  const smaller = FONT_SIZES.filter((candidate) => candidate < size);
  return smaller.length > 0 ? smaller[smaller.length - 1] : FONT_SIZES[0];
}

/** The extension itself is TipTap 3's own: same name, same `fontSize`
 *  attribute on `textStyle`, same `font-size` style, so stored documents are
 *  unchanged. Folium's copy predates it and, once both declared a
 *  `setFontSize` command, their types clashed. Its command takes a CSS value,
 *  so callers pass `${size}pt` — the exact string Folium's version stored. */
export { FontSize } from "@tiptap/extension-text-style";

/** The CSS value Folium stores for a size in points. */
export function fontSizeValue(size: number): string {
  return `${size}pt`;
}
