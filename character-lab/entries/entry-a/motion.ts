/**
 * The pose system. Every animated value is a channel in one spring bank; each frame builds a target
 * pose from layers and the springs chase it:
 *   resting posture (idle / curl_sleep / hide, blended by sprung weights)
 * + mood layer (sprung weights)
 * + breathing, hover bob and tail drift (integrated phases, so rate changes never jump)
 * + the current action (keyed curves with anticipation and settle, zero at both ends)
 * + idle events (one small deliberate thing at a time) and blinks
 * + look layer (eyes lead, head and neck follow, clamped)
 * + follow-through (ears and tail pushed by their parents' angular velocity).
 * `play` cross-fades the target from its last value, so no switch can pop.
 * Angles are degrees (x = pitch, nose down positive; y = yaw toward the cat's left; z = roll toward
 * the cat's right), offsets are design centimetres.
 */
import type { Action, Mood } from "../../src/api";
import { EYE, MOOD_GLOW } from "./design";
import { SpringBank } from "./spring";

export const ROT_BONES = [
  "body_1",
  "body_2",
  "body_3",
  "head",
  "ear_l",
  "ear_r",
  "eye_l",
  "eye_r",
  "leg_l",
  "paw_l",
  "leg_r",
  "paw_r",
  "tail_1",
  "tail_2",
  "tail_3",
  "tail_4",
  "tail_5",
  "tail_6",
] as const;

const B = {
  body_1: 0,
  body_2: 1,
  body_3: 2,
  head: 3,
  ear_l: 4,
  ear_r: 5,
  eye_l: 6,
  eye_r: 7,
  leg_l: 8,
  paw_l: 9,
  leg_r: 10,
  paw_r: 11,
  tail_1: 12,
  tail_2: 13,
  tail_3: 14,
  tail_4: 15,
  tail_5: 16,
  tail_6: 17,
} as const;

const NROT = ROT_BONES.length * 3;
export const CH = {
  pos: NROT, // x, y, z
  lidL: NROT + 3,
  lidR: NROT + 4,
  dilL: NROT + 5,
  dilR: NROT + 6,
  glow: NROT + 7,
  rim: NROT + 8,
  fade: NROT + 9,
  eye: NROT + 10,
  halo: NROT + 11,
  /** Pupil presence (0 hidden … 1 shown): follows the lids through its own spring. */
  keepL: NROT + 12,
  keepR: NROT + 13,
  count: NROT + 14,
} as const;

/** Spring frequency (rad/s) and damping per rotating bone: outer parts are looser so they lag. */
const BONE_SPRING: ReadonlyArray<[number, number]> = [
  [9, 1], // body_1
  [10, 1], // body_2
  [12, 1], // body_3
  [13, 0.85], // head
  [24, 0.5], // ear_l
  [24, 0.5], // ear_r
  [38, 1], // eye_l
  [38, 1], // eye_r
  [13, 0.8], // leg_l
  [17, 0.6], // paw_l
  [13, 0.8], // leg_r
  [17, 0.6], // paw_r
  [8, 0.9], // tail_1
  [7.2, 0.8],
  [6.6, 0.7],
  [6, 0.6],
  [5.4, 0.5],
  [5, 0.45], // tail_6
];

/** One-shot and transition lengths (s). */
export const DURATION: Partial<Record<Action, number>> = {
  look_around: 3.6,
  acknowledge: 2.0,
  paw_wave: 2.4,
  lean_in: 2.6,
  head_tilt: 2.0,
  startle: 1.6,
  stretch: 2.8,
  wake: 2.2,
  peek: 2.6,
};
/** Seconds a one-shot waits while the cat wakes, when played from `curl_sleep`. */
const WAKE_LEAD = 0.7;
/** Cross-fade of the target pose on every `play` (s). */
const XFADE = 0.18;

type Resting = "idle" | "curl_sleep" | "hide";
const RESTING: readonly Resting[] = ["idle", "curl_sleep", "hide"];
const MOOD_LIST: readonly Mood[] = ["calm", "curious", "playful", "sleepy", "wary"];

const sm = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const ramp = (t: number, a: number, b: number) => sm((t - a) / (b - a));
const env = (t: number, a: number, b: number, c: number, d: number) => ramp(t, a, b) * (1 - ramp(t, c, d));
const bump = (t: number, a: number, m: number, b: number) => (t <= a || t >= b ? 0 : t < m ? sm((t - a) / (m - a)) : 1 - sm((t - m) / (b - m)));
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const TAU = Math.PI * 2;

/** A target pose: rotations and offset in `v`, plus face and glow scalars. */
export class Pose {
  readonly v = new Float64Array(NROT + 3);
  open = 0;
  closure = 0;
  dil = 0;
  glow = 0;
  rim = 0;
  fade = 0;
  eye = 0;
  halo = 0;
  eyeYaw = 0;
  eyePitch = 0;

