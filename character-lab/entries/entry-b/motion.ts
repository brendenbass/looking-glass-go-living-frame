/**
 * What the cat wants to do: the state machine (resting state, gesture, mood, look target, idle
 * events) and the pose targets it writes into the spring bank every update. Nothing here moves a
 * bone: targets go through `SpringBank`, so any action can interrupt any other without a pop.
 *
 * Rotations are degrees: x = pitch (+ nods forward), y = yaw (+ turns to the cat's left),
 * z = roll (+ tips the top toward the cat's right). Translations are design centimetres.
 */
import type { Action, Mood } from "../../src/api";
import type { SpringBank } from "./springs";

export const BONE = {
  root: 0, body1: 1, body2: 2, head: 3, earL: 4, earR: 5, pawL: 6, pawR: 7,
  tail1: 8, tail2: 9, tail3: 10, tail4: 11, tail5: 12, tail6: 13, wisp1: 14, wisp2: 15,
} as const;
/** Bone names in channel order (must match `BONES` in design.ts). */
export const BONE_ORDER = [
  "root", "body_1", "body_2", "head", "ear_l", "ear_r", "paw_l", "paw_r",
  "tail_1", "tail_2", "tail_3", "tail_4", "tail_5", "tail_6", "wisp_1", "wisp_2",
] as const;
export const BONE_COUNT = BONE_ORDER.length;
const AUX0 = BONE_COUNT * 6;
export const AUX = {
  lidU: AUX0, lidL: AUX0 + 1, slant: AUX0 + 2, pupilW: AUX0 + 3, gazeX: AUX0 + 4, gazeY: AUX0 + 5,
  eyeGlow: AUX0 + 6, bodyGlow: AUX0 + 7, haloGlow: AUX0 + 8, heart: AUX0 + 9, ember: AUX0 + 10,
  light: AUX0 + 11, rimPower: AUX0 + 12, lineCurve: AUX0 + 13,
  tintCurious: AUX0 + 14, tintPlayful: AUX0 + 15, tintSleepy: AUX0 + 16, tintWary: AUX0 + 17,
} as const;
export const CHANNELS = AUX0 + 18;

/** Durations of one-shots and transitions, seconds. */
export const DURATION: Readonly<Partial<Record<Action, number>>> = {
  look_around: 3.2,
  acknowledge: 1.8,
  paw_wave: 2.5,
  lean_in: 2.4,
  head_tilt: 1.8,
  startle: 1.3,
  stretch: 3.2,
  wake: 2.4,
  peek: 2.6,
};

/**
 * Lid slant that makes a part-closed upper lid lie level on the face. The eyes are tilted 8° (outer
 * corner up); a lid line that followed that tilt would drop toward the nose and read as a frown.
 */
const LID_LEVEL = -0.14;
/** Lead-in before a one-shot that was started while asleep. */
const WAKE_LEAD = 0.6;
const TAU = Math.PI * 2;

const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a: number, b: number, x: number) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Rises over a..b, holds, falls over c..d. */
const env = (t: number, a: number, b: number, c: number, d: number) => ss(a, b, t) * (1 - ss(c, d, t));
const mix = (a: number, b: number, w: number) => a + (b - a) * w;
/** Soft limit: linear near zero, never beyond ±lim. */
const soft = (x: number, lim: number) => x / (1 + Math.abs(x) / lim);
const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);

type Rest = "idle" | "curl_sleep" | "hide";

const enum Ev {
  None, Blink, SlowBlink, EarFlick, TailCurl, Glance, TailSwish, Nod, Wiggle, Twitch, Dream, HideGlance,
}

/** Spring tuning per bone: rotation Hz, rotation damping, translation Hz, translation damping. */
const TUNING: ReadonlyArray<readonly [number, number, number, number]> = [
  [2, 1, 2, 1], // root (never driven)
  [1.9, 0.85, 2.0, 0.85], // body_1
  [2.1, 0.85, 2.2, 0.85], // body_2
  [2.6, 0.75, 2.6, 0.8], // head
  [5.0, 0.42, 4, 0.7], // ear_l
  [5.0, 0.42, 4, 0.7], // ear_r
  [3.4, 0.6, 3.4, 0.7], // paw_l
  [3.4, 0.6, 3.4, 0.7], // paw_r
  [2.3, 0.6, 3, 1], // tail_1
  [2.1, 0.55, 3, 1],
  [1.95, 0.5, 3, 1],
  [1.85, 0.48, 3, 1],
  [1.75, 0.46, 3, 1],
  [1.7, 0.45, 3, 1], // tail_6
  [1.9, 0.5, 3, 1], // wisp_1
  [1.7, 0.42, 3, 1], // wisp_2
];

export function tuneBank(bank: SpringBank): void {
  for (let b = 0; b < BONE_COUNT; b++) {
    const t = TUNING[b]!;
    for (let k = 0; k < 3; k++) {
      bank.freq[b * 6 + k] = t[0];
      bank.zeta[b * 6 + k] = t[1];
      bank.freq[b * 6 + 3 + k] = t[2];
      bank.zeta[b * 6 + 3 + k] = t[3];
    }
  }
  const aux = (i: number, f: number, z: number, lag: number) => {
    bank.freq[i] = f;
    bank.zeta[i] = z;
    bank.lag[i] = lag;
  };
  aux(AUX.lidU, 7.5, 1, 0.02);
  aux(AUX.lidL, 4, 1, 0.03);
  aux(AUX.slant, 3, 1, 0.04);
  aux(AUX.pupilW, 2.6, 0.9, 0.04);
  aux(AUX.gazeX, 6, 0.85, 0.02);
  aux(AUX.gazeY, 6, 0.85, 0.02);
  aux(AUX.eyeGlow, 2.5, 1, 0.04);
  aux(AUX.bodyGlow, 1.6, 1, 0.05);
  aux(AUX.haloGlow, 1.6, 1, 0.05);
  aux(AUX.heart, 1.8, 1, 0.05);
  aux(AUX.ember, 2, 1, 0.05);
  aux(AUX.light, 1.8, 1, 0.05);
  aux(AUX.rimPower, 1.5, 1, 0.05);
  aux(AUX.lineCurve, 3, 1, 0.05);
  for (const i of [AUX.tintCurious, AUX.tintPlayful, AUX.tintSleepy, AUX.tintWary]) aux(i, 0.8, 1, 0.05);
}

