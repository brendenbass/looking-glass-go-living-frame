/**
 * Ember: entry B's ghost cat (dark sea-glass, a pale rim, moon-gold eyes, a hooked tail with an
 * ember at its end) rebuilt for contract 3 as a whole cat that sits, walks on four planted paws and
 * hops through the side walls. See SPEC.md.
 *
 * Three draws: the body (one skinned surface, see-through, the face painted in), the halo (glow
 * shells and the pools of light on the board, additive) and the wall effect. One point light.
 *
 * - `design.ts`: every proportion, the bones, the primitives, the postures.
 * - `sdf.ts`, `build.ts`: the surfaces and their skin weights.
 * - `materials.ts`, `effect.ts`: the shaders.
 * - `brain.ts`, `gait.ts`: what it does and where its paws go.
 * - `acting.ts`: gestures, moods, idle life, as targets for the spring bank (`math.ts`).
 * - `pose.ts`: the solver that turns numbers into bone rotations.
 *
 * `play`, `setMood` and `setLookTarget` only set goals; everything moves inside `update`.
 */
import { Color, Plane, PointLight, SkinnedMesh, Vector2, Vector3, Vector4, type Bone, type Group, type ShaderMaterial, type Skeleton } from "three";
import type { Action, CharacterInstance, EntryContext, Mood, WallCrossing } from "../../src/api";
import { Acting, CH, CHANNELS, TAP, tuneBank } from "./acting";
import { Brain, EXTRA_GESTURES, type ExtraGesture, type Extents } from "./brain";
import { assemble, buildRaw, makeBones, skinnedBounds, type Box, type RawCat } from "./build";
import { EYE_H, EYE_TILT_DEG, EYE_W, EYE_X, EYE_Y, HEAD_C, HEAD_R, NOSE_H, NOSE_W, NOSE_Y, SIT, STANCES, TAIL_SEGMENTS, type Posture } from "./design";
import { WallEffect } from "./effect";
import { PALETTE, makeBodyMaterial, makeHaloMaterial } from "./materials";
import { DEG, SpringBank, TAU, bump, clamp, sat, smoothstep, wrapAngle } from "./math";
import { PoseSolver, makePoseInput, type Deg3, type PoseInput } from "./pose";

/** The entry declares contract 3. */
export const contractVersion = 3;

/** Candela asked of the point light at rest and the most it ever asks (the bench caps at 6). */
const LIGHT_BASE = 5.4;
const LIGHT_MAX = 5.95;
/** Where the light sits in the cat's frame: design centimetres above the board and ahead of the locator. */
const LIGHT_HEIGHT = 1.5;
const LIGHT_FORWARD = 0.95;
const HALO_GAIN = 0.34;
const POOL_GAIN = 1.25;
const HEART_GAIN = 0.3;
const EMBER_GAIN = 0.46;
const TINT_STRENGTH = 0.65;
const OPACITY = 0.68;
const Y_AXIS = new Vector3(0, 1, 0);
const N = TAIL_SEGMENTS;

function fillStatic(input: PoseInput, p: Posture, k: number, stance: "walk" | "sit" | "low"): void {
  input.hipX = 0;
  input.hipY = p.hipY * k;
  input.hipZ = p.hipZ * k;
  input.s1 = [p.p1, 0, 0];
  input.s2 = [p.p2, 0, 0];
  input.s3 = [p.p3, 0, 0];
  input.neck = [p.pn, 0, 0];
  input.head = [p.ph, 0, 0];
  for (let i = 0; i < N; i++) {
    input.tailP[i] = p.tailP[i]!;
    input.tailY[i] = p.tailY[i]!;
  }
  input.foot = [p.foot, p.foot];
  STANCES[stance].forEach(([x, z], i) => input.feet[i]!.set(x * k, 0, z * k));
}

/** Every bone's matrix in root space (the root has no parent yet when this is used). */
function boneWorld(root: Group, bones: Bone[], out: Float64Array): Float64Array {
  root.updateMatrixWorld(true);
  bones.forEach((b, i) => out.set(b.matrixWorld.elements, i * 16));
  return out;
}