  clear(): this {
    this.v.fill(0);
    this.open = this.closure = this.dil = this.glow = this.rim = this.fade = this.eye = this.halo = 0;
    this.eyeYaw = this.eyePitch = 0;
    return this;
  }
  r(b: number, x: number, y: number, z: number, k = 1): this {
    this.v[b * 3] += x * k;
    this.v[b * 3 + 1] += y * k;
    this.v[b * 3 + 2] += z * k;
    return this;
  }
  /** Mirrored pair: `x`, `y` and `z` are for the left side; the right gets (x, -y, -z). */
  pair(left: number, right: number, x: number, y: number, z: number, k = 1): this {
    this.r(left, x, y, z, k);
    this.r(right, x, -y, -z, k);
    return this;
  }
  p(x: number, y: number, z: number, k = 1): this {
    this.v[NROT] += x * k;
    this.v[NROT + 1] += y * k;
    this.v[NROT + 2] += z * k;
    return this;
  }
  addScaled(o: Pose, k: number, scalars = true): void {
    if (k === 0) return;
    for (let i = 0; i < this.v.length; i++) this.v[i] += o.v[i]! * k;
    if (!scalars) return;
    this.open += o.open * k;
    this.closure += o.closure * k;
    this.dil += o.dil * k;
    this.glow += o.glow * k;
    this.rim += o.rim * k;
    this.fade += o.fade * k;
    this.eye += o.eye * k;
    this.halo += o.halo * k;
  }
}

// ── Resting postures (absolute) ─────────────────────────────────────────────────────────────────

function idlePosture(): Pose {
  const p = new Pose();
  p.r(B.head, 0, 0, 3); // slight tilt toward the tail side: the asymmetric rest
  p.r(B.ear_r, 0, -4, 3);
  p.open = 1;
  p.dil = 1;
  p.glow = p.rim = p.fade = p.eye = p.halo = 1;
  return p;
}

function curlPosture(): Pose {
  // Settles into a low loaf: the hips tip forward only a little (so the rump stays on the board),
  // the chest folds down over the tucked forepaws, the head droops and turns toward the tail, and
  // the tail lies along the board, wrapped forward round the right side.
  const p = new Pose();
  p.p(0, -0.3, -0.1);
  p.r(B.body_1, 10, 0, 0);
  p.r(B.body_2, 32, -4, 0);
  p.r(B.body_3, -6, -6, 0);
  p.r(B.head, -14, -14, 12);
  p.pair(B.ear_l, B.ear_r, -22, 10, -18);
  p.pair(B.leg_l, B.leg_r, 18, 0, 0);
  p.pair(B.paw_l, B.paw_r, -40, 0, 0);
  p.r(B.tail_1, -10, 10, 0);
  p.r(B.tail_2, 0, 30, 0);
  p.r(B.tail_3, 0, 28, 0);
  p.r(B.tail_4, 76, 14, 0);
  p.r(B.tail_5, 0, 26, 0);
  p.r(B.tail_6, 0, 32, 0);
  p.open = 1;
  p.closure = 1;
  p.dil = 1;
  p.glow = 0.68;
  p.rim = 0.8;
  p.fade = 1;
  p.eye = 1;
  p.halo = 0.8;
  return p;
}

function hidePosture(): Pose {
  const p = new Pose();
  p.p(0, -0.18, -0.12);
  p.r(B.body_1, 4, 0, 0);
  p.r(B.body_2, 22, 0, 0);
  p.r(B.body_3, 8, 0, 0);
  p.r(B.head, -6, 12, -5);
  p.pair(B.ear_l, B.ear_r, -50, 20, -25);
  p.pair(B.leg_l, B.leg_r, 6, 0, 0);
  p.r(B.tail_1, -8, 6, 0);
  p.r(B.tail_2, 0, 12, 0);
  p.r(B.tail_4, 70, 8, 0);
  p.r(B.tail_5, 0, 28, 0);
  p.r(B.tail_6, 0, 30, 0);
  p.open = 0.85;
  p.dil = 2.0;
  p.glow = 0.4;
  p.rim = 0.55;
  // fades only part way: at 0.6 the tucked tail and paws showed through the body
  p.fade = 0.72;
  p.eye = 0.8;
  p.halo = 0.45;
  return p;
}

// ── Mood layers (relative) ──────────────────────────────────────────────────────────────────────

interface MoodDef {
  pose: Pose;
  breathHz: number;
  breathAmp: number;
  bobHz: number;
  bobAmp: number;
  tailHz: number;
  tailAmp: number;
  /** Idle-event gap multiplier. */
  gap: number;
}

