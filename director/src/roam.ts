import { ACTIVITY, DEFAULT_ACTIVITY, taperFactor } from "./activity.ts";
import type { CompanyKind } from "./activity.ts";
import type { ActionId, ActivityLevel, BeatStep, EnergyLevel, LookTarget, MoodId, PerceptionEvent, SoundLabel, Stage } from "./protocol.ts";

/**
 * Where the cat is, and when it moves on its own (protocol 4: the cat walks).
 *
 * The page never reports the cat's position, so the director keeps its own belief, updated from
 * every beat it sends (the cat plays every step, and every travel works from anywhere, so a wrong
 * belief is corrected by the next travel). Places:
 * - `home`: sitting in the middle at the front, face at the glass (the usual place);
 * - `left`, `right`, `back`: sitting at those spots (left and right are the viewer's);
 * - `stage`: somewhere on stage but not at a spot (it came back in from `away` with a one-shot,
 *   or `peek`, and sat down near the wall it came through);
 * - `away`: gone through a side wall, nothing drawn.
 *
 * Unprompted moves ("roaming") follow the owner's "mostly still, then one small deliberate thing":
 * walking is an occasional event, not pacing. Every number below is a default the owner can tune;
 * `ROAM_QUIET_S`, `ROAM_GAP_SCALE`, `ROAM_AWAY_SCALE` and `ROAM=off` in `.env.local` change the main
 * ones without editing code (README, "Walking, leaving and coming back").
 *
 * With someone around (2026-11-28, PLAN-activity.md) the cat keeps doing unprompted things on the
 * company rhythm of the owner's activity level (activity.ts): small gestures toward the viewer, a
 * walk to a spot (and home again next), a float, and a hop out through a wall that comes straight
 * back. While someone is around the cat is never away for more than about 15 s. Alone: as before.
 */

export type Place = "home" | "left" | "right" | "back" | "stage" | "away";
export type Side = "left" | "right";
/** Why the cat is away: it wandered off, a fright, or a hop out and straight back in for company. */
export type AwayReason = "roam" | "fright" | "hop";

export interface RoamSettings {
  /** Unprompted moves on or off (`ROAM=off`). Off: the cat still walks when events call for it. */
  enabled: boolean;
  /** Nobody around and no event for this long before the cat may wander (`ROAM_QUIET_S`). */
  quietMs: number;
  /** Multiplies every gap between unprompted moves (`ROAM_GAP_SCALE`; 0.5 = twice as often). */
  gapScale: number;
  /** Multiplies how long the cat stays away (`ROAM_AWAY_SCALE`). */
  awayScale: number;
}

export const DEFAULT_ROAM: RoamSettings = { enabled: true, quietMs: 120_000, gapScale: 1, awayScale: 1 };

/**
 * Seconds between two unprompted moves while nobody is around, by stage energy: a random time in
 * [min, max]. `null`: no moves at all (an asleep cat does not wander). The first move after a quiet
 * spell comes after half a gap.
 */
export const ROAM_GAP_S: Readonly<Record<EnergyLevel, readonly [number, number] | null>> = {
  asleep: null,
  drowsy: [480, 900],
  awake: [180, 360],
  lively: [90, 180],
};

/** The stage mood stretches or shortens those gaps (playful and curious cats move more). */
export const ROAM_GAP_MOOD: Readonly<Record<MoodId, number>> = { playful: 0.75, curious: 0.85, calm: 1, wary: 1.15, sleepy: 1.4 };

/**
 * Home is where the cat usually sits: away from it (at the back or a side) the next move comes
 * after this fraction of a gap, and it is most likely the walk home.
 */
export const OFF_HOME_GAP = 0.5;

/** How long a cat that wandered off stays away, seconds [min, max], by stage energy. */
export const AWAY_S: Readonly<Record<EnergyLevel, readonly [number, number]>> = {
  asleep: [120, 240],
  drowsy: [180, 360],
  awake: [120, 240],
  lively: [60, 150],
};

/** A fright (a loud sudden sound) that sent the cat out: it peeks back in sooner. */
export const FRIGHT_AWAY_S: readonly [number, number] = [30, 75];

