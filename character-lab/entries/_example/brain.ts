/**
 * The example's behaviour: turns `play(action)` into a plan of small steps (stand, turn, walk,
 * settle, sit, hop out, hop in, ...) and runs it. It owns the cat's place on the floor (the
 * locator: position, velocity, heading), the posture weights, the gait, the hops and the wall
 * effect's strength. `index.ts` turns its state into a pose.
 *
 * Everything moves through springs or fixed smooth curves, so goals may change at any moment
 * without a pop; nothing happens when dt is 0.
 */
import { spotPosition, travelSpot, type Action, type Mood, type StageInfo } from "../../src/api";
import { AngleSpring, DEG, bump, clamp, smoothstep, smootherstep, Spring, wrapAngle } from "./math";
import { Gait, type Body } from "./gait";

export type Side = "left" | "right";
type Resting = "idle" | "curl_sleep" | "hide" | "away";
type PostureName = "sit" | "crouch" | "lie";

type Step =
  | { kind: "stand" }
  | { kind: "turn"; heading: number }
  | { kind: "walk"; x: number; z: number; heading?: number }
  | { kind: "stance"; stance: "walk" | "sit" }
  | { kind: "posture"; posture: PostureName }
  | { kind: "restPlace"; posture: PostureName }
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
  look_around: 2.4,
  acknowledge: 1.2,
  paw_wave: 2.0,
  lean_in: 1.8,
  head_tilt: 1.4,
  startle: 0.9,
  stretch: 2.4,
  float: 2.6,
  wake: 1.6,
  peek: 1.6,
};

/** Sizes the brain needs, all in cm (already scaled to the target height). */
export interface Extents {
  /** Standing: how far the body reaches in front of / behind / beside the locator. */
  front: number;
  rear: number;
  half: number;
  /** Sitting at rest: frontmost body point relative to the locator. */
  sitFront: number;
  /** Resting postures (body and halo, sway allowance included): how far back and to the side they reach. */
  rest: Record<"sit" | "lie" | "crouch", { rear: number; half: number }>;
}

const HOP = { gather: 0.42, air: 0.62, land: 0.4, lead: 0.35, peekRise: 0.8, peekHold: 1.4, landIn: 0.45 };

export class Brain {
  readonly body: Body = { x: 0, z: 0, vx: 0, vz: 0, heading: 0, yawRate: 0 };
  readonly gait: Gait;
  readonly sit = new Spring(1);
  readonly crouch = new Spring(0);
  readonly lie = new Spring(0);
  readonly stretch = new Spring(0);
  /** Body lift above the posture (hops, float, peek), cm. */
  readonly lift = new Spring(0);
  /** Hop pitch offset, degrees (nose up on take-off, down on landing). */
  hopPitch = 0;
  /** Extra forward lean of the hips during the gather, cm. */
  hopLean = 0;
  private readonly headingSpring = new AngleSpring(0);
  private readonly carrySpring = new Spring(0);
  private sitGoal = 1;
  private crouchGoal = 0;
  private lieGoal = 0;
  private cautious = false;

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

  /** Hop/peek state for the pose and the effect. */
  hopU = 0;
  hopPhase: "none" | "gather" | "air" | "land" | "lead" | "peek" = "none";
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
  readonly glowPoint = { x: 0, y: 0, z: 0 };
  /** Chest height (stage), set by index.ts each update for the effect position. */
  chestY = 0;

  private readonly H: number;
  private readonly vmax: number;

  constructor(
    private readonly stage: StageInfo,
    targetHeight: number,
    private readonly k: number,
    private readonly ext: Extents,
    private readonly random: () => number,
  ) {
    this.H = targetHeight;
    // a slow cat walk: 6 cm/s for a 7 cm cat, scaling like sqrt(size) (Froude) for other sizes
    this.vmax = 6 * Math.sqrt(targetHeight / 7);
    this.gait = new Gait(k, 2.0 * k, 0.05 * targetHeight);
    // keep planted paws clear of the wall planes (a paw on the plane would be cut in half)
    this.gait.wallLimit = stage.width / 2 - 0.12 * targetHeight;
    this.gait.frontLimit = 0.04 * targetHeight;
    const home = this.spotRoot("home");
    this.body.x = home.x;
    this.body.z = home.z;
    this.gait.stance = "sit";
    this.gait.placeAll(this.body);
    this.gait.resolve(this.body, 0);
    void this.random;
  }

