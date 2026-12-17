/**
 * The example's feet: a four-beat walk with planted paws.
 *
 * Each paw is either planted (a fixed point on the floor, in stage coordinates) or swinging along a
 * fixed curve from where it lifted to where it will land, chosen at lift-off from the predicted
 * motion of the body. A planted paw never moves, so it cannot slide; the legs follow the body by IK.
 * - While the body moves or turns, a gait clock advances in proportion to the speed (and the turn
 *   rate); each paw lifts when the clock passes its offset (hind left, fore left, hind right, fore
 *   right: a cat's lateral-sequence walk).
 * - When the body is (nearly) still, any paw too far from where it should stand takes a single
 *   "settle" step, one paw at a time, so the cat ends tidy.
 * - "Carried" paws follow the body instead (in the air during a hop, or while the cat is away and
 *   drawn nowhere); a weight blends planted and carried positions so the switch is smooth.
 */
import { Vector3 } from "three";
import { bump, clamp, smootherstep } from "./math";
import { STANCES } from "./pose";

export interface Body {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  yawRate: number;
}

interface Foot {
  planted: Vector3;
  swinging: boolean;
  from: Vector3;
  to: Vector3;
  u: number;
  duration: number;
  /** Current position from planting/swinging (stage cm). */
  pos: Vector3;
}

/** Lateral-sequence walk: hind left 0, fore left 0.25, hind right 0.5, fore right 0.75 (feet order: paw_l, paw_r, hind_paw_l, hind_paw_r). */
const PHASE_OFFSET = [0.25, 0.75, 0, 0.5];
const SWING_FRACTION = 0.3;

export class Gait {
  readonly feet: Foot[];
  stance: "walk" | "sit" = "sit";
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
  private readonly ideal = new Vector3();

  /** Paws land at most this far from the middle while the body is inside the walls (cm). */
  wallLimit = Infinity;
  /** ...and at most this far in front of the glass (cm). */
  frontLimit = Infinity;
  /** Leg extension per paw from the last pose (distance / leg length); a nearly straight leg steps. */
  reach: readonly number[] = [0, 0, 0, 0];

  constructor(private readonly scale: number, private readonly strideRef: number, private readonly swingHeight: number) {
    this.feet = [0, 1, 2, 3].map(() => ({ planted: new Vector3(), swinging: false, from: new Vector3(), to: new Vector3(), u: 0, duration: 0.2, pos: new Vector3() }));
  }

  /** Puts every paw at its ideal place for the body (no motion). */
  placeAll(body: Body): void {
    this.feet.forEach((f, i) => {
      this.idealAt(i, body.x, body.z, body.heading, this.ideal);
      f.planted.copy(this.ideal);
      f.pos.copy(this.ideal);
      f.swinging = false;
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
      this.idealAt(i, body.x, body.z, body.heading, this.ideal);
      error = Math.max(error, Math.hypot(f.planted.x - this.ideal.x, f.planted.z - this.ideal.z));
    });
    return { error, swinging };
  }

  /** True when every paw is planted near its ideal place. */
  settled(body: Body, tolerance: number): boolean {
    const u = this.untidiness(body);
    return !u.swinging && u.error <= tolerance;
  }