/** What an unprompted move is, for the weights below and the log. */
export type MoveKind = "small" | "go_home" | "go_back" | "go_left" | "go_right" | "leave" | "float";
type Category = "small" | "home" | "walk" | "leave" | "float";

const CATEGORY: Readonly<Record<MoveKind, Category>> = {
  small: "small",
  go_home: "home",
  go_back: "walk",
  go_left: "walk",
  go_right: "walk",
  leave: "leave",
  float: "float",
};

/**
 * Base weights of the unprompted moves, by where the cat is. `small` is a still gesture where it
 * sits (look around, stretch, head tilt); `leave` goes out through a wall (the nearer one from a
 * side spot, either from home or the back). The window is only 7.45 cm wide, so walking sideways
 * is rarer than going to the back and coming home.
 */
export const MOVE_WEIGHTS: Readonly<Record<Exclude<Place, "away">, Partial<Record<MoveKind, number>>>> = {
  home: { small: 3, go_back: 3, go_left: 1.5, go_right: 1.5, leave: 1, float: 0.5 },
  back: { go_home: 6, small: 1.5, go_left: 0.5, go_right: 0.5, leave: 0.7, float: 0.3 },
  left: { go_home: 6, small: 1.5, go_back: 0.5, leave: 1, float: 0.3 },
  right: { go_home: 6, small: 1.5, go_back: 0.5, leave: 1, float: 0.3 },
  stage: { go_home: 6, small: 1 },
};

/** Stage energy scales each kind of move: lively walks, leaves and floats more; drowsy mostly sits. */
export const ENERGY_MOVE: Readonly<Record<EnergyLevel, Record<Category, number>>> = {
  asleep: { small: 1, home: 1, walk: 0, leave: 0, float: 0 },
  drowsy: { small: 1.5, home: 1.2, walk: 0.5, leave: 0.3, float: 0.2 },
  awake: { small: 1, home: 1, walk: 1, leave: 1, float: 1 },
  lively: { small: 0.8, home: 1, walk: 1.2, leave: 1.5, float: 3 },
};

/** Stage mood scales them too: playful floats, curious explores, wary slips away, sleepy sits. */
export const MOOD_MOVE: Readonly<Record<MoodId, Record<Category, number>>> = {
  calm: { small: 1, home: 1, walk: 1, leave: 1, float: 1 },
  curious: { small: 1, home: 1, walk: 1.3, leave: 1, float: 1 },
  playful: { small: 1, home: 1, walk: 1.1, leave: 1.3, float: 2 },
  sleepy: { small: 1.4, home: 1.2, walk: 0.6, leave: 0.5, float: 0.3 },
  wary: { small: 1, home: 1, walk: 0.8, leave: 1.5, float: 0.5 },
};

/** Coming back from a roam: through the wall it left by, through the other one (a ghost goes round), or a cautious peek. */
export const RETURN_WEIGHTS = { same: 2, other: 1, peek: 1 } as const;

// ---------------------------------------------------------------------------------------------
// With company (someone around). The level's numbers are in activity.ts; these shape them.
// ---------------------------------------------------------------------------------------------

/** Stage energy stretches the company gaps: drowsy slower, lively quicker. Asleep: nothing unprompted (`null`). */
export const COMPANY_GAP_ENERGY: Readonly<Record<EnergyLevel, number | null>> = { asleep: null, drowsy: 1.5, awake: 1, lively: 0.8 };

/**
 * With someone around, a cat that went out through a wall is back this soon after it is gone
 * (its exit played), seconds [min, max]. The 5 s tick adds up to 5 s, so it is back within 6 to
 * 15 s. This also caps any other time away while someone is around (a fright, or a cat that was
 * already out when they came): back at most COMPANY_AWAY_S[1] after it was gone or after they came.
 */
export const COMPANY_AWAY_S: readonly [number, number] = [6, 10];

/**
 * Seconds between two unprompted things with company, [min, max], before the away-from-home
 * halving: the level's gap times the taper and the stage energy, each end capped at the alone gap
 * for the same energy and mood (ROAM_GAP_S x ROAM_GAP_MOOD x ROAM_GAP_SCALE), so with someone around
 * the cat is never quieter than in an empty room. `null`: nothing (asleep).
 */
