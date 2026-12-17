// Which inputs the TV has, and each view's identifier for good (PLAN-home-player.md).
//
// - Every view gets an identifier the first time it is seen, kept in a small file in the helper's
//   own home, beside its settings (/var/lib/lkg/config/go-frame-home/go-frame-views.json on the Go),
//   never in the pairing folder. An identifier is never given to another view: `next` only grows.
//   Play all is identifier 1, as the tile's only input always was.
// - How the list follows media/ on a paired tile (from hap-nodejs 0.14.3, lib/Accessory.js): adding
//   or removing a service on a published accessory that is not bridged calls
//   enqueueConfigurationUpdate(); one second later the accessory's whole layout (services and
//   characteristics, values left out) is hashed, and if it changed, the configuration number (c#)
//   goes up by one, is saved with the pairing, and the Bonjour record is announced again. That is
//   how controllers learn that they must read the layout again. Values, on the other hand, reach
//   every subscribed controller at once as events.
// - So a view that leaves media/ is hidden, not removed: its service stays, with
//   CurrentVisibilityState HIDDEN and IsConfigured NOT_CONFIGURED (both values, sent as events at
//   once, with no new layout). When it comes back (tomorrow's rain chance, a look put up again) it
//   is shown again the same way, in the same place. Hidden views are removed, the longest gone
//   first, only to stay under the cap. While the player is an older one (no lkg-playing), nothing is
//   added: the list is Play all.
// - Places the phone shows (17 Dec 2026): on the owner's iPhone only the places made on 15 Dec
//   (2 to 11) could be chosen; places added later (12 and up), shown or hidden first, never
//   appeared, although a controller (likely the home hub) read them and wrote their names back.
//   Renaming, hiding and showing the 15 Dec places reach the phone every time. So a place counts as
//   known to the phone only if Home has chosen it (a write of ActiveIdentifier proves the phone
//   listed it when the choice or the scene was made) or it was made on 15 Dec (`phone` in the
//   record; the file of 15 to 17 Dec is marked once on load). A view takes, in order: its own known
//   place; a hidden known place of the same name; a hidden test view's known place (a `file:` entry
//   not in media/, oldest first); its own place even if unknown; a hidden place of the same name;
//   a spare place; a new one. Programme views keep their own places, shown or hidden, and nobody
//   takes them. A view that leaves an unknown place for a known one leaves it behind as a spare.
// - The services are rebuilt at a restart from this file in the same set (shown or hidden), so a
//   restart of the helper does not change the list.

import fs from "node:fs";
import path from "node:path";
import { silentLogger } from "../log.ts";
import type { Logger } from "../log.ts";
import { FIXED_NAMES, PLAY_ALL_ID, PLAY_ALL_NAME, fold, nameOfKey, uniqueNames } from "./views.ts";
import type { View } from "./views.ts";

/** At most this many inputs (Play all included): with the information, protocol and TV services, well under hap-nodejs's 100. */
export const MAX_INPUTS = 50;
/** Views remembered in the file at most (the oldest gone are forgotten; their identifiers are never reused). */
export const MAX_REMEMBERED = 500;
/** A view's "seen" time is written again only when it is older than this (few writes to the card). */
const SEEN_REFRESH_MS = 60 * 60 * 1000;

export interface ViewRecord {
  id: number;
  /** It has a service (shown or hidden). */
  listed: boolean;
  /** When it was last in media/ (ISO time). */
  seen: string;
  /** Its name in Home when last listed. */
  name: string;
  /**
   * How it is known that the phone shows this place: the ISO time Home first chose it, or
   * FIRST_DAY for a place made on 15 Dec 2026. Absent: not known (it may not be on the phone).
   */
  phone?: string;
}

export interface ViewsDoc {
  version: 1;
  /** The next identifier to give. */
  next: number;
  views: Record<string, ViewRecord>;
  /** 1: the records carry `phone`. Absent in the files of 15 to 17 Dec, which are marked once on load. */
  marks?: 1;
}

