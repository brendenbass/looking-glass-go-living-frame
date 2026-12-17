/**
 * Ember's idle life (pass C of the animation polish): which small thing the cat does when nothing
 * is asked of it, and when. The poses themselves are in `acting.ts`; this file is the schedule, the
 * state of the moment that is playing, the drifting mote of light, and what the cat last heard.
 *
 * The rule is the owner's: mostly still, then one small thing. One moment plays at a time. After
 * it the cat is quiet for a while that depends on its mood, and a long moment buys a longer quiet
 * (`rest` seconds for every second it ran beyond `SHORT`), so the new, longer moments take turns
 * with the old short ones instead of adding to them: the cat is busy for no larger a share of the
 * time than it was, and less in the calm and sleepy moods.
 *
 * The old moments (blink, slow blink, ear flick, tail-tip curl, glance, tail swish, and the moods'
 * own nod, wiggle and twitch) are as they were. The new ones need the cat to be sitting in idle,
 * settled: grooming, a weight shift, watching its own tail tip (and batting it), a slow stretch of
 * one foreleg, an ear turning toward a sound. They give way at once (`release`): to any action, to
 * a change of mood, and, those that take the eyes away (grooming, tail watching, the mote), to a
 * person newly there or the thing it was looking at moving.
 *
 * The mote: rarely, one mote of light drifts through the shelf. It is a point with a position in
 * the stage that follows a planned path through springs; `index.ts` hands it to the halo's shader,
 * which draws it as one soft sprite in the halo's own draw. `MOTE` switches the whole of it off: no
 * triangles, no timer, and not one random number drawn for it, so the cat then behaves exactly as
 * if it did not exist.
 *
 * Hearing: `hear(yaw, strength)` is the one way in for "a sound from over there". Idle uses it by
 * itself now and then; a host can call it from a microphone (see `Ember.hear` in `index.ts`).
 */
import type { Mood, StageInfo } from "../../src/api";
import type { Brain } from "./brain";
import { Spring, clamp, mix, smootherstep, smoothstep, ss } from "./math";

/** The one switch for the drifting mote of light. Off: the feature does not exist. */
export const MOTE = true;

/** The idle moments. The first eleven are the old ones; `groom` onward are pass C's. */
export const M = {
  none: 0, blink: 1, slowBlink: 2, earFlick: 3, tailCurl: 4, glance: 5, tailSwish: 6, nod: 7, wiggle: 8, twitch: 9, dream: 10, hideGlance: 11,
  groom: 12, weightShift: 13, tailWatch: 14, legStretch: 15, earTurn: 16, mote: 17,
} as const;
const KINDS = 18;

/** Seconds a moment takes to give way once it is released. */
export const RELEASE = 0.28;
/** A moment no longer than this buys no extra quiet. */
const SHORT = 1.2;
/** The most extra quiet a long moment buys, seconds. */
const REST_CAP = 32;

/** Grooming, seconds from its start (see `acting.ts`): the paw is up by `lick0`, each dip of the head takes `lick`. */
export const GROOM = { lick0: 0.95, lick: 0.68, beat: 0.2, up: 0.36, stroke: 0.55, hold: 0.15, down: 0.8 } as const;
/** Lengths of the other new moments, seconds at tempo 1. */
export const SHIFT_SECONDS = 2.1;
export const LEG_SECONDS = 3.9;
export const WATCH_SECONDS = 3.0;
export const WATCH_BAT_SECONDS = 3.7;
/** The mote's bat: seconds from the start of its wind-up to the paw striking the mote. */
export const MOTE_BAT_HIT = 0.4;

interface Schedule {
  /** Quiet after a moment: `quiet[0]` + `quiet[1]` × random, seconds. */
  quiet: readonly [number, number];
  /** Extra quiet for every second a moment ran beyond `SHORT`. */
  rest: number;
  /** How fast the new moments play (1 = as written). */
  tempo: number;
  /** The chance of each kind, by its number in `M` (an ineligible kind's chance goes to the others). */
  weight: readonly number[];
  /** Chances: a tail watch ends in a bat; the head follows a mote; the cat bats a mote that comes close. */
  bat: number;
  moteHead: number;
  moteBat: number;
}