class Ember implements CharacterInstance {
  readonly root: Group;
  readonly skeleton: Skeleton;
  private readonly bones: Bone[];
  private readonly rootBone: Bone;
  private readonly body: SkinnedMesh;
  private readonly halo: SkinnedMesh;
  private readonly bodyMaterial: ShaderMaterial;
  private readonly haloMaterial: ShaderMaterial;
  private readonly light: PointLight;
  private readonly effect: WallEffect;
  private readonly solver: PoseSolver;
  private readonly brain: Brain;
  private readonly acting: Acting;
  private readonly bank = new SpringBank(CHANNELS);
  private readonly input = makePoseInput();
  private readonly planesLocal: [Plane, Plane];
  private readonly planesWorld: [Plane, Plane];
  /** The same two planes as the shaders take them: (normal, constant), world space. */
  private readonly walls = [new Vector4(), new Vector4()];
  private readonly H: number;
  private readonly k: number;
  private readonly lookTarget = new Vector3();
  private readonly tmp = new Vector3();
  private hasLook = false;
  private readonly rimBase = new Color(PALETTE.rim);
  private readonly haloBase = new Color(PALETTE.haloInner);
  private readonly heartBase = new Color(PALETTE.heart);
  private readonly tints = [new Color(PALETTE.moodCurious), new Color(PALETTE.moodPlayful), new Color(PALETTE.moodSleepy), new Color(PALETTE.moodWary)];

  constructor(ctx: EntryContext) {
    const H = ctx.targetHeight;
    this.H = H;
    const raw = buildRaw();

    // 1. Measure the sitting height of the design-size cat, then build it at the scale that makes it H.
    let k: number;
    {
      const probe = makeBones(raw, 1);
      const solver = new PoseSolver(probe.byName, 1, raw.proxies, raw.boneNames, HEAD_C);
      const input = makePoseInput();
      fillStatic(input, SIT, 1, "sit");
      solver.apply(input);
      const top = skinnedBounds(raw.body, null, raw.bind, boneWorld(probe.root, probe.bones, new Float64Array(probe.bones.length * 16)), 1).maxY;
      k = H / top;
    }
    this.k = k;
    const built = assemble(raw, k);
    this.root = built.root;
    this.skeleton = built.skeleton;
    this.bones = built.bones;
    this.rootBone = built.byName.get("root")!;

    // 2. Materials and meshes, bound while the bones are still in the bind pose.
    const w = ctx.stage.width / 2;
    this.planesLocal = [new Plane(new Vector3(1, 0, 0), w), new Plane(new Vector3(-1, 0, 0), w)];
    this.planesWorld = [this.planesLocal[0].clone(), this.planesLocal[1].clone()];
    this.syncWalls();
    const ex = EYE_X / HEAD_R[0];
    const ey = EYE_Y / HEAD_R[1];
    const eyeDir = new Vector3(ex, ey, Math.sqrt(1 - ex * ex - ey * ey));
    // one unit along the eye's sideways tangent, in centimetres on the skull
    const across = Math.hypot(HEAD_R[0] * eyeDir.z, HEAD_R[2] * eyeDir.x);
    this.bodyMaterial = makeBodyMaterial(
      {
        headC: new Vector3(HEAD_C[0] * k, HEAD_C[1] * k, HEAD_C[2] * k),
        headR: new Vector3(HEAD_R[0] * k, HEAD_R[1] * k, HEAD_R[2] * k),
        eyeDir,
        eyeSize: new Vector2(EYE_W / 2 / across, EYE_H / 2 / HEAD_R[1]),
        eyeTilt: EYE_TILT_DEG * DEG,
        nose: new Vector3(NOSE_Y / HEAD_R[1], NOSE_W / 2 / HEAD_R[0], NOSE_H / 2 / HEAD_R[1]),
        heartBind: new Vector3(0, 2.62 * k, 0.74 * k),
        heartBone: raw.boneIndex.get("body_3")!,
        heartSize: 0.55 * k,
      },
      this.planesWorld,
      this.walls,
    );
    this.haloMaterial = makeHaloMaterial(this.planesWorld, this.walls, 0.0022 * H, 1.45 * k, new Vector4(-ctx.stage.depth, -ctx.stage.depth + 0.6 * k, -0.25 * k, 0.3 * k));
    this.body = new SkinnedMesh(built.bodyGeometry, this.bodyMaterial);
    this.body.name = "body";
    this.body.frustumCulled = false;
    this.body.renderOrder = 1;
    this.root.add(this.body);
    this.body.bind(this.skeleton);
    this.halo = new SkinnedMesh(built.haloGeometry, this.haloMaterial);
    this.halo.name = "halo";
    this.halo.userData.shell = true;
    this.halo.frustumCulled = false;
    this.halo.renderOrder = 2;
    this.root.add(this.halo);
    this.halo.bind(this.skeleton, this.body.bindMatrix);

    this.effect = new WallEffect(H, ctx.stage.depth, ctx.random);
    this.root.add(this.effect.mesh);

    // The glow that falls on the shelf: low, in front of the chest, so its pool lies where it shows.
    this.light = new PointLight(new Color(PALETTE.light), LIGHT_BASE, 14.5, 2);
    this.light.name = "shelf-glow";
    this.rootBone.add(this.light);

    // 3. The mind, then the sizes it needs, measured on the real poses.
    this.solver = new PoseSolver(built.byName, k, raw.proxies, raw.boneNames, HEAD_C);
    tuneBank(this.bank);
    this.acting = new Acting(ctx.random);
    const ext: Extents = {
      front: 3 * k, rear: 2.6 * k, headHalf: 2 * k, rumpHalf: 1.4 * k, sitFront: 0,
      rest: { sit: { front: 0, rear: 2 * k, half: 2 * k, tailHalf: 3 * k }, hide: { front: 0, rear: 3 * k, half: 2 * k, tailHalf: 3 * k }, lie: { front: 0, rear: 3 * k, half: 2 * k, tailHalf: 3 * k }, stretch: { front: 0, rear: 3 * k, half: 2 * k, tailHalf: 2 * k } },
    };
    this.brain = new Brain(ctx.stage, H, k, ext);
    this.measure(raw, ext);
    this.brain.placeAtHome();

    // 4. The rest pose: sitting at home, as idle begins.
    this.settle();
  }

