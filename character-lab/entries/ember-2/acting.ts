/**
 * Ember's acting: turns the brain's state (posture weights, gesture, hop phase, walk), the mood,
 * the look target and the idle events into targets for every pose and face channel. Nothing here
 * moves a bone: the targets go through the spring bank (`math.ts`), so any action can interrupt any
 * other without a pop, and the loose parts (ears, tail) are under-damped so they overshoot and
 * settle after everything else. The gestures and moods are entry B's, re-staged for a cat with a
 * whole body.
 *
 * Timing (pass A of the animation polish). Each gesture has a timing profile (`PROFILE`, built from
 * `Move`s in `math.ts`): a small move the other way first, a quick main move that arrives a few
 * percent past its pose, a settle, a held pose, an eased release. The profile is only the target;
 * while a gesture runs the body's springs are quickened so they follow it, and they still carry the
 * pose, so a profile can be cut off anywhere. Parts take the profile a little apart (head, then
 * chest, then hips, the tail last), and every gesture's key pose uses ears, body line and tail, so
 * each has its own outline.
 *
 * Soft body: two more channels, a squash-and-stretch of the whole cat and one of the head. They
 * answer to how fast the head rises or sinks and to what a gesture asks, and they are loose springs,
 * so a stop ends in a short wobble. `index.ts` applies them with the volume kept.
 *
 * Eyes: the gaze is a fixation that jumps and rests. Where the eyes want to be is kept in the cat's
 * frame, so they arrive before the head and hold while the head catches up; a big head turn takes a
 * blink with it; the lids follow the gaze up and down. With something to look at, each mood holds
 * its gaze in its own way (`ATTENTION`).
 *
 * Changes of posture (pass B): the parts of the body do not change posture together. Each group
 * (haunches with the loin, the front, the head, the tail) follows the brain's posture weights with
 * its own lag, a different one for each change (`STAGING`): sitting down, the haunches go down
 * first, the front settles after them and the tail wraps last; getting up is the reverse (the tail
 * and the front go first and the haunches rise last); lying down, the front goes first and the tail
 * last; waking, hiding and peeking each have their order. The lags are springs, so any change can
 * reverse half-way.
 *
 * The walk's carriage (pass B): on its way somewhere the cat carries itself for its walk's style:
 * low with the head out and level and the tail low for the stalk, the head and tail down for the
 * heavy sleepy walk, the tail up for the trot. While it shifts its weight for the first step its head
 * already turns toward where it is going.
 *
 * Angles are degrees: pitch (+ nose down), yaw (+ to the cat's left), roll (+ tips the top to the
 * cat's right). Lengths are design centimetres (scaled by the solver's caller).
 */
import type { Action, Mood, StageInfo } from "../../src/api";
import type { Brain } from "./brain";
import { CROUCH, HIDE, LIE, SIT, STAND, STRETCH, TAIL_SEGMENTS, type Posture } from "./design";
import { GROOM, Idle, LIVE, M, MOTE, WATCH_BAT_SECONDS, WATCH_SECONDS, type IdleHost, type IdleState } from "./idle";
import { DEG, Spring, TAU, bump, clamp, deadZone, env, mix, sat, snapEase, soft, ss, track, type Move, type SpringBank } from "./math";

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
  /** Soft body: stretch (+) or squash (−) of the whole cat, and of the head on top of it. */
  squash: 55 + 2 * N, headSq: 56 + 2 * N,
} as const;
export const CHANNELS = 57 + 2 * N;
const POSE_CHANNELS = CH.lidU;

/** Lid slant that makes a part-closed upper lid lie level on the tilted eyes (a frown otherwise). */
const LID_LEVEL = -0.14;
/** The thinnest pupil ("needle" in wary and startle): still 2.7 mm wide on a 7 cm cat. */
const PUPIL_MIN = 0.085;
const PUPIL_CALM = 0.11;
/** How often the playful mood's slow sway goes back and forth, per second (0.8 read as sped up on the Go). */
const PLAYFUL_SWAY_HZ = 0.3;

/**
 * Timing profiles, seconds from the start of the gesture. Each is the gesture's main amount: 0 at
 * rest, 1 in its key pose (look_around: +1 looking to its left, −1 to its right). The first move of
 * each has the anticipation and the overshoot; the last is the release.
 */
const PROFILE = {
  look_around: [
    { t0: 0.02, tGo: 0.12, tHit: 0.39, tSet: 0.56, to: 1, ant: 0.16, over: 0.09 },
    { t0: 1.2, tGo: 1.3, tHit: 1.68, tSet: 1.88, to: -1, ant: 0.05, over: 0.05 },
    { t0: 2.44, tGo: 2.5, tHit: 2.84, tSet: 3.02, to: 0, ant: 0.03, over: 0.05 },
  ],
  acknowledge: [
    { t0: 0, tGo: 0.1, tHit: 0.26, tSet: 0.44, to: 1, ant: 0.08, over: 0.05 },
    { t0: 1.2, tGo: 1.24, tHit: 1.66, tSet: 1.78, to: 0, over: 0.04, soft: true },
  ],
  paw_wave: [
    { t0: 0, tGo: 0.12, tHit: 0.46, tSet: 0.62, to: 1, ant: 0.14, over: 0.1 },
    { t0: 1.9, tGo: 1.94, tHit: 2.3, tSet: 2.44, to: 0, over: 0.03, soft: true },
  ],
  lean_in: [
    { t0: 0, tGo: 0.2, tHit: 0.52, tSet: 0.72, to: 1, ant: 0.16, over: 0.08 },
    { t0: 1.6, tGo: 1.66, tHit: 2.2, tSet: 2.36, to: 0, over: 0.03, soft: true },
  ],
  head_tilt: [
    { t0: 0, tGo: 0.11, tHit: 0.31, tSet: 0.5, to: 1, ant: 0.16, over: 0.09 },
    { t0: 1.18, tGo: 1.22, tHit: 1.6, tSet: 1.74, to: 0, over: 0.04, soft: true },
  ],
  /** Waking: the rise from the loaf carries on into an upward stretch (the gesture starts as it comes up to sitting). */
  wake: [
    { t0: 0, tGo: 0.04, tHit: 0.44, tSet: 0.62, to: 1, over: 0.07 },
    { t0: 1.1, tGo: 1.15, tHit: 1.75, tSet: 1.9, to: 0, over: 0.04, soft: true },
  ],
  /** Peeking from hiding: the head and one ear come up over the paws first (seconds from the start of the cautious rise). */
  peek: [
    { t0: 0.02, tGo: 0.1, tHit: 0.32, tSet: 0.48, to: 1, ant: 0.1, over: 0.08 },
    { t0: 1.36, tGo: 1.44, tHit: 2.0, tSet: 2.1, to: 0, soft: true },
  ],
} as const satisfies Record<string, readonly Move[]>;

/**
 * Tail shapes a gesture can take the sitting tail toward (bends per joint, like a posture's). Both
 * leave the rump round the haunch as the resting tail does. FLAG: it stands up early and tall beside
 * the cat with a small hook, a cat's greeting. LAID: the J is laid down flat on the board and wraps
 * on round toward the front paws, the tail of a cat that is intent on something.
 */
const TAIL_FLAG = { p: [-17, 9, 0, 30, 44, 18, 0, 0, 4, 0], y: [68, 26, 20, 12, 4, 0, 0, -6, 14, 30] } as const;
const TAIL_LAID = { p: [-17, 9, 0, -3, -4, -3, 2, 0, 2, 6], y: [68, 26, 20, 20, 22, 22, 14, 16, 18, 16] } as const;

/**
 * How each mood holds its gaze when there is something to look at. `latency`: seconds before the
 * eyes go to something new. `stay`: how long they rest on it (0 = as long as it is there). `off`:
 * how long they are away before they come back by themselves. `stir`: how far (degrees) it must
 * move while they are away to bring them back at once. `head`: how much of the turn the head takes.
 * `headLag`: how long the head waits after the eyes.
 */
const ATTENTION: Record<Mood, { latency: number; stay: readonly [number, number]; off: readonly [number, number]; stir: number; head: number; headLag: number }> = {
  calm: { latency: 0.16, stay: [3.2, 5.0], off: [6, 10], stir: 7, head: 0.85, headLag: 0.16 },
  curious: { latency: 0.08, stay: [0, 0], off: [0, 0], stir: 0, head: 1, headLag: 0.1 },
  playful: { latency: 0.06, stay: [0, 0], off: [0, 0], stir: 0, head: 1, headLag: 0.07 },
  sleepy: { latency: 0.9, stay: [2.0, 3.2], off: [5, 9], stir: 20, head: 0.6, headLag: 0.55 },
  wary: { latency: 0.3, stay: [0.7, 1.3], off: [1.4, 2.8], stir: 14, head: 0.25, headLag: 0.2 },
};

/** Gaze units: one unit of sideways gaze is this many degrees of eye turn, one of upward gaze this many. */
const EYE_YAW = 26;
const EYE_PITCH = 40;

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
  // the eyes jump: a change of gaze is over in about 0.07 s
  set(CH.gazeX, 2, 11, 1, 0.012);
  set(CH.eyeGlow, 1, 2.5, 1);
  set(CH.bodyGlow, 2, 1.6, 1, 0.05);
  set(CH.heart, 1, 1.8, 1, 0.05);
  set(CH.ember, 1, 2, 1, 0.05);
  set(CH.light, 1, 1.8, 1, 0.05);
  set(CH.rimPower, 1, 1.5, 1, 0.05);
  set(CH.lineCurve, 1, 3, 1, 0.05);
  set(CH.tintCurious, 4, 0.8, 1, 0.05);
  set(CH.pool, 1, 1.6, 1, 0.05);
  // the soft body is loose: it overshoots and wobbles out in about half a second
  set(CH.squash, 1, 3.1, 0.34, 0.03);
  set(CH.headSq, 1, 3.8, 0.3, 0.03);
}

const POSTURES: Posture[] = [SIT, HIDE, LIE, CROUCH, STRETCH];

/**
 * Posture changes in stages (pass B): how long (half-life, seconds) each part of the body lags the
 * brain's posture weights, for each change. Groups: haunch (hips, pelvis, loin, hind feet), front
 * (chest and neck), head, tail. `down` / `up`: from standing into a posture, and back up;
 * `lie` / `wake`: from sitting to lying and back; `hide` / `unhide`: into hiding and out of it.
 */
const STAGING = {
  down: { haunch: 0, front: 0.1, head: 0.1, tail: 0.26 },
  up: { haunch: 0.1, front: 0.04, head: 0, tail: 0 },
  lie: { haunch: 0.16, front: 0, head: 0.12, tail: 0.3 },
  wake: { haunch: 0.14, front: 0.06, head: 0, tail: 0.24 },
  hide: { haunch: 0.1, front: 0.03, head: 0, tail: 0.2 },
  unhide: { haunch: 0.24, front: 0.14, head: 0, tail: 0.34 },
} as const;
type StageGroup = keyof (typeof STAGING)["down"];
const STAGE_GROUPS: readonly StageGroup[] = ["haunch", "front", "head", "tail"];
/** The same per group as numbers: down, up, lie, wake, hide, unhide. */
const STAGE_ROWS = STAGE_GROUPS.map((g) => [STAGING.down[g], STAGING.up[g], STAGING.lie[g], STAGING.wake[g], STAGING.hide[g], STAGING.unhide[g]] as const);

