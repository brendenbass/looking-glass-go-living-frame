import { MAX_BEAT_STEPS, MAX_STEP_DELAY_MS } from "./protocol.ts";
import type { ActionId, BeatStep, EnergyLevel, LookTarget, MoodId, PerceptionEvent, Stage } from "./protocol.ts";
import { eventClass, isExit, isTravel } from "./roam.ts";
import type { Place, Roamer } from "./roam.ts";

/**
 * Rule-based behaviour for the ghost cat: enough to run the whole piece with no model.
 *
 * Principles (from the owner's design): mostly still, then one small event; mirror the person
 * (they wave, it lifts a paw; they lean in, it leans in); "acknowledge" is the generic
 * "I noticed you" for anything unclassified; the stage (how awake it is) colours everything.
 *
 * Each key has a few weighted one-to-three-step variants. The same variant is never picked
 * twice in a row for a key. `vibe` lets the stage shift the odds: lively favours playful
 * variants, asleep and drowsy favour gentle ones, and a wary mood favours `fright` variants (a
 * loud sudden sound sends the cat out through a wall; it peeks back in later, see roam.ts).
 *
 * Protocol 4, the cat walks: where the cat is (roam.ts) shapes every beat. Someone engaging with
 * the cat brings it home first from the back or a side, and back in from away (a cautious `peek`
 * or a leap in with `enter_*`). Walking on its own is roam.ts's job, not this table's.
 */
export type Vibe = "playful" | "gentle" | "fright";
export interface Variant {
  weight: number;
  vibe?: Vibe;
  steps: BeatStep[];
}

const s = (action: ActionId, mood: MoodId, lookAt: LookTarget, delayMs?: number): BeatStep =>
  delayMs === undefined ? { action, mood, lookAt } : { action, mood, lookAt, delayMs };
const v = (weight: number, steps: BeatStep[], vibe?: Vibe): Variant => (vibe ? { weight, vibe, steps } : { weight, steps });

