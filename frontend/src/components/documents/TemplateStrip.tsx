"use client";

import { ApiErrorMessage } from "@/components/documents/ApiErrorMessage";
import { useCreateFromTemplate } from "@/components/documents/TemplatePicker";
import type { DocumentListItem } from "@/lib/api/types";
import { BUILT_IN_TEMPLATES } from "@/lib/editor/templates";

/** "Start from a template" on Home (H1): one click from an empty page to a
 *  shaped one. Your own templates first — they are the ones you made for this. */
export function TemplateStrip({ templates }: { templates: DocumentListItem[] }) {
  const { busy, error, fromBuiltIn, fromOwn } = useCreateFromTemplate();
  const items = [
    ...templates.map((t) => ({ key: t.id, title: t.title, note: "Your template", run: () => fromOwn(t) })),
    ...BUILT_IN_TEMPLATES.map((t) => ({ key: t.key, title: t.title, note: t.description, run: () => fromBuiltIn(t) })),
  ].slice(0, 6);

  return (
    <section aria-labelledby="templates-heading" className="mb-8">
      <h2 id="templates-heading" className="mb-3 text-heading text-ink-900">
        Start from a template
      </h2>
      {error != null && <ApiErrorMessage error={error} fallback="Could not create the document." />}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {items.map((item) => (
          <li key={item.key}>
            <button
              type="button"
              disabled={busy !== null}
              onClick={item.run}
              // Named by the template, as in the template dialog, plus what
              // it is: "Meeting notes, template".
              aria-label={`${item.title}, template`}
              className="flex h-full w-full flex-col gap-1 rounded-md border border-line bg-paper p-3 text-left transition-colors hover:border-carmine-500 focus-visible:outline-2 focus-visible:outline-carmine-500 disabled:opacity-50"
            >
              <span aria-hidden className="mb-1 h-12 rounded-sm bg-carmine-50" />
              <span className="truncate text-[13px] font-semibold text-ink-900">
                {busy === item.key ? "Creating…" : item.title}
              </span>
              <span className="line-clamp-2 text-small text-ink-600">{item.note}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
