// The clip store (--clip-store, off by default): finished clips of the weather show, kept by what
// they show and by the code and tools that made them, so a later take films and encodes only the
// clips it has no stored copy of (speed review, 3 Dec 2026: reports/speed-review/render-side.md).
//
// Why it is safe:
// - **The key holds everything that makes the clip's bytes**: the show script (whole), the page
//   settings (the day's numbers and weather only for clips that show them), the views, cat, fps and
//   this Go's calibration, the encoder settings, a hash of every source file of the page, the cat
//   and the loop maker, and the toolchain (Chrome without its patch number, its GPU renderer,
//   ffmpeg and x265, macOS).
// - **Every reuse is checked against today's page first:** a pass before the take draws each
//   stored clip's first and last frames and one frame a second of it, and their hashes (the
//   lossless RGBA as captured) must equal the stored ones, or the clip is filmed again and its
//   stored copy deleted.
// - A clip "shows the day" when its frames overlap the hologram's day window (dayWindow below):
//   from the projector rising out of the board to it sinking back. Not only the number and the
//   weather depend on the day: the beam's width follows the number's (`topR` in
//   living-frame/src/scene/weather.ts), so the projector's loading light differs from day to day
//   too (measured frame-exact on 3 Dec 2026: four takes with different days differ only in
//   cycle frames 517 to 1448, inside the window; 01-sleep and 06-return identical, and 02-wake
//   from frame 517 on not).

import { createHash } from "node:crypto";
import { closeSync, constants, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

/** Bump when the entry layout or the meaning of a key changes: older entries are then never found. */
export const STORE_FORMAT = 1;

/** Page settings only the day's hologram shows (the number, the weather): left out of the key of a clip outside the day window. */
export const DAY_KEYS = Object.freeze(["hi", "lo", "wx", "bolt"]);

/** One sample frame a second (at 30 fps), besides each clip's first and last. */
export const SAMPLE_EVERY = 30;

/** The store's default size limit: least recently used entries beyond it are deleted. */
export const STORE_MAX_BYTES = 4e9;

/** The hologram's windows that start it (the projector rising, its light, the number, the weather) and end it. */
const DAY_STARTS = ["rise", "loading", "glide", "expand", "digitsOn", "weatherOn"];
const DAY_ENDS = ["digitsOff", "weatherOff", "close", "lightOff", "sink"];
const DAY_REQUIRED = new Set(["digitsOn", "weatherOn", "digitsOff", "weatherOff"]);

/**
 * The frames (of the show cycle, inclusive) in which the hologram can show anything of the day:
 * from the first frame of any window that brings it up (the projector rising, its light, the
 * number, the weather) to the last of any that takes it away, with `margin` frames either side.
 * Throws if the script lacks the number's or the weather's windows, or a window is not [from, to].
 */
export function dayWindow(hologram, margin = 1) {
  const w = (k) => {
    const v = hologram?.[k];
    if (v === undefined && !DAY_REQUIRED.has(k)) return null;
    if (!Array.isArray(v) || v.length !== 2 || !v.every(Number.isInteger) || v[0] > v[1]) throw new Error(`clip store: the script's hologram.${k} is not [from, to]`);
    return v;
  };
  const starts = DAY_STARTS.map(w).filter(Boolean);
  const ends = DAY_ENDS.map(w).filter(Boolean);
  return { from: Math.min(...starts.map((v) => v[0])) - margin, to: Math.max(...ends.map((v) => v[1])) + margin };
}

/** Whether a clip [from, to) shows the day: it overlaps the day window. */
export function showsDay(clip, window) {
  return clip.from <= window.to && clip.to - 1 >= window.from;
}

/** JSON with object keys sorted at every level (the same value always gives the same text). */
export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

/** The page settings in a clip's key, sorted: all of them, or without DAY_KEYS for a clip that does not show the day. */
export function keyPage(page, day) {
  const pairs = page ? page.split("&").filter(Boolean) : [];
  return pairs.filter((p) => day || !DAY_KEYS.includes(p.slice(0, p.indexOf("=")))).sort().join("&");
}

/**
 * Chrome's version as the key and pruning count it: `Name/a.b.c.d` without its last (patch)
 * number, so a patch update keeps the store (4 Dec 2026: .107 to .108 emptied it, the picture
 * unchanged). Any other shape, and null, is returned unchanged.
 */
export function chromeKeyVersion(v) {
  const m = typeof v === "string" ? /^([^/\s]+\/\d+\.\d+\.\d+)\.\d+$/.exec(v) : null;
  return m ? m[1] : v;
}

export function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * A clip's key and what went into it. `take`: { script (the parsed show script), page (merged
 * settings), views, cat, fps, calibration }; `encode`: the encoder settings and sidecar;
 * `code`: the source hash; `tools`: toolchain versions. `day`: whether the clip shows the day.
 */