function moodDefs(): Record<Mood, MoodDef> {
  const calm = new Pose();
  const curious = new Pose()
    .pair(B.ear_l, B.ear_r, 10, -8, 0)
    .r(B.head, -5, 0, 5)
    .r(B.body_2, 4, 0, 0)
    .r(B.tail_5, 18, 0, 0)
    .r(B.tail_6, 28, 0, 0);
  curious.open = 0.12;
  curious.dil = 0.8;
  // playful: front end down and forward over the paws, tail raised high (it swishes), head
  // cocked the opposite way to curious, so the two read apart even in a still frame
  const playful = new Pose()
    .r(B.body_2, 12, 0, 0)
    .r(B.body_3, -4, 0, 0)
    .p(0, -0.04, 0.14)
    .r(B.head, -8, 0, -8)
    .pair(B.ear_l, B.ear_r, 14, -4, 0)
    .pair(B.leg_l, B.leg_r, -12, 0, 0)
    .r(B.tail_1, 22, 0, 0)
    .r(B.tail_4, -12, 0, 0);
  playful.open = 0.05;
  playful.dil = 1.1;
  const sleepy = new Pose().r(B.head, 10, 0, 2).r(B.body_3, 5, 0, 0).pair(B.ear_l, B.ear_r, -8, 6, -12).p(0, -0.05, 0);
  sleepy.open = -0.45;
  sleepy.dil = 0.2;
  const wary = new Pose()
    .p(0, -0.1, -0.1)
    .r(B.body_1, -3, 0, 0)
    .r(B.body_2, -6, 0, 0)
    .r(B.head, 5, 0, 0)
    .pair(B.ear_l, B.ear_r, -30, 25, -18)
    .r(B.tail_1, -14, 0, 0)
    .r(B.tail_4, 26, 0, 0);
  wary.open = -0.22;
  wary.dil = -0.38;
  return {
    calm: { pose: calm, breathHz: 0.24, breathAmp: 1, bobHz: 0.18, bobAmp: 0.05, tailHz: 0.11, tailAmp: 1, gap: 1 },
    curious: { pose: curious, breathHz: 0.27, breathAmp: 1, bobHz: 0.2, bobAmp: 0.05, tailHz: 0.16, tailAmp: 1.4, gap: 0.8 },
    playful: { pose: playful, breathHz: 0.3, breathAmp: 1.1, bobHz: 0.42, bobAmp: 0.09, tailHz: 0.42, tailAmp: 3.2, gap: 0.65 },
    sleepy: { pose: sleepy, breathHz: 0.16, breathAmp: 1.5, bobHz: 0.13, bobAmp: 0.04, tailHz: 0.07, tailAmp: 0.6, gap: 1.6 },
    wary: { pose: wary, breathHz: 0.33, breathAmp: 0.8, bobHz: 0.2, bobAmp: 0.03, tailHz: 0.2, tailAmp: 0.6, gap: 0.8 },
  };
}

// ── Idle events ─────────────────────────────────────────────────────────────────────────────────

type EventKind = "slow_blink" | "ear_flick" | "tail_curl" | "glance" | "tilt" | "paw_shift" | "none";
const EVENT_KINDS: readonly EventKind[] = ["slow_blink", "ear_flick", "tail_curl", "glance", "tilt", "paw_shift"];
/** Relative odds of each idle event per mood (same order as EVENT_KINDS). */
const EVENT_ODDS: Record<Mood, readonly number[]> = {
  calm: [3, 2, 2, 2, 1, 1],
  curious: [1, 2, 2, 3, 3, 1],
  playful: [1, 2, 4, 2, 1, 2],
  sleepy: [5, 1, 1, 1, 1, 0],
  wary: [1, 4, 1, 4, 0, 0],
};
const EVENT_LEN: Record<EventKind, number> = { slow_blink: 1.4, ear_flick: 0.5, tail_curl: 2.0, glance: 2.2, tilt: 1.4, paw_shift: 1.0, none: 0 };

export class Motion {
  readonly bank = new SpringBank(CH.count);
  private readonly target = new Pose();
  private readonly scratch = new Pose();
  private readonly snapshot = new Float64Array(CH.count);
  private readonly postures: Pose[] = [idlePosture(), curlPosture(), hidePosture()];
  private readonly moods = moodDefs();
  /** Sprung posture weights (idle, curl, hide) and mood weights. */
  private readonly pw = new SpringBank(3);
  private readonly mw = new SpringBank(5);
  /** Sprung look yaw, pitch (deg) and weight. */
  private readonly look = new SpringBank(3);

  private resting: Resting = "idle";
  private gesture: Action | null = null;
  private gt = 0;
  private gestureFrom: Resting = "idle";
  private mood: Mood = "calm";
  private clock = 0;
  private xfade = 1;

  private breathPhase = 0;
  private bobPhase = 0;
  private tailPhase = 0;
  private twitchPhase = 0;

  private lookActive = false;
  private lookYawGoal = 0;
  private lookPitchGoal = 0;

  private eventKind: EventKind = "none";
  private eventStart = 0;
  private eventA = 0;
  private eventB = 0;
  private nextEvent: number;
  private nextBlink: number;
  private blinkStart = -10;
  private tiltFrom = 3;
  private tiltTo = 3;
  private tiltStart = -10;

