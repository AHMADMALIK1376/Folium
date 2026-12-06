import { apiFetch } from "./client";
import { ApiError } from "./errors";
import type {
  StylesWire,
  Attachment,
  AttachmentUrl,
  CollabSession,
  DocumentDetail,
  AppNotification,
  Comment,
  CommentThread,
  Folder,
  GrantablePermission,
  PageSetupWire,
  PublishResult,
  PublishStatus,
  SearchResults,
  Share,
  TipTapDoc,
  VersionDetail,
  VersionDiff,
  VersionSummary,
} from "./types";

/** A partial update. An omitted field means "leave it alone" — the backend
 *  treats null and absent differently, so never send a field you did not
 *  change. */
export interface DocumentPatch {
  title?: string;
  content?: TipTapDoc;
  /** null unfiles the document. Omit the key entirely to leave its folder
   *  alone — the backend distinguishes the two, and sending null on every save
   *  would take documents out of their folders as they were typed in. */
  folder_id?: string | null;
  /** Owner only. Omit to leave it alone: `false` unmarks a template, so it
   *  cannot double as "not sent". */
  is_template?: boolean;
  /** Anyone who may edit, unlike the two above — page size and margins are
   *  formatting, not organisation. null returns the document to the
   *  application's defaults, so omit the key to leave the page alone; sending
   *  null on every save would reset the paper as it was typed on. */
  page_setup?: PageSetupWire | null;
  /** The paragraph styles, whole. Omit to leave them alone; null returns the
   *  document to the default set. */
  styles?: StylesWire | null;
  /** Sent with the save that applies a review (#65): what was accepted and
   *  rejected, so the text before and after are kept as versions. */
  review?: { accepted: number; rejected: number };
}

/** Save a document.
 *
 * `init` exists for the unload flush, which passes `keepalive: true` so the
 * request outlives the page being torn down. v1 used navigator.sendBeacon for
 * that, which cannot work here: sendBeacon sets no headers, and every request
 * to this API must carry a bearer token.
 */
