/**
 * Ember's behaviour: turns `play(action)` into a plan of small steps (stand, move, settle, sit, hop
 * out, hop in, peek ...) and runs it. It owns the cat's place on the floor (the locator: position,
 * velocity, heading), the posture weights, the gait, the hops and the wall effect's strength.
 * `acting.ts` and `index.ts` turn its state into a pose. The plan mechanics follow the bench's
 * reference cat; the routes are Ember's own.
 *
 * Routes: the window is barely wider than the cat is long, so the cat cannot turn sideways just
 * anywhere. Its standing outline is two circles (head, rump); `limits(heading)` says where the
 * locator may be for a heading so that both stay inside the walls, in front of the back panel and
 * not too far through the glass. A route is: turn where there is room, walk nose-first as far as
 * that heading has room, then finish with a short step-and-turn to the goal. Nothing touches a wall
 * except in a hop.
 *
 * Pass B: the walk has a style per mood (`WALK_STYLES`: an unhurried walk, a low careful stalk, a
 * light trot, a heavy sleepy walk), blended by springs, so a change of mood mid-walk changes the
 * gait smoothly. A walk from standing still starts with a weight shift (`shift`) off the fore paw
 * that steps first; getting up starts with a small lean forward (`lean`) before the haunches rise.
 *
 * Everything moves through springs or fixed smooth curves, so goals may change at any moment
 * without a pop; nothing happens when dt is 0.
 */
import { spotPosition, travelSpot, type Action, type Mood, type StageInfo } from "../../src/api";
import { Vector3 } from "three";
import { Gait, type Body } from "./gait";
import { AngleSpring, DEG, Spring, bump, clamp, smootherstep, smoothstep, wrapAngle } from "./math";

export type Side = "left" | "right";
export type Resting = "idle" | "curl_sleep" | "hide" | "away";
export type RestPosture = "sit" | "hide" | "lie";
type Stance = "walk" | "sit" | "low";

type Step =
  | { kind: "stand" }
  | { kind: "move"; x: number; z: number; heading: number; mode: "walk" | "shift"; pass?: boolean; settle?: { x: number; z: number } }
  | { kind: "stance"; stance: Stance; x?: number; z?: number }
  | { kind: "posture"; posture: RestPosture }
  | { kind: "knead" }
  | { kind: "restPlace"; posture: RestPosture | "stretch" }
  | { kind: "gesture"; action: Action; duration: number }
  | { kind: "hopOut"; side: Side }
  | { kind: "fadeOut" }
  | { kind: "goOff"; side: Side }
  | { kind: "hopIn"; side: Side }
  | { kind: "peekRise"; side: Side }
  | { kind: "peekHold"; side: Side }
  | { kind: "peekIn"; side: Side };

/** Durations of one-shots and transitions, seconds. */
export const GESTURE_SECONDS: Partial<Record<Action, number>> = {
  look_around: 3.2,
  acknowledge: 1.8,
  paw_wave: 2.5,
  lean_in: 2.4,
  head_tilt: 1.8,
  startle: 1.3,
  stretch: 3.4,
  float: 2.8,
  wake: 2.2,
  peek: 2.2,
};

/** Sizes the brain needs, all in cm (already scaled to the target height). */
export interface Extents {
  /** Standing, glow included: how far the cat reaches in front of / behind the locator. */
  front: number;
  rear: number;
  /** Standing half-widths of the head end and of the rump end, glow included. */
  headHalf: number;
  rumpHalf: number;
  /** Sitting at rest: frontmost body point relative to the locator. */
  sitFront: number;
  /** Resting postures and the stretch (glow and sway allowance included). */
  rest: Record<RestPosture | "stretch", { front: number; rear: number; half: number; tailHalf: number }>;
}

/** Half-life of a turn on the floor, seconds (times the walk style's `turn`). */
const TURN_HALFLIFE = 0.4;

/**
 * The walk's styles (pass B), all from the same step machine. `speed`: times the cat's walking
 * speed; `cadence`: steps of each paw per second at that speed; `swing`: seconds a paw is in the air;
 * `lift`: step height; `turn`: times the half-life of a turn; `launch`: seconds from the start of the
 * weight shift to the body getting under way (the first paw lifts a little over half-way);
 * `windup`: seconds it leans forward before it gets up. (Times for a 7 cm cat.)
 */
export const WALK_STYLES = {
  /** calm: an unhurried walk */
  walk: { speed: 0.92, cadence: 2.05, swing: 0.22, lift: 1.0, turn: 1.0, launch: 0.26, windup: 0.12 },
  /** wary, or curious close to the glass: slower, lower and careful */
  stalk: { speed: 0.56, cadence: 1.3, swing: 0.27, lift: 0.75, turn: 1.1, launch: 0.38, windup: 0.16 },
  /** playful: a light, quicker trot with a bounce */
  trot: { speed: 1.16, cadence: 2.55, swing: 0.185, lift: 1.25, turn: 0.85, launch: 0.16, windup: 0.07 },
  /** sleepy: slow and heavy */
  heavy: { speed: 0.7, cadence: 1.7, swing: 0.26, lift: 0.75, turn: 1.1, launch: 0.32, windup: 0.18 },
} as const;
export type WalkStyleName = keyof typeof WALK_STYLES;
export const STYLE_NAMES: readonly WalkStyleName[] = ["walk", "stalk", "trot", "heavy"];
type StyleValues = { -readonly [K in keyof (typeof WALK_STYLES)["walk"]]: number };
const STYLE_KEYS = Object.keys(WALK_STYLES.walk) as Array<keyof StyleValues>;
const STYLE_ROWS = STYLE_NAMES.map((n) => STYLE_KEYS.map((key) => WALK_STYLES[n][key]));
/** How close (in design cm) the standing cat's outline circles may come to a wall or the back panel while it turns: the head bobs and leads a turn by about this much. */
const KEEP_IN = 0.1;

export const HOP = { gather: 0.82, air: 0.6, land: 0.42, lead: 0.4, peekRise: 0.8, peekHold: 1.5, landIn: 0.5 };
/** Seconds it kneads the board with its front paws before it curls up (pass C; four presses). */
export const KNEAD_SECONDS = 1.5;

export class Brain {
  readonly body: Body = { x: 0, z: 0, vx: 0, vz: 0, heading: 0, yawRate: 0 };
  readonly gait: Gait;
  readonly sit = new Spring(1);
  readonly crouch = new Spring(0);
  readonly hide = new Spring(0);
  readonly lie = new Spring(0);
  /** How far down it is in any posture (sit, hide or lie): moving from one to another it stays down. */
  readonly down = new Spring(1);
  readonly stretch = new Spring(0);
  /** Body lift above the posture (hops, float, peek), cm. */
  readonly lift = new Spring(0);
  /** Hop pitch offset, degrees (nose up on take-off, down on landing). */
  hopPitch = 0;
  /** Extra backward lean of the hips during the gather, cm. */
  hopLean = 0;
  /** The two above as the pose takes them: eased, so a hop called off in the gather never jolts. */
  readonly pitchEase = new Spring(0);
  readonly leanEase = new Spring(0);
  /** Which side the tail lies on when resting: +1 the cat's left, −1 its right (toward the open side). */
  tailSide = 1;
  /** 0..1: how much the cat is walking (for the body's walk motion). */
  readonly walkAmt = new Spring(0);
  /** 0..1: the cat is standing on its way somewhere (for the walk's carriage: a stalk is low all the way). */
  readonly travel = new Spring(0);
  /** How much of each walk style it walks in now (`STYLE_NAMES` order; they add up to 1), and the blend. */
  readonly styleW = STYLE_NAMES.map((n) => new Spring(n === "walk" ? 1 : 0));
  readonly walkStyle: StyleValues = { ...WALK_STYLES.walk };
  private readonly styleV = new Float64Array(STYLE_KEYS.length);
  /** 0..1: the weight shift before the first step of a walk, and which fore paw steps first (+1 its left). */
  readonly shift = new Spring(0);
  launchSide = 1;
  /** 0..1: the lean forward before it gets up. */
  readonly lean = new Spring(0);
  /** Seconds since the weight shift of a walk began (large when none is under way). */
  private launchT = 99;
  private launchDur = 0;
  private launchLifted = true;
  /** Seconds since it began to get up (large when it is not), and how long it leans first. */
  private riseT = 99;
  private windup = 0;
  private riseHeld = false;
  private sinceLaunch = 99;
  /** True while its paws settle before a hop (it straightens up from its walk then). */
  beforeHop = false;
  private readonly tmpV = new Vector3();
  private readonly headingSpring = new AngleSpring(0);
  private readonly carrySpring = new Spring(0);
  private sitGoal = 1;
  private crouchGoal = 0;
  private hideGoal = 0;
  private lieGoal = 0;
  /** True while it comes up from hiding for a peek (a slow, cautious rise). */
  cautious = false;
  /** Seconds into kneading, the lead-in to curling up from a quiet sit (−1: not kneading). */
  kneadT = -1;