export function companyGapS(level: ActivityLevel, taper: number, stage: Pick<Stage, "energy" | "mood">, gapScale = DEFAULT_ROAM.gapScale): [number, number] | null {
  const energy = COMPANY_GAP_ENERGY[stage.energy];
  const alone = ROAM_GAP_S[stage.energy];
  if (energy === null || !alone) return null;
  const [lo, hi] = ACTIVITY[level].gapS;
  const f = taper * energy;
  const a = gapScale * ROAM_GAP_MOOD[stage.mood];
  return [Math.min(f * lo, a * alone[0]), Math.min(f * hi, a * alone[1])];
}

/** Away from home with company, the next unprompted thing is mostly the walk home, else a gesture where it sits. */
export const COMPANY_OFF_HOME = { home: 4, gesture: 1 } as const;

/** A company walk from home: to the back most often (the window is narrow), or to a side. */
export const COMPANY_WALKS: Readonly<Record<"go_back" | "go_left" | "go_right", number>> = { go_back: 3, go_left: 1.5, go_right: 1.5 };

/** The company kinds' place in ENERGY_MOVE (a drowsy cat mostly gestures, a lively one floats and hops more). */
const COMPANY_CATEGORY: Readonly<Record<CompanyKind, Category>> = { gesture: "small", walk: "walk", float: "float", hop: "leave" };

/** Small gestures toward the viewer, by the stage mood (never the same one twice in a row). */
const COMPANY_GESTURES: readonly ((m: MoodId) => BeatStep[])[] = [
  (m) => [step("head_tilt", m, "viewer")],
  (m) => [step("lean_in", m, "viewer")],
  (m) => [step("acknowledge", m, "viewer")],
  (m) => [step("stretch", m === "playful" ? "calm" : m, "away"), step("acknowledge", m, "viewer")],
  (m) => [step("paw_wave", m === "sleepy" || m === "wary" ? "calm" : "playful", "viewer")],
  (m) => [step("look_around", m, "away"), step("head_tilt", m, "viewer")],
];

/** Sounds that call an away cat back (someone is there, doing something friendly). */
const CALLING_SOUNDS: ReadonlySet<SoundLabel> = new Set<SoundLabel>(["speech", "laughter", "singing", "whistle", "finger_snap", "kiss", "meow"]);
/** Loud sudden sounds: a fright. */
export const FRIGHT_SOUNDS: ReadonlySet<SoundLabel> = new Set<SoundLabel>(["loud_noise", "clap", "dog_bark"]);

/**
 * How an event relates to where the cat is:
 * - `presence`: someone is there and engaging (arrivals, lingering, gestures, speech and friendly
 *   sounds). An away cat comes back for it; a cat at the back or a side comes home first.
 * - `fright`: a loud sudden sound. An away cat stays away; one on stage may startle and leave.
 * - `other`: everything else (someone leaving, music, a doorbell, objects, ambient changes). An away
 *   cat stays away; one on stage reacts where it is.
 */
export function eventClass(e: PerceptionEvent): "presence" | "fright" | "other" {
  switch (e.type) {
    case "person_entered":
    case "person_approaching":
    case "person_lingering":
    case "gesture":
    case "heard":
      return "presence";
    case "sound":
      return FRIGHT_SOUNDS.has(e.label) ? "fright" : CALLING_SOUNDS.has(e.label) ? "presence" : "other";
    default:
      return "other";
  }
}

/** Someone arriving: the events that wake a sleeping cat and fetch an away one even inside the repeat gates. */
export function isArrival(e: PerceptionEvent | undefined): boolean {
  return e?.type === "person_entered" || e?.type === "person_approaching";
}

/** Travels: walk to a spot (`enter_*` come in from a wall and walk home). */
export const isTravel = (a: ActionId): boolean => a === "go_home" || a === "go_left" || a === "go_right" || a === "go_back" || a === "enter_left" || a === "enter_right";
/** The cat is gone after these. */
export const isExit = (a: ActionId): boolean => a === "leave_left" || a === "leave_right" || a === "away";