export function clipKey({ clip, day, take, encode, code, tools }) {
  const ingredients = {
    format: STORE_FORMAT,
    clip: { name: clip.name, from: clip.from, to: clip.to, repeat: clip.repeat },
    showsDay: day,
    script: take.script,
    page: keyPage(take.page, day),
    views: String(take.views),
    cat: take.cat,
    fps: take.fps,
    calibration: take.calibration,
    encode,
    code,
    tools,
  };
  return { key: sha256(canonical(ingredients)).slice(0, 40), ingredients };
}

/** A clip's sample frames (cycle frames): its first, then every `every`th, and its last. */
export function sampleFrames(clip, every = SAMPLE_EVERY) {
  const s = new Set([clip.from, clip.to - 1]);
  for (let f = clip.from; f < clip.to; f += every) s.add(f);
  return [...s].sort((a, b) => a - b);
}

/** The frames whose step (difference from the frame before) a join beside this clip reads: 30 from each end, inside the clip. */
export function stepFrames(clip, n = 30) {
  const s = new Set();
  for (let f = clip.from + 1; f <= Math.min(clip.from + n, clip.to - 1); f++) s.add(f);
  for (let f = Math.max(clip.to - n, clip.from + 1); f <= clip.to - 1; f++) s.add(f);
  return [...s].sort((a, b) => a - b);
}

/** The source files whose contents are in the code hash: every file under `dirs` (or a file named there) but tests, notes and installed packages. */
export function sourceFiles(root, dirs) {
  const out = [];
  const skipDir = new Set(["node_modules", "test", "tests", "out", "dist", "captures", "reports"]);
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.name.startsWith(".")) continue;
      if (e.isDirectory()) {
        if (!skipDir.has(e.name)) walk(p);
      } else if (e.isFile() && !/\.(md|log)$/.test(e.name) && !/\.test\.[a-z]+$/.test(e.name)) out.push(p);
    }
  };
  for (const d of dirs) {
    const p = join(root, d);
    if (!existsSync(p)) continue;
    if (statSync(p).isFile()) out.push(p);
    else walk(p);
  }
  return out.sort().map((p) => relative(root, p));
}

/** sha256 over the paths and contents of `files` (relative to root): changes when any of them does. */
export function codeHash(root, files) {
  const h = createHash("sha256");
  for (const f of files) {
    h.update(`${f}\0`);
    h.update(readFileSync(join(root, f)));
    h.update("\0");
  }
  return h.digest("hex");
}

/** md5 of a file, read in pieces. */
export function md5File(path) {
  const h = createHash("md5");
  const fd = openSync(path, "r");
  try {
    const buf = Buffer.allocUnsafe(8 << 20);
    for (;;) {
      const n = readSync(fd, buf, 0, buf.length, null);
      if (!n) break;
      h.update(buf.subarray(0, n));
    }
  } finally {
    closeSync(fd);
  }
  return h.digest("hex");
}

/** Copies a file as an APFS clone when it can (instant, no extra space), else byte for byte. */
export function cloneFile(from, to) {
  copyFileSync(from, to, constants.COPYFILE_FICLONE);
}

/**
 * The store on disk: `<dir>/<key>/clip.mp4` and `entry.json`. Writes go to a temporary folder that
 * is renamed into place, so a reader never sees half an entry.
 */