  /** How fast it may turn on foot (rad/s): about 0.75 rad for each step of a paw at its quickest. */
  yawMax(): number {
    // (a slow walk still turns round briskly: its paws step quicker for it)
    return Math.min(Math.max(1.05 * this.walkStyle.cadence, 1.75), 2.2) / Math.sqrt(this.k);
  }

  /** How far it still has to turn to the heading it is going to (radians, + to its left). */
  aheadYaw(): number {
    return wrapAngle(this.headingGoal - this.body.heading);
  }

  visible = true;
  /** The wall it last left by (where it comes back in from away). */
  lastWall: Side = "left";
  resting: Resting = "idle";
  private reported: Action = "idle";
  private plan: Step[] = [];
  private stepT = 0;
  private stepInit = false;
  private pending: Action | null = null;
  /** The resting state the current plan ends in. */
  private endState: Resting = "idle";

  /** One-shot gesture running now (layered on the posture). */
  gesture: Action | null = null;
  gestureT = 0;
  gestureDur = 0;
  /** Gestures lean away from a near wall: +1 uses the cat's left side, −1 its right. */
  gestureSide = -1;

  /** Hop/peek state for the pose and the effect. */
  hopU = 0;
  hopPhase: "none" | "gather" | "air" | "land" | "lead" | "peek" = "none";
  /** Seconds into the current hop phase. */
  hopT = 0;
  hopSide: Side = "left";
  hopDir: "out" | "in" = "out";
  private hopX0 = 0;
  private hopX1 = 0;
  private peekLift = 0;
  /** Look override during a peek: look at the viewer. */
  peekLook = 0;

  /** Wall effect strength 0..1 and where it is. */
  glow = 0;
  glowTarget = 0;
  /** Seconds since the effect last started from nothing. */
  glowAge = 0;
  readonly glowPoint = { x: 0, y: 0, z: 0 };
  /** Chest height (stage), set by index.ts each update for the effect position. */
  chestY = 0;

  /** Seconds since it last came in through a wall, and which wall. */
  private sinceEntry = 100;
  private entrySide: Side = "left";
  /** Seconds since the body reached the wall plane in this crossing (−1 before it has). */
  burstAge = -1;

  private readonly H: number;
  private readonly vmax: number;
  /** Centres of the two outline circles along the cat's length (head, rump), from the locator. */
  private get headC(): number {
    return this.ext.front - this.ext.headHalf;
  }
  private get rearC(): number {
    return -(this.ext.rear - this.ext.rumpHalf);
  }

  constructor(
    private readonly stage: StageInfo,
    targetHeight: number,
    readonly k: number,
    private readonly ext: Extents,
  ) {
    this.H = targetHeight;
    // a slow cat walk: 6.4 cm/s for a 7 cm cat, scaling like sqrt(size) (Froude) for other sizes
    this.vmax = 6.4 * Math.sqrt(targetHeight / 7);
    this.gait = new Gait(k, 1.9 * k, 0.062 * targetHeight);
    // keep planted paws clear of the wall planes, behind the glass and off the back panel
    this.gait.wallLimit = stage.width / 2 - 0.13 * targetHeight;
    this.gait.frontLimit = -0.6 * k;
    this.gait.backLimit = -stage.depth + 0.95 * k;
    // the feet look ahead along the turn the heading spring is making
    this.body.headingAt = (t: number) => {
      if (this.moveMode === "hop") return this.body.heading;
      const hl = this.moveMode === "fly" ? 0.15 : TURN_HALFLIFE * this.walkStyle.turn;
      const y = (4 * Math.LN2) / (hl + 1e-5) / 2;
      const j0 = -wrapAngle(this.headingGoal - this.body.heading);
      const j1 = this.body.yawRate + j0 * y;
      const free = this.body.heading - j0 + Math.exp(-y * t) * (j0 + j1 * t);
      if (this.moveMode === "fly") return free;
      // (on foot it turns no faster than yawMax)
      const most = this.yawMax() * t;
      return this.body.heading + clamp(wrapAngle(free - this.body.heading), -most, most);
    };
    this.placeAtHome();
  }

  /** Puts the cat at home, sitting (called again once the sizes in `ext` have been measured). */
  placeAtHome(): void {
    const home = this.spotRoot("home");
    this.body.x = home.x;
    this.body.z = home.z;
    this.body.heading = 0;
    this.gait.stance = "sit";
    this.gait.placeAll(this.body);
    this.gait.resolve(this.body, 0);
  }

  // ───────────────────────────── geometry helpers ─────────────────────────────

  /** Where the locator is when the cat sits at a spot facing the viewer. */
  spotRoot(spot: "home" | "left" | "right" | "back"): { x: number; z: number } {
    const p = spotPosition(this.stage, spot, this.H);
    return { x: p.x, z: p.z - this.ext.sitFront };
  }

  private sgn(side: Side): number {
    return side === "left" ? -1 : 1;
  }

  private wallX(side: Side): number {
    return this.sgn(side) * (this.stage.width / 2);
  }

  /** Where the locator may be while the cat stands with this heading (the two circles inside the stage). */
  limits(h: number, margin = 0.12 * this.k): { xlo: number; xhi: number; zlo: number; zhi: number } {
    const w = this.stage.width / 2;
    const s = Math.sin(h);
    const c = Math.cos(h);
    const e = this.ext;
    let xlo = -Infinity;
    let xhi = Infinity;
    let zlo = -Infinity;
    for (const [o, r] of [[this.headC, e.headHalf], [this.rearC, e.rumpHalf]] as const) {
      xlo = Math.max(xlo, -w + r + margin - o * s);
      xhi = Math.min(xhi, w - r - margin - o * s);
      // (a little more room at the back panel: the head bobs and leads a turn)
      zlo = Math.max(zlo, -this.stage.depth + r + margin + 0.08 * this.k - o * c);
    }
    // the head may reach a little through the glass; the rump and the paws stay behind it
    const zhi = Math.min(0.75 * this.k - e.headHalf - this.headC * c, -0.05 * this.k - e.rumpHalf - this.rearC * c, -0.2 * this.k - 1.5 * this.k * Math.abs(c));
    if (xlo > xhi) xlo = xhi = (xlo + xhi) / 2;
    return { xlo, xhi, zlo, zhi: Math.max(zhi, zlo) };
  }

  /** True when the cat can stand at (x, z) with this heading. */
  private fits(x: number, z: number, h: number, margin: number): boolean {
    const l = this.limits(h, margin);
    return x >= l.xlo - 1e-6 && x <= l.xhi + 1e-6 && z >= l.zlo - 1e-6;
  }

  /**
   * The heading to turn to now on the way to `goal`: as far toward it as the cat fits where it
   * stands (a turn waits for the step that makes room for it).
   */
  private turnTo(goal: number): number {
    const b = this.body;
    const m = KEEP_IN * this.k;
    const total = wrapAngle(goal - b.heading);
    if (Math.abs(total) < 0.03 || !this.fits(b.x, b.z, b.heading, m)) return goal;
    const n = Math.ceil(Math.abs(total) / (4 * DEG));
    let ok = b.heading;
    for (let i = 1; i <= n; i++) {
      const h = b.heading + (total * i) / n;
      if (!this.fits(b.x, b.z, h, m)) return ok + (total / n) * 0.5;
      ok = h;
    }
    return goal;
  }

  /** The nearest place to (x, z) where the cat can stand with this heading. */
  private fit(x: number, z: number, h: number): { x: number; z: number } {
    const l = this.limits(h);
    return { x: clamp(x, l.xlo, l.xhi), z: clamp(z, l.zlo, l.zhi) };
  }

  /** Launch point for a hop out: facing the wall, nose just short of it. */
  private launch(side: Side): { x: number; z: number } {
    const l = this.limits(this.faceWall(side), 0.2 * this.k);
    return { x: side === "left" ? l.xlo : l.xhi, z: clamp(this.body.z, l.zlo, l.zhi) };
  }

  /** Off-stage standing point beyond a wall (wholly beyond it, whichever way it faces). */
  private offX(side: Side): number {
    return this.sgn(side) * (this.stage.width / 2 + Math.max(this.ext.front, this.ext.rear) + 0.5 * this.k);
  }

  /** Landing point after hopping in (wholly inside, facing in, its rump just clear of the wall). */
  private landInX(side: Side): number {
    const l = this.limits(this.faceIn(side), 0.3 * this.k);
    return side === "left" ? l.xlo : l.xhi;
  }

