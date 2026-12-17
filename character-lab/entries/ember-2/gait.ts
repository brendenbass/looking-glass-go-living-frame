/**
 * Ember's feet: a four-beat walk with planted paws (after the bench's reference cat).
 *
 * Each paw is either planted (a fixed point on the floor, in stage coordinates) or swinging along a
 * fixed curve from where it lifted to where it will land, chosen at lift-off from the predicted
 * motion of the body. A planted paw never moves, so it cannot slide; the legs follow the body by IK.
 * - While the cat walks (or steps round on the spot), a gait clock advances at the walk's cadence;
 *   each paw lifts when the clock passes its offset (hind left, fore left, hind right, fore right: a
 *   cat's lateral-sequence walk). Pass B: the cadence, how long a paw is in the air and how high it
 *   lifts come from the walk's style (`style`, set by the brain from the mood: an unhurried walk, a
 *   low careful stalk, a light trot, a heavy sleepy walk). A paw is in the air for a fixed time
 *   whatever the speed and stands for the rest of the cycle, so the walk is a walk (each paw on the
 *   floor about 60 % of the time) and lands where it will stand under the body half-way through its
 *   stance.
 * - When the cat is not walking (stopped, or settling into a posture), any paw too far from where it
 *   should stand takes a single "settle" step; the hind paws go first (they belong under the
 *   haunches before the cat sits) and the next may start once the last is on its way down.
 * - "Carried" paws follow the body instead (in the air during a hop, or while the cat is away and
 *   drawn nowhere); a weight blends planted and carried positions so the switch is smooth.
 */
import { Vector3 } from "three";
import { STANCES } from "./design";
import { bump, clamp, smootherstep, wrapAngle } from "./math";

export interface Body {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  yawRate: number;
  /** Where the heading will be `t` seconds from now, if the body knows (it does while it turns to a goal). */
  headingAt?: (t: number) => number;
  /** The speed the body is asked for (cm/s): the clock sets off at the walk's cadence, not at the speed it has reached yet. */
  vGoal?: number;
  /** The velocity it is asked for, and how quickly its velocity follows (s): a step taken while it speeds up lands where it will be. */
  vgx?: number;
  vgz?: number;
  vTau?: number;
}

/**
 * How the feet move in the current walk. `cadence`: steps of each paw per second at `vRef` (cm/s)
 * on a 7 cm cat (it slows with the square root of the size, as the speed grows with it); `swing`:
 * seconds a paw is in the air (also scaled with the size); `lift`: step height, times the standard.
 */
export interface GaitStyle {
  cadence: number;
  vRef: number;
  swing: number;
  lift: number;
}

interface Foot {
  planted: Vector3;
  swinging: boolean;
  from: Vector3;
  to: Vector3;
  /** The swing's control point: the paw passes where it belongs under the body half-way through the step. */
  mid: Vector3;
  u: number;
  duration: number;
  /** Current position from planting/swinging (stage cm). */
  pos: Vector3;
  /** The paw's own heading on the floor (stage, radians): it keeps it while planted. */
  yaw: number;
  /** Seconds since it last came down, and whether the clock has called it up since (or is to pass it by once). */
  down: number;
  due: boolean;
  skip: boolean;
  fromYaw: number;
  toYaw: number;
}

/** Lateral-sequence walk: hind left 0, fore left 0.25, hind right 0.5, fore right 0.75 (feet order: paw_l, paw_r, hind_paw_l, hind_paw_r). */
const PHASE_OFFSET = [0.25, 0.75, 0, 0.5];
/** A paw is in the air for at most this much of a cycle (so at least two stand at any moment). */
const MAX_SWING_FRACTION = 0.5;
/** Average speed of a paw through the air at most (cm/s on a 7 cm cat): a long step takes longer. */
const PAW_SPEED_MAX = 17;
/** Hind paws are in the air a little longer than front ones (the hind leg folds tighter in its step). */
const HIND_SWING = 1.15;