/** Where the cat ends up after playing `steps` from `start` (see the contract's rules for `away`). */
export function placeAfterSteps(steps: readonly BeatStep[], start: Place, startSide: Side | null): { place: Place; side: Side | null } {
  let place = start;
  let side = startSide;
  for (const st of steps) {
    const a = st.action;
    switch (a) {
      case "go_home":
      case "enter_left":
      case "enter_right":
        place = "home";
        break;
      case "go_left":
        place = "left";
        break;
      case "go_right":
        place = "right";
        break;
      case "go_back":
        place = "back";
        break;
      case "leave_left":
        place = "away";
        side = "left";
        break;
      case "leave_right":
        place = "away";
        side = "right";
        break;
      case "away":
        if (place !== "away") {
          // On stage it leaves through the nearer wall; from home or the back that is the cat's call.
          side = place === "left" ? "left" : place === "right" ? "right" : null;
          place = "away";
        }
        break;
      default:
        // Any other action from away first brings the cat back in through the wall it left by; it
        // sits down near that wall.
        if (place === "away") place = side ?? "stage";
        break;
    }
  }
  return { place, side };
}

export interface RoamPlan {
  /** `hop`: out through a wall for company, straight back in (COMPANY_AWAY_S). */
  kind: "return" | "settle" | "hop" | MoveKind;
  /** Untimed steps; the director applies the stage timing. */
  steps: BeatStep[];
  /** For the log and memory: what this move is. */
  note: string;
  /** Made while someone was around (the company rhythm): the alone rhythm's next time is not drawn for it. */
  company?: true;
}

export interface RoamInput {
  stage: Stage;
  someoneAround: boolean;
  /**
   * With someone around: the owner's activity level and how long ago someone last engaged with the
   * cat (null: nobody has yet). Absent with someone around: the default level, not engaged.
   */
  company?: { level: ActivityLevel; engagedAgoMs: number | null };
  /** When the last event arrived (epoch ms). */
  lastActivityAt: number;
  /** A beat is still playing on the page (no beat_done yet, within its timeout). */
  beatPlaying: boolean;
  /** The global cooldown after an event beat. */
  cooldownRemainingMs: number;
  /** The cat should go (home and) back to sleep: the asleep stage's re-sleep rule or bedtime. */
  settle: boolean;
}

const step = (action: ActionId, mood: MoodId, lookAt: LookTarget): BeatStep => ({ action, mood, lookAt });

export class Roamer {
  place: Place = "home";
  /** The wall it last left by (null: unknown, it picked one itself). */
  side: Side | null = null;
  /**
   * While away: why, when the exit was sent (`since`), when it was expected to have played
   * (`goneAt`), when it comes back on its own, and when someone was first seen around meanwhile.
   */
  away: { reason: AwayReason; since: number; goneAt: number; returnAt: number; companyAt?: number } | null = null;
  /** When the next unprompted move may happen (null: not drawn yet, after the next quiet spell). */
  nextMoveAt: number | null = null;
  private drawnFor = "";
  /** When the last unprompted beat was expected to have finished playing. */
  private lastUnpromptedEndAt = Number.NEGATIVE_INFINITY;
  /** Since when someone has been around without a break (null: nobody now). */
  private companySince: number | null = null;
  /** The drawn company gap: from which moment, for which level, taper, energy and place. */
  private companyGap: { after: number; key: string; ms: number } | null = null;
  private lastGesture = -1;
  private readonly settings: RoamSettings;
  private readonly now: () => number;
  private readonly rng: () => number;

  constructor(settings: RoamSettings, now: () => number, rng: () => number) {
    this.settings = settings;
    this.now = now;
    this.rng = rng;
  }

  /** An event arrived: the quiet spell starts again (the next move is drawn after it). */
  noteActivity(): void {
    this.nextMoveAt = null;
  }

  /** The wall to leave through from where the cat is: the nearer one from a side spot, else either. */
  exitSide(): Side {
    if (this.place === "left") return "left";
    if (this.place === "right") return "right";
    return this.rng() < 0.5 ? "left" : "right";
  }