  /** Heading that faces a wall (out) or faces the stage from beyond it (in). */
  private faceWall(side: Side): number {
    return side === "left" ? -Math.PI / 2 : Math.PI / 2;
  }

  private faceIn(side: Side): number {
    return side === "left" ? Math.PI / 2 : -Math.PI / 2;
  }

  /** The cat's x-extent from its standing rectangle around the locator (grown by `margin`). */
  private xRange(margin: number): [number, number] {
    const c = Math.cos(this.body.heading);
    const s = Math.sin(this.body.heading);
    const e = this.ext;
    const hw = e.headHalf + margin;
    const fr = e.front + margin;
    const re = e.rear + margin;
    let lo = Infinity;
    let hi = -Infinity;
    for (const [lx, lz] of [[hw, fr], [-hw, fr], [hw, -re], [-hw, -re]] as const) {
      const x = this.body.x + lx * c + lz * s;
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    return [lo, hi];
  }

  /** Fraction of the cat beyond a wall plane (0 = wholly inside, 1 = wholly beyond). */
  beyondFraction(side: Side, margin = 0): number {
    const [lo, hi] = this.xRange(margin);
    const w = this.stage.width / 2;
    const span = Math.max(1e-6, hi - lo);
    return side === "left" ? clamp((-w - lo) / span, 0, 1) : clamp((hi - w) / span, 0, 1);
  }

  private offstage(): boolean {
    return Math.abs(this.body.x) > this.stage.width / 2;
  }

  private facing(h: number, tolDeg: number): boolean {
    return Math.abs(wrapAngle(this.body.heading - h)) < tolDeg * DEG;
  }

  // ───────────────────────────── requests ─────────────────────────────

  currentAction(): Action {
    return this.plan.length > 0 || this.pending ? this.reported : this.resting;
  }

  /** True while a plan is running (not resting). */
  busy(): boolean {
    return this.plan.length > 0;
  }

  play(action: Action): void {
    // In the air (or landing): finish the hop first, then plan from where it lands.
    const committed = this.hopPhase === "air" || this.hopPhase === "land" || (this.hopDir === "in" && (this.hopPhase === "lead" || this.hopPhase === "gather") && this.plan[0]?.kind === "hopIn");
    if (committed) {
      this.pending = action;
      this.reported = action === "away" ? (this.hopDir === "out" ? this.leaveName(this.hopSide) : this.leaveName(this.nearerSide())) : action;
      return;
    }
    this.pending = null;
    this.buildPlan(action);
  }

  private leaveName(side: Side): Action {
    return side === "left" ? "leave_left" : "leave_right";
  }

  private nearerSide(): Side {
    if (this.body.x < 0) return "left";
    if (this.body.x > 0) return "right";
    return Math.sin(this.body.heading) > 0 ? "right" : "left";
  }

  private peekActive(): boolean {
    const k = this.plan[0]?.kind;
    // A replacement can queue peekIn before the next tick has started it.
    return this.visible && (k === "peekRise" || k === "peekHold" || (k === "peekIn" && this.hopPhase === "peek"));
  }

  private buildPlan(action: Action): void {
    const steps: Step[] = [];
    const wasHiding = this.resting === "hide" && this.plan.length === 0;
    const wasAsleep = this.resting === "curl_sleep" && this.plan.length === 0;
    const wasIdle = this.resting === "idle" && this.plan.length === 0;
    // Cancel a hop that has not left the floor yet (gather, or the lead-in glow before an entry).
    if (!this.peekActive() && this.hopPhase !== "none") {
      this.endHop();
      this.glowTarget = 0;
    }
    let onStageAfter = false;
    // where the plan starts from once the cat is back on stage (for routes)
    let from: { x: number; z: number; heading: number } | null = null;

    if (this.peekActive()) {
      // Head and shoulders are through the wall: come in (hopping), then play.
      steps.push({ kind: "peekIn", side: this.hopSide });
      onStageAfter = true;
      from = { x: this.landInX(this.hopSide), z: this.body.z, heading: this.faceIn(this.hopSide) };
      if (action === "away") action = this.leaveName(this.hopSide);
    } else if (!this.visible || this.offstage()) {
      // Away (or beyond a wall, fading): come back in through the wall it left by.
      const sideNow: Side = this.visible ? (this.body.x < 0 ? "left" : "right") : this.lastWall;
      if (action === "away") {
        if (this.visible) steps.push({ kind: "fadeOut" });
        this.reported = this.visible ? this.leaveName(sideNow) : "away";
        this.setPlan(steps, "away");
        return;
      }
      if (this.visible) steps.push({ kind: "fadeOut" });
      if (action === "peek") {
        this.reported = "peek";
        steps.push({ kind: "goOff", side: sideNow }, { kind: "peekRise", side: sideNow }, { kind: "peekHold", side: sideNow }, { kind: "peekIn", side: sideNow });
        steps.push(...this.restSteps("sit", true, { x: this.landInX(sideNow), z: this.hopZ(), heading: this.faceIn(sideNow) }));
        this.setPlan(steps, "idle");
        return;
      }
      const side: Side = action === "enter_left" ? "left" : action === "enter_right" ? "right" : sideNow;
      steps.push({ kind: "goOff", side }, { kind: "hopIn", side });
      onStageAfter = true;
      from = { x: this.landInX(side), z: this.hopZ(), heading: this.faceIn(side) };
    } else if (action === "away") {
      action = this.leaveName(this.nearerSide());
    }
    this.reported = action;
    const start = from ?? { x: this.body.x, z: this.body.z, heading: this.body.heading };

    switch (action) {
      case "idle":
        steps.push(...this.restSteps("sit", onStageAfter, start));
        this.setPlan(steps, "idle");
        return;
      case "curl_sleep": {
        const rest = this.restSteps("lie", onStageAfter, start);
        // from a quiet sit it kneads the board with its front paws first: a short lead-in, which
        // any other action (a second `curl_sleep` too) skips at once
        if (wasIdle && rest.length === 1 && this.sit.x > 0.95 && this.lie.x < 0.05 && this.hide.x < 0.05) steps.push({ kind: "knead" });
        steps.push(...rest);
        this.setPlan(steps, "curl_sleep");
        return;
      }
      case "hide":
        steps.push(...this.restSteps("hide", onStageAfter, start));
        this.setPlan(steps, "hide");
        return;
      case "go_home":
      case "go_left":
      case "go_right":
      case "go_back":
      case "enter_left":
      case "enter_right": {
        const spot = travelSpot(action) ?? "home";
        const p = this.spotRoot(spot);
        const there = !onStageAfter && Math.hypot(this.body.x - p.x, this.body.z - p.z) < 0.02 * this.H && this.sit.x > 0.9 && this.facing(0, 4) && this.sitGoal > 0.5;
        if (!there) steps.push({ kind: "stand" }, ...this.sitAt(p.x, p.z, start));
        this.setPlan(steps, "idle");
        return;
      }
      case "leave_left":
      case "leave_right": {
        // Walk to the launch point (turning where there is room), face the wall, gather, hop.
        const side: Side = action === "leave_left" ? "left" : "right";
        const l = this.launch(side);
        if (from) l.z = clamp(from.z, this.limits(this.faceWall(side)).zlo, this.limits(this.faceWall(side)).zhi);
        steps.push({ kind: "stand" }, ...this.route(start, l.x, l.z, this.faceWall(side)), { kind: "stance", stance: "walk" }, { kind: "hopOut", side }, { kind: "fadeOut" });
        this.setPlan(steps, "away");
        return;
      }
      default: {
        // one-shots and transitions
        const duration = GESTURE_SECONDS[action] ?? 1.5;
        const hiding = wasHiding && !onStageAfter;
        const end: Resting = hiding && action !== "peek" && action !== "wake" ? "hide" : "idle";
        if (action === "wake" && wasAsleep) {
          steps.push({ kind: "posture", posture: "sit" });
        } else if (action === "peek" && hiding) {
          this.cautious = true;
          steps.push({ kind: "posture", posture: "sit" });
        } else if (action === "stretch" && !hiding) {
          // the arch reaches further back than the sit: make sure there is room
          steps.push(...this.restSteps("sit", onStageAfter, start, "stretch"));
        } else if (!hiding) {
          steps.push(...this.restSteps("sit", onStageAfter, start));
        }
        steps.push({ kind: "gesture", action, duration });
        this.gestureBase = end === "hide" ? "hide" : "sit";
        this.setPlan(steps, end);
      }
    }
  }

  private gestureBase: RestPosture = "sit";

  private restingGoals(r: Resting): void {
    this.sitGoal = r === "idle" ? 1 : 0;
    this.hideGoal = r === "hide" ? 1 : 0;
    this.lieGoal = r === "curl_sleep" ? 1 : 0;
  }

  /** The z a hop in lands at (where the hop out left from, kept where a sideways cat fits). */
  private hopZ(): number {
    const l = this.limits(Math.PI / 2);
    return clamp(this.body.z, l.zlo, l.zhi);
  }

  /** True when the cat is down (sitting, lying or hiding) facing the viewer, feet in the sit stance and still. */
  private downFacing(standingNow: boolean): boolean {
    const still = Math.hypot(this.body.vx, this.body.vz) < 0.05 * this.H && Math.abs(this.body.yawRate) < 0.3;
    const down = this.sit.x + this.lie.x + this.hide.x > 0.5 && this.sitGoal + this.lieGoal + this.hideGoal > 0.5;
    return !standingNow && still && down && this.facing(0, 4) && this.gait.stance !== "walk";
  }

  /**
   * Where the cat can rest in `posture` facing the viewer near (x, z): inside both walls, in front
   * of the back panel, nothing at floor level through the glass (so a stop in the middle of a
   * travel never rests across a wall).
   */
  private safeRest(posture: RestPosture | "stretch", x0: number, z0: number): { x: number; z: number; moved: boolean } {
    const r = this.ext.rest[posture];
    const xMax = Math.max(0, this.stage.width / 2 - r.half - 0.1 * this.k);
    const zMin = -this.stage.depth + r.rear + 0.12 * this.k;
    const x = clamp(x0, -xMax, xMax);
    const z = Math.min(Math.max(z0, zMin), -r.front);
    return { x, z, moved: Math.hypot(x - this.body.x, z - this.body.z) > 0.01 * this.H };
  }

  /** The nearest place to (x, z) where the cat fits with every heading on the short turn from `h0` to `h1`. */
  private pivot(x: number, z: number, h0: number, h1: number): { x: number; z: number } {
    const total = wrapAngle(h1 - h0);
    const n = Math.max(1, Math.ceil(Math.abs(total) / (10 * DEG)));
    let xlo = -Infinity;
    let xhi = Infinity;
    let zlo = -Infinity;
    let zhi = Infinity;
    for (let i = 0; i <= n; i++) {
      const l = this.limits(h0 + (total * i) / n);
      xlo = Math.max(xlo, l.xlo);
      xhi = Math.min(xhi, l.xhi);
      zlo = Math.max(zlo, l.zlo);
      zhi = Math.min(zhi, l.zhi);
    }
    if (xlo > xhi) xlo = xhi = (xlo + xhi) / 2;
    if (zlo > zhi) zhi = zlo;
    return { x: clamp(x, xlo, xhi), z: clamp(z, zlo, zhi) };
  }

  /** True when stepping from one standing pose to another while turning keeps the cat inside all the way. */
  private clear(ax: number, az: number, ah: number, bx: number, bz: number, bh: number): boolean {
    const total = wrapAngle(bh - ah);
    for (let i = 1; i < 8; i++) {
      const t = i / 8;
      if (!this.fits(ax + (bx - ax) * t, az + (bz - az) * t, ah + total * t, 0)) return false;
    }
    return true;
  }

  /**
   * Steps from `start` to standing at (gx, gz) with heading `gh`: turn where there is room for the
   * whole turn, walk nose-first as far as that heading fits, then a short step-and-turn onto the
   * goal (by way of a place with room for that turn, if it needs one).
   */
  private route(start: { x: number; z: number; heading: number }, gx: number, gz: number, gh: number): Step[] {
    const steps: Step[] = [];
    let at = start;
    const dist = Math.hypot(gx - start.x, gz - start.z);
    if (dist > 0.9 * this.k) {
      const th = Math.atan2(gx - start.x, gz - start.z);
      const p1 = this.pivot(start.x, start.z, start.heading, th);
      const p2 = this.fit(gx, gz, th);
      const along = (p2.x - p1.x) * Math.sin(th) + (p2.z - p1.z) * Math.cos(th);
      // worth turning to walk only if the nose-first stretch is a real stretch
      if (along > 0.55 * this.k) {
        steps.push({ kind: "move", x: p1.x, z: p1.z, heading: th, mode: "shift", pass: true });
        steps.push({ kind: "move", x: p2.x, z: p2.z, heading: th, mode: "walk", pass: true });
        at = { x: p2.x, z: p2.z, heading: th };
      }
    }
    if (!this.clear(at.x, at.z, at.heading, gx, gz, gh)) {
      const c = this.pivot(at.x, at.z, at.heading, gh);
      steps.push({ kind: "move", x: c.x, z: c.z, heading: gh, mode: "shift", pass: true });
    }
    steps.push({ kind: "move", x: gx, z: gz, heading: gh, mode: "shift" });
    return steps;
  }

  /** Steps that end with the cat sitting at the locator place (x, z), facing the viewer (after a `stand`). */
  private sitAt(x: number, z: number, start: { x: number; z: number; heading: number }): Step[] {
    // it stands a little further back than it sits (the head comes forward as it gets up)
    const g = this.fit(x, z - 0.45 * this.k, 0);
    const steps = this.route(start, g.x, g.z, 0);
    // on the last step-and-turn the paws already go to their sitting places, so it arrives ready to sit
    const last = steps[steps.length - 1];
    if (last && last.kind === "move") last.settle = { x, z };
    return [...steps, { kind: "stance", stance: "sit", x, z }, { kind: "posture", posture: "sit" }];
  }

  private restSteps(posture: RestPosture, standingNow: boolean, start: { x: number; z: number; heading: number }, room: RestPosture | "stretch" = posture): Step[] {
    const safe = this.safeRest(room, start.x, start.z);
    if (!standingNow && !safe.moved && this.downFacing(standingNow)) return [{ kind: "posture", posture }];
    // where it rests is decided once it has stopped (it may drift a little while stopping)
    return [{ kind: "stand" }, { kind: "restPlace", posture: room }, { kind: "posture", posture }];
  }

  private setPlan(steps: Step[], end: Resting): void {
    this.plan = steps;
    this.endState = end;
    this.stepT = 0;
    this.stepInit = false;
    this.gesture = null;
    this.kneadT = -1;
    if (steps.length === 0) {
      if (end !== "away") this.restingGoals(end);
      this.finishPlan();
    }
  }

  private finishPlan(): void {
    this.plan = [];
    this.resting = this.endState;
    this.cautious = false;
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      this.play(p);
    }
  }