export class Mind {
  private rest: Rest = "idle";
  private restT = 10;
  private gesture: Action | null = null;
  private gt = 0;
  private gDur = 0;
  private gAmp = 1;
  /** A sleep or hide posture being let go of part by part (0 none, 1 sleep, 2 hide). */
  private release: 0 | 1 | 2 = 0;
  private releaseT = 0;
  private releaseRate = 1;
  /** How far into the posture the cat had got when it started letting go (0..1). */
  private releaseAmp = 1;
  private mood: Mood = "calm";
  private clock = 0;
  private breath = 0;
  private bob = 0;
  private drift = 0;
  private hasLook = false;
  private lookX = 0;
  private lookY = 0;
  private lookZ = 0;
  private ev: Ev = Ev.None;
  private evT = 0;
  private evDur = 0;
  private evSide = 1;
  private evA = 0;
  private evB = 0;
  private nextEvent: number;
  private T: Float64Array = new Float64Array(0);

  constructor(private readonly random: () => number, private readonly headX: number, private readonly headY: number, private readonly headZ: number) {
    this.nextEvent = 1.6 + 1.6 * random();
  }

  // ── Goals ────────────────────────────────────────────────────────────────────────────────
  play(action: Action): void {
    if (action === "idle" || action === "curl_sleep" || action === "hide") {
      if (action === "idle" && this.rest !== "idle") this.startRelease(this.rest === "curl_sleep" ? 1 : 2, 1.5);
      else if (action !== "idle") this.release = 0;
      if (this.rest !== action) this.restT = 0;
      this.rest = action;
      this.gesture = null;
      return;
    }
    const dur = DURATION[action] ?? 1;
    this.gAmp = 1;
    this.gt = 0;
    if (action === "wake") {
      if (this.rest === "curl_sleep") this.startRelease(1, 1);
      else if (this.rest === "hide") this.startRelease(2, 1.2);
      this.setRest("idle");
    } else if (action === "peek") {
      if (this.rest === "hide") this.startRelease(2, 1);
      else if (this.rest === "curl_sleep") this.startRelease(1, 1.2);
      this.setRest("idle");
    } else if (this.rest === "curl_sleep") {
      // One-shots wake the cat first, then play, and end in idle.
      this.startRelease(1, 2.6);
      this.setRest("idle");
      this.gt = -WAKE_LEAD;
    } else if (this.rest === "hide") {
      this.gAmp = 0.6;
    }
    this.gesture = action;
    this.gDur = dur;
  }

  setMood(mood: Mood): void {
    this.mood = mood;
  }

  /** Look target in the cat's root space (centimetres), or null. */
  setLook(x: number, y: number, z: number, on: boolean): void {
    this.hasLook = on;
    this.lookX = x;
    this.lookY = y;
    this.lookZ = z;
  }

  current(): Action {
    return this.gesture ?? this.rest;
  }

  private setRest(rest: Rest): void {
    if (this.rest !== rest) this.restT = 0;
    this.rest = rest;
  }

  private startRelease(kind: 1 | 2, rate: number): void {
    this.release = kind;
    this.releaseT = 0;
    this.releaseRate = rate;
    this.releaseAmp = ss(0, kind === 1 ? 1.1 : 0.3, this.restT);
  }

  // ── Target helpers ───────────────────────────────────────────────────────────────────────
  private r(bone: number, x: number, y: number, z: number): void {
    const o = bone * 6;
    this.T[o] += x;
    this.T[o + 1] += y;
    this.T[o + 2] += z;
  }
  private p(bone: number, x: number, y: number, z: number): void {
    const o = bone * 6 + 3;
    this.T[o] += x;
    this.T[o + 1] += y;
    this.T[o + 2] += z;
  }
  /** Both ears: forward tilt and outward flattening. */
  private ears(fwd: number, out: number): void {
    this.r(BONE.earL, fwd, 0, -out);
    this.r(BONE.earR, fwd, 0, out);
  }

  /** The curled sleeping posture, by part: a low loaf, head down on the paws, tail wrapped round. */
  private sleepPose(body: number, head: number, tail: number, legs: number): void {
    this.p(BONE.body1, 0, -1.0 * body, -0.1 * body);
    this.r(BONE.body1, 10 * body, -4 * body, -3 * body);
    this.p(BONE.wisp1, 0, 0.45 * body, 0);
    this.r(BONE.wisp1, 0, 0, -66 * body);
    this.r(BONE.wisp2, 0, 0, -26 * body);
    this.p(BONE.body2, -0.06 * body, -0.45 * body, 0.2 * body);
    this.r(BONE.body2, 28 * body, -10 * body, 0);
    this.p(BONE.head, -0.1 * head, -0.6 * head, 0.3 * head);
    this.r(BONE.head, -20 * head, -18 * head, 8 * head);
    this.r(BONE.earL, -6 * head, 0, -16 * head);
    this.r(BONE.earR, -6 * head, 0, 20 * head);
    this.r(BONE.pawL, -94 * legs, 0, 14 * legs);
    this.r(BONE.pawR, -98 * legs, 0, -16 * legs);
    this.r(BONE.tail1, -10 * tail, -16 * tail, 0);
    this.r(BONE.tail2, -3 * tail, -26 * tail, -2 * tail);
    this.r(BONE.tail3, 8 * tail, -8 * tail, -24 * tail);
    this.r(BONE.tail4, 32 * tail, -14 * tail, -32 * tail);
    this.r(BONE.tail5, 26 * tail, 0, -14 * tail);
    this.r(BONE.tail6, 4 * tail, 3 * tail, -19 * tail);
  }