export class Gait {
  readonly feet: Foot[];
  stance: "walk" | "sit" | "low" = "sit";
  phase = 0;
  /** 0 = planted/swinging feet, 1 = feet carried with the body (height). */
  carry = 0;
  /** The same for the horizontal position (it may lag the height, so paws lift before they move). */
  carryXZ = 0;
  /** Extra offsets (cat frame, cm) for carried feet: lift, tuck, reach. */
  readonly carryLift = [0, 0, 0, 0];
  readonly carryReach = [0, 0, 0, 0];
  /** Final targets, stage coordinates. */
  readonly target = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  /** Final paw headings, stage radians. */
  readonly yaw = [0, 0, 0, 0];
  private readonly ideal = new Vector3();
  private readonly spare = new Vector3();

  /** Paws land at most this far from the middle while the body is inside the walls (cm). */
  wallLimit = Infinity;
  /** ...and at most this far in front of the glass (cm). */
  frontLimit = Infinity;
  /** ...and at least this far in front of the back panel (stage z, cm). */
  backLimit = -Infinity;
  /**
   * When set, the paws take their places around this point instead of around the body (the cat
   * places its paws for where it is about to sit, then settles onto them).
   */
  anchor: { x: number; z: number; heading: number } | null = null;
  /** Leg extension per paw from the last pose (distance / leg length); a nearly straight leg steps. */
  reach: readonly number[] = [0, 0, 0, 0];
  /** The same a step earlier, and how fast it is changing (per second). */
  private readonly lastReach = [0, 0, 0, 0];
  private readonly reachRate = [0, 0, 0, 0];
  /** The walk's style (the brain blends it from the mood). */
  readonly style: GaitStyle = { cadence: 2, vRef: 6.4, swing: 0.21, lift: 1 };
  /** Cycles per second the clock ran at in the last step. */
  rate = 0;
  private readonly sizeTime: number;

  constructor(private readonly scale: number, private readonly strideRef: number, private readonly swingHeight: number) {
    this.feet = [0, 1, 2, 3].map(() => ({ planted: new Vector3(), swinging: false, from: new Vector3(), to: new Vector3(), mid: new Vector3(), u: 0, duration: 0.2, pos: new Vector3(), yaw: 0, fromYaw: 0, toYaw: 0, down: 1, due: false, skip: false }));
    // times grow with the square root of the size (the speed does too, so strides scale with it)
    this.sizeTime = Math.sqrt(scale);
  }

  /** Step height now (cm). */
  stepHeight(): number {
    return this.swingHeight * this.style.lift;
  }

  /** Seconds a paw is in the air at the current clock rate. */
  private swingTime(rate: number): number {
    const sw = this.style.swing * this.sizeTime;
    return rate > 0 ? Math.min(sw, MAX_SWING_FRACTION / rate) : sw;
  }

  /** How long paw i is in the air (hind paws a little longer, never more than half a cycle). */
  private paw(i: number, duration: number, rate: number): number {
    return i < 2 ? duration : Math.min(HIND_SWING * duration, rate > 0 ? MAX_SWING_FRACTION / rate : Infinity);
  }

  /**
   * The first step of a walk from standing still: the clock is set so that paw `i` lifts as soon
   * as the clock runs (the body has shifted its weight off it first; see the brain's launch).
   */
  startWith(i: number): void {
    const o = PHASE_OFFSET[i]!;
    this.phase = Math.floor(this.phase - o) + 1 + o - 1e-4;
  }

  private ax(body: Body): number {
    return this.anchor ? this.anchor.x : body.x;
  }

  private az(body: Body): number {
    return this.anchor ? this.anchor.z : body.z;
  }

  /** (a place to sit is taken facing the way the cat will sit, whatever way it faces on its way there) */
  private ah(body: Body): number {
    return this.anchor ? this.anchor.heading : body.heading;
  }

  /** Puts every paw at its ideal place for the body (no motion). */
  placeAll(body: Body): void {
    this.feet.forEach((f, i) => {
      this.idealAt(i, body.x, body.z, body.heading, this.ideal);
      f.planted.copy(this.ideal);
      f.pos.copy(this.ideal);
      f.swinging = false;
      f.yaw = f.fromYaw = f.toYaw = body.heading;
    });
  }

  /** Where paw i should stand for a body at (x, z, heading), stage cm, with the current stance. */
  idealAt(i: number, x: number, z: number, heading: number, out: Vector3): Vector3 {
    const [ox, oz] = STANCES[this.stance][i]!;
    const sx = ox * this.scale;
    const sz = oz * this.scale;
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    return out.set(x + sx * c + sz * s, 0, z - sx * s + sz * c);
  }