  // ───────────────────────────── update ─────────────────────────────

  step(dt: number, mood: Mood): void {
    // Run the plan (several instant steps may complete in one update).
    let guard = 0;
    while (this.plan.length > 0 && guard++ < 8) {
      const s = this.plan[0]!;
      if (!this.stepInit) {
        this.stepInit = true;
        this.stepT = 0;
        this.initStep(s);
      }
      if (!this.runStep(s, dt)) break;
      this.plan.shift();
      this.stepInit = false;
      if (this.plan.length === 0) this.finishPlan();
    }
    this.stepT += dt;
    this.hopT += dt;
    if (this.hopDir === "in" && (this.hopPhase === "air" || this.hopPhase === "land")) {
      this.sinceEntry = 0;
      this.entrySide = this.hopSide;
    } else this.sinceEntry += dt;
    if (this.gesture) this.gestureT += dt;
    this.integrate(dt, mood);
    this.updateRoom();
  }

  /**
   * Free room around the calm sitting cat where it is, cm: from the glow of its head to the nearest
   * wall on the cat's left and on its right, from the glow of its tail to the wall on the tail's
   * side, and from its rump to the back panel. The acting keeps what it adds inside this room.
   */
  readonly room = { left: 99, right: 99, tail: 99, back: 99 };

  private updateRoom(): void {
    const w = this.stage.width / 2;
    const e = this.ext.rest.sit;
    const c = Math.cos(this.body.heading);
    const near = (x: number): number => Math.min(w - x, w + x);
    this.room.left = near(this.body.x + c * e.half);
    this.room.right = near(this.body.x - c * e.half);
    this.room.tail = near(this.body.x + this.tailSide * c * e.tailHalf);
    this.room.back = this.body.z - Math.max(0, c) * e.rear + this.stage.depth;
  }

  private moveMode: "hold" | "walk" | "shift" | "hop" | "fly" = "hold";
  private walkX = 0;
  private walkZ = 0;
  private headingGoal = 0;
  /** A step inserted in front of the plan (the stance step spawns a short route). */
  private insert(steps: Step[]): void {
    this.plan.splice(1, 0, ...steps);
  }

  private setHopPhase(phase: Brain["hopPhase"]): void {
    if (this.hopPhase !== phase) this.hopT = 0;
    this.hopPhase = phase;
  }

