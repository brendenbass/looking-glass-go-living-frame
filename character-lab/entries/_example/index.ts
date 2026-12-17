/**
 * `_example`: the bench's plain reference cat for contract 3. A crude four-legged glowing cat that
 * sits at home, gets up, walks to a spot with a four-beat gait and planted paws, turns to face the
 * viewer and sits; hops through the side walls with a glow blooming on the wall; floats. It shows the
 * mechanics the contract asks for and nothing more. It is NOT a design reference.
 *
 * - `rig.ts`: the skeleton (standing bind pose, identity rotations, paw origins at the soles) and
 *   one merged, rigidly skinned body plus an additive halo shell.
 * - `pose.ts`: postures and a pose solver (spine by absolute pitches, legs by two-bone IK).
 * - `gait.ts`: planted paws and a lateral-sequence walk.
 * - `brain.ts`: actions to plans (stand, turn, walk, sit, hop out, hop in, peek), the locator.
 * - `effect.ts`: the wall effect sprite. `face.ts`: the face canvas.
 * Every length comes from `ctx.targetHeight` (the sitting height is measured and the cat scaled to
 * it exactly) and `ctx.stage` (walls, spots).
 */
import {
  AdditiveBlending,
  BackSide,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Plane,
  PointLight,
  SkinnedMesh,
  Vector3,
  type BufferGeometry,
  type Group,
  type Skeleton,
} from "three";
import type { Action, CharacterInstance, EntryContext, Mood, WallCrossing } from "../../src/api";
import { Brain, type Extents } from "./brain";
import { WallEffect } from "./effect";
import { Face } from "./face";
import { DEG, AngleSpring, Spring, clamp, smoothstep, wrapAngle } from "./math";
import { POSTURES, PoseSolver, STANCES, STAND, blendPosture, makePoseInput, type PoseInput, type Posture } from "./pose";
import { buildRig, type BuiltRig } from "./rig";

/** The entry declares contract 3. */
export const contractVersion = 3;

const LIGHT_INTENSITY = 3.2;
const TAU = Math.PI * 2;

interface Box {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/** Rigidly skinned vertices of the given geometries, posed by the rig's current bone matrices (root frame). */
function measure(rig: BuiltRig, geometries: BufferGeometry[]): Box {
  rig.root.updateMatrixWorld(true);
  const mats = rig.ordered.map((b, i) => new Matrix4().multiplyMatrices(b.matrixWorld, rig.skeleton.boneInverses[i]!));
  const box: Box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
  const v = new Vector3();
  for (const g of geometries) {
    const pos = g.getAttribute("position");
    const si = g.getAttribute("skinIndex");
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mats[si.getX(i)]!);
      box.minX = Math.min(box.minX, v.x);
      box.maxX = Math.max(box.maxX, v.x);
      box.minY = Math.min(box.minY, v.y);
      box.maxY = Math.max(box.maxY, v.y);
      box.minZ = Math.min(box.minZ, v.z);
      box.maxZ = Math.max(box.maxZ, v.z);
    }
  }
  return box;
}

/** Poses a rig standing or sitting at the origin facing +z (for measuring). */
function poseStatic(rig: BuiltRig, solver: PoseSolver, s: number, posture: Posture, stance: "walk" | "sit"): void {
  const input = makePoseInput();
  fillPosture(input, posture, s);
  STANCES[stance].forEach(([x, z], i) => input.feet[i]!.set(x * s, 0, z * s));
  rig.bones.get("root")!.position.set(0, 0, 0);
  rig.bones.get("root")!.quaternion.identity();
  solver.apply(input);
}

function fillPosture(input: PoseInput, p: Posture, s: number): void {
  input.hipY = p.hipY * s;
  input.hipZ = p.hipZ * s;
  input.spine = p.spine;
  input.chest = p.chest;
  input.neck = p.neck;
  input.head = p.head;
  for (let i = 0; i < 4; i++) {
    input.tail[i]![0] = p.tail[i]![0];
    input.tail[i]![1] = p.tail[i]![1];
  }
}