export function updateDocument(
  id: string,
  patch: DocumentPatch,
  init: RequestInit = {},
): Promise<DocumentDetail> {
  return apiFetch<DocumentDetail>(`/api/v1/documents/${id}`, {
    ...init,
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

/** This person's folders, with counts. */
export function listFolders(): Promise<Folder[]> {
  return apiFetch<Folder[]>("/api/v1/folders");
}

export function createFolder(name: string): Promise<Folder> {
  return apiFetch<Folder>("/api/v1/folders", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function renameFolder(id: string, name: string): Promise<Folder> {
  return apiFetch<Folder>(`/api/v1/folders/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

/** Delete a folder. Its documents survive, unfiled — deleting a folder is
 *  tidying, and there is already a trash for deleting. */
export function deleteFolder(id: string): Promise<void> {
  return apiFetch<void>(`/api/v1/folders/${id}`, { method: "DELETE" });
}

/** File a document into a folder, or `null` to unfile it. */
export function fileDocument(id: string, folderId: string | null): Promise<DocumentDetail> {
  return updateDocument(id, { folder_id: folderId });
}

/** Who a document is shared with. Anyone who can view it may ask. */
export function listShares(id: string): Promise<Share[]> {
  return apiFetch<Share[]>(`/api/v1/documents/${id}/shares`);
}

/** Share with an existing account, by email.
 *
 * Owner only — the backend answers 404, not 403, for anyone else. A 422 means
 * the address has no Folium account, or is the owner's own; its `detail` is
 * written for the person reading it and should be shown as-is.
 *
 * Sharing again with someone who already has access updates their level rather
 * than failing, so the caller need not check first. */
export function createShare(
  id: string,
  email: string,
  permission: GrantablePermission,
): Promise<Share> {
  return apiFetch<Share>(`/api/v1/documents/${id}/shares`, {
    method: "POST",
    body: JSON.stringify({ email, permission }),
  });
}

export function updateShare(
  id: string,
  userId: string,
  permission: GrantablePermission,
): Promise<null> {
  return apiFetch<null>(`/api/v1/documents/${id}/shares/${userId}`, {
    method: "PATCH",
    body: JSON.stringify({ permission }),
  });
}

/** Revoke access. Idempotent: removing a share that is already gone succeeds. */
export function deleteShare(id: string, userId: string): Promise<null> {
  return apiFetch<null>(`/api/v1/documents/${id}/shares/${userId}`, {
    method: "DELETE",
  });
}

/** Upload a .txt or .md file as a new document.
 *
 * The backend owns the conversion to TipTap JSON — v1 converted to HTML in the
 * browser, which is no use now that content is JSON. No headers are set here:
 * apiFetch omits Content-Type for FormData so the browser can supply the
 * multipart boundary. */
export function importDocument(file: File): Promise<DocumentDetail> {
  const body = new FormData();
  // "file" is the name of the backend's File() parameter. Any other name is a
  // 422 with no useful message.
  body.append("file", file);

  return apiFetch<DocumentDetail>("/api/v1/documents/import", {
    method: "POST",
    body,
  });
}

/** A document's history, newest first.
 *
 * Without content — the backend omits it deliberately, since fifty entries
 * would otherwise mean fifty full documents. Anyone who can view the document
 * may list its history. */
export function listVersions(id: string): Promise<VersionSummary[]> {
  return apiFetch<VersionSummary[]>(`/api/v1/documents/${id}/versions`);
}

/** One version, with its content, for previewing before restoring. */
export function getVersion(id: string, versionId: string): Promise<VersionDetail> {
  return apiFetch<VersionDetail>(`/api/v1/documents/${id}/versions/${versionId}`);
}

/** What changed between a version and the document as it stands.
 *
 * Follows view permission, like the rest of history. A 422 means the pair is
 * too large to compare — the backend refuses rather than hanging on a
 * comparison that is quadratic in the worst case. */
export function diffVersion(id: string, versionId: string): Promise<VersionDiff> {
  return apiFetch<VersionDiff>(
    `/api/v1/documents/${id}/versions/${versionId}/diff`,
  );
}

/** Put the document back to an earlier state.
 *
 * Requires edit permission; a viewer gets a 404. Returns the updated document,
 * so the caller can hand the restored content straight to the editor rather
 * than re-fetching it. */
/** Saves the document as it is now as a named version (#65). */
export function nameVersion(id: string, label: string): Promise<VersionSummary> {
  return apiFetch<VersionSummary>(`/api/v1/documents/${id}/versions`, {
    method: "POST",
    body: JSON.stringify({ label }),
  });
}

/** Renames a version, or with null removes its name. */
export function renameVersion(id: string, versionId: string, label: string | null): Promise<VersionSummary> {
  return apiFetch<VersionSummary>(`/api/v1/documents/${id}/versions/${versionId}`, {
    method: "PATCH",
    body: JSON.stringify({ label }),
  });
}

export function restoreVersion(
  id: string,
  versionId: string,
): Promise<DocumentDetail> {
  return apiFetch<DocumentDetail>(
    `/api/v1/documents/${id}/versions/${versionId}/restore`,
    { method: "POST" },
  );
}

/** Authorise this browser for a document's collaboration room.
 *
 * POST rather than GET because it creates the room on first use. A 404 means
 * the document is not visible to this user; a 503 means the collaboration
 * server is down, which the caller should treat as "edit alone", not as an
 * error worth showing. */
export function getCollabSession(id: string): Promise<CollabSession> {
  return apiFetch<CollabSession>(`/api/v1/documents/${id}/collab`, {
    method: "POST",
  });
}

/** Star a document, or remove the star.
 *
 * PUT rather than POST because it is idempotent: starring twice leaves one
 * star, which the composite primary key guarantees rather than the client
 * having to check first.
 *
 * Follows view permission — a star is a private bookmark, not a change to the
 * document, so a collaborator may keep one and nobody else sees it. */
export function setStarred(id: string, starred: boolean): Promise<void> {
  return apiFetch<void>(`/api/v1/documents/${id}/star`, {
    method: starred ? "PUT" : "DELETE",
  });
}

/** Search titles and bodies of documents the caller can see.
 *
 * The query is sent as-is: the backend uses websearch_to_tsquery, which accepts
 * quoted phrases and a leading minus and — the reason it was chosen — does not
 * raise on a half-typed one. Sanitising here would only remove capability. */
export function searchDocuments(query: string): Promise<SearchResults> {
  return apiFetch<SearchResults>(
    `/api/v1/documents/search?q=${encodeURIComponent(query)}`,
  );
}

/** What is attached to a document. Follows view permission. */
export function listAttachments(id: string): Promise<Attachment[]> {
  return apiFetch<Attachment[]>(`/api/v1/documents/${id}/attachments`);
}

/** Attach a file. Requires edit permission.
 *
 * Multipart, so no Content-Type is set here — apiFetch leaves it to the browser,
 * which generates the boundary parameter that delimits the parts. */
export function uploadAttachment(id: string, file: File): Promise<Attachment> {
  const body = new FormData();
  body.append("file", file);

  return apiFetch<Attachment>(`/api/v1/documents/${id}/attachments`, {
    method: "POST",
    body,
  });
}

/** A short-lived signed URL for an attachment's bytes.
 *
 * Fetched at the moment of download rather than held with the list: these
 * expire, and a URL minted when the editor opened would be dead by the time
 * someone clicked it. */
export function attachmentUrl(
  id: string,
  attachmentId: string,
): Promise<AttachmentUrl> {
  return apiFetch<AttachmentUrl>(
    `/api/v1/documents/${id}/attachments/${attachmentId}/url`,
  );
}

/** The stable URL an image node points at.
 *
 * Built here rather than returned by the upload, because it is a path this
 * client owns: a permanent address that redirects to a freshly signed URL each
 * time it is fetched. A signed URL embedded in a document would render for five
 * minutes and be broken forever after, including in every version snapshot that
 * captured it. */
export function attachmentRawUrl(id: string, attachmentId: string): string {
  const base = process.env.NEXT_PUBLIC_API_URL ?? "";
  return `${base}/api/v1/documents/${id}/attachments/${attachmentId}/raw`;
}

/** Remove an attachment. Requires edit permission. */
export function deleteAttachment(
  id: string,
  attachmentId: string,
): Promise<void> {
  return apiFetch<void>(`/api/v1/documents/${id}/attachments/${attachmentId}`, {
    method: "DELETE",
  });
}

/** Download a document in one of the server's export formats.
 *
 * Does not go through apiFetch, which parses every response as JSON — this one
 * is a file. It repeats only the token read, and returns the body together with
 * the filename the server chose, so the browser saves it under the document's
 * own name rather than something invented here. `fallback` is only for the
 * rare response that has no Content-Disposition header at all.
 */
async function downloadExport(
  id: string,
  format: "markdown" | "docx",
  fallback: string,
): Promise<{ blob: Blob; filename: string }> {
  const { createClient } = await import("@/lib/supabase/client");
  const {
    data: { session },
  } = await createClient().auth.getSession();

  if (!session) throw new ApiError(0, "Not signed in");

  const base = process.env.NEXT_PUBLIC_API_URL ?? "";
  const response = await fetch(
    `${base}/api/v1/documents/${id}/export?format=${format}`,
    { headers: { Authorization: `Bearer ${session.access_token}` } },
  );

  if (!response.ok) {
    throw new ApiError(response.status, response.statusText);
  }

  return {
    blob: await response.blob(),
    filename: filenameFrom(response.headers.get("Content-Disposition"), fallback),
  };
}

/** Download a document as Markdown. */
export function exportMarkdown(id: string): Promise<{ blob: Blob; filename: string }> {
  return downloadExport(id, "markdown", "document.md");
}

/** Download a document as a Word (.docx) file (#68): headings, styles, lists,
 * tables, images, suggestions as tracked changes, footnotes, and
 * headers/footers all carry over — see docx_export.py for what doesn't. */
export function exportDocx(id: string): Promise<{ blob: Blob; filename: string }> {
  return downloadExport(id, "docx", "document.docx");
}

/** Pull the filename out of a Content-Disposition header.
 *
 * The server sends it twice, as RFC 6266 requires: `filename*` in UTF-8, and a
 * plain ASCII `filename` for clients that do not understand the first. This
 * reads them in that order — taking the ASCII one first would save a document
 * titled in Urdu or Chinese as "document.md", since nothing of those titles
 * survives the fallback.
 */
function filenameFrom(header: string | null, fallback: string): string {
  const encoded = header?.match(/filename\*=UTF-8''([^;]+)/i);
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1]);
    } catch {
      // Malformed percent-encoding. Fall through to the ASCII name.
    }
  }

  return header?.match(/filename="([^"]+)"/)?.[1] ?? fallback;
}

/** Threads on a document, oldest first, each with its replies.
 *
 * Anyone who can view the document can read these — a discussion about a
 * document is part of reading it. */
export function listComments(documentId: string): Promise<CommentThread[]> {
  return apiFetch<CommentThread[]>(`/api/v1/documents/${documentId}/comments`);
}

export interface NewComment {
  body: string;
  /** Who the comment addressed, said outright rather than left for the server
   *  to scrape out of the body — display names contain spaces, so there is no
   *  reliable way to parse where `@Ada Lovelace` ends. Everyone named must
   *  already have access; the backend refuses with 422 rather than silently
   *  dropping a mention the sender believes they sent. */
  mention_user_ids?: string[];
  /** Absent for a comment on the document as a whole. */
  quote?: string | null;
  prefix?: string | null;
  suffix?: string | null;
  /** Set to reply to a thread. A reply carries no quote of its own. */
  parent_id?: string | null;
}

export function createComment(documentId: string, comment: NewComment): Promise<Comment> {
  return apiFetch<Comment>(`/api/v1/documents/${documentId}/comments`, {
    method: "POST",
    body: JSON.stringify(comment),
  });
}

/** Edit a body, resolve a thread, or both.
 *
 * The two carry different authorities — a body is its author's, resolving is
 * anyone who may comment — and the backend checks each separately. Omit a key
 * to leave it alone: `resolved: false` reopens a thread, so it cannot double as
 * "not sent". */
export function updateComment(
  documentId: string,
  commentId: string,
  patch: { body?: string; resolved?: boolean },
): Promise<Comment> {
  return apiFetch<Comment>(`/api/v1/documents/${documentId}/comments/${commentId}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

/** Delete a comment. Its replies go with it. */
export function deleteComment(documentId: string, commentId: string): Promise<void> {
  return apiFetch<void>(`/api/v1/documents/${documentId}/comments/${commentId}`, {
    method: "DELETE",
  });
}

/** This person's notifications, newest first.
 *
 * Access is re-checked server-side on every read, so a notification about a
 * document that is no longer shared with you simply does not come back. */
export function listNotifications(): Promise<AppNotification[]> {
  return apiFetch<AppNotification[]>("/api/v1/notifications");
}

/** Just the number on the bell. Its own route because it is asked on every page
 *  load and every poll, and must not carry fifty rows to answer with one
 *  integer. */
export function unreadNotificationCount(): Promise<{ count: number }> {
  return apiFetch<{ count: number }>("/api/v1/notifications/unread-count");
}

/** Mark notifications read, or all of them when `ids` is omitted. Returns the
 *  count that remains, so the caller need not ask again. */
export function markNotificationsRead(ids?: string[]): Promise<{ count: number }> {
  return apiFetch<{ count: number }>("/api/v1/notifications/read", {
    method: "POST",
    body: JSON.stringify(ids === undefined ? {} : { ids }),
  });
}

/** Copy a document into your own account.
 *
 * Anyone who can see it may copy it — they can already export it as Markdown
 * and import the file back, which produces a worse copy through more steps.
 * The copy carries the title, content and attachments, and leaves behind the
 * shares, comments, history, stars and template flag.
 *
 * `asCopy: false` drops the "Copy of" prefix, which is how a template becomes a
 * document under its own name. */
export function duplicateDocument(id: string, asCopy = true): Promise<DocumentDetail> {
  return apiFetch<DocumentDetail>(
    `/api/v1/documents/${id}/duplicate?as_copy=${asCopy}`,
    { method: "POST" },
  );
}

/** Where a document publishes to, and when it last did. */
export function getPublishStatus(id: string): Promise<PublishStatus> {
  return apiFetch<PublishStatus>(`/api/v1/documents/${id}/publish`);
}

/** Commit the document to GitHub. A 409 means the file changed in GitHub since
 *  the last publish; retry with `overwrite: true` only after asking. */
export function publishDocument(
  id: string,
  path: string,
  overwrite = false,
): Promise<PublishResult> {
  return apiFetch<PublishResult>(`/api/v1/documents/${id}/publish`, {
    method: "POST",
    body: JSON.stringify({ path, overwrite }),
  });
}