  private initStep(s: Step): void {
    switch (s.kind) {
      case "stand":
        // getting up from a posture: it leans forward over its front paws first, then rises
        if (this.visible && this.sit.x + this.hide.x + this.lie.x > 0.5 && this.sitGoal + this.hideGoal + this.lieGoal > 0.5) {
          this.riseT = 0;
          this.windup = this.walkStyle.windup * Math.sqrt(this.H / 7);
          this.riseHeld = true;
        } else {
          this.sitGoal = 0;
          this.hideGoal = 0;
          this.lieGoal = 0;
        }
        this.crouchGoal = 0;
        this.gait.anchor = null;
        this.headingGoal = this.body.heading;
        if (this.visible && !this.offstage() && !this.fits(this.body.x, this.body.z, this.body.heading, 0.03 * this.k)) {
          // it sat where it cannot stand (close to the back panel): it rises a step forward
          const f = this.fit(this.body.x, this.body.z, this.body.heading);
          this.moveMode = "shift";
          this.walkX = f.x;
          this.walkZ = f.z;
        } else this.moveMode = "hold";
        break;
      case "move": {
        this.moveMode = s.mode;
        this.walkX = s.x;
        this.walkZ = s.z;
        this.headingGoal = s.heading;
        // from standing still: shift the weight off the fore paw that steps first (the one on the
        // side it turns to, or toward the goal), then step
        const b = this.body;
        const still = Math.hypot(b.vx, b.vz) < 0.03 * this.H && Math.abs(b.yawRate) < 0.15 && this.walkAmt.x < 0.2;
        if (still && this.sinceLaunch > 1 && this.visible && !this.offstage() && this.hopPhase === "none" && this.sit.x + this.hide.x + this.lie.x < 0.3) {
          this.launchT = 0;
          this.sinceLaunch = 0;
          this.launchDur = this.walkStyle.launch * Math.sqrt(this.H / 7);
          this.launchLifted = false;
          // the fore paw that goes first is the one followed by the hind paw that will be furthest
          // out of place (the fore left is followed by the hind right, the fore right by the hind left)
          const th = b.heading + 0.5 * wrapAngle(s.heading - b.heading);
          const d = Math.hypot(s.x - b.x, s.z - b.z);
          const m = Math.min(d, 1.2 * this.k) / Math.max(d, 1e-6);
          const off = (i: number) => {
            const f = this.gait.feet[i]!;
            const id = this.gait.idealAt(i, b.x + (s.x - b.x) * m, b.z + (s.z - b.z) * m, th, this.tmpV);
            return Math.hypot(f.planted.x - id.x, f.planted.z - id.z);
          };
          const hl = off(2);
          const hr = off(3);
          this.launchSide = Math.abs(hl - hr) > 0.05 * this.k ? (hr > hl ? 1 : -1) : -this.launchSide;
        }
        break;
      }
      case "stance":
        // the paws step to where they belong for the place it will rest at; the body settles onto
        // them as it sits (see "posture")
        this.gait.stance = s.stance;
        this.gait.anchor = s.x !== undefined && s.z !== undefined ? { x: s.x, z: s.z, heading: 0 } : null;
        this.moveMode = "hold";
        break;
      case "restPlace": {
            // face the viewer where it can stand, then settle onto the resting place
        const safe = this.safeRest(s.posture, this.body.x, this.body.z);
        const here = { x: this.body.x, z: this.body.z, heading: this.body.heading };
        const stand = this.fit(safe.x, safe.z, 0);
        this.moveMode = "hold";
        this.headingGoal = this.body.heading;
        const route = this.route(here, stand.x, stand.z, 0);
        const last = route[route.length - 1];
        if (last && last.kind === "move") last.settle = { x: safe.x, z: safe.z };
        this.insert([...route, { kind: "stance", stance: "sit", x: safe.x, z: safe.z }]);
        break;
      }
      case "posture":
        this.sitGoal = s.posture === "sit" ? 1 : 0;
        this.hideGoal = s.posture === "hide" ? 1 : 0;
        this.lieGoal = s.posture === "lie" ? 1 : 0;
        this.crouchGoal = 0;
        // lying and hiding, the hind paws tuck back under the haunches (they shuffle there)
        this.gait.stance = s.posture === "sit" ? "sit" : "low";
        if (this.gait.anchor) {
          this.moveMode = "shift";
          this.walkX = this.gait.anchor.x;
          this.walkZ = this.gait.anchor.z;
          this.headingGoal = 0;
        } else this.moveMode = "hold";
        this.chooseSides();
        break;
      case "knead":
        this.kneadT = 0;
        this.moveMode = "hold";
        break;
      case "gesture":
        this.gesture = s.action;
        this.gestureT = 0;
        this.gestureDur = s.duration;
        this.sitGoal = this.gestureBase === "sit" ? 1 : 0;
        this.hideGoal = this.gestureBase === "hide" ? 1 : 0;
        this.lieGoal = 0;
        this.gait.stance = this.gestureBase === "sit" ? "sit" : "low";
        this.moveMode = "hold";
        this.chooseSides();
        break;
      case "hopOut":
        this.hopSide = s.side;
        this.hopDir = "out";
        this.setHopPhase("gather");
        this.hopX0 = this.body.x;
        this.hopX1 = this.offX(s.side);
        this.moveMode = "hop";
        break;
      case "fadeOut":
        this.moveMode = "hold";
        break;
      case "goOff":
        this.visible = false;
        this.moveMode = "fly";
        this.walkX = this.offX(s.side);
        this.walkZ = this.hopZ();
        this.headingGoal = this.faceIn(s.side);
        break;
      case "hopIn":
        this.hopSide = s.side;
        this.hopDir = "in";
        this.setHopPhase("lead");
        this.hopX0 = this.body.x;
        this.hopX1 = this.landInX(s.side);
        this.moveMode = "hop";
        break;
      case "peekRise":
        this.hopSide = s.side;
        this.hopDir = "in";
        this.setHopPhase("lead");
        this.hopX0 = this.body.x;
        this.hopX1 = this.wallX(s.side) - this.sgn(s.side) * (this.headC - 0.35 * this.ext.headHalf);
        this.moveMode = "hop";
        break;
      case "peekHold":
        this.setHopPhase("peek");
        this.moveMode = "hop";
        break;
      case "peekIn":
        this.hopSide = s.side;
        this.hopDir = "in";
        this.setHopPhase("air");
        this.hopX0 = this.body.x;
        this.hopX1 = this.landInX(s.side);
        this.peekLift = this.lift.x;
        this.moveMode = "hop";
        break;
    }
  }

  /** The tail lies toward the open side, and one-sided gestures use the side away from a near wall. */
  private chooseSides(): void {
    const w = this.stage.width / 2;
    const tailRoom = w - this.ext.rest.sit.tailHalf - 0.28 * this.k;
    if (this.body.x > tailRoom) this.tailSide = -1;
    else if (this.body.x < Math.max(0.2 * this.k, tailRoom - 0.3 * this.k)) this.tailSide = 1;
    this.gestureSide = this.body.x < -0.35 * this.k ? 1 : -1;
  }

