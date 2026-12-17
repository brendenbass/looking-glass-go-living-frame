// The player's files, read and written for the Apple Home player (PLAN-home-player.md, "How it works"):
//
// - <run>/lkg-playing, written by the player at every change: what plays. Read here.
// - <run>/lkg-play, written here (a hidden temp file, then a rename), read and removed by the player
//   about four times a second.
// - media/'s names (the playlist) and held/names.json (titles), read here, never written.
//
// Two ways, one behaviour:
// - local (the helper on the Go): plain file calls. Each opens, reads and closes at once, so nothing
//   stays open on the data partition (the Go unmounts it for its USB-disk mode; LESSONS.md). The
//   run folder is a memory file system, so reading lkg-playing every second costs next to nothing.
// - scripts (the Mac, over ssh; bash on the Mac in tests): one fixed bash script per call, as
//   goLink.ts does for the screen. Nothing from Home is pasted into a script except lkg-play's own
//   line, and that is built only from names the contract allows (views.ts CONTRACT_FILE).

import fs from "node:fs";
import path from "node:path";
import type { RunResult, Transport } from "./goLink.ts";
import { CONTRACT_FILE, meets, parsePlaying } from "./views.ts";
import type { Expectation } from "./views.ts";

export const PLAY_FILE = "lkg-play";
export const PLAYING_FILE = "lkg-playing";

/** Where the player's files are. */
export interface ShowPaths {
  /** The player's runtime folder (/run/user/1000). */
  runDir: string;
  /** The folder the menu plays. */
  media: string;
  /** The titles the tools write. */
  names: string;
  /** The helper's views file (each view's place in Home); read by the command line only. */
  views?: string;
}

/** The installed helper's views file on the Go (beside its settings; settings.ts viewsFileFor). */
export const GO_VIEWS_FILE = "/var/lib/lkg/config/go-frame-home/go-frame-views.json";

/** The Go's own places (the ssh scripts always use these; the local link may be pointed elsewhere in tests). */
export const SHOW_PATHS: ShowPaths = { runDir: "/run/user/1000", media: "/home/lkg/data/media", names: "/home/lkg/data/held/names.json", views: GO_VIEWS_FILE };

/** names.json larger than this is not read. */
export const NAMES_MAX_BYTES = 64 * 1024;
/** The views file larger than this is not read. */
const VIEWS_MAX_BYTES = 512 * 1024;
/** lkg-playing and lkg-play are one short line; no more than this is read. */
const LINE_MAX_BYTES = 4096;
/** How often a waiting command looks at the files. */
export const SEND_POLL_MS = 100;

export interface Listing {
  /** media/'s regular, visible files (any order); null if media/ could not be read (the data partition away). */
  names: string[] | null;
  /** names.json's text; null if there is none. */
  titles: string | null;
  /** lkg-playing's text; null if there is none. */
  playing: string | null;
}

/**
 * How a command went:
 * - done: the player took lkg-play and lkg-playing says it did what was asked;
 * - not-read: lkg-play was still there at the end (no player that knows it): it was taken back;
 * - not-taken: the player removed lkg-play but lkg-playing does not show it done (an unknown name);
 * - superseded: a newer command replaced this one before the player read it;
 * - refused: nothing was written (no run folder, or it could not be written).
 */
export type SendOutcome = "done" | "not-read" | "not-taken" | "superseded" | "refused";

export interface SendResult {
  outcome: SendOutcome;
  /** lkg-playing's text at the end (null if missing or not read). */
  playing: string | null;
  /** For refused: why. */
  why?: string;
}

export interface ShowFiles {
  readonly describe: string;
  /** True on the Go itself: playing() is cheap enough for every second. */
  readonly local: boolean;
  playing(): Promise<string | null>;
  listing(): Promise<Listing>;
  /** Writes one line to lkg-play and waits up to waitMs for the player to do it. */
  send(line: string, expect: Expectation, opts: { waitMs: number }): Promise<SendResult>;
  /** The helper's views file, or null if there is none (or no path is known). For the command line. */
  viewsText(): Promise<string | null>;
}

