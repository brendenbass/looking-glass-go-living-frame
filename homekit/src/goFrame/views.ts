// The Go's playlist as a list of views for Apple Home (PLAN-home-player.md): which files make one
// view, each view's name, and the lines of the contract with the player (lkg-play, lkg-playing).
//
// Pure functions without imports, so the tools (tools/look.mjs, tools/go.mjs) can use homeName too.
//
// - The playlist is what the menu makes of media/: regular files with a media extension, not
//   hidden, sorted with strcasecmp (lkg-menu src/media_scan.c media_extension, media_item_compare;
//   src/gallery_playback.c gallery_playback_collect). Folders inside media/ are not followed here.
// - A view is one or more files: arriving, staying and leaving are one view. The daily job's
//   programme names its files NN-<view>-<part>.mp4 (weather-show/programme/lib.mjs playOrder), so
//   a programme view is known by its id whatever its number today; the projector's up and down are
//   not views. Any other file is a view by its own name (00-look, 00a-mary-today).
// - Names: the programme's views have fixed names; others take their title from names.json
//   (written by the tools' --title), else a name tidied from the file name. Every name is made safe
//   for Home (letters, digits, spaces and apostrophes, starting and ending with a letter or digit,
//   at most 40 characters) and no two are alike.

/** The menu's media extensions (media_scan.c), compared without regard to case. */
export const MEDIA_EXTENSIONS: readonly string[] = [".png", ".jpg", ".jpeg", ".heic", ".heif", ".bmp", ".gif", ".webp", ".mp4", ".mov", ".mkv", ".webm", ".avi", ".m4v"];

/** A file name the contract can carry: one word of plain characters (no space, no slash). */
export const CONTRACT_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;

/** The daily job's file names: a two-digit order number (the programme's 01 to 99, the cat show's 01 to 06). */
const PROGRAMME_FILE = /^(0[1-9]|[1-9][0-9])-/;

/** The programme's views with fixed names, by view id (weather-show/programme.json). */
export const FIXED_NAMES: Readonly<Record<string, string>> = {
  temps: "Temperatures",
  "temps-sway": "Temperatures swaying",
  rain: "Rain chance",
  countdown: "Countdown",
  mountain: "Village",
  nativity: "Nativity",
};

/** The programme's parts that are not views. */
const NOT_A_VIEW = new Set(["projector"]);

/** The first entry: the whole round. Identifier 1, as the tile's only input always had. */
export const PLAY_ALL_NAME = "Play all";
export const PLAY_ALL_ID = 1;

/** The longest name given to Home. */
export const NAME_MAX = 40;

export type Role = "arrive" | "stay" | "leave";
const ROLE_WORDS: Readonly<Record<string, Role>> = { in: "arrive", arrive: "arrive", stay: "stay", out: "leave", leave: "leave" };

export interface View {
  /** Stable across days: "programme:<id>" for the daily job's views, "file:<name>" for any other. */
  key: string;
  /** Its files, in playlist order. */
  files: string[];
  /** lkg-play's three names: start `first`, then stay within `from`..`to`. */
  first: string;
  from: string;
  to: string;
  /** The name before it is made unique: fixed, from names.json, or tidied from the file name. */
  name: string;
}

export interface ShowList {
  /** Every file the player plays, in its order. */
  playlist: string[];
  /** The views, in playlist order (by their first file). */
  views: View[];
  /** Files in the playlist that are in no view, with the reason (the projector, a name the contract cannot carry). */
  skipped: { file: string; why: string }[];
}

export function extensionOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i <= 0 ? "" : name.slice(i).toLowerCase();
}

/** The name without its media extension (names.json's key). */
export function stemOf(name: string): string {
  return MEDIA_EXTENSIONS.includes(extensionOf(name)) ? name.slice(0, name.lastIndexOf(".")) : name;
}

/** A file the menu puts in the playlist (by name; the caller checks it is a regular file). */
export function isMediaName(name: string): boolean {
  return name.length > 0 && !name.startsWith(".") && !name.includes("/") && MEDIA_EXTENSIONS.includes(extensionOf(name));
}

/** strcasecmp in the C locale: only A to Z fold. */
function asciiLower(s: string): string {
  return s.replace(/[A-Z]/g, (c) => c.toLowerCase());
}