  /** Runs one step; returns true when it is done. */
  private runStep(s: Step, dt: number): boolean {
    const H = this.H;
    const speed = Math.hypot(this.body.vx, this.body.vz);
    // nothing on the floor may hold the plan up for long (a travel has ten seconds in all)
    if ((s.kind === "stand" || s.kind === "stance" || s.kind === "posture") && this.stepT > 2.6) {
      if (s.kind === "stand") this.gait.stance = "walk";
      return true;
    }
    if (s.kind === "move" && this.stepT > 4.5) return true;
    switch (s.kind) {
      case "stand": {
        if (this.riseHeld) return false;
        // (up when the haunches are too: they rise last)
        const done = this.sit.x < 0.06 && this.hide.x < 0.06 && this.lie.x < 0.06 && speed < 0.05 * H;
        if (done) this.gait.stance = "walk";
        return done;
      }
      case "move": {
        const d = Math.hypot(this.body.x - s.x, this.body.z - s.z);
        const turn = Math.abs(wrapAngle(this.body.heading - s.heading));
        // (not while it is still on the place it sat on: then it first steps back off it)
        if (s.settle && this.gait.anchor === null && d < 0.7 * this.k && turn < 50 * DEG && Math.hypot(this.body.x - s.settle.x, this.body.z - s.settle.z) > 0.3 * this.k) {
          // nearly there: the paws go straight to their sitting places
          this.gait.stance = "sit";
          this.gait.anchor = { x: s.settle.x, z: s.settle.z, heading: s.heading };
        }
        // (a turn hands over to the walk before it is quite done, so the cat arcs off instead of waiting)
        if (s.pass) return s.mode === "walk" ? d < 0.22 * this.k : d < 0.25 * this.k && turn < 34 * DEG;
        // arriving to sit: once the paws are in their places (or coming down onto them) it sits; the
        // body covers the last millimetres as it settles
        if (s.settle && this.gait.anchor && d < 0.15 * this.k && turn < 8 * DEG && this.gait.settled(this.body, 0.1 * this.k, [0.4, 0.4, 0.55, 0.55])) return true;
        return d < 0.012 * H && speed < 0.04 * H && turn < 5 * DEG && Math.abs(this.body.yawRate) < 0.5;
      }
      case "stance":
        // (before a hop it has straightened up from its walk first)
        if (this.plan[1]?.kind === "hopOut" && (this.walkAmt.x > 0.05 || this.travel.x > 0.05)) return false;
        // (it may start to sit while the last front paw is coming down: the haunches go down
        // under the placed hind paws, and the front settles after them)
        return this.gait.settled(this.body, 0.1 * this.k, this.gait.stance === "sit" ? [0.4, 0.4, 0.55, 0.55] : null);
      case "restPlace":
        return true;
      case "posture": {
        const w = s.posture === "sit" ? this.sit.x : s.posture === "hide" ? this.hide.x : this.lie.x;
        return w > 0.94;
      }
      case "knead":
        if (this.stepT >= KNEAD_SECONDS) {
          this.kneadT = -1;
          return true;
        }
        this.kneadT = this.stepT;
        return false;
      case "gesture":
        return this.gestureT >= s.duration;
      case "fadeOut":
        if (this.glow > 0.002 || this.glowTarget > 0) return false;
        this.visible = false;
        this.lastWall = this.body.x < 0 ? "left" : "right";
        return true;
      case "goOff":
        return Math.abs(this.body.x - this.walkX) < 0.02 * H && Math.abs(this.body.z - this.walkZ) < 0.02 * H && speed < 0.1 * H && this.facing(this.headingGoal, 3) && Math.abs(this.body.yawRate) < 0.3;
      case "hopOut":
        return this.runHop(dt, false);
      case "hopIn":
        return this.runHop(dt, true);
      case "peekRise": {
        if (this.hopPhase === "lead") {
          this.glowTarget = 1;
          if (this.stepT >= HOP.lead) {
            this.replant();
            this.visible = true;
            this.setHopPhase("peek");
            this.stepT = 0;
          }
          return false;
        }
        const u = clamp(this.stepT / HOP.peekRise, 0, 1);
        this.setHopX(smootherstep(u), dt);
        this.lift.step(0.2 * H * smoothstep(u * 1.3), 0.08, dt);
        this.carryTo(smoothstep(u / 0.3));
        this.tuck(0.08 * H * smoothstep(u * 1.5), 0.3 * this.k * smoothstep(u * 1.5));
        return u >= 1;
      }
      case "peekHold":
        this.peekLook = smoothstep(this.stepT / 0.5);
        this.lift.step(0.2 * H + 0.018 * H * Math.sin(this.stepT * 3.2), 0.1, dt);
        return this.stepT >= HOP.peekHold;
      case "peekIn": {
        const u = clamp(this.stepT / HOP.air, 0, 1);
        this.hopU = u;
        if (u < 1) {
          this.peekLook = 1 - smoothstep(u * 2);
          this.setHopX(smootherstep(u), dt);
          this.lift.step(this.peekLift * (1 - smoothstep(u)) + 0.24 * H * bump(u), 0.04, dt);
          this.hopPitch = 12 * bump(u);
          if (u >= 0.75 && !this.landingPrepared) this.prepareLanding();
          this.crouchGoal = 0.5 * smoothstep((u - 0.7) / 0.3);
          this.carryTo(1 - smoothstep((u - 0.79) / 0.21), 1 - smoothstep((u - 0.75) / 0.24));
          this.tuck(0.08 * H * (1 - smoothstep(u)), 0.3 * this.k * (1 - smoothstep(u)));
          return false;
        }
        if (this.hopPhase !== "land") {
          if (!this.landingPrepared) this.prepareLanding();
          this.setHopX(1, dt);
          this.body.vx = 0;
          this.hopPitch = 0;
          this.peekLook = 0;
          this.carryTo(0);
          this.tuck(0, 0);
        }
        // Use one lift step per frame through the transition into landing.
        if (this.stepT < HOP.air + HOP.landIn) {
          this.setHopPhase("land");
          const l = (this.stepT - HOP.air) / HOP.landIn;
          this.lift.step(0, 0.04, dt);
          this.crouchGoal = 0.5 * (1 - smoothstep(l)) + 0.3 * bump(l);
          return false;
        }
        this.endHop();
        return true;
      }
    }
  }

  private setHopX(f: number, dt: number): void {
    const x = this.hopX0 + (this.hopX1 - this.hopX0) * f;
    this.body.vx = dt > 0 ? (x - this.body.x) / dt : this.body.vx;
    this.body.vz = 0;
    this.body.x = x;
  }

  private carryTo(c: number, xz = c): void {
    this.carryOverride = c;
    this.carryXZOverride = xz;
  }

  private carryXZOverride = 0;

  private tuck(lift: number, reach: number): void {
    for (let i = 0; i < 4; i++) {
      this.gait.carryLift[i] = lift;
      this.gait.carryReach[i] = i < 2 ? reach : -reach;
    }
  }

  private carryOverride: number | null = null;

  // Retain the last airborne foot targets if another action cuts the float short.
  private readonly floatTuck = [0, 0, 0, 0];

  /** At the end of the air phase: plant the paws where they will land. */
  private prepareLanding(): void {
    const x = this.hopX1;
    this.gait.feet.forEach((f, i) => {
      this.gait.idealAt(i, x, this.body.z, this.body.heading, f.planted);
      f.pos.copy(f.planted);
      f.swinging = false;
      f.yaw = f.fromYaw = f.toYaw = this.body.heading;
    });
    this.landingPrepared = true;
  }

  private landingPrepared = false;

  private replant(): void {
    this.gait.resolve(this.body, 0);
    this.gait.replantHere(this.body.heading);
    this.gait.carry = 0;
    this.carrySpring.set(0);
  }

  private endHop(): void {
    this.setHopPhase("none");
    this.hopU = 0;
    this.hopPitch = 0;
    this.hopLean = 0;
    this.carryOverride = null;
    this.landingPrepared = false;
    this.crouchGoal = 0;
    this.peekLook = 0;
    this.tuck(0, 0);
  }

  /** Hop out (gather, air, land) or hop in (lead, gather, air, land). Returns true when done. */
  private runHop(dt: number, entering: boolean): boolean {
    const H = this.H;
    let t = this.stepT;
    if (entering) {
      if (t < HOP.lead) {
        this.setHopPhase("lead");
        this.glowTarget = 1;
        return false;
      }
      if (!this.visible) {
        this.replant();
        this.visible = true;
      }
      t -= HOP.lead;
    }
    // coming in, the gather happens unseen beyond the wall: keep it short
    const gather = entering ? 0.22 : HOP.gather;
    if (t < gather) {
      this.setHopPhase("gather");
      const g = t / gather;
      // sink (anticipation), hold, and a little deeper just before the spring
      this.crouchGoal = entering ? 0.7 * smoothstep(g * 1.6) : 0.8 * smoothstep(g * 3.2) + 0.16 * smoothstep((g - 0.78) / 0.2);
      this.hopLean = -0.3 * this.k * smoothstep(g * 3.0);
      return false;
    }
    t -= gather;
    if (t < HOP.air) {
      this.setHopPhase("air");
      const u = t / HOP.air;
      this.hopU = u;
      // legs fold a little as the paws reach for the floor, so the landing is absorbed
      this.crouchGoal = 0.5 * smoothstep((u - 0.7) / 0.3);
      this.hopLean = -0.3 * this.k * (1 - smoothstep(u * 4));
      this.setHopX(smootherstep(u), dt);
      this.lift.step(0.3 * H * bump(u), 0.035, dt);
      this.hopPitch = -17 * Math.sin(2 * Math.PI * u) * (u < 0.5 ? 1 : 0.8);
      if (u >= 0.75 && !this.landingPrepared) this.prepareLanding();
      this.carryTo(smoothstep(u / 0.1) * (1 - smoothstep((u - 0.79) / 0.21)),
        smoothstep((u - 0.06) / 0.14) * (1 - smoothstep((u - 0.75) / 0.24)));
      this.tuck(0.12 * H * bump(u), 0.5 * this.k * bump(u));
      return false;
    }
    if (this.hopPhase !== "land") {
      if (!this.landingPrepared) this.prepareLanding();
      this.setHopX(1, dt);
      this.body.vx = 0;
      this.hopPitch = 0;
      this.hopLean = 0;
      this.carryTo(0);
      this.tuck(0, 0);
    }
    t -= HOP.air;
    const land = entering ? HOP.landIn : HOP.land;
    if (t < land) {
      this.setHopPhase("land");
      this.lift.step(0, 0.04, dt);
      this.crouchGoal = 0.5 * (1 - smoothstep(t / land)) + (entering ? 0.34 : 0.1) * bump(t / land);
      return false;
    }
    this.endHop();
    return true;
  }