function weights(w: Partial<Record<keyof typeof M, number>>): number[] {
  const out = new Array<number>(KINDS).fill(0);
  for (const key of Object.keys(w) as Array<keyof typeof M>) out[M[key]] = w[key] ?? 0;
  return out;
}

/**
 * The idle of each mood. Calm and sleepy have fewer, slower moments (sleepy: slow blinks, a nod, the
 * foreleg stretch, little else); playful bats its tail and the mote; wary turns its ears and shifts
 * its weight and never grooms; curious watches things.
 */
const SCHEDULE: Record<Mood, Schedule> = {
  calm: {
    quiet: [5.5, 4.9], rest: 3.6, tempo: 0.92, bat: 0.25, moteHead: 0.5, moteBat: 0.12,
    weight: weights({ blink: 28, slowBlink: 22, earFlick: 14, tailCurl: 8, glance: 8, tailSwish: 3, weightShift: 1.7, earTurn: 5, legStretch: 0.9, tailWatch: 0.6, groom: 0.7 }),
  },
  curious: {
    quiet: [5.4, 4.8], rest: 3.2, tempo: 1, bat: 0.15, moteHead: 0.85, moteBat: 0.1,
    weight: weights({ blink: 26, slowBlink: 8, earFlick: 13, earTurn: 6, glance: 13, tailWatch: 0.6, tailCurl: 7, weightShift: 0.8, groom: 0.3, legStretch: 0.45, tailSwish: 3 }),
  },
  playful: {
    quiet: [5.8, 6.0], rest: 2.6, tempo: 1.08, bat: 0.7, moteHead: 0.75, moteBat: 0.2,
    weight: weights({ blink: 24, earFlick: 15, glance: 11, tailWatch: 0.55, tailSwish: 8, wiggle: 7, tailCurl: 8, earTurn: 4, weightShift: 0.6, groom: 0.15, legStretch: 0.25 }),
  },
  sleepy: {
    quiet: [5.2, 5.0], rest: 3.4, tempo: 0.8, bat: 0, moteHead: 0.15, moteBat: 0,
    weight: weights({ slowBlink: 55, nod: 18, legStretch: 7, earFlick: 6, tailCurl: 6, weightShift: 3, earTurn: 2 }),
  },
  wary: {
    quiet: [3.8, 4.0], rest: 3.0, tempo: 1, bat: 0, moteHead: 0.3, moteBat: 0,
    weight: weights({ twitch: 21, earTurn: 13, glance: 16, blink: 18, weightShift: 1.3, earFlick: 12, tailSwish: 4 }),
  },
};

/** How long the cat must have sat settled in idle before a new kind may start, and how long before the same kind may come again (seconds). */
const SETTLED = weights({ groom: 14, weightShift: 8, tailWatch: 8, legStretch: 10, earTurn: 3, mote: 12 });
const AGAIN = weights({ groom: 170, weightShift: 45, tailWatch: 45, legStretch: 70, earTurn: 9 });
/** After grooming or a mote, neither comes for this long. */
const LONG_APART = 90;
/** Moments that take the eyes away: they give way when the cat's attention is wanted. */
const TAKES_EYES = weights({ groom: 1, tailWatch: 1, mote: 1, glance: 0 });

/** What the scheduler needs to know about the cat when a moment is playing or one is due. */
export interface IdleState {
  /** Sitting in idle, settled: nothing running, upright, not on its way anywhere. */
  settled: boolean;
  /** Seconds it has rested as it is. */
  restT: number;
  hasLook: boolean;
  /** Its eyes are wanted: a person is newly there, or it is looking at its look target. */
  eyesTaken: boolean;
  /** Where its head is, in the stage (cm). */
  headX: number;
  headY: number;
  headZ: number;
}

/** Who can tell the scheduler that (the acting): asked only when it is needed, not every update. */
export interface IdleHost {
  idleState(br: Brain): IdleState;
}

/** What is going on in the idle life now (`Idle.live`): a new moment, hearing, the weight off its built side, the mote, an old moment. */
export const LIVE = { moment: 1, hearing: 2, lean: 4, mote: 8, old: 16 } as const;

