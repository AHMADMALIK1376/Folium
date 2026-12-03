/** The signed-in person's preferences (#61), shared by every editor and the
 *  Preferences page: loaded once, changed optimistically, saved in order.
 *
 * Kept outside React so the editor's input rules, which fire outside any
 * render, read the same answer as the switches on the Preferences page.
 */
import { useSyncExternalStore } from "react";

import { apiFetch } from "@/lib/api/client";

export type Preferences = {
  autoformat: { off: string[]; announced: string[] };
};

export const DEFAULT_PREFERENCES: Preferences = { autoformat: { off: [], announced: [] } };

const URL = "/api/v1/users/me/preferences";

let current: Preferences | null = null;
let loading: Promise<Preferences> | null = null;
let saving: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** The preferences as known now: the defaults until loaded. */
export function preferences(): Preferences {
  return current ?? DEFAULT_PREFERENCES;
}

export function loaded(): boolean {
  return current !== null;
}

/** Loads them, once. A failed load leaves the defaults in place: autoformat
 *  stays on and says so, which is the safe way round. */
export function loadPreferences(): Promise<Preferences> {
  if (current) return Promise.resolve(current);
  loading ??= apiFetch<Preferences>(URL)
    .then((p) => {
      current = { autoformat: { off: p.autoformat?.off ?? [], announced: p.autoformat?.announced ?? [] } };
      notify();
      return current;
    })
    .catch(() => {
      loading = null;
      return preferences();
    });
  return loading;
}

/** Changes them at once, and saves after any save already on its way. */
export function updatePreferences(change: (p: Preferences) => Preferences): Promise<void> {
  current = change(preferences());
  notify();
  const body = JSON.stringify(current);
  const run = saving.then(() => apiFetch<Preferences>(URL, { method: "PUT", body }));
  saving = run.catch(() => undefined);
  return run.then(() => undefined);
}

/** For tests: forget everything. */
export function resetPreferences(next: Preferences | null = null) {
  current = next;
  loading = null;
  saving = Promise.resolve();
  notify();
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    preferences,
    () => DEFAULT_PREFERENCES,
  );
}