  private syncWalls(): void {
    for (let i = 0; i < 2; i++) {
      const p = this.planesWorld[i]!;
      this.walls[i]!.set(p.normal.x, p.normal.y, p.normal.z, p.constant);
    }
  }

  /** Composes the pose for the brain's state as it is and puts every channel on its target. */
  private settle(): void {
    this.acting.compose(this.bank, this.brain, 0);
    this.bank.snap();
    this.pose();
  }

  /** Measures how far the cat reaches in its standing and resting poses (cm, around the locator). */
  private measure(raw: RawCat, ext: Extents): void {
    const br = this.brain;
    const k = this.k;
    const world = new Float64Array(this.bones.length * 16);
    const shot = (sit: number, hide: number, lie: number, stretch: number, stance: "walk" | "sit" | "low", halo: boolean): Box => {
      br.sit.set(sit);
      br.hide.set(hide);
      br.lie.set(lie);
      br.stretch.set(stretch);
      br.resting = hide > 0.5 ? "hide" : lie > 0.5 ? "curl_sleep" : "idle";
      br.body.x = 0;
      br.body.z = 0;
      br.body.heading = 0;
      br.gait.stance = stance;
      br.gait.placeAll(br.body);
      br.gait.resolve(br.body, 0);
      this.settle();
      return skinnedBounds(raw.body, halo ? raw.halo : null, raw.bind, boneWorld(this.root, this.bones, world), k);
    };
    const grow = (a: Box, b: Box): Box => ({
      minX: Math.min(a.minX, b.minX), maxX: Math.max(a.maxX, b.maxX), minY: Math.min(a.minY, b.minY), maxY: Math.max(a.maxY, b.maxY), minZ: Math.min(a.minZ, b.minZ), maxZ: Math.max(a.maxZ, b.maxZ),
      halfFront: Math.max(a.halfFront, b.halfFront), halfRear: Math.max(a.halfRear, b.halfRear),
    });
    const stand = shot(0, 0, 0, 0, "walk", true);
    ext.front = stand.maxZ;
    // (the carried tail sways: leave it room behind)
    ext.rear = -stand.minZ + 0.25 * k;
    ext.headHalf = stand.halfFront;
    ext.rumpHalf = Math.min(stand.halfRear + 0.18 * k, stand.halfFront);
    const sitBody = shot(1, 0, 0, 0, "sit", false);
    ext.sitFront = sitBody.maxZ;
    const sway = 0.1 * k;
    const rest = (b: Box, front: number) => ({ front, rear: -b.minZ + 0.12 * k, half: Math.max(-b.minX, ext.headHalf) + sway, tailHalf: b.maxX + sway });
    ext.rest.sit = rest(shot(1, 0, 0, 0, "sit", true), ext.sitFront);
    // lying and hiding are reached from sitting: measure the way there too
    ext.rest.lie = rest(grow(shot(0.5, 0, 0.5, 0, "sit", true), shot(0, 0, 1, 0, "low", true)), Math.max(ext.sitFront, shot(0, 0, 1, 0, "low", false).maxZ, shot(0.5, 0, 0.5, 0, "sit", false).maxZ));
    ext.rest.hide = rest(grow(shot(0.5, 0.5, 0, 0, "sit", true), shot(0, 1, 0, 0, "low", true)), Math.max(ext.sitFront, shot(0, 1, 0, 0, "low", false).maxZ, shot(0.5, 0.5, 0, 0, "sit", false).maxZ));
    // the stretch's head reaches forward above the floor, which is welcome: only its rear needs room
    ext.rest.stretch = rest(grow(shot(0.5, 0, 0, 0.5, "sit", true), shot(0, 0, 0, 1, "sit", true)), ext.sitFront);
    br.sit.set(1);
    br.hide.set(0);
    br.lie.set(0);
    br.stretch.set(0);
    br.resting = "idle";
  }