  constructor(private readonly random: () => number) {
    const b = this.bank;
    ROT_BONES.forEach((_, i) => {
      const [w, z] = BONE_SPRING[i]!;
      for (let a = 0; a < 3; a++) {
        b.w[i * 3 + a] = w;
        b.zeta[i * 3 + a] = z;
      }
    });
    for (let a = 0; a < 3; a++) {
      b.w[CH.pos + a] = 12;
      b.zeta[CH.pos + a] = 0.75;
    }
    b.w[CH.lidL] = b.w[CH.lidR] = 30;
    b.w[CH.dilL] = b.w[CH.dilR] = 10;
    b.w[CH.glow] = b.w[CH.rim] = b.w[CH.eye] = 6;
    b.w[CH.fade] = 4;
    b.w[CH.halo] = 5;
    b.w[CH.keepL] = b.w[CH.keepR] = 24;
    // rest values: the bind pose (eyes open, calm pupils, standard glow)
    for (const c of [CH.lidL, CH.lidR, CH.dilL, CH.dilR, CH.glow, CH.rim, CH.fade, CH.eye, CH.halo, CH.keepL, CH.keepR]) b.val[c] = 1;
    this.pw.val[0] = 1;
    this.pw.w.fill(3.5);
    this.mw.val[0] = 1;
    this.mw.w.fill(2.5);
    this.look.w[0] = this.look.w[1] = 9;
    this.look.w[2] = 4;
    this.nextEvent = 2 + 2.5 * random();
    this.nextBlink = 3 + 3 * random();
    // initial targets = current values, so the first cross-fade starts from rest
    this.bank.goal.set(this.bank.val);
  }

  currentAction(): Action {
    return this.gesture ?? this.resting;
  }

  /** Sprung mood weights in MOOD order (calm, curious, playful, sleepy, wary). */
  moodWeights(): Float64Array {
    return this.mw.val;
  }

  play(action: Action): void {
    this.snapshot.set(this.bank.goal);
    this.xfade = 0;
    if (action === "idle" || action === "curl_sleep" || action === "hide") {
      if (action !== this.resting) {
        this.pw.w.fill(action === "curl_sleep" ? 2.4 : action === "hide" ? 4.5 : 3);
      }
      this.resting = action;
      this.gesture = null;
      return;
    }
    const wasResting = this.resting;
    this.gestureFrom = wasResting;
    this.gesture = action;
    this.gt = 0;
    if (action === "wake" || action === "peek") {
      this.resting = "idle";
      this.pw.w.fill(action === "peek" && wasResting === "hide" ? 1.7 : 3);
      return;
    }
    // one-shots from sleep wake first (and curl back up afterwards)
    if (wasResting === "curl_sleep") {
      this.gt = -WAKE_LEAD;
      this.pw.w.fill(3.2);
    } else this.pw.w.fill(3.5);
  }

  setMood(mood: Mood): void {
    this.mood = mood;
  }

  /** Look goal in degrees (already clamped and faded for targets behind or overhead), or null. */
  setLook(yaw: number, pitch: number, active: boolean): void {
    this.lookActive = active;
    if (active) {
      this.lookYawGoal = yaw;
      this.lookPitchGoal = pitch;
    }
  }