export class Idle {
  // (the few things every update reads come first, together)
  /** The moment playing now (a number from `M`). */
  ev: number = M.none;
  /** Bits of `LIVE`: zero while nothing at all is going on, which is most of the time. */
  live = 0;
  nextEvent = 0;
  private asked: number = M.none;
  /** Which side the sitting cat's weight is on, as it is now: 1 as built (toward its left) … −1 the other side. */
  leanX = 1;
  private clock = 0;
  /** Seconds into the moment (the new kinds run at the mood's tempo). */
  u = 0;
  dur = 0;
  side = 1;
  a = 0;
  b = 0;
  /** 1 while a moment plays; falls to 0 over `RELEASE` seconds once it gives way. */
  gain = 1;
  private releasing = -1;
  private tempo = 1;
  private quietU = 0;
  private startClock = 0;
  private evMood: Mood = "calm";
  /** Grooming: how many times the head dips to the paw. Tail watching: whether it ends in a bat. */
  licks = 3;
  bat = false;
  /** Which side the sitting cat's weight is going to: +1 as built, −1 after a weight shift in idle (until the next one, or until it is asked to do anything). */
  leanGoal = 1;
  private readonly lean = new Spring(1);
  /** Hearing: seconds since the last sound (large: none), where it came from (degrees to the cat's left of straight ahead), how strong (0..1), how long the ear holds. */
  hearT = 99;
  hearYaw = 0;
  hearStr = 0;
  hearHold = 0;
  private readonly notBefore = new Float64Array(KINDS);
  private lastKind: number = M.none;
  private askedHow = -1;

  // ── the mote ──
  /** True while a mote is in the shelf. */
  moteOn = false;
  /** Seconds since it appeared, and when it will be gone. */
  moteT = 0;
  moteD = 0;
  /** Where it is, in the stage (cm), and how bright (0..1.6). */
  readonly mx = new Spring(0);
  readonly my = new Spring(0);
  readonly mz = new Spring(0);
  moteA = 0;
  /** When the cat notices it, whether its head follows, which paw would bat (+1 its left), and when the bat begins (−1: no bat). */
  moteNotice = 0;
  moteHead = false;
  moteSide = 1;
  moteBatAt = -1;
  /** Seconds since the paw struck it (−1: not struck). */
  moteHit = -1;
  private moteNext = 0;
  private moteT1 = 0;
  private moteT2 = 0;
  private moteLeft = false;
  private readonly moteS = [0, 0, 0];
  private readonly moteW = [0, 0, 0];
  private readonly moteE = [0, 0, 0];
  private motePhase = 0;
  /** A generator of its own for the mote, so that with the mote switched off nothing else changes. */
  private moteSeed = 0x51c0ffee;
  private moteRandom(): number {
    this.moteSeed = (Math.imul(this.moteSeed, 1664525) + 1013904223) | 0;
    return (this.moteSeed >>> 8) / 16777216;
  }

  constructor(
    private readonly random: () => number,
    private readonly stage: StageInfo,
    private readonly k: number,
  ) {
    this.nextEvent = 1.6 + 1.6 * random();
    // nothing long in the first moments of a cat's life
    this.notBefore[M.groom] = 30;
    this.notBefore[M.tailWatch] = 12;
    this.notBefore[M.legStretch] = 16;
    this.notBefore[M.weightShift] = 10;
    if (MOTE) this.moteNext = 240 + 300 * this.moteRandom();
  }

  /**
   * A sound from `yaw` degrees to the cat's left of straight ahead (its own frame), `strength` 0..1.
   * Sets a goal only: the ear nearer the sound swivels toward it, and for a stronger sound the eyes
   * follow a beat later and then the head (see the hearing block in `acting.ts`).
   */
  hear(yaw: number, strength: number): void {
    const s = clamp(strength, 0, 1);
    if (!(s > 0.02)) return;
    this.hearT = 0;
    this.live |= LIVE.hearing;
    this.hearYaw = clamp(yaw, -180, 180);
    this.hearStr = s;
    this.hearHold = 0.9 + 0.6 * s;
    // something loud takes the cat's attention from what it was watching
    if (s >= 0.5 && this.ev !== M.none && this.releasing < 0 && TAKES_EYES[this.ev]! > 0) this.release();
  }