export const RULES: Record<string, Variant[]> = {
  // People
  person_entered: [
    v(3, [s("acknowledge", "curious", "viewer")], "gentle"),
    v(2, [s("peek", "wary", "viewer"), s("acknowledge", "curious", "viewer")], "gentle"),
    v(1, [s("look_around", "curious", "away"), s("acknowledge", "curious", "viewer")]),
    v(1, [s("acknowledge", "playful", "viewer"), s("head_tilt", "playful", "viewer")], "playful"),
  ],
  person_left: [
    v(2, [s("look_around", "calm", "away")]),
    v(1, [s("head_tilt", "calm", "away"), s("idle", "calm", "away")], "gentle"),
    v(1, [s("stretch", "calm", "away")]),
  ],
  person_lingering: [
    v(3, [s("head_tilt", "curious", "viewer")]),
    v(2, [s("stretch", "calm", "away"), s("acknowledge", "calm", "viewer")], "gentle"),
    v(2, [s("lean_in", "curious", "viewer"), s("head_tilt", "curious", "viewer")]),
    v(1, [s("head_tilt", "playful", "viewer"), s("paw_wave", "playful", "viewer")], "playful"),
    v(0.4, [s("float", "playful", "viewer")], "playful"),
  ],
  person_approaching: [
    v(3, [s("lean_in", "curious", "viewer")]),
    v(2, [s("acknowledge", "curious", "viewer"), s("lean_in", "curious", "viewer")]),
    v(1, [s("hide", "wary", "away"), s("peek", "curious", "viewer", 1200)], "gentle"),
  ],

  // Gestures: mirror them
  "gesture:wave": [
    v(3, [s("paw_wave", "playful", "viewer")]),
    v(2, [s("acknowledge", "curious", "viewer"), s("paw_wave", "playful", "viewer")]),
    v(1, [s("paw_wave", "calm", "viewer")], "gentle"),
  ],
  "gesture:thumbs_up": [
    v(2, [s("acknowledge", "playful", "viewer"), s("head_tilt", "playful", "viewer")], "playful"),
    v(1, [s("head_tilt", "curious", "viewer")]),
  ],
  "gesture:thumbs_down": [
    v(2, [s("head_tilt", "wary", "viewer")]),
    v(1, [s("hide", "wary", "away"), s("peek", "wary", "viewer", 1000)], "gentle"),
  ],
  "gesture:point": [
    // "point" means pointing up: look where they point, then back at them.
    v(2, [s("look_around", "curious", "away"), s("head_tilt", "curious", "viewer")]),
    v(1, [s("head_tilt", "curious", "away")]),
  ],
  "gesture:open_palm": [
    v(2, [s("lean_in", "curious", "viewer"), s("acknowledge", "calm", "viewer")]),
    v(1, [s("acknowledge", "calm", "viewer")], "gentle"),
  ],
  "gesture:victory": [
    v(2, [s("head_tilt", "playful", "viewer"), s("paw_wave", "playful", "viewer")], "playful"),
    v(1, [s("acknowledge", "playful", "viewer")]),
    v(0.5, [s("float", "playful", "viewer")], "playful"),
  ],
  gesture: [v(1, [s("acknowledge", "curious", "viewer")])],

  // Sounds: it never speaks, but it listens
  "sound:speech": [
    v(3, [s("acknowledge", "curious", "viewer")]),
    v(2, [s("head_tilt", "curious", "viewer")]),
  ],
  "sound:laughter": [
    v(2, [s("head_tilt", "playful", "viewer"), s("paw_wave", "playful", "viewer")], "playful"),
    v(1, [s("acknowledge", "playful", "viewer"), s("stretch", "playful", "away")], "playful"),
    v(1, [s("look_around", "curious", "away"), s("head_tilt", "playful", "viewer")]),
    v(0.5, [s("float", "playful", "viewer")], "playful"),
  ],
  "sound:singing": [
    v(2, [s("head_tilt", "curious", "viewer"), s("idle", "calm", "viewer")]),
    v(1, [s("lean_in", "calm", "viewer")], "gentle"),
  ],
  "sound:music": [
    v(2, [s("look_around", "curious", "away"), s("head_tilt", "calm", "away")]),
    v(1, [s("stretch", "playful", "away")], "playful"),
  ],
  "sound:clap": [
    v(3, [s("startle", "wary", "viewer"), s("peek", "wary", "viewer", 700)]),
    v(1, [s("startle", "wary", "away"), s("hide", "wary", "away"), s("peek", "curious", "viewer", 1200)]),
    v(0.7, [s("startle", "wary", "away"), s("leave_left", "wary", "away")], "fright"),
  ],
  "sound:finger_snap": [
    v(2, [s("acknowledge", "curious", "viewer")]),
    v(1, [s("head_tilt", "curious", "viewer")]),
  ],
  "sound:whistle": [
    v(2, [s("head_tilt", "curious", "viewer")]),
    v(1, [s("lean_in", "curious", "viewer")]),
  ],
  "sound:kiss": [
    v(2, [s("acknowledge", "calm", "viewer"), s("lean_in", "calm", "viewer")], "gentle"),
    v(1, [s("head_tilt", "curious", "viewer")]),
  ],
  "sound:meow": [
    v(2, [s("head_tilt", "curious", "viewer"), s("acknowledge", "playful", "viewer")]),
    v(2, [s("acknowledge", "curious", "viewer")]),
  ],
  "sound:dog_bark": [
    v(2, [s("startle", "wary", "away"), s("hide", "wary", "away")]),
    v(2, [s("hide", "wary", "away"), s("peek", "wary", "viewer", 1500)], "gentle"),
    v(1, [s("startle", "wary", "away"), s("leave_left", "wary", "away")], "fright"),
  ],
  "sound:doorbell": [
    v(2, [s("look_around", "curious", "away")]),
    v(1, [s("head_tilt", "curious", "away"), s("look_around", "curious", "away")]),
  ],
  "sound:knock": [
    v(2, [s("head_tilt", "curious", "away")]),
    v(1, [s("look_around", "wary", "away")]),
  ],
  "sound:loud_noise": [
    v(3, [s("startle", "wary", "away"), s("peek", "wary", "viewer", 900)]),
    v(1, [s("startle", "wary", "viewer"), s("hide", "wary", "away"), s("peek", "wary", "viewer", 1500)]),
    v(1, [s("startle", "wary", "away"), s("leave_left", "wary", "away")], "fright"),
  ],
  sound: [v(1, [s("acknowledge", "curious", "away")])],

  // Things and surroundings
  object_seen: [
    v(2, [s("lean_in", "curious", "viewer"), s("head_tilt", "curious", "viewer")]),
    v(1, [s("head_tilt", "curious", "viewer")]),
  ],
  "ambient:time_of_day": [
    v(2, [s("stretch", "calm", "away")]),
    v(1, [s("look_around", "calm", "away")]),
  ],
  "ambient:weather": [
    v(2, [s("look_around", "curious", "away")]),
    v(1, [s("head_tilt", "calm", "away")]),
  ],
  ambient: [v(1, [s("look_around", "calm", "away")])],

  // Unprompted (idle banter setting) and the generic fallback
  idle: [
    v(2, [s("look_around", "calm", "away")]),
    v(1, [s("stretch", "calm", "away")], "gentle"),
    v(1, [s("head_tilt", "calm", "away")]),
    v(0.3, [s("float", "playful", "away")], "playful"),
  ],
  fallback: [v(1, [s("acknowledge", "curious", "viewer")])],
};

