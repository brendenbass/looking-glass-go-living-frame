/**
 * Ember's acting: turns the brain's state (posture weights, gesture, hop phase, walk), the mood,
 * the look target and the idle events into targets for every pose and face channel. Nothing here
 * moves a bone: the targets go through the spring bank (`math.ts`), so any action can interrupt any
 * other without a pop, and the loose parts (ears, tail) are under-damped so they overshoot and
 * settle after everything else. The gestures and moods are entry B's, re-staged for a cat with a
 * whole body.
 *
 * Angles are degrees: pitch (+ nose down), yaw (+ to the cat's left), roll (+ tips the top to the
 * cat's right). Lengths are design centimetres (scaled by the solver's caller).
 */
import type { Action, Mood } from "../../src/api";
import type { Brain, Gesture } from "./brain";
import { CROUCH, HIDE, LIE, SIT, STAND, STRETCH, TAIL_SEGMENTS, type Posture } from "./design";
import { TAU, clamp, env, mix, sat, soft, ss, type SpringBank } from "./math";

const N = TAIL_SEGMENTS;

/** Channel layout of the spring bank. */
export const CH = {
  hipX: 0, hipY: 1, hipZ: 2,
  s1: 3, s2: 6, s3: 9, neck: 12, head: 15,
  earL: 18, earR: 21,
  tailP: 24, tailY: 24 + N,
  foot: 24 + 2 * N,
  waveL: 26 + 2 * N, waveR: 27 + 2 * N, waveX: 28 + 2 * N, waveY: 29 + 2 * N, waveZ: 30 + 2 * N,
  pawPitch: 31 + 2 * N,
  tailSide: 35 + 2 * N,
  lidU: 36 + 2 * N, lidL: 37 + 2 * N, slant: 38 + 2 * N, pupilW: 39 + 2 * N, gazeX: 40 + 2 * N, gazeY: 41 + 2 * N,
  eyeGlow: 42 + 2 * N, bodyGlow: 43 + 2 * N, haloGlow: 44 + 2 * N, heart: 45 + 2 * N, ember: 46 + 2 * N,
  light: 47 + 2 * N, rimPower: 48 + 2 * N, lineCurve: 49 + 2 * N,
  tintCurious: 50 + 2 * N, tintPlayful: 51 + 2 * N, tintSleepy: 52 + 2 * N, tintWary: 53 + 2 * N,
  pool: 54 + 2 * N,
  tapL: 55 + 2 * N, tapR: 56 + 2 * N, tapX: 57 + 2 * N, tapY: 58 + 2 * N, tapZ: 59 + 2 * N,
} as const;
export const CHANNELS = 60 + 2 * N;

/**
 * The offline-only tap (`brain.ts`, ExtraGesture): where the button is from the sitting paw that
 * presses it (outward, forward, design cm), the button's size, how high the paw lifts on the way
 * and how far the press pushes the button's top down.
 */
export const TAP = { out: 1.0, fwd: 0.1, radius: 0.4, top: 0.16, press: 0.05, lift: 0.6 } as const;
const POSE_CHANNELS = CH.lidU;

/** Lid slant that makes a part-closed upper lid lie level on the tilted eyes (a frown otherwise). */
const LID_LEVEL = -0.14;
/** The thinnest pupil ("needle" in wary and startle): still 2.7 mm wide on a 7 cm cat. */
const PUPIL_MIN = 0.085;
const PUPIL_CALM = 0.11;
/** How often the playful mood's slow sway goes back and forth, per second (0.8 read as sped up on the Go). */
const PLAYFUL_SWAY_HZ = 0.3;

const enum Ev {
  None, Blink, SlowBlink, EarFlick, TailCurl, Glance, TailSwish, Nod, Wiggle, Twitch, Dream, HideGlance,
}

export function tuneBank(bank: SpringBank): void {
  const set = (i: number, n: number, f: number, z: number, lag = 0.04) => {
    for (let k = 0; k < n; k++) {
      bank.freq[i + k] = f;
      bank.zeta[i + k] = z;
      bank.lag[i + k] = lag;
    }
  };
  set(CH.hipX, 3, 2.0, 0.9);
  set(CH.s1, 3, 1.9, 0.85);
  set(CH.s2, 3, 2.0, 0.85);
  set(CH.s3, 3, 2.1, 0.85);
  set(CH.neck, 3, 2.4, 0.8);
  set(CH.head, 3, 2.6, 0.75);
  set(CH.earL, 6, 5.0, 0.42);
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    set(CH.tailP + i, 1, mix(2.4, 1.7, u), mix(0.62, 0.45, u));
    set(CH.tailY + i, 1, mix(2.4, 1.7, u), mix(0.62, 0.45, u));
  }
  set(CH.foot, 2, 2.4, 1);
  set(CH.waveL, 2, 2.6, 0.85);
  set(CH.waveX, 3, 3.2, 0.62);
  set(CH.pawPitch, 4, 3.6, 0.8);
  set(CH.tailSide, 1, 3.2, 1, 0.03);
  set(CH.lidU, 1, 7.5, 1, 0.02);
  set(CH.lidL, 1, 4, 1, 0.03);
  set(CH.slant, 1, 3, 1);
  set(CH.pupilW, 1, 2.6, 0.9);
  set(CH.gazeX, 2, 6, 0.85, 0.02);
  set(CH.eyeGlow, 1, 2.5, 1);
  set(CH.bodyGlow, 2, 1.6, 1, 0.05);
  set(CH.heart, 1, 1.8, 1, 0.05);
  set(CH.ember, 1, 2, 1, 0.05);
  set(CH.light, 1, 1.8, 1, 0.05);
  set(CH.rimPower, 1, 1.5, 1, 0.05);
  set(CH.lineCurve, 1, 3, 1, 0.05);
  set(CH.tintCurious, 4, 0.8, 1, 0.05);
  set(CH.pool, 1, 1.6, 1, 0.05);
  // the tap's paw: critically damped, so it never dips below the button's top
  set(CH.tapL, 2, 2.6, 1);
  set(CH.tapX, 3, 3.4, 1, 0.02);
}

const POSTURES: Posture[] = [SIT, HIDE, LIE, CROUCH, STRETCH];