  /**
   * Asks for one of the new moments (`M.groom` onward) as the next thing the cat does, as soon as
   * it is sitting settled in idle with its eyes free; the schedule's own timing and spacing are
   * set aside for it. `how` picks the variant: grooming, 2 or 3 dips of the head; tail watching, 1
   * with the bat and 0 without; the mote, 1 a visit, 2 a visit with a bat, 0 a flight across, plus
   * 4 if the head is to follow. Nothing in the cat calls this: it is the way in for a host that
   * wants "groom now" one day, and for the tools that measure and picture a moment.
   */
  ask(kind: number, how = -1): void {
    if (kind < M.groom || kind >= KINDS) return;
    this.asked = kind;
    this.askedHow = how;
  }

  /** How long the hearing response lasts in all, seconds. */
  get hearEnd(): number {
    return this.hearHold + 0.6;
  }

  private quietFor(mood: Mood, seconds: number): number {
    const S = SCHEDULE[mood];
    return S.quiet[0] + S.quiet[1] * this.quietU + Math.min(REST_CAP, S.rest * Math.max(0, seconds - SHORT));
  }

  /** The moment gives way: it fades out over `RELEASE` seconds, and the quiet that follows is counted from now. */
  release(): void {
    if (this.ev === M.none || this.releasing >= 0) return;
    this.releasing = 0;
    const ran = this.clock - this.startClock;
    this.nextEvent = Math.min(this.nextEvent, this.clock + RELEASE + this.quietFor(this.evMood, ran));
    if (MOTE && this.ev === M.mote) this.moteLeave();
  }

  private end(): void {
    this.ev = M.none;
    this.live &= ~(LIVE.moment | LIVE.old);
    this.gain = 1;
    this.releasing = -1;
  }

  /** Advances the moment that is playing, lets it give way, and starts the next when its time has come. */
  update(dt: number, clock: number, mood: Mood, br: Brain, host: IdleHost): void {
    this.clock = clock;
    if (this.live !== 0) this.run(dt, mood, br, host);
    if (this.ev === M.none && (clock >= this.nextEvent || this.asked !== M.none) && br.visible) {
      if (this.asked !== M.none) {
        const st = host.idleState(br);
        if (st.settled && !st.eyesTaken && !(this.asked === M.mote && (!MOTE || this.moteOn))) this.start(clock, mood, br, st, this.asked);
      } else this.start(clock, mood, br, host.idleState(br), M.none);
    }
  }

  /** Whatever is going on: the weight on its way to a side, a sound fading, the moment playing, the mote. */
  private run(dt: number, mood: Mood, br: Brain, host: IdleHost): void {
    if (this.live & LIVE.lean) {
      // (whatever it is asked to do, it does from the sit it was built with: its weight goes back)
      if (this.leanGoal < 0 && br.busy()) this.leanGoal = 1;
      this.leanX = this.lean.step(this.leanGoal, 0.22, dt);
      if (this.leanGoal > 0 && this.leanX === 1) this.live &= ~LIVE.lean;
    }
    if (this.live & LIVE.hearing) {
      this.hearT += dt;
      if (this.hearT >= this.hearEnd) {
        this.hearT = 99;
        this.live &= ~LIVE.hearing;
      }
    }
    if (this.ev !== M.none) {
      this.u += dt * this.tempo;
      if (this.releasing >= 0) {
        this.releasing += dt;
        this.gain = 1 - smoothstep(this.releasing / RELEASE);
        if (this.releasing >= RELEASE) this.end();
      } else if (this.u >= this.dur) this.end();
      else if (this.ev >= M.groom) {
        const st = host.idleState(br);
        if (!st.settled || mood !== this.evMood || (TAKES_EYES[this.ev]! > 0 && st.eyesTaken)) this.release();
      }
    }
    if (MOTE && this.moteOn) this.stepMote(dt, br.visible);
  }

  private begin(ev: number, dur: number, tempo: number, clock: number, mood: Mood): void {
    this.ev = ev;
    this.live |= ev >= M.groom ? LIVE.moment : LIVE.old;
    this.u = 0;
    this.dur = dur;
    this.tempo = tempo;
    this.gain = 1;
    this.releasing = -1;
    this.startClock = clock;
    this.evMood = mood;
    this.lastKind = ev;
  }

