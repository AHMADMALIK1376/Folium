"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import { useMemo, useState } from "react";

import { baseExtensions } from "@/lib/editor/extensions";
import { DEFAULT_PAGE_SETUP, pageDimensions, pageSetupCss } from "@/lib/editor/pageSetup";
import { Pagination, type PaginationStats } from "@/lib/editor/pagination";
import { paginationFixture } from "@/lib/editor/paginationFixture";

declare global {
  interface Window {
    __pagination?: { stats: PaginationStats | null; runs: number[]; dispatches: number[] };
  }
}

const PX = 96;

export function PaginationSpike() {
  const params = typeof window === "undefined" ? null : new URLSearchParams(window.location.search);
  const enabled = params?.get("paginate") !== "0";
  const split = params?.get("split") !== "0";
  const pages = Number(params?.get("pages") ?? 100);
  const [stats, setStats] = useState<PaginationStats | null>(null);
  const setup = DEFAULT_PAGE_SETUP;
  const { height } = pageDimensions(setup);
  const content = useMemo(() => paginationFixture(pages), [pages]);

  const editor = useEditor({
    immediatelyRender: false,
    content,
    extensions: [
      ...baseExtensions({ withHistory: true }),
      ...(enabled
        ? [
            Pagination.configure({
              pageHeight: height * PX,
              marginTop: setup.margins.top * PX,
              marginBottom: setup.margins.bottom * PX,
              gap: 24,
              splitLines: split,
              onLayout: (s) => {
                const w = (window.__pagination ??= { stats: null, runs: [], dispatches: [] });
                w.stats = s;
                w.runs.push(s.measureMs);
                if (s.dispatchMs) w.dispatches.push(s.dispatchMs);
                setStats(s);
              },
            }),
          ]
        : []),
    ],
    editorProps: {
      attributes: { class: "folium-prose outline-none", role: "textbox", "aria-label": "Document body" },
    },
  });

  return (
    <div className="min-h-screen bg-canvas print:bg-transparent">
      <style>{pageSetupCss(setup)}</style>
      <p className="p-3 text-small print:hidden" data-testid="spike-stats">
        {enabled ? (
          <>
            {stats?.pages ?? "…"} pages · last measure {stats ? stats.measureMs.toFixed(1) : "…"} ms ·{" "}
            {split ? "line splitting on" : "block breaks only"}
          </>
        ) : (
          "pagination off"
        )}
      </p>
      <div className="flex justify-center px-6 pb-6 print:block print:p-0">
        <div className="folium-page is-paginated bg-page shadow-page print:shadow-none">
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}