export function compareNoCase(a: string, b: string): number {
  const x = asciiLower(a);
  const y = asciiLower(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/** media/'s names as the player's playlist: media files only, not hidden, in the menu's order. */
export function playlistOf(names: readonly string[]): string[] {
  return names.filter(isMediaName).sort(compareNoCase);
}

/** The role a file plays in its view, from its last word (`-in`, `-stay`, `-leave`, …), and the rest of its name. */
function splitRole(stem: string): { base: string; role: Role | null } {
  const m = /^(.+)-([a-z]+)$/.exec(stem);
  if (m && Object.hasOwn(ROLE_WORDS, m[2]!)) return { base: m[1]!, role: ROLE_WORDS[m[2]!]! };
  return { base: stem, role: null };
}

/** Which view a file belongs to, its role, and the name the view gets without a title. Null: not a view. */
function placeOf(file: string): { key: string; role: Role | null; fixed: string | null; tidy: string } | null {
  const stem = stemOf(file);
  if (PROGRAMME_FILE.test(stem)) {
    const rest = stem.replace(PROGRAMME_FILE, "");
    const words = rest.split("-");
    if (words.length > 1 && (words.at(-1) === "up" || words.at(-1) === "down") && NOT_A_VIEW.has(words.slice(0, -1).join("-"))) return null;
    const { base, role } = splitRole(rest);
    // A scene's own clip names repeat the view's id (15-nativity-nativity-arrive): one id.
    const parts = base.split("-");
    const id = parts.length > 1 && parts[0] === parts[1] ? parts.slice(1).join("-") : base;
    if (NOT_A_VIEW.has(id)) return null;
    return { key: `programme:${id}`, role, fixed: FIXED_NAMES[id] ?? null, tidy: tidyName(id) };
  }
  const { base, role } = splitRole(stem);
  return { key: `file:${base}`, role, fixed: null, tidy: tidyName(base) };
}

/** A name from a file name: without its order number, words split at '-', '_' and '.', the first letter capital. */
export function tidyName(stem: string): string {
  const bare = stem.replace(/^\d+[A-Za-z]?-/, "");
  const words = bare.split(/[-_.\s]+/).filter(Boolean).join(" ");
  const text = words || stem;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The name a view's key gives without a title (for a hidden entry whose own name is taken). */
export function nameOfKey(key: string): string {
  const i = key.indexOf(":");
  const kind = key.slice(0, i);
  const rest = key.slice(i + 1);
  if (kind === "programme") return FIXED_NAMES[rest] ?? homeName(tidyName(rest)) ?? "View";
  if (kind === "spare") return `Spare ${rest}`;
  return homeName(tidyName(rest)) ?? "View";
}

const HOME_CHARS = /[^\p{L}\p{N} ']/gu;
const HOME_NAME = /^[\p{L}\p{N}](?:[\p{L}\p{N} ']*[\p{L}\p{N}])?$/u;

/**
 * A name Home shows as written: letters, digits, spaces and apostrophes, starting and ending with
 * a letter or digit, at most 40 characters. Anything else becomes a space (commas, hyphens, emoji);
 * a long name is cut at a word. Null if nothing is left.
 */
export function homeName(raw: string): string | null {
  let s = raw.normalize("NFC").replace(/[‘’ʼ]/g, "'").replace(HOME_CHARS, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  if ([...s].length > NAME_MAX) {
    const chars = [...s].slice(0, NAME_MAX + 1).join("");
    const cut = chars.lastIndexOf(" ");
    s = (cut >= NAME_MAX / 2 ? chars.slice(0, cut) : [...s].slice(0, NAME_MAX).join("")).replace(/[^\p{L}\p{N}]+$/u, "");
  }
  return HOME_NAME.test(s) ? s : null;
}

/** Whether Home would show this name as it is (homeName changes nothing). */
export function isHomeName(name: string): boolean {
  return homeName(name) === name;
}

/** names.json, read leniently: { "version": 1, "titles": { "<file name without .mp4>": "<title>" } }. */
export function parseTitles(text: string | null): { titles: Record<string, string>; problem: string | null } {
  if (text === null) return { titles: {}, problem: null };
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return { titles: {}, problem: "names.json is not JSON" };
  }
  if (!doc || typeof doc !== "object" || (doc as { version?: unknown }).version !== 1) return { titles: {}, problem: "names.json is not version 1" };
  const raw = (doc as { titles?: unknown }).titles;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { titles: {}, problem: "names.json has no titles" };
  const titles: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (typeof v === "string" && v.trim()) titles[k] = v.trim().slice(0, 200);
  return { titles, problem: null };
}

/** The playlist grouped into views (playlist order), with each view's lkg-play names and its name before it is made unique. */
export function buildList(names: readonly string[], titles: Readonly<Record<string, string>> = {}): ShowList {
  const playlist = playlistOf(names);
  const skipped: ShowList["skipped"] = [];
  const groups = new Map<string, { key: string; files: { file: string; role: Role | null }[]; fixed: string | null; tidy: string }>();
  for (const file of playlist) {
    const place = placeOf(file);
    if (!place) {
      skipped.push({ file, why: "the projector, not a view" });
      continue;
    }
    if (!CONTRACT_FILE.test(file)) {
      skipped.push({ file, why: "a name the player's command cannot carry (letters, digits, '.', '_' and '-' only)" });
      continue;
    }
    const g = groups.get(place.key) ?? { key: place.key, files: [], fixed: place.fixed, tidy: place.tidy };
    g.files.push({ file, role: place.role });
    groups.set(place.key, g);
  }
  const views: View[] = [];
  for (const g of groups.values()) {
    const files = g.files.map((f) => f.file);
    const stays = g.files.filter((f) => f.role === "stay").map((f) => f.file);
    const middle = stays.length ? stays : g.files.filter((f) => f.role === null).map((f) => f.file);
    const arrive = g.files.find((f) => f.role === "arrive")?.file;
    const from = middle[0] ?? arrive ?? files[0]!;
    const to = middle.at(-1) ?? from;
    const title = g.fixed ? null : files.map((f) => titles[stemOf(f)]).find((t) => t !== undefined && homeName(t) !== null);
    views.push({ key: g.key, files, first: arrive ?? from, from, to, name: g.fixed ?? (title !== undefined && title !== null ? homeName(title)! : homeName(g.tidy) ?? "View") });
  }
  return { playlist, views, skipped };
}

/** Case-insensitive, as Home may compare names. */
export const fold = (s: string): string => s.normalize("NFC").toLocaleLowerCase("en");

/**
 * Makes names unique, in the order given (earlier names keep theirs; later ones get " 2", " 3", …),
 * never equal to anything in `taken`. Each result is still a Home name.
 */
export function uniqueNames(wanted: readonly string[], taken: readonly string[] = []): string[] {
  const used = new Set(taken.map(fold));
  return wanted.map((w) => {
    const base = homeName(w) ?? "View";
    let name = base;
    for (let n = 2; used.has(fold(name)); n++) {
      const suffix = ` ${n}`;
      const room = NAME_MAX - suffix.length;
      name = `${[...base].slice(0, room).join("").replace(/[^\p{L}\p{N}]+$/u, "")}${suffix}`;
    }
    used.add(fold(name));
    return name;
  });
}

// ---- the contract's lines (PLAN-home-player.md, "How it works") ----

export type PlayState = "playing" | "paused";
export type PlayMode = "all" | "held";

/** lkg-playing, written by the player: `<file name> playing|paused all|held`. */
export interface Playing {
  file: string;
  state: PlayState;
  mode: PlayMode;
}

/** Reads lkg-playing's first line; null if it does not follow the format. */
export function parsePlaying(text: string | null): Playing | null {
  if (text === null) return null;
  const line = text.split("\n")[0]!.trim();
  const words = line.split(/\s+/);
  if (words.length < 3) return null;
  const state = words.at(-2)!;
  const mode = words.at(-1)!;
  if ((state !== "playing" && state !== "paused") || (mode !== "all" && mode !== "held")) return null;
  // The player names the file; a path or the playlist's sidecar form (….mp4.json) gives the same name.
  let file = words.slice(0, -2).join(" ");
  file = file.slice(file.lastIndexOf("/") + 1).replace(/\.json$/, "");
  if (!file) return null;
  return { file, state, mode };
}

/** What lkg-play can ask. */
export type Command = { kind: "play"; view: View } | { kind: "all" } | { kind: "pause" } | { kind: "resume" };

/** lkg-play's one line for a command. Only contract-safe names ever reach it (buildList keeps no others). */
export function commandLine(c: Command): string {
  if (c.kind !== "play") return c.kind;
  for (const f of [c.view.first, c.view.from, c.view.to]) if (!CONTRACT_FILE.test(f)) throw new Error(`not a name the player's command can carry: ${f}`);
  return `play ${c.view.first} ${c.view.from} ${c.view.to}`;
}

/** What lkg-playing must say once the player has done a command. */
export interface Expectation {
  /** The file playing is one of these. */
  files?: string[];
  mode?: PlayMode;
  state?: PlayState;
}

/** For `play`: the playlist's files from `first` to `to`, held. */
export function expectationOf(c: Command, playlist: readonly string[]): Expectation {
  if (c.kind === "all") return { mode: "all" };
  if (c.kind === "pause") return { state: "paused" };
  if (c.kind === "resume") return { state: "playing" };
  const a = playlist.indexOf(c.view.first);
  const b = playlist.indexOf(c.view.to);
  const files = a >= 0 && b >= a ? playlist.slice(a, b + 1) : [...new Set([c.view.first, c.view.from, c.view.to])];
  return { files, mode: "held" };
}

export function meets(p: Playing | null, e: Expectation): boolean {
  if (!p) return false;
  if (e.mode && p.mode !== e.mode) return false;
  if (e.state && p.state !== e.state) return false;
  if (e.files && !e.files.includes(p.file)) return false;
  return true;
}

// ---- where the show is ----

/**
 * The view a file belongs to. A file in no view (the projector) counts as the view after it in the
 * playlist, so the tick moves on to what is coming. Null if the file is not in the playlist.
 */
export function viewOfFile(list: ShowList, file: string): View | null {
  const own = list.views.find((v) => v.files.includes(file));
  if (own) return own;
  const at = list.playlist.indexOf(file);
  if (at < 0 || list.views.length === 0) return null;
  const pos = (v: View) => list.playlist.indexOf(v.files[0]!);
  return list.views.find((v) => pos(v) > at) ?? list.views[0]!;
}

/** The next (+1) or previous (-1) view in playlist order, round the end. */
export function stepView(list: ShowList, from: View | null, step: 1 | -1): View | null {
  const n = list.views.length;
  if (n === 0) return null;
  const i = from ? list.views.findIndex((v) => v.key === from.key) : -1;
  if (i < 0) return step === 1 ? list.views[0]! : list.views[n - 1]!;
  return list.views[(i + step + n) % n]!;
}