  step(dt: number): void {
    if (dt <= 0) return;
    this.clock += dt;
    const c = this.clock;
    this.xfade = Math.min(1, this.xfade + dt / XFADE);

    // gesture clock
    if (this.gesture) {
      this.gt += dt;
      if (this.gt >= (DURATION[this.gesture] ?? 0)) this.gesture = null;
    }

    // posture and mood weights
    const resting = this.resting;
    const g = this.gesture;
    const oneShot = g !== null && g !== "wake" && g !== "peek";
    for (let i = 0; i < 3; i++) {
      let goal = RESTING[i] === resting ? 1 : 0;
      if (oneShot && resting === "curl_sleep") goal = i === 0 ? 1 : 0;
      if (oneShot && resting === "hide") goal = i === 0 ? 0.55 : i === 2 ? 0.45 : 0;
      this.pw.goal[i] = goal;
    }
    this.pw.step(dt);
    for (let i = 0; i < 5; i++) this.mw.goal[i] = MOOD_LIST[i] === this.mood ? 1 : 0;
    this.mw.step(dt);
    const pIdle = this.pw.val[0]!, pCurl = this.pw.val[1]!, pHide = this.pw.val[2]!;

    // integrated phases
    let breathHz = 0, breathAmp = 0, bobHz = 0, bobAmp = 0, tailHz = 0, tailAmp = 0, gap = 0;
    MOOD_LIST.forEach((m, i) => {
      const d = this.moods[m];
      const w = this.mw.val[i]!;
      breathHz += d.breathHz * w;
      breathAmp += d.breathAmp * w;
      bobHz += d.bobHz * w;
      bobAmp += d.bobAmp * w;
      tailHz += d.tailHz * w;
      tailAmp += d.tailAmp * w;
      gap += d.gap * w;
    });
    breathHz = breathHz * (1 - pCurl) + 0.14 * pCurl;
    breathAmp = breathAmp * (1 - pCurl) + 2.2 * pCurl;
    this.breathPhase = (this.breathPhase + TAU * breathHz * dt) % TAU;
    this.bobPhase = (this.bobPhase + TAU * bobHz * dt) % TAU;
    this.tailPhase = (this.tailPhase + TAU * tailHz * dt) % TAU;
    this.twitchPhase = (this.twitchPhase + TAU * 1.3 * dt) % TAU;

    // ── build the target ──
    const T = this.target.clear();
    T.addScaled(this.postures[0]!, pIdle);
    T.addScaled(this.postures[1]!, pCurl);
    T.addScaled(this.postures[2]!, pHide);
    const moodBody = pIdle + 0.3 * (1 - pIdle);
    let glowMood = 0;
    MOOD_LIST.forEach((m, i) => {
      const w = this.mw.val[i]!;
      const d = this.moods[m];
      T.addScaled(d.pose, w * moodBody, false);
      T.open += d.pose.open * w * pIdle;
      T.dil += d.pose.dil * w * (pIdle + 0.5 * pHide);
      glowMood += MOOD_GLOW[m].level * w;
    });
    T.glow *= glowMood;
    T.rim *= 0.6 + 0.4 * glowMood;

    // breathing, hover bob, tail drift
    const br = Math.sin(this.breathPhase) * breathAmp;
    T.r(B.body_2, 0.7 * br, 0, 0).r(B.body_3, -0.25 * br, 0, 0).r(B.head, -0.3 * br, 0, 0);
    T.pair(B.ear_l, B.ear_r, 0.4 * br, 0, 0);
    T.glow += 0.05 * br * pCurl;
    const bob = Math.sin(this.bobPhase);
    T.p(0, bobAmp * bob * (1 - 0.6 * pCurl - 0.6 * pHide), 0);
    const tp = this.tailPhase;
    T.r(B.tail_3, 0, 2.5 * tailAmp * Math.sin(tp), 0)
      .r(B.tail_4, 0, 3 * tailAmp * Math.sin(tp - 0.6), 0)
      .r(B.tail_5, 0, 0, -3 * tailAmp * Math.sin(tp - 1.2))
      .r(B.tail_6, 0, 0, -4 * tailAmp * Math.sin(tp - 1.8));
    const wary = this.mw.val[4]!;
    if (wary > 0.01) T.r(B.tail_6, 0, 0, 7 * wary * Math.sin(this.twitchPhase) * Math.max(0, Math.sin(this.twitchPhase * 0.23)));

    // the current action
    if (g) this.gestureLayer(T, g, this.gt, this.gestureFrom);

    // idle events and blinks
    this.events(T, c, gap);

    // look layer
    this.lookLayer(T, dt, pIdle, pCurl, pHide);

    // follow-through: ears and tail lag behind their parents' motion
    const vel = this.bank.vel;
    const headVx = vel[B.head * 3]! + vel[B.body_3 * 3]!;
    const headVy = vel[B.head * 3 + 1]! + vel[B.body_3 * 3 + 1]!;
    const headVz = vel[B.head * 3 + 2]!;
    T.pair(B.ear_l, B.ear_r, -0.05 * headVx, 0, 0);
    T.r(B.ear_l, 0, -0.04 * headVy, -0.04 * headVz).r(B.ear_r, 0, -0.04 * headVy, -0.04 * headVz);
    const bodyVy = vel[B.body_2 * 3 + 1]! + vel[B.body_1 * 3 + 1]!;
    const liftV = vel[CH.pos + 1]!;
    T.r(B.tail_3, 0, -0.06 * bodyVy, 0).r(B.tail_5, -2.5 * liftV, 0, 0.05 * bodyVy).r(B.tail_6, -3 * liftV, 0, 0.06 * bodyVy);

    this.writeGoals(T);
    this.bank.step(dt);
  }

  /** Converts the target pose into channel goals (with the play cross-fade). */
  private writeGoals(T: Pose): void {
    const goal = this.bank.goal;
    for (let i = 0; i < NROT + 3; i++) goal[i] = T.v[i]!;
    // eyes: gaze offsets on both eye bones, clamped to the lens
    for (const e of [B.eye_l, B.eye_r]) {
      goal[e * 3] = clamp(goal[e * 3]! - T.eyePitch, -EYE.maxPitch, EYE.maxPitch);
      goal[e * 3 + 1] = clamp(goal[e * 3 + 1]! + T.eyeYaw, -EYE.maxYaw, EYE.maxYaw);
      goal[e * 3 + 2] = 0;
    }
    // never above 1: a lid scale over 1 stretches the lens out through the skin round the socket
    const open = clamp(T.open, 0.3, 1);
    const closure = clamp(T.closure, 0, 1);
    const lid = open + (EYE.shut - open) * closure;
    goal[CH.lidL] = lid;
    goal[CH.lidR] = lid;
    // the pupil shrinks away as the lids close, so a shut eye is one clean glowing line
    const keep = sm((lid - EYE.shut - 0.12) / 0.4);
    goal[CH.keepL] = keep;
    goal[CH.keepR] = keep;
    const dil = clamp(T.dil, 0.62, 2.3);
    goal[CH.dilL] = dil;
    goal[CH.dilR] = dil;
    goal[CH.glow] = Math.max(0.1, T.glow);
    goal[CH.rim] = Math.max(0.1, T.rim);
    goal[CH.fade] = clamp(T.fade, 0.2, 1);
    goal[CH.eye] = Math.max(0.3, T.eye);
    goal[CH.halo] = Math.max(0.1, T.halo);
    if (this.xfade < 1) {
      const k = sm(this.xfade);
      for (let i = 0; i < CH.count; i++) goal[i] = this.snapshot[i]! + (goal[i]! - this.snapshot[i]!) * k;
    }
  }