/** Table keys for an event, most specific first, ending with the generic fallback. */
export function ruleKeys(event: PerceptionEvent | undefined): string[] {
  if (!event) return ["idle", "fallback"];
  switch (event.type) {
    case "gesture":
      return [`gesture:${event.gesture}`, "gesture", "fallback"];
    case "sound":
      return [`sound:${event.label}`, "sound", "fallback"];
    case "heard":
      // Under the rules a heard phrase is just someone talking; its words are never used here.
      return ["sound:speech", "sound", "fallback"];
    case "ambient":
      return [`ambient:${event.kind}`, "ambient", "fallback"];
    default:
      return [event.type, "fallback"];
  }
}

/** Default pause before a step (after the first), by action, before stage scaling. */
export const GAP_BEFORE_MS: Record<ActionId, number> = {
  idle: 500,
  look_around: 400,
  acknowledge: 300,
  paw_wave: 300,
  lean_in: 300,
  head_tilt: 250,
  startle: 0,
  stretch: 500,
  curl_sleep: 600,
  wake: 0,
  hide: 150,
  peek: 900,
  go_home: 400,
  go_left: 400,
  go_right: 400,
  go_back: 400,
  leave_left: 300,
  leave_right: 300,
  enter_left: 300,
  enter_right: 300,
  away: 300,
  float: 400,
};

/** Stage timing: asleep and drowsy cats react later and move more slowly; lively ones are quicker. */
export const STAGE_TIMING: Record<EnergyLevel, { scale: number; firstDelayMs: number }> = {
  asleep: { scale: 1.6, firstDelayMs: 800 },
  drowsy: { scale: 1.3, firstDelayMs: 300 },
  awake: { scale: 1, firstDelayMs: 0 },
  lively: { scale: 0.8, firstDelayMs: 0 },
};

const VIBE_WEIGHT: Record<EnergyLevel, Record<Vibe, number>> = {
  asleep: { playful: 0.2, gentle: 2, fright: 0.3 },
  drowsy: { playful: 0.4, gentle: 1.5, fright: 1 },
  awake: { playful: 1, gentle: 1, fright: 1 },
  lively: { playful: 3, gentle: 0.7, fright: 0.7 },
};

/** A fright sends a wary cat out through a wall far more often than a playful one. */
export const FRIGHT_MOOD_WEIGHT: Record<MoodId, number> = { wary: 3, calm: 1, curious: 0.8, sleepy: 0.7, playful: 0.5 };

/** Rule moods shifted by the stage: sleepier at night, more playful when lively. */
export function moodForStage(mood: MoodId, energy: EnergyLevel): MoodId {
  if (energy === "asleep") return mood === "wary" ? mood : "sleepy";
  if (energy === "drowsy") return mood === "playful" ? "calm" : mood;
  if (energy === "lively") return mood === "calm" ? "playful" : mood;
  return mood;
}

