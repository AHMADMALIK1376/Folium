import Link from "next/link";

import { ApiErrorMessage } from "@/components/documents/ApiErrorMessage";
import { CreateDocumentButton } from "@/components/documents/CreateDocumentButton";
import { DeleteDocumentDialog } from "@/components/documents/DeleteDocumentDialog";
import { DocumentList } from "@/components/documents/DocumentList";
import { DocumentSearch } from "@/components/documents/DocumentSearch";
import { DocumentTile, splitForHome } from "@/components/documents/DocumentTile";
import { DuplicateButton } from "@/components/documents/DuplicateButton";
import { ImportDocumentButton } from "@/components/documents/ImportDocumentButton";
import { StarButton } from "@/components/documents/StarButton";
import { TemplatePicker } from "@/components/documents/TemplatePicker";
import { TemplateStrip } from "@/components/documents/TemplateStrip";
import { UNFILED } from "@/components/folders/FolderNav";
import { FolderSelect } from "@/components/folders/FolderSelect";
import { getDocuments, getFolders } from "@/lib/api/server";
import type { DocumentListItem, DocumentListResponse, Folder } from "@/lib/api/types";

export const metadata = { title: "Your documents — Folium" };

/** How many recent documents Home shows as cards before the list. */
const CONTINUE_COUNT = 4;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ folder?: string }>;
}) {
  const { folder: filter } = await searchParams;

  let data: DocumentListResponse;
  let folders: Folder[];
  try {
    // One call for documents, not two. Stars used to be fetched separately,
    // and each authenticated request costs a database round trip of roughly
    // half a second against a hosted Postgres — the list carries the flag now.
    // Folders run alongside rather than after, for the same reason.
    [data, folders] = await Promise.all([getDocuments(), getFolders()]);
  } catch (error) {
    return <ApiErrorMessage error={error} />;
  }

  const filtering = filter != null && filter !== "";
  const named = folders.find((f) => f.id === filter);
  // A filter naming a folder that no longer exists — deleted in another tab,
  // or a stale bookmark. Showing "no documents" would be a lie about the
  // documents rather than the truth about the folder.
  const unknown = filtering && filter !== UNFILED && named == null;

  const owned = filtering
    ? data.owned.filter((document) =>
        filter === UNFILED ? document.folder_id == null : document.folder_id === filter,
      )
    : data.owned;

  // Falls back to "Documents" for an unknown folder as well as for no filter,
  // because there is no honest name to show for one that is gone.
  const heading = named?.name ?? (filter === UNFILED ? "Unfiled" : "Documents");

  // Home (H1): the most recent few as cards, the rest as the list beneath.
  const { cards, rest } = splitForHome(owned, filtering, CONTINUE_COUNT);

  const actions = (document: DocumentListItem) => (
    <span className="flex items-center gap-1">
      <FolderSelect documentId={document.id} folderId={document.folder_id} folders={folders} />
      <DuplicateButton documentId={document.id} title={document.title} />
      <StarButton documentId={document.id} starred={document.starred} />
      <DeleteDocumentDialog document={document} />
    </span>
  );

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-display tracking-tight text-ink-900">{heading}</h1>
            {!filtering && (
              <p className="mt-1 text-body text-ink-600">
                Pick up where you left off, or start something new.
              </p>
            )}
          </div>
          {filtering && (
            <Link
              href="/dashboard"
              prefetch={false}
              className="text-sm text-neutral-500 underline-offset-4 hover:text-carmine-500 hover:underline"
            >
              Show all
            </Link>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ImportDocumentButton />
          {/* Templates the reader owns. Built-in ones are content in the app
              and need no fetching. */}
          <TemplatePicker templates={data.owned.filter((d) => d.is_template)} />
          <CreateDocumentButton />
        </div>
      </div>

      {unknown ? (
        <p className="rounded-lg border border-dashed border-neutral-200 p-6 text-center text-sm text-neutral-500">
          That folder no longer exists. Its documents were kept — they are in{" "}
          <Link
            href={`/dashboard?folder=${UNFILED}`}
            prefetch={false}
            className="text-carmine-600 underline underline-offset-4"
          >
            Unfiled
          </Link>
          .
        </p>
      ) : (
        <>
          <DocumentSearch />

          {cards.length > 0 && (
            <section aria-labelledby="continue-heading" className="mb-8">
              <h2 id="continue-heading" className="mb-3 text-heading text-ink-900">
                Continue writing
              </h2>
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {cards.map((document) => (
                  <DocumentTile key={document.id} document={document} action={actions(document)} />
                ))}
              </ul>
            </section>
          )}

          {!filtering && <TemplateStrip templates={data.owned.filter((d) => d.is_template)} />}

          <DocumentList
            title={
              filtering
                ? owned.length === 1
                  ? "1 document"
                  : `${owned.length} documents`
                : cards.length > 0
                  ? "More of your documents"
                  : "Your documents"
            }
            documents={rest}
            emptyMessage={
              filtering
                ? "Nothing filed here yet. Use the folder control on a document to move it."
                : cards.length > 0
                  ? undefined
                  : "You have no documents yet."
            }
            renderAction={actions}
          />

          {/* Hidden while filtering: a folder holds documents you own, so the
              shared list is never part of the answer to "what is in this
              folder?" — and repeating it under every filter would suggest it
              were.

              No delete action on shared documents either: only an owner may
              delete, which the backend enforces, so the button would only ever
              produce a 404. No folder control, for the same reason — a shared
              document is not yours to file. The empty message is deliberate:
              an unexplained blank section gave a new user no hint that sharing
              exists at all. */}
          {!filtering && (
            <DocumentList
              title="Shared with you"
              documents={data.shared}
              emptyMessage="Documents other people share with you appear here."
              // Starrable but not deletable: a star is a private bookmark,
              // which is why a collaborator may keep one on a document they
              // cannot delete.
              // Duplicable as well as starrable: anyone who can read a
              // document can already export and re-import it, so the button
              // grants nothing new — it removes a detour.
              renderAction={(document) => (
                <span className="flex items-center gap-1">
                  <DuplicateButton documentId={document.id} title={document.title} />
                  <StarButton documentId={document.id} starred={document.starred} />
                </span>
              )}
            />
          )}
        </>
      )}
    </>
  );
}
