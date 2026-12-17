/**
 * The cats this page can show: every bench entry, `character-lab/entries/<id>/index.ts`, found
 * with a lazy glob (nothing of an entry is fetched until it is chosen). Every entry follows the
 * bench contract (`character-lab/src/api.ts`), so the page needs nothing entry-specific.
 */
import type { EntryModule } from "../../../character-lab/src/api";

/** Same rule as the bench: lower case, digits, `_` and `-`; a leading `_` marks the bench's own. */
export const ENTRY_ID_PATTERN = /^_?[a-z0-9][a-z0-9_-]*$/;

const loaders = import.meta.glob<EntryModule>("../../../character-lab/entries/*/index.ts");

const byId = new Map<string, () => Promise<EntryModule>>();
for (const [path, load] of Object.entries(loaders)) {
  const match = /\/entries\/([^/]+)\/index\.ts$/.exec(path);
  const id = match?.[1];
  if (id !== undefined && ENTRY_ID_PATTERN.test(id)) byId.set(id, load);
}

/** Entry ids found, sorted. */
export function listEntryIds(): string[] {
  return [...byId.keys()].sort((a, b) => a.localeCompare(b));
}

export function hasEntry(id: string): boolean {
  return byId.has(id);
}

/** Loads an entry's module (the first time it is asked for) and checks it exports `createCat`. */
export async function loadEntry(id: string): Promise<EntryModule> {
  const load = byId.get(id);
  if (!load) throw new Error(`no cat entry "${id}" (found: ${listEntryIds().join(", ") || "none"})`);
  const mod = await load();
  if (typeof mod.createCat !== "function") throw new Error(`entry "${id}" does not export createCat`);
  return mod;
}