  // ───────────────────────────── geometry helpers ─────────────────────────────

  /** Where the locator stands when the cat sits at a spot facing the viewer. */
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

  /** Launch point for a hop out (nose just short of the wall). */
  private launchX(side: Side): number {
    return this.sgn(side) * Math.max(0, this.stage.width / 2 - this.ext.front - 0.7 * this.k);
  }

  /** Off-stage standing point beyond a wall (wholly beyond it, whichever way it faces). */
  private offX(side: Side): number {
    return this.sgn(side) * (this.stage.width / 2 + Math.max(this.ext.front, this.ext.rear) + 0.6 * this.k);
  }

  /** Landing point after hopping in (wholly inside, facing in). */
  private landInX(side: Side): number {
    return this.sgn(side) * Math.max(0, this.stage.width / 2 - this.ext.rear - 0.6 * this.k);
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
    const hw = e.half + margin;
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
    return (k === "peekRise" || k === "peekHold") && this.visible;
  }

  private buildPlan(action: Action): void {
    const steps: Step[] = [];
    const wasHiding = this.resting === "hide" && this.plan.length === 0;
    const wasAsleep = this.resting === "curl_sleep" && this.plan.length === 0;
    // Cancel a hop that has not left the floor yet (gather, or the lead-in glow before an entry).
    if (!this.peekActive() && this.hopPhase !== "none") {
      this.endHop();
      this.glowTarget = 0;
    }
    let onStageAfter = false;

    if (this.peekActive()) {
      // Head and shoulders are through the wall: come in (hopping), then play.
      steps.push({ kind: "peekIn", side: this.hopSide });
      onStageAfter = true;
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
        steps.push(...this.sitFacingSteps(true));
        this.setPlan(steps, "idle");
        return;
      }
      const side: Side = action === "enter_left" ? "left" : action === "enter_right" ? "right" : sideNow;
      steps.push({ kind: "goOff", side }, { kind: "hopIn", side });
      onStageAfter = true;
    } else if (action === "away") {
      action = this.leaveName(this.nearerSide());
    }
    this.reported = action;