  // ───────────────────────────── integration ─────────────────────────────

  /** The walk's style from the mood (curious walks like a stalk close to the glass). */
  private updateStyle(dt: number, mood: Mood): void {
    const b = this.body;
    const toGlass = -(b.z + this.ext.front * Math.cos(b.heading));
    const near = 1 - smoothstep((toGlass - 1.0 * this.k) / (1.5 * this.k));
    const goal: Record<WalkStyleName, number> = { walk: 0, stalk: 0, trot: 0, heavy: 0 };
    if (mood === "wary") goal.stalk = 1;
    else if (mood === "playful") goal.trot = 1;
    else if (mood === "sleepy") goal.heavy = 1;
    else if (mood === "curious") {
      goal.stalk = 0.8 * near;
      goal.walk = 1 - goal.stalk;
    } else goal.walk = 1;
    let sum = 0;
    for (let i = 0; i < 4; i++) sum += Math.max(0, this.styleW[i]!.step(goal[STYLE_NAMES[i]!], 0.3, dt));
    const v = this.styleV;
    v.fill(0);
    for (let i = 0; i < 4; i++) {
      const row = STYLE_ROWS[i]!;
      const wi = Math.max(0, this.styleW[i]!.x) / Math.max(1e-6, sum);
      for (let j = 0; j < row.length; j++) v[j] = v[j]! + wi * row[j]!;
    }
    const st = this.walkStyle;
    st.speed = v[0]!; st.cadence = v[1]!; st.swing = v[2]!; st.lift = v[3]!; st.turn = v[4]!; st.launch = v[5]!; st.windup = v[6]!;
    const gs = this.gait.style;
    gs.cadence = st.cadence;
    gs.vRef = this.vmax * st.speed;
    gs.swing = st.swing;
    gs.lift = st.lift;
  }

  private integrate(dt: number, mood: Mood): void {
    const b = this.body;
    const H = this.H;
    this.updateStyle(dt, mood);
    // getting up: the lean forward, then the haunches rise
    if (this.riseT < 50) this.riseT += dt;
    if (this.sinceLaunch < 50) this.sinceLaunch += dt;
    b.vGoal = 0;
    b.vgx = b.vx;
    b.vgz = b.vz;
    if (this.riseHeld && this.plan[0]?.kind !== "stand") this.riseHeld = false;
    else if (this.riseHeld && this.riseT >= this.windup) {
      this.riseHeld = false;
      this.sitGoal = 0;
      this.hideGoal = 0;
      this.lieGoal = 0;
    }
    this.lean.step(this.riseHeld && this.plan[0]?.kind === "stand" ? 1 : 0, this.riseHeld ? Math.max(0.02, this.windup / 3) : 0.09, dt);
    // the first step of a walk: the weight shifts, a fore paw lifts, the body gets under way
    const launching = this.launchT < this.launchDur && this.plan[0]?.kind === "move";
    if (!launching) this.launchT = 99;
    else this.launchT += dt;
    const liftAt = 0.55 * this.launchDur;
    const holding = launching && this.launchT < liftAt;
    if (launching && !holding && !this.launchLifted) {
      this.launchLifted = true;
      this.gait.startWith(this.launchSide > 0 ? 0 : 1);
    }
    const go = launching ? smoothstep((this.launchT - liftAt) / Math.max(1e-3, this.launchDur - liftAt)) : 1;
    this.shift.step(holding ? 1 : 0, holding ? Math.max(0.02, liftAt / 3) : 0.1, dt);
    // locomotion
    if (this.moveMode !== "hop") {
      let tx = b.x;
      let tz = b.z;
      if (this.moveMode !== "hold") {
        tx = this.walkX;
        tz = this.walkZ;
      }
      const dx = tx - b.x;
      const dz = tz - b.z;
      const dist = Math.hypot(dx, dz);
      const fly = this.moveMode === "fly";
      let desired = 0;
      if (this.moveMode !== "hold" && dist > 1e-6) {
        const vmax = fly ? 6 * H : (this.moveMode === "walk" ? this.vmax : 0.6 * this.vmax) * this.walkStyle.speed;
        const pass = this.plan[0]?.kind === "move" && this.plan[0].pass === true && this.plan.length > 1;
        desired = Math.min(vmax, Math.sqrt(2 * 2.2 * H * dist), 3.2 * dist);
        if (this.moveMode === "walk") {
          // nose first: hold back until it faces the way it is going; walking on into a turn, it
          // slows down for it (gently: the paws it puts down now are for where it will be)
          if (pass) {
            const next = this.plan[1];
            const turnNext = next?.kind === "move" ? Math.abs(wrapAngle(next.heading - b.heading)) : 0;
            const vNext = next?.kind === "move" && next.mode === "shift" ? vmax * (0.25 + 0.75 * clamp(1 - turnNext / (60 * DEG), 0, 1)) : vmax;
            desired = Math.min(vmax, Math.sqrt(2 * 1.2 * H * Math.max(0, dist - 0.22 * this.k) + vNext * vNext));
          }
          if (dist > 0.35 * this.k) this.headingGoal = Math.atan2(dx, dz);
          const err = Math.abs(wrapAngle(this.headingGoal - b.heading));
          desired *= clamp((Math.cos(err) - Math.cos(40 * DEG)) / (1 - Math.cos(40 * DEG)), 0, 1);
        } else if (this.moveMode === "shift") {
          // a step-and-turn: the feet keep pace with the turn
          const turnTime = Math.abs(wrapAngle(this.headingGoal - b.heading)) / (2.2 / this.walkStyle.turn);
          if (turnTime > 0.2) desired = Math.min(desired, (dist / turnTime) * 1.3 + 0.03 * vmax);
        }
        if (!fly) desired *= go;
      }
      b.vGoal = desired;
      const ux = dist > 1e-6 ? dx / dist : 0;
      const uz = dist > 1e-6 ? dz / dist : 0;
      b.vgx = desired * ux;
      b.vgz = desired * uz;
      // (on foot it gets under way over a step or two, so the paws keep up)
      b.vTau = fly ? 0.1 : 0.2;
      const e = Math.exp(-dt / b.vTau);
      b.vx = desired * ux + (b.vx - desired * ux) * e;
      b.vz = desired * uz + (b.vz - desired * uz) * e;
      const x0 = b.x;
      const z0 = b.z;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      // A standing cat keeps its head and rump off the walls: where it stood inside, it stays
      // inside (a step waits for the turn that makes room for it); where it did not (just landed),
      // it is nudged in.
      if (!fly && this.visible && !this.offstage() && this.sit.x + this.hide.x + this.lie.x < 0.5 && (this.gait.stance === "walk" || this.moveMode === "shift")) {
        const l = this.limits(b.heading, KEEP_IN * this.k);
        const cx = clamp(b.x, l.xlo, l.xhi);
        const cz = Math.max(b.z, l.zlo);
        const hold = this.fits(x0, z0, b.heading, (KEEP_IN - 0.01) * this.k) ? 1 : 1 - Math.exp(-dt / 0.12);
        b.x += (cx - b.x) * hold;
        b.z += (cz - b.z) * hold;
      }
    }
    this.headingSpring.x = b.heading;
    this.headingSpring.v = b.yawRate;
    if (this.moveMode === "fly") this.headingSpring.step(this.headingGoal, 0.15, dt);
    // (while it shifts its weight for the first step it does not turn yet)
    else if (holding) this.headingSpring.step(b.heading, TURN_HALFLIFE, dt);
    else if (this.moveMode !== "hop") this.headingSpring.step(this.visible && !this.offstage() && this.sit.x + this.hide.x + this.lie.x < 0.5 ? this.turnTo(this.headingGoal) : this.headingGoal, TURN_HALFLIFE * this.walkStyle.turn, dt);
    else this.headingSpring.step(b.heading, 0.3, dt);
    // (on foot it turns no faster than its paws can step round: about 0.75 rad a step)
    if (this.moveMode !== "fly" && this.moveMode !== "hop" && this.visible) {
      const yawMax = this.yawMax();
      if (Math.abs(this.headingSpring.v) > yawMax) {
        this.headingSpring.v = Math.sign(this.headingSpring.v) * yawMax;
        this.headingSpring.x = b.heading + this.headingSpring.v * dt;
      }
    }
    b.heading = wrapAngle(this.headingSpring.x);
    b.yawRate = this.headingSpring.v;
    const moving = this.visible && this.hopPhase === "none" ? clamp((Math.hypot(b.vx, b.vz) + Math.abs(b.yawRate) * 1.2 * this.k) / (0.6 * this.vmax * this.walkStyle.speed), 0, 1) : 0;
    this.walkAmt.step(moving, 0.12, dt);
    const k0 = this.plan[0]?.kind;
    // (before a hop it straightens up from its walk while its paws settle: the hop is its own)
    const beforeHop = k0 === "stance" && this.plan[1]?.kind === "hopOut";
    const onTheWay = this.visible && this.hopPhase === "none" && !beforeHop && (k0 === "move" || k0 === "stance" || (k0 === "stand" && this.sitGoal + this.hideGoal + this.lieGoal < 0.5));
    this.travel.step(onTheWay && this.sit.x + this.hide.x + this.lie.x < 0.5 ? 1 : 0, beforeHop ? 0.07 : 0.2, dt);
    this.beforeHop = beforeHop;

    this.pitchEase.step(this.hopPitch, 0.03, dt);
    this.leanEase.step(this.hopLean, 0.04, dt);

    // postures
    const hl = this.cautious ? 0.5 : 0.2;
    this.sit.step(this.sitGoal, hl, dt);
    const g = this.gesture;
    this.crouch.step(this.crouchGoal, this.hopPhase === "none" ? 0.16 : 0.085, dt);
    this.hide.step(this.hideGoal, this.hideGoal > 0.5 ? 0.11 : hl * 1.4, dt);
    this.lie.step(this.lieGoal, 0.36, dt);
    {
      const goal = clamp(this.sitGoal + this.hideGoal + this.lieGoal, 0, 1);
      const leaving = this.hide.x >= Math.max(this.sit.x, this.lie.x) ? hl * 1.4 : this.lie.x >= this.sit.x ? 0.36 : hl;
      this.down.step(goal, goal > this.down.x ? (this.hideGoal > 0.5 ? 0.11 : this.lieGoal > 0.5 ? 0.36 : hl) : leaving, dt);
    }
    this.stretch.step(g === "stretch" && this.hide.x < 0.5 ? this.stretchEnvelope() : 0, 0.12, dt);
    const float = g === "float" ? this.floatEnvelope() : 0;
    if (this.hopPhase === "none") {
      const bob = g === "float" ? 0.010 * Math.sin((this.gestureT - 0.8) * 2 * Math.PI / 0.83) : 0;
      this.lift.step(H * float * (0.184 + bob), g === "float" ? 0.085 : 0.14, dt);
    }

    // feet
    // Spread the landing release independently of the body’s descent.
    const floatCarry = g === "float"
      ? smoothstep(this.floatRise() * 3) *
        (1 - smoothstep((this.gestureT - (this.gestureDur - 0.64)) / 0.35))
      : 0;
    const carryGoal = this.carryOverride ?? (this.visible ? floatCarry : 1);
    if (this.carryOverride !== null) this.carrySpring.set(carryGoal);
    else this.carrySpring.step(carryGoal, 0.06, dt);
    this.gait.carry = clamp(this.carrySpring.x, 0, 1);
    this.gait.carryXZ = this.carryOverride !== null ? clamp(this.carryXZOverride, 0, 1) : this.gait.carry;
    if (this.hopPhase === "none") {
      const release = g !== "float" && this.floatTuck.some((lift) => lift > 0) ? Math.exp(-dt / 0.075) : 0;
      for (let i = 0; i < 4; i++) {
        const lift = g === "float"
          ? H * (0.035 * float + (i < 2 ? 0.031 : 0.014) * this.floatPaddle(i))
          : this.floatTuck[i]! * release;
        this.floatTuck[i] = lift < 0.0001 * H ? 0 : lift;
        this.gait.carryLift[i] = this.floatTuck[i]!;
        this.gait.carryReach[i] = 0;
      }
    }
    // paws step while it stands; while it is down they only shuffle to their places for the posture
    const standing = this.sit.x < 0.2 && this.lie.x < 0.2 && this.hide.x < 0.2 && this.crouch.x < 0.6;
    const mayStep = this.visible && this.hopPhase === "none" && g !== "float" && !holding && (standing || (this.gait.stance !== "walk" && this.stretch.x < 0.1 && this.plan[0]?.kind !== "stand"));
    // the clock runs while it is on its way (a move, or rising a step forward); otherwise the paws
    // only settle into their places
    const walking = (k0 === "move" && (this.moveMode === "walk" || this.moveMode === "shift")) || (k0 === "stand" && this.moveMode === "shift");
    this.gait.step(dt, b, mayStep, 0.1 * this.k, walking);
    this.gait.resolve(b, this.lift.x);

    // wall effect strength: on from the lead-in glow (entering) or take-off (leaving) until the
    // cat is wholly through the plane; then it fades.
    if (this.hopPhase === "air" || this.hopPhase === "peek") {
      const p = this.beyondFraction(this.hopSide, 0.3 * this.k);
      this.glowTarget = this.visible && (this.hopPhase === "peek" || (p > 0 && p < 1)) ? 1 : 0;
    } else if (this.hopPhase !== "lead") this.glowTarget = 0;
    if (this.glow <= 0 && this.glowTarget > 0) {
      this.glowAge = 0;
      this.burstAge = -1;
    } else this.glowAge += dt;
    if (this.burstAge >= 0) this.burstAge += dt;
    else if (this.visible && this.glowTarget > 0 && (this.hopPhase === "air" || this.hopPhase === "peek") && this.beyondFraction(this.hopSide, 0.3 * this.k) > 0) this.burstAge = 0;
    const rate = this.glowTarget > this.glow ? 5 : 0.9;
    this.glow = clamp(this.glow + clamp(this.glowTarget - this.glow, -rate * dt, rate * dt), 0, 1);
    if (this.glowTarget > 0 || this.hopPhase !== "none") {
      this.glowPoint.x = this.wallX(this.hopSide);
      this.glowPoint.y = this.chestY;
      this.glowPoint.z = b.z;
    }
  }