  private start(clock: number, mood: Mood, br: Brain, st: IdleState, asked: number): void {
    const random = this.random;
    const rest = br.resting;
    const busy = br.busy();
    const how = this.askedHow;
    this.asked = M.none;
    this.askedHow = -1;
    // the mote comes by its own clock, and only to a cat that is free to watch it
    if (MOTE && (asked === M.mote || (asked === M.none && clock >= this.moteNext && st.restT >= SETTLED[M.mote]!)) && !this.moteOn && st.settled && !st.eyesTaken && !busy && rest === "idle") {
      this.startMote(clock, mood, br, st, asked === M.mote ? how : -1);
      return;
    }
    const pick = random();
    const side = random() < 0.5 ? 1 : -1;
    let ev: number = M.blink;
    let dur = 0.3;
    let tempo = 1;
    const idling = !busy && rest === "idle";
    if (!busy && rest === "curl_sleep") {
      ev = M.dream;
      dur = 0.7;
    } else if (!busy && rest === "hide") {
      ev = pick < 0.5 ? M.hideGlance : M.blink;
      dur = ev === M.blink ? 0.3 : 2.4;
    } else if (busy) {
      ev = pick < 0.75 ? M.blink : M.earFlick;
    } else if (asked !== M.none) {
      ev = asked;
      tempo = SCHEDULE[mood].tempo;
    } else {
      // sitting in idle: one of the mood's moments, by its chance among those that may play now
      const S = SCHEDULE[mood];
      let total = 0;
      for (let i = 1; i < KINDS; i++) total += this.chance(S, i, clock, st);
      let x = pick * total;
      for (let i = 1; i < KINDS; i++) {
        const c = this.chance(S, i, clock, st);
        if (c <= 0) continue;
        ev = i;
        if (x < c) break;
        x -= c;
      }
      if (ev >= M.groom) tempo = S.tempo;
    }
    switch (ev) {
      case M.slowBlink: dur = 1.15; break;
      case M.earFlick: dur = 0.6; break;
      case M.tailCurl: dur = 1.7; break;
      case M.glance: dur = 1.3 + 0.7 * random(); break;
      case M.tailSwish: dur = 2.0; break;
      case M.nod: dur = 2.2; break;
      case M.wiggle: dur = 1.1; break;
      case M.twitch: dur = 0.55; break;
      case M.groom:
        this.licks = random() < 0.55 ? 3 : 2;
        if (how === 2 || how === 3) this.licks = how;
        dur = GROOM.lick0 + this.licks * GROOM.lick + GROOM.beat + GROOM.up + GROOM.stroke + GROOM.hold + GROOM.down;
        break;
      case M.weightShift:
        this.leanGoal = -this.leanGoal;
        this.live |= LIVE.lean;
        dur = SHIFT_SECONDS;
        break;
      case M.tailWatch:
        this.bat = random() < SCHEDULE[mood].bat;
        if (how === 0 || how === 1) this.bat = how === 1;
        dur = this.bat ? WATCH_BAT_SECONDS : WATCH_SECONDS;
        break;
      case M.legStretch: dur = LEG_SECONDS; break;
      case M.earTurn: {
        // "heard something": a sound from somewhere to one side, more or less strong
        this.hear(side * (35 + 100 * random()), 0.25 + 0.5 * random());
        dur = this.hearEnd;
        break;
      }
      default: break;
    }
    if (ev === M.glance && st.hasLook) {
      ev = M.blink;
      dur = 0.3;
    }
    this.begin(ev, dur, tempo, clock, mood);
    this.side = side;
    this.a = side * (0.55 + 0.35 * random());
    this.b = (random() - 0.35) * 0.6;
    const seconds = dur / tempo;
    if (idling) {
      this.quietU = random();
      this.nextEvent = clock + seconds + this.quietFor(mood, seconds);
      if (ev >= M.groom) {
        this.notBefore[ev] = clock + seconds + AGAIN[ev]!;
        if (ev === M.groom) this.longApart(clock + seconds);
      }
    } else {
      // while it is doing something, asleep or hiding: as it always was
      const quiet = mood === "playful" ? 2.6 : mood === "wary" ? 2.2 : rest === "curl_sleep" ? 5 : 3.2;
      this.nextEvent = clock + dur + quiet + 3.4 * random();
    }
  }

