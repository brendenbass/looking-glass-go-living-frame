/**
 * Ember 2: Ember (entry B's ghost cat: dark sea-glass, a pale rim, moon-gold eyes, a hooked tail
 * with an ember at its end; a whole cat that sits, walks on four planted paws and hops through the
 * side walls) with its motion polished. The look is Ember's, unchanged. See SPEC.md.
 *
 * Three draws: the body (one skinned surface, see-through, the face painted in), the halo (glow
 * shells and the pools of light on the board, additive) and the wall effect. One point light.
 *
 * - `design.ts`: every proportion, the bones, the primitives, the postures.
 * - `sdf.ts`, `build.ts`: the surfaces and their skin weights.
 * - `materials.ts`, `effect.ts`: the shaders.
 * - `brain.ts`, `gait.ts`: what it does and where its paws go.
 * - `acting.ts`: gestures (each with its own timing profile), moods, idle life, the eyes and where
 *   they rest, as targets for the spring bank (`math.ts`).
 * - `pose.ts`: the solver that turns numbers into bone rotations.
 *
 * Soft body: the locator (`root` bone) carries a small volume-preserving squash and stretch of the
 * whole cat about its place on the floor, and the `head` bone one of the head about the neck. The
 * paws are asked for in unscaled space, so a planted paw stays exactly where it is.
 *
 * The walk (pass B): the body's motion comes from the paws. The hips rise over each hind leg as it
 * stands and roll down toward the one in the air; the shoulder joints ride up the chest while their
 * paw carries weight and drop as it swings (the shoulder blades working); the spine swings from side
 * to side in step; the head is held steady while all of that moves under it (the neck joint takes
 * up what the body does); the tail's wave trails the rump's sway down its length. How much of each,
 * and the carriage, depend on the walk's style (see `brain.ts`, `WALK_STYLES`).
 *
 * `play`, `setMood` and `setLookTarget` only set goals; everything moves inside `update`.
 */
import { Color, Plane, PointLight, SkinnedMesh, Vector2, Vector3, Vector4, type Bone, type Group, type ShaderMaterial, type Skeleton } from "three";
import type { Action, CharacterInstance, EntryContext, Mood, WallCrossing } from "../../src/api";
import { Acting, CH, CHANNELS, tuneBank } from "./acting";
import { Brain, type Extents } from "./brain";
import { assemble, buildRaw, makeBones, skinnedBounds, type Box, type RawCat } from "./build";
import { EYE_H, EYE_TILT_DEG, EYE_W, EYE_X, EYE_Y, HEAD_C, HEAD_R, NOSE_H, NOSE_W, NOSE_Y, SIT, STANCES, TAIL_SEGMENTS, type Posture } from "./design";
import { WallEffect } from "./effect";
import { MOTE } from "./idle";
import { PALETTE, makeBodyMaterial, makeHaloMaterial } from "./materials";
import { DEG, SpringBank, TAU, bump, clamp, sat, smoothstep, wrapAngle } from "./math";
import { STYLE_NAMES, type WalkStyleName } from "./brain";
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
/** Brightness of the drifting mote of light. */
const MOTE_GAIN = 1.0;
const Y_AXIS = new Vector3(0, 1, 0);
const N = TAIL_SEGMENTS;

/**
 * The body in the walk, per style (design cm and degrees, for a 7 cm cat). `sway`: the hips move
 * toward the hind leg that stands; `bob`: the hips rise over a standing hind leg (the trot's is its
 * bounce); `chestBob`: the same for the chest over the front legs; `roll`: the pelvis drops toward the
 * hind leg in the air; `yawHips`, `yawChest`: the spine's swing from side to side; `scapUp`: how far a
 * shoulder rides up the chest while its paw stands under it, `scapDown`: how far it drops while the
 * paw swings, `scapBase`: how high both shoulders ride all the time (the stalk's shoulder blades),
 * `scapZ`: how far the shoulder follows its paw forward and back; `steady`: how much of the body's
 * motion the head is spared; `tail`: the tail's sway (degrees per joint).
 */