  /** The step that brings an away cat back: a cautious peek, or a leap in through either wall. */
  returnStep(mood: MoodId, lookAt: LookTarget, cautious = false): BeatStep {
    if (cautious) return step("peek", mood, lookAt);
    const same: Side = this.side ?? (this.rng() < 0.5 ? "left" : "right");
    const other: Side = same === "left" ? "right" : "left";
    const w = RETURN_WEIGHTS;
    let r = this.rng() * (w.same + w.other + w.peek);
    if ((r -= w.same) < 0) return step(same === "left" ? "enter_left" : "enter_right", mood, lookAt);
    if ((r -= w.other) < 0) return step(other === "left" ? "enter_left" : "enter_right", mood, lookAt);
    return step("peek", mood, lookAt);
  }

  /**
   * A beat was sent: where the cat will be once it has played, and when an away cat comes back.
   * After an unprompted move the next one is a whole gap (plus this beat's playback) away; after
   * an event beat the quiet spell starts again.
   */
  recordBeat(steps: readonly BeatStep[], opts: { expectedMs: number; reason: AwayReason; stage: Stage; unprompted: boolean; company?: boolean }): void {
    const before = this.place;
    const after = placeAfterSteps(steps, this.place, this.side);
    this.place = after.place;
    this.side = after.side;
    const t = this.now();
    if (opts.unprompted) this.lastUnpromptedEndAt = t + opts.expectedMs;
    if (after.place === "away") {
      if (before !== "away" || !this.away) {
        const range = opts.reason === "fright" ? FRIGHT_AWAY_S : opts.reason === "hop" ? COMPANY_AWAY_S : AWAY_S[opts.stage.energy];
        // ROAM_AWAY_SCALE stretches wandering off and frights, never the company hop (back within 15 s).
        const scale = opts.reason === "hop" ? 1 : this.settings.awayScale;
        this.away = { reason: opts.reason, since: t, goneAt: t + opts.expectedMs, returnAt: t + opts.expectedMs + scale * this.draw(range) * 1000 };
      }
    } else {
      this.away = null;
    }
    const gap = ROAM_GAP_S[opts.stage.energy];
    if (opts.unprompted && gap && opts.company !== true) {
      this.drawnFor = `${opts.stage.energy}/${opts.stage.mood}`;
      this.nextMoveAt = t + opts.expectedMs + this.gapMs(gap, opts.stage.mood);
    } else {
      this.nextMoveAt = null;
    }
  }

  /** Why an event gets no beat while the cat is away (it only comes back for someone), or null. */
  skipWhileAway(e: PerceptionEvent): string | null {
    if (this.place !== "away") return null;
    const c = eventClass(e);
    if (c === "presence") return null;
    return c === "fright" ? `cat away (${e.type}: a fright keeps it away)` : `cat away (${e.type}: nothing to come back for)`;
  }