  update(_timeSeconds: number, dtSeconds: number): void {
    if (!(dtSeconds > 0)) return;
    const dt = Math.min(dtSeconds, 0.5);
    this.root.updateWorldMatrix(true, false);
    this.planesWorld[0].copy(this.planesLocal[0]).applyMatrix4(this.root.matrixWorld);
    this.planesWorld[1].copy(this.planesLocal[1]).applyMatrix4(this.root.matrixWorld);
    this.syncWalls();

    const br = this.brain;
    br.chestY = this.solver.pos[2]!.y;
    br.gait.reach = this.solver.reach;
    br.step(dt, "calm");

    // where the look target is from the head, in the cat's frame
    const ac = this.acting;
    ac.hasLook = this.hasLook;
    if (this.hasLook) {
      const p = this.root.worldToLocal(this.tmp.copy(this.lookTarget));
      const b = br.body;
      const cs = Math.cos(b.heading);
      const sn = Math.sin(b.heading);
      const hc = this.solver.headCentre;
      const dx = p.x - (b.x + sn * hc.z + cs * hc.x);
      const dz = p.z - (b.z + cs * hc.z - sn * hc.x);
      ac.lookX = dx * cs - dz * sn;
      ac.lookY = p.y - hc.y;
      ac.lookZ = dx * sn + dz * cs;
    }
    ac.compose(this.bank, br, dt);
    this.bank.step(dt);
    this.pose();
  }