  /** The ducked, shy posture, by part. */
  private hidePose(body: number, head: number, earL: number, earR: number, tail: number, legs: number): void {
    this.p(BONE.body1, 0, -0.85 * body, -0.3 * body);
    this.r(BONE.body1, 9 * body, 0, 0);
    this.p(BONE.wisp1, 0, 0.4 * body, 0);
    this.r(BONE.wisp1, 0, 0, -64 * body);
    this.r(BONE.wisp2, 0, 0, -24 * body);
    this.p(BONE.body2, 0, -0.36 * body, 0.06 * body);
    this.r(BONE.body2, 22 * body, 0, 0);
    this.p(BONE.head, 0, -0.46 * head, -0.06 * head);
    this.r(BONE.head, -22 * head, 0, 0);
    this.r(BONE.earL, -18 * earL, 0, -62 * earL);
    this.r(BONE.earR, -18 * earR, 0, 62 * earR);
    this.r(BONE.pawL, -76 * legs, 0, 5 * legs);
    this.r(BONE.pawR, -76 * legs, 0, -5 * legs);
    this.r(BONE.tail1, -11 * tail, -19 * tail, 0);
    this.r(BONE.tail2, -6 * tail, -27 * tail, -6 * tail);
    this.r(BONE.tail3, 8 * tail, -10 * tail, -27 * tail);
    this.r(BONE.tail4, 30 * tail, -12 * tail, -32 * tail);
    this.r(BONE.tail5, 27 * tail, 0, -15 * tail);
    this.r(BONE.tail6, 6 * tail, 4 * tail, -19 * tail);
  }