/**
 * Smooths the expressive pose channels (gesture envelopes are cut when an action is interrupted,
 * ear flicks and moods switch at once): every channel follows its raw value through a critically
 * damped spring, so the pose never jumps. Paw targets are not smoothed (planted paws must stay
 * exact); the raised-paw offset of `paw_wave` is.
 */
class Smoother {
  private readonly springs: Spring[] = [];
  private readonly wave = [new Spring(), new Spring(), new Spring()];
  private ready = false;

  private channels(p: PoseInput): number[] {
    return [p.hipY, p.hipZ, p.spine, p.chest, p.neck, p.head, p.roll, p.chestYaw, p.headYaw, p.headRoll, ...p.earL, ...p.earR, ...p.tail.flat(), ...p.pawPitch, p.waveL];
  }

  private write(p: PoseInput, v: number[]): void {
    let i = 0;
    p.hipY = v[i++]!;
    p.hipZ = v[i++]!;
    p.spine = v[i++]!;
    p.chest = v[i++]!;
    p.neck = v[i++]!;
    p.head = v[i++]!;
    p.roll = v[i++]!;
    p.chestYaw = v[i++]!;
    p.headYaw = v[i++]!;
    p.headRoll = v[i++]!;
    for (let k = 0; k < 3; k++) p.earL[k] = v[i++]!;
    for (let k = 0; k < 3; k++) p.earR[k] = v[i++]!;
    for (let k = 0; k < 4; k++) {
      p.tail[k]![0] = v[i++]!;
      p.tail[k]![1] = v[i++]!;
    }
    for (let k = 0; k < 4; k++) p.pawPitch[k] = v[i++]!;
    p.waveL = v[i++]!;
  }

  /** `wave` is the raised-paw offset (cat frame, cm) added to paw_l's target after smoothing. */
  apply(p: PoseInput, wave: Vector3, dt: number): void {
    const raw = this.channels(p);
    if (!this.ready) {
      raw.forEach((x) => this.springs.push(new Spring(x)));
      this.wave[0]!.set(wave.x);
      this.wave[1]!.set(wave.y);
      this.wave[2]!.set(wave.z);
      this.ready = true;
    } else if (dt > 0) {
      raw.forEach((x, i) => this.springs[i]!.step(x, i < 2 ? 0.05 : 0.08, dt));
      this.wave[0]!.step(wave.x, 0.06, dt);
      this.wave[1]!.step(wave.y, 0.06, dt);
      this.wave[2]!.step(wave.z, 0.06, dt);
    }
    this.write(p, this.springs.map((s) => s.x));
    p.feet[0]!.x += this.wave[0]!.x;
    p.feet[0]!.y += this.wave[1]!.x;
    p.feet[0]!.z += this.wave[2]!.x;
  }
}

class ExampleCat implements CharacterInstance {
  readonly root: Group;
  readonly skeleton: Skeleton;
  private readonly rig: BuiltRig;
  private readonly solver: PoseSolver;
  private readonly brain: Brain;
  private readonly body: SkinnedMesh;
  private readonly halo: SkinnedMesh;
  private readonly bodyMaterial: MeshLambertMaterial;
  private readonly glowMaterial: MeshBasicMaterial;
  private readonly light: PointLight;
  private readonly face: Face;
  private readonly effect: WallEffect;
  private readonly planesLocal: [Plane, Plane];
  private readonly planesWorld: [Plane, Plane];
  private readonly H: number;
  private readonly k: number;
  private readonly input = makePoseInput();
  private readonly smoother = new Smoother();
  private readonly waveOffset = new Vector3();
  private poseDt = 0;
  private readonly posture: Posture = { ...STAND, tail: STAND.tail.map((t) => [t[0], t[1]] as [number, number]) };
  private readonly lookTarget = new Vector3();
  private readonly lookYaw = new AngleSpring(0);
  private readonly lookPitch = new Spring(0);
  private readonly glow = new Spring(1);
  private hasLook = false;
  private mood: Mood = "calm";
  private clock = 0;
  private nextBlink: number;
  private blinkUntil = -1;
  private nextFlick: number;
  private flickUntil = -1;
  private nextCurl: number;
  private curlUntil = -1;