  /** Writes bones, materials, light and effect from the bank and the brain (no state changes). */
  private pose(): void {
    const br = this.brain;
    const b = br.body;
    const k = this.k;
    const x = this.bank.x;
    const inp = this.input;
    const gait = br.gait;

    // the walk's own motion of the body, in step with the paws
    const walk = clamp(br.walkAmt.x, 0, 1);
    const ph = gait.phase * TAU;
    const hp = br.pitchEase.x;
    inp.hipX = (x[CH.hipX]! - 0.075 * walk * Math.sin(ph + 0.5)) * k;
    inp.hipY = (x[CH.hipY]! - 0.04 * walk * Math.cos(2 * ph + 0.5)) * k + br.lift.x;
    inp.hipZ = x[CH.hipZ]! * k + br.leanEase.x;
    const set3 = (out: Deg3, ch: number, p: number, y: number, r: number) => {
      out[0] = x[ch]! + p;
      out[1] = x[ch + 1]! + y;
      out[2] = x[ch + 2]! + r;
    };
    set3(inp.s1, CH.s1, hp + 1.5 * walk * Math.sin(2 * ph + 1.0), -4.6 * walk * Math.sin(ph - 0.25), 2.4 * walk * Math.cos(ph - 0.2));
    set3(inp.s2, CH.s2, hp, -1.2 * walk * Math.sin(ph - 0.25), 0.8 * walk * Math.cos(ph - 0.2));
    set3(inp.s3, CH.s3, hp * 0.9 - 1.3 * walk * Math.sin(2 * ph + 0.1), 3.2 * walk * Math.sin(ph + 1.3), -1.7 * walk * Math.cos(ph + 1.3));
    set3(inp.neck, CH.neck, hp * 0.55, 1.2 * walk * Math.sin(ph + 1.3), 0);
    set3(inp.head, CH.head, hp * 0.25 + 1.1 * walk * Math.sin(2 * ph + 2.2), 0, 0);
    set3(inp.earL, CH.earL, 0, 0, 0);
    set3(inp.earR, CH.earR, 0, 0, 0);
    for (let i = 0; i < N; i++) {
      inp.tailP[i] = x[CH.tailP + i]!;
      inp.tailY[i] = x[CH.tailY + i]! + 4.2 * walk * Math.sin(ph - 0.6 * i + 2.6) * (0.35 + (0.65 * i) / N);
    }
    inp.tailSide = clamp(x[CH.tailSide]!, -1, 1);

    // feet: stage targets to the cat frame
    const cs = Math.cos(b.heading);
    const sn = Math.sin(b.heading);
    const stepHeight = 0.062 * this.H;
    for (let i = 0; i < 4; i++) {
      const t = gait.target[i]!;
      const dx = t.x - b.x;
      const dz = t.z - b.z;
      inp.feet[i]!.set(dx * cs - dz * sn, t.y, dx * sn + dz * cs);
      inp.pawYaw[i] = wrapAngle(gait.yaw[i]! - b.heading) / DEG;
      // a swinging paw rolls through: toes trail as it lifts, reach as it lands (only once it is clear of the floor)
      const u = gait.swing(i);
      const clear = smoothstep((t.y / stepHeight) * 1.5 - 0.3);
      inp.pawPitch[i] = x[CH.pawPitch + i]! + (i < 2 ? 22 : 26) * Math.sin(TAU * u) * clear * (1 - gait.carry) + 20 * gait.carry * clear;
    }
    const wl = sat(x[CH.waveL]!);
    const wr = sat(x[CH.waveR]!);
    inp.feet[0]!.x += x[CH.waveX]! * k * wl;
    inp.feet[0]!.y += x[CH.waveY]! * k * wl;
    inp.feet[0]!.z += x[CH.waveZ]! * k * wl;
    inp.feet[1]!.x -= x[CH.waveX]! * k * wr;
    inp.feet[1]!.y += x[CH.waveY]! * k * wr;
    inp.feet[1]!.z += x[CH.waveZ]! * k * wr;
    inp.wave[0] = wl;
    inp.wave[1] = wr;
    // the offline tap (zero otherwise): from the sitting paw out, up and forward to the button
    const tl = sat(x[CH.tapL]!);
    const tr = sat(x[CH.tapR]!);
    inp.tap[0] = tl;
    inp.tap[1] = tr;
    if (tl > 0 || tr > 0) {
      inp.feet[0]!.x += x[CH.tapX]! * k * tl;
      inp.feet[0]!.y += x[CH.tapY]! * k * tl;
      inp.feet[0]!.z += x[CH.tapZ]! * k * tl;
      inp.feet[1]!.x -= x[CH.tapX]! * k * tr;
      inp.feet[1]!.y += x[CH.tapY]! * k * tr;
      inp.feet[1]!.z += x[CH.tapZ]! * k * tr;
    }
    inp.foot[0] = x[CH.foot]! - 12 * bump(gait.swing(2));
    inp.foot[1] = x[CH.foot + 1]! - 12 * bump(gait.swing(3));
    // a paw near the floor lies flat: its toes and heel never dip through the board
    for (let i = 0; i < 4; i++) {
      const y = Math.max(0, inp.feet[i]!.y);
      const pitch = inp.pawPitch[i]!;
      // (the height is eased toward its limit: asin has an infinite slope at 1, and a hard limit there kicked the paw)
      const room = Math.asin(0.94 * Math.tanh((0.8 * y) / ((pitch > 0 ? 0.72 : 0.52) * k) / 0.94)) / DEG;
      inp.pawPitch[i] = room < 0.01 ? 0 : room * Math.tanh(pitch / room);
    }

    this.rootBone.position.set(b.x, 0, b.z);
    this.rootBone.quaternion.setFromAxisAngle(Y_AXIS, b.heading);
    this.solver.apply(inp);

    // visibility, light, effect
    const visible = br.visible;
    this.body.visible = visible;
    this.halo.visible = visible;
    const frac = br.visibleFraction();
    this.light.visible = visible && frac > 0;
    this.light.intensity = Math.min(LIGHT_MAX, LIGHT_BASE * Math.max(0, x[CH.light]!)) * frac * frac;
    this.light.position.set(0, LIGHT_HEIGHT * k + 0.8 * br.lift.x, LIGHT_FORWARD * k);
    const info = br.crossingInfo();
    const through = info ? (info.direction === "out" ? info.progress : 1 - info.progress) : 0;
    const cross = smoothstep(through / 0.06) * (1 - smoothstep((through - 0.94) / 0.06));
    this.effect.update(visible || br.glow > 0 ? br.glow : 0, br.glowAge, br.burstAge, cross, info ? info.progress : 0, br.glowPoint.x, br.glowPoint.y, br.glowPoint.z);

    // materials
    const u = this.bodyMaterial.uniforms;
    const h = this.haloMaterial.uniforms;
    (u.uGaze!.value as Vector2).set(x[CH.gazeX]!, x[CH.gazeY]!);
    (u.uLids!.value as Vector4).set(x[CH.lidU]!, x[CH.lidL]!, x[CH.slant]!, x[CH.lineCurve]!);
    const pw = Math.max(0.06, x[CH.pupilW]!);
    (u.uPupil!.value as Vector2).set(pw, 0.27 + 0.22 * pw);
    const glow = Math.max(0, x[CH.bodyGlow]!);
    u.uEyeGlow!.value = Math.max(0, x[CH.eyeGlow]!);
    u.uGlow!.value = glow;
    u.uOpacity!.value = OPACITY * (0.55 + 0.45 * sat((glow - 0.3) / 0.5));
    u.uRimPower!.value = Math.max(1, x[CH.rimPower]!);
    u.uEmberGain!.value = EMBER_GAIN * Math.max(0, x[CH.ember]!);
    u.uHeartGain!.value = HEART_GAIN * Math.max(0, x[CH.heart]!);
    h.uGain!.value = HALO_GAIN * Math.max(0, x[CH.haloGlow]!);
    h.uPoolGain!.value = POOL_GAIN * Math.max(0, x[CH.pool]!) * frac;
    const rim = (u.uRim!.value as Color).copy(this.rimBase);
    const inner = (h.uInner!.value as Color).copy(this.haloBase);
    const heart = (u.uHeartCol!.value as Color).copy(this.heartBase);
    for (let i = 0; i < 4; i++) {
      const wt = sat(x[CH.tintCurious + i]!) * TINT_STRENGTH;
      if (wt <= 0) continue;
      rim.lerp(this.tints[i]!, wt);
      inner.lerp(this.tints[i]!, wt * 0.8);
      heart.lerp(this.tints[i]!, wt * 0.6);
    }
  }