  gestureEnvelope(): number {
    if (!this.gesture) return 0;
    const t = this.gestureT;
    const d = this.gestureDur;
    return smoothstep(t / 0.3) * (1 - smoothstep((t - (d - 0.4)) / 0.4));
  }

  stretchEnvelope(): number {
    if (this.gesture !== "stretch") return 0;
    const t = this.gestureT;
    const d = this.gestureDur;
    // (it gathers itself for 0.2 s first, then goes up quickly: see the stretch in acting.ts)
    return smoothstep((t - 0.14) / 0.32) * (1 - smoothstep((t - (d - 1.1)) / 0.7));
  }

  floatEnvelope(): number {
    if (this.gesture !== "float") return 0;
    const t = this.gestureT;
    const d = this.gestureDur;
    return this.floatRise() * (1 - smoothstep((t - (d - 0.92)) / 0.63));
  }

  private floatRise(): number {
    return smoothstep((this.gestureT - 0.08) / 0.57);
  }

  floatPaddle(paw: number): number {
    const start = 0.83 + (paw % 2) * 0.23 + (paw < 2 ? 0 : 0.16);
    return bump(clamp((this.gestureT - start) / 0.62, 0, 1));
  }

  /**
   * 0..1: how much of the tail is still on its way through the wall the cat came in by (it holds
   * the tail straight out behind until it has drawn clear, so it comes through root first).
   */
  tailThrough(tailLength: number): number {
    // (`tailLength` in design centimetres)
    if (!this.visible || this.sinceEntry > 6) return 0;
    const sgn = this.sgn(this.entrySide);
    const rumpX = this.body.x - Math.sin(this.body.heading) * (this.ext.rear - this.ext.rumpHalf);
    const inside = this.stage.width / 2 + sgn * rumpX;
    const away = -sgn * Math.sin(this.body.heading);
    return (1 - smoothstep((inside / (tailLength * this.k) - 0.5) / 0.5)) * smoothstep((away - 0.72) / 0.22) * (1 - smoothstep((this.sinceEntry - 4) / 2));
  }

  /** The crossing in progress for `crossing()`, or null. */
  crossingInfo(): { side: Side; direction: "out" | "in"; progress: number; glow: number } | null {
    if (this.glow <= 0 && this.glowTarget <= 0) return null;
    const p = this.beyondFraction(this.hopSide);
    return { side: this.hopSide, direction: this.hopDir, progress: this.hopDir === "out" ? p : 1 - p, glow: this.glow };
  }

  /** How much of the cat is on stage (light dimming), 0..1. */
  visibleFraction(): number {
    if (!this.visible) return 0;
    return 1 - Math.max(this.beyondFraction("left"), this.beyondFraction("right"));
  }
}