  // ── Idle events ──────────────────────────────────────────────────────────────────────────
  private startEvent(): void {
    const random = this.random;
    const pick = random();
    const side = random() < 0.5 ? 1 : -1;
    let ev: Ev = Ev.Blink;
    let dur = 0.3;
    if (this.rest === "curl_sleep") {
      ev = Ev.Dream;
      dur = 0.7;
    } else if (this.rest === "hide") {
      ev = pick < 0.5 ? Ev.HideGlance : Ev.Blink;
      dur = ev === Ev.Blink ? 0.3 : 2.4;
    } else if (this.gesture !== null) {
      ev = Ev.Blink;
    } else if (this.mood === "sleepy") {
      ev = pick < 0.45 ? Ev.SlowBlink : pick < 0.7 ? Ev.Nod : pick < 0.85 ? Ev.EarFlick : Ev.TailCurl;
    } else if (this.mood === "playful") {
      ev = pick < 0.25 ? Ev.Wiggle : pick < 0.45 ? Ev.TailSwish : pick < 0.6 ? Ev.EarFlick : pick < 0.75 ? Ev.Glance : pick < 0.9 ? Ev.Blink : Ev.TailCurl;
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
    const quiet = this.mood === "playful" ? 1.6 : this.mood === "wary" ? 2.2 : this.rest === "curl_sleep" ? 5 : 3.2;
    this.nextEvent = this.clock + dur + quiet + 3.4 * random();
  }

  // ── The pose ─────────────────────────────────────────────────────────────────────────────
  /** Advances timers by `dt` and writes every target and rate into the bank. */
  compose(bank: SpringBank, dt: number): void {
    const T = bank.target;
    this.T = T;
    T.fill(0);
    bank.rate.fill(1);
    const mood = this.mood;
    const rest = this.rest;

    // Timers.
    this.clock += dt;
    this.restT += dt;
    if (this.gesture !== null) {
      this.gt += dt;
      if (this.gt >= this.gDur) this.gesture = null;
    }
    if (this.release !== 0) {
      this.releaseT += dt * this.releaseRate;
      if (this.releaseT > 2.6) this.release = 0;
    }
    if (this.ev !== Ev.None) {
      this.evT += dt;
      if (this.evT >= this.evDur) this.ev = Ev.None;
    }
    if (this.ev === Ev.None && this.clock >= this.nextEvent) this.startEvent();

    const asleep = rest === "curl_sleep";
    const hiding = rest === "hide";
    const g = this.gesture;
    const gt = this.gt;
    const amp = this.gAmp;
    const t = this.clock;

    const breathHz = asleep ? 0.15 : mood === "sleepy" ? 0.18 : mood === "playful" || mood === "wary" ? 0.3 : 0.24;
    this.breath += dt * TAU * breathHz;
    this.bob += dt * TAU * (mood === "playful" ? 0.3 : 0.19);
    this.drift += dt * TAU * (mood === "sleepy" ? 0.07 : 0.11);
    const breath = Math.sin(this.breath);
    const breathDepth = asleep ? 1.9 : mood === "sleepy" ? 1.3 : 1;

    // Face and glow values, composed locally then written once.
    let lidU = 0.15, lidL = 0, slant = LID_LEVEL, pupilW = 0.1;
    let gazeX = 0, gazeY = 0;
    let eyeGlow = 1, bodyGlow = 1, haloGlow = 1, heart = 1, ember = 1, light = 1, rimPower = 2.9, lineCurve = 1;
    let tintCurious = 0, tintPlayful = 0, tintSleepy = 0, tintWary = 0;

    // ── Always: breathing, hover bob, slow drift of tail tip and wisp ──
    this.r(BONE.body2, -0.9 * breath * breathDepth, 0, 0);
    this.p(BONE.body2, 0, 0.022 * breath * breathDepth, 0.012 * breath * breathDepth);
    this.r(BONE.head, 0.5 * Math.sin(this.breath - 0.7) * breathDepth, 0, 0);
    const still = asleep || hiding ? 0.25 : 1;
    this.p(BONE.body1, 0, 0.06 * Math.sin(this.bob) * still, 0);
    this.r(BONE.tail5, 0, 0, 2.0 * Math.sin(this.drift) * still);
    this.r(BONE.tail6, 0, 0, 3.2 * Math.sin(this.drift - 0.8) * still);
    this.r(BONE.tail1, 0, 1.2 * Math.sin(this.drift * 0.5 + 1) * still, 0);
    this.r(BONE.wisp1, 0, 0, 1.6 * Math.sin(this.bob + 1.2) * still);
    this.r(BONE.wisp2, 0, 0, 2.4 * Math.sin(this.bob + 0.3) * still);
    heart *= 1 + 0.16 * breath * breathDepth;

    // ── Resting posture ──
    if (asleep) {
      const curl = ss(0, 1.1, this.restT);
      this.sleepPose(curl, ss(0.15, 1.5, this.restT), ss(0.3, 2.0, this.restT), curl);
      lidU = mix(lidU, 1, ss(0.6, 1.7, this.restT));
      const dim = ss(0.5, 2.4, this.restT);
      bodyGlow *= mix(1, 0.6, dim);
      haloGlow *= mix(1, 0.55, dim) * (1 + 0.25 * breath);
      light *= mix(1, 0.5, dim) * (1 + 0.18 * breath);
      heart *= mix(1, 1.25, dim) * (1 + 0.3 * breath);
      eyeGlow *= mix(1, 0.75, dim);
      ember *= mix(1, 0.7, dim);
    } else if (hiding) {
      const duck = ss(0, 0.3, this.restT);
      this.hidePose(duck, duck, duck, duck, ss(0.05, 0.7, this.restT), duck);
      const fade = ss(0.25, 1.5, this.restT);
      bodyGlow *= mix(1, 0.34, fade);
      haloGlow *= mix(1, 0.14, fade);
      light *= mix(1, 0.22, fade);
      heart *= mix(1, 0.12, fade);
      ember *= mix(1, 0.3, fade);
      eyeGlow *= mix(1, 0.72, fade);
      lidU = mix(lidU, 0.36, duck);
      lidL = mix(lidL, 0.1, duck);
      pupilW = mix(pupilW, 0.15, duck);
      gazeY += 0.45 * duck;
      if (this.restT < 0.35) {
        for (const b of [BONE.body1, BONE.body2, BONE.head]) for (let k = 0; k < 6; k++) bank.rate[b * 6 + k] = 1.5;
      }
    } else {
      // Idle stance: a slightly asymmetric sit.
      this.r(BONE.head, 0, 0, -2.5);
      this.p(BONE.body1, 0.08, 0, 0);
      this.r(BONE.body1, 0, 0, -0.8);
    }

    // ── A posture being let go of (wake, peek, or simply returning to idle) ──
    if (this.release === 1) {
      const u = this.releaseT;
      const ra = this.releaseAmp;
      const eyes = (1 - 0.5 * ss(0.1, 0.5, u) - 0.5 * ss(1.2, 2.1, u)) * ra;
      this.sleepPose((1 - ss(0.45, 1.45, u)) * ra, (1 - ss(0.2, 0.95, u)) * ra, (1 - ss(0.7, 2.0, u)) * ra, (1 - ss(0.5, 1.5, u)) * ra);
      lidU = mix(lidU, 1, eyes);
      const dim = (1 - ss(0.3, 1.8, u)) * ra;
      bodyGlow *= mix(1, 0.6, dim);
      haloGlow *= mix(1, 0.55, dim);
      light *= mix(1, 0.5, dim);
      eyeGlow *= mix(1, 0.8, dim);
    } else if (this.release === 2) {
      const u = this.releaseT;
      const ra = this.releaseAmp;
      const head = (1 - 0.7 * ss(0.12, 0.7, u) - 0.3 * ss(1.3, 2.1, u)) * ra;
      this.hidePose((1 - ss(1.1, 2.2, u)) * ra, head, (1 - ss(0.04, 0.3, u)) * ra, (1 - ss(0.9, 1.4, u)) * ra, (1 - ss(1.3, 2.4, u)) * ra, (1 - ss(1.0, 2.0, u)) * ra);
      const fade = (1 - ss(0.5, 2.3, u)) * ra;
      bodyGlow *= mix(1, 0.34, fade);
      haloGlow *= mix(1, 0.14, fade);
      light *= mix(1, 0.22, fade);
      heart *= mix(1, 0.12, fade);
      ember *= mix(1, 0.3, fade);
      eyeGlow *= mix(1, 0.72, (1 - ss(0.1, 0.6, u)) * ra);
    }

    // ── Mood ──
    const awake = asleep ? 0 : 1;
    if (mood === "calm") {
      // the base values above
    } else if (mood === "curious") {
      this.r(BONE.body1, 5 * awake, 0, 0);
      this.r(BONE.head, -5 * awake, 0, -6 * awake);
      this.p(BONE.head, 0, 0.05 * awake, 0.05 * awake);
      this.ears(10 * awake, -4 * awake);
      this.r(BONE.tail1, 10 * awake, 0, 0);
      this.r(BONE.tail4, 0, 0, 6 * awake);
      this.r(BONE.tail5, 0, 0, 12 * awake);
      this.r(BONE.tail6, 0, 0, 20 * awake);
      lidU = Math.min(lidU, mix(lidU, 0, awake));
      pupilW = mix(pupilW, 0.15, awake);
      bodyGlow *= 1.12;
      haloGlow *= 1.15;
      eyeGlow *= 1.06;
      tintCurious = 1;
    } else if (mood === "playful") {
      const sw = Math.sin(t * TAU * 0.8);
      this.p(BONE.body2, 0, -0.12 * awake, 0.05 * awake);
      this.r(BONE.body2, 7 * awake, 0, 0);
      this.r(BONE.body1, -4 * awake, 3.5 * Math.sin(t * TAU * 0.8 + 0.4) * awake, 0);
      this.r(BONE.head, -6 * awake, 0, 3 * sw * awake);
      this.ears(7 * awake, -3 * awake);
      this.r(BONE.tail1, 6 * awake, 9 * sw * awake, 0);
      this.r(BONE.tail2, 0, 11 * Math.sin(t * TAU * 0.8 - 0.5) * awake, 0);
      this.r(BONE.tail3, 0, 9 * Math.sin(t * TAU * 0.8 - 1.0) * awake, 0);
      this.r(BONE.tail5, 0, 0, 8 * Math.sin(t * TAU * 0.8 - 1.6) * awake);
      this.r(BONE.tail6, 0, 0, 13 * Math.sin(t * TAU * 0.8 - 2.1) * awake);
      lidU = mix(lidU, 0.04, awake);
      lidL = mix(lidL, 0.2, awake);
      pupilW = mix(pupilW, 0.2, awake);
      bodyGlow *= 1.22;
      haloGlow *= 1.3;
      light *= 1.15;
      ember *= 1.25 + 0.3 * sw;
      tintPlayful = 1;
    } else if (mood === "sleepy") {
      this.p(BONE.body1, 0, -0.25 * awake, 0);
      this.r(BONE.head, 12 * awake, 0, 5 * awake);
      this.r(BONE.body2, 4 * awake, 0, 0);
      this.ears(-6 * awake, 12 * awake);
      this.r(BONE.tail1, -8 * awake, 0, 0);
      this.r(BONE.tail5, 0, 0, -6 * awake);
      this.r(BONE.tail6, 0, 0, -10 * awake);
      lidU = Math.max(lidU, mix(lidU, 0.56, awake));
      slant -= 0.1;
      pupilW = mix(pupilW, 0.11, awake);
      bodyGlow *= 0.68;
      haloGlow *= 0.6;
      light *= 0.7;
      eyeGlow *= 0.88;
      tintSleepy = 1;
    } else {
      // wary
      this.p(BONE.body1, 0, -0.12 * awake, -0.25 * awake);
      this.r(BONE.body1, -4 * awake, 0, 0);
      this.r(BONE.body2, 7 * awake, 0, 0);
      this.r(BONE.head, 5 * awake, -9 * awake, 0);
      this.ears(-26 * awake, 30 * awake);
      this.r(BONE.tail1, -6 * awake, -14 * awake, 0);
      this.r(BONE.tail2, 0, -14 * awake, 0);
      this.r(BONE.tail5, 0, 0, 10 * awake);
      this.r(BONE.tail6, 0, 0, 14 * awake);
      lidU = Math.max(lidU, mix(lidU, 0.3, awake));
      lidL = Math.max(lidL, 0.1 * awake);
      slant += 0.44 * awake;
      pupilW = mix(pupilW, 0.052, awake);
      gazeX += 0.35 * awake;
      bodyGlow *= 0.78;
      haloGlow *= 0.7;
      light *= 0.8;
      rimPower += 0.7;
      tintWary = 1;
    }
    if (mood === "sleepy") for (let i = 0; i < BONE_COUNT * 6; i++) bank.rate[i] *= 0.85;

    // ── Idle events: one small deliberate thing at a time ──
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
          this.r(BONE.head, 2 * k, 0, 0);
          this.ears(-2 * k, 4 * k);
          break;
        }
        case Ev.EarFlick: {
          const k = env(u, 0, 0.05, 0.09, 0.2);
          this.r(s > 0 ? BONE.earL : BONE.earR, -8 * k, 0, -21 * k * s);
          break;
        }
        case Ev.TailCurl: {
          const k = env(u, 0, 0.45, 0.8, 1.6);
          this.r(BONE.tail4, 0, 0, 4 * k);
          this.r(BONE.tail5, 0, 0, 12 * k);
          this.r(BONE.tail6, 0, 0, 25 * k);
          ember *= 1 + 0.25 * k;
          break;
        }
        case Ev.Glance: {
          const k = env(u, 0, 0.12, this.evDur - 0.35, this.evDur - 0.1);
          gazeX += this.evA * k;
          gazeY += this.evB * k;
          this.r(BONE.head, -3 * this.evB * k, 7 * this.evA * env(u, 0.12, 0.6, this.evDur - 0.45, this.evDur), 0);
          break;
        }
        case Ev.TailSwish: {
          const k = env(u, 0, 0.6, 0.9, 1.9);
          this.r(BONE.tail1, 0, -8 * k * s, 0);
          this.r(BONE.tail2, 0, -9 * k * s, 0);
          this.r(BONE.tail3, 0, -6 * k * s, 0);
          break;
        }
        case Ev.Nod: {
          const k = ss(0, 1.4, u) * (1 - ss(1.45, 1.6, u));
          this.r(BONE.head, 14 * k - 4 * env(u, 1.5, 1.62, 1.7, 2.1), 0, 2 * k);
          blink = 0.5 * k;
          break;
        }
        case Ev.Wiggle: {
          const k = env(u, 0, 0.2, 0.8, 1.1);
          this.r(BONE.body1, 0, 5 * Math.sin(u * TAU * 3.2) * k, 0);
          this.r(BONE.tail1, 0, -6 * Math.sin(u * TAU * 3.2 - 0.6) * k, 0);
          this.p(BONE.body1, 0, -0.05 * k, 0);
          break;
        }
        case Ev.Twitch: {
          const k = env(u, 0, 0.05, 0.3, 0.5);
          this.r(BONE.tail6, 0, 0, 12 * Math.sin(u * TAU * 6) * k);
          this.r(BONE.tail5, 0, 0, 6 * Math.sin(u * TAU * 6 - 0.8) * k);
          break;
        }
        case Ev.Dream: {
          const k = env(u, 0, 0.06, 0.12, 0.3);
          this.r(s > 0 ? BONE.earL : BONE.earR, -6 * k, 0, -14 * k * s);
          this.r(BONE.tail6, 0, 0, 8 * env(u, 0.1, 0.2, 0.28, 0.6));
          this.r(s > 0 ? BONE.pawL : BONE.pawR, -5 * k, 0, 0);
          break;
        }
        case Ev.HideGlance:
          gazeX += 0.8 * s * env(u, 0, 0.3, 1.6, 2.2);
          break;
        default:
          break;
      }
    }

    // ── Gesture ──
    if (g !== null && gt > 0) {
      const a = amp;
      switch (g) {
        case "look_around": {
          const L = env(gt, 0.12, 0.62, 1.2, 1.7);
          const R = env(gt, 1.5, 2.0, 2.45, 2.95);
          const d = (L - R) * a;
          this.r(BONE.head, -6 * (L + R) * a + 4 * env(gt, 1.2, 1.55, 1.6, 2.0) * a, 38 * d, -3 * d);
          this.r(BONE.body2, 0, 9 * d, 0);
          this.r(BONE.body1, 0, 3 * d, 0);
          this.r(BONE.earL, 6 * L * a, 12 * d, 0);
          this.r(BONE.earR, 6 * R * a, 12 * d, 0);
          this.r(BONE.tail1, 0, -6 * d, 0);
          gazeX += 1.3 * (env(gt, 0, 0.25, 1.1, 1.42) - env(gt, 1.35, 1.6, 2.35, 2.7));
          gazeY += 0.25 * (L + R);
          lidU = mix(lidU, 0.04, (L + R) * 0.8);
          break;
        }
        case "acknowledge": {
          const dip = env(gt, 0, 0.08, 0.1, 0.24);
          const up = env(gt, 0.14, 0.36, 1.25, 1.7) * a;
          this.p(BONE.body1, 0, -0.08 * dip + 0.1 * up, 0);
          this.r(BONE.head, 4 * dip - 7 * up, 0, -9 * up);
          this.r(BONE.body2, -3 * up, 0, 0);
          this.ears(-6 * dip + 15 * up, -7 * up);
          this.r(BONE.tail5, 0, 0, 10 * up);
          this.r(BONE.tail6, 0, 0, 18 * up);
          const pulse = env(gt, 0.15, 0.36, 0.6, 1.3);
          lidU = mix(lidU, 0, up);
          pupilW = mix(pupilW, pupilW + 0.05, up);
          eyeGlow *= 1 + 0.22 * pulse;
          heart *= 1 + 0.7 * pulse;
          ember *= 1 + 0.5 * pulse;
          haloGlow *= 1 + 0.25 * pulse;
          blink = Math.max(blink, env(gt, 0.8, 1.04, 1.2, 1.52));
          break;
        }
        case "paw_wave": {
          const dip = env(gt, 0, 0.1, 0.12, 0.3);
          const up = env(gt, 0.12, 0.46, 1.95, 2.4) * a;
          const wav = env(gt, 0.45, 0.62, 1.78, 1.98) * a;
          const s = Math.sin((gt - 0.5) * TAU * 2.3);
          this.p(BONE.body1, 0.1 * up, -0.07 * dip + 0.03 * up, 0);
          this.r(BONE.body1, 0, 0, -2 * up);
          this.r(BONE.body2, 0, -3 * up, -1.5 * up);
          this.r(BONE.head, -3 * up, -3 * up, -8 * up + 2.5 * s * wav);
          this.r(BONE.pawR, -8 * up, 26 * up, -112 * up - 20 * s * wav);
          this.p(BONE.pawR, -0.14 * up, 0.1 * up, 0.05 * up);
          this.r(BONE.pawL, 0, 0, 3.5 * up);
          this.ears(7 * up, -2 * up);
          this.r(BONE.tail5, 0, 0, 6 * Math.sin((gt - 0.5) * TAU * 2.3 + 1.2) * wav);
          this.r(BONE.tail6, 0, 0, 11 * Math.sin((gt - 0.5) * TAU * 2.3 + 0.7) * wav + 8 * up);
          lidL = Math.max(lidL, 0.24 * up);
          lidU = mix(lidU, 0.05, up);
          ember *= 1 + 0.3 * up;
          break;
        }
        case "lean_in": {
          const back = env(gt, 0, 0.1, 0.12, 0.3);
          const L = env(gt, 0.15, 0.62, 1.6, 2.25) * a;
          this.p(BONE.body1, 0, -0.1 * L, -0.1 * back + 0.5 * L);
          this.r(BONE.body1, -3 * back + 14 * L, 0, 0);
          this.p(BONE.body2, 0, -0.04 * L, 0.16 * L);
          this.r(BONE.body2, 10 * L, 0, 0);
          this.p(BONE.head, 0, 0, 0.3 * L);
          this.r(BONE.head, -18 * L, 0, 5 * L);
          this.ears(16 * L, -5 * L);
          this.r(BONE.pawL, -12 * L, 0, 0);
          this.r(BONE.pawR, -12 * L, 0, 0);
          // The tail leaves the hips sideways, so it is roll that lifts it; the pitch only keeps
          // the hook upright while the hips tip forward.
          this.r(BONE.tail1, -8 * L, 0, 10 * L);
          this.r(BONE.tail2, -6 * L, 0, 6 * L);
          this.r(BONE.tail4, 0, 0, -6 * L);
          this.r(BONE.tail5, 0, 0, -8 * L);
          this.r(BONE.tail6, 0, 0, 6 * L);
          lidU = mix(lidU, 0, L);
          pupilW = mix(pupilW, pupilW + 0.08, L);
          eyeGlow *= 1 + 0.12 * L;
          heart *= 1 + 0.35 * L;
          break;
        }
        case "head_tilt": {
          const pre = env(gt, 0, 0.08, 0.1, 0.24);
          const tl = env(gt, 0.14, 0.42, 1.2, 1.65) * a;
          this.r(BONE.head, -2 * tl, 5 * tl, -4 * pre + 24 * tl);
          this.r(BONE.body2, 0, 0, -4 * tl);
          this.r(BONE.body1, 0, 0, -1.5 * tl);
          this.r(BONE.earR, 0, 0, 14 * tl);
          this.r(BONE.earL, 8 * tl, 0, 5 * tl);
          this.r(BONE.tail5, 0, 0, -8 * tl);
          this.r(BONE.tail6, 0, 0, -16 * tl);
          lidU = mix(lidU, 0.03, tl);
          pupilW = mix(pupilW, pupilW + 0.035, tl);
          break;
        }
        case "startle": {
          const pop = env(gt, 0, 0.07, 0.2, 0.5) * a;
          const crouch = env(gt, 0.3, 0.55, 0.8, 1.25) * a;
          const flat = env(gt, 0, 0.06, 0.6, 1.2) * a;
          const brist = env(gt, 0, 0.1, 0.5, 1.1) * a;
          this.p(BONE.body1, 0, 0.75 * pop - 0.18 * crouch, -0.25 * pop - 0.1 * crouch);
          this.r(BONE.body1, -7 * pop + 3 * crouch, 0, 0);
          this.p(BONE.body2, 0, 0.18 * pop, 0);
          this.r(BONE.body2, -6 * pop + 6 * crouch, 0, 0);
          this.p(BONE.head, 0, 0.12 * pop, 0);
          this.r(BONE.head, -6 * pop + 4 * crouch, 0, 0);
          this.ears(-38 * flat, 28 * flat);
          this.r(BONE.pawL, -22 * pop, 0, 26 * pop);
          this.r(BONE.pawR, -22 * pop, 0, -26 * pop);
          // Tail straight up beside the head: roll lifts the sweep, the hook opens out.
          this.r(BONE.tail1, 4 * brist, 0, 8 * brist);
          this.r(BONE.tail2, 4 * brist, 0, 6 * brist);
          this.r(BONE.tail3, 2 * brist, 0, 4 * brist);
          this.r(BONE.tail4, 0, 0, -14 * brist);
          this.r(BONE.tail5, 0, 0, -14 * brist);
          this.r(BONE.tail6, 0, 5 * Math.sin(gt * TAU * 9) * pop, -12 * brist);
          this.r(BONE.wisp1, 0, 0, 10 * pop);
          lidU = mix(lidU, 0, flat);
          lidL = mix(lidL, 0, flat);
          slant = mix(slant, LID_LEVEL, flat);
          pupilW = mix(pupilW, 0.05, pop);
          pupilW = mix(pupilW, 0.17, crouch);
          bodyGlow *= 1 + 0.5 * pop;
          haloGlow *= 1 + 0.9 * pop;
          light *= 1 + 0.4 * pop;
          eyeGlow *= 1 + 0.3 * pop;
          heart *= 1 + 1.2 * pop;
          if (gt < 0.3) {
            for (const b of [BONE.body1, BONE.body2, BONE.head]) for (let k = 0; k < 6; k++) bank.rate[b * 6 + k] = 1.8;
          }
          break;
        }
        case "stretch": {
          const pre = env(gt, 0, 0.15, 0.2, 0.45);
          const S = env(gt, 0.3, 0.9, 1.9, 2.6) * a;
          const post = env(gt, 2.5, 2.8, 2.85, 3.15) * a;
          const shake = Math.sin((gt - 2.6) * TAU * 6) * env(gt, 2.55, 2.66, 2.95, 3.15) * a;
          this.p(BONE.body1, 0, 0.06 * pre - 0.12 * S + 0.06 * post, -0.35 * S);
          this.r(BONE.body1, -3 * pre + 30 * S, 0, 0);
          this.p(BONE.body2, 0, -0.5 * S, 0.25 * S);
          this.r(BONE.body2, 16 * S + 0.6 * Math.sin(gt * TAU * 7) * env(gt, 1.1, 1.3, 1.7, 1.9), 0, 0);
          this.p(BONE.head, 0, -0.15 * S, 0.2 * S);
          this.r(BONE.head, -30 * S, 0, 0);
          this.r(BONE.pawL, -76 * S, 0, 8 * S);
          this.r(BONE.pawR, -76 * S, 0, -8 * S);
          this.p(BONE.pawL, 0, 0, 0.15 * S);
          this.p(BONE.pawR, 0, 0, 0.15 * S);
          // Tail up over the raised hips, its tip curling over (roll lifts, pitch undoes the bow).
          this.r(BONE.tail1, -12 * S, 0, 10 * S);
          this.r(BONE.tail2, -10 * S, 0, 8 * S);
          this.r(BONE.tail3, -6 * S, 0, 4 * S);
          this.r(BONE.tail4, 0, 0, -4 * S);
          this.r(BONE.tail5, 0, 0, 10 * S);
          this.r(BONE.tail6, 0, 0, 26 * S);
          this.r(BONE.wisp1, -24 * S, 0, 0);
          this.ears(-16 * S, 8 * S);
          this.r(BONE.earL, 0, 0, -12 * shake);
          this.r(BONE.earR, 0, 0, -12 * shake);
          blink = Math.max(blink, env(gt, 0.5, 0.9, 1.9, 2.3));
          heart *= 1 + 0.3 * S;
          break;
        }
        case "wake": {
          // The posture is released by `release`; this adds the small things on top.
          const k = env(gt, 0.42, 0.47, 0.52, 0.65);
          this.r(BONE.earL, -8 * k, 0, -24 * k);
          const rise = env(gt, 1.25, 1.6, 1.75, 2.2) * a;
          this.p(BONE.body1, 0, 0.1 * rise, 0);
          this.r(BONE.head, -8 * rise, 0, 0);
          this.r(BONE.body2, -5 * rise, 0, 0);
          const shiver = Math.sin(gt * TAU * 7) * env(gt, 0.05, 0.15, 0.4, 0.6) * (this.release === 0 ? 1 : 0.3);
          this.r(BONE.body1, 0, 3 * shiver, 0);
          this.r(BONE.head, 0, -2 * shiver, 0);
          lidU = Math.max(lidU, 0.45 * (1 - ss(1.5, 2.3, gt)));
          break;
        }
        case "peek": {
          const dart = 0.85 * (env(gt, 0.3, 0.38, 0.72, 0.8) - env(gt, 0.85, 0.93, 1.3, 1.4));
          const early = env(gt, 0.1, 0.5, 1.5, 2.3) * a;
          gazeX += dart;
          this.r(BONE.head, 0, 8 * dart, 6 * early);
          this.ears(8 * early, -3 * early);
          lidU = mix(lidU, 0, early);
          pupilW = mix(pupilW, 0.16, early);
          if (this.release === 0) {
            // Not hiding: a cautious rise on a stretched neck.
            this.p(BONE.body1, 0, 0.15 * early, 0);
            this.p(BONE.body2, 0, 0.1 * early, 0);
            this.p(BONE.head, 0, 0.1 * early, 0);
          }
          for (let i = 0; i < BONE_COUNT * 6; i++) bank.rate[i] *= 0.75;
          break;
        }
        default:
          break;
      }
    }

    // ── Look target: eyes first, then head, then chest ──
    let yawD = 0;
    let pitchD = 0;
    if (this.hasLook && !asleep && this.release !== 1) {
      const dx = this.lookX - this.headX;
      const dy = this.lookY - this.headY;
      const dz = this.lookZ - this.headZ;
      const horiz = Math.hypot(dx, dz);
      const dist = Math.hypot(horiz, dy) + 1e-6;
      const yawRaw = (Math.atan2(dx, dz) * 180) / Math.PI;
      const pitchRaw = (Math.atan2(dy, horiz) * 180) / Math.PI;
      // Behind the cat the turn fades out instead of flipping side; straight up has no yaw.
      const fade = (1 - ss(105, 175, Math.abs(yawRaw))) * ss(0.05, 0.3, horiz / dist);
      yawD = clamp(yawRaw, -75, 75) * fade;
      pitchD = clamp(pitchRaw, -35, 50);
      const share = hiding ? 0.25 : 1;
      this.r(BONE.head, -0.42 * pitchD * share, 0.5 * yawD * share, 0);
      this.r(BONE.body2, -0.06 * pitchD * share, 0.14 * yawD * share, 0);
      this.r(BONE.body1, 0, 0.05 * yawD * share, 0);
      const turned = bank.x[BONE.head * 6 + 1]! + bank.x[BONE.body2 * 6 + 1]! + bank.x[BONE.body1 * 6 + 1]!;
      gazeX += clamp((yawD - turned) / 26, -1, 1);
      gazeY += clamp(pitchD / 40, -0.8, 1);
    }

    // ── Follow-through: loose parts drag behind the body's and head's motion ──
    const v = bank.v;
    const vx = v[BONE.body1 * 6 + 3]!;
    const vy = v[BONE.body1 * 6 + 4]! + v[BONE.body2 * 6 + 4]!;
    const vz = v[BONE.body1 * 6 + 5]!;
    const wYawBody = v[BONE.body1 * 6 + 1]! + v[BONE.body2 * 6 + 1]!;
    const wPitchHead = v[BONE.head * 6]! + v[BONE.body2 * 6]! + v[BONE.body1 * 6]!;
    const wYawHead = v[BONE.head * 6 + 1]! + wYawBody;
    const wRollHead = v[BONE.head * 6 + 2]!;
    const earPitch = soft(-0.04 * wPitchHead - 2.2 * vy, 22);
    const earYaw = soft(-0.045 * wYawHead, 14);
    const earRoll = soft(-0.06 * wRollHead, 12);
    this.r(BONE.earL, earPitch, earYaw, earRoll);
    this.r(BONE.earR, earPitch, earYaw, earRoll);
    for (let j = 0; j < 6; j++) {
      const gain = 0.5 + 0.13 * j;
      const b = BONE.tail1 + j;
      if (j < 3) this.r(b, soft(-1.5 * vy * gain, 16), soft(-0.05 * wYawBody * gain, 14), 0);
      else this.r(b, soft(-2.0 * vz * gain, 14), soft(-0.05 * wYawBody * gain, 14), soft(2.0 * vx * gain, 14));
    }
    this.r(BONE.wisp1, soft(-3 * vz, 18), 0, soft(3 * vx, 18));
    this.r(BONE.wisp2, soft(-4 * vz, 22), 0, soft(4 * vx, 22));

    // ── Face and glow targets ──
    lidU = Math.max(lidU, blink);
    T[AUX.lidU] = sat(lidU);
    T[AUX.lidL] = clamp(lidL + 0.12 * blink, 0, 0.4);
    T[AUX.slant] = slant;
    T[AUX.pupilW] = clamp(pupilW, 0.045, 0.24);
    T[AUX.gazeX] = clamp(gazeX, -1, 1);
    T[AUX.gazeY] = clamp(gazeY, -1, 1);
    T[AUX.eyeGlow] = eyeGlow;
    T[AUX.bodyGlow] = bodyGlow;
    T[AUX.haloGlow] = haloGlow;
    T[AUX.heart] = heart;
    T[AUX.ember] = ember;
    T[AUX.light] = light;
    T[AUX.rimPower] = rimPower;
    T[AUX.lineCurve] = lineCurve;
    T[AUX.tintCurious] = tintCurious;
    T[AUX.tintPlayful] = tintPlayful;
    T[AUX.tintSleepy] = tintSleepy;
    T[AUX.tintWary] = tintWary;
  }
}