const WALK_BODY: Record<WalkStyleName, { sway: number; bob: number; chestBob: number; roll: number; yawHips: number; yawChest: number; scapUp: number; scapDown: number; scapBase: number; scapZ: number; steady: number; tail: number }> = {
  walk: { sway: 0.07, bob: 0.05, chestBob: 0.04, roll: 3.0, yawHips: 4.0, yawChest: 3.0, scapUp: 0.09, scapDown: 0.16, scapBase: 0, scapZ: 0.08, steady: 0.75, tail: 4.0 },
  stalk: { sway: 0.05, bob: 0.025, chestBob: 0.02, roll: 2.0, yawHips: 3.0, yawChest: 2.0, scapUp: 0.14, scapDown: 0.24, scapBase: 0.18, scapZ: 0.06, steady: 0.9, tail: 1.8 },
  trot: { sway: 0.05, bob: 0.1, chestBob: 0.08, roll: 2.0, yawHips: 3.0, yawChest: 2.0, scapUp: 0.07, scapDown: 0.12, scapBase: 0, scapZ: 0.08, steady: 0.6, tail: 5.0 },
  heavy: { sway: 0.08, bob: 0.07, chestBob: 0.06, roll: 3.5, yawHips: 4.0, yawChest: 3.0, scapUp: 0.1, scapDown: 0.16, scapBase: 0, scapZ: 0.06, steady: 0.45, tail: 2.5 },
};
type WalkBody = { -readonly [K in keyof (typeof WALK_BODY)["walk"]]: number };
const WALK_BODY_KEYS = Object.keys(WALK_BODY.walk) as Array<keyof WalkBody>;
/** The same as rows of numbers, in `STYLE_NAMES` order (blended every update). */
const WALK_BODY_ROWS = STYLE_NAMES.map((n) => WALK_BODY_KEYS.map((key) => WALK_BODY[n][key]));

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
  private readonly headBone: Bone;
  /** The whole cat's squash and stretch as applied last: vertical and horizontal scale. */
  private sy = 1;
  private sxz = 1;
  /** Height of the head centre (design cm, before the squash) after the last pose. */
  private headY = 0;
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
  private mood: Mood = "calm";
  /** The walk's body motion blended from the styles, and scratch for the steady head. */
  private readonly wb: WalkBody = { ...WALK_BODY.walk };
  private readonly wbw = new Float64Array(4);
  private readonly wbv = new Float64Array(WALK_BODY_KEYS.length);
  private readonly hcA = new Vector3();
  private readonly hcB = new Vector3();
  private readonly lastNeckShift = new Vector3();
  private readonly turnScratch: Array<[number, number, number, number]> = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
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
    this.headBone = built.byName.get("head")!;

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
    this.acting = new Acting(ctx.random, ctx.stage, k, this.solver.headCentre, this.solver.tailJoints[N]!);
    const ext: Extents = {
      front: 3 * k, rear: 2.6 * k, headHalf: 2 * k, rumpHalf: 1.4 * k, sitFront: 0,
      rest: { sit: { front: 0, rear: 2 * k, half: 2 * k, tailHalf: 3 * k }, hide: { front: 0, rear: 3 * k, half: 2 * k, tailHalf: 3 * k }, lie: { front: 0, rear: 3 * k, half: 2 * k, tailHalf: 3 * k }, stretch: { front: 0, rear: 3 * k, half: 2 * k, tailHalf: 2 * k } },
    };
    this.brain = new Brain(ctx.stage, H, k, ext);
    this.measure(raw, ext);
    this.brain.placeAtHome();

    // 4. The rest pose: sitting at home, as idle begins.
    this.settle();
    this.headY = this.solver.headCentre.y / k;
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
      br.down.set(Math.min(1, sit + hide + lie));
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
    let stand = shot(0, 0, 0, 0, "walk", true);
    // (on its way the cat carries itself for its walk's style and its mood: a stalking cat's head is
    // further forward, a sleepy one's ears further out; the routes leave room for the largest)
    const carriage: Array<[number, Mood]> = [[1, "wary"], [1, "curious"], [2, "playful"], [3, "sleepy"]];
    for (const [style, mood] of carriage) {
      br.travel.set(1);
      br.styleW.forEach((sp, i) => sp.set(i === style ? 1 : 0));
      this.acting.setMood(mood);
      stand = grow(stand, shot(0, 0, 0, 0, "walk", true));
    }
    br.travel.set(0);
    br.styleW.forEach((sp, i) => sp.set(i === 0 ? 1 : 0));
    this.acting.setMood("calm");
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
    br.down.set(1);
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
    br.chestY = this.solver.pos[2]!.y * this.sy;
    br.gait.reach = this.solver.reach;
    br.step(dt, this.mood);

    // where the look target is from the head, in the cat's frame
    const ac = this.acting;
    ac.hasLook = this.hasLook;
    if (this.hasLook) {
      const p = this.root.worldToLocal(this.tmp.copy(this.lookTarget));
      const b = br.body;
      const cs = Math.cos(b.heading);
      const sn = Math.sin(b.heading);
      const hc = this.solver.headCentre;
      const dx = p.x - (b.x + (sn * hc.z + cs * hc.x) * this.sxz);
      const dz = p.z - (b.z + (cs * hc.z - sn * hc.x) * this.sxz);
      ac.lookX = dx * cs - dz * sn;
      ac.lookY = p.y - hc.y * this.sy;
      ac.lookZ = dx * sn + dz * cs;
    }
    ac.compose(this.bank, br, dt);
    this.bank.step(dt);
    this.pose();
    // how fast the head is rising or sinking (what the soft body answers to), for the next update
    const hy = this.solver.headCentre.y / this.k;
    ac.headVy = (hy - this.headY) / dt;
    this.headY = hy;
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
    const hp = br.pitchEase.x;
    const wb = this.wb;
    {
      const w = this.wbw;
      let sum = 0;
      for (let i = 0; i < 4; i++) sum += w[i] = Math.max(0, br.styleW[i]!.x);
      const v = this.wbv;
      v.fill(0);
      for (let i = 0; i < 4; i++) {
        const row = WALK_BODY_ROWS[i]!;
        const wi = w[i]! / Math.max(1e-6, sum);
        for (let j = 0; j < row.length; j++) v[j] = v[j]! + wi * row[j]!;
      }
      wb.sway = v[0]!; wb.bob = v[1]!; wb.chestBob = v[2]!; wb.roll = v[3]!; wb.yawHips = v[4]!; wb.yawChest = v[5]!;
      wb.scapUp = v[6]!; wb.scapDown = v[7]!; wb.scapBase = v[8]!; wb.scapZ = v[9]!; wb.steady = v[10]!; wb.tail = v[11]!;
    }
    // the clock's phase, and how much of a cycle a paw is in the air
    const phi = gait.phase;
    const sig = clamp(gait.style.swing * gait.style.cadence, 0.25, 0.5);
    // each paw's swing (0 on the floor, 1 at the top of its step)
    const sw = (i: number) => {
      const u = gait.swing(i);
      return u > 0 ? bump(u) : 0;
    };
    const aFL = sw(0);
    const aFR = sw(1);
    const aHL = sw(2);
    const aHR = sw(3);
    // the hips: toward the standing hind leg, up over it, the pelvis rolled down toward the one in
    // the air; the spine swings from side to side, hips and shoulders a quarter of a cycle apart
    const walking = walk > 1e-4;
    const sway = walking ? -wb.sway * walk * Math.sin(TAU * (phi - sig / 2 + 0.25)) : 0;
    const yawH = walking ? -wb.yawHips * walk * Math.sin(TAU * (phi - sig + 0.25)) : 0;
    const yawC = walking ? -wb.yawChest * walk * Math.sin(TAU * (phi - sig)) : 0;
    const bobH = wb.bob * walk * (aHL + aHR - 0.45);
    const bobC = wb.chestBob * walk * (aFL + aFR - 0.45);
    const rollH = -wb.roll * walk * (aHL - aHR);
    const rollC = -0.5 * wb.roll * walk * (aFL - aFR);
    // the weight shift before the first step: off the fore paw that steps first, and back
    const sh = br.shift.x;
    const shiftX = -br.launchSide * 0.11 * sh;
    const shiftZ = -0.12 * sh;
    // the lean before getting up: forward over the front paws, the head dipping
    const lean = br.lean.x;
    // (pitch: + nose down; the chest's bob is a pitch of the loin, 0.7 cm long)
    const chestPitch = -(bobC / 0.7) / DEG;
    const dHipX = (sway + shiftX) * k;
    const dHipY = bobH * k;
    const dHipZ = shiftZ * k;
    inp.hipX = x[CH.hipX]! * k + dHipX;
    inp.hipY = x[CH.hipY]! * k + dHipY + br.lift.x;
    inp.hipZ = (x[CH.hipZ]! + 0.05 * lean) * k + dHipZ + br.leanEase.x;
    const set3 = (out: Deg3, ch: number, p: number, y: number, r: number) => {
      out[0] = x[ch]! + p;
      out[1] = x[ch + 1]! + y;
      out[2] = x[ch + 2]! + r;
    };
    set3(inp.s1, CH.s1, hp, yawH, rollH);
    set3(inp.s2, CH.s2, hp + chestPitch + 3 * lean, 0.3 * yawH, 0.3 * rollH);
    set3(inp.s3, CH.s3, hp * 0.9 + 4 * lean, yawC, rollC);
    set3(inp.neck, CH.neck, hp * 0.55 + 3 * lean, 0.35 * yawC, 0);
    set3(inp.head, CH.head, hp * 0.25 + 5 * lean, 0, 0);
    set3(inp.earL, CH.earL, 0, 0, 0);
    set3(inp.earR, CH.earR, 0, 0, 0);
    // The head is held steady: where the walk's motion of the body would carry the head is taken
    // up by the neck joint. (To first order: each part's small turn times the segment it turns, the
    // segments as they were in the last pose.)
    inp.neckShift.set(0, 0, 0);
    const kap = wb.steady * Math.max(walk, sh);
    if (kap > 1e-4) {
      const P = this.solver.pos;
      const d = this.hcA.set(dHipX, dHipY, dHipZ);
      const seg = this.hcB;
      // segment i runs from part i to part i + 1 and turns with part i; [pitch, yaw, roll] deltas
      const turns: Array<[number, number, number, number]> = this.turnScratch;
      turns[0]![0] = 0; turns[0]![1] = yawH; turns[0]![2] = rollH; turns[0]![3] = inp.s1[1];
      turns[1]![0] = chestPitch; turns[1]![1] = 0.3 * yawH; turns[1]![2] = 0.3 * rollH; turns[1]![3] = inp.s2[1];
      turns[2]![0] = 0; turns[2]![1] = yawC; turns[2]![2] = rollC; turns[2]![3] = inp.s3[1];
      turns[3]![0] = 0; turns[3]![1] = 0.35 * yawC; turns[3]![2] = 0; turns[3]![3] = inp.neck[1];
      for (let i = 0; i < 4; i++) {
        const [dp, dy, dr, yaw] = turns[i]!;
        seg.subVectors(P[i + 1]!, P[i]!);
        if (i === 2) seg.sub(this.lastNeckShift);
        const cy = Math.cos(yaw * DEG);
        const sy = Math.sin(yaw * DEG);
        const p = (i === 0 ? inp.s1[0] : i === 1 ? inp.s2[0] : i === 2 ? inp.s3[0] : inp.neck[0]) * DEG;
        // the rotation vector: pitch about the yawed x axis, yaw about y, roll about the part's own z
        const wx = dp * DEG * cy + dr * DEG * sy * Math.cos(p);
        const wy = dy * DEG - dr * DEG * Math.sin(p);
        const wz = -dp * DEG * sy + dr * DEG * cy * Math.cos(p);
        d.x += wy * seg.z - wz * seg.y;
        d.y += wz * seg.x - wx * seg.z;
        d.z += wx * seg.y - wy * seg.x;
      }
      inp.neckShift.set(-d.x * kap, -d.y * kap, -d.z * 0.6 * kap);
    }
    this.lastNeckShift.copy(inp.neckShift);
    // the tail's sway trails the rump's down its length (the rump: the hips' sway and swing)
    for (let i = 0; i < N; i++) {
      inp.tailP[i] = x[CH.tailP + i]!;
      inp.tailY[i] = x[CH.tailY + i]!;
    }
    if (walking) {
      const rx = -wb.sway * Math.cos(TAU * (sig / 2 - 0.25)) + 0.7 * wb.yawHips * DEG * Math.cos(TAU * (sig - 0.25));
      const ry = wb.sway * Math.sin(TAU * (sig / 2 - 0.25)) - 0.7 * wb.yawHips * DEG * Math.sin(TAU * (sig - 0.25));
      // the rump is furthest to the cat's left at this phase of the cycle
      const rumpPh = Math.atan2(ry, rx);
      for (let i = 0; i < N; i++) inp.tailY[i] = inp.tailY[i]! + wb.tail * walk * Math.sin(TAU * phi + rumpPh - 1.1 - 0.42 * i) * (0.35 + (0.65 * i) / N);
    }
    inp.tailSide = clamp(x[CH.tailSide]!, -1, 1);

    // Soft body: the whole cat squashes and stretches about its place on the floor, keeping its
    // volume (taller is thinner). The scale sits on the locator, outside everything else, and it is
    // the same in x and z, so it commutes with the heading: a paw target divided by it lands exactly
    // on its planted point, and nothing on the floor leaves the floor.
    // (none of it while it walks: the walk keeps its own shape)
    const e = 0.075 * Math.tanh(x[CH.squash]! / 0.075) * (1 - smoothstep(walk * 1.25));
    const sy = 1 + e;
    const sxz = 1 / Math.sqrt(sy);
    this.sy = sy;
    this.sxz = sxz;
    this.rootBone.scale.set(sxz, sy, sxz);
    const eh = 0.075 * Math.tanh(x[CH.headSq]! / 0.075);
    const hxz = 1 / Math.sqrt(1 + eh);
    this.headBone.scale.set(hxz, 1 + eh, hxz);

    // feet: stage targets to the cat frame
    const cs = Math.cos(b.heading);
    const sn = Math.sin(b.heading);
    // (the standard step height: a lower step simply rolls the paw less, and a paw coming down
    // from a hop eases flat as before)
    const stepHeight = 0.062 * this.H;
    for (let i = 0; i < 4; i++) {
      const t = gait.target[i]!;
      const dx = t.x - b.x;
      const dz = t.z - b.z;
      inp.feet[i]!.set((dx * cs - dz * sn) / sxz, t.y / sy, (dx * sn + dz * cs) / sxz);
      inp.pawYaw[i] = wrapAngle(gait.yaw[i]! - b.heading) / DEG;
      // a swinging paw rolls through: toes trail as it lifts, reach as it lands (only once it is clear of the floor)
      const u = gait.swing(i);
      const clear = smoothstep((t.y / stepHeight) * 1.5 - 0.3);
      inp.pawPitch[i] = x[CH.pawPitch + i]! + (i < 2 ? 22 : 26) * Math.sin(TAU * u) * clear * (1 - gait.carry) + 20 * gait.carry * clear;
    }
    // (a raised paw leaves the floor gently: its leg is straight there, and a straight leg that is
    // asked to bend at once flicks its elbow; past the pose it may overshoot a little)
    const raise = (w: number) => (w <= 0 ? 0 : w < 1 ? w * w * (2 - w) : 1 + 0.12 * Math.tanh((w - 1) / 0.12));
    const wl = raise(x[CH.waveL]!);
    const wr = raise(x[CH.waveR]!);
    // On its way up and down the paw swings out and forward, round its own shoulder instead of
    // past it; and it goes straight up from the floor and comes straight down onto it (sideways
    // only once it is clear), so a paw that is being put down never drags on the board.
    // (every piece joins the next with the same slope: a kink here would be a kink in the paw's speed)
    const bulge = (w: number) => (w <= 0 || w >= 1 ? 0 : 16 * w * w * (1 - w) * (1 - w));
    const side = (w: number) => (w <= 0 ? 0 : (w + 0.5 * bulge(w)) * smoothstep(w / 0.4));
    const fwd = (w: number, z: number) => (w <= 0 ? 0 : (z * w + 0.4 * bulge(w)) * smoothstep(w / 0.4));
    inp.feet[0]!.x += x[CH.waveX]! * side(wl) * k;
    inp.feet[0]!.y += x[CH.waveY]! * k * wl;
    inp.feet[0]!.z += fwd(wl, x[CH.waveZ]!) * k;
    inp.feet[1]!.x -= x[CH.waveX]! * side(wr) * k;
    inp.feet[1]!.y += x[CH.waveY]! * k * wr;
    inp.feet[1]!.z += fwd(wr, x[CH.waveZ]!) * k;
    inp.wave[0] = sat(wl);
    inp.wave[1] = sat(wr);
    // The shoulder blades: a shoulder rides up the chest while its paw stands under it, drops while
    // the paw swings, and follows the paw forward and back a little (the blade turning on the ribs).
    // (from where the paw is, so it is in step with the paw whatever the gait does)
    for (let i = 0; i < 2; i++) {
      const base = wb.scapBase * br.travel.x;
      if (!walking) {
        inp.armLift[i]!.set(0, base * k, 0);
        continue;
      }
      const dz = inp.feet[i]!.z / k - 1.0;
      const under = Math.exp(-1.5 * dz * dz);
      inp.armLift[i]!.set(0, (base + walk * (wb.scapUp * under - wb.scapDown * (i === 0 ? aFL : aFR))) * k, walk * wb.scapZ * Math.tanh(dz) * k);
    }
    // (a hind foot in the air stays laid back as it was: a hock that came up too would fold the leg
    // tight in the middle of the step, and a tightly folded leg turns fast)
    inp.foot[0] = x[CH.foot]! - 3 * bump(gait.swing(2));
    inp.foot[1] = x[CH.foot + 1]! - 3 * bump(gait.swing(3));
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
    // the drifting mote (stage coordinates; nothing while there is none)
    if (MOTE) {
      const idle = this.acting.idle;
      (h.uMote!.value as Vector4).set(idle.mx.x, idle.my.x, idle.mz.x, idle.moteOn ? MOTE_GAIN * idle.moteA : 0);
    }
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
    this.mood = mood;
    this.acting.setMood(mood);
  }

  currentAction(): Action {
    return this.brain.currentAction();
  }

  /**
   * "It heard something." Not part of the bench contract (the contract's members are unchanged):
   * an extra method a host may call when it has one, for example from a microphone:
   * `(cat as { hear?: (direction: number | null, strength: number) => void }).hear?.(direction, strength)`.
   *
   * `direction`: where the sound came from, as an angle in the stage (radians): 0 is from the
   * viewer's side, straight out of the glass (+z); positive is toward the viewer's right (+x), so
   * π/2 is the right wall, −π/2 the left wall and ±π the back panel. `null` when the host cannot
   * tell (one microphone): the cat then pricks the ear on its free side, as if the sound were out
   * in front of it. `strength`: 0 to 1; below about 0.45 one ear swivels, above it the eyes follow
   * a beat later, from 0.75 the head turns part of the way, and from 0.5 it stops grooming or
   * watching its tail to listen. Like `play`, it only sets a goal: everything moves in `update`.
   */
  hear(direction: number | null, strength: number): void {
    const br = this.brain;
    const yaw = direction === null || !Number.isFinite(direction) ? br.gestureSide * 25 : wrapAngle(direction - br.body.heading) / DEG;
    this.acting.hear(yaw, Number.isFinite(strength) ? strength : 0);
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