/** The mark of the places made on 15 Dec 2026, 15:39 (2 to 11), the only ones the phone showed on 17 Dec. */
export const FIRST_DAY = "made 15 Dec 2026";
export const FIRST_DAY_IDS: readonly number[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

export function emptyDoc(): ViewsDoc {
  return { version: 1, next: PLAY_ALL_ID + 1, views: {}, marks: 1 };
}

/** Whether the phone is known to show this place. */
export const known = (r: ViewRecord | undefined): boolean => r?.phone !== undefined;

/** A file of 15 to 17 Dec (no `marks`): the places made on the first day are marked. Changes nothing otherwise. */
export function markFirstDay(doc: ViewsDoc): { doc: ViewsDoc; marked: number[] } {
  if (doc.marks === 1) return { doc, marked: [] };
  const d = structuredClone(doc);
  const marked: number[] = [];
  for (const r of Object.values(d.views)) {
    if (FIRST_DAY_IDS.includes(r.id) && r.phone === undefined) {
      r.phone = FIRST_DAY;
      marked.push(r.id);
    }
  }
  d.marks = 1;
  return { doc: d, marked: marked.sort((a, b) => a - b) };
}

/** A document as read from the file, checked; null if it is not one. */
export function checkDoc(raw: unknown): ViewsDoc | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as { version?: unknown; next?: unknown; views?: unknown };
  if (d.version !== 1 || !Number.isInteger(d.next) || (d.next as number) < 2 || !d.views || typeof d.views !== "object" || Array.isArray(d.views)) return null;
  const views: Record<string, ViewRecord> = {};
  const ids = new Set<number>();
  for (const [key, v] of Object.entries(d.views as Record<string, unknown>)) {
    const r = v as Partial<ViewRecord> | null;
    if (!r || !Number.isInteger(r.id) || (r.id as number) < 2 || (r.id as number) >= (d.next as number) || ids.has(r.id as number)) return null;
    if (typeof r.listed !== "boolean" || typeof r.seen !== "string" || typeof r.name !== "string" || (r.phone !== undefined && typeof r.phone !== "string")) return null;
    ids.add(r.id as number);
    views[key] = { id: r.id as number, listed: r.listed, seen: r.seen, name: r.name, ...(r.phone !== undefined ? { phone: r.phone } : {}) };
  }
  const marks = (raw as { marks?: unknown }).marks;
  return { version: 1, next: d.next as number, views, ...(marks === 1 ? { marks: 1 as const } : {}) };
}

/** The identifiers file: read once at the start, written (hidden temp file, then rename) only when it changes. */
export class ViewRegistry {
  readonly file: string | null;
  private current: ViewsDoc;
  private readonly logger: Logger;

  constructor(opts: { file: string | null; doc?: ViewsDoc; logger?: Logger }) {
    this.file = opts.file;
    this.current = opts.doc ?? emptyDoc();
    this.logger = opts.logger ?? silentLogger;
  }

  static load(file: string, logger: Logger = silentLogger): ViewRegistry {
    let doc: ViewsDoc | null = null;
    try {
      doc = checkDoc(JSON.parse(fs.readFileSync(file, "utf8")));
      if (!doc) logger.warn(`the views file ${file} is not in its format: starting a new one (Home may show the views in new places)`);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") logger.warn(`the views file ${file} could not be read: starting a new one`);
    }
    const reg = new ViewRegistry({ file, doc: doc ?? emptyDoc(), logger });
    const m = markFirstDay(reg.current);
    if (m.doc !== reg.current) {
      reg.update(m.doc);
      logger.info(`the views file: places ${m.marked.join(", ") || "none"} marked as shown on the phone (made on 15 Dec); places made later are not, until Home chooses them`);
    }
    return reg;
  }

  /**
   * Home chose the place with this identifier: the phone showed it. Marked once, with the time.
   * Returns true if this is the first time.
   */
  markChosen(id: number, at: Date = new Date()): boolean {
    const r = Object.values(this.current.views).find((x) => x.id === id);
    if (!r || r.phone !== undefined) return false;
    const next = structuredClone(this.current);
    Object.values(next.views).find((x) => x.id === id)!.phone = at.toISOString();
    this.update(next);
    return true;
  }

  doc(): ViewsDoc {
    return structuredClone(this.current);
  }

  /** Takes a new document; writes it if it differs. */
  update(next: ViewsDoc): void {
    if (JSON.stringify(next) === JSON.stringify(this.current)) return;
    this.current = structuredClone(next);
    this.save();
  }