  /** Largest distance between a paw's planted place and its ideal place (cm), and whether any paw swings. */
  untidiness(body: Body): { error: number; swinging: boolean } {
    let error = 0;
    let swinging = false;
    this.feet.forEach((f, i) => {
      if (f.swinging) swinging = true;
      this.idealAt(i, this.ax(body), this.az(body), this.ah(body), this.ideal);
      error = Math.max(error, Math.hypot(f.planted.x - this.ideal.x, f.planted.z - this.ideal.z));
    });
    return { error, swinging };
  }

  /**
   * True when every paw is planted near its ideal place; with `landing`, a paw that is coming down
   * onto its place counts once it is that far through its swing.
   */
  settled(body: Body, tolerance: number, landing: readonly number[] | null = null): boolean {
    if (!landing) {
      const u = this.untidiness(body);
      return !u.swinging && u.error <= tolerance;
    }
    return this.feet.every((f, i) => {
      this.idealAt(i, this.ax(body), this.az(body), this.ah(body), this.ideal);
      const p = f.swinging ? f.to : f.planted;
      const near = Math.hypot(p.x - this.ideal.x, p.z - this.ideal.z) <= tolerance;
      return near && (!f.swinging || f.u >= landing[i]!);
    });
  }

  /** How far through its swing paw i is (0 when planted). */
  swing(i: number): number {
    const f = this.feet[i]!;
    return f.swinging ? f.u : 0;
  }

