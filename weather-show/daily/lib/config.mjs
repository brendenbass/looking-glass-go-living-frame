// The daily weather show job: every setting in one place.
// No AI, no Claude, no paid service: Open-Meteo (free, no key), the loop maker, ssh to the Go.

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DAILY_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const ROOT = resolve(DAILY_DIR, "..", "..");

/**
 * What the job makes each day (PLAN-morning-programme.md, 4 Dec 2026; the owner: "I'm ready for us
 * to move to the new program, away from the cat show being the main focus"):
 * - "programme": the morning programme from weather-show/programme.json, assembled by
 *   weather-show/programme/assemble.mjs (lib/programme.mjs);
 * - "cat": the six-clip cat show from weather-show/show-timeline.json, exactly the job of 4 Dec
 *   (lib/job.mjs runDaily).
 * Either kind on the Go is replaced by the other at the next swap.
 */
export const MODE = "programme";

/**
 * The weather kinds the daily show may use: kinds the page can draw AND the owner has approved.
 * To enable a kind once the owner approves it (for example "partly", "cloudy" or "storm"), add it
 * here; nothing else needs to change. A kind the forecast asks for that is not listed here is shown
 * as its nearest listed stand-in (`STAND_INS` in mapping.mjs), and the log says so.
 */
// 1 Dec 2026, after the films on the Go: storm without the bolt ("Without the bolt") and partly and
// cloudy ("Both look right"). 3 Dec 2026: `rain` enabled now that the clips are H.265 (player 0005,
// permanent since 13:17): the rain film drew 29.6 frames a second on the Go, full speed, against 24.5
// in H.264 (go-player/HANDOFF.md, "Patch 0005 trial"); the owner: "I think it looks better".
// 17 Dec 2026: `snow` has its own look in depth, 99 Mbit/s at its busiest.
export const ENABLED_WX = Object.freeze(["clear", "partly", "cloudy", "rain", "storm", "snow"]);

/** The temperatures the hologram may show: what the page can draw (three digits or a minus sign shrink to fit). */
export const NUMBER_RANGE = Object.freeze({ min: -99, max: 199 });

/** Rain or storm with a lower chance than this (percent) is shown as "partly" (the daily code is the day's worst moment). */
export const RAIN_CHANCE_MIN = 40;

/** The place used until you set your own (New York City). */
export const DEFAULT_LOCATION = Object.freeze({ name: "New York, New York", latitude: 40.71, longitude: -74.01, timezone: "America/New_York", units: "fahrenheit" });

/**
 * Where the forecast is for. Copy weather-show/daily/location.example.json to location.local.json
 * (git-ignored) and put your own town in it; LOCATION_FILE names another file. Round the
 * coordinates to two decimals: a town is enough, and it is all that is sent to Open-Meteo. "units"
 * is "fahrenheit" (the default) or "celsius".
 */
function readLocation() {
  const file = process.env.LOCATION_FILE ?? join(DAILY_DIR, "location.local.json");
  if (!existsSync(file)) return DEFAULT_LOCATION;
  const l = JSON.parse(readFileSync(file, "utf8"));
  if (typeof l.name !== "string" || !Number.isFinite(l.latitude) || !Number.isFinite(l.longitude) || typeof l.timezone !== "string") {
    throw new Error(`${file}: it needs "name", "latitude", "longitude" and "timezone"`);
  }
  const units = l.units ?? "fahrenheit";
  if (units !== "fahrenheit" && units !== "celsius") throw new Error(`${file}: "units" must be "fahrenheit" or "celsius"`);
  return Object.freeze({ name: l.name, latitude: l.latitude, longitude: l.longitude, timezone: l.timezone, units });
}
export const LOCATION = readLocation();

/** A generic client name for Open-Meteo: no names, addresses or contact details. */
export const USER_AGENT = "weather-show-daily/1.0";

/** The Go, as every earlier session reached it (LESSONS.md, go-player/HANDOFF.md). */
export const GO = Object.freeze({
  host: "lkg@lkg.local",
  key: join(homedir(), ".ssh", "living_frame_go"),
  data: "/home/lkg/data",
  // The one sudo step allowed without the owner (LESSONS.md).
  restart: "sudo -n systemctl restart lkg-menu.service",
  // In the Go's memory (tmpfs, gone at a restart of the Go): the village switch's script, its lock,
  // what is armed and its log (programme mode; lib/programme-go.mjs). Never on the data partition.
  run: "/run/user/1000/lf-village",
});

/** The programme (MODE "programme"): the assembling tool, its store of takes and the render lock. */
export const PROGRAMME = Object.freeze({
  assemble: join(ROOT, "weather-show", "programme", "assemble.mjs"),
  /** The assembler's own store (also used by hand runs); loops/out is not in git. Takes stay between days. */
  store: join(ROOT, "loops", "out", "programme", "store"),
  /** The store is kept under this by the assembler (`--store-max-gb`): the least recently used takes go first. A day adds about 0.3 to 0.45 GB. */
  storeMaxGb: 8,
  /** One render at a time on this Mac: the render lock folder, as tools/lib/guard.mjs finds it. */
  renderLock: process.env.RENDER_LOCK ?? join(ROOT, "loops", "out", ".render.lock"),
  /** Each run's folder of clips in renders/ (APFS clones of the store's clips, so nearly free). */
  prefix: "programme",
});