  /**
   * Advance. `mayStep`: the body is standing (not sitting or lying), so paws may lift.
   * `settleTolerance`: when nearly still, paws further than this from their place step.
   */
  step(dt: number, body: Body, mayStep: boolean, settleTolerance: number): void {
    const speed = Math.hypot(body.vx, body.vz);
    const footRadius = 1.8 * this.scale;
    const rate = Math.min(3.2, (speed + Math.abs(body.yawRate) * footRadius) / this.strideRef);
    const prev = this.phase;
    if (mayStep && this.carry < 0.5 && this.carryXZ < 0.5) this.phase += rate * dt;
    // swings in progress
    for (const f of this.feet) {
      if (!f.swinging) continue;
      f.u += dt / f.duration;
      if (f.u >= 1) {
        f.swinging = false;
        f.planted.copy(f.to);
        f.pos.copy(f.to);
      }
    }
    if (mayStep && this.carry < 0.5) {
      if (rate > 0.12) {
        // gait clock: a paw lifts when the clock passes its offset
        for (let i = 0; i < 4; i++) {
          const f = this.feet[i]!;
          if (f.swinging) continue;
          const o = PHASE_OFFSET[i]!;
          const crossed = Math.floor(this.phase - o) > Math.floor(prev - o);
          if (!crossed) continue;
          const duration = clamp(SWING_FRACTION / rate, 0.12, 0.3);
          const stance = (1 - SWING_FRACTION) / rate;
          this.lift(i, body, duration, Math.min(stance * 0.5, 0.6), settleTolerance * 0.5);
        }
        // a paw left too far behind steps now (if no neighbour is in the air)
        for (let i = 0; i < 4; i++) {
          const f = this.feet[i]!;
          if (f.swinging) continue;
          this.idealAt(i, body.x, body.z, body.heading, this.ideal);
          const far = Math.hypot(f.planted.x - this.ideal.x, f.planted.z - this.ideal.z) >= 0.6 * this.strideRef;
          const straight = (this.reach[i] ?? 0) > 0.94;
          if (!far && !straight) continue;
          const side = this.feet[i ^ 1]!;
          const girdle = this.feet[i < 2 ? i + 2 : i - 2]!;
          if ((side.swinging || girdle.swinging) && (this.reach[i] ?? 0) < 0.97) continue;
          const duration = clamp(SWING_FRACTION / rate, 0.12, 0.3);
          this.lift(i, body, duration, Math.min((1 - SWING_FRACTION) / rate * 0.5, 0.6), 0);
        }
      } else if (!this.feet.some((f) => f.swinging)) {
        // nearly still: one settle step at a time, the untidiest paw first
        let worst = -1;
        let worstErr = settleTolerance;
        this.feet.forEach((f, i) => {
          this.idealAt(i, body.x, body.z, body.heading, this.ideal);
          const e = Math.hypot(f.planted.x - this.ideal.x, f.planted.z - this.ideal.z);
          if (e > worstErr) {
            worstErr = e;
            worst = i;
          }
        });
        if (worst >= 0) this.lift(worst, body, 0.22, 0, 0);
      }
    }
    // positions
    for (const f of this.feet) {
      if (!f.swinging) {
        f.pos.copy(f.planted);
        continue;
      }
      // xz moves only while the paw is clearly off the floor (u 0.15..0.85), so a paw at floor
      // height never slides
      const k = smootherstep((f.u - 0.15) / 0.7);
      f.pos.lerpVectors(f.from, f.to, k);
      f.pos.y = this.swingHeight * bump(f.u);
    }
  }

  /** Lifts paw i toward where it should land after `duration` s (plus `lead` s of the body's travel). */
  private lift(i: number, body: Body, duration: number, lead: number, minDistance: number): void {
    const f = this.feet[i]!;
    // predict where the body will be (the yaw only over the swing itself, and capped: near the end
    // of a turn the spring slows down, and a constant-rate guess would overshoot)
    const t = duration + Math.min(lead, 0.35);
    const h = body.heading + Math.max(-0.5, Math.min(0.5, body.yawRate * duration));
    this.idealAt(i, body.x + body.vx * t, body.z + body.vz * t, h, this.ideal);
    if (Math.hypot(this.ideal.x - f.planted.x, this.ideal.z - f.planted.z) <= minDistance) return;
    if (Math.abs(body.x) < this.wallLimit) {
      this.ideal.x = Math.max(-this.wallLimit, Math.min(this.wallLimit, this.ideal.x));
      this.ideal.z = Math.min(this.frontLimit, this.ideal.z);
    }
    f.swinging = true;
    f.u = 0;
    f.duration = duration;
    f.from.copy(f.planted);
    f.to.copy(this.ideal);
  }

  /** Re-plants every paw where it is now (used when carried paws come back to the floor). */
  replantHere(): void {
    for (let i = 0; i < 4; i++) {
      const f = this.feet[i]!;
      f.planted.set(this.target[i]!.x, 0, this.target[i]!.z);
      f.pos.copy(f.planted);
      f.swinging = false;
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
    }
  }
}
