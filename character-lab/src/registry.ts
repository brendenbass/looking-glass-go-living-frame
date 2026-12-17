/**
 * Automatic entry discovery: every `entries/<entry-id>/index.ts` is an entry. Shared by the viewer
 * (browser) and the checks (Node, through Vitest), so both see exactly the same list.
 */
import type { EntryModule } from "./api";

export const ENTRY_ID_PATTERN = /^_?[a-z0-9][a-z0-9_-]*$/;

export interface EntryRef {
  id: string;
  /** Path of the entry folder relative to the project root, e.g. `entries/_example`. */
  dir: string;
  load(): Promise<EntryModule>;
}

const loaders = import.meta.glob<EntryModule>("../entries/*/index.ts");

export function listEntries(): EntryRef[] {
  const refs: EntryRef[] = [];
  for (const [path, load] of Object.entries(loaders)) {
    const match = /\.\.\/entries\/([^/]+)\/index\.ts$/.exec(path);
    if (!match || match[1] === undefined) continue;
    const id = match[1];
    refs.push({ id, dir: `entries/${id}`, load: () => load() });
  }
  refs.sort((a, b) => a.id.localeCompare(b.id));
  return refs;
}

export function findEntry(id: string): EntryRef | undefined {
  return listEntries().find((e) => e.id === id);
}
