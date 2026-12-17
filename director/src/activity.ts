import fs from "node:fs";
import path from "node:path";
import type { GatingConfig } from "./config.ts";
import type { RepeatWindows } from "./gating.ts";
import { ACTIVITY_LEVELS } from "./protocol.ts";
import type { ActivityLevel, PerceptionEvent } from "./protocol.ts";

/**
 * The activity level (PLAN-activity.md, parts 1 and 2): how lively the cat is while someone is
 * there. The owner sets it (`./frame activity`, later Apple Home); it is kept across restarts in
 * the director's data folder (`activity.json`, beside the usage ledger). Alone, the cat behaves
 * exactly the same at every level.
 *
 * With someone around the cat keeps doing unprompted things on the company rhythm below (roam.ts),
 * and answers are rationed less (gating.ts). Both settle when the person stops engaging: full
 * rhythm for 5 minutes after the last engagement, every gap and repeat window times 2.5 from 5 to
 * 15 minutes, times 5 after that (about the alone rhythm at moderate). A repeat window never gets
 * longer than the alone one (`GATE_*` settings, 12 minutes for the same kind by default).
 *
 * Every number here is a starting value, to be tuned by the owner's eyes on the shelf.
 */

export const DEFAULT_ACTIVITY: ActivityLevel = "moderate";

/** What an unprompted thing with company can be: the four kinds in the plan's table. */
export type CompanyKind = "gesture" | "walk" | "float" | "hop";

export interface ActivityProfile {
  /** Seconds between two unprompted things while someone is engaged, a random time in [min, max]. */
  gapS: readonly [number, number];
  /** What it picks from at home, by weight (percent): small gestures toward the viewer, a walk to a spot, a float, a hop out through a wall and back. */
  picks: Readonly<Record<CompanyKind, number>>;
  /** The same kind of answer again after this long (alone: GATE_DEDUP_WINDOW_MIN, 12 minutes). */
  repeatMs: number;
  /** A wave (or an open-hand hello) answered again after this long. */
  waveRepeatMs: number;
  /** No second answer about the same person within this long (alone: 2 minutes). Never longer than the wave window, or it would swallow a second wave. */
  personCooldownMs: number;
  /** At least this long between two answers, from when the page says the last one finished (alone: 25 s). Shorter than the wave window. */
  globalCooldownMs: number;
}

const MIN = 60_000;

/** THE table. */
export const ACTIVITY: Readonly<Record<ActivityLevel, ActivityProfile>> = {
  low: {
    gapS: [120, 240],
    picks: { gesture: 100, walk: 0, float: 0, hop: 0 },
    repeatMs: 6 * MIN,
    waveRepeatMs: 60_000,
    personCooldownMs: 60_000,
    globalCooldownMs: 25_000,
  },
  moderate: {
    gapS: [45, 90],
    picks: { gesture: 60, walk: 25, float: 8, hop: 7 },
    repeatMs: 3 * MIN,
    waveRepeatMs: 30_000,
    personCooldownMs: 30_000,
    globalCooldownMs: 20_000,
  },
  high: {
    gapS: [20, 45],
    picks: { gesture: 40, walk: 30, float: 12, hop: 18 },
    repeatMs: 90_000,
    waveRepeatMs: 15_000,
    personCooldownMs: 15_000,
    globalCooldownMs: 12_000,
  },
};

/** Full company rhythm for this long after the last engagement. */
export const FULL_RHYTHM_MS = 5 * MIN;
/** Then gaps and repeat windows times TAPER.mid until this long after it, and times TAPER.late after that. */
export const TAPER_UNTIL_MS = 15 * MIN;
export const TAPER = { mid: 2.5, late: 5 } as const;

/** How much the company gaps and repeat windows are stretched, from how long ago someone last engaged (null: nobody has yet). */
export function taperFactor(engagedAgoMs: number | null): number {
  if (engagedAgoMs === null) return TAPER.late;
  if (engagedAgoMs <= FULL_RHYTHM_MS) return 1;
  if (engagedAgoMs <= TAPER_UNTIL_MS) return TAPER.mid;
  return TAPER.late;
}

/**
 * Someone engaging with the cat (review point 1): arriving, coming closer, any gesture, a heard
 * phrase, or lingering while facing the frame. Sounds never count (a television would keep the cat
 * performing all evening). It counts when it arrives, even when the repeat rules give it no answer.
 */
export function isEngagement(e: PerceptionEvent): boolean {
  switch (e.type) {
    case "person_entered":
    case "person_approaching":
    case "gesture":
    case "heard":
      return true;
    case "person_lingering":
      return e.person.facing === true;
    default:
      return false;
  }
}

/** The repeat windows while someone is around: the level's, stretched by the taper, never longer than the alone ones. */
export function companyWindows(level: ActivityLevel, taper: number, gating: GatingConfig): RepeatWindows {
  const p = ACTIVITY[level];
  return {
    repeatMs: Math.min(p.repeatMs * taper, gating.dedupWindowMs),
    waveRepeatMs: Math.min(p.waveRepeatMs * taper, gating.dedupWindowMs),
    personCooldownMs: Math.min(p.personCooldownMs, gating.perPersonCooldownMs),
    globalCooldownMs: Math.min(p.globalCooldownMs, gating.globalCooldownMs),
  };
}

export function isActivityLevel(v: unknown): v is ActivityLevel {
  return typeof v === "string" && (ACTIVITY_LEVELS as readonly string[]).includes(v);
}

/** The file that keeps the level, in the director's data folder. */
export const ACTIVITY_FILE = "activity.json";

/**
 * Reads the kept level. No file: the default, quietly. An unreadable or odd file: the default, with
 * a note for the log (the file is left as it is; the next change of level replaces it).
 */
export function readActivityLevel(file: string): { level: ActivityLevel; note?: string } {
  let raw: string;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return { level: DEFAULT_ACTIVITY };
    return { level: DEFAULT_ACTIVITY, note: `could not read ${path.basename(file)} (${(err as NodeJS.ErrnoException).code ?? "error"}); activity level ${DEFAULT_ACTIVITY}` };
  }
  try {
    const v = JSON.parse(raw) as unknown;
    if (typeof v === "object" && v !== null && isActivityLevel((v as Record<string, unknown>).level)) return { level: (v as { level: ActivityLevel }).level };
  } catch {
    // falls through to the note below
  }
  return { level: DEFAULT_ACTIVITY, note: `${path.basename(file)} does not hold a known activity level; activity level ${DEFAULT_ACTIVITY}` };
}

/** Writes the level (a temporary file renamed into place, so a crash never leaves half a file). */
export function writeActivityLevel(file: string, level: ActivityLevel): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ v: 1, level }) + "\n");
  fs.renameSync(tmp, file);
}