  setLookTarget(worldPoint: Vector3 | null): void {
    this.hasLook = worldPoint !== null;
    if (worldPoint) this.lookTarget.copy(worldPoint);
  }

  play(action: Action): void {
    this.brain.play(action);
  }

  setMood(mood: Mood): void {
    this.acting.setMood(mood);
  }

  /**
   * Offline clips only (the loop maker's `--action tap`; not part of the bench's contract, so the
   * director cannot ask for it). Returns false for a gesture this cat does not know.
   */
  playExtra(gesture: string): boolean {
    if (!(EXTRA_GESTURES as readonly string[]).includes(gesture)) return false;
    this.brain.playExtra(gesture as ExtraGesture);
    return true;
  }

  /**
   * Offline weather show only (the loop maker's timeline; not part of the bench's contract, so the
   * director cannot ask for it). `home`: the place `go_home` and an entry walk to (the locator's x
   * and the frontmost z of the sitting cat, cm), and the cat is put there at once, sitting (meant
   * right after the instance is made). `periodS`: breathing and the tail tip's drift run once per
   * that many seconds from now, awake or asleep, and the sleeping cat has no dream moments, so a
   * clip of one breath of the doze repeats exactly. `leaveZ`: a hop out launches with the locator
   * at this z or further back (cm), so the cat walks round behind things standing near the glass.
   * Returns false for a bad value (nothing changes).
   */
  setShow(show: { home?: { x: number; z: number } | null; periodS?: number | null; leaveZ?: number | null }): boolean {
    const home = show.home;
    if (home !== undefined && home !== null && !(Number.isFinite(home.x) && Number.isFinite(home.z))) return false;
    if (show.periodS !== undefined && show.periodS !== null && !(show.periodS > 0 && show.periodS < 60)) return false;
    if (show.leaveZ !== undefined && show.leaveZ !== null && !(Number.isFinite(show.leaveZ) && show.leaveZ <= 0)) return false;
    if (show.leaveZ !== undefined) this.brain.showLeaveZ = show.leaveZ;
    if (home !== undefined) {
      this.brain.showHome = home ? { x: home.x, z: home.z } : null;
      this.brain.placeAtHome();
      this.settle();
    }
    if (show.periodS !== undefined) this.acting.setShowPeriod(show.periodS);
    return true;
  }

  /**
   * Where the tap presses, for the cat sitting where it is now: the button's centre on the board in
   * the root's space (cm), its radius and the height of its top, and the paw bone that presses it
   * (that bone's origin is the middle of the sole).
   */
  tapButton(): { x: number; z: number; radius: number; top: number; press: number; paw: "paw_l" | "paw_r" } {
    const br = this.brain;
    const side = br.gestureSideHere();
    const i = side > 0 ? 0 : 1;
    const t = br.gait.target[i]!;
    const cs = Math.cos(br.body.heading);
    const sn = Math.sin(br.body.heading);
    const fx = (i === 0 ? 1 : -1) * TAP.out * this.k;
    const fz = TAP.fwd * this.k;
    return { x: t.x + fx * cs + fz * sn, z: t.z - fx * sn + fz * cs, radius: TAP.radius * this.k, top: TAP.top * this.k, press: TAP.press * this.k, paw: i === 0 ? "paw_l" : "paw_r" };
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
    this.haloMaterial.dispose();
    this.effect.dispose();
    this.light.dispose();
  }
}

export function createCat(ctx: EntryContext): CharacterInstance {
  return new Ember(ctx);
}