  // ── Look ──────────────────────────────────────────────────────────────────────────────────────

  private lookLayer(T: Pose, dt: number, pIdle: number, pCurl: number, pHide: number): void {
    const L = this.look;
    L.goal[0] = this.lookActive ? this.lookYawGoal : 0;
    L.goal[1] = this.lookActive ? this.lookPitchGoal : 0;
    L.goal[2] = this.lookActive ? 1 : 0;
    L.step(dt);
    const w = L.val[2]!;
    if (w < 1e-4) return;
    const yaw = L.val[0]! * w;
    const pitch = L.val[1]! * w;
    const g = this.gesture;
    let headShare = pIdle + 0.35 * pHide;
    if (g === "look_around" || g === "stretch") headShare *= 0.15;
    else if (g === "startle" || g === "wake") headShare *= 0.5;
    const eyeShare = 1 - pCurl;
    T.r(B.head, clamp(-0.55 * pitch, -22, 22) * headShare, clamp(0.6 * yaw, -40, 40) * headShare, 0);
    T.r(B.body_3, -0.15 * pitch * headShare, 0.22 * yaw * headShare, 0);
    T.r(B.body_2, 0, 0.1 * yaw * headShare, 0);
    // eyes fix the target against where the head actually points now (they lead, then recentre)
    const v = this.bank.val;
    const headYaw = v[B.body_1 * 3 + 1]! + v[B.body_2 * 3 + 1]! + v[B.body_3 * 3 + 1]! + v[B.head * 3 + 1]!;
    const headPitchUp = -(v[B.body_1 * 3]! + v[B.body_2 * 3]! + v[B.body_3 * 3]! + v[B.head * 3]!);
    T.eyeYaw += (yaw - headYaw * w) * eyeShare;
    T.eyePitch += (pitch - headPitchUp * w) * eyeShare;
  }

  // ── Idle events ───────────────────────────────────────────────────────────────────────────────

  private events(T: Pose, c: number, gap: number): void {
    const random = this.random;
    const calmIdle = this.gesture === null && this.resting === "idle";
    // ordinary blinks (any time the eyes are open)
    if (c >= this.nextBlink) {
      if (this.resting !== "curl_sleep") this.blinkStart = c;
      const dbl = random() < 0.15;
      this.nextBlink = c + (dbl ? 0.45 : (2.8 + 4.2 * random()) * (0.6 + 0.4 * gap));
    }
    T.closure = Math.max(T.closure, bump(c - this.blinkStart, 0, 0.08, 0.3));

    // one deliberate thing at a time
    if (calmIdle && c >= this.nextEvent && this.eventKind === "none") {
      const odds = EVENT_ODDS[this.mood];
      let total = 0;
      for (const o of odds) total += o;
      let r = random() * total;
      let kind: EventKind = "slow_blink";
      for (let i = 0; i < EVENT_KINDS.length; i++) {
        r -= odds[i]!;
        if (r < 0) {
          kind = EVENT_KINDS[i]!;
          break;
        }
      }
      this.eventKind = kind;
      this.eventStart = c;
      this.eventA = random();
      this.eventB = random();
      if (kind === "tilt") {
        this.tiltFrom = this.tiltNow(c);
        this.tiltTo = -3 + 10 * this.eventA;
        this.tiltStart = c;
      }
    }
    if (this.eventKind !== "none") {
      const t = c - this.eventStart;
      const len = EVENT_LEN[this.eventKind];
      // an action or posture change cuts an event short (it fades out through its own envelope)
      const k = calmIdle ? 1 : 0;
      const a = this.eventA, b = this.eventB;
      switch (this.eventKind) {
        case "slow_blink":
          T.closure = Math.max(T.closure, k * env(t, 0.05, 0.42, 0.75, 1.35));
          break;
        case "ear_flick": {
          const left = a < 0.5;
          const f = bump(t, 0, 0.06, 0.24) + (b < 0.35 ? bump(t, 0.24, 0.3, 0.48) : 0);
          T.r(left ? B.ear_l : B.ear_r, -26 * f * k, 0, (left ? -10 : 10) * f * k);
          break;
        }
        case "tail_curl": {
          const e = env(t, 0.1, 0.8, 1.2, 1.95) * k;
          T.r(B.tail_5, 6 * e, 0, -14 * e).r(B.tail_6, 10 * e, 0, -34 * e);
          break;
        }
        case "glance": {
          const e = env(t, 0, 0.12, 1.6 + 0.5 * b, 1.75 + 0.45 * b) * k;
          const yaw = (a < 0.5 ? -1 : 1) * (6 + 6 * b);
          const pitch = -3 + 7 * a;
          T.eyeYaw += yaw * e;
          T.eyePitch += pitch * e;
          T.r(B.head, -pitch * 0.25 * e, yaw * 0.35 * e, 0);
          break;
        }
        case "paw_shift": {
          const left = a < 0.5;
          const e = bump(t, 0.05, 0.4, 0.95) * k;
          T.r(left ? B.leg_l : B.leg_r, -14 * e, 0, 0).r(left ? B.paw_l : B.paw_r, 16 * e, 0, 0);
          break;
        }
        default:
          break;
      }
      if (t >= len) {
        this.eventKind = "none";
        this.nextEvent = c + (2.2 + 3.6 * random()) * gap;
      }
    }
    if (!calmIdle && this.eventKind === "none") this.nextEvent = Math.max(this.nextEvent, c + 1.5);
    T.r(B.head, 0, 0, this.tiltNow(c) - 3);
  }