export class Acting {
  private mood: Mood = "calm";
  private clock = 0;
  private breath = 0;
  private drift = 0;
  /**
   * The offline weather show's doze rhythm (`Ember.setShow`; null everywhere else): breathing and
   * the tail tip's drift both run once per this many seconds, awake or asleep, counted from when it
   * was set, and the sleeping cat has no dream moments, so a clip of one breath repeats exactly.
   */
  private showPeriodS: number | null = null;
  private showT = 0;
  private restT = 10;
  private lastRest = "idle";
  hasLook = false;
  /** Look target relative to the head, in the cat's frame, cm. */
  lookX = 0;
  lookY = 0;
  lookZ = 0;
  private ev: Ev = Ev.None;
  private evT = 0;
  private evDur = 0;
  private evSide = 1;
  private evA = 0;
  private evB = 0;
  private nextEvent: number;
  private T: Float64Array = new Float64Array(0);
  /** How far the tap's look at the button has taken over from the look target (0..1). */
  private tapLook = 0;

  constructor(private readonly random: () => number) {
    this.nextEvent = 1.6 + 1.6 * random();
  }

  setMood(mood: Mood): void {
    this.mood = mood;
  }

  /** The weather show's fixed doze rhythm (see `showPeriodS`); null goes back to the usual one. */
  setShowPeriod(seconds: number | null): void {
    this.showPeriodS = seconds !== null && seconds > 0 ? seconds : null;
    this.showT = 0;
  }

  // ── target helpers ──────────────────────────────────────────────────────────────────────
  private add(ch: number, v: number): void {
    this.T[ch] = this.T[ch]! + v;
  }
  private add3(ch: number, p: number, y: number, r: number): void {
    const T = this.T;
    T[ch] = T[ch]! + p;
    T[ch + 1] = T[ch + 1]! + y;
    T[ch + 2] = T[ch + 2]! + r;
  }
  /** Turns the whole upper body about the hips (as if the spine were one chain). */
  private rHips(p: number, y: number, r: number): void {
    this.add3(CH.s1, p, y, r);
    this.add3(CH.s2, p, y, r);
    this.add3(CH.s3, p, y, r);
    this.add3(CH.neck, p, y, r);
    this.add3(CH.head, p, y, r);
  }
  /** Turns chest, neck and head. */
  private rChest(p: number, y: number, r: number): void {
    this.add3(CH.s3, p, y, r);
    this.add3(CH.neck, p, y, r);
    this.add3(CH.head, p, y, r);
  }
  /** Turns the head (the neck follows part of the way, so it is a curve). */
  private rHead(p: number, y: number, r: number): void {
    this.add3(CH.neck, 0.4 * p, 0.42 * y, 0.3 * r);
    this.add3(CH.head, p, y, r);
  }
  /**
   * Both ears: forward tilt and outward flattening. An ear beside a wall only flattens as far as
   * there is room for it; what it cannot do outward it lays back instead.
   */
  private ears(fwd: number, out: number): void {
    const l = out > 0 ? this.earOut[0] * Math.tanh(out / Math.max(this.earOut[0], 1e-3)) : out;
    const r = out > 0 ? this.earOut[1] * Math.tanh(out / Math.max(this.earOut[1], 1e-3)) : out;
    this.add3(CH.earL, fwd - 0.5 * (out - l), 0, -l);
    this.add3(CH.earR, fwd - 0.5 * (out - r), 0, r);
  }
  /** How far each ear (left, right) may flatten outward, degrees. */
  private readonly earOut: [number, number] = [90, 90];
  /** How much of a sideways tail wave there is room for (0..1), and of a move backward. */
  private tailFree = 1;
  private backFree = 1;
  /** Raises the whole tail from its root (degrees spread over the first joints). */
  private tailLift(a: number): void {
    this.add(CH.tailP, 0.5 * a);
    this.add(CH.tailP + 1, 0.3 * a);
    this.add(CH.tailP + 2, 0.2 * a);
  }
  /** Curls the hooked end tighter (positive) or opens it. */
  private tailCurl(a: number): void {
    this.add(CH.tailY + N - 3, 0.25 * a);
    this.add(CH.tailY + N - 2, 0.35 * a);
    this.add(CH.tailY + N - 1, 0.4 * a);
    this.add(CH.tailP + N - 2, 0.2 * a);
    this.add(CH.tailP + N - 1, 0.3 * a);
  }
  /**
   * A sideways wave along the tail: `a` degrees per joint, `phase` radians at the root. The bends
   * alternate along the tail (more than a wavelength over its length), so it snakes where it is
   * instead of swinging wide.
   */
  private tailWave(a: number, phase: number, lag = 1.0, from = 0): void {
    for (let i = from; i < N; i++) this.add(CH.tailY + i, a * this.tailFree * Math.sin(phase - (i - from) * lag) * (0.5 + (0.5 * i) / N));
  }

  // ── idle events: one small deliberate thing at a time ───────────────────────────────────
  private startEvent(br: Brain): void {
    const random = this.random;
    const pick = random();
    const side = random() < 0.5 ? 1 : -1;
    const rest = br.resting;
    const busy = br.busy();
    let ev: Ev = Ev.Blink;
    let dur = 0.3;
    if (!busy && rest === "curl_sleep") {
      ev = Ev.Dream;
      dur = 0.7;
    } else if (!busy && rest === "hide") {
      ev = pick < 0.5 ? Ev.HideGlance : Ev.Blink;
      dur = ev === Ev.Blink ? 0.3 : 2.4;
    } else if (busy) {
      ev = pick < 0.75 ? Ev.Blink : Ev.EarFlick;
    } else if (this.mood === "sleepy") {
      ev = pick < 0.45 ? Ev.SlowBlink : pick < 0.7 ? Ev.Nod : pick < 0.85 ? Ev.EarFlick : Ev.TailCurl;
    } else if (this.mood === "playful") {
      // Owner, 2026-11-27, watching the playful idle on the Go: "Why is moving so much in idle? Almost
      // like it is sped up". Fewer wiggles and swishes; most idle moments are a blink, an ear or a glance.
      ev = pick < 0.1 ? Ev.Wiggle : pick < 0.25 ? Ev.TailSwish : pick < 0.45 ? Ev.EarFlick : pick < 0.62 ? Ev.Glance : pick < 0.88 ? Ev.Blink : Ev.TailCurl;
    } else if (this.mood === "wary") {
      ev = pick < 0.3 ? Ev.Twitch : pick < 0.55 ? Ev.Glance : pick < 0.75 ? Ev.EarFlick : pick < 0.95 ? Ev.Blink : Ev.TailSwish;
    } else {
      ev = pick < 0.3 ? Ev.Blink : pick < 0.5 ? Ev.SlowBlink : pick < 0.7 ? Ev.EarFlick : pick < 0.82 ? Ev.TailCurl : pick < 0.94 ? Ev.Glance : Ev.TailSwish;
    }
    switch (ev) {
      case Ev.SlowBlink: dur = 1.15; break;
      case Ev.EarFlick: dur = 0.6; break;
      case Ev.TailCurl: dur = 1.7; break;
      case Ev.Glance: dur = 1.3 + 0.7 * random(); break;
      case Ev.TailSwish: dur = 2.0; break;
      case Ev.Nod: dur = 2.2; break;
      case Ev.Wiggle: dur = 1.1; break;
      case Ev.Twitch: dur = 0.55; break;
      default: break;
    }
    if (ev === Ev.Glance && this.hasLook) {
      ev = Ev.Blink;
      dur = 0.3;
    }
    this.ev = ev;
    this.evT = 0;
    this.evDur = dur;
    this.evSide = side;
    this.evA = side * (0.55 + 0.35 * random());
    this.evB = (random() - 0.35) * 0.6;
    const quiet = this.mood === "playful" ? 2.6 : this.mood === "wary" ? 2.2 : rest === "curl_sleep" ? 5 : 3.2;
    this.nextEvent = this.clock + dur + quiet + 3.4 * random();
  }

