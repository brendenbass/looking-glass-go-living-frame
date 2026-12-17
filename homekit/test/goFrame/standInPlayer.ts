/**
 * A stand-in for the Go's player (patch 0006) that obeys the contract in PLAN-home-player.md,
 * "How it works", against a scratch run folder:
 * - it reads <run>/lkg-play every `pollMs` (the player: about four times a second), does it, and
 *   removes it; an unknown word or name is ignored, with one line in its log, and removed;
 * - it writes <run>/lkg-playing whole (hidden temp file, then rename) at every change, "all" at its
 *   start: `<file name> playing|paused all|held`;
 * - `play <first> <from> <to>`: start <first> now, then stay within <from>..<to>; `all <first>`:
 *   start <first> and play the round on from there; `all`: carry on, the round unlocked; `pause`,
 *   `resume`.
 * Clips change only when the test calls advance() (or every `clipMs` if given).
 */
import fs from "node:fs";
import path from "node:path";

export interface StandInState {
  index: number;
  file: string;
  state: "playing" | "paused";
  mode: "all" | "held";
  range: { from: number; to: number } | null;
}

export function standInPlayer(opts: { runDir: string; playlist: string[]; pollMs?: number; clipMs?: number; start?: number }) {
  const playlist = [...opts.playlist];
  const play = path.join(opts.runDir, "lkg-play");
  const playing = path.join(opts.runDir, "lkg-playing");
  const log: string[] = [];
  const seen: string[] = [];
  const s: StandInState = { index: opts.start ?? 0, file: playlist[opts.start ?? 0]!, state: "playing", mode: "all", range: null };
  let timer: ReturnType<typeof setInterval> | null = null;
  let clipTimer: ReturnType<typeof setInterval> | null = null;
  /** While false, lkg-play is left alone (a player that does not read it). */
  let reading = true;

  const write = () => {
    const tmp = path.join(opts.runDir, `.lkg-playing.${process.pid}`);
    fs.writeFileSync(tmp, `${s.file} ${s.state} ${s.mode}\n`);
    fs.renameSync(tmp, playing);
  };
  const go = (i: number) => {
    s.index = i;
    s.file = playlist[i]!;
  };
  const advance = () => {
    if (s.state === "paused") return;
    if (s.mode === "held" && s.range) {
      const { from, to } = s.range;
      if (s.index < from) go(s.index + 1);
      else if (s.index >= to) go(from);
      else go(s.index + 1);
    } else go((s.index + 1) % playlist.length);
    write();
  };
  const handle = (line: string) => {
    seen.push(line);
    const w = line.split(" ");
    const idx = (n: string | undefined) => (n === undefined ? -1 : playlist.indexOf(n));
    if (w[0] === "play" && w.length === 4 && w.slice(1).every((n) => idx(n) >= 0)) {
      go(idx(w[1]));
      s.mode = "held";
      s.state = "playing";
      s.range = { from: idx(w[2]), to: idx(w[3]) };
    } else if (w[0] === "all" && w.length === 2 && idx(w[1]) >= 0) {
      go(idx(w[1]));
      s.mode = "all";
      s.range = null;
    } else if (line === "all") {
      s.mode = "all";
      s.range = null;
    } else if (line === "pause") s.state = "paused";
    else if (line === "resume") s.state = "playing";
    else {
      log.push(`ignored: ${line}`);
      return;
    }
    write();
  };
  const pollOnce = () => {
    if (!reading) return;
    let text: string;
    try {
      text = fs.readFileSync(play, "utf8");
    } catch {
      return;
    }
    fs.rmSync(play, { force: true });
    handle(text.split("\n")[0]!.trim());
  };

  return {
    state: s,
    log,
    /** Every line it read from lkg-play, in order. */
    seen,
    start() {
      write();
      timer = setInterval(pollOnce, opts.pollMs ?? 50);
      if (opts.clipMs) clipTimer = setInterval(advance, opts.clipMs);
    },
    stop() {
      if (timer) clearInterval(timer);
      if (clipTimer) clearInterval(clipTimer);
      timer = null;
      clipTimer = null;
    },
    advance,
    pollOnce,
    /** Stops reading lkg-play (as a player that does not know it), or starts again. */
    reading(on: boolean) {
      reading = on;
    },
    /** A restart of the menu with a new playlist: all again from the first file. */
    restart(newList?: string[]) {
      if (newList) playlist.splice(0, playlist.length, ...newList);
      go(0);
      s.mode = "all";
      s.state = "playing";
      s.range = null;
      write();
    },
  };
}

/** A scratch Go: run folder, media/ with these files (and sidecars), held/ with optional titles. */
export function standInGo(root: string, files: string[], titles?: Record<string, string>) {
  const runDir = path.join(root, "run");
  const media = path.join(root, "data", "media");
  const held = path.join(root, "data", "held");
  fs.mkdirSync(runDir, { recursive: true });
  fs.mkdirSync(media, { recursive: true });
  fs.mkdirSync(held, { recursive: true });
  for (const f of files) {
    fs.writeFileSync(path.join(media, f), "clip");
    fs.writeFileSync(path.join(media, `${f}.json`), `{"finished":true,"repeat":1,"wide":2}`);
  }
  const names = path.join(held, "names.json");
  if (titles) fs.writeFileSync(names, JSON.stringify({ version: 1, titles }));
  return { runDir, media, held, names, paths: { runDir, media, names } };
}

/** Today's programme (15 Dec 2026, weather-show/daily/state/last-pushed.json), with the hand-put files of that day. */
export const PROGRAMME = [
  "01-projector-up.mp4",
  "02-temps-in.mp4",
  "03-temps-stay.mp4",
  "04-temps-out.mp4",
  "05-rain-in.mp4",
  "06-rain-stay.mp4",
  "07-rain-out.mp4",
  "08-countdown-in.mp4",
  "09-countdown-stay.mp4",
  "10-countdown-out.mp4",
  "11-projector-down.mp4",
  "12-mountain-arrive.mp4",
  "13-mountain-stay.mp4",
  "14-mountain-leave.mp4",
  "15-nativity-nativity-arrive.mp4",
  "16-nativity-nativity-stay.mp4",
  "17-nativity-nativity-leave.mp4",
];
export const HAND_PUT = ["00-look.mp4", "00a-mary-today.mp4", "00b-mary-blender.mp4", "00c-mary-meshy.mp4", "00d-nativity-deep.mp4"];