/** The lines lkg-play may hold: our own, nothing else. */
export function checkLine(line: string): string {
  if (line === "all" || line === "pause" || line === "resume") return line;
  const words = line.split(" ");
  if (words.length === 4 && words[0] === "play" && words.slice(1).every((w) => CONTRACT_FILE.test(w))) return line;
  if (words.length === 2 && words[0] === "all" && CONTRACT_FILE.test(words[1]!)) return line;
  throw new Error(`not a line lkg-play takes: ${line.slice(0, 80)}`);
}

function checkExpectation(e: Expectation): Expectation {
  for (const f of e.files ?? []) if (!CONTRACT_FILE.test(f)) throw new Error(`not a file name the player's files can carry: ${f.slice(0, 80)}`);
  if (e.mode !== undefined && e.mode !== "all" && e.mode !== "held") throw new Error("bad mode");
  if (e.state !== undefined && e.state !== "playing" && e.state !== "paused") throw new Error("bad state");
  return e;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- local: plain file calls on the Go ----

/** Reads at most `max` bytes of a file, or null if it is not there. Opened and closed at once. */
function readSmall(file: string, max: number): string | null {
  let fd: number | null = null;
  try {
    fd = fs.openSync(file, "r");
    const buf = Buffer.alloc(max);
    const n = fs.readSync(fd, buf, 0, max, 0);
    return buf.subarray(0, n).toString("utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

export function localShowFiles(paths: ShowPaths = SHOW_PATHS): ShowFiles {
  const play = path.join(paths.runDir, PLAY_FILE);
  const playing = path.join(paths.runDir, PLAYING_FILE);
  /** names.json is read again only when its size or time changes. */
  let titlesCache: { key: string; text: string | null } | null = null;
  const readPlaying = (): string | null => {
    try {
      return readSmall(playing, LINE_MAX_BYTES);
    } catch {
      return null;
    }
  };
  const readPlay = (): string | null => {
    try {
      return readSmall(play, LINE_MAX_BYTES);
    } catch {
      return null;
    }
  };

  return {
    describe: `this Go (local): ${paths.runDir}, ${paths.media}`,
    local: true,
    viewsText: async () => {
      if (!paths.views) return null;
      try {
        return readSmall(paths.views, VIEWS_MAX_BYTES);
      } catch {
        return null;
      }
    },
    playing: async () => readPlaying(),
    listing: async () => {
      let names: string[] | null;
      try {
        names = fs
          .readdirSync(paths.media, { withFileTypes: true })
          .filter((e) => e.isFile() && !e.name.startsWith("."))
          .map((e) => e.name);
      } catch {
        names = null;
      }
      let titles: string | null = null;
      try {
        const st = fs.statSync(paths.names);
        const key = `${st.ino}:${st.size}:${st.mtimeMs}`;
        if (titlesCache?.key === key) titles = titlesCache.text;
        else {
          titles = st.isFile() && st.size <= NAMES_MAX_BYTES ? readSmall(paths.names, NAMES_MAX_BYTES) : null;
          titlesCache = { key, text: titles };
        }
      } catch {
        titlesCache = null;
      }
      return { names, titles, playing: readPlaying() };
    },
    send: async (rawLine, rawExpect, { waitMs }) => {
      const line = checkLine(rawLine);
      const expect = checkExpectation(rawExpect);
      if (!fs.existsSync(paths.runDir)) return { outcome: "refused", playing: null, why: "no-runtime-dir" };
      const tmp = path.join(paths.runDir, `.${PLAY_FILE}.${process.pid}.${Math.random().toString(36).slice(2, 8)}`);
      try {
        fs.writeFileSync(tmp, `${line}\n`);
        fs.renameSync(tmp, play);
      } catch {
        try {
          fs.rmSync(tmp, { force: true });
        } catch {
          // nothing more to do
        }
        return { outcome: "refused", playing: null, why: "could-not-write" };
      }
      const end = Date.now() + waitMs;
      let consumed = false;
      for (;;) {
        const cur = readPlay();
        if (cur !== null && cur.trim() !== line) return { outcome: "superseded", playing: readPlaying() };
        if (cur === null) {
          consumed = true;
          const p = readPlaying();
          if (meets(parsePlaying(p), expect)) return { outcome: "done", playing: p };
        }
        if (Date.now() >= end) break;
        await sleep(SEND_POLL_MS);
      }
      if (!consumed) {
        // Nobody read it: take it back, so a player started later does not act on it.
        const cur = readPlay();
        if (cur !== null && cur.trim() === line) {
          try {
            fs.rmSync(play, { force: true });
          } catch {
            // the player may have taken it just now
          }
        }
        return { outcome: "not-read", playing: readPlaying() };
      }
      return { outcome: "not-taken", playing: readPlaying() };
    },
  };
}

// ---- scripts: the same over ssh (or bash on the Mac in tests) ----

const SAFE_PATH = /^\/[A-Za-z0-9._/-]+$/;

function checkPaths(p: ShowPaths): ShowPaths {
  if (!SAFE_PATH.test(p.runDir) || !SAFE_PATH.test(p.media) || !SAFE_PATH.test(p.names) || (p.views !== undefined && !SAFE_PATH.test(p.views))) throw new Error("show paths must be plain absolute paths");
  return p;
}

/** Prints the views file as base64 on one line (or "-"): `VIEWS <base64>|-`. Reads nothing else. */
export function viewsScript(paths: ShowPaths = SHOW_PATHS): string {
  const p = checkPaths(paths);
  return `{
set -u
trap '' HUP PIPE
${B64_FN}
printf 'VIEWS %s\\n' "$(b64 ${q(p.views ?? GO_VIEWS_FILE)} ${VIEWS_MAX_BYTES})"
}
`;
}

export function parseViews(stdout: string): string | null {
  const lines = stdout.split("\n").map((l) => l.replace(/\r$/, "")).filter((l) => l.startsWith("VIEWS "));
  if (lines.length !== 1) throw new ShowProtocolError("no views line in the Go's answer");
  return unb64(lines[0]!.slice(6));
}

/** Single-quoted for bash. */
function q(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/** Prints a file's first bytes as base64 on one line, or the word for a missing file. */
const B64_FN = `b64() { if [ -f "$1" ]; then head -c "$2" "$1" | base64 | tr -d '\\n'; echo; else echo "-"; fi; }`;

/**
 * Lists media/'s visible regular files, names.json and lkg-playing. Prints exactly:
 *   GOFRAME-SHOW v1
 *   MEDIA ok|missing
 *   FILE <name>            (one per file)
 *   TITLES <base64>|-
 *   PLAYING <base64>|-
 *   GOFRAME-SHOW-END
 */
export function listingScript(paths: ShowPaths = SHOW_PATHS): string {
  const p = checkPaths(paths);
  return `{
set -u
trap '' HUP PIPE
${B64_FN}
M=${q(p.media)}
echo "GOFRAME-SHOW v1"
if [ -d "$M" ]; then
  echo "MEDIA ok"
  for f in "$M"/*; do
    [ -f "$f" ] && [ ! -L "$f" ] || continue
    b=\${f##*/}
    case "$b" in *"
"*) continue ;; esac
    printf 'FILE %s\\n' "$b"
  done
else
  echo "MEDIA missing"
fi
printf 'TITLES %s\\n' "$(b64 ${q(p.names)} ${NAMES_MAX_BYTES})"
printf 'PLAYING %s\\n' "$(b64 ${q(path.posix.join(p.runDir, PLAYING_FILE))} ${LINE_MAX_BYTES})"
echo "GOFRAME-SHOW-END"
}
`;
}

/** The show protocol's answer was not in its format. */
export class ShowProtocolError extends Error {
  override name = "ShowProtocolError";
}

function unb64(word: string): string | null {
  if (word === "-") return null;
  if (!/^[A-Za-z0-9+/=]*$/.test(word)) throw new ShowProtocolError("unexpected text where base64 was expected");
  return Buffer.from(word, "base64").toString("utf8");
}

export function parseListing(stdout: string): Listing {
  const lines = stdout.split("\n").map((l) => l.replace(/\r$/, ""));
  const s = lines.indexOf("GOFRAME-SHOW v1");
  const e = lines.indexOf("GOFRAME-SHOW-END");
  if (s < 0 || e < s) throw new ShowProtocolError("no show listing in the Go's answer");
  const block = lines.slice(s + 1, e);
  const media = block.shift();
  if (media !== "MEDIA ok" && media !== "MEDIA missing") throw new ShowProtocolError("unexpected MEDIA line");
  const names: string[] = [];
  let titles: string | null | undefined;
  let playing: string | null | undefined;
  for (const l of block) {
    if (l.startsWith("FILE ")) names.push(l.slice(5));
    else if (l.startsWith("TITLES ")) titles = unb64(l.slice(7));
    else if (l.startsWith("PLAYING ")) playing = unb64(l.slice(8));
    else throw new ShowProtocolError("unexpected line in the show listing");
  }
  if (titles === undefined || playing === undefined) throw new ShowProtocolError("the show listing is incomplete");
  return { names: media === "MEDIA ok" ? names : null, titles, playing };
}

/**
 * Writes `line` to lkg-play (hidden temp file, then mv) and waits on the Go, looking every 0.1 s,
 * until the player has removed it and lkg-playing meets the expectation, or `tries` looks have
 * passed. A file still there at the end is taken back if it is still ours. Prints:
 *   SEND-RESULT done|not-read|not-taken|superseded
 *   PLAYING <base64>|-
 * or, writing nothing: SEND-FAIL no-runtime-dir (exit 3) | SEND-FAIL could-not-write (exit 4).
 */
export function sendScript(rawLine: string, rawExpect: Expectation, tries: number, paths: ShowPaths = SHOW_PATHS): string {
  const line = checkLine(rawLine);
  const expect = checkExpectation(rawExpect);
  const p = checkPaths(paths);
  if (!Number.isInteger(tries) || tries < 0 || tries > 600) throw new Error("tries must be a whole number from 0 to 600");
  const files = expect.files?.length ? expect.files.map(q).join("|") : "*";
  return `{
set -u
trap '' HUP PIPE
${B64_FN}
R=${q(p.runDir)}
P="$R/${PLAY_FILE}"
S="$R/${PLAYING_FILE}"
LINE=${q(line)}
WANT_MODE=${q(expect.mode ?? "")}
WANT_STATE=${q(expect.state ?? "")}
TRIES=${tries}
[ -d "$R" ] || { echo "SEND-FAIL no-runtime-dir"; exit 3; }
T="$R/.${PLAY_FILE}.$$"
if printf '%s\\n' "$LINE" > "$T" && mv -f "$T" "$P"; then :; else rm -f "$T"; echo "SEND-FAIL could-not-write"; exit 4; fi
# ok=1 when lkg-playing says what was asked: <file> playing|paused all|held
check() {
  ok=0; pl=""
  [ -f "$S" ] || return 0
  IFS= read -r pl < "$S" || true
  set -f; set -- $pl; set +f
  n=$#
  [ "$n" -ge 3 ] || return 0
  eval "st=\\\${$((n - 1))}; md=\\\${$n}"
  case "$st" in playing|paused) ;; *) return 0 ;; esac
  case "$md" in all|held) ;; *) return 0 ;; esac
  f=""; i=1
  for w in "$@"; do [ "$i" -le $((n - 2)) ] && f="\${f:+$f }$w"; i=$((i + 1)); done
  f=\${f##*/}; f=\${f%.json}
  [ -z "$WANT_MODE" ] || [ "$md" = "$WANT_MODE" ] || return 0
  [ -z "$WANT_STATE" ] || [ "$st" = "$WANT_STATE" ] || return 0
  case "$f" in ${files}) ok=1 ;; esac
  return 0
}
result=""; consumed=0; i=0
while :; do
  if [ -e "$P" ]; then
    cur=""; IFS= read -r cur < "$P" || true
    if [ "$cur" != "$LINE" ]; then result=superseded; break; fi
  else
    consumed=1
    check
    if [ "$ok" = 1 ]; then result=done; break; fi
  fi
  [ "$i" -ge "$TRIES" ] && break
  sleep 0.1
  i=$((i + 1))
done
if [ -z "$result" ]; then
  if [ "$consumed" = 1 ]; then result=not-taken
  else
    cur=""; [ -e "$P" ] && { IFS= read -r cur < "$P" || true; }
    [ "$cur" = "$LINE" ] && rm -f "$P"
    result=not-read
  fi
fi
echo "SEND-RESULT $result"
printf 'PLAYING %s\\n' "$(b64 "$S" ${LINE_MAX_BYTES})"
}
`;
}

export function parseSend(r: Pick<RunResult, "code" | "stdout">): SendResult {
  const lines = r.stdout.split("\n").map((l) => l.replace(/\r$/, ""));
  const fail = lines.find((l) => /^SEND-FAIL (no-runtime-dir|could-not-write)$/.test(l));
  if (fail && (r.code === 3 || r.code === 4)) return { outcome: "refused", playing: null, why: fail.slice(10) };
  const results = lines.filter((l) => l.startsWith("SEND-RESULT "));
  const playingLines = lines.filter((l) => l.startsWith("PLAYING "));
  if (r.code !== 0 || results.length !== 1 || playingLines.length !== 1) throw new ShowProtocolError("unexpected answer to a player command");
  const m = /^SEND-RESULT (done|not-read|not-taken|superseded)$/.exec(results[0]!);
  if (!m) throw new ShowProtocolError("unexpected result of a player command");
  return { outcome: m[1] as SendOutcome, playing: unb64(playingLines[0]!.slice(8)) };
}

/** The Go could not be reached for a show read or command. */
export class ShowUnreachableError extends Error {
  override name = "ShowUnreachableError";
}

function reason(r: RunResult): string {
  if (r.timedOut) return "no answer in time";
  const text = (r.stderr.trim() || r.stdout.trim()).split("\n").filter(Boolean).pop() ?? "";
  const clean = text.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 160);
  return clean ? `exit ${r.code}: ${clean}` : `exit ${r.code}`;
}

/** The scripts over a transport: ssh to the Go from the Mac, or bash on the Mac in tests. */
export function scriptShowFiles(opts: { transport: Transport; paths?: ShowPaths; listingTimeoutMs?: number }): ShowFiles {
  const paths = checkPaths(opts.paths ?? SHOW_PATHS);
  const listingTimeoutMs = opts.listingTimeoutMs ?? 10_000;
  const listing = async (): Promise<Listing> => {
    const r = await opts.transport.run(listingScript(paths), { timeoutMs: listingTimeoutMs });
    if (r.timedOut || r.code !== 0) throw new ShowUnreachableError(reason(r));
    return parseListing(r.stdout);
  };
  return {
    describe: opts.transport.describe,
    local: false,
    playing: async () => (await listing()).playing,
    listing,
    viewsText: async () => {
      const r = await opts.transport.run(viewsScript(paths), { timeoutMs: listingTimeoutMs });
      if (r.timedOut || r.code !== 0) throw new ShowUnreachableError(reason(r));
      return parseViews(r.stdout);
    },
    send: async (line, expect, { waitMs }) => {
      const tries = Math.ceil(waitMs / SEND_POLL_MS);
      const r = await opts.transport.run(sendScript(line, expect, tries, paths), { timeoutMs: waitMs + listingTimeoutMs });
      if (r.timedOut || ![0, 3, 4].includes(r.code)) throw new ShowUnreachableError(reason(r));
      return parseSend(r);
    },
  };
}