  /**
   * Advance. `mayStep`: the body is standing (not sitting or lying), so paws may lift. `walking`: the
   * cat is on its way somewhere (the clock runs); otherwise paws only take settle steps.
   * `settleTolerance`: paws further than this from their place take a settle step.
   */
  step(dt: number, body: Body, mayStep: boolean, settleTolerance: number, walking = true): void {
    const speed = Math.hypot(body.vx, body.vz);
    // the clock: the walk's cadence, a little slower for slow walking; (on its way somewhere it
    // keeps stepping at least at 40 % of the cadence: a paw that is not out of place stays where it
    // is); turning on the spot, each paw steps about every 45 degrees of the turn
    const vEff = Math.max(speed, 0.6 * (body.vGoal ?? 0));
    const x = vEff / Math.max(1e-3, this.style.vRef);
    const g = x >= 0.25 ? 0.5 + 0.5 * Math.min(x, 1.3) : Math.max(0.4, 2.5 * x);
    const cad = this.style.cadence / this.sizeTime;
    // (for the turn: how fast it turns now or is about to)
    const yawEff = walking ? Math.max(Math.abs(body.yawRate), body.headingAt ? Math.abs(wrapAngle(body.headingAt(0.25) - body.heading)) / 0.25 : 0) : 0;
    const rateGoal = walking ? Math.min(Math.max(cad * g, yawEff / 0.75), Math.max(Math.min(1.4 * cad, 3 / this.sizeTime), 2.35 / this.sizeTime)) : 0;
    // (the clock changes pace smoothly, and stops at once when the walk stops)
    const rate = rateGoal > 0 ? this.rate + (rateGoal - this.rate) * (1 - Math.exp(-dt / 0.1)) : 0;
    this.rate = rate;
    const prev = this.phase;
    if (mayStep && this.carry < 0.5 && this.carryXZ < 0.5) this.phase += rate * dt;
    for (let i = 0; i < 4; i++) {
      const r = this.reach[i] ?? 0;
      this.reachRate[i] = dt > 0 ? (r - this.lastReach[i]!) / dt : 0;
      this.lastReach[i] = r;
    }
    // swings in progress
    for (const f of this.feet) {
      if (!f.swinging) {
        f.down += dt;
        continue;
      }
      f.u += dt / f.duration;
      if (f.u >= 1) {
        f.swinging = false;
        f.planted.copy(f.to);
        f.pos.copy(f.to);
        f.yaw = f.toYaw;
        f.down = 0;
      }
    }
    if (mayStep && this.carry < 0.5) {
      if (rate > 0.12) {
        const duration = this.swingTime(rate);
        // a front paw lands where it will be under the shoulder half-way through its stance; a hind
        // paw a little further on, so the hind leg is not straight when it leaves the floor
        const stanceTime = Math.max(0, 1 / rate - duration);
        // gait clock: a paw lifts when the clock passes its offset (one that is still in the air or
        // has only just come down goes a moment later)
        const minDown = Math.min(0.3 / rate, 0.12 * this.sizeTime);
        for (let i = 0; i < 4; i++) {
          const f = this.feet[i]!;
          const o = PHASE_OFFSET[i]!;
          if (Math.floor(this.phase - o) > Math.floor(prev - o)) {
            if (f.skip) f.skip = false;
            else f.due = true;
          }
          if (!f.due || f.swinging || f.down < minDown) continue;
          f.due = false;
          this.lift(i, body, this.paw(i, duration, rate), Math.min((i < 2 ? 0.5 : 0.6) * stanceTime, 0.6), settleTolerance * 0.5);
        }
        // a paw left too far behind steps now (if no neighbour is in the air)
        for (let i = 0; i < 4; i++) {
          const f = this.feet[i]!;
          if (f.swinging) continue;
          this.idealAt(i, this.ax(body), this.az(body), this.ah(body), this.ideal);
          // (a leg about to straighten steps before it does: a straight leg turns fast)
          const far = Math.hypot(f.planted.x - this.ideal.x, f.planted.z - this.ideal.z) >= 0.5 * this.strideRef;
          const soon = (this.reach[i] ?? 0) + 0.1 * Math.max(0, this.reachRate[i]!);
          const straight = soon > (i < 2 ? 1.0 : 0.95);
          if (!far && !straight) continue;
          const side = this.feet[i ^ 1]!;
          const girdle = this.feet[i < 2 ? i + 2 : i - 2]!;
          if ((side.swinging || girdle.swinging) && soon < 1.04) continue;
          f.due = false;
          // (stepping early, it lets the clock's call for it pass if that comes within half a cycle)
          const o = PHASE_OFFSET[i]!;
          const toCall = Math.ceil(this.phase - o) - (this.phase - o);
          f.skip = toCall > 1e-6 && toCall < 0.5;
          this.lift(i, body, this.paw(i, duration, rate), Math.min((i < 2 ? 0.5 : 0.6) * stanceTime, 0.6), 0);
        }
      } else {
        // settle steps: the untidiest paw first, the hind paws before the front ones (they go under
        // the haunches before it sits); the next may set off once every paw in the air is on its
        // way down, but never two on one side or one girdle at once
        const swinging = this.feet.filter((f) => f.swinging);
        if (swinging.length < 2 && swinging.every((f) => f.u > 0.55)) {
          let worst = -1;
          let worstErr = settleTolerance;
          this.feet.forEach((f, i) => {
            if (f.swinging) return;
            if (this.feet[i ^ 1]!.swinging || this.feet[i < 2 ? i + 2 : i - 2]!.swinging) return;
            this.idealAt(i, this.ax(body), this.az(body), this.ah(body), this.ideal);
            const e = Math.hypot(f.planted.x - this.ideal.x, f.planted.z - this.ideal.z) * (i >= 2 && this.stance !== "walk" ? 1.6 : 1);
            if (e > worstErr) {
              worstErr = e;
              worst = i;
            }
          });
          if (worst >= 0) {
            const duration = Math.min(1.2 * this.swingTime(0), 0.3 * this.sizeTime);
            this.lift(worst, body, this.paw(worst, duration, 0), 0, 0);
            // its diagonal partner steps with it if it is out of place too (a cat shuffles in pairs)
            const partner = 3 - worst;
            const pf = this.feet[partner]!;
            if (!pf.swinging && swinging.length === 0) {
              this.idealAt(partner, this.ax(body), this.az(body), this.ah(body), this.ideal);
              if (Math.hypot(pf.planted.x - this.ideal.x, pf.planted.z - this.ideal.z) > settleTolerance) this.lift(partner, body, duration, 0, 0);
            }
          }
        }
      }
    }
    // positions
    for (const f of this.feet) {
      if (!f.swinging) {
        f.pos.copy(f.planted);
        continue;
      }
      // xz moves only while the paw is clearly off the floor (from u 0.15, later for a low step),
      // so a paw at floor height never slides
      // (hind paws step a little lower: the hind leg folds tighter for the same height)
      const h = this.stepHeight() * (this.feet.indexOf(f) >= 2 ? 0.85 : 1);
      const ua = Math.max(0.15, Math.asin(Math.sqrt(Math.min(1, (0.095 * this.swingHeight) / 0.434 / h))) / Math.PI);
      const k = smootherstep((f.u - ua) / (1 - 2 * ua));
      // (a curve through the control point: in a turn the paw goes round with the body)
      const a = (1 - k) * (1 - k);
      const b = 2 * k * (1 - k);
      const c = k * k;
      f.pos.set(a * f.from.x + b * f.mid.x + c * f.to.x, 0, a * f.from.z + b * f.mid.z + c * f.to.z);
      f.pos.y = h * bump(f.u);
      f.yaw = f.fromYaw + wrapAngle(f.toYaw - f.fromYaw) * k;
    }
  }