  private longApart(from: number): void {
    this.notBefore[M.groom] = Math.max(this.notBefore[M.groom]!, from + LONG_APART);
    if (MOTE) this.moteNext = Math.max(this.moteNext, from + LONG_APART);
  }

  /** The chance of a kind now: its weight in the mood, or nothing if it may not play. */
  private chance(S: Schedule, kind: number, clock: number, st: IdleState): number {
    const w = S.weight[kind]!;
    if (w <= 0) return 0;
    if (kind < M.groom) return w;
    if (!st.settled || st.restT < SETTLED[kind]! || clock < this.notBefore[kind]! || kind === this.lastKind) return 0;
    if (TAKES_EYES[kind]! > 0 && st.eyesTaken) return 0;
    return w;
  }

  // ───────────────────────────── the mote ─────────────────────────────

  private inStage(p: number[], x: number, y: number, z: number): void {
    const k = this.k;
    const w = this.stage.width / 2 - 0.9 * k;
    p[0] = clamp(x, -w, w);
    p[1] = clamp(y, 1.2 * k, this.stage.height - 0.9 * k);
    p[2] = clamp(z, -this.stage.depth + 0.9 * k, -0.6 * k);
  }

  /**
   * Plans a mote's flight (every point of it inside the walls, above the board, behind the glass
   * and in front of the back panel) and the cat's part in it. Two kinds of flight: across the shelf
   * over the cat's head, or a visit: down to hover beside its cheek, where a paw can reach it.
   */
  private startMote(clock: number, mood: Mood, br: Brain, st: IdleState, how: number): void {
    const r = () => this.moteRandom();
    const S = SCHEDULE[mood];
    const k = this.k;
    const cs = Math.cos(br.body.heading);
    const sn = Math.sin(br.body.heading);
    // the paw that would bat: the one on the cat's free side; where it can reach, from the locator (cat frame)
    const pawSide = br.gestureSide;
    const hx = pawSide * 2.05 * k, hy = 4.25 * k, hz = 1.05 * k;
    const hoverX = br.body.x + hx * cs + hz * sn;
    const hoverZ = br.body.z - hx * sn + hz * cs;
    const wall = this.stage.width / 2;
    const reachable = Math.abs(hoverX) < wall - 1.0 * k && hoverZ < -0.6 * k;
    let visit = reachable && r() < 0.3 + 0.5 * S.moteBat;
    if (how >= 0) visit = reachable && (how & 3) !== 0;
    // it comes in on one side, high
    const from = r() < 0.5 ? -1 : 1;
    this.inStage(this.moteS, from * wall, st.headY + (2.6 + 1.6 * r()) * k, st.headZ + (0.4 + 0.9 * r()) * k);
    let t1: number;
    let linger: number;
    let out: number;
    if (visit) {
      this.inStage(this.moteW, hoverX, hy, hoverZ);
      this.inStage(this.moteE, hoverX + pawSide * cs * 0.4 * k, st.headY + (4.2 + r()) * k, hoverZ - 0.5 * k);
      t1 = 3.6 + 0.8 * r();
      linger = 2.6 + 0.6 * r();
      out = 3.0;
    } else {
      this.inStage(this.moteW, st.headX + (r() - 0.5) * 1.2 * k, st.headY + (3.3 + 0.6 * r()) * k, st.headZ + (0.7 + 0.5 * r()) * k);
      this.inStage(this.moteE, -from * wall, st.headY + (2.2 + 1.8 * r()) * k, st.headZ + (0.2 + 0.9 * r()) * k);
      t1 = 4.2 + 1.0 * r();
      linger = 0.8 + 0.8 * r();
      out = 4.2 + 1.0 * r();
    }
    this.moteT1 = t1;
    this.moteT2 = t1 + linger;
    this.moteD = t1 + linger + out;
    this.moteT = 0;
    this.moteA = 0;
    this.moteHit = -1;
    this.moteLeft = false;
    this.motePhase = 6.283 * r();
    this.mx.set(this.moteS[0]!);
    this.my.set(this.moteS[1]!);
    this.mz.set(this.moteS[2]!);
    this.moteNotice = 0.5 + 0.4 * r();
    this.moteHead = r() < S.moteHead;
    this.moteSide = pawSide;
    let bats = visit && r() < S.moteBat;
    const batAt = t1 + 0.9 + 0.5 * r();
    if (how >= 0) {
      bats = visit && (how & 2) !== 0;
      this.moteHead = (how & 4) !== 0;
    }
    this.moteBatAt = bats ? batAt : -1;
    if (bats) this.moteHead = true;
    const again = 420 + 420 * r();
    this.moteOn = true;
    this.live |= LIVE.mote;
    this.begin(M.mote, this.moteD, 1, clock, mood);
    this.side = pawSide;
    this.quietU = r();
    this.nextEvent = clock + this.moteD + this.quietFor(mood, this.moteD);
    this.moteNext = clock + this.moteD + again;
    this.longApart(clock + this.moteD);
  }