  /** The next unprompted beat, if one is due now. */
  due(input: RoamInput): RoamPlan | null {
    // When someone came (for the company rhythm), and, away, when they were first seen (for the cap
    // below); noted even while a beat is still playing.
    if (input.someoneAround) {
      this.companySince ??= this.now();
      if (this.place === "away" && this.away) this.away.companyAt ??= this.now();
    } else {
      this.companySince = null;
    }
    if (input.beatPlaying) return null;
    const t = this.now();
    const { stage } = input;
    const mood = stage.mood;

    // Coming back from away, on its own, when its time is up. With someone around, never more than
    // COMPANY_AWAY_S[1] after it was gone or after they came, whichever is later.
    if (this.place === "away") {
      if (!this.away) return null;
      let returnAt = this.away.returnAt;
      if (input.someoneAround && this.away.companyAt !== undefined) {
        returnAt = Math.min(returnAt, Math.max(this.away.goneAt, this.away.companyAt) + COMPANY_AWAY_S[1] * 1000);
      }
      if (t < returnAt) return null;
      const fright = this.away.reason === "fright";
      const back = this.returnStep(fright ? "wary" : mood === "sleepy" ? "sleepy" : "curious", fright || input.someoneAround ? "viewer" : "away", fright);
      const steps = [back];
      if (stage.energy === "asleep") steps.push(step("curl_sleep", "sleepy", "away"));
      else if (input.someoneAround) steps.push(step("acknowledge", "curious", "viewer"));
      else if (fright) steps.push(step("look_around", "wary", "away"));
      const plan: RoamPlan = { kind: "return", steps, note: `back from away (${this.away.reason}) by ${back.action}` };
      if (input.someoneAround) plan.company = true;
      return plan;
    }

    // Bedtime, or asleep again after the quiet spell: home first if it is elsewhere.
    if (input.settle) {
      const steps: BeatStep[] = this.place === "home" ? [] : [step("go_home", "sleepy", "away")];
      steps.push(step("curl_sleep", "sleepy", "away"));
      return { kind: "settle", steps, note: this.place === "home" ? "asleep again" : `home from ${this.place} to sleep` };
    }

    if (!this.settings.enabled) return null;
    if (input.someoneAround) return this.companyDue(input, t);
    const gap = ROAM_GAP_S[stage.energy];
    if (!gap) {
      this.nextMoveAt = null;
      return null;
    }
    if (t - input.lastActivityAt < this.settings.quietMs || input.cooldownRemainingMs > 0) return null;
    // A new energy or mood redraws the time of the next move.
    const key = `${stage.energy}/${mood}`;
    if (this.nextMoveAt === null || this.drawnFor !== key) {
      this.drawnFor = key;
      const firstFactor = this.nextMoveAt === null ? 0.5 : 1;
      this.nextMoveAt = t + firstFactor * this.gapMs(gap, mood);
      return null;
    }
    if (t < this.nextMoveAt) return null;
    const plan = this.chooseMove(stage);
    this.nextMoveAt = null;
    return plan;
  }

  /**
   * The company rhythm: with someone around, an unprompted thing a gap after the last unprompted
   * one ended, or after they came (companyGapS: the level's gap, stretched by the taper and the
   * stage energy, never longer than the alone gap; halved away from home). Answers do not push it
   * back, but it never starts while the global cooldown after an answer runs. The alone rhythm
   * starts afresh when they go.
   */
  private companyDue(input: RoamInput, t: number): RoamPlan | null {
    this.nextMoveAt = null;
    const { stage } = input;
    if (COMPANY_GAP_ENERGY[stage.energy] === null || input.cooldownRemainingMs > 0) return null;
    const company = input.company ?? { level: DEFAULT_ACTIVITY, engagedAgoMs: null };
    const taper = taperFactor(company.engagedAgoMs);
    const from = Math.max(this.lastUnpromptedEndAt, this.companySince ?? t);
    const key = `${company.level}/${taper}/${stage.energy}/${stage.mood}/${this.place}`;
    if (!this.companyGap || this.companyGap.after !== from || this.companyGap.key !== key) {
      const offHome = this.place === "home" ? 1 : OFF_HOME_GAP;
      const range = companyGapS(company.level, taper, stage, this.settings.gapScale);
      this.companyGap = { after: from, key, ms: offHome * this.draw(range ?? [0, 0]) * 1000 };
    }
    if (t < from + this.companyGap.ms) return null;
    this.companyGap = null;
    return this.chooseCompanyMove(stage, company.level);
  }

  /** What the cat does for company: from home by the level's table (scaled by energy); away from home mostly the walk home. */
  private chooseCompanyMove(stage: Stage, level: ActivityLevel): RoamPlan | null {
    if (this.place === "away") return null;
    const mood = stage.mood;
    if (this.place !== "home") {
      const w = COMPANY_OFF_HOME;
      if (this.rng() * (w.home + w.gesture) < w.home) {
        return { kind: "go_home", steps: [step("go_home", mood === "playful" ? "curious" : mood, "viewer")], note: `company: home from ${this.place}`, company: true };
      }
      return this.companyGesture(stage);
    }
    const picks = ACTIVITY[level].picks;
    const e = ENERGY_MOVE[stage.energy];
    const kinds = (Object.keys(picks) as CompanyKind[]).map((k) => [k, picks[k] * e[COMPANY_CATEGORY[k]]] as const);
    const kind = this.pick(kinds) ?? "gesture";
    switch (kind) {
      case "gesture":
        return this.companyGesture(stage);
      case "walk": {
        const dest = this.pick(Object.entries(COMPANY_WALKS) as [keyof typeof COMPANY_WALKS, number][]) ?? "go_back";
        return { kind: dest, steps: [step(dest, mood === "playful" ? "curious" : mood, "viewer")], note: `company: a walk to the ${dest.slice(3)}`, company: true };
      }
      case "float":
        return { kind: "float", steps: [step("float", mood === "sleepy" || mood === "calm" ? "playful" : mood, "viewer")], note: "company: a float", company: true };
      case "hop": {
        const side = this.exitSide();
        return { kind: "hop", steps: [step(side === "left" ? "leave_left" : "leave_right", mood === "sleepy" ? "calm" : mood === "calm" ? "playful" : mood, "away")], note: `company: a hop out through the ${side} wall and back`, company: true };
      }
    }
  }