  /** Lifts paw i toward where it should land after `duration` s (plus `lead` s of the body's travel). */
  private lift(i: number, body: Body, duration: number, lead: number, minDistance: number): void {
    const f = this.feet[i]!;
    // predict where the body will be (the yaw only over the swing itself, and capped: near the end
    // of a turn the spring slows down, and a constant-rate guess would overshoot)
    const t = duration + Math.min(lead, 0.35);
    const h = body.headingAt ? body.headingAt(t) : body.heading + Math.max(-0.5, Math.min(0.5, body.yawRate * duration));
    // (the velocity approaches the one asked for: v(t) = vg + (v - vg) e^(-t/tau))
    const tau = body.vTau ?? 0;
    const vgx = body.vgx ?? body.vx;
    const vgz = body.vgz ?? body.vz;
    const fade = tau > 1e-4 ? tau * (1 - Math.exp(-t / tau)) : 0;
    const px = body.x + vgx * t + (body.vx - vgx) * fade;
    const pz = body.z + vgz * t + (body.vz - vgz) * fade;
    if (this.anchor) this.idealAt(i, this.anchor.x, this.anchor.z, this.anchor.heading, this.ideal);
    else {
      this.idealAt(i, px, pz, h, this.ideal);
      // never much further ahead of where it will stand at touch-down than its present pace takes it
      // over the lead: a body that gets under way slower than asked leaves the paw in reach
      const hl = body.headingAt ? body.headingAt(duration) : body.heading;
      const fx = Math.sin(hl);
      const fz = Math.cos(hl);
      const at = this.idealAt(i, body.x + body.vx * duration, body.z + body.vz * duration, hl, this.spare);
      const ahead = (this.ideal.x - at.x) * fx + (this.ideal.z - at.z) * fz;
      const most = Math.max(0, (body.vx * fx + body.vz * fz) * Math.min(lead, 0.35)) + 0.35 * this.scale;
      if (ahead > most) {
        this.ideal.x -= (ahead - most) * fx;
        this.ideal.z -= (ahead - most) * fz;
      }
    }
    const toYaw = this.anchor ? this.anchor.heading : h;
    if (Math.hypot(this.ideal.x - f.planted.x, this.ideal.z - f.planted.z) <= minDistance && Math.abs(wrapAngle(toYaw - f.yaw)) < 0.25) return;
    if (Math.abs(body.x) < this.wallLimit) {
      this.ideal.x = Math.max(-this.wallLimit, Math.min(this.wallLimit, this.ideal.x));
      this.ideal.z = Math.max(this.backLimit, Math.min(this.frontLimit, this.ideal.z));
    }
    // a paw going to its place to sit goes at most a short stride at a time (a long one would swing
    // the leg through under a low body fast); the next step takes it the rest of the way
    if (this.anchor) {
      const dx = this.ideal.x - f.planted.x;
      const dz = this.ideal.z - f.planted.z;
      const d = Math.hypot(dx, dz);
      const most = 1.7 * this.scale;
      if (d > most) {
        this.ideal.x = f.planted.x + (dx * most) / d;
        this.ideal.z = f.planted.z + (dz * most) / d;
      }
    }
    f.swinging = true;
    f.u = 0;
    // a long step takes longer: the leg never whips; and so does one from a nearly straight hind
    // leg (its knee turns fast as it first bends)
    const straight = i >= 2 ? 1 + 4 * Math.max(0, Math.min(0.1, (this.reach[i] ?? 0) - 0.93)) : 1;
    // (a step longer than the walk's own stride, catching up, takes that much longer)
    const len = Math.hypot(this.ideal.x - f.planted.x, this.ideal.z - f.planted.z);
    const stride = (this.style.vRef * this.sizeTime) / Math.max(0.1, this.style.cadence);
    const long = Math.min(1.5, Math.max(1, len / stride));
    f.duration = Math.max(duration * straight * long, len / (PAW_SPEED_MAX * this.sizeTime));
    f.from.copy(f.planted);
    f.to.copy(this.ideal);
    f.fromYaw = f.yaw;
    f.toYaw = toYaw;
    // half-way through the step the paw passes where it belongs under the body then (so in a turn
    // its path bends round with the body instead of cutting across under it); a step to a fixed
    // place goes straight there
    const cx = 0.5 * (f.from.x + f.to.x);
    const cz = 0.5 * (f.from.z + f.to.z);
    f.mid.set(cx, 0, cz);
    if (!this.anchor) {
      const tm = 0.5 * f.duration;
      const hm = body.headingAt ? body.headingAt(tm) : body.heading + Math.max(-0.25, Math.min(0.25, body.yawRate * tm));
      const fm = tau > 1e-4 ? tau * (1 - Math.exp(-tm / tau)) : 0;
      this.idealAt(i, body.x + vgx * tm + (body.vx - vgx) * fm, body.z + vgz * tm + (body.vz - vgz) * fm, hm, this.ideal);
      // the curve passes through the ideal place at its middle (control point 2 m - (from + to) / 2),
      // bending at most 0.4 of the step to the side and never doubling back along it
      const sx = f.to.x - f.from.x;
      const sz = f.to.z - f.from.z;
      const len = Math.hypot(sx, sz);
      if (len > 1e-4) {
        const ax = sx / len;
        const az = sz / len;
        const dx = 2 * (this.ideal.x - cx);
        const dz = 2 * (this.ideal.z - cz);
        const along = Math.max(-0.2 * len, Math.min(0.2 * len, dx * ax + dz * az));
        const side = Math.max(-0.4 * len, Math.min(0.4 * len, -dx * az + dz * ax));
        f.mid.set(cx + along * ax - side * az, 0, cz + along * az + side * ax);
      }
    }
  }