  private save(): void {
    if (!this.file) return;
    const tmp = path.join(path.dirname(this.file), `.${path.basename(this.file)}.${process.pid}.tmp`);
    try {
      fs.writeFileSync(tmp, JSON.stringify(this.current, null, 1) + "\n", { mode: 0o600 });
      fs.renameSync(tmp, this.file);
    } catch (err) {
      try {
        fs.rmSync(tmp, { force: true });
      } catch {
        // nothing more to do
      }
      this.logger.warn(`could not write the views file ${this.file}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

/** One input of the TV. */
export interface InputEntry {
  key: string;
  id: number;
  name: string;
  shown: boolean;
}

export interface InputPlan {
  /** In the order Home should show them: Play all is not among them; shown views in playlist order, then hidden ones by identifier. */
  entries: InputEntry[];
  /** Views in media/ that do not fit under the cap. */
  leftOut: View[];
  /** Records dropped now: hidden views removed to stay under the cap, or a view's newer place given up for an older one. */
  removed: string[];
  /** Views that took over another entry's identifier and service: a hidden view of the same name, a known place, or a spare. */
  moved: { from: string; to: string; id: number; why: MoveReason }[];
  doc: ViewsDoc;
}

/** The names Home shows for these views, unique, fixed names first, never "Play all". */
export function displayNames(views: readonly View[], taken: readonly string[] = []): Map<string, string> {
  const fixedFirst = [...views.filter((v) => isFixed(v)), ...views.filter((v) => !isFixed(v))];
  const names = uniqueNames(
    fixedFirst.map((v) => v.name),
    [PLAY_ALL_NAME, ...taken],
  );
  return new Map(fixedFirst.map((v, i) => [v.key, names[i]!]));
}

function isFixed(v: View): boolean {
  return v.key.startsWith("programme:") && Object.hasOwn(FIXED_NAMES, v.key.slice("programme:".length));
}

/**
 * Spare places: hidden inputs with no view yet. None are made any more (17 Dec 2026): places added
 * after the first day never reached the phone, so a spare is only a last resort for a view, after
 * every place the phone shows. The three made on 17 Dec stay as they are.
 */
export const SPARES = 0;
export const SPARE_PREFIX = "spare:";
export const isSpare = (key: string): boolean => key.startsWith(SPARE_PREFIX);
const isProgramme = (key: string): boolean => key.startsWith("programme:");
const isTest = (key: string): boolean => key.startsWith("file:");

/** A name, or the same name with the " 2", " 3" uniqueNames once added. */
function sameName(stored: string, name: string): boolean {
  const a = fold(stored);
  const b = fold(name);
  return a === b || (a.startsWith(`${b} `) && /^\d+$/.test(a.slice(b.length + 1)));
}

export type MoveReason = "same name" | "known place" | "spare";

/**
 * The inputs the TV should have now. `views`: what media/ holds, in playlist order. `playerKnown`:
 * the player writes lkg-playing (else an older player: nothing is added and every view is hidden).
 *
 * Programme views keep their own places. Each view, in playlist order, takes (see the top of this
 * file): its own known place; a hidden known place of the same name; a
 * hidden test view's known place, oldest first; its own place; a hidden place of the same name; a
 * spare; its old identifier again; a new one. Taking a place moves the record to the new key with
 * its identifier (the service stays); a view that leaves its own listed place leaves it as a spare.
 */
export function planInputs(opts: { views: readonly View[]; playerKnown: boolean; doc: ViewsDoc; now: Date; max?: number; spares?: number }): InputPlan {
  const max = (opts.max ?? MAX_INPUTS) - 1; // Play all takes one
  const spares = opts.spares ?? SPARES;
  const doc = structuredClone(opts.doc);
  if (doc.marks !== 1) Object.assign(doc, markFirstDay(doc).doc);
  const nowIso = opts.now.toISOString();
  const present = opts.playerKnown ? opts.views.slice(0, max) : [];
  const leftOut = opts.playerKnown ? opts.views.slice(max) : [];
  const presentKeys = new Set(present.map((v) => v.key));
  const names = displayNames(present);
  const moved: InputPlan["moved"] = [];
  const removed: string[] = [];
  /** Free: listed, no view of media/ holds it now (and not taken in this plan). */
  const free = (k: string, r: ViewRecord) => r.listed && !presentKeys.has(k);
  const take = (from: string, to: string, why: MoveReason) => {
    const own = doc.views[to];
    const r = doc.views[from]!;
    delete doc.views[from];
    // Its own place, if it had one with a service, stays as a spare (no layout change).
    if (own?.listed) doc.views[`${SPARE_PREFIX}${own.id}`] = { ...own, name: `Spare ${own.id}` };
    doc.views[to] = r;
    moved.push({ from, to, id: r.id, why });
  };
  const pick = (want: (k: string, r: ViewRecord) => boolean) =>
    Object.entries(doc.views)
      .filter(([k, r]) => free(k, r) && want(k, r))
      .sort(([, a], [, b]) => a.id - b.id)[0];

  for (const v of present) {
    const name = names.get(v.key)!;
    const own = doc.views[v.key];
    if (own?.listed && (known(own) || isProgramme(v.key))) continue;
    const sameNamed = (want: (r: ViewRecord) => boolean) => pick((k, r) => !isProgramme(k) && !isSpare(k) && sameName(r.name, name) && want(r));
    const a = sameNamed(known) ?? pick((k, r) => isTest(k) && known(r));
    if (a) {
      take(a[0], v.key, sameName(a[1].name, name) ? "same name" : "known place");
      continue;
    }
    if (own?.listed) continue;
    const b = sameNamed(() => true);
    if (b) {
      take(b[0], v.key, "same name");
      continue;
    }
    const spare = pick((k) => isSpare(k));
    if (spare) take(spare[0], v.key, "spare");
    else if (!own) {
      doc.views[v.key] = { id: doc.next, listed: true, seen: nowIso, name };
      doc.next += 1;
    }
  }
  const shown: InputEntry[] = present.map((v) => {
    const name = names.get(v.key)!;
    const r = doc.views[v.key]!;
    r.listed = true;
    r.name = name;
    if (opts.now.getTime() - Date.parse(r.seen) > SEEN_REFRESH_MS || !Number.isFinite(Date.parse(r.seen)) || moved.some((m) => m.to === v.key)) r.seen = nowIso;
    return { key: v.key, id: r.id, name, shown: true };
  });

  // Spare places (none by default since 17 Dec; only while the new player runs).
  const listedCount = () => Object.values(doc.views).filter((r) => r.listed).length;
  if (opts.playerKnown) {
    let have = Object.entries(doc.views).filter(([k, r]) => isSpare(k) && r.listed).length;
    while (have < spares && listedCount() < max) {
      doc.views[`${SPARE_PREFIX}${doc.next}`] = { id: doc.next, listed: true, seen: nowIso, name: `Spare ${doc.next}` };
      doc.next += 1;
      have += 1;
    }
  }

  // Hidden: entries with a service but no view in media/ now. Beyond the cap, spares go first, then
  // the views gone longest; programme views last.
  const shownKeys = new Set(shown.map((e) => e.key));
  let hidden = Object.entries(doc.views)
    .filter(([k, r]) => r.listed && !shownKeys.has(k))
    .sort(([, a], [, b]) => a.id - b.id);
  if (shown.length + hidden.length > max) {
    const rank = (k: string) => (isSpare(k) ? 0 : isProgramme(k) ? 2 : 1);
    const byDrop = [...hidden].sort(([ka, a], [kb, b]) => rank(ka) - rank(kb) || Date.parse(a.seen) - Date.parse(b.seen) || a.id - b.id);
    const drop = new Set(byDrop.slice(0, shown.length + hidden.length - max).map(([k]) => k));
    for (const k of drop) {
      if (isSpare(k)) delete doc.views[k];
      else {
        doc.views[k]!.listed = false;
        removed.push(k);
      }
    }
    hidden = hidden.filter(([k]) => !drop.has(k));
  }
  // A hidden entry keeps its name if it is clear of every shown name and of the " 2" that only
  // made a name unique; else the name its key gives ("Look" for 00-look); else "Spare <id>".
  // Only while the new player runs: before the first read (a restart of the helper) a hidden name
  // may be the very one a view is about to come back under.
  const taken = [PLAY_ALL_NAME, ...shown.map((e) => e.name)];
  const clashes = (n: string) => taken.some((t) => sameName(n, t) || sameName(t, n));
  const hiddenEntries: InputEntry[] = hidden.map(([k, r]) => {
    if (opts.playerKnown) {
      const options = [/ \d+$/.test(r.name) && !isSpare(k) ? null : r.name, nameOfKey(k), `Spare ${r.id}`].filter((n): n is string => n !== null);
      r.name = options.find((n) => !clashes(n)) ?? uniqueNames([`Spare ${r.id}`], taken)[0]!;
    } else if (clashes(r.name)) r.name = uniqueNames([r.name], taken)[0]!;
    taken.push(r.name);
    return { key: k, id: r.id, name: r.name, shown: false };
  });

  // Forget the oldest unlisted views beyond the limit (their identifiers are never given again).
  const unlisted = Object.entries(doc.views).filter(([, r]) => !r.listed);
  const excess = Object.keys(doc.views).length - MAX_REMEMBERED;
  if (excess > 0) {
    unlisted
      .sort(([, a], [, b]) => Date.parse(a.seen) - Date.parse(b.seen) || a.id - b.id)
      .slice(0, excess)
      .forEach(([k]) => delete doc.views[k]);
  }
  return { entries: [...shown, ...hiddenEntries], leftOut, removed, moved, doc };
}

/** Shown entries in places the phone is not known to show (for a warning and the command line). */
export function unknownShown(plan: Pick<InputPlan, "entries" | "doc">): InputEntry[] {
  return plan.entries.filter((e) => e.shown && !known(plan.doc.views[e.key]));
}

/**
 * DisplayOrder (a TLV8 list): each identifier as type 1, little-endian in as few bytes as it needs,
 * the entries separated by an empty type 0, base64. Home lists the inputs in this order.
 */
export function displayOrder(ids: readonly number[]): string {
  const parts: Buffer[] = [];
  ids.forEach((id, i) => {
    if (i > 0) parts.push(Buffer.from([0x00, 0x00]));
    const bytes = id < 0x100 ? 1 : id < 0x10000 ? 2 : 4;
    const b = Buffer.alloc(bytes);
    b.writeUIntLE(id, 0, bytes);
    parts.push(Buffer.from([0x01, bytes]), b);
  });
  return Buffer.concat(parts).toString("base64");
}