  constructor(private readonly ctx: EntryContext) {
    const H = ctx.targetHeight;
    this.H = H;
    // 1. Measure the sitting height of the unit cat, then build it at the scale that makes it H.
    {
      const unit = buildRig(1);
      const solver = new PoseSolver(unit.bones, 1);
      poseStatic(unit, solver, 1, POSTURES.sit, "sit");
      const h1 = measure(unit, [unit.geometry]).maxY;
      unit.geometry.dispose();
      unit.haloGeometry.dispose();
      this.k = H / h1;
    }
    const k = this.k;
    this.rig = buildRig(k);
    this.root = this.rig.root;
    this.skeleton = this.rig.skeleton;
    this.solver = new PoseSolver(this.rig.bones, k);

    // 2. Materials and meshes, bound while the bones are still in the bind pose (`bind()` reads
    //    the current bone matrices).
    const w = ctx.stage.width / 2;
    this.planesLocal = [new Plane(new Vector3(1, 0, 0), w), new Plane(new Vector3(-1, 0, 0), w)];
    this.planesWorld = [this.planesLocal[0].clone(), this.planesLocal[1].clone()];
    this.face = new Face(ctx);
    this.bodyMaterial = new MeshLambertMaterial({ vertexColors: true, emissive: 0xffffff, emissiveMap: this.face.texture, clippingPlanes: this.planesWorld });
    this.body = new SkinnedMesh(this.rig.geometry, this.bodyMaterial);
    this.body.name = "body";
    this.body.frustumCulled = false;
    this.root.add(this.body);
    this.body.bind(this.skeleton);

    this.glowMaterial = new MeshBasicMaterial({
      color: 0x6fd8f0,
      transparent: true,
      opacity: 0.22,
      blending: AdditiveBlending,
      depthWrite: false,
      side: BackSide,
      clippingPlanes: this.planesWorld,
    });
    this.halo = new SkinnedMesh(this.rig.haloGeometry, this.glowMaterial);
    this.halo.name = "glow-halo";
    this.halo.userData.shell = true;
    this.halo.frustumCulled = false;
    this.root.add(this.halo);
    this.halo.bind(this.skeleton, this.body.bindMatrix);

    // 3. Extents (body and halo) standing and sitting, for the brain.
    poseStatic(this.rig, this.solver, k, STAND, "walk");
    const stand = measure(this.rig, [this.rig.geometry, this.rig.haloGeometry]);
    poseStatic(this.rig, this.solver, k, POSTURES.sit, "sit");
    const sitBody = measure(this.rig, [this.rig.geometry]);
    const sitAll = measure(this.rig, [this.rig.geometry, this.rig.haloGeometry]);
    // lying and crouching are reached from sitting: measure the whole way (in-between poses can
    // reach further than either end)
    const along = (to: "lie" | "crouch"): Box => {
      const box: Box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
      const p: Posture = { ...STAND, tail: STAND.tail.map((t) => [t[0], t[1]] as [number, number]) };
      for (const t of [0.2, 0.4, 0.6, 0.8, 1]) {
        blendPosture({ sit: 1 - t, crouch: to === "crouch" ? t : 0, lie: to === "lie" ? t : 0, stretch: 0 }, p);
        poseStatic(this.rig, this.solver, k, p, "sit");
        const b = measure(this.rig, [this.rig.geometry, this.rig.haloGeometry]);
        box.minX = Math.min(box.minX, b.minX);
        box.maxX = Math.max(box.maxX, b.maxX);
        box.minZ = Math.min(box.minZ, b.minZ);
        box.maxZ = Math.max(box.maxZ, b.maxZ);
      }
      return box;
    };
    const lieAll = along("lie");
    const crouchAll = along("crouch");
    const rest = (b: Box) => ({ rear: -b.minZ + 0.3 * k, half: Math.max(-b.minX, b.maxX) + 0.25 * k });
    const ext: Extents = {
      front: stand.maxZ,
      rear: -stand.minZ,
      half: Math.max(-stand.minX, stand.maxX),
      sitFront: sitBody.maxZ,
      rest: { sit: rest(sitAll), lie: rest(lieAll), crouch: rest(crouchAll) },
    };
    this.brain = new Brain(ctx.stage, H, k, ext, ctx.random);
    this.brain.gait.reach = this.solver.reach;

    this.effect = new WallEffect(ctx, H);
    this.root.add(this.effect.sprite);

    this.light = new PointLight(0x8fe6ff, LIGHT_INTENSITY, 12, 2);
    this.light.name = "glow-light";
    this.light.position.set(0, 0, 0.8 * k);
    this.rig.bones.get("body_2")!.add(this.light);

    this.nextBlink = 2 + 4 * ctx.random();
    this.nextFlick = 3 + 5 * ctx.random();
    this.nextCurl = 4 + 6 * ctx.random();
    this.face.draw({ mood: this.mood, eyesClosed: false, wide: false, lookX: 0 });
    this.pose();
  }