  /** Re-plants every paw where it is now (used when carried paws come back to the floor). */
  replantHere(heading: number): void {
    for (let i = 0; i < 4; i++) {
      const f = this.feet[i]!;
      f.planted.set(this.target[i]!.x, 0, this.target[i]!.z);
      f.pos.copy(f.planted);
      f.swinging = false;
      f.yaw = f.fromYaw = f.toYaw = heading;
    }
  }

  /** Final paw targets: planted/swinging blended with carried (ideal + lift + reach). */
  resolve(body: Body, lift: number): void {
    const c = Math.cos(body.heading);
    const s = Math.sin(body.heading);
    for (let i = 0; i < 4; i++) {
      const f = this.feet[i]!;
      const t = this.target[i]!;
      if (this.carry <= 0 && this.carryXZ <= 0) {
        t.copy(f.pos);
        this.yaw[i] = f.yaw;
        continue;
      }
      this.idealAt(i, body.x, body.z, body.heading, this.ideal);
      const reach = this.carryReach[i]!;
      this.ideal.x += reach * s;
      this.ideal.z += reach * c;
      this.ideal.y = lift + this.carryLift[i]!;
      t.x = f.pos.x + (this.ideal.x - f.pos.x) * this.carryXZ;
      t.z = f.pos.z + (this.ideal.z - f.pos.z) * this.carryXZ;
      t.y = f.pos.y + (this.ideal.y - f.pos.y) * this.carry;
      this.yaw[i] = f.yaw + wrapAngle(body.heading - f.yaw) * this.carryXZ;
    }
  }
}
