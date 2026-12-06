import type { ImportReport } from "@/lib/api/types";

/** Hands a `.docx` import's fidelity report from the import button to the
 *  editor page it navigates to next.
 *
 * The backend never stores this (see `DocumentDetail.import_report`'s own
 * comment) — it exists for exactly one response, the one `POST
 * /documents/import` itself returns. The button gets that response, but the
 * editor is what the person actually lands on, a full navigation later, so
 * the report has to travel some other way than a prop. sessionStorage is
 * that way: it survives the navigation, it is gone the moment it is read
 * (`take`, not `peek`), and it never leaks to another tab, another session,
 * or a reload of the same page a second time — a banner that came back every
 * time the document was reopened would stop meaning "just imported" and
 * start meaning nothing.
 */
const KEY_PREFIX = "folium:import-report:";

export function stashImportReport(documentId: string, report: ImportReport): void {
  try {
    sessionStorage.setItem(KEY_PREFIX + documentId, JSON.stringify(report));
  } catch {
    // Storage can be full or disabled (private browsing, some extensions).
    // Losing the banner is a worse UX than none, not a crash: the import
    // itself already succeeded.
  }
}

export function takeImportReport(documentId: string): ImportReport | null {
  const key = KEY_PREFIX + documentId;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    sessionStorage.removeItem(key);
    return JSON.parse(raw) as ImportReport;
  } catch {
    return null;
  }
}