  update(_timeSeconds: number, dt: number): void {
    if (!(dt > 0)) return;
    this.clock += dt;
    const c = this.clock;
    const random = this.ctx.random;
    if (c >= this.nextBlink) {
      this.blinkUntil = c + 0.25;
      this.nextBlink = c + 3 + 5 * random();
    }
    if (c >= this.nextFlick) {
      this.flickUntil = c + 0.2;
      this.nextFlick = c + 4 + 6 * random();
    }
    if (c >= this.nextCurl) {
      this.curlUntil = c + 0.8;
      this.nextCurl = c + 5 + 7 * random();
    }
    this.root.updateWorldMatrix(true, false);
    this.planesWorld[0].copy(this.planesLocal[0]).applyMatrix4(this.root.matrixWorld);
    this.planesWorld[1].copy(this.planesLocal[1]).applyMatrix4(this.root.matrixWorld);

    this.brain.chestY = this.solver.p2.y;
    this.brain.step(dt, this.mood);

    // look (springs smooth target jumps)
    const b = this.brain.body;
    let yawGoal = 0;
    let pitchGoal = 0;
    const headX = b.x + Math.sin(b.heading) * this.solver.ph.z + Math.cos(b.heading) * this.solver.ph.x;
    const headZ = b.z + Math.cos(b.heading) * this.solver.ph.z - Math.sin(b.heading) * this.solver.ph.x;
    const headY = this.solver.ph.y;
    const peek = this.brain.peekLook;
    if (this.hasLook || peek > 0) {
      const t = this.hasLook ? this.root.worldToLocal(this.lookTarget.clone()) : new Vector3(headX, headY, headZ + 30);
      if (peek > 0) t.lerp(new Vector3(headX, headY, headZ + 30), peek);
      const dx = t.x - headX;
      const dy = t.y - headY;
      const dz = t.z - headZ;
      yawGoal = clamp(wrapAngle(Math.atan2(dx, dz) - b.heading) / DEG, -55, 55);
      pitchGoal = clamp(-Math.atan2(dy, Math.hypot(dx, dz)) / DEG, -30, 30);
    }
    this.lookYaw.step(yawGoal * DEG, 0.12, dt);
    this.lookPitch.step(pitchGoal, 0.12, dt);

    // glow
    const g = this.brain.gesture;
    const env = this.brain.gestureEnvelope();
    let glowGoal = 1;
    if (this.brain.lie.x > 0.5) glowGoal = 0.6;
    if (this.brain.crouch.x > 0.6 && this.brain.resting === "hide") glowGoal = 0.4;
    if (this.mood === "playful") glowGoal *= 1.25;
    if (this.mood === "wary") glowGoal *= 0.7;
    if (g === "startle") glowGoal *= 1 + 0.4 * env;
    if (g === "float") glowGoal *= 1 + 0.3 * this.brain.floatEnvelope();
    this.glow.step(glowGoal, 0.15, dt);
    this.poseDt = dt;
    this.pose();
  }