/** Applies stage timing; explicit delays are scaled, missing ones come from GAP_BEFORE_MS. */
export function withTiming(steps: BeatStep[], stage: Stage): BeatStep[] {
  const t = STAGE_TIMING[stage.energy];
  return steps.map((st, i) => {
    const base = st.delayMs ?? (i === 0 ? 0 : GAP_BEFORE_MS[st.action]);
    const delay = Math.min(MAX_STEP_DELAY_MS, Math.round(base * t.scale + (i === 0 ? t.firstDelayMs : 0)));
    const out: BeatStep = { action: st.action, mood: st.mood, lookAt: st.lookAt };
    if (delay > 0) out.delayMs = delay;
    return out;
  });
}

/** Everything wakes a sleeping cat except a person leaving, ambient changes and unprompted beats. */
export function wakesTheCat(event: PerceptionEvent | undefined): boolean {
  return event !== undefined && event.type !== "person_left" && event.type !== "ambient";
}

const SETTLE_TO_SLEEP: BeatStep[] = [s("curl_sleep", "sleepy", "away")];
const WAKE_STEP: BeatStep = s("wake", "sleepy", "viewer");

/** Drops every step after the cat has gone (`leave_*`, `away`): it would only bring it straight back. */
export function dropAfterExit(steps: BeatStep[]): BeatStep[] {
  const i = steps.findIndex((st) => isExit(st.action));
  return i < 0 ? steps : steps.slice(0, i + 1);
}

/**
 * Picks rule beats and applies the stage. Remembers whether the cat has been woken during the
 * current "asleep" stage: the first reaction to a person opens with `wake`; after
 * `resleepAfterMs` without a beat, or a `curl_sleep`, it counts as asleep again.
 */
export class RuleEngine {
  private readonly rng: () => number;
  private readonly now: () => number;
  private readonly resleepAfterMs: number;
  private readonly lastIndex = new Map<string, number>();
  private awakeSince: number | null = null;
  private lastBeatAt = Number.NEGATIVE_INFINITY;

  constructor(opts: { rng?: () => number; now?: () => number; resleepAfterMs?: number } = {}) {
    this.rng = opts.rng ?? Math.random;
    this.now = opts.now ?? Date.now;
    this.resleepAfterMs = opts.resleepAfterMs ?? 10 * 60_000;
  }

  /** True when the stage is asleep, the cat has not been woken yet, and this event would wake it. */
  needsWake(stage: Stage, event: PerceptionEvent | undefined): boolean {
    return stage.energy === "asleep" && wakesTheCat(event) && !this.isAwake(stage);
  }

  /** Woken during the current asleep stage and not yet back to sleep (no beat for `resleepAfterMs`, or a `curl_sleep`). */
  isAwake(stage: Stage): boolean {
    return this.awakeSince !== null && this.awakeSince >= stage.ts && this.now() - this.lastBeatAt < this.resleepAfterMs;
  }

  /**
   * The asleep stage's "asleep again after the quiet spell": the cat was woken during this stage,
   * no beat has come for `resleepAfterMs`, and it has not been put back to sleep yet. The director
   * then sends a `curl_sleep` beat (home first if needed), which also ends the page's waking
   * override.
   */
  resleepDue(stage: Stage): boolean {
    return stage.energy === "asleep" && this.awakeSince !== null && this.awakeSince >= stage.ts && this.now() - this.lastBeatAt >= this.resleepAfterMs;
  }

  /**
   * A complete rule-based beat (steps with timing) for an event, coloured by the stage and shaped
   * by where the cat is (`where`, the director's roam.ts; without it the cat is taken to be at home).
   */
  pick(event: PerceptionEvent | undefined, stage: Stage, where?: Roamer): BeatStep[] {
    const place: Place = where?.place ?? "home";
    if (stage.energy === "asleep") {
      const lastOneLeft = event?.type === "person_left" && event.count === 0;
      if (lastOneLeft || (!wakesTheCat(event) && !this.isAwake(stage))) {
        const settle = place === "home" || place === "away" ? SETTLE_TO_SLEEP : [s("go_home", "sleepy", "away"), ...SETTLE_TO_SLEEP];
        return withTiming(settle, stage);
      }
    }
    const key = ruleKeys(event).find((k) => (RULES[k]?.length ?? 0) > 0) ?? "fallback";
    const variants = RULES[key] ?? RULES.fallback!;
    const index = this.choose(variants, stage, this.lastIndex.get(key));
    this.lastIndex.set(key, index);
    const steps = variants[index]!.steps.map((st) => ({ ...st, mood: moodForStage(st.mood, stage.energy) }));
    // The table's exits name a wall only as a placeholder: the cat picks the nearer one.
    if (where) {
      for (const st of steps) if (st.action === "leave_left" || st.action === "leave_right") st.action = where.exitSide() === "left" ? "leave_left" : "leave_right";
    }
    return this.shape(steps, stage, event, where);
  }