/** One part of the body following the posture weights: how far down it is, and in which posture (sit, hide, lie). */
class Staged {
  readonly down = new Spring(0);
  readonly comp = [new Spring(1), new Spring(0), new Spring(0)];
  /** The weights this part takes now: sit, hide, lie; and the same less the stretch. */
  readonly w = [0, 0, 0];
  readonly wu = [0, 0, 0];
}

/** A point the pose solver keeps up to date (the cat's frame, cm). */
interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export class Acting implements IdleHost {
  private mood: Mood = "calm";
  private clock = 0;
  private breath = 0;
  private drift = 0;
  private restT = 10;
  private lastRest = "idle";
  hasLook = false;
  /** Look target relative to the head, in the cat's frame, cm. */
  lookX = 0;
  lookY = 0;
  lookZ = 0;
  /** The idle schedule, the moment that is playing, the mote and what the cat last heard (see `idle.ts`). */
  readonly idle: Idle;
  private readonly state: IdleState = { settled: false, restT: 0, hasLook: false, eyesTaken: false, headX: 0, headY: 0, headZ: 0 };
  /** True when an idle moment, the kneading or the hearing asked something of the face last update. */
  private mAny = false;
  // What an idle moment asks of the face and of the eyes this update (cleared every update):
  // a blink, a lid level, wide eyes, the pupils, a gaze offset, the soft body, the glow, and its own
  // look point (from the head, in the cat's frame, cm; `mLook` the eyes, `mLookHead` the head's share).
  private mBlink = 0;
  private mLid = 0;
  private mOpen = 0;
  private mPupil = 0;
  private mGazeX = 0;
  private mGazeY = 0;
  private mSquash = 0;
  private mHeadSq = 0;
  private mEmber = 0;
  private mHeart = 0;
  private mLook = 0;
  private mLookHead = 0;
  private mLx = 0;
  private mLy = 0;
  private mLz = 1;
  /** How much it is kneading (it follows the brain's kneading step, and fades when that is cut off), and how fast that is changing. */
  private kneadAmt = 0;
  private kneadVel = 0;
  private T: Float64Array = new Float64Array(0);
  private readonly staged = STAGE_GROUPS.map(() => new Staged());
  /** How fast the head centre is rising (design cm/s), from the last pose (set by index.ts). */
  headVy = 0;
  // eyes: where the gaze rests (the cat's frame, gaze units), and for how long it has
  private fixX = 0;
  private fixY = 0;
  private fixT = 10;
  private dwell = 0.7;
  /** Seconds since the blink that went with the last big head turn. */
  private turnBlinkT = 10;
  // attention to the look target
  private hadLook = false;
  private attOn = false;
  private attFirst = false;
  private attT = 0;
  private attFor = 0;
  private attYaw = 0;
  private attPitch = 0;
  private headOn = false;
  private headKick = 10;
  /** A small generator of its own for the eyes, so the idle moments keep their order. */
  private eyeSeed = 0x2f6e2b1;
  private eyeRandom(): number {
    this.eyeSeed = (Math.imul(this.eyeSeed, 1664525) + 1013904223) | 0;
    return (this.eyeSeed >>> 8) / 16777216;
  }

  /**
   * `headC`, `tailTip`: where the head centre and the tail tip are in the cat's frame, as posed
   * last (the solver's own points, read when an idle moment looks at something).
   */
  constructor(random: () => number, stage: StageInfo, k: number, private readonly headC: Point, private readonly tailTip: Point) {
    this.idle = new Idle(random, stage, k);
  }

  /** What the idle scheduler asks about the cat (only while a moment plays or one is due). */
  idleState(br: Brain): IdleState {
    const st = this.state;
    const b = br.body;
    const cs = Math.cos(b.heading);
    const sn = Math.sin(b.heading);
    const hc = this.headC;
    st.settled = !br.busy() && br.resting === "idle" && br.visible && br.hopPhase === "none" && br.sit.x > 0.97 && br.stretch.x < 0.02 && br.travel.x < 0.02 && Math.abs(br.walkAmt.x) < 0.02;
    st.restT = this.restT;
    st.hasLook = this.hasLook;
    st.eyesTaken = this.hasLook && (this.attOn || this.attFirst || !this.hadLook);
    st.headX = b.x + sn * hc.z + cs * hc.x;
    st.headY = hc.y;
    st.headZ = b.z + cs * hc.z - sn * hc.x;
    return st;
  }

  /**
   * A sound from `yaw` degrees to the cat's left of straight ahead, `strength` 0..1 (a goal only;
   * see `Idle.hear`).
   */
  hear(yaw: number, strength: number): void {
    this.idle.hear(yaw, strength);
  }

  setMood(mood: Mood): void {
    this.mood = mood;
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
   * Both ears: forward tilt and outward flattening. What every part of the acting asks for is added
   * up and applied once (`applyEars`): an ear beside a wall only flattens as far as there is room
   * for it, however many things ask it to, and what it cannot do outward it lays back instead.
   */
  private ears(fwd: number, out: number): void {
    this.earFwd += fwd;
    if (out > 0) this.earOutAsk += out;
    else this.earInAsk += out;
  }
  private earFwd = 0;
  private earOutAsk = 0;
  private earInAsk = 0;
  private applyEars(): void {
    const fwd = this.earFwd;
    const out = this.earOutAsk;
    // (only what asks them outward is limited; what draws them together is added afterwards, so
    // it takes some of the outward away and leaves the wall more room)
    const l = this.earOut[0] * Math.tanh(out / Math.max(this.earOut[0], 1e-3));
    const r = this.earOut[1] * Math.tanh(out / Math.max(this.earOut[1], 1e-3));
    this.add3(CH.earL, fwd - 0.5 * (out - l), 0, -(l + this.earInAsk));
    this.add3(CH.earR, fwd - 0.5 * (out - r), 0, r + this.earInAsk);
    this.earFwd = 0;
    this.earOutAsk = 0;
    this.earInAsk = 0;
  }
  /** How far each ear (left, right) may flatten outward, degrees. */
  private readonly earOut: [number, number] = [90, 90];
  /** How much of a sideways tail wave there is room for (0..1), and of a move backward. */
  private tailFree = 1;
  private backFree = 1;
  /** How much of a lean toward the cat's left / right there is room for (0..1), and of growing wider. */
  private freeL = 1;
  private freeR = 1;
  private wideFree = 1;
  /** Raises the whole tail from its root (degrees spread over the first joints). */
  private tailLift(a: number): void {
    this.add(CH.tailP, 0.5 * a);
    this.add(CH.tailP + 1, 0.3 * a);
    this.add(CH.tailP + 2, 0.2 * a);
  }
  /** Bends the upper half of the tail over forward: a lower question mark that reaches no further back. */
  private tailHook(a: number): void {
    this.add(CH.tailP + 6, 0.7 * a);
    this.add(CH.tailP + 7, a);
    this.add(CH.tailP + 8, a);
    this.add(CH.tailP + 9, 0.8 * a);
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

  /**
   * More of the sitting tail stands up (the bend that raises it moves toward the root): a taller J,
   * standing where the resting one stands, so it needs no more room beside the cat.
   */
  private tailStand(a: number): void {
    this.add(CH.tailP + 4, 0.5 * a);
    this.add(CH.tailP + 5, 0.5 * a);
    this.add(CH.tailP + 6, -0.45 * a);
    this.add(CH.tailP + 7, -0.55 * a);
  }
  /**
   * Takes the tail toward a shape by `w` (0..1). The bends that raise it lead and the bends that
   * uncurl it follow, so on the way it never swings out wide.
   */
  private tailTo(shape: { readonly p: readonly number[]; readonly y: readonly number[] }, w: number): void {
    if (w <= 0) return;
    const T = this.T;
    const wp = ss(0, 0.62, w);
    const wy = ss(0.25, 1, w);
    for (let i = 0; i < N; i++) {
      T[CH.tailP + i] = mix(T[CH.tailP + i]!, shape.p[i]!, wp);
      T[CH.tailY + i] = mix(T[CH.tailY + i]!, shape.y[i]!, wy);
    }
  }
  /** Quickens the springs of the body (hips, spine, neck, head) for this update, so they follow a profile. */
  private quicken(bank: SpringBank, r: number): void {
    for (let c = CH.hipX; c < CH.earL; c++) bank.rate[c] = bank.rate[c]! * r;
  }

  /**
   * Attention to the look target (see `ATTENTION`): whether the eyes are on it and whether the head
   * follows. `yaw`, `pitch`: where it is from the head, degrees.
   */
  private attend(dt: number, mood: Mood, look: boolean, yaw: number, pitch: number): void {
    const A = ATTENTION[mood];
    this.headKick += dt;
    if (!look) {
      this.hadLook = false;
      this.attOn = false;
      this.headOn = false;
      return;
    }
    const between = (r: readonly [number, number]) => r[0] + (r[1] - r[0]) * this.eyeRandom();
    if (!this.hadLook) {
      // something new to look at: the eyes go to it after this mood's latency
      this.hadLook = true;
      this.attOn = false;
      this.attFirst = true;
      this.attT = 0;
      this.attFor = A.latency;
    }
    this.attT += dt;
    if (this.attOn) {
      if (A.stay[1] > 0 && this.attT >= this.attFor) {
        this.attOn = false;
        this.attT = 0;
        this.attFor = between(A.off);
        this.attYaw = yaw;
        this.attPitch = pitch;
      }
    } else {
      const moved = Math.hypot(yaw - this.attYaw, pitch - this.attPitch);
      if (this.attT >= this.attFor || (!this.attFirst && this.attT > 0.4 && moved > A.stir) || (A.stay[1] <= 0 && !this.attFirst)) {
        this.attOn = true;
        this.attFirst = false;
        this.attT = 0;
        this.attFor = between(A.stay);
      }
    }
    // the head starts after the eyes, and lingers a moment when they leave
    const headOn = this.attOn ? this.attT >= A.headLag : !this.attFirst && this.attT < 1.6 * A.headLag;
    if (headOn && !this.headOn) this.headKick = 0;
    this.headOn = headOn;
  }

  // ── idle life (pass C): the poses of the longer idle moments ────────────────────────────

  /**
   * A front paw off the floor. `side`: +1 the cat's left paw. `w`: how far along its way it is (1:
   * there). `x`, `y`, `z`: where it goes from where it stood (design cm: outward, up, forward),
   * taken by `hold` (0..1) of the way from a raised paw's usual place. `pitch`: how its toes tip
   * (degrees, − toes up). The paw's own springs carry it, and it leaves and meets the board
   * straight up and down (see `index.ts`), so it can be called off at any moment.
   */
  private pawTo(side: number, w: number, x: number, y: number, z: number, pitch: number, hold: number): void {
    const T = this.T;
    const ch = side > 0 ? CH.waveL : CH.waveR;
    T[ch] = T[ch]! + w;
    T[CH.waveX] = mix(T[CH.waveX]!, x, hold);
    T[CH.waveY] = mix(T[CH.waveY]!, y, hold);
    T[CH.waveZ] = mix(T[CH.waveZ]!, z, hold);
    this.add(CH.pawPitch + (side > 0 ? 0 : 1), pitch * sat(w));
  }

  /**
   * One swipe of a front paw at something beside the cat (its tail tip, a mote): it gathers for a
   * quarter of a second, strikes in a sixth, rests there a moment and takes half a second to come
   * back. `v`: seconds since the gathering began.
   */
  private swipe(bank: SpringBank, v: number, side: number, x: number, y: number, z: number, pitch: number, g: number): void {
    const wind = 0.28 * ss(0, 0.24, v);
    const reach = snapEase((v - 0.26) / 0.16);
    const w = (wind + 0.82 * reach) * (1 - ss(0.6, 1.15, v)) * g;
    // (it lifts the paw where it stands, and only the strike takes it out to the side)
    this.pawTo(side, w, mix(0.25 * x, x, reach), y, mix(0.25 * z, z, reach), pitch, g);
    // the strike is quick: the paw's spring is let off the leash for it (not once it is called off)
    if (v > 0.2 && v < 0.62 && this.idle.gain >= 1) {
      const ch = side > 0 ? CH.waveL : CH.waveR;
      bank.rate[ch] = bank.rate[ch]! * 2.0;
    }
    // it gathers itself (a small squash), then leans into the strike
    const free = side > 0 ? this.freeL : this.freeR;
    const lean = env(v, 0.05, 0.36, 0.5, 1.1) * g;
    this.add(CH.hipX, 0.06 * lean * side * free);
    this.add3(CH.s3, 3 * lean, 5 * lean * side, 0);
    this.mSquash += -0.02 * ss(0, 0.24, v) * (1 - ss(0.26, 0.42, v)) * g;
  }

  /**
   * The pose of the idle moment that is playing (grooming, a weight shift, watching its tail, a
   * foreleg stretch, the mote). `g` (the moment's gain) takes everything back to rest when the
   * moment gives way. `tm`: how much the tail may take part (none while the cat is on its way).
   */
  private moment(bank: SpringBank, br: Brain, upright: number, tm: number): void {
    const idle = this.idle;
    const u = idle.u;
    const g = idle.gain * upright;
    switch (idle.ev) {
      case M.groom: {
        // It lifts a fore paw to its chin, and its head dips to the paw two or three times in an
        // easy rhythm, eyes down. A beat. Then the paw goes up beside the ear and strokes down over
        // the cheek, once, the head tipped into it with the eyes shut and the ear folding under the
        // paw; and it puts the paw down. (No mouth and no tongue: the paw, the head and the rhythm.)
        const s = br.gestureSide;
        const free = s > 0 ? this.freeR : this.freeL;
        const freeS = s > 0 ? this.freeL : this.freeR;
        const tL1 = GROOM.lick0 + idle.licks * GROOM.lick;
        const tW0 = tL1 + GROOM.beat;
        const tW1 = tW0 + GROOM.up;
        const tW2 = tW1 + GROOM.stroke;
        const tDn = tW2 + GROOM.hold;
        const w = (snapEase((u - 0.1) / 0.56) + 0.04 * env(u, 0.5, 0.66, 0.7, 0.9)) * (1 - ss(tDn, tDn + 0.6, u)) * g;
        const lick = u > GROOM.lick0 && u < tL1 ? bump(((u - GROOM.lick0) / GROOM.lick) % 1) : 0;
        const toEar = ss(tW0, tW1, u);
        const stroke = snapEase((u - tW1) / GROOM.stroke);
        this.pawTo(s, w, -0.4 + 1.35 * toEar - 0.95 * stroke, 2.85 + 0.16 * lick + 1.6 * toEar - 1.5 * stroke, 1.12 - 0.04 * lick - 0.57 * toEar + 0.65 * stroke, -85 + 30 * toEar - 40 * stroke, g);
        // its weight goes onto the other foreleg
        const lean = ss(0, 0.5, u) * (1 - ss(tDn + 0.15, tDn + 0.7, u)) * g;
        this.add(CH.hipX, -0.07 * lean * s * free);
        this.add3(CH.s3, 0, 3 * lean * s, 2 * lean * s * free);
        // the head goes down to the paw and dips to it
        const down = (snapEase((u - 0.22) / 0.6) - 0.5 * ss(tW0 - 0.06, tW0 + 0.28, u) - 0.5 * ss(tDn - 0.05, tDn + 0.55, u)) * g;
        this.add(CH.hipZ, -0.22 * sat(down) * this.backFree);
        this.rChest(5 * down, 0, 0);
        this.rHead(23 * down + 10 * lick * g, 6 * down * s, 0);
        this.mGazeY = u > 0.3 && u < tW0 - 0.1 && g > 0.5 ? -0.5 : 0;
        this.mLid = 0.36 * sat(down);
        // the wipe: the head tips into the paw, eyes shut, the ear folds under it and springs back
        const wipe = env(u, tW0, tW0 + 0.3, tW2 - 0.12, tW2 + 0.34) * g;
        this.rHead(-4 * wipe, 9 * wipe * s, -15 * wipe * s * mix(0.5, 1, freeS));
        const fold = env(u, tW0 + 0.1, tW0 + 0.32, tW1 + 0.1, tW1 + 0.34) * g;
        this.add3(s > 0 ? CH.earL : CH.earR, -10 * fold, 0, -s * Math.min(22, this.earOut[s > 0 ? 0 : 1]) * fold);
        this.mBlink = env(u, tW0 - 0.04, tW0 + 0.12, tW2 + 0.02, tW2 + 0.36) * g;
        this.tailCurl(10 * sat(down) * tm);
        this.mSquash += -0.012 * sat(down);
        break;
      }
      case M.weightShift: {
        // The haunches come up a little, go over to the other side (a touch past it, and back),
        // and settle down with a small squash; the fore paw that is unloaded is picked up and put
        // down again; the tail lifts off the board, swings once and is laid down anew.
        const dir = idle.leanGoal;
        const freeD = dir > 0 ? this.freeL : this.freeR;
        const lift = env(u, 0, 0.3, 0.5, 0.95) * g;
        const over = env(u, 0.3, 0.75, 0.9, 1.5) * g;
        const drop = env(u, 0.85, 1.08, 1.18, 1.6) * g;
        this.add(CH.hipY, 0.1 * lift - 0.04 * drop);
        this.add(CH.hipX, 0.12 * dir * over * freeD);
        this.add3(CH.s1, 0, 3 * dir * over, -3.5 * dir * over * freeD);
        this.add3(CH.s2, 0, 0, -2 * dir * over * freeD);
        this.add3(CH.s3, 0, 0, -1 * dir * over * freeD);
        this.rHead(3 * drop - 2 * lift, 0, 0);
        this.pawTo(-dir, 0.2 * bump((u - 0.36) / 0.44) * g, 0.12, 3.65, 0.1, 6, g);
        this.mSquash += 0.012 * lift - 0.022 * drop;
        const tl = env(u, 0.1, 0.5, 0.95, 1.55) * g * tm;
        this.tailLift(16 * tl);
        this.tailCurl(-22 * tl);
        this.tailStand(10 * tl);
        this.tailWave(13 * tl, (u - 0.2) * TAU * 0.75, 1.0, 2);
        this.mEmber += 0.12 * tl;
        break;
      }
      case M.tailWatch: {
        // The tail tip twitches; an ear turns to it, the eyes jump there, the head follows. It
        // watches the tip curl, and flick again. Then (when it is in the mood) one bat with the
        // fore paw on that side, the tip whipping up out of the way as the paw arrives.
        const ts = br.tailSide;
        const bat = idle.bat;
        const tBack = bat ? WATCH_BAT_SECONDS - 0.85 : WATCH_SECONDS - 0.7;
        const tw = env(u, 0, 0.06, 0.4, 0.56) * Math.sin(u * TAU * 4.5) + env(u, 1.36, 1.42, 1.6, 1.76) * Math.sin((u - 1.36) * TAU * 4.5);
        this.add(CH.tailY + N - 1, 18 * tw * g * tm);
        this.add(CH.tailY + N - 2, 11 * tw * g * tm);
        this.add(CH.tailY + N - 3, 5 * tw * g * tm);
        if (u < 0.6 || (u > 1.3 && u < 1.8)) for (let c = CH.tailY + N - 3; c < CH.tailY + N; c++) bank.rate[c] = bank.rate[c]! * 2.4;
        this.tailCurl(16 * env(u, 0.8, 1.5, tBack - 0.2, tBack + 0.4) * g * tm);
        this.mEmber += 0.25 * env(u, 0, 0.1, 0.4, 0.8) * g;
        const e = env(u, 0.08, 0.18, tBack, tBack + 0.3) * g;
        this.add3(ts > 0 ? CH.earL : CH.earR, 6 * e, 22 * e * ts * (ts > 0 ? this.freeL : this.freeR), 0);
        const on = u > 0.22 && u < tBack && g > 0.5 ? 1 : 0;
        this.mLook = on;
        this.mLookHead = 0.82 * snapEase((u - 0.5) / 0.38) * (1 - ss(tBack, tBack + 0.5, u)) * g;
        this.mLx = this.tailTip.x - this.headC.x;
        this.mLy = this.tailTip.y - this.headC.y;
        this.mLz = this.tailTip.z - this.headC.z;
        this.mOpen = 0.8 * on;
        this.mPupil = 0.045 * on;
        if (bat) {
          const v = u - 1.7;
          this.swipe(bank, v, ts, 1.42, 2.25, 0.02, -30, g);
          const esc = env(v, 0.3, 0.4, 0.72, 1.3) * g * tm;
          this.tailStand(22 * esc);
          this.tailCurl(-26 * esc);
        } else {
          // only watching: a small tilt of the head, as at a question
          this.rHead(0, 0, 7 * ts * env(u, 1.5, 1.8, tBack - 0.15, tBack + 0.2) * g * (ts > 0 ? this.freeR : this.freeL));
        }
        break;
      }
      case M.legStretch: {
        // One foreleg reaches slowly out in front, toes up and spread, the shoulder dropping after
        // it and the head lifting back, eyes narrowing; it holds with a tremble, and takes the leg
        // back as slowly. An ear flicks as it settles.
        const s = br.gestureSide;
        const free = s > 0 ? this.freeR : this.freeL;
        const w = ss(0.2, 1.55, u) * (1 - ss(2.45, 3.6, u)) * g;
        const hold = env(u, 1.5, 1.7, 2.2, 2.45) * g;
        this.pawTo(s, w, 0.9, 1.05 + 0.025 * Math.sin(u * TAU * 7) * hold, 1.15, -38 - 12 * hold, g);
        this.add(CH.hipX, -0.07 * w * s * free);
        this.add(CH.hipZ, -0.05 * w * this.backFree);
        this.add3(CH.s3, 3 * w, -3 * w * s, 2 * w * s * free);
        this.rHead(-7 * w, 0, 3 * w * s * free);
        this.ears(-8 * w, 5 * w);
        this.mBlink = env(u, 0.6, 1.3, 2.4, 3.2) * g;
        this.tailCurl(12 * w * tm);
        this.mSquash += -0.012 * w;
        const k = env(u, 3.42, 3.47, 3.51, 3.64) * g;
        this.add3(s > 0 ? CH.earL : CH.earR, -8 * k, 0, -s * Math.min(20, this.earOut[s > 0 ? 0 : 1]) * k);
        break;
      }
      case M.mote: {
        if (!MOTE) break;
        // A mote of light drifts through the shelf. An ear finds it first, then the eyes (they
        // follow it in jumps and rests), then, when the cat cares to, the head. If it comes to
        // hover beside its cheek it may bat at it once: the mote leaps away.
        const t = idle.moteT;
        const tn = idle.moteNotice;
        const st = this.idleState(br);
        const cs = Math.cos(br.body.heading);
        const sn = Math.sin(br.body.heading);
        const dx = idle.mx.x - st.headX;
        const dz = idle.mz.x - st.headZ;
        this.mLx = dx * cs - dz * sn;
        this.mLy = idle.my.x - st.headY;
        this.mLz = dx * sn + dz * cs;
        const seen = t > tn + 0.25 && g > 0.5 && idle.moteA > 0.05 ? 1 : 0;
        const e = env(t, tn, tn + 0.08, idle.moteD - 1.2, idle.moteD - 0.7) * g;
        const left = ss(-0.4, 0.4, this.mLx / br.k);
        this.add3(CH.earL, 7 * e, 20 * e * left * this.freeL, 0);
        this.add3(CH.earR, 7 * e, -20 * e * (1 - left) * this.freeR, 0);
        this.mLook = seen;
        this.mLookHead = idle.moteHead ? snapEase((t - tn - 0.7) / 0.45) * (1 - ss(idle.moteD - 1.3, idle.moteD - 0.7, t)) * g : 0;
        this.mOpen = 0.9 * seen;
        this.mPupil = 0.05 * seen;
        if (idle.moteBatAt >= 0) {
          const v = t - idle.moteBatAt;
          this.swipe(bank, v, idle.moteSide, 1.44, 4.0, 0.47, -60, g);
          // (a wiggle of the hips as it gathers, and the tail lashes once after)
          this.add3(CH.s1, 0, 4 * Math.sin(v * TAU * 5) * env(v, -0.3, -0.2, 0.18, 0.28) * g * this.tailFree, 0);
          this.tailWave(7 * env(v, 0.2, 0.4, 0.9, 1.4) * g * tm, v * TAU * 2.2, 1.0, 2);
        }
        break;
      }
      default:
        break;
    }
  }

  /**
   * Kneading, the lead-in to curling up: the front paws press the board in turn, left, right,
   * left, right, the shoulders rocking onto each, the head low and the eyes half shut. It follows
   * the brain's kneading step and fades at once if that is called off.
   */
  private kneading(bank: SpringBank, br: Brain, dt: number, tm: number): void {
    const kt = br.kneadT;
    // (a critically damped approach, as `Spring` in math.ts, half-life 0.09 s)
    if (dt > 0) {
      const y = (4 * Math.LN2) / 0.09 / 2;
      const j0 = this.kneadAmt - (kt >= 0 ? 1 : 0);
      const j1 = this.kneadVel + j0 * y;
      const e = Math.exp(-y * dt);
      this.kneadAmt = e * (j0 + j1 * dt) + (kt >= 0 ? 1 : 0);
      this.kneadVel = e * (this.kneadVel - j1 * y * dt);
      if (kt < 0 && Math.abs(this.kneadAmt) < 1e-4 && Math.abs(this.kneadVel) < 1e-3) this.kneadAmt = this.kneadVel = 0;
    }
    const kn = this.kneadAmt;
    if (!(kn > 1e-4)) return;
    const P = 0.34;
    const l = kt >= 0 ? bump((kt - 0.12) / P) + bump((kt - 0.12 - 2 * P) / P) : 0;
    const r = kt >= 0 ? bump((kt - 0.12 - P) / P) + bump((kt - 0.12 - 3 * P) / P) : 0;
    this.pawTo(1, 0.32 * l, 0.12, 3.65, 0.28, 12, kn);
    this.pawTo(-1, 0.32 * r, 0.12, 3.65, 0.28, 12, kn);
    // (the paws' springs are quickened so that each press comes right down)
    bank.rate[CH.waveL] = bank.rate[CH.waveL]! * 1.7;
    bank.rate[CH.waveR] = bank.rate[CH.waveR]! * 1.7;
    this.add3(CH.s3, 3 * kn, 0, 4 * (l - r));
    this.add3(CH.s2, 0, 0, 1.5 * (l - r));
    this.add(CH.hipY, -0.03 * kn);
    this.add(CH.hipX, -0.04 * (l - r));
    this.rHead(9 * kn, 0, 2.5 * (l - r));
    this.ears(-4 * kn, 6 * kn);
    this.mLid = Math.max(this.mLid, 0.5 * kn);
    this.tailCurl(12 * kn * tm);
    this.mSquash += -0.01 * kn + 0.006 * (l + r);
    this.mHeart += 0.15 * kn * (l + r);
  }

  /**
   * It heard something (`Idle.hear`): the ear nearer the sound swivels toward it at once and
   * pricks, the other follows a little; for a stronger sound the eyes go there a beat later, and
   * for a strong one the head turns part of the way. Asleep or hiding, only the ears.
   */
  private hearing(asleep: number, hiding: number): void {
    const idle = this.idle;
    const t = idle.hearT;
    const yaw = idle.hearYaw;
    const st = idle.hearStr;
    const hold = idle.hearHold;
    const sd = yaw >= 0 ? 1 : -1;
    const amt = (asleep > 0.5 ? 0.5 : 1) * (1 - 0.5 * hiding);
    // (an ear's tip swings out as it turns: beside a wall the nearer ear only pricks, and the
    // other ear, which has room, does the turning)
    const room = sd > 0 ? this.freeL : this.freeR;
    const roomFar = sd > 0 ? this.freeR : this.freeL;
    const turn = clamp(0.7 * Math.abs(yaw), 15, 52) * mix(0.6, 1, st) * amt;
    const e1 = env(t, 0, 0.07, hold, hold + 0.4);
    const e2 = env(t, 0.12, 0.24, hold - 0.1, hold + 0.3) * mix(1, st > 0.6 ? 0.8 : 0.3, room);
    this.add3(sd > 0 ? CH.earL : CH.earR, 10 * e1 * amt * mix(0.3, 1, room), turn * sd * e1 * room, 0);
    this.add3(sd > 0 ? CH.earR : CH.earL, 4 * e2 * amt, mix(0.9, 0.5, room) * turn * sd * e2 * roomFar, 0);
    if (asleep > 0.5 || hiding > 0.5) return;
    // a beat later the eyes (unless they are on a person)
    if (st >= 0.45 && !(this.hasLook && (this.attOn || this.attFirst))) {
      const on = t > 0.32 && t < hold + 0.05 ? 1 : 0;
      this.mGazeX += clamp(yaw / 70, -0.8, 0.8) * on;
      this.mPupil += 0.025 * on;
      this.mOpen = Math.max(this.mOpen, 0.5 * on);
    }
    if (st >= 0.75) {
      const hd = snapEase((t - 0.45) / 0.32) * (1 - ss(hold, hold + 0.5, t));
      // (toward a wall only as far as there is room on that side: a turning head swings its ear out)
      this.rHead(-2 * hd, 0.3 * clamp(yaw, -70, 70) * hd * (1 - ss(120, 175, Math.abs(yaw))) * room, 0);
    }
  }

  /**
   * The posture weights each part of the body takes (see `STAGING`). `ws`, `wh`, `wl`: the brain's
   * sit, hide and lie weights. With dt 0 (the pose being settled at build time) every part is
   * where the brain is.
   */
  private stage(dt: number, D: number, ws: number, wh: number, wl: number, tailRoom: number): void {
    const n0 = ws + wh + wl;
    const has = n0 > 1e-9;
    const c0 = has ? ws / n0 : 0;
    const c1 = has ? wh / n0 : 0;
    const c2 = has ? wl / n0 : 0;
    for (let gi = 0; gi < 4; gi++) {
      const st = this.staged[gi]!;
      const row = STAGE_ROWS[gi]!;
      const s0 = st.comp[0]!;
      const s1 = st.comp[1]!;
      const s2 = st.comp[2]!;
      if (!(dt > 0)) {
        st.down.set(D);
        if (has) {
          s0.set(c0);
          s1.set(c1);
          s2.set(c2);
        }
      } else {
        // (close to the back panel the tail wraps without waiting: a tail still carried while the
        // pelvis tips back would swing out behind)
        st.down.step(D, D >= st.down.x ? row[0] * (gi === 3 ? 0.25 + 0.75 * tailRoom : 1) : row[1], dt);
        if (has) {
          if (D < 0.05) {
            s0.set(c0);
            s1.set(c1);
            s2.set(c2);
          } else {
            // which change is under way: toward or away from lying, or hiding
            const dl = c2 - s2.x;
            const dh = c1 - s1.x;
            const hl = Math.abs(dl) >= Math.abs(dh) ? (dl >= 0 ? row[2] : row[3]) : dh >= 0 ? row[4] : row[5];
            s0.step(c0, hl, dt);
            s1.step(c1, hl, dt);
            s2.step(c2, hl, dt);
          }
        }
      }
      const a = Math.max(0, st.comp[0]!.x);
      const b = Math.max(0, st.comp[1]!.x);
      const l = Math.max(0, st.comp[2]!.x);
      const n = a + b + l;
      const d = clamp(st.down.x, 0, 1);
      st.w[0] = n > 1e-9 ? (d * a) / n : 0;
      st.w[1] = n > 1e-9 ? (d * b) / n : 0;
      st.w[2] = n > 1e-9 ? (d * l) / n : 0;
    }
  }

  /** Advances timers by `dt` and writes every target and rate into the bank. */
  compose(bank: SpringBank, br: Brain, dt: number): void {
    const T = bank.target;
    this.T = T;
    T.fill(0);
    bank.rate.fill(1);
    bank.damp.fill(1);
    const mood = this.mood;
    const rest = br.resting;
    const g: Action | null = br.gesture;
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
    // idle life: the moment that is playing ends or gives way, and the next one starts (idle.ts)
    const idle = this.idle;
    if (dt > 0) idle.update(dt, this.clock, mood, br, this);
    if (this.mAny) {
      this.mBlink = this.mLid = this.mOpen = this.mPupil = this.mGazeX = this.mGazeY = 0;
      this.mSquash = this.mHeadSq = this.mEmber = this.mHeart = this.mLook = this.mLookHead = 0;
      this.mAny = false;
    }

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
    // each part of the body takes the posture weights in its own time (see STAGING); (the stretch
    // is a gesture: it takes over from all of them together)
    this.stage(dt, clamp(br.down.x, 0, 1), sat(br.sit.x), sat(br.hide.x), sat(br.lie.x), sat((br.room.back - 0.3 * br.k) / (0.6 * br.k)));
    for (let gi = 0; gi < 4; gi++) {
      const st = this.staged[gi]!;
      for (let i = 0; i < 3; i++) st.wu[i] = st.w[i]! * (1 - wst);
    }
    const SH = this.staged[0]!.wu;
    const SF = this.staged[1]!.wu;
    const SD = this.staged[2]!.wu;
    const ST = this.staged[3]!.wu;
    const blendG = (w: readonly number[], pick: (p: Posture) => number): number => {
      let v = pick(STAND);
      for (let i = 0; i < 3; i++) v += w[i]! * (pick(POSTURES[i]!) - pick(STAND));
      v += wc * (pick(CROUCH) - pick(STAND)) + wst * (pick(STRETCH) - pick(STAND));
      return v;
    };
    T[CH.hipY] = blendG(SH, (p) => p.hipY);
    T[CH.hipZ] = blendG(SH, (p) => p.hipZ);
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
      // room to lean or tip toward the cat's left and right, and to grow wider (a squash)
      // (a full lean takes the ears about 0.6 cm sideways)
      this.freeL = sat((rm.left - 0.2 * k) / (0.7 * k));
      this.freeR = sat((rm.right - 0.2 * k) / (0.7 * k));
      this.wideFree = sat((Math.min(rm.left, rm.right, rm.tail, rm.back) - 0.25 * k) / (0.35 * k));
    }
    // settling down, the hips come under the body before the back tips up (and leave last on the
    // way up), so the rump never swings out behind
    {
      const dH = Math.min(1, SH[0]! + SH[1]! + SH[2]!);
      const lead = ss(0, 0.55, dH) - dH;
      if (dH > 1e-6) T[CH.hipZ] = T[CH.hipZ]! + (lead * ((SH[0]! * SIT.hipZ + SH[1]! * HIDE.hipZ + SH[2]! * LIE.hipZ) / dH - STAND.hipZ)) * (1 - wst);
    }
    T[CH.s1] = blendG(SH, (p) => p.p1);
    T[CH.s2] = blendG(SH, (p) => p.p2);
    T[CH.s3] = blendG(SF, (p) => p.p3);
    T[CH.neck] = blendG(SF, (p) => p.pn);
    T[CH.head] = blendG(SD, (p) => p.ph);
    T[CH.foot] = T[CH.foot + 1] = blendG(SH, (p) => p.foot);
    // The tail between "down, wrapped round the haunch" and "carried": it rises before it uncurls
    // and wraps before it is laid down, so it never swings out wide on the way.
    const D = Math.min(1, ST[0]! + ST[1]! + ST[2]!);
    const mixY = ss(0.12, 0.72, D);
    const mixP = ss(0.42, 1, D);
    const dsum = ST[0]! + ST[1]! + ST[2]!;
    const dn = dsum > 1e-6 ? 1 / dsum : 0;
    for (let i = 0; i < N; i++) {
      const restP = (ST[0]! * SIT.tailP[i]! + ST[1]! * HIDE.tailP[i]! + ST[2]! * LIE.tailP[i]!) * dn;
      const restY = (ST[0]! * SIT.tailY[i]! + ST[1]! * HIDE.tailY[i]! + ST[2]! * LIE.tailY[i]!) * dn;
      const upP = STAND.tailP[i]! + wc * (CROUCH.tailP[i]! - STAND.tailP[i]!) + wst * (STRETCH.tailP[i]! - STAND.tailP[i]!);
      const upY = STAND.tailY[i]! + wc * (CROUCH.tailY[i]! - STAND.tailY[i]!) + wst * (STRETCH.tailY[i]! - STAND.tailY[i]!);
      T[CH.tailP + i] = mix(upP, restP, mixP);
      T[CH.tailY + i] = mix(upY, restY, mixY);
    }
    T[CH.tailSide] = br.tailSide;
    // where a raised front paw goes, from where it stood (the amount is the gesture's)
    T[CH.waveX] = 1.4;
    T[CH.waveY] = 3.65;
    T[CH.waveZ] = 0.4;
    const upright = ws;
    const standing = 1 - Math.min(1, down);
    const asleep = wl;
    const hiding = wh;
    const awake = 1 - asleep;
    const walk = br.walkAmt.x;

    const breathHz = asleep > 0.5 ? 0.15 : mood === "sleepy" ? 0.18 : mood === "wary" ? 0.3 : mood === "playful" ? 0.26 : 0.24;
    this.breath += dt * TAU * breathHz;
    this.drift += dt * TAU * (mood === "sleepy" ? 0.07 : 0.11);
    const breath = Math.sin(this.breath);
    const breathDepth = mix(1, 1.9, asleep) * (mood === "sleepy" ? 1.3 : 1);

    // face and glow values, composed locally then written once
    let lidU = 0.15, lidL = 0, slant = LID_LEVEL, pupilW = PUPIL_CALM;
    let gazeX = 0, gazeY = 0;
    let eyeGlow = 1, bodyGlow = 1, haloGlow = 1, heart = 1, ember = 1, light = 1, rimPower = 2.9, lineCurve = 1, pool = 1;
    let tintCurious = 0, tintPlayful = 0, tintSleepy = 0, tintWary = 0;
    // soft body (stretch + / squash −), a gaze a gesture directs (degrees to the cat's left, and how
    // much it overrides the eyes' own), and how much a blink must wait (wide eyes)
    let squash = 0, headSq = 0, motionScale = 0;
    let gzYaw = 0, gzW = 0;
    let noBlink = 0;
    /** How much the tail may droop back behind rising hips (the follow-through at the end). */
    let tailDroop = 1;

    // ── always: breathing, a slow drift of the tail tip ──
    const still = mix(1, 0.3, Math.max(asleep, hiding));
    this.add3(CH.s3, -0.95 * breath * breathDepth, 0, 0);
    this.add3(CH.s2, -0.45 * breath * breathDepth, 0, 0);
    this.add3(CH.head, 0.5 * Math.sin(this.breath - 0.7) * breathDepth, 0, 0);
    this.add(CH.hipY, 0.012 * breath * breathDepth);
    this.add(CH.tailY + N - 1, 3.4 * Math.sin(this.drift - 0.8) * still);
    this.add(CH.tailY + N - 2, 2.2 * Math.sin(this.drift) * still);
    this.add(CH.tailY, 1.2 * Math.sin(this.drift * 0.5 + 1) * still);
    heart *= 1 + 0.16 * breath * breathDepth;

    // ── resting postures: small asymmetries, eyes, glow ──
    if (upright > 0) {
      // a slightly asymmetric sit: its weight a little to one side. As built that is its left
      // (`lean` 1); a weight shift in idle takes it to the other side and, later, back. On the
      // other side it settles a little further over, the tail wrapped a little closer; toward a
      // wall only as far as there is room.
      const L = idle.leanX;
      const La = L >= 0 ? L : L * this.freeR;
      this.rHead(0, 0, -2.5 * upright * La);
      this.add(CH.hipX, 0.06 * upright * (L >= 0 ? L : 2.4 * La));
      this.add3(CH.s1, 0, 0, -0.8 * upright * (L >= 0 ? L : 2.6 * La));
      if (L < 0.999) {
        const lay = 0.5 * (1 - L) * upright;
        this.add3(CH.s2, 0, 0, 1.2 * lay * this.freeR);
        this.tailCurl(14 * lay);
        this.add(CH.tailY + 1, 2 * lay);
        this.add(CH.tailY + 2, 2 * lay);
        this.tailStand(-8 * lay);
      }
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
      // (ducking down: it squashes as it goes, and the soft body wobbles out once it is behind its
      // paws; how fast it gets there is the hind paws' business, which shuffle back under it)
      squash -= 0.04 * sat(br.hide.v / 3);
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
      // (a little lower than standing: the legs bend, so a long step never straightens one)
      this.add(CH.hipY, -0.2 * Math.max(walk, br.travel.x) * standing);
      this.ears(5 * walk, -2 * walk);
      this.rHead(-2 * walk, 0, 0);
      pupilW = mix(pupilW, pupilW + 0.02, walk);
    }
    // ── the walk's carriage on its way somewhere, for its style ──
    // (before a hop it straightens up from it briskly)
    if (br.beforeHop) for (const c of [CH.hipY, CH.s2, CH.s3, CH.neck, CH.head]) bank.rate[c] = bank.rate[c]! * 1.8;
    {
      const tv = br.travel.x * standing;
      if (tv > 1e-4) {
        const sw = br.styleW;
        const wWalk = Math.max(0, sw[0]!.x) * tv;
        const wStalk = Math.max(0, sw[1]!.x) * tv;
        const wTrot = Math.max(0, sw[2]!.x) * tv;
        const wHeavy = Math.max(0, sw[3]!.x) * tv;
        // stalk: low, the chest lower than the hips, the neck out and the head level, ears forward,
        // the tail low and straight out behind
        this.add(CH.hipY, -0.26 * wStalk - 0.1 * wHeavy + 0.03 * wTrot);
        this.add3(CH.s2, 10 * wStalk + 3 * wHeavy, 0, 0);
        this.add3(CH.s3, 4 * wStalk + 2 * wHeavy, 0, 0);
        this.add3(CH.neck, 22 * wStalk + 16 * wHeavy - 3 * wTrot, 0, 0);
        this.add3(CH.head, 9 * wHeavy - 3 * wTrot, 0, 0);
        this.ears(8 * wStalk + 5 * wTrot - 4 * wHeavy, 0);
        // the tail: the stalk's and the heavy walk's hang low by curling over forward (a lowered root
        // would reach out behind, where there is no room to turn), the trot's stands up
        this.tailLift(12 * wTrot + 4 * wWalk);
        this.tailHook(16 * wStalk + 11 * wHeavy);
        this.tailCurl(14 * wStalk + 6 * wTrot);
      }
      // while it shifts its weight for the first step, the head already turns where it is going
      const sh = br.shift.x;
      if (sh > 1e-4) this.rHead(0, clamp((0.6 * br.aheadYaw()) / DEG, -30, 30) * sh, 0);
    }
    // the head leads a turn, the tail swings wide of it
    const turn = soft(br.body.yawRate * 14, 26) * standing;
    this.rHead(0, turn, -0.2 * turn);
    this.add3(CH.s3, 0, 0.35 * turn, 0);
    this.add3(CH.s1, 0, -0.3 * turn, 0);
    for (let i = 0; i < N; i++) this.add(CH.tailY + i, -0.14 * turn * (0.4 + i / N));

    // ── mood ──
    const moodAmt = awake * (1 - 0.6 * hiding);
    // (on its way somewhere the walk's style carries the tail instead: a tail let down by the mood
    // would reach out behind the walking cat, past the room it has to turn in)
    const onWay = br.travel.x * standing;
    const tailMood = moodAmt * (1 - onWay);
    // (and walking the ears are carried less flat, the wary rump is not pulled back: on its way the
    // cat is narrower and shorter than the room it was measured to need)
    const earMood = moodAmt * (1 - 0.75 * onWay);
    if (mood === "curious") {
      this.rHips(4 * moodAmt * upright, 0, 0);
      this.rHead(-7 * moodAmt, 0, -6 * moodAmt);
      this.ears(10 * moodAmt, -4 * moodAmt);
      this.tailLift(8 * tailMood);
      this.tailCurl(26 * tailMood);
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
      this.ears(-6 * moodAmt, 12 * earMood);
      this.tailLift(-6 * tailMood);
      this.tailCurl(-12 * tailMood);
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
      this.add(CH.hipZ, -0.22 * moodAmt * this.backFree * (1 - onWay));
      this.add(CH.hipY, -0.1 * moodAmt * standing);
      this.rChest(7 * moodAmt * upright, 0, 0);
      this.rHead(4 * moodAmt, -9 * moodAmt * (1 - 0.6 * onWay), 0);
      this.ears(-26 * moodAmt, 30 * earMood);
      this.tailLift(-8 * tailMood);
      this.tailCurl(18 * tailMood);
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

    // ── idle events (the old small ones; what moves the tail shrinks as the cat gets under way) ──
    let blink = 0;
    const tm = 1 - onWay;
    if (idle.live & LIVE.old) {
      const u = idle.u;
      const s = idle.side;
      switch (idle.ev) {
        case M.blink:
          blink = env(u, 0, 0.07, 0.12, 0.26);
          break;
        case M.slowBlink: {
          const k = env(u, 0, 0.32, 0.55, 1.05);
          blink = k;
          this.rHead(2 * k, 0, 0);
          this.ears(-2 * k, 4 * k);
          break;
        }
        case M.earFlick: {
          const k = env(u, 0, 0.05, 0.09, 0.2);
          this.add3(s > 0 ? CH.earL : CH.earR, -8 * k, 0, -21 * k * s);
          break;
        }
        case M.tailCurl: {
          const k = env(u, 0, 0.45, 0.8, 1.6);
          this.tailCurl(34 * k * tm);
          ember *= 1 + 0.25 * k;
          break;
        }
        case M.glance: {
          // the eyes jump there and rest; the head follows a little, and they come back together
          const on = u < idle.dur - 0.3 ? 1 : 0;
          gazeX += idle.a * on;
          gazeY += idle.b * on;
          this.rHead(-3 * idle.b * on, 7 * idle.a * env(u, 0.12, 0.6, idle.dur - 0.45, idle.dur), 0);
          break;
        }
        case M.tailSwish: {
          const k = env(u, 0, 0.6, 0.9, 1.9) * tm;
          // (opening the tail swings it out: only as far as there is room beside it)
          const f = s < 0 ? 1 : this.tailFree;
          this.add(CH.tailY + 1, -7 * k * s * f);
          this.add(CH.tailY + 2, -8 * k * s * f);
          this.add(CH.tailY + 3, -6 * k * s * f);
          break;
        }
        case M.nod: {
          const k = ss(0, 1.4, u) * (1 - ss(1.45, 1.6, u));
          this.rHead(14 * k - 4 * env(u, 1.5, 1.62, 1.7, 2.1), 0, 2 * k);
          blink = 0.5 * k;
          break;
        }
        case M.wiggle: {
          const k = env(u, 0, 0.2, 0.8, 1.1);
          this.add3(CH.s1, 0, 5 * Math.sin(u * TAU * 3.2) * k * this.tailFree, 0);
          this.tailWave(5 * k * tm, u * TAU * 3.2 - 0.6, 1.1, 2);
          this.add(CH.hipY, -0.04 * k);
          break;
        }
        case M.twitch: {
          const k = env(u, 0, 0.05, 0.3, 0.5) * tm;
          this.add(CH.tailY + N - 1, 12 * Math.sin(u * TAU * 6) * k);
          this.add(CH.tailY + N - 2, 6 * Math.sin(u * TAU * 6 - 0.8) * k);
          break;
        }
        case M.dream: {
          const k = env(u, 0, 0.06, 0.12, 0.3);
          this.add3(s > 0 ? CH.earL : CH.earR, -6 * k, 0, -14 * k * s);
          this.add(CH.tailY + N - 1, 9 * env(u, 0.1, 0.2, 0.28, 0.6));
          break;
        }
        case M.hideGlance:
          gazeX += 0.8 * s * (u > 0.1 && u < 1.9 ? 1 : 0);
          break;
        default:
          break;
      }
    }
    // ── idle life (pass C): the longer moments, kneading before a sleep, an ear to a sound ──
    const kneading = br.kneadT >= 0 || this.kneadAmt !== 0;
    if ((idle.live & (LIVE.moment | LIVE.hearing)) !== 0 || kneading) {
      if (idle.live & LIVE.moment) this.moment(bank, br, upright, tm);
      if (kneading) this.kneading(bank, br, dt, tm);
      if (idle.live & LIVE.hearing) this.hearing(asleep, hiding);
      // (what they ask of the face, the soft body and the glow)
      this.mAny = true;
      blink = Math.max(blink, this.mBlink);
      lidU = mix(Math.max(lidU, this.mLid), 0.03, this.mOpen);
      pupilW += this.mPupil;
      gazeX += this.mGazeX;
      gazeY += this.mGazeY;
      squash += this.mSquash;
      headSq += this.mHeadSq;
      ember *= 1 + this.mEmber;
      heart *= 1 + this.mHeart;
    }

    // ── gestures ──
    // Each takes its amount from its timing profile (anticipation, a quick move past the pose, a
    // settle, a hold, a release). Parts read the profile a little apart: whatever leads the gesture
    // first, the tail last. `squash` and `headSq` are what the soft body is asked for on top of what
    // it does by itself.
    const gs = br.gestureSide;
    const amp = hiding > 0.5 ? 0.6 : 1;
    if (g !== null) {
      const a = amp;
      switch (g) {
        case "look_around": {
          const P = PROFILE.look_around;
          const d = track(gt, P) * a;
          const dC = track(gt - 0.05, P) * a;
          const dH = track(gt - 0.09, P) * a;
          const dT = track(gt - 0.15, P) * a;
          const m = Math.abs(d);
          // The eyes jump to the corner and wait; the head turns after them, then the chest and the
          // hips, and the whole cat tips a little into the look. The near ear turns to where it
          // looks, the far one stays behind. The tail answers: looking to its tail side it stands
          // taller, looking away its tip curls in tight.
          gzYaw = gt < 1.16 ? 58 : -58;
          gzW = gt < 2.42 ? a : 0;
          const lean = d > 0 ? this.freeL : this.freeR;
          this.rHead(-5 * m, 48 * d, -7 * d * lean);
          this.add3(CH.s3, -3 * Math.abs(dC), 17 * dC, -5 * dC * lean);
          this.add3(CH.s2, 0, 8 * dC, -2.5 * dC * lean);
          this.add3(CH.s1, 0, 4 * dH, 0);
          this.add(CH.hipX, 0.1 * dH * (dH > 0 ? this.freeL : this.freeR));
          this.add3(CH.earL, 9 * sat(d) - 6 * sat(-d), 16 * d, 0);
          this.add3(CH.earR, 9 * sat(-d) - 6 * sat(d), 16 * d, 0);
          const toward = sat(dT * br.tailSide);
          const away = sat(-dT * br.tailSide);
          this.tailStand(34 * toward);
          this.tailCurl(32 * away);
          gazeY += 0.2 * m;
          lidU = mix(lidU, 0.04, sat(m) * 0.8);
          squash += 0.018 * m;
          this.quicken(bank, 2.1);
          break;
        }
        case "acknowledge": {
          const P = PROFILE.acknowledge;
          const up = track(gt, P) * a;
          const upC = track(gt - 0.05, P) * a;
          const upT = track(gt - 0.11, P) * a;
          const on = sat(up);
          const dip = env(gt, 0, 0.07, 0.1, 0.22) * a;
          // A greeting. A small dip, then it sits up tall: the back straightens and the chest and
          // chin lift, both ears prick up and together, and the tail stands up beside it like a
          // flag, its tip quivering. Symmetrical on purpose (the tilt belongs to head_tilt).
          this.add(CH.hipY, 0.1 * upC - 0.015 * dip);
          this.rHips(-2.5 * upC, 0, 0);
          this.rChest(-5 * upC + 1.5 * dip, 0, 0);
          this.rHead(-8 * up + 2.5 * dip, 0, 0);
          this.ears(17 * up - 4 * dip, -9 * up);
          this.tailTo(TAIL_FLAG, sat(upT));
          this.add(CH.tailY + N - 1, 7 * Math.sin(gt * TAU * 7.5) * env(gt, 0.5, 0.62, 0.95, 1.15) * a);
          this.add(CH.tailY + N - 2, 4 * Math.sin(gt * TAU * 7.5 - 0.9) * env(gt, 0.5, 0.62, 0.95, 1.15) * a);
          squash += 0.034 * upC - 0.008 * dip;
          headSq += 0.02 * (up - on);
          const pulse = env(gt, 0.15, 0.34, 0.6, 1.3);
          lidU = mix(lidU, 0, on);
          pupilW = mix(pupilW, pupilW + 0.05, on);
          eyeGlow *= 1 + 0.22 * pulse;
          heart *= 1 + 0.7 * pulse;
          ember *= 1 + 0.5 * pulse;
          haloGlow *= 1 + 0.25 * pulse;
          pool *= 1 + 0.3 * pulse;
          blink = Math.max(blink, env(gt, 0.8, 1.04, 1.2, 1.52));
          this.quicken(bank, 2.2);
          break;
        }
        case "paw_wave": {
          const P = PROFILE.paw_wave;
          const up = track(gt, P) * a;
          const upB = track(gt - 0.04, P) * a;
          const upT = track(gt - 0.12, P) * a;
          const on = sat(up);
          const dip = env(gt, 0, 0.08, 0.12, 0.28) * a;
          const wav = env(gt, 0.56, 0.7, 1.78, 1.94) * a;
          // the rock snaps from side to side and rests at each end
          const s = Math.tanh(1.7 * Math.sin((gt - 0.55) * TAU * 2.3)) / Math.tanh(1.7);
          // It leans onto the other foreleg (shoulders, chest and head go with the lean), raises
          // this paw out beside its cheek, clear of its head, and rocks it three times; the tail
          // stands and wags with the rock.
          const free = gs > 0 ? this.freeR : this.freeL;
          this.add(CH.hipX, -0.16 * upB * gs * free);
          this.add(CH.hipY, -0.06 * dip);
          this.rChest(4 * dip, 7 * upB * gs, 4.5 * upB * gs * free);
          this.rHead(-3 * up, 3 * up * gs, (-9 * up * gs + 3 * s * wav) * free);
          // (added to what an idle moment that is giving way may still ask of this paw: nothing, as a rule)
          T[gs > 0 ? CH.waveL : CH.waveR] = T[gs > 0 ? CH.waveL : CH.waveR]! + up;
          this.add(CH.waveX, 0.3 * s * wav);
          this.add(CH.waveY, 0.12 * Math.abs(s) * wav);
          this.add(CH.pawPitch + (gs > 0 ? 0 : 1), (-78 + 12 * s * wav) * on);
          this.ears(8 * up, -2 * up);
          this.add3(gs > 0 ? CH.earL : CH.earR, -6 * on, 0, 0);
          this.tailStand(26 * sat(upT));
          this.tailCurl(12 * upT + 12 * Math.sin((gt - 0.5) * TAU * 2.3 + 0.7) * wav);
          squash += 0.02 * upB - 0.03 * dip - 0.02 * env(gt, 2.22, 2.3, 2.34, 2.46);
          lidL = Math.max(lidL, 0.24 * on);
          lidU = mix(lidU, 0.05, on);
          ember *= 1 + 0.3 * on;
          this.quicken(bank, 2.0);
          break;
        }
        case "lean_in": {
          const P = PROFILE.lean_in;
          const L = track(gt, P) * a;
          const LH = track(gt - 0.06, P) * a;
          const LT = env(gt, 0.2, 0.6, 1.7, 2.25) * a;
          const on = sat(L);
          // It draws back a touch, then the whole cat tips toward the viewer from its hips: chest
          // low between its forelegs, neck out, face up at the glass, ears forward, pupils wide. The
          // head drags behind the body and arrives last. The tail is laid down flat and wraps on
          // toward its paws, and only the tip twitches: it is intent on you.
          this.add(CH.hipZ, 0.34 * L);
          this.add(CH.hipY, 0.06 * L);
          this.rHips(19 * L, 0, 0);
          this.rChest(7 * L, 0, 0);
          this.rHead(-27 * LH, 0, -4 * LH * gs);
          this.ears(17 * LH, -5 * LH);
          this.tailTo(TAIL_LAID, LT);
          this.add(CH.tailY + N - 1, 9 * Math.sin(gt * TAU * 5.5) * env(gt, 0.85, 0.95, 1.25, 1.45) * a);
          this.add(CH.tailY + N - 2, 5 * Math.sin(gt * TAU * 5.5 - 0.9) * env(gt, 0.85, 0.95, 1.25, 1.45) * a);
          squash += -0.03 * L;
          headSq += 0.03 * (LH - sat(LH));
          lidU = mix(lidU, 0, on);
          pupilW = mix(pupilW, pupilW + 0.08, on);
          eyeGlow *= 1 + 0.12 * on;
          heart *= 1 + 0.35 * on;
          this.quicken(bank, 2.0);
          break;
        }
        case "head_tilt": {
          const P = PROFILE.head_tilt;
          const tl = track(gt, P) * a;
          const tlB = track(gt - 0.05, P) * a;
          const tlT = track(gt - 0.12, P) * a;
          const on = sat(tl);
          const sd = -gs;
          const free = sd > 0 ? this.freeR : this.freeL;
          // A question. The head rolls well over to one side, the low ear drops out and the high one
          // pricks; neck and chest lean the other way so the cat makes a curve; the tail hooks tight.
          this.rHead(-3 * tl, 6 * tl * sd, 34 * tl * sd * mix(0.6, 1, free));
          this.add3(CH.neck, 0, 0, -6 * tlB * sd);
          this.add3(CH.s3, 0, 0, -12 * tlB * sd);
          this.add3(CH.s2, 0, 0, -6 * tlB * sd);
          this.add(CH.hipX, 0.2 * tlB * sd * (sd > 0 ? this.freeL : this.freeR));
          this.add3(sd > 0 ? CH.earR : CH.earL, -4 * on, 0, 16 * tl * sd);
          this.add3(sd > 0 ? CH.earL : CH.earR, 10 * tl, 0, 5 * tl * sd);
          this.tailCurl(36 * tlT);
          this.tailStand(10 * sat(tlT));
          headSq += 0.035 * (tl - on) - 0.02 * env(gt, 0, 0.07, 0.11, 0.22);
          lidU = mix(lidU, 0.03, on);
          pupilW = mix(pupilW, pupilW + 0.035, on);
          this.quicken(bank, 2.2);
          break;
        }
        case "startle": {
          const pop = env(gt, 0, 0.03, 0.2, 0.5) * a;
          const crouch = env(gt, 0.3, 0.5, 0.8, 1.25) * a;
          const flat = env(gt, 0, 0.05, 0.6, 1.2) * a;
          const brist = env(gt, 0, 0.08, 0.5, 1.1) * a;
          // a jolt up and back on stiff legs (no wind-up: it is a startle), stretched thin; then it
          // lands low and wide, and the soft body wobbles out
          // (a little less of a jolt than ember's 0.5: the stretch adds to it, and the stiff legs
          // are at the end of their reach)
          this.add(CH.hipY, 0.45 * pop - 0.1 * crouch);
          this.add(CH.hipZ, (-0.3 * pop - 0.1 * crouch) * this.backFree);
          this.rHips(-9 * pop * this.backFree + 4 * crouch, 0, 0);
          this.rHead(-7 * pop + 6 * crouch, 0, 0);
          this.ears(-38 * flat, 28 * flat);
          // (wide eyes: a blink that happens to fall now waits)
          noBlink = flat;
          // tail straight up and stiff, the hook opened out
          this.tailLift(46 * brist);
          this.add(CH.tailP + 3, 16 * brist);
          this.add(CH.tailP + 4, 14 * brist);
          this.tailCurl(-46 * brist);
          this.add(CH.tailY + N - 1, 6 * Math.sin(gt * TAU * 9) * pop);
          squash += 0.03 * pop - 0.04 * crouch;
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
          if (gt < 0.3) for (const c of [CH.hipY, CH.hipZ, CH.s1, CH.s2, CH.s3, CH.neck, CH.head]) bank.rate[c] = 3.2;
          break;
        }
        case "stretch": {
          const S = br.stretchEnvelope() * a;
          const d = br.gestureDur;
          const shake = Math.sin((gt - (d - 0.75)) * TAU * 6) * env(gt, d - 0.8, d - 0.68, d - 0.4, d - 0.2) * a;
          // it gathers itself first (a squash), rises into the arch and a little past it, holds
          // with a tremble, and comes down with a shake of the ears
          const gather = env(gt, 0, 0.1, 0.18, 0.38) * a;
          const past = env(gt, 0.44, 0.66, 0.72, 1.0) * a;
          this.add(CH.hipY, -0.05 * gather + 0.06 * past);
          this.add3(CH.s2, -3 * past, 0, 0);
          this.add3(CH.s3, 4 * past + 2 * gather, 0, 0);
          this.rHead(4 * gather - 3 * past, 0, 0);
          this.ears(-16 * S, 8 * S);
          this.add3(CH.earL, 0, 0, -12 * shake);
          this.add3(CH.earR, 0, 0, -12 * shake);
          this.add3(CH.s3, 0.6 * Math.sin(gt * TAU * 7) * env(gt, 1.3, 1.5, 1.9, 2.1), 0, 0);
          this.add(CH.pawPitch, -8 * S);
          this.add(CH.pawPitch + 1, -8 * S);
          squash += -0.04 * gather + 0.04 * S + 0.02 * past;
          // (the tail swings up behind it: it is held a little steadier while it does, so the
          // quicker rise does not whip it back past where the slower stretch used to take it; the
          // back panel may be close)
          if (gt < 1.3) {
            for (let c = CH.tailP; c < CH.tailP + 2 * N; c++) {
              bank.rate[c] = bank.rate[c]! * 1.25;
              bank.damp[c] = 1.3;
            }
            tailDroop = 0.45;
          }
          blink = Math.max(blink, env(gt, 0.5, 0.9, d - 1.4, d - 1.0));
          heart *= 1 + 0.3 * S;
          break;
        }
        case "wake": {
          // one ear flicks (the one with room beside it)
          const k = env(gt, 0.12, 0.17, 0.22, 0.35);
          if (br.room.left >= br.room.right) this.add3(CH.earL, -8 * k, 0, -24 * k);
          else this.add3(CH.earR, -8 * k, 0, 24 * k);
          // The rise from the loaf carries on past sitting into a long upward stretch: chin up and
          // the head rolled to one side, ears back, eyes squeezed shut, the tail standing. Then it
          // settles into the sit with heavy lids.
          const P = PROFILE.wake;
          // (the gesture starts when it is nearly up; the profile is read a little ahead, so the
          // stretch is already under way and the springs join the two)
          const rise = track(gt + 0.2, P) * a;
          const riseT = track(gt + 0.1, P) * a;
          const on = sat(rise);
          this.add(CH.hipY, 0.1 * rise);
          const side = -gs * (gs > 0 ? this.freeL : this.freeR);
          this.rHips(-3 * rise, 0, 0);
          this.rChest(-7 * rise, 0, -4 * rise * side);
          this.rHead(-13 * rise, 0, 16 * rise * side);
          this.ears(-14 * on, 12 * on * Math.min(this.freeL, this.freeR));
          this.tailStand(30 * sat(riseT));
          this.tailCurl(-20 * sat(riseT));
          squash += 0.05 * rise;
          const shiver = Math.sin(gt * TAU * 7) * env(gt, 0.05, 0.15, 0.4, 0.6);
          this.add3(CH.s1, 0, 3 * shiver, 0);
          this.rHead(0, -2 * shiver, 0);
          lidU = Math.max(lidU, 0.5 * (1 - ss(1.0, 2.0, gt)), 0.92 * env(gt, -0.1, 0.05, 0.8, 1.1));
          this.quicken(bank, 1.5);
          break;
        }
        case "peek": {
          // (from hiding, the looking left and right happens as it comes up: see the cautious rise)
          const dart = br.cautious ? 0 : 0.85 * ((gt > 0.3 && gt < 0.78 ? 1 : 0) - (gt > 0.85 && gt < 1.36 ? 1 : 0));
          const early = env(gt, 0.1, 0.5, 1.4, 2.0) * a;
          gazeX += dart;
          this.rHead(-5 * early, 9 * dart, 9 * early * -gs);
          this.rChest(-3 * early, 0, 0);
          this.ears(9 * early, -3 * early);
          lidU = mix(lidU, 0, early);
          pupilW = mix(pupilW, 0.16, early);
          break;
        }
        case "float": {
          const F = br.floatEnvelope();
          const prepare = env(gt, 0, 0.11, 0.17, 0.31);
          const absorb = env(gt, 2.42, 2.55, 2.58, 2.77);
          motionScale = -0.032 * (prepare + absorb) * this.wideFree;
          this.add(CH.hipY, -0.09 * prepare - 0.06 * absorb);
          // weightless: the body tips back a little, the legs hang, the tail drifts up
          this.rHips(-6 * F, 0, 2.5 * Math.sin(gt * TAU * 0.45) * F);
          this.rHead(4 * F, 0, 0);
          this.ears(6 * F, -4 * F);
          this.tailLift(12 * F);
          this.tailWave(7 * F, gt * TAU * 0.5, 1.0, 2);
          this.add(CH.foot, -8 * F);
          this.add(CH.foot + 1, -8 * F);
          for (let i = 0; i < 4; i++) {
            this.add(CH.pawPitch + i, 26 * F - (i < 2 ? 18 : 9) * br.floatPaddle(i));
          }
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

    // ── a cautious rise from hiding (peek): the head and one ear come up over the paws first and
    //    it looks to one side, then the other (the eyes jump), before the rest of the cat follows ──
    if (br.cautious && g === null) {
      const t = this.restT;
      const first = track(t, PROFILE.peek);
      const dart = 0.85 * ((t > 0.36 && t < 0.82 ? 1 : 0) - (t > 0.88 && t < 1.36 ? 1 : 0));
      gazeX += dart;
      this.rHead(-13 * first, 9 * dart, 8 * first * -gs);
      this.add3(CH.neck, -7 * first, 0, 0);
      this.add3(gs > 0 ? CH.earR : CH.earL, 26 * first, 0, -8 * first * gs);
      this.add3(gs > 0 ? CH.earL : CH.earR, 8 * first * ss(0.7, 1.3, t), 0, 0);
      headSq += 0.035 * first;
      lidU = mix(lidU, 0, sat(first));
      lidL = mix(lidL, 0, sat(first));
      pupilW = mix(pupilW, 0.17, sat(first));
      if (t < 2.2) for (let c = CH.neck; c < CH.earL; c++) bank.rate[c] = bank.rate[c]! * 1.8;
    }

    // ── hops: gather with a wiggle, spring, arc, land ──
    if (hop === "gather") {
      const t = br.hopT;
      const hold = env(t, 0.2, 0.34, 0.66, 0.8);
      motionScale = -0.035 * ss(0.04, 0.33, t);
      const wig = Math.sin(t * TAU * 5.2) * hold;
      this.add3(CH.s1, 0, 7 * wig, 0);
      this.add3(CH.s2, 0, 3 * wig, 0);
      this.tailWave(8 * hold, t * TAU * 5.2 - 1.2, 1.1, 1);
      this.add(CH.tailP, -5 * env(t, 0.42, 0.57, 0.64, 0.81));
      this.add(CH.tailP + 4, -7 * env(t, 0.48, 0.63, 0.70, 0.87));
      this.add(CH.tailP + 8, -8 * env(t, 0.54, 0.69, 0.76, 0.93));
      this.rHead(-8 * ss(0, 0.3, t), 0, 0);
      this.ears(14, -4);
      lidU = 0.02;
      pupilW = 0.2;
      for (const c of [CH.s1, CH.s2, CH.s3, CH.neck, CH.hipY, CH.hipZ, CH.foot, CH.foot + 1]) bank.rate[c] = 2.2;
    } else if (hop === "air" || hop === "peek") {
      const u = br.hopU;
      const air = hop === "air" ? 1 : 0.4;
      if (hop === "air") {
        motionScale = 0.023 * env(u, 0, 0.17, 0.30, 0.56);
        if (br.hopDir === "in") motionScale -= 0.034 * ss(0.88, 1, u);
      }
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
      if (br.hopDir === "in") motionScale = -0.034 * (1 - ss(0.05, 0.33, t));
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

    // ── look target: each mood holds its gaze in its own way; eyes first, then head, then chest ──
    const peek = br.peekLook;
    const looking = (this.hasLook || peek > 0) && asleep < 0.5;
    let yawRaw = 0;
    let pitchRaw = 0;
    let fade = 0;
    if (looking) {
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
      yawRaw = (Math.atan2(dx, dz) * 180) / Math.PI;
      pitchRaw = (Math.atan2(dy, horiz) * 180) / Math.PI;
      // behind the cat the turn fades out instead of flipping side; straight up has no yaw
      fade = (1 - ss(105, 175, Math.abs(yawRaw))) * ss(0.05, 0.3, horiz / dist);
    }
    if (dt > 0) this.attend(dt, mood, this.hasLook && asleep < 0.5, yawRaw, pitchRaw);
    if (looking) {
      const eyes = Math.max(this.hasLook && this.attOn ? 1 : 0, peek);
      const head = Math.max(this.hasLook && this.headOn ? ATTENTION[mood].head : 0, peek);
      const yawD = clamp(yawRaw, -75, 75) * fade;
      const pitchD = clamp(pitchRaw, -35, 50);
      const share = (1 - 0.75 * hiding) * (g === "look_around" ? 0.3 : 1) * head;
      this.add3(CH.head, -0.44 * pitchD * share, 0.62 * yawD * share, 0);
      this.add3(CH.neck, -0.2 * pitchD * share, 0.32 * yawD * share, 0);
      this.add3(CH.s3, -0.06 * pitchD * share, 0.13 * yawD * share, 0);
      this.add3(CH.s2, 0, 0.05 * yawD * share, 0);
      // the eyes take what the head does not
      gazeX += (eyes * yawD * (1 - 0.62 * share)) / EYE_YAW;
      gazeY += eyes * clamp(pitchD / EYE_PITCH, -0.8, 1);
      if (this.hasLook && !this.attOn && peek <= 0) {
        // looking away: wary eyes go back along the turned-away head and down, sleepy ones sink
        if (mood === "wary") {
          gazeX -= 0.35 * moodAmt;
          gazeY -= 0.25;
        } else if (mood === "sleepy") gazeY -= 0.3;
      }
      // the head sets off briskly when it starts to follow
      if (this.headKick < 0.45) for (let c = CH.neck; c < CH.earL; c++) bank.rate[c] = bank.rate[c]! * 1.5;
    }

    // ── the cat's own look point (its tail tip, a mote): the eyes, and the head when the moment
    //    says so; never while its attention is on a person ──
    if (this.mAny && (this.mLook > 0 || this.mLookHead > 1e-4)) {
      if (!(this.hasLook && (this.attOn || this.attFirst)) && peek <= 0 && asleep < 0.5) {
        const horiz = Math.hypot(this.mLx, this.mLz);
        const dist = Math.hypot(horiz, this.mLy) + 1e-6;
        const yaw = (Math.atan2(this.mLx, this.mLz) * 180) / Math.PI;
        const pitch = (Math.atan2(this.mLy, horiz) * 180) / Math.PI;
        const yawD = clamp(yaw, -75, 75) * (1 - ss(105, 175, Math.abs(yaw))) * ss(0.05, 0.3, horiz / dist);
        const pitchD = clamp(pitch, -35, 50);
        const share = this.mLookHead;
        // (Looking up tips the ears back, and turning the tipped-back head swings the far ear out
        // sideways. So the head only takes as much of the look upward as there is room behind, and
        // beside a wall on its far side it tips back and turns less; the eyes take the rest.)
        const far = mix(this.freeL, this.freeR, ss(-15, 15, yawD));
        const up = pitchD > 0 ? share * sat((br.room.back + 0.3 * br.k) / (1.9 * br.k)) * mix(0.3, 1, far) : share;
        const turn = share * mix(0.8, 1, far);
        this.add3(CH.head, -0.44 * pitchD * up, 0.62 * yawD * turn, 0);
        this.add3(CH.neck, -0.2 * pitchD * up, 0.32 * yawD * turn, 0);
        this.add3(CH.s3, -0.06 * pitchD * up, 0.13 * yawD * turn, 0);
        this.add3(CH.s2, 0, 0.05 * yawD * turn, 0);
        gazeX += (this.mLook * yawD * (1 - 0.62 * turn)) / EYE_YAW;
        gazeY += this.mLook * clamp(pitchD / EYE_PITCH, -0.8, 1);
      }
    }

    // ── eyes: a fixation that jumps and rests ──
    // Where the eyes want to be, in the cat's frame (gaze units): their own offset plus where the
    // head is going. So when the head is sent somewhere the eyes get there first, and as the head
    // catches up they come back to rest in it.
    {
      const headYawT = T[CH.head + 1]!;
      const headPitchT = T[CH.head]!;
      // (when the pose is being settled, not advanced, the head is where it is going and the eyes
      // are where they want to be)
      const headYaw = dt > 0 ? bank.x[CH.head + 1]! : headYawT;
      const headPitch = dt > 0 ? bank.x[CH.head]! : headPitchT;
      const wantX = mix(gazeX + headYawT / EYE_YAW, gzYaw / EYE_YAW, gzW);
      const wantY = gazeY - headPitchT / EYE_PITCH;
      if (!(dt > 0)) {
        this.fixX = wantX;
        this.fixY = wantY;
      } else {
        this.fixT += dt;
        const err = Math.hypot(wantX - this.fixX, wantY - this.fixY);
        const slow = mood === "sleepy" || asleep > 0.5;
        // a clear change of gaze is a jump, taken once the last rest has been long enough; a small
        // one is only corrected after the eyes have dwelt a while
        if ((err > (slow ? 0.2 : 0.11) && this.fixT >= (slow ? 0.4 : 0.15)) || (err > 0.045 && this.fixT >= this.dwell) || err > 1.3) {
          this.fixX = wantX;
          this.fixY = wantY;
          this.fixT = 0;
          this.dwell = (slow ? 1.1 : 0.55) + 0.5 * this.eyeRandom();
        }
        // a big head turn takes a blink with it
        this.turnBlinkT += dt;
        const turn = Math.max(Math.abs(headYawT - headYaw) / 20, Math.abs(headPitchT - headPitch) / 17);
        if (turn > 1 && this.turnBlinkT > 1.0 && asleep < 0.3 && hop === "none") this.turnBlinkT = 0;
      }
      blink = Math.max(blink, env(this.turnBlinkT, 0, 0.055, 0.1, 0.24));
      gazeX = clamp(this.fixX - headYaw / EYE_YAW, -1, 1);
      gazeY = clamp(this.fixY + headPitch / EYE_PITCH, -1, 1);
      // the lids follow the gaze: down with it when it looks down, up and wider when it looks up
      lidU = clamp(lidU + 0.24 * Math.max(0, -gazeY) - 0.1 * Math.max(0, gazeY), 0, 1);
      lidL = Math.max(0, lidL - 0.06 * Math.max(0, -gazeY));
      blink *= 1 - noBlink;
    }

    // ── soft body: squash and stretch with the head's rise and fall, and a wobble when it stops ──
    {
      // (not in a hop, the float or the walk: those keep their own shape)
      const own = hop === "none" && g !== "float" && br.visible ? 1 - sat(walk * 2) : 0;
      let e = (squash + soft(0.011 * deadZone(this.headVy, 0.6), 0.04)) * own * awake;
      // growing wider needs room beside the cat
      if (e < 0) e *= this.wideFree;
      if (g === "float" || hop !== "none") bank.rate[CH.squash] = 3.0;
      T[CH.squash] = clamp(e + motionScale, -0.075, 0.075);
      const eh = headSq * own + 0.6 * bank.x[CH.squash]!;
      T[CH.headSq] = clamp(eh < 0 ? eh * this.wideFree : eh, -0.075, 0.075);
    }

    this.applyEars();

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
      // (it droops back as the hips rise: less of that where the back panel is close behind)
      const droop = soft((-0.9 * vy + 0.3 * vz) * gain, 9);
      this.add(CH.tailP + j, droop < 0 ? droop * tailDroop * mix(0.3, 1, this.backFree) : droop);
      this.add(CH.tailY + j, soft((-0.04 * wYawBody + 1.0 * vx) * gain, 9));
    }

    // ── face and glow targets ──
    lidU = Math.max(lidU, blink);
    T[CH.lidU] = sat(lidU);
    T[CH.lidL] = clamp(lidL + 0.12 * blink, 0, 0.4);
    T[CH.slant] = slant;
    T[CH.pupilW] = clamp(pupilW, PUPIL_MIN, 0.24);
    T[CH.gazeX] = gazeX;
    T[CH.gazeY] = gazeY;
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