  private companyGesture(stage: Stage): RoamPlan {
    const m: MoodId = stage.mood === "calm" ? "curious" : stage.mood;
    const n = COMPANY_GESTURES.length;
    // Never the same gesture twice in a row.
    let i = Math.floor(this.rng() * (this.lastGesture < 0 ? n : n - 1)) % n;
    if (this.lastGesture >= 0 && i >= this.lastGesture) i = (i + 1) % n;
    this.lastGesture = i;
    return { kind: "small", steps: COMPANY_GESTURES[i]!(m), note: `company: a small gesture toward the viewer${this.place === "home" ? "" : ` at ${this.place}`}`, company: true };
  }

  /** A weighted pick (null when every weight is 0). */
  private pick<K extends string>(entries: readonly (readonly [K, number])[]): K | null {
    const total = entries.reduce((n, [, w]) => n + w, 0);
    if (total <= 0) return null;
    let r = this.rng() * total;
    for (const [k, w] of entries) {
      if (r < w) return k;
      r -= w;
    }
    return entries[entries.length - 1]![0];
  }

  private gapMs(gap: readonly [number, number], mood: MoodId): number {
    const offHome = this.place === "home" || this.place === "away" ? 1 : OFF_HOME_GAP;
    return this.settings.gapScale * offHome * ROAM_GAP_MOOD[mood] * this.draw(gap) * 1000;
  }

  private draw(range: readonly [number, number]): number {
    return range[0] + this.rng() * (range[1] - range[0]);
  }

  private chooseMove(stage: Stage): RoamPlan | null {
    if (this.place === "away") return null;
    const table = MOVE_WEIGHTS[this.place];
    const e = ENERGY_MOVE[stage.energy];
    const m = MOOD_MOVE[stage.mood];
    const entries = (Object.entries(table) as [MoveKind, number][]).map(([kind, w]) => [kind, w * e[CATEGORY[kind]] * m[CATEGORY[kind]]] as const);
    const total = entries.reduce((n, [, w]) => n + w, 0);
    if (total <= 0) return null;
    let r = this.rng() * total;
    let kind: MoveKind = entries[entries.length - 1]![0];
    for (const [k, w] of entries) {
      if (r < w) {
        kind = k;
        break;
      }
      r -= w;
    }
    const mood = stage.mood;
    switch (kind) {
      case "small": {
        const options: BeatStep[] = [step("look_around", mood === "playful" ? "curious" : mood, "away"), step("stretch", mood === "wary" ? "calm" : mood, "away"), step("head_tilt", mood === "sleepy" ? "sleepy" : "curious", "away")];
        return { kind, steps: [options[Math.floor(this.rng() * options.length) % options.length]!], note: "a small gesture where it sits" };
      }
      case "leave": {
        const side = this.exitSide();
        return { kind, steps: [step(side === "left" ? "leave_left" : "leave_right", mood === "sleepy" ? "calm" : mood, "away")], note: `out through the ${side} wall` };
      }
      case "float":
        return { kind, steps: [step("float", mood === "sleepy" || mood === "calm" ? "playful" : mood, "away")], note: "a playful float" };
      default:
        return { kind, steps: [step(kind, mood === "playful" ? "curious" : mood, "away")], note: `wander from ${this.place} (${kind})` };
    }
  }
}