    switch (action) {
      case "idle":
        steps.push(...this.sitFacingSteps(onStageAfter));
        this.setPlan(steps, "idle");
        return;
      case "curl_sleep":
        steps.push(...this.restSteps("lie", onStageAfter));
        this.setPlan(steps, "curl_sleep");
        return;
      case "hide":
        steps.push(...this.restSteps("crouch", onStageAfter));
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
        const there = !onStageAfter && Math.hypot(this.body.x - p.x, this.body.z - p.z) < 0.02 * this.H && this.sit.x > 0.9 && this.facing(0, 4);
        if (!there) steps.push({ kind: "stand" }, { kind: "walk", x: p.x, z: p.z }, { kind: "turn", heading: 0 }, { kind: "stance", stance: "sit" }, { kind: "posture", posture: "sit" });
        this.setPlan(steps, "idle");
        return;
      }
      case "leave_left":
      case "leave_right": {
        // Turn toward the wall while moving to the launch point (walking closer, or backing up
        // for a run-up when it is already nearer the wall than that), gather, hop.
        const side: Side = action === "leave_left" ? "left" : "right";
        // Move to the launch point first (keeping the heading, so the head never pokes into the
        // wall before the hop), then turn to face the wall, settle the paws, gather, hop.
        steps.push({ kind: "stand" });
        steps.push({ kind: "walk", x: this.launchX(side), z: this.clampZ(this.body.z), heading: NaN });
        steps.push({ kind: "turn", heading: this.faceWall(side) }, { kind: "stance", stance: "walk" }, { kind: "hopOut", side }, { kind: "fadeOut" });
        this.setPlan(steps, "away");
        return;
      }
      default: {
        // one-shots and transitions
        const duration = GESTURE_SECONDS[action] ?? 1.5;
        const hiding = wasHiding && !onStageAfter;
        if (action === "wake" && wasAsleep) {
          steps.push({ kind: "posture", posture: "sit" });
        } else if (action === "peek" && hiding) {
          this.cautious = true;
          steps.push({ kind: "posture", posture: "sit" });
        } else if (!hiding) {
          steps.push(...this.sitFacingSteps(onStageAfter));
        }
        steps.push({ kind: "gesture", action, duration });
        const end: Resting = hiding && action !== "peek" && action !== "wake" ? "hide" : "idle";
        this.gestureBase = end === "hide" ? "crouch" : "sit";
        this.setPlan(steps, end);
      }
    }
  }

  private gestureBase: PostureName = "sit";

  private restingGoals(r: Resting): void {
    this.sitGoal = r === "idle" ? 1 : 0;
    this.crouchGoal = r === "hide" ? 1 : 0;
    this.lieGoal = r === "curl_sleep" ? 1 : 0;
  }

  private clampZ(z: number): number {
    return clamp(z, -this.stage.depth + this.ext.half + 0.2 * this.k, -this.ext.half - 0.2 * this.k);
  }

  /** True when the cat is down (sitting, lying or crouched) facing the viewer, feet in the sit stance and still. */
  private downFacing(standingNow: boolean): boolean {
    const still = Math.hypot(this.body.vx, this.body.vz) < 0.05 * this.H && Math.abs(this.body.yawRate) < 0.3;
    const down = this.sit.x + this.lie.x + this.crouch.x > 0.5 && this.sitGoal + this.lieGoal + this.crouchGoal > 0.5;
    return !standingNow && still && down && this.facing(0, 4) && this.gait.stance === "sit" && !this.gait.feet.some((f) => f.swinging);
  }

  /**
   * Where the cat can rest in `posture` facing the viewer near where it is: inside both walls and in
   * front of the back panel (so a stop in the middle of a travel never rests across a wall).
   */
  private safeRest(posture: PostureName): { x: number; z: number; moved: boolean } {
    const r = this.ext.rest[posture];
    const xMax = Math.max(0, this.stage.width / 2 - r.half - 0.1 * this.k);
    const zMin = -this.stage.depth + r.rear + 0.15 * this.k;
    const x = clamp(this.body.x, -xMax, xMax);
    const z = Math.min(Math.max(this.body.z, zMin), -this.ext.sitFront);
    return { x, z, moved: Math.hypot(x - this.body.x, z - this.body.z) > 0.01 * this.H };
  }

  /** Steps that end with the cat sitting facing the viewer where it is. */
  private sitFacingSteps(standingNow: boolean): Step[] {
    return this.restSteps("sit", standingNow);
  }

  private restSteps(posture: PostureName, standingNow: boolean): Step[] {
    const safe = this.safeRest(posture);
    if (!safe.moved && this.downFacing(standingNow)) return [{ kind: "posture", posture }];
    // where it rests is decided once it has stopped (it may drift a little while stopping)
    return [{ kind: "stand" }, { kind: "restPlace", posture }, { kind: "turn", heading: 0 }, { kind: "stance", stance: "sit" }, { kind: "posture", posture }];
  }

  private setPlan(steps: Step[], end: Resting): void {
    this.plan = steps;
    this.endState = end;
    this.stepT = 0;
    this.stepInit = false;
    this.gesture = null;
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
    if (this.gesture) this.gestureT += dt;
    this.integrate(dt, mood);
  }

  private moveMode: "hold" | "walk" | "turn" | "hop" | "fly" = "hold";
  private walkX = 0;
  private walkZ = 0;
  private walkHeading: number | null = null;
  private headingGoal = 0;

  private initStep(s: Step): void {
    switch (s.kind) {
      case "stand":
        this.sitGoal = 0;
        this.crouchGoal = 0;
        this.lieGoal = 0;
        this.moveMode = "hold";
        this.headingGoal = this.body.heading;
        break;
      case "turn":
        this.moveMode = "turn";
        this.headingGoal = s.heading;
        break;
      case "walk":
        this.moveMode = "walk";
        this.walkX = s.x;
        this.walkZ = s.z;
        this.walkHeading = s.heading === undefined ? null : Number.isNaN(s.heading) ? this.body.heading : s.heading;
        break;
      case "stance":
        this.gait.stance = s.stance;
        this.moveMode = "hold";
        break;
      case "restPlace": {
        const safe = this.safeRest(s.posture);
        this.moveMode = safe.moved ? "walk" : "hold";
        this.walkX = safe.x;
        this.walkZ = safe.z;
        this.walkHeading = null;
        break;
      }
      case "posture":
        this.sitGoal = s.posture === "sit" ? 1 : 0;
        this.crouchGoal = s.posture === "crouch" ? 1 : 0;
        this.lieGoal = s.posture === "lie" ? 1 : 0;
        this.moveMode = "hold";
        break;
      case "gesture":
        this.gesture = s.action;
        this.gestureT = 0;
        this.gestureDur = s.duration;
        this.sitGoal = this.gestureBase === "sit" ? 1 : 0;
        this.crouchGoal = this.gestureBase === "crouch" ? 1 : 0;
        this.lieGoal = 0;
        this.moveMode = "hold";
        break;
      case "hopOut":
        this.hopSide = s.side;
        this.hopDir = "out";
        this.hopPhase = "gather";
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
        this.walkZ = this.clampZ(this.body.z);
        this.headingGoal = this.faceIn(s.side);
        break;
      case "hopIn":
        this.hopSide = s.side;
        this.hopDir = "in";
        this.hopPhase = "lead";
        this.hopX0 = this.body.x;
        this.hopX1 = this.landInX(s.side);
        this.moveMode = "hop";
        break;
      case "peekRise":
        this.hopSide = s.side;
        this.hopDir = "in";
        this.hopPhase = "lead";
        this.hopX0 = this.body.x;
        this.hopX1 = this.wallX(s.side) - this.sgn(s.side) * (0.62 * this.k);
        this.moveMode = "hop";
        break;
      case "peekHold":
        this.hopPhase = "peek";
        this.moveMode = "hop";
        break;
      case "peekIn":
        this.hopSide = s.side;
        this.hopDir = "in";
        this.hopPhase = "air";
        this.hopX0 = this.body.x;
        this.hopX1 = this.landInX(s.side);
        this.peekLift = this.lift.x;
        this.moveMode = "hop";
        break;
    }
  }

  /** Runs one step; returns true when it is done. */
  private runStep(s: Step, dt: number): boolean {
    const H = this.H;
    const speed = Math.hypot(this.body.vx, this.body.vz);
    switch (s.kind) {
      case "stand": {
        const done = this.sit.x < 0.1 && this.crouch.x < 0.1 && this.lie.x < 0.1 && speed < 0.05 * H;
        if (done) this.gait.stance = "walk";
        return done;
      }
      case "turn":
        return Math.abs(wrapAngle(this.body.heading - s.heading)) < 2.5 * DEG && Math.abs(this.body.yawRate) < 0.25;
      case "walk":
        return Math.hypot(this.body.x - s.x, this.body.z - s.z) < 0.012 * H && speed < 0.04 * H;
      case "stance":
        return this.gait.settled(this.body, 0.12 * this.k);
      case "restPlace":
        return this.moveMode === "hold" || (Math.hypot(this.body.x - this.walkX, this.body.z - this.walkZ) < 0.012 * H && speed < 0.04 * H);
      case "posture": {
        const w = s.posture === "sit" ? this.sit.x : s.posture === "crouch" ? this.crouch.x : this.lie.x;
        return w > 0.94;
      }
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
            this.hopPhase = "peek";
            this.stepT = 0;
          }
          return false;
        }
        const u = clamp(this.stepT / HOP.peekRise, 0, 1);
        this.setHopX(smootherstep(u), dt);
        this.lift.step(0.22 * H * smoothstep(u * 1.3), 0.08, dt);
        this.carryTo(smoothstep(u / 0.3));
        this.tuck(0.1 * H * smoothstep(u * 1.5), 0.3 * this.k * smoothstep(u * 1.5));
        return u >= 1;
      }
      case "peekHold":
        this.peekLook = smoothstep(this.stepT / 0.5);
        this.lift.step(0.22 * H + 0.02 * H * Math.sin(this.stepT * 4), 0.1, dt);
        return this.stepT >= HOP.peekHold;
      case "peekIn": {
        const u = clamp(this.stepT / HOP.air, 0, 1);
        this.peekLook = 1 - smoothstep(u * 2);
        this.setHopX(smootherstep(u), dt);
        this.lift.step(this.peekLift * (1 - smoothstep(u)) + 0.22 * H * bump(u), 0.04, dt);
        this.hopPitch = 10 * bump(u);
        if (u >= 0.75 && !this.landingPrepared) this.prepareLanding();
        this.crouchGoal = 0.45 * smoothstep((u - 0.7) / 0.3);
        this.carryTo(1 - smoothstep((u - 0.85) / 0.15), 1 - smoothstep((u - 0.78) / 0.1));
        this.tuck(0.1 * H * (1 - smoothstep(u)), 0.3 * this.k * (1 - smoothstep(u)));
        if (u < 1) return false;
        // landing settle
        if (this.stepT < HOP.air + HOP.landIn) {
          this.hopPhase = "land";
          const l = (this.stepT - HOP.air) / HOP.landIn;
          this.crouchGoal = 0.45 * (1 - smoothstep(l)) + 0.25 * bump(l);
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

  /** At the end of the air phase: plant the paws where they will land. */
  private prepareLanding(): void {
    const x = this.hopX1;
    this.gait.feet.forEach((f, i) => {
      this.gait.idealAt(i, x, this.body.z, this.body.heading, f.planted);
      f.pos.copy(f.planted);
      f.swinging = false;
    });
    this.landingPrepared = true;
  }

  private landingPrepared = false;

  private replant(): void {
    this.gait.resolve(this.body, 0);
    this.gait.replantHere();
    this.gait.carry = 0;
    this.carrySpring.set(0);
  }

  private endHop(): void {
    this.hopPhase = "none";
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
        this.hopPhase = "lead";
        this.glowTarget = 1;
        return false;
      }
      if (!this.visible) {
        this.replant();
        this.visible = true;
      }
      t -= HOP.lead;
    }
    const gather = entering ? HOP.gather * 0.6 : HOP.gather;
    if (t < gather) {
      this.hopPhase = "gather";
      const g = t / gather;
      this.crouchGoal = 0.75 * smoothstep(g * 1.6);
      this.hopLean = -0.2 * this.k * smoothstep(g * 1.6);
      return false;
    }
    t -= gather;
    if (t < HOP.air) {
      this.hopPhase = "air";
      const u = t / HOP.air;
      this.hopU = u;
      // legs fold a little as the paws reach for the floor, so the landing is absorbed
      this.crouchGoal = 0.45 * smoothstep((u - 0.7) / 0.3);
      this.hopLean = -0.2 * this.k * (1 - smoothstep(u * 4));
      this.setHopX(smootherstep(u), dt);
      this.lift.step(0.26 * H * bump(u), 0.035, dt);
      this.hopPitch = -14 * Math.sin(2 * Math.PI * u);
      if (u >= 0.75 && !this.landingPrepared) this.prepareLanding();
      this.carryTo(smoothstep(u / 0.1) * (1 - smoothstep((u - 0.85) / 0.15)), smoothstep((u - 0.06) / 0.14) * (1 - smoothstep((u - 0.78) / 0.1)));
      this.tuck(0.12 * H * bump(u), 0.45 * this.k * bump(u));
      return false;
    }
    if (this.hopPhase === "air") {
      this.setHopX(1, dt);
      this.body.vx = 0;
      this.hopPitch = 0;
      this.carryTo(0);
      this.tuck(0, 0);
    }
    t -= HOP.air;
    if (t < HOP.land) {
      this.hopPhase = "land";
      this.lift.step(0, 0.04, dt);
      this.crouchGoal = 0.45 * (1 - smoothstep(t / HOP.land)) + (entering ? 0.25 : 0.1) * bump(t / HOP.land);
      return false;
    }
    this.endHop();
    return true;
  }

  // ───────────────────────────── integration ─────────────────────────────

  private integrate(dt: number, mood: Mood): void {
    const b = this.body;
    const H = this.H;
    // locomotion
    if (this.moveMode === "walk" || this.moveMode === "fly" || this.moveMode === "hold") {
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
        const vmax = fly ? 6 * H : this.walkHeading === null ? this.vmax : 0.5 * this.vmax;
        desired = Math.min(vmax, Math.sqrt(2 * 2.2 * H * dist), 3.2 * dist);
        if (!fly && this.walkHeading === null) {
          if (dist > 0.12 * this.k) this.headingGoal = Math.atan2(dx, dz);
          const err = Math.abs(wrapAngle(this.headingGoal - b.heading));
          desired *= clamp((Math.cos(err) - Math.cos(35 * DEG)) / (1 - Math.cos(35 * DEG)), 0, 1);
        } else if (this.walkHeading !== null) this.headingGoal = this.walkHeading;
      }
      const ux = dist > 1e-6 ? dx / dist : 0;
      const uz = dist > 1e-6 ? dz / dist : 0;
      const e = Math.exp(-dt / (fly ? 0.1 : 0.12));
      b.vx = desired * ux + (b.vx - desired * ux) * e;
      b.vz = desired * uz + (b.vz - desired * uz) * e;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
    }
    this.headingSpring.x = b.heading;
    this.headingSpring.v = b.yawRate;
    if (this.moveMode !== "hop") this.headingSpring.step(this.headingGoal, this.moveMode === "fly" ? 0.15 : 0.32, dt);
    else this.headingSpring.step(b.heading, 0.3, dt);
    b.heading = wrapAngle(this.headingSpring.x);
    b.yawRate = this.headingSpring.v;

    // postures (wary adds a little crouch)
    const hl = this.cautious ? 0.5 : 0.2;
    this.sit.step(this.sitGoal, hl, dt);
    const g = this.gesture;
    const env = g ? this.gestureEnvelope() : 0;
    this.crouch.step(this.crouchGoal + (mood === "wary" ? 0.18 : 0) + (g === "startle" ? 0.5 * env : 0), this.hopPhase === "none" ? hl : 0.09, dt);
    this.lie.step(this.lieGoal, 0.35, dt);
    this.stretch.step(g === "stretch" || (g === "wake" && this.gestureT < 1.0) ? (g === "wake" ? 0.4 : 1) * env : 0, 0.22, dt);
    if (this.hopPhase === "none") this.lift.step(g === "float" ? 0.2 * H * this.floatEnvelope() : 0, 0.14, dt);

    // feet
    const carryGoal = this.carryOverride ?? (this.visible ? (g === "float" ? this.floatEnvelope() : 0) : 1);
    if (this.carryOverride !== null) this.carrySpring.set(carryGoal);
    else this.carrySpring.step(carryGoal, 0.06, dt);
    this.gait.carry = clamp(this.carrySpring.x, 0, 1);
    this.gait.carryXZ = this.carryOverride !== null ? clamp(this.carryXZOverride, 0, 1) : this.gait.carry;
    if (g === "float" || this.hopPhase !== "none" || !this.visible) {
      if (this.hopPhase === "none") this.tuck(g === "float" ? 0.03 * H * this.floatEnvelope() : 0, 0);
    }
    const mayStep = this.visible && this.hopPhase === "none" && this.sit.x < 0.15 && this.lie.x < 0.15 && this.crouch.x < 0.5 && g !== "float";
    this.gait.step(dt, b, mayStep, 0.12 * this.k);
    this.gait.resolve(b, this.lift.x);

    // wall effect strength: on from the lead-in glow (entering) or take-off (leaving) until the
    // cat is wholly through the plane; then it fades.
    if (this.hopPhase === "air" || this.hopPhase === "peek") {
      const p = this.beyondFraction(this.hopSide, 0.3 * this.k);
      this.glowTarget = this.visible && (this.hopPhase === "peek" || (p > 0 && p < 1)) ? 1 : 0;
    } else if (this.hopPhase !== "lead") this.glowTarget = 0;
    const rate = this.glowTarget > this.glow ? 5 : 1.4;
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

  floatEnvelope(): number {
    if (this.gesture !== "float") return 0;
    const t = this.gestureT;
    const d = this.gestureDur;
    return smoothstep(t / 0.8) * (1 - smoothstep((t - (d - 0.9)) / 0.9));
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