/** The finished clips the Go needs: double-wide (since 1 Dec 2026), H.265 (since 3 Dec, player 0005; `--hevc`). */
export const CLIP_FORMAT = Object.freeze({ width: 2880, height: 2560, codec: "hevc", pixFmt: "yuv420p", wide: 2 });

/**
 * The four speed changes of Group 1 (PLAN-speed-group1.md; the owner: "Yes, do Group 1", 3 Dec
 * 2026). None changes the picture. Each is one line: false gives back the job as it was before it,
 * and all four false is exactly the job of 3 Dec at 14:22 (reports/speed-review/).
 */
export const SPEED = Object.freeze({
  /** The loop maker's `--x265-threads 10,2 --seek-cut`: the same clips, encoded about 1.6 times faster. */
  fastEncode: true,
  /**
   * The loop maker's `--clip-store` in STORE below: clips already made are re-used (sleep and
   * return every day; all six for a forecast seen before), each checked frame by frame first.
   */
  clipStore: true,
  /** Copies over Wi-Fi with 256 KB in flight (`COPY_SEND_BUFFER` in go.mjs): about 5.7 MB/s against 2; plain ssh if that cannot connect. */
  cappedCopy: true,
  /** A file the Go already holds (same size and md5, in media/ or held/show-prev/) is copied on the Go instead of over Wi-Fi. */
  reuseOnGo: true,
});

/**
 * A quick look (tools/look.mjs) sits in front of the day's show as media/00-look* until it is
 * cleared. With this on, the job takes a forgotten one off: at its swap, and also on a day the show
 * is unchanged (then with a menu restart of its own). false gives back the job as it was before
 * (it neither lists nor touches media/00-look*). PLAN-speed-leftovers.md, 4 Dec 2026.
 */
export const CLEAR_LOOK = true;

/** The clip store (speed.clipStore): not in git; the loop maker deletes the least recently used clips beyond the limit. */
export const STORE = Object.freeze({ dir: join(DAILY_DIR, "store"), maxGb: 5 });

/** One clip whose md5 the cheap check on the Go reads (it carries the number); the others are checked by size. */
export const PROBE_CLIP = "03-digits-on.mp4";

export const PATHS = Object.freeze({
  timeline: join(ROOT, "weather-show", "show-timeline.json"),
  makeLoop: join(ROOT, "loops", "make-loop.mjs"),
  state: join(DAILY_DIR, "state"),
  logs: join(DAILY_DIR, "logs"),
  renders: join(DAILY_DIR, "renders"),
  store: STORE.dir,
});

export const LIMITS = Object.freeze({
  /** A render takes about 15 minutes in H.265 (901 s measured 3 Dec; 414 s in H.264); stop it after this. */
  renderMs: 45 * 60_000,
  /**
   * The programme's assembling (MODE "programme"): about 17 minutes by hand when all four takes are
   * filmed (126 + 328 + 327 + 239 s on 4 Dec), slower under the scheduler, plus up to 40 minutes'
   * wait if someone else holds the render lock; 31 s when the store has everything. Stopped after this.
   */
  assembleMs: 90 * 60_000,
  /** The assembler's dry run (which takes the store has): reads files and hashes the code, about 1 s. */
  planMs: 2 * 60_000,
  /** Render folders kept on the Mac (about 434 MB each); older ones are deleted after a run that rendered. */
  keepRenders: 3,
  /** Free space the Go must have beyond the new clips. */
  freeMarginBytes: 300e6,
  /** Copying runs at 0.55 to 1 MB/s (LESSONS.md); a file gets bytes / this + 2 minutes before it is given up. */
  copyMinBytesPerSecond: 150_000,
  forecastTries: 3,
  forecastWaitMs: [30_000, 60_000],
  forecastTimeoutMs: 20_000,
  goTries: 3,
  goWaitMs: 20_000,
});

/** Everything the job reads, so tests can point it at temporary folders and a fake Go. */
export function defaultConfig() {
  return {
    mode: MODE,
    root: ROOT,
    paths: { ...PATHS, assemble: PROGRAMME.assemble, programmeStore: PROGRAMME.store, renderLock: PROGRAMME.renderLock },
    programme: { storeMaxGb: PROGRAMME.storeMaxGb, prefix: PROGRAMME.prefix },
    go: { ...GO },
    enabled: [...ENABLED_WX],
    numberRange: { ...NUMBER_RANGE },
    rainChanceMin: RAIN_CHANCE_MIN,
    location: { ...LOCATION },
    userAgent: USER_AGENT,
    clipFormat: { ...CLIP_FORMAT },
    speed: { ...SPEED },
    clearLook: CLEAR_LOOK,
    storeMaxGb: STORE.maxGb,
    probeClip: PROBE_CLIP,
    limits: { ...LIMITS },
  };
}