export function openStore(dir, { now = () => new Date() } = {}) {
  mkdirSync(dir, { recursive: true });
  const entryDir = (key) => join(dir, key);
  const readEntry = (key) => {
    const p = join(entryDir(key), "entry.json");
    if (!existsSync(p)) return null;
    try {
      return JSON.parse(readFileSync(p, "utf8"));
    } catch {
      return null;
    }
  };
  const api = {
    dir,
    /** The entry for `key` if it is whole (format, size and md5 of its clip), else null; a broken entry is deleted. */
    lookup(key) {
      const e = readEntry(key);
      if (!e) {
        if (existsSync(entryDir(key))) api.remove(key);
        return null;
      }
      const clip = join(entryDir(key), "clip.mp4");
      const ok = e.format === STORE_FORMAT && e.key === key && existsSync(clip) && statSync(clip).size === e.file?.bytes && md5File(clip) === e.file?.md5;
      if (!ok) {
        api.remove(key);
        return null;
      }
      return { ...e, clipPath: clip };
    },
    /** Stores a finished clip under `key` (replacing any entry there); `entry` is everything but the file. */
    put(key, clipPath, entry) {
      const tmp = join(dir, `.tmp-${key}-${process.pid}`);
      rmSync(tmp, { recursive: true, force: true });
      mkdirSync(tmp);
      cloneFile(clipPath, join(tmp, "clip.mp4"));
      const file = { bytes: statSync(clipPath).size, md5: md5File(clipPath) };
      const t = now().toISOString();
      const e = { format: STORE_FORMAT, key, ...entry, file, made: t, lastUsed: t };
      writeFileSync(join(tmp, "entry.json"), JSON.stringify(e, null, 2) + "\n");
      rmSync(entryDir(key), { recursive: true, force: true });
      renameSync(tmp, entryDir(key));
      return e;
    },
    /** Marks an entry used now (for the size limit's order). */
    used(key) {
      const e = readEntry(key);
      if (!e) return;
      e.lastUsed = now().toISOString();
      writeFileSync(join(entryDir(key), "entry.json"), JSON.stringify(e, null, 2) + "\n");
    },
    remove(key) {
      rmSync(entryDir(key), { recursive: true, force: true });
    },
    /** Every entry: { key, bytes, lastUsed, code, tools, ok }. */
    list() {
      const out = [];
      for (const name of readdirSync(dir)) {
        if (name.startsWith(".")) continue;
        const e = readEntry(name);
        const clip = join(entryDir(name), "clip.mp4");
        out.push({ key: name, bytes: existsSync(clip) ? statSync(clip).size : 0, lastUsed: e?.lastUsed ?? "", code: e?.ingredients?.code ?? null, tools: e?.ingredients?.tools ?? null, ok: Boolean(e) });
      }
      return out;
    },
    /**
     * Deletes what can never be used again or does not fit: entries made by other code or tools
     * (`code`, `tools`), unreadable ones and leftovers of interrupted writes, then the least
     * recently used beyond `maxBytes`. Returns the deleted keys.
     */
    prune({ code, tools, maxBytes = STORE_MAX_BYTES } = {}) {
      const gone = [];
      for (const name of readdirSync(dir)) if (name.startsWith(".tmp-")) rmSync(join(dir, name), { recursive: true, force: true });
      const entries = api.list();
      for (const e of entries) {
        const stale = !e.ok || (code !== undefined && e.code !== code) || (tools !== undefined && canonical(e.tools) !== canonical(tools));
        if (stale) {
          api.remove(e.key);
          gone.push(e.key);
        }
      }
      const live = entries.filter((e) => !gone.includes(e.key)).sort((a, b) => (a.lastUsed < b.lastUsed ? 1 : a.lastUsed > b.lastUsed ? -1 : 0));
      let total = 0;
      for (const e of live) {
        total += e.bytes;
        if (total > maxBytes) {
          api.remove(e.key);
          gone.push(e.key);
        }
      }
      return gone;
    },
  };
  return api;
}
