/**
 * The live preview's pure parts (src/preview.ts is the page side): its page settings, the time it
 * shows, and the weather show's script as the loop maker reads it, so the preview tells the cat
 * the same plays at the same frames (`catDirector` here follows `loops/lib/timeline.mjs`; keep the
 * two in step).
 */

export const PREVIEW_PARAMS = ["preview", "show", "previewS"] as const;

/** Scripts the preview can play: `show=weather` is `weather-show/show-timeline.json`. */
export const PREVIEW_SHOWS = ["weather"] as const;
export type PreviewShow = (typeof PREVIEW_SHOWS)[number];

export interface PreviewConfig {
  /** A script to play (its whole cycle), or null for the plain scene. */
  show: PreviewShow | null;
  /** The slider's length for a plain scene, s (null: the scene's own loop, else 14). */
  seconds: number | null;
}

export const PREVIEW_SECONDS_RANGE = { min: 1, max: 120 } as const;

/** The preview's settings (offline mode only); null without `preview=1`. Bad values are refused. */
export function parsePreviewParams(get: (key: string) => string | null): { preview: PreviewConfig | null; warnings: string[] } {
  const warnings: string[] = [];
  const on = get("preview");
  if (on === null || on === "0") {
    for (const key of PREVIEW_PARAMS) {
      const raw = get(key);
      if (key !== "preview" && raw !== null) warnings.push(`ignored ${key}=${raw} (needs preview=1)`);
    }
    return { preview: null, warnings };
  }
  if (on !== "1") {
    warnings.push(`ignored preview=${on} (use 0 or 1)`);
    return { preview: null, warnings };
  }
  const preview: PreviewConfig = { show: null, seconds: null };
  const show = get("show");
  if (show !== null) {
    if ((PREVIEW_SHOWS as readonly string[]).includes(show)) preview.show = show as PreviewShow;
    else warnings.push(`ignored show=${show} (use ${PREVIEW_SHOWS.join(" or ")})`);
  }
  const secs = get("previewS");
  if (secs !== null) {
    const v = Number(secs);
    if (secs.trim() !== "" && Number.isFinite(v) && v >= PREVIEW_SECONDS_RANGE.min && v <= PREVIEW_SECONDS_RANGE.max) preview.seconds = v;
    else warnings.push(`ignored previewS=${secs} (use ${PREVIEW_SECONDS_RANGE.min} to ${PREVIEW_SECONDS_RANGE.max} s)`);
  }
  return { preview, warnings };
}

// ---------------------------------------------------------------------------------------------
// The weather show's script (weather-show/show-timeline.json), as much as the preview needs
// ---------------------------------------------------------------------------------------------

export interface ShowEvent { at: number; play: string; afterIdle: number | null }
export interface ShowScript {
  fps: number;
  cycleFrames: number;
  prerollCycles: number;
  /** The page settings the script needs (`weather=1&button=1&...`). */
  page: string;
  cat: { home: { x: number; z: number }; leaveZ: number; breathFrames: number; start: string[]; events: ShowEvent[] };
  hologram: unknown;
}

function int(v: unknown, what: string, min = 0): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min) throw new Error(`show script: ${what} must be a whole number >= ${min}`);
  return v;
}

/** Reads the parts of a show script the preview uses (the loop maker checks the rest). */
export function parseShowScript(raw: unknown): ShowScript {
  if (!raw || typeof raw !== "object") throw new Error("show script: not an object");
  const t = raw as Record<string, unknown>;
  const cat = t["cat"] as Record<string, unknown> | undefined;
  if (!cat || typeof cat !== "object") throw new Error("show script: no cat part");
  const home = cat["home"] as { x?: unknown; z?: unknown } | undefined;
  if (!home || typeof home.x !== "number" || typeof home.z !== "number") throw new Error("show script: cat.home needs x and z");
  if (typeof cat["leaveZ"] !== "number") throw new Error("show script: cat.leaveZ must be a number");
  const start = (cat["start"] ?? []) as unknown;
  if (!Array.isArray(start) || !start.every((s) => typeof s === "string")) throw new Error("show script: cat.start must be a list of plays");
  const events = (cat["events"] ?? []) as unknown;
  if (!Array.isArray(events)) throw new Error("show script: cat.events must be a list");
  const cycleFrames = int(t["cycleFrames"], "cycleFrames", 1);
  return {
    fps: int(t["fps"], "fps", 1),
    cycleFrames,
    prerollCycles: int(t["prerollCycles"] ?? 1, "prerollCycles"),
    page: typeof t["page"] === "string" ? (t["page"] as string) : "",
    cat: {
      home: { x: home.x, z: home.z },
      leaveZ: cat["leaveZ"] as number,
      breathFrames: int(cat["breathFrames"], "cat.breathFrames", 1),
      start: start as string[],
      events: events.map((e: unknown, i: number) => {
        const ev = e as Record<string, unknown>;
        if (typeof ev["play"] !== "string") throw new Error(`show script: cat.events[${i}].play must be a name`);
        const at = int(ev["at"], `cat.events[${i}].at`);
        if (at >= cycleFrames) throw new Error(`show script: cat.events[${i}].at is past the cycle`);
        return { at, play: ev["play"] as string, afterIdle: ev["afterIdle"] === undefined ? null : int(ev["afterIdle"], `cat.events[${i}].afterIdle`) };
      }),
    },
    hologram: t["hologram"],
  };
}

/**
 * The cat's plays, frame by frame (take frames, from 0), as the loop maker gives them: the start
 * list at frame 0, then the events at their frame of every cycle; an `afterIdle` event waits from
 * its frame until the cat has reported `idle` that many frames in a row (`observe`).
 */
export function catDirector(script: ShowScript) {
  let waiting: { play: string; need: number; since: number } | null = null;
  let idleRun = 0;
  return {
    plays(k: number): string[] {
      const out: string[] = [];
      if (k === 0) out.push(...script.cat.start);
      const c = k % script.cycleFrames;
      for (const e of script.cat.events) {
        if (e.at !== c) continue;
        if (e.afterIdle === null) out.push(e.play);
        else {
          waiting = { play: e.play, need: e.afterIdle, since: k };
          idleRun = 0;
        }
      }
      if (waiting && idleRun >= waiting.need) {
        out.push(waiting.play);
        waiting = null;
      }
      return out;
    },
    observe(action: string | null): void {
      idleRun = action === "idle" ? idleRun + 1 : 0;
    },
  };
}

/** What the page's `setShow` takes for a script (the loop maker's `showArgs`). */
export function showArgs(script: ShowScript) {
  return {
    cat: { home: script.cat.home, periodS: script.cat.breathFrames / script.fps, leaveZ: script.cat.leaveZ },
    timeline: { fps: script.fps, cycleFrames: script.cycleFrames, hologram: script.hologram },
  };
}

/** The settings in `need` that `search` lacks (`key=value&...`), so the preview can add them; empty when none are missing. */
export function missingSettings(search: string, need: string): string {
  const have = new URLSearchParams(search);
  const add: string[] = [];
  for (const pair of need.split("&")) {
    const i = pair.indexOf("=");
    if (i <= 0) continue;
    if (!have.has(pair.slice(0, i))) add.push(pair);
  }
  return add.join("&");
}

/** The frame shown at time `t` (s) of a slider `lengthS` long: whole frames, 0 .. frames - 1. */
export function frameAt(t: number, fps: number, lengthS: number): number {
  const frames = Math.max(1, Math.round(lengthS * fps));
  const k = Math.floor(t * fps + 1e-6);
  return Math.min(frames - 1, Math.max(0, k));
}