  /** The cat has turned away (or gone): the mote drifts off and fades. */
  private moteLeave(): void {
    if (!this.moteOn || this.moteLeft) return;
    this.moteLeft = true;
    if (this.moteHit < 0) this.moteBatAt = -1;
    this.moteT2 = Math.min(this.moteT2, this.moteT);
    this.moteD = Math.min(this.moteD, this.moteT + 1.8);
  }

  private stepMote(dt: number, visible: boolean): void {
    const t = (this.moteT += dt);
    if (!visible && !this.moteLeft) this.moteLeave();
    // the paw strikes it: it leaps away, bright, and is gone sooner
    if (this.moteHit >= 0) this.moteHit += dt;
    else if (this.moteBatAt >= 0 && t >= this.moteBatAt + MOTE_BAT_HIT && this.ev === M.mote && this.releasing < 0) {
      this.moteHit = 0;
      this.moteT2 = Math.min(this.moteT2, t);
      this.moteD = Math.min(this.moteD, t + 2.2);
      this.dur = Math.min(this.dur, this.moteD);
      this.nextEvent = Math.min(this.nextEvent, this.clock + 2.2 + this.quietFor(this.evMood, t + 2.2));
      this.mx.v += this.moteSide * 5 * this.k;
      this.my.v += 9 * this.k;
    }
    if (t >= this.moteD) {
      this.moteOn = false;
      this.live &= ~LIVE.mote;
      this.moteA = 0;
      return;
    }
    const S = this.moteS, W = this.moteW, E = this.moteE;
    const a = smootherstep(t / this.moteT1);
    const b = t > this.moteT2 ? smootherstep((t - this.moteT2) / Math.max(0.5, this.moteD - this.moteT2)) : 0;
    const bob = 0.22 * this.k;
    const gx = mix(mix(S[0]!, W[0]!, a), E[0]!, b) + 0.6 * bob * Math.sin(0.9 * t + this.motePhase);
    const gy = mix(mix(S[1]!, W[1]!, a), E[1]!, b) + bob * Math.sin(1.7 * t + 2 * this.motePhase);
    const gz = mix(mix(S[2]!, W[2]!, a), E[2]!, b) + 0.5 * bob * Math.sin(1.2 * t + 3 * this.motePhase);
    const hl = this.moteHit >= 0 ? 0.3 : 0.4;
    this.mx.step(gx, hl, dt);
    this.my.step(gy, hl, dt);
    this.mz.step(gz, hl, dt);
    // it never leaves the stage, whatever pushed it
    const wall = this.stage.width / 2 - 0.82 * this.k;
    this.mx.x = clamp(this.mx.x, -wall, wall);
    this.my.x = clamp(this.my.x, 1.0 * this.k, this.stage.height - 0.82 * this.k);
    this.mz.x = clamp(this.mz.x, -this.stage.depth + 0.82 * this.k, -0.5 * this.k);
    const flash = this.moteHit >= 0 ? 0.6 * (1 - ss(0, 0.5, this.moteHit)) : 0;
    this.moteA = ss(0, 1.3, t) * (1 - ss(this.moteD - 1.5, this.moteD, t)) * (0.86 + 0.14 * Math.sin(4.1 * t + this.motePhase)) + flash * (1 - ss(this.moteD - 1.5, this.moteD, t));
  }
}