  /** The idle head roll baseline (starts at the rest 3° and drifts with "tilt" events). */
  private tiltNow(c: number): number {
    return this.tiltFrom + (this.tiltTo - this.tiltFrom) * ramp(c - this.tiltStart, 0, 1.2);
  }

  // ── Actions ───────────────────────────────────────────────────────────────────────────────────

  private gestureLayer(T: Pose, g: Action, t: number, from: Resting): void {
    switch (g) {
      case "look_around": {
        const yaw = 38 * ramp(t, 0.15, 0.85) - 76 * ramp(t, 1.5, 2.45) + 38 * ramp(t, 2.85, 3.45);
        T.r(B.head, -5 * env(t, 0.1, 0.6, 3.0, 3.5), 0.7 * yaw, 0);
        T.r(B.body_3, 0, 0.2 * yaw, 0).r(B.body_2, 0, 0.1 * yaw, 0);
        T.eyeYaw += 12 * bump(t, 0, 0.12, 0.85) - 12 * bump(t, 1.38, 1.5, 2.45) + 10 * bump(t, 2.75, 2.87, 3.45);
        T.r(B.ear_l, 0, 0.25 * yaw, 0).r(B.ear_r, 0, 0.25 * yaw, 0);
        T.r(B.tail_6, 0, 0, -16 * bump(t, 1.4, 1.8, 2.5));
        break;
      }
      case "acknowledge": {
        const e = env(t, 0, 0.22, 1.45, 1.9);
        T.pair(B.ear_l, B.ear_r, 12 * e - 6 * bump(t, 0, 0.06, 0.14), 0, 6 * e);
        T.r(B.head, 7 * bump(t, 0.45, 0.72, 1.15), 0, 9 * env(t, 0.12, 0.5, 1.4, 1.9));
        T.r(B.body_2, 3 * env(t, 0.1, 0.5, 1.3, 1.8), 0, 0);
        T.closure = Math.max(T.closure, env(t, 0.34, 0.56, 0.92, 1.4));
        T.glow += 0.2 * env(t, 0.3, 0.6, 1.1, 1.8);
        T.dil += 0.2 * e;
        break;
      }
      case "paw_wave": {
        const lift = env(t, 0.18, 0.56, 1.72, 2.15);
        const shift = env(t, 0, 0.3, 1.9, 2.3);
        T.r(B.body_2, 0, 0, 6 * shift).p(-0.08 * shift, 0, 0);
        // the paw rises up and out beside the cheek (so it reads from the front), wrist bent
        T.r(B.leg_l, 8 * bump(t, 0, 0.1, 0.22) - 138 * lift, -10 * lift, 48 * lift);
        T.r(B.paw_l, 34 * lift, 0, 0);
        const wave = env(t, 0.5, 0.65, 1.5, 1.72) * Math.sin(TAU * 2.0 * (t - 0.5));
        T.r(B.paw_l, 0, 0, 28 * wave).r(B.leg_l, 0, 0, 8 * wave);
        T.r(B.head, -4 * lift, 0, -6 * lift);
        T.pair(B.ear_l, B.ear_r, 8 * lift, 0, 0);
        T.open -= 0.08 * lift;
        T.dil += 0.25 * lift;
        T.r(B.tail_6, 0, 0, -20 * env(t, 0.4, 0.9, 1.6, 2.1));
        break;
      }
      case "lean_in": {
        // a real forward lean (the head drops and comes closer, so it reads from the front too),
        // with a small curious tilt and the ears pricked forward
        const e = env(t, 0.16, 0.7, 1.85, 2.5);
        const a = bump(t, 0, 0.1, 0.24);
        T.p(0, 0, 0.7 * e - 0.1 * a);
        T.r(B.body_1, 10 * e - 2 * a, 0, 0).r(B.body_2, 26 * e - 5 * a, 0, 0).r(B.body_3, 6 * e, 0, 0).r(B.head, -32 * e, 0, 9 * e);
        T.pair(B.ear_l, B.ear_r, 18 * e, -8 * e, 0);
        T.open += 0.12 * e;
        T.dil += 0.45 * e;
        T.r(B.tail_5, 18 * e, 0, 0).r(B.tail_6, 28 * e, 0, 0);
        T.glow += 0.1 * e;
        break;
      }
      case "head_tilt": {
        const e = env(t, 0.1, 0.5, 1.35, 1.95);
        const a = bump(t, 0, 0.06, 0.16);
        T.r(B.head, 0, 6 * e, 22 * e - 4 * a).r(B.body_3, 0, 0, 5 * e);
        T.r(B.ear_l, 8 * e, 0, 0).r(B.ear_r, -4 * e, 0, 8 * e);
        T.open += 0.05 * e;
        T.dil += 0.3 * e;
        break;
      }
      case "startle": {
        const up = ramp(t, 0, 0.07) * (1 - ramp(t, 0.38, 1.0));
        const ears = env(t, 0, 0.06, 0.8, 1.35);
        T.p(0, 0.68 * up - 0.08 * bump(t, 0.7, 0.95, 1.35), -0.12 * up);
        T.r(B.body_1, -6 * up, 0, 0).r(B.body_2, -10 * up, 0, 0).r(B.head, -8 * up, 0, 0);
        T.pair(B.ear_l, B.ear_r, -55 * ears, 10 * ears, -18 * ears);
        T.r(B.tail_1, 28 * up, 0, 0).r(B.tail_4, -15 * up, 0, 0).r(B.tail_6, 0, 0, 20 * up);
        T.pair(B.leg_l, B.leg_r, -14 * up, 0, 0);
        T.open += 0.28 * ears;
        T.dil += 0.6 * ears;
        const flash = bump(t, 0, 0.06, 0.6);
        T.glow += 0.55 * flash;
        T.rim += 0.5 * flash;
        T.halo += 0.3 * flash;
        break;
      }
      case "stretch": {
        const e = env(t, 0.22, 0.85, 1.85, 2.5);
        const a = bump(t, 0, 0.14, 0.3);
        T.p(0, 0.05 * a - 0.1 * e, 0.18 * e);
        T.r(B.body_2, -4 * a + 30 * e, 0, 0).r(B.body_1, 6 * e, 0, 0).r(B.body_3, -14 * e, 0, 0);
        T.r(B.head, -28 * env(t, 0.3, 0.95, 1.8, 2.4), 0, 0);
        T.pair(B.leg_l, B.leg_r, -58 * e, 0, 0).pair(B.paw_l, B.paw_r, -25 * e, 0, 0);
        T.pair(B.ear_l, B.ear_r, -18 * e, 0, -8 * e);
        T.closure = Math.max(T.closure, env(t, 0.42, 0.72, 1.65, 2.05));
        const quiver = env(t, 0.8, 1.0, 1.7, 1.9) * Math.sin(TAU * 7 * t);
        T.r(B.tail_1, 22 * e, 0, 0).r(B.tail_4, -12 * e, 0, 0).r(B.tail_5, 0, 0, 3 * quiver).r(B.tail_6, 0, 0, 18 * e + 4 * quiver);
        T.glow += 0.08 * e;
        break;
      }
      case "wake": {
        if (from === "curl_sleep") {
          T.r(B.head, -16 * env(t, 0.45, 0.9, 1.35, 1.9), 0, 0);
          T.pair(B.leg_l, B.leg_r, -22 * env(t, 0.5, 0.95, 1.35, 1.9), 0, 0);
          T.closure = Math.max(T.closure, env(t, 1.08, 1.22, 1.32, 1.55));
          T.open -= 0.15 * env(t, 0, 0.5, 1.4, 2.0);
          T.r(B.ear_l, -20 * bump(t, 1.3, 1.38, 1.6), 0, 0);
        } else {
          const shake = env(t, 0.05, 0.2, 0.6, 0.9) * Math.sin(TAU * 2.5 * t);
          T.r(B.head, 0, 0, 6 * shake);
          T.pair(B.ear_l, B.ear_r, -12 * bump(t, 0.1, 0.2, 0.45), 0, 0);
          T.closure = Math.max(T.closure, bump(t, 0.9, 1.0, 1.25));
        }
        break;
      }
      case "peek": {
        const look = env(t, 0.1, 0.5, 1.6, 2.3);
        if (from === "hide") {
          T.eye += 0.3 * env(t, 0, 0.2, 1.6, 2.2);
          T.open += 0.15 * env(t, 0, 0.2, 1.5, 2.2);
          T.r(B.ear_r, -30 * env(t, 0, 0.05, 0.7, 1.25), 0, 0);
          // the head comes up first to look over the edge while the body is still low
          const over = env(t, 0.05, 0.4, 1.2, 1.9);
          T.r(B.body_3, -10 * over, 0, 0).r(B.head, -10 * over, 0, 0);
          T.p(0, 0.12 * env(t, 0.05, 0.45, 1.3, 2.0), 0);
        } else {
          const dip = env(t, 0, 0.3, 0.7, 1.5);
          T.p(0, -0.15 * dip, 0).r(B.body_2, 8 * dip, 0, 0);
          T.pair(B.ear_l, B.ear_r, -15 * dip, 8 * dip, 0);
        }
        T.r(B.head, -10 * look, 0, 0);
        T.eyeYaw += 10 * bump(t, 0.9, 1.05, 1.4) - 10 * bump(t, 1.45, 1.6, 2.0);
        T.dil += 0.4 * look;
        break;
      }
      default:
        break;
    }
  }
}