  /** Computes the whole pose from the brain's state (no state changes except bones and materials). */
  private pose(): void {
    const br = this.brain;
    const b = br.body;
    const k = this.k;
    const c = this.clock;
    const g = br.gesture;
    const env = br.gestureEnvelope();
    const inp = this.input;

    // posture weights, normalised so they never add up to more than one posture
    let ws = br.sit.x;
    let wc = br.crouch.x;
    let wl = br.lie.x;
    const wst = clamp(br.stretch.x, 0, 1);
    ws *= 1 - wst;
    wc *= 1 - wst;
    wl *= 1 - wst;
    const total = ws + wc + wl + wst;
    const n = total > 1 ? 1 / total : 1;
    blendPosture({ sit: ws * n, crouch: wc * n, lie: wl * n, stretch: wst * n }, this.posture);
    fillPosture(inp, this.posture, k);

    const slow = br.lie.x > 0.5 || this.mood === "sleepy";
    const breathe = Math.sin(TAU * (slow ? 0.18 : 0.25) * c);
    inp.hipY += br.lift.x + (this.mood === "playful" ? 0.04 * k * (0.5 + 0.5 * Math.sin(TAU * 0.6 * c)) : 0);
    inp.hipZ += br.hopLean + (g === "lean_in" ? 0.35 * k * env : 0) - (g === "startle" ? 0.15 * k * env : 0);
    inp.spine += br.hopPitch;
    inp.chest += br.hopPitch * 0.6 + breathe * 1.2 + (g === "lean_in" ? 10 * env : 0);
    inp.neck += (g === "lean_in" ? 8 * env : 0) + (this.mood === "sleepy" ? 8 : 0);
    inp.head += -breathe * 0.6 + (g === "lean_in" ? -6 * env : 0);
    inp.roll = 0;
    inp.chestYaw = 0;
    const lookW = g === "look_around" ? 1 - env : 1;
    inp.headYaw = (this.lookYaw.x / DEG) * lookW + (g === "look_around" ? 45 * Math.sin((TAU * br.gestureT) / 2.4) * env : 0);
    inp.head += this.lookPitch.x * lookW;
    inp.headRoll = (g === "head_tilt" ? 18 * env : 0) + (g === "acknowledge" ? 8 * env : 0) + (g === "peek" ? 10 * env : 0) + (this.mood === "curious" ? 6 : 0);

    // ears
    const flick = c < this.flickUntil ? 1 : 0;
    let earPitch = 0;
    if (this.mood === "curious") earPitch += 8;
    if (this.mood === "wary") earPitch -= 25;
    if (g === "acknowledge" || g === "lean_in") earPitch += 10 * env;
    if (g === "startle") earPitch -= 35 * env;
    earPitch -= 30 * Math.max(br.crouch.x * (br.resting === "hide" ? 1 : 0), br.lie.x * 0.8);
    inp.earL[0] = earPitch;
    inp.earL[1] = 0;
    inp.earL[2] = -20 * flick + (g === "acknowledge" ? 10 * env : 0);
    inp.earR[0] = earPitch;
    inp.earR[1] = 0;
    inp.earR[2] = g === "acknowledge" ? -10 * env : 0;

    // tail life (calmer when lying); held up while gathering and in the air
    const sway = this.mood === "playful" ? 14 : 6;
    for (let i = 1; i < 4; i++) inp.tail[i]![1] += sway * Math.sin(TAU * 0.15 * c + i * 0.5) * (0.4 + 0.6 * (1 - ws)) * (1 - 0.7 * wl);
    if (br.hopPhase === "gather" || br.hopPhase === "air") inp.tail[0]![0] += 35 * wc + 10;
    inp.tail[3]![0] += 35 * (c < this.curlUntil ? 1 : 0);
    if (g === "startle") inp.tail[0]![0] += 25 * env;

    // feet: stage targets to the cat frame
    const cs = Math.cos(b.heading);
    const sn = Math.sin(b.heading);
    for (let i = 0; i < 4; i++) {
      const t = br.gait.target[i]!;
      const dx = t.x - b.x;
      const dz = t.z - b.z;
      inp.feet[i]!.set(dx * cs - dz * sn, t.y, dx * sn + dz * cs);
      inp.pawPitch[i] = 0;
    }
    inp.waveL = 0;
    this.waveOffset.set(0, 0, 0);
    if (g === "paw_wave") {
      const wv = env;
      this.waveOffset.set(0.12 * k * Math.sin(TAU * 2.5 * br.gestureT) * wv, 1.25 * k * wv, 0.55 * k * wv);
      inp.pawPitch[0] = -70 * wv;
      inp.waveL = wv;
    }
    this.smoother.apply(inp, this.waveOffset, this.poseDt);
    // toes down once a carried paw is clearly off the floor (not smoothed: pitching a paw that is
    // on the floor would push its toe below it)
    for (let i = 0; i < 4; i++) inp.pawPitch[i]! += 25 * br.gait.carry * smoothstep(inp.feet[i]!.y / (0.08 * this.H) - 0.25);

    const rootBone = this.rig.bones.get("root")!;
    rootBone.position.set(b.x, 0, b.z);
    rootBone.quaternion.setFromAxisAngle(Y_AXIS, b.heading);
    this.solver.apply(inp);

    // visibility, effect, light, materials, face
    const visible = br.visible;
    this.body.visible = visible;
    this.halo.visible = visible;
    this.effect.update(br.glow, c, br.glowPoint.x, br.glowPoint.y, br.glowPoint.z);
    const frac = br.visibleFraction();
    this.light.visible = visible && frac > 0;
    this.light.intensity = LIGHT_INTENSITY * this.glow.x * frac;
    this.bodyMaterial.emissiveIntensity = 0.9 * this.glow.x;
    this.glowMaterial.opacity = 0.22 * this.glow.x;
    this.face.draw({
      mood: this.mood,
      eyesClosed: br.lie.x > 0.6 || c < this.blinkUntil || (g === "acknowledge" && br.gestureT > 0.3 && br.gestureT < 0.7),
      wide: g === "startle" || g === "peek" || br.peekLook > 0.5,
      lookX: Math.round(clamp(this.lookYaw.x / DEG, -50, 50) / 25) * 2,
    });
  }

  setLookTarget(worldPoint: Vector3 | null): void {
    this.hasLook = worldPoint !== null;
    if (worldPoint) this.lookTarget.copy(worldPoint);
  }

  play(action: Action): void {
    this.brain.play(action);
  }

  setMood(mood: Mood): void {
    this.mood = mood;
  }

  currentAction(): Action {
    return this.brain.currentAction();
  }

  crossing(): WallCrossing | null {
    const info = this.brain.crossingInfo();
    if (!info) return null;
    const p = this.brain.glowPoint;
    return { side: info.side, direction: info.direction, point: { x: p.x, y: p.y, z: p.z }, progress: info.progress, glow: info.glow };
  }

  dispose(): void {
    this.body.geometry.dispose();
    this.halo.geometry.dispose();
    this.bodyMaterial.dispose();
    this.glowMaterial.dispose();
    this.face.texture.dispose();
    this.effect.dispose();
    this.light.dispose();
  }
}

const Y_AXIS = new Vector3(0, 1, 0);

export function createCat(ctx: EntryContext): CharacterInstance {
  return new ExampleCat(ctx);
}