  /**
   * Stage and place handling shared by rule and model beats, then timing:
   * - asleep and not woken: open with `wake` (after the return step when the cat is away);
   * - away: come back first (a cautious `peek`, or `enter_left`/`enter_right`), unless the beat
   *   already starts with an entry;
   * - at the back, a side or elsewhere on stage, and someone is engaging with it: `go_home` first;
   * - at a side spot, an exit goes through the nearer wall;
   * - at most MAX_BEAT_STEPS steps, and nothing after an exit.
   */
  shape(steps: BeatStep[], stage: Stage, event: PerceptionEvent | undefined, where?: Roamer): BeatStep[] {
    let out = steps.map((st) => ({ ...st }));
    const place: Place = where?.place ?? "home";
    if (place === "left" || place === "right") {
      for (const st of out) if (st.action === "leave_left" || st.action === "leave_right") st.action = place === "left" ? "leave_left" : "leave_right";
    }
    const first = out[0]?.action;
    const wake = this.needsWake(stage, event) && first !== "wake" && first !== "startle";
    const presence = event !== undefined && eventClass(event) === "presence";
    const mood = moodForStage("curious", stage.energy);
    if (where && place === "away") {
      if (first === undefined || !(isTravel(first) || first === "peek")) {
        out = [where.returnStep(mood, "viewer", presence && this.rng() < 0.4), ...out];
      }
      if (wake) out.splice(1, 0, { ...WAKE_STEP });
    } else {
      if (where && place !== "home" && presence && !(first !== undefined && (isTravel(first) || isExit(first)))) {
        out = [s("go_home", mood, "viewer"), ...out];
      }
      if (wake) out = [{ ...WAKE_STEP }, ...out];
    }
    return withTiming(dropAfterExit(out.slice(0, MAX_BEAT_STEPS)), stage);
  }

  /**
   * The short "come to the viewer" beat for an arrival that falls inside the repeat gates (the
   * person was greeted recently) while the cat is asleep, away or not at home: it wakes, comes
   * back in or comes home, looking at them, without a second greeting.
   */
  summon(stage: Stage, event: PerceptionEvent | undefined, where: Roamer): BeatStep[] {
    const mood = moodForStage("curious", stage.energy);
    const steps: BeatStep[] = [];
    if (where.place === "away") steps.push(where.returnStep(mood, "viewer", this.rng() < 0.4));
    else if (where.place !== "home") steps.push(s("go_home", mood, "viewer"));
    if (this.needsWake(stage, event)) steps.splice(where.place === "away" ? 1 : 0, 0, { ...WAKE_STEP });
    if (steps.length === 0) steps.push(s("acknowledge", mood, "viewer"));
    return withTiming(steps, stage);
  }

  /** Call when a beat is sent, so the engine knows whether the cat is awake. */
  recordBeat(steps: BeatStep[], stage: Stage): void {
    this.lastBeatAt = this.now();
    if (steps.some((st) => st.action === "curl_sleep")) this.awakeSince = null;
    else if (stage.energy === "asleep" && steps.some((st) => st.action === "wake" || st.action === "startle")) this.awakeSince = this.now();
  }

  private choose(variants: Variant[], stage: Stage, last: number | undefined): number {
    const mult = VIBE_WEIGHT[stage.energy];
    const vibeWeight = (vibe: Vibe | undefined): number => (vibe === undefined ? 1 : mult[vibe] * (vibe === "fright" ? FRIGHT_MOOD_WEIGHT[stage.mood] : 1));
    const weights = variants.map((vr, i) => (variants.length > 1 && i === last ? 0 : vr.weight * vibeWeight(vr.vibe)));
    const total = weights.reduce((a, b) => a + b, 0);
    if (total <= 0) return 0;
    let r = this.rng() * total;
    for (const [i, w] of weights.entries()) {
      if (r < w) return i;
      r -= w;
    }
    return weights.length - 1;
  }
}