  /** Advances timers by `dt` and writes every target and rate into the bank. */
  compose(bank: SpringBank, br: Brain, dt: number): void {
    const T = bank.target;
    this.T = T;
    T.fill(0);
    bank.rate.fill(1);
    const mood = this.mood;
    const rest = br.resting;
    const g: Gesture | null = br.gesture;
    const gt = br.gestureT;
    const hop = br.hopPhase;

    // timers
    this.clock += dt;
    const restKey = br.busy() ? "busy" : rest;
    if (restKey !== this.lastRest) {
      this.lastRest = restKey;
      this.restT = 0;
    }
    this.restT += dt;
    if (this.ev !== Ev.None) {
      this.evT += dt;
      if (this.evT >= this.evDur) this.ev = Ev.None;
    }
    // the weather show's doze has no dream moments (it must repeat exactly); the next moment comes
    // at least 1.5 s after it wakes
    if (this.showPeriodS !== null && rest === "curl_sleep" && !br.busy()) this.nextEvent = Math.max(this.nextEvent, this.clock + 1.5);
    if (this.ev === Ev.None && this.clock >= this.nextEvent && br.visible) this.startEvent(br);

    // posture weights (never more than one whole posture)
    const wst = sat(br.stretch.x);
    let ws = sat(br.sit.x) * (1 - wst);
    let wh = sat(br.hide.x) * (1 - wst);
    let wl = sat(br.lie.x) * (1 - wst);
    const down = ws + wh + wl;
    if (down > 1) {
      ws /= down;
      wh /= down;
      wl /= down;
    }
    const wc = sat(br.crouch.x) * (1 - Math.min(1, down)) * (1 - wst);
    const weights = [ws, wh, wl, wc, wst];
    const blend = (pick: (p: Posture) => number): number => {
      let v = pick(STAND);
      for (let i = 0; i < 5; i++) v += weights[i]! * (pick(POSTURES[i]!) - pick(STAND));
      return v;
    };
    T[CH.hipY] = blend((p) => p.hipY);
    T[CH.hipZ] = blend((p) => p.hipZ);
    // Room beside the walls and before the back panel (see Brain.room): beside a wall the resting
    // cat sits a touch away from it, the ear on that side lays back instead of out, the tail waves
    // less, and nothing pulls the rump back into the panel.
    {
      const k = br.k;
      const rm = br.room;
      const resting = Math.min(1, down);
      const leanL = clamp(0.26 * k - rm.left, 0, 0.16 * k);
      const leanR = clamp(0.26 * k - rm.right, 0, 0.16 * k);
      T[CH.hipX] = T[CH.hipX]! + ((leanR - leanL) / k) * resting;
      this.earOut[0] = Math.max(0, (rm.left + leanL - 0.1 * k) / (0.02 * k));
      this.earOut[1] = Math.max(0, (rm.right + leanR - 0.1 * k) / (0.02 * k));
      this.tailFree = mix(1, sat((rm.tail - 0.15 * k) / (0.9 * k)), resting);
      this.backFree = sat((rm.back - 0.05 * k) / (0.45 * k));
    }
    // settling down, the hips come under the body before the back tips up (and leave last on the
    // way up), so the rump never swings out behind
    const lead = ss(0, 0.55, Math.min(1, down)) - Math.min(1, down);
    if (down > 1e-6) T[CH.hipZ] = T[CH.hipZ]! + (lead * ((ws * SIT.hipZ + wh * HIDE.hipZ + wl * LIE.hipZ) / down - STAND.hipZ)) * (1 - wst);
    T[CH.s1] = blend((p) => p.p1);
    T[CH.s2] = blend((p) => p.p2);
    T[CH.s3] = blend((p) => p.p3);
    T[CH.neck] = blend((p) => p.pn);
    T[CH.head] = blend((p) => p.ph);
    T[CH.foot] = T[CH.foot + 1] = blend((p) => p.foot);
    // The tail between "down, wrapped round the haunch" and "carried": it rises before it uncurls
    // and wraps before it is laid down, so it never swings out wide on the way.
    const D = Math.min(1, down);
    const mixY = ss(0.12, 0.72, D);
    const mixP = ss(0.42, 1, D);
    const dsum = ws + wh + wl;
    const dn = dsum > 1e-6 ? 1 / dsum : 0;
    for (let i = 0; i < N; i++) {
      const restP = (ws * SIT.tailP[i]! + wh * HIDE.tailP[i]! + wl * LIE.tailP[i]!) * dn;
      const restY = (ws * SIT.tailY[i]! + wh * HIDE.tailY[i]! + wl * LIE.tailY[i]!) * dn;
      const upP = STAND.tailP[i]! + wc * (CROUCH.tailP[i]! - STAND.tailP[i]!) + wst * (STRETCH.tailP[i]! - STAND.tailP[i]!);
      const upY = STAND.tailY[i]! + wc * (CROUCH.tailY[i]! - STAND.tailY[i]!) + wst * (STRETCH.tailY[i]! - STAND.tailY[i]!);
      T[CH.tailP + i] = mix(upP, restP, mixP);
      T[CH.tailY + i] = mix(upY, restY, mixY);
    }
    T[CH.tailSide] = br.tailSide;
    // where a raised front paw goes, from where it stood (the amount is the gesture's). 1 Dec 2026:
    // nearer the cheek and further forward (was 1.2 out, 0.36 forward), so the raised forearm stands
    // in front of the chest's edge: held out wide, a see-through gap opened between them (the owner
    // saw it as a tear under the raised arm)
    T[CH.waveX] = 0.85;
    T[CH.waveY] = 3.35;
    T[CH.waveZ] = 0.62;
    const upright = ws;
    const standing = 1 - Math.min(1, down);
    const asleep = wl;
    const hiding = wh;
    const awake = 1 - asleep;
    const walk = br.walkAmt.x;

    const breathHz = asleep > 0.5 ? 0.15 : mood === "sleepy" ? 0.18 : mood === "wary" ? 0.3 : mood === "playful" ? 0.26 : 0.24;
    if (this.showPeriodS !== null) {
      // one rhythm, a pure function of the time since it was set: it repeats exactly
      this.showT += dt;
      this.breath = this.drift = TAU * ((this.showT / this.showPeriodS) % 1);
    } else {
      this.breath += dt * TAU * breathHz;
      this.drift += dt * TAU * (mood === "sleepy" ? 0.07 : 0.11);
    }
    const breath = Math.sin(this.breath);
    const breathDepth = mix(1, 1.9, asleep) * (mood === "sleepy" ? 1.3 : 1);

    // face and glow values, composed locally then written once
    let lidU = 0.15, lidL = 0, slant = LID_LEVEL, pupilW = PUPIL_CALM;
    let gazeX = 0, gazeY = 0;
    let eyeGlow = 1, bodyGlow = 1, haloGlow = 1, heart = 1, ember = 1, light = 1, rimPower = 2.9, lineCurve = 1, pool = 1;
    let tintCurious = 0, tintPlayful = 0, tintSleepy = 0, tintWary = 0;

    // ── always: breathing, a slow drift of the tail tip ──
    const still = mix(1, 0.3, Math.max(asleep, hiding));
    this.add3(CH.s3, -0.95 * breath * breathDepth, 0, 0);
    this.add3(CH.s2, -0.45 * breath * breathDepth, 0, 0);
    this.add3(CH.head, 0.5 * Math.sin(this.breath - 0.7) * breathDepth, 0, 0);
    this.add(CH.hipY, 0.012 * breath * breathDepth);
    this.add(CH.tailY + N - 1, 3.4 * Math.sin(this.drift - 0.8) * still);
    this.add(CH.tailY + N - 2, 2.2 * Math.sin(this.drift) * still);
    this.add(CH.tailY, 1.2 * Math.sin((this.showPeriodS !== null ? this.drift : this.drift * 0.5) + 1) * still);
    heart *= 1 + 0.16 * breath * breathDepth;

    // ── resting postures: small asymmetries, eyes, glow ──
    if (upright > 0) {
      // a slightly asymmetric sit
      this.rHead(0, 0, -2.5 * upright);
      this.add(CH.hipX, 0.06 * upright);
      this.add3(CH.s1, 0, 0, -0.8 * upright);
    }
    if (asleep > 0) {
      // curled to the tail side: spine in a C, head turned down onto the paws
      const side = br.tailSide;
      this.add3(CH.s1, 0, -16 * asleep * side, 0);
      this.add3(CH.s2, 0, -4 * asleep * side, 0);
      this.add3(CH.s3, 0, 14 * asleep * side, 0);
      this.add3(CH.neck, 0, 30 * asleep * side, 0);
      this.add3(CH.head, 0, 46 * asleep * side, -12 * asleep * side);
      this.add(CH.hipX, -0.12 * asleep * side);
      this.add3(CH.earL, -6 * asleep, 0, -14 * asleep);
      this.add3(CH.earR, -6 * asleep, 0, 18 * asleep);
      const deep = ss(0.5, 1, asleep);
      lidU = mix(lidU, 1, ss(0.35, 0.9, asleep));
      bodyGlow *= mix(1, 0.62, deep);
      haloGlow *= mix(1, 0.55, deep) * (1 + 0.25 * breath * deep);
      light *= mix(1, 0.5, deep) * (1 + 0.18 * breath * deep);
      pool *= mix(1, 0.7, deep) * (1 + 0.2 * breath * deep);
      heart *= mix(1, 1.25, deep) * (1 + 0.3 * breath * deep);
      eyeGlow *= mix(1, 0.75, deep);
      ember *= mix(1, 0.7, deep);
    }
    if (hiding > 0) {
      this.ears(-36 * hiding, 24 * hiding);
      const fade = ss(0.35, 1, hiding) * (br.resting === "hide" && !br.busy() ? ss(0.2, 1.4, this.restT) : 0.5);
      bodyGlow *= mix(1, 0.36, fade);
      haloGlow *= mix(1, 0.16, fade);
      light *= mix(1, 0.24, fade);
      pool *= mix(1, 0.3, fade);
      heart *= mix(1, 0.14, fade);
      ember *= mix(1, 0.32, fade);
      eyeGlow *= mix(1, 0.74, fade);
      lidU = mix(lidU, 0.36, hiding);
      lidL = mix(lidL, 0.1, hiding);
      pupilW = mix(pupilW, 0.15, hiding);
      gazeY += 0.45 * hiding;
    }

    // ── walking: head carried level, ears forward, tail up as a balance ──
    if (walk > 0.01) {
      this.add(CH.hipY, -0.1 * walk * standing);
      this.ears(5 * walk, -2 * walk);
      this.rHead(-2 * walk, 0, 0);
      pupilW = mix(pupilW, pupilW + 0.02, walk);
    }
    // the head leads a turn, the tail swings wide of it
    const turn = soft(br.body.yawRate * 14, 26) * standing;
    this.rHead(0, turn, -0.2 * turn);
    this.add3(CH.s3, 0, 0.35 * turn, 0);
    this.add3(CH.s1, 0, -0.3 * turn, 0);
    for (let i = 0; i < N; i++) this.add(CH.tailY + i, -0.14 * turn * (0.4 + i / N));

    // ── mood ──
    const moodAmt = awake * (1 - 0.6 * hiding);
    if (mood === "curious") {
      this.rHips(4 * moodAmt * upright, 0, 0);
      this.rHead(-7 * moodAmt, 0, -6 * moodAmt);
      this.ears(10 * moodAmt, -4 * moodAmt);
      this.tailLift(8 * moodAmt);
      this.tailCurl(26 * moodAmt);
      lidU = Math.min(lidU, mix(lidU, 0, moodAmt));
      pupilW = mix(pupilW, 0.16, moodAmt);
      bodyGlow *= 1.12;
      haloGlow *= 1.15;
      eyeGlow *= 1.06;
      tintCurious = 1;
    } else if (mood === "playful") {
      // The playful sway used to rock the whole cat at 0.8 times a second without a pause, which
      // read as sped up on the Go. It is now a slow sway (once in about 3.3 s), mostly in the tail.
      const swayPhase = this.clock * TAU * PLAYFUL_SWAY_HZ;
      const sw = Math.sin(swayPhase);
      this.rChest(6 * moodAmt * upright, 0, 0);
      this.add3(CH.s1, -3 * moodAmt * upright, 1.6 * Math.sin(swayPhase + 0.4) * moodAmt * this.tailFree, 0);
      this.rHead(-6 * moodAmt, 0, 1.2 * sw * moodAmt);
      this.ears(7 * moodAmt, -3 * moodAmt);
      this.tailLift(6 * moodAmt);
      this.tailWave(6.5 * moodAmt, swayPhase, 1.0, 3);
      lidU = mix(lidU, 0.04, moodAmt);
      lidL = mix(lidL, 0.2, moodAmt);
      pupilW = mix(pupilW, 0.2, moodAmt);
      bodyGlow *= 1.22;
      haloGlow *= 1.3;
      light *= 1.12;
      pool *= 1.15;
      ember *= 1.25 + 0.2 * sw;
      tintPlayful = 1;
    } else if (mood === "sleepy") {
      this.add(CH.hipY, -0.06 * moodAmt * upright);
      this.rChest(5 * moodAmt * upright, 0, 0);
      this.rHead(11 * moodAmt, 0, 5 * moodAmt);
      this.ears(-6 * moodAmt, 12 * moodAmt);
      this.tailLift(-6 * moodAmt);
      this.tailCurl(-12 * moodAmt);
      lidU = Math.max(lidU, mix(lidU, 0.56, moodAmt));
      slant -= 0.1;
      bodyGlow *= 0.68;
      haloGlow *= 0.6;
      light *= 0.7;
      pool *= 0.75;
      eyeGlow *= 0.88;
      tintSleepy = 1;
      for (let i = 0; i < POSE_CHANNELS; i++) bank.rate[i] = bank.rate[i]! * 0.85;
    } else if (mood === "wary") {
      this.add(CH.hipZ, -0.22 * moodAmt * this.backFree);
      this.add(CH.hipY, -0.1 * moodAmt * standing);
      this.rChest(7 * moodAmt * upright, 0, 0);
      this.rHead(4 * moodAmt, -9 * moodAmt, 0);
      this.ears(-26 * moodAmt, 30 * moodAmt);
      this.tailLift(-8 * moodAmt);
      this.tailCurl(18 * moodAmt);
      lidU = Math.max(lidU, mix(lidU, 0.3, moodAmt));
      lidL = Math.max(lidL, 0.1 * moodAmt);
      slant += 0.44 * moodAmt;
      pupilW = mix(pupilW, PUPIL_MIN, moodAmt);
      gazeX += 0.35 * moodAmt;
      bodyGlow *= 0.78;
      haloGlow *= 0.7;
      light *= 0.8;
      pool *= 0.8;
      rimPower += 0.7;
      tintWary = 1;
    }

    // ── idle events ──
    let blink = 0;
    if (this.ev !== Ev.None) {
      const u = this.evT;
      const s = this.evSide;
      switch (this.ev) {
        case Ev.Blink:
          blink = env(u, 0, 0.07, 0.12, 0.26);
          break;
        case Ev.SlowBlink: {
          const k = env(u, 0, 0.32, 0.55, 1.05);
          blink = k;
          this.rHead(2 * k, 0, 0);
          this.ears(-2 * k, 4 * k);
          break;
        }
        case Ev.EarFlick: {
          const k = env(u, 0, 0.05, 0.09, 0.2);
          this.add3(s > 0 ? CH.earL : CH.earR, -8 * k, 0, -21 * k * s);
          break;
        }
        case Ev.TailCurl: {
          const k = env(u, 0, 0.45, 0.8, 1.6);
          this.tailCurl(34 * k);
          ember *= 1 + 0.25 * k;
          break;
        }
        case Ev.Glance: {
          const k = env(u, 0, 0.12, this.evDur - 0.35, this.evDur - 0.1);
          gazeX += this.evA * k;
          gazeY += this.evB * k;
          this.rHead(-3 * this.evB * k, 7 * this.evA * env(u, 0.12, 0.6, this.evDur - 0.45, this.evDur), 0);
          break;
        }
        case Ev.TailSwish: {
          const k = env(u, 0, 0.6, 0.9, 1.9);
          // (opening the tail swings it out: only as far as there is room beside it)
          const f = s < 0 ? 1 : this.tailFree;
          this.add(CH.tailY + 1, -7 * k * s * f);
          this.add(CH.tailY + 2, -8 * k * s * f);
          this.add(CH.tailY + 3, -6 * k * s * f);
          break;
        }
        case Ev.Nod: {
          const k = ss(0, 1.4, u) * (1 - ss(1.45, 1.6, u));
          this.rHead(14 * k - 4 * env(u, 1.5, 1.62, 1.7, 2.1), 0, 2 * k);
          blink = 0.5 * k;
          break;
        }
        case Ev.Wiggle: {
          const k = env(u, 0, 0.2, 0.8, 1.1);
          this.add3(CH.s1, 0, 5 * Math.sin(u * TAU * 3.2) * k * this.tailFree, 0);
          this.tailWave(5 * k, u * TAU * 3.2 - 0.6, 1.1, 2);
          this.add(CH.hipY, -0.04 * k);
          break;
        }
        case Ev.Twitch: {
          const k = env(u, 0, 0.05, 0.3, 0.5);
          this.add(CH.tailY + N - 1, 12 * Math.sin(u * TAU * 6) * k);
          this.add(CH.tailY + N - 2, 6 * Math.sin(u * TAU * 6 - 0.8) * k);
          break;
        }
        case Ev.Dream: {
          const k = env(u, 0, 0.06, 0.12, 0.3);
          this.add3(s > 0 ? CH.earL : CH.earR, -6 * k, 0, -14 * k * s);
          this.add(CH.tailY + N - 1, 9 * env(u, 0.1, 0.2, 0.28, 0.6));
          break;
        }
        case Ev.HideGlance:
          gazeX += 0.8 * s * env(u, 0, 0.3, 1.6, 2.2);
          break;
        default:
          break;
      }
    }

    // ── gestures ──
    const gs = br.gestureSide;
    const amp = hiding > 0.5 ? 0.6 : 1;
    if (g !== null) {
      const a = amp;
      switch (g) {
        case "look_around": {
          const L = env(gt, 0.12, 0.62, 1.2, 1.7);
          const R = env(gt, 1.5, 2.0, 2.45, 2.95);
          const d = (L - R) * a;
          this.rHead(-6 * (L + R) * a + 4 * env(gt, 1.2, 1.55, 1.6, 2.0) * a, 40 * d, -3 * d);
          this.add3(CH.s3, 0, 11 * d, 0);
          this.add3(CH.s2, 0, 5 * d, 0);
          this.add3(CH.s1, 0, 2 * d, 0);
          this.add3(CH.earL, 6 * L * a, 12 * d, 0);
          this.add3(CH.earR, 6 * R * a, 12 * d, 0);
          this.add(CH.tailY + 1, -5 * d);
          gazeX += 1.3 * (env(gt, 0, 0.25, 1.1, 1.42) - env(gt, 1.35, 1.6, 2.35, 2.7));
          gazeY += 0.25 * (L + R);
          lidU = mix(lidU, 0.04, (L + R) * 0.8);
          break;
        }
        case "acknowledge": {
          const dip = env(gt, 0, 0.08, 0.1, 0.24);
          const up = env(gt, 0.14, 0.36, 1.25, 1.7) * a;
          this.add(CH.hipY, -0.03 * dip);
          this.rChest(3 * dip - 4 * up, 0, 0);
          this.rHead(5 * dip - 7 * up, 0, 9 * up * gs);
          this.ears(-6 * dip + 15 * up, -7 * up);
          this.tailCurl(24 * up);
          const pulse = env(gt, 0.15, 0.36, 0.6, 1.3);
          lidU = mix(lidU, 0, up);
          pupilW = mix(pupilW, pupilW + 0.05, up);
          eyeGlow *= 1 + 0.22 * pulse;
          heart *= 1 + 0.7 * pulse;
          ember *= 1 + 0.5 * pulse;
          haloGlow *= 1 + 0.25 * pulse;
          pool *= 1 + 0.3 * pulse;
          blink = Math.max(blink, env(gt, 0.8, 1.04, 1.2, 1.52));
          break;
        }
        case "paw_wave": {
          const dip = env(gt, 0, 0.1, 0.12, 0.3);
          const up = env(gt, 0.12, 0.5, 1.95, 2.4) * a;
          const wav = env(gt, 0.5, 0.68, 1.78, 1.98) * a;
          const s = Math.sin((gt - 0.55) * TAU * 2.3);
          // lean onto the other foreleg, raise this one beside the cheek, rock it three times
          this.add(CH.hipX, -0.1 * up * gs);
          this.add(CH.hipY, -0.03 * dip);
          this.rChest(0, 5 * up * gs, 3 * up * gs);
          this.rHead(-3 * up, 2 * up * gs, -8 * up * gs + 2.5 * s * wav);
          T[gs > 0 ? CH.waveL : CH.waveR] = up;
          this.add(CH.waveX, 0.26 * s * wav);
          this.add(CH.waveY, 0.1 * Math.abs(s) * wav);
          this.add(CH.pawPitch + (gs > 0 ? 0 : 1), (-78 + 10 * s * wav) * up);
          this.ears(7 * up, -2 * up);
          this.tailCurl(14 * up + 10 * Math.sin((gt - 0.5) * TAU * 2.3 + 0.7) * wav);
          lidL = Math.max(lidL, 0.24 * up);
          lidU = mix(lidU, 0.05, up);
          ember *= 1 + 0.3 * up;
          break;
        }
        case "tap": {
          // Look down at the button beside the paw, lift the paw over to it, press, hold, put the
          // paw back where it sat, look up. Offsets are from the sitting paw, outward positive.
          const L = env(gt, 0.05, 0.6, 2.45, 3.2) * a;
          const reach = ss(0.6, 1.4, gt) * (1 - ss(2.2, 2.95, gt));
          const up1 = ss(0.6, 0.95, gt) * (1 - ss(1.0, 1.5, gt));
          const up2 = ss(2.12, 2.42, gt) * (1 - ss(2.5, 2.95, gt));
          const on = ss(1.0, 1.5, gt) * (1 - ss(2.12, 2.4, gt));
          const press = env(gt, 1.5, 1.62, 1.98, 2.12);
          T[gs > 0 ? CH.tapL : CH.tapR] = 1;
          T[CH.tapX] = TAP.out * reach;
          T[CH.tapY] = TAP.lift * up1 + 0.35 * up2 + TAP.top * on - TAP.press * press;
          T[CH.tapZ] = TAP.fwd * reach;
          this.add(CH.pawPitch + (gs > 0 ? 0 : 1), 22 * up1 + 14 * up2);
          // the shoulders lean out over the button, the chest turned and tipped toward it
          this.add(CH.hipX, 0.08 * gs * reach);
          this.add(CH.hipY, -0.02 * L - 0.025 * press);
          this.rChest(7 * L + 2 * press, 7 * gs * L, -4 * gs * L);
          this.rHead(24 * L + 3 * press, 16 * gs * L, -5 * gs * L);
          this.ears(9 * L, -2 * L);
          this.tailCurl(8 * L + 10 * press);
          gazeX += 0.5 * gs * L;
          gazeY -= 0.75 * L;
          lidU = mix(lidU, 0.2, L);
          pupilW = mix(pupilW, pupilW + 0.03, press);
          ember *= 1 + 0.25 * press;
          heart *= 1 + 0.35 * press;
          this.tapLook = L;
          break;
        }
        case "lean_in": {
          const back = env(gt, 0, 0.1, 0.12, 0.3);
          const L = env(gt, 0.15, 0.62, 1.6, 2.25) * a;
          // the whole cat tips toward the viewer from its hips; the face stays up
          this.add(CH.hipZ, -0.08 * back + 0.3 * L);
          this.add(CH.hipY, 0.08 * L);
          this.rHips(-3 * back + 13 * L, 0, 0);
          this.rChest(5 * L, 0, 0);
          this.rHead(-19 * L, 0, -5 * L * gs);
          this.ears(16 * L, -5 * L);
          this.tailLift(10 * L);
          this.tailCurl(-12 * L);
          lidU = mix(lidU, 0, L);
          pupilW = mix(pupilW, pupilW + 0.08, L);
          eyeGlow *= 1 + 0.12 * L;
          heart *= 1 + 0.35 * L;
          break;
        }
        case "head_tilt": {
          const pre = env(gt, 0, 0.08, 0.1, 0.24);
          const tl = env(gt, 0.14, 0.42, 1.2, 1.65) * a;
          const sd = -gs;
          this.rHead(-2 * tl, 5 * tl * sd, (-4 * pre + 24 * tl) * sd);
          this.add3(CH.s3, 0, 0, -4 * tl * sd);
          this.add3(sd > 0 ? CH.earR : CH.earL, 0, 0, 14 * tl * sd);
          this.add3(sd > 0 ? CH.earL : CH.earR, 8 * tl, 0, 5 * tl * sd);
          this.tailCurl(-18 * tl);
          lidU = mix(lidU, 0.03, tl);
          pupilW = mix(pupilW, pupilW + 0.035, tl);
          break;
        }
        case "startle": {
          const pop = env(gt, 0, 0.07, 0.2, 0.5) * a;
          const crouch = env(gt, 0.3, 0.55, 0.8, 1.25) * a;
          const flat = env(gt, 0, 0.06, 0.6, 1.2) * a;
          const brist = env(gt, 0, 0.1, 0.5, 1.1) * a;
          // a jolt up and back on stiff legs, then low
          this.add(CH.hipY, 0.5 * pop - 0.1 * crouch);
          this.add(CH.hipZ, (-0.3 * pop - 0.1 * crouch) * this.backFree);
          this.rHips(-9 * pop * this.backFree + 4 * crouch, 0, 0);
          this.rHead(-7 * pop + 6 * crouch, 0, 0);
          this.ears(-38 * flat, 28 * flat);
          // (wide eyes: a blink that happens to fall now waits)
          blink *= 1 - flat;
          // tail straight up and stiff, the hook opened out
          this.tailLift(46 * brist);
          this.add(CH.tailP + 3, 16 * brist);
          this.add(CH.tailP + 4, 14 * brist);
          this.tailCurl(-46 * brist);
          this.add(CH.tailY + N - 1, 6 * Math.sin(gt * TAU * 9) * pop);
          lidU = mix(lidU, 0, flat);
          lidL = mix(lidL, 0, flat);
          slant = mix(slant, LID_LEVEL, flat);
          pupilW = mix(pupilW, PUPIL_MIN, pop);
          pupilW = mix(pupilW, 0.17, crouch);
          bodyGlow *= 1 + 0.5 * pop;
          haloGlow *= 1 + 0.9 * pop;
          light *= 1 + 0.3 * pop;
          pool *= 1 + 0.6 * pop;
          eyeGlow *= 1 + 0.3 * pop;
          heart *= 1 + 1.2 * pop;
          if (gt < 0.3) for (const c of [CH.hipY, CH.hipZ, CH.s1, CH.s2, CH.s3, CH.neck, CH.head]) bank.rate[c] = 1.8;
          break;
        }
        case "stretch": {
          const S = br.stretchEnvelope() * a;
          const d = br.gestureDur;
          const shake = Math.sin((gt - (d - 0.75)) * TAU * 6) * env(gt, d - 0.8, d - 0.68, d - 0.4, d - 0.2) * a;
          this.ears(-16 * S, 8 * S);
          this.add3(CH.earL, 0, 0, -12 * shake);
          this.add3(CH.earR, 0, 0, -12 * shake);
          this.add3(CH.s3, 0.6 * Math.sin(gt * TAU * 7) * env(gt, 1.3, 1.5, 1.9, 2.1), 0, 0);
          this.add(CH.pawPitch, -8 * S);
          this.add(CH.pawPitch + 1, -8 * S);
          blink = Math.max(blink, env(gt, 0.5, 0.9, d - 1.4, d - 1.0));
          heart *= 1 + 0.3 * S;
          break;
        }
        case "wake": {
          const k = env(gt, 0.12, 0.17, 0.22, 0.35);
          this.add3(CH.earL, -8 * k, 0, -24 * k);
          const rise = env(gt, 0.5, 0.9, 1.1, 1.7) * a;
          this.add(CH.hipY, 0.05 * rise);
          this.rChest(-6 * rise, 0, 0);
          this.rHead(-9 * rise, 0, 0);
          this.tailLift(10 * rise);
          const shiver = Math.sin(gt * TAU * 7) * env(gt, 0.05, 0.15, 0.4, 0.6);
          this.add3(CH.s1, 0, 3 * shiver, 0);
          this.rHead(0, -2 * shiver, 0);
          lidU = Math.max(lidU, 0.5 * (1 - ss(1.0, 2.0, gt)));
          break;
        }
        case "peek": {
          const dart = 0.85 * (env(gt, 0.3, 0.38, 0.72, 0.8) - env(gt, 0.85, 0.93, 1.3, 1.4));
          const early = env(gt, 0.1, 0.5, 1.4, 2.0) * a;
          gazeX += dart;
          this.rHead(-4 * early, 8 * dart, 6 * early * -gs);
          this.rChest(-3 * early, 0, 0);
          this.ears(8 * early, -3 * early);
          lidU = mix(lidU, 0, early);
          pupilW = mix(pupilW, 0.16, early);
          break;
        }
        case "float": {
          const F = br.floatEnvelope();
          // weightless: the body tips back a little, the legs hang, the tail drifts up
          this.rHips(-6 * F, 0, 2.5 * Math.sin(gt * TAU * 0.45) * F);
          this.rHead(4 * F, 0, 0);
          this.ears(6 * F, -4 * F);
          this.tailLift(12 * F);
          this.tailWave(7 * F, gt * TAU * 0.5, 1.0, 2);
          this.add(CH.foot, -8 * F);
          this.add(CH.foot + 1, -8 * F);
          for (let i = 0; i < 4; i++) this.add(CH.pawPitch + i, 26 * F);
          lidU = mix(lidU, 0.05, F);
          pupilW = mix(pupilW, pupilW + 0.04, F);
          bodyGlow *= 1 + 0.2 * F;
          haloGlow *= 1 + 0.6 * F;
          heart *= 1 + 0.6 * F;
          ember *= 1 + 0.4 * F;
          pool *= 1 + 0.5 * F;
          break;
        }
        default:
          break;
      }
    }

    // ── hops: gather with a wiggle, spring, arc, land ──
    if (hop === "gather") {
      const t = br.hopT;
      const hold = env(t, 0.2, 0.34, 0.66, 0.8);
      const wig = Math.sin(t * TAU * 5.2) * hold;
      this.add3(CH.s1, 0, 7 * wig, 0);
      this.add3(CH.s2, 0, 3 * wig, 0);
      this.tailWave(8 * hold, t * TAU * 5.2 - 1.2, 1.1, 1);
      this.rHead(-8 * ss(0, 0.3, t), 0, 0);
      this.ears(14, -4);
      lidU = 0.02;
      pupilW = 0.2;
      for (const c of [CH.s1, CH.s2, CH.s3, CH.neck, CH.hipY, CH.hipZ, CH.foot, CH.foot + 1]) bank.rate[c] = 2.2;
    } else if (hop === "air" || hop === "peek") {
      const u = br.hopU;
      const air = hop === "air" ? 1 : 0.4;
      this.ears(-22 * air * Math.sin(Math.PI * sat(u)), 10 * air);
      // tail streams behind and up, forelegs reach, hind legs trail
      // the tail streams out behind (going out: once the body is under way; coming in: until it is through)
      const stream = air * (br.hopDir === "in" ? 1 : ss(0.12, 0.5, u) * (1 - ss(0.75, 1, u)));
      this.tailLift(-56 * stream);
      this.tailCurl(-44 * stream);
      this.add(CH.pawPitch, -30 * air * (1 - ss(0.5, 0.9, u)));
      this.add(CH.pawPitch + 1, -30 * air * (1 - ss(0.5, 0.9, u)));
      this.add(CH.pawPitch + 2, 40 * air * (1 - ss(0.6, 0.95, u)));
      this.add(CH.pawPitch + 3, 40 * air * (1 - ss(0.6, 0.95, u)));
      this.add(CH.foot, -16 * air);
      this.add(CH.foot + 1, -16 * air);
      lidU = 0.02;
      pupilW = 0.19;
      haloGlow *= 1 + 0.35 * air;
      ember *= 1 + 0.4 * air;
      if (hop === "peek") {
        this.rHead(-6, 0, 7 * (br.hopSide === "left" ? -1 : 1));
        this.ears(12, -4);
      }
    } else if (hop === "land") {
      const t = br.hopT;
      const k = env(t, 0, 0.06, 0.12, 0.4);
      if (br.hopDir === "in") {
        const stream = 1 - ss(0.1, 0.4, t);
        this.tailLift(-56 * stream);
        this.tailCurl(-44 * stream);
      }
      this.rHead(9 * k, 0, 0);
      this.ears(-14 * k, 10 * k);
      this.tailLift(20 * k);
      lidU = mix(lidU, 0.3, k);
    }

    // just in through a wall: the tail trails straight out behind until it has drawn clear of it
    const through = br.tailThrough(5.6) * standing * (hop === "air" || hop === "land" ? 0 : 1);
    if (through > 0) {
      this.tailLift(-56 * through);
      this.tailCurl(-44 * through);
    }

    // ── look target: eyes first, then head, then chest ──
    let yawD = 0;
    let pitchD = 0;
    const peek = br.peekLook;
    if ((this.hasLook || peek > 0) && asleep < 0.5) {
      let dx = this.lookX, dy = this.lookY, dz = this.lookZ;
      if (peek > 0) {
        // peeking: look at the viewer (straight out of the glass from where the head is)
        const c = Math.cos(br.body.heading), s = Math.sin(br.body.heading);
        const vx = -30 * s, vz = 30 * c;
        dx = this.hasLook ? mix(dx, vx, peek) : vx;
        dy = this.hasLook ? mix(dy, 0, peek) : 0;
        dz = this.hasLook ? mix(dz, vz, peek) : vz;
      }
      const horiz = Math.hypot(dx, dz);
      const dist = Math.hypot(horiz, dy) + 1e-6;
      const yawRaw = (Math.atan2(dx, dz) * 180) / Math.PI;
      const pitchRaw = (Math.atan2(dy, horiz) * 180) / Math.PI;
      // behind the cat the turn fades out instead of flipping side; straight up has no yaw
      const fade = (1 - ss(105, 175, Math.abs(yawRaw))) * ss(0.05, 0.3, horiz / dist);
      const w = this.hasLook ? 1 : peek;
      yawD = clamp(yawRaw, -75, 75) * fade * w;
      pitchD = clamp(pitchRaw, -35, 50) * w;
      const share = (1 - 0.75 * hiding) * (g === "look_around" ? 0.3 : g === "tap" ? 1 - 0.85 * this.tapLook : 1);
      this.add3(CH.head, -0.44 * pitchD * share, 0.62 * yawD * share, 0);
      this.add3(CH.neck, -0.2 * pitchD * share, 0.32 * yawD * share, 0);
      this.add3(CH.s3, -0.06 * pitchD * share, 0.13 * yawD * share, 0);
      this.add3(CH.s2, 0, 0.05 * yawD * share, 0);
      const turned = bank.x[CH.head + 1]!;
      const eyes = g === "tap" ? 1 - 0.85 * this.tapLook : 1;
      gazeX += clamp((yawD - turned) / 26, -1, 1) * eyes;
      gazeY += clamp(pitchD / 40, -0.8, 1) * eyes;
    }

    // ── follow-through: loose parts drag behind the body's and head's motion ──
    const v = bank.v;
    const vy = v[CH.hipY]!;
    const vz = v[CH.hipZ]!;
    const vx = v[CH.hipX]!;
    const wYawBody = v[CH.s1 + 1]! + v[CH.s3 + 1]!;
    const wPitchHead = v[CH.head]!;
    const wYawHead = v[CH.head + 1]!;
    const wRollHead = v[CH.head + 2]!;
    const earPitch = soft(-0.04 * wPitchHead - 2.2 * vy, 22);
    const earYaw = soft(-0.045 * wYawHead, 14);
    const earRoll = soft(-0.06 * wRollHead, 12);
    this.add3(CH.earL, earPitch, earYaw, earRoll);
    this.add3(CH.earR, earPitch, earYaw, earRoll);
    for (let j = 0; j < N; j++) {
      const gain = 0.35 + 0.1 * j;
      this.add(CH.tailP + j, soft((-0.9 * vy + 0.3 * vz) * gain, 9));
      this.add(CH.tailY + j, soft((-0.04 * wYawBody + 1.0 * vx) * gain, 9));
    }

    // ── face and glow targets ──
    lidU = Math.max(lidU, blink);
    T[CH.lidU] = sat(lidU);
    T[CH.lidL] = clamp(lidL + 0.12 * blink, 0, 0.4);
    T[CH.slant] = slant;
    T[CH.pupilW] = clamp(pupilW, PUPIL_MIN, 0.24);
    T[CH.gazeX] = clamp(gazeX, -1, 1);
    T[CH.gazeY] = clamp(gazeY, -1, 1);
    T[CH.eyeGlow] = eyeGlow;
    T[CH.bodyGlow] = bodyGlow;
    T[CH.haloGlow] = haloGlow;
    T[CH.heart] = heart;
    T[CH.ember] = ember;
    T[CH.light] = light;
    T[CH.rimPower] = rimPower;
    T[CH.lineCurve] = lineCurve;
    T[CH.tintCurious] = tintCurious;
    T[CH.tintPlayful] = tintPlayful;
    T[CH.tintSleepy] = tintSleepy;
    T[CH.tintWary] = tintWary;
    T[CH.pool] = pool;
  }
}
