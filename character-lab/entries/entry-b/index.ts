/**
 * entry-b: a glass-dark ghost cat with moon-gold eyes (see SPEC.md).
 *
 * Two draws: the body (one skinned surface, unlit shader with the face painted in) and the halo
 * (offset shells of the same field, additive back faces). One point light for the shelf board.
 * `play`, `setMood` and `setLookTarget` only set goals; `update` composes pose targets, runs them
 * through the spring bank, keeps the body above the board and writes bones and uniforms.
 */
import { Color, Matrix4, PointLight, SkinnedMesh, Vector2, Vector3, type Group, type ShaderMaterial, type Skeleton, type Vector4 } from "three";
import type { Action, CharacterInstance, EntryContext, Mood } from "../../src/api";
import { buildCat, type BuiltCat } from "./build";
import { EYE_H, EYE_TILT_DEG, EYE_W, EYE_X, EYE_Y, HEAD_C, HEAD_R, NOSE_H, NOSE_W, NOSE_Y } from "./design";
import { PALETTE, makeBodyMaterial, makeHaloMaterial } from "./materials";
import { AUX, BONE, BONE_COUNT, BONE_ORDER, CHANNELS, Mind, tuneBank } from "./motion";
import { SpringBank } from "./springs";

const DEG = Math.PI / 180;
/** Candela asked of the point light at rest and the most it ever asks (the bench caps at 6). */
const LIGHT_BASE = 5.2;
const LIGHT_MAX = 5.9;
/** Where the light sits: centimetres above the board and in front of the hips. */
const LIGHT_HEIGHT = 1.35;
const LIGHT_FORWARD = 1.15;
/** The body is kept at least this far above the board (centimetres). */
const FLOOR_MARGIN = 0.06;
const FLOOR_SHARPNESS = 14;
const HALO_GAIN = 0.34;
const HEART_GAIN = 0.3;
const EMBER_GAIN = 0.46;
const TINT_STRENGTH = 0.65;

class GhostCat implements CharacterInstance {
  readonly root: Group;
  readonly skeleton: Skeleton;
  private readonly built: BuiltCat;
  private readonly bodyMaterial: ShaderMaterial;
  private readonly haloMaterial: ShaderMaterial;
  private readonly light: PointLight;
  private readonly bank = new SpringBank(CHANNELS);
  private readonly mind: Mind;
  private readonly restLocal: Float64Array;
  private readonly fk: Matrix4[] = [];
  private readonly one = new Vector3(1, 1, 1);
  private readonly tmp = new Vector3();
  private readonly rimBase = new Color(PALETTE.rim);
  private readonly haloBase = new Color(PALETTE.haloInner);
  private readonly heartBase = new Color(PALETTE.heart);
  private readonly tints = [new Color(PALETTE.moodCurious), new Color(PALETTE.moodPlayful), new Color(PALETTE.moodSleepy), new Color(PALETTE.moodWary)];

  constructor(ctx: EntryContext) {
    const built = buildCat(ctx.targetHeight);
    this.built = built;
    this.root = built.root;
    this.skeleton = built.skeleton;
    BONE_ORDER.forEach((name, i) => {
      if (built.bones[i]?.name !== name) throw new Error(`bone order: expected ${name} at ${i}`);
    });
    const k = built.scale;

    const headC = built.place(HEAD_C);
    const ex = EYE_X / HEAD_R[0];
    const ey = EYE_Y / HEAD_R[1];
    const eyeDir = new Vector3(ex, ey, Math.sqrt(1 - ex * ex - ey * ey));
    // One unit along the eye's sideways tangent, in centimetres on the skull.
    const across = Math.hypot(HEAD_R[0] * eyeDir.z, HEAD_R[2] * eyeDir.x);
    this.bodyMaterial = makeBodyMaterial({
      headC: new Vector3(headC[0], headC[1], headC[2]),
      headR: new Vector3(HEAD_R[0] * k, HEAD_R[1] * k, HEAD_R[2] * k),
      eyeDir,
      eyeSize: new Vector2(EYE_W / 2 / across, EYE_H / 2 / HEAD_R[1]),
      eyeTilt: EYE_TILT_DEG * DEG,
      nose: new Vector3(NOSE_Y / HEAD_R[1], NOSE_W / 2 / HEAD_R[0], NOSE_H / 2 / HEAD_R[1]),
      heartBind: new Vector3(...built.place([0, 2.5, 0.2])),
      heartBone: BONE.body2,
      heartSize: 0.55 * k,
    });
    this.haloMaterial = makeHaloMaterial();

    const body = new SkinnedMesh(built.bodyGeometry, this.bodyMaterial);
    body.name = "body";
    body.frustumCulled = false;
    this.root.add(body);
    body.bind(this.skeleton);
    const halo = new SkinnedMesh(built.haloGeometry, this.haloMaterial);
    halo.name = "halo";
    halo.userData.shell = true;
    halo.frustumCulled = false;
    halo.renderOrder = 1;
    this.root.add(halo);
    halo.bind(this.skeleton, body.bindMatrix);

    // The glow that falls on the shelf: low in front of the belly. It follows the hips sideways but
    // keeps its height, so the pool does not burn out when the cat settles onto the board.
    this.light = new PointLight(new Color(PALETTE.light), LIGHT_BASE, 14, 2);
    this.light.name = "shelf-glow";
    built.bones[BONE.root]!.add(this.light);
    this.placeLight();

    this.restLocal = new Float64Array(BONE_COUNT * 3);
    built.bones.forEach((bone, i) => {
      bone.rotation.order = "YXZ";
      this.restLocal.set([bone.position.x, bone.position.y, bone.position.z], i * 3);
      this.fk.push(new Matrix4());
    });

    tuneBank(this.bank);
    this.mind = new Mind(ctx.random, headC[0], headC[1], headC[2]);
    // Face and glow channels start at their idle values; bone channels start at the bind pose.
    this.mind.compose(this.bank, 0);
    const targets = Float64Array.from(this.bank.target);
    this.bank.target.fill(0, 0, BONE_COUNT * 6);
    this.bank.snap();
    this.bank.target.set(targets);
    this.writeUniforms();
  }

  update(_timeSeconds: number, dtSeconds: number): void {
    if (!(dtSeconds > 0)) return;
    const dt = Math.min(dtSeconds, 0.5);
    this.mind.compose(this.bank, dt);
    this.bank.step(dt);
    this.writeBones();
    this.writeUniforms();
  }

  private writeBones(): void {
    const { bones, parent, proxies, scale } = this.built;
    const x = this.bank.x;
    const rest = this.restLocal;
    for (let i = 1; i < BONE_COUNT; i++) {
      const bone = bones[i]!;
      const o = i * 6;
      bone.rotation.set(x[o]! * DEG, x[o + 1]! * DEG, x[o + 2]! * DEG);
      bone.position.set(rest[i * 3]! + x[o + 3]! * scale, rest[i * 3 + 1]! + x[o + 4]! * scale, rest[i * 3 + 2]! + x[o + 5]! * scale);
    }

    // Forward kinematics in root space, then the lowest point of every primitive.
    const fk = this.fk;
    fk[0]!.identity();
    for (let i = 1; i < BONE_COUNT; i++) {
      const bone = bones[i]!;
      fk[i]!.compose(bone.position, bone.quaternion, this.one).premultiply(fk[parent[i]!]!);
    }
    let sum = 0;
    for (let i = 0; i < proxies.length; i++) {
      const pr = proxies[i]!;
      const e = fk[pr.bone]!.elements;
      const cy = e[1]! * pr.x + e[5]! * pr.y + e[9]! * pr.z + e[13]!;
      const ax = e[1]! * pr.rx, ay = e[5]! * pr.ry, az = e[9]! * pr.rz;
      const low = cy - Math.sqrt(ax * ax + ay * ay + az * az);
      sum += Math.exp(Math.min(40, FLOOR_SHARPNESS * (FLOOR_MARGIN - low)));
    }
    // A smooth, conservative lift: never less than the deepest penetration.
    const lift = Math.log(1 + sum) / FLOOR_SHARPNESS;
    bones[BONE.body1]!.position.y += lift;
    this.placeLight();
  }

  private placeLight(): void {
    const hips = this.built.bones[BONE.body1]!.position;
    const k = this.built.scale;
    this.light.position.set(hips.x, LIGHT_HEIGHT * k, hips.z + LIGHT_FORWARD * k);
  }

  private writeUniforms(): void {
    const x = this.bank.x;
    const u = this.bodyMaterial.uniforms;
    const h = this.haloMaterial.uniforms;
    (u.uGaze!.value as Vector2).set(x[AUX.gazeX]!, x[AUX.gazeY]!);
    (u.uLids!.value as Vector4).set(x[AUX.lidU]!, x[AUX.lidL]!, x[AUX.slant]!, x[AUX.lineCurve]!);
    const pw = Math.max(0.03, x[AUX.pupilW]!);
    (u.uPupil!.value as Vector2).set(pw, 0.27 + 0.22 * pw);
    u.uEyeGlow!.value = Math.max(0, x[AUX.eyeGlow]!);
    u.uGlow!.value = Math.max(0, x[AUX.bodyGlow]!);
    u.uRimPower!.value = Math.max(1, x[AUX.rimPower]!);
    u.uEmberGain!.value = EMBER_GAIN * Math.max(0, x[AUX.ember]!);
    u.uHeartGain!.value = HEART_GAIN * Math.max(0, x[AUX.heart]!);
    h.uGain!.value = HALO_GAIN * Math.max(0, x[AUX.haloGlow]!);
    this.light.intensity = Math.min(LIGHT_MAX, LIGHT_BASE * Math.max(0, x[AUX.light]!));

    const rim = (u.uRim!.value as Color).copy(this.rimBase);
    const inner = (h.uInner!.value as Color).copy(this.haloBase);
    const heart = (u.uHeartCol!.value as Color).copy(this.heartBase);
    for (let i = 0; i < 4; i++) {
      const w = Math.min(1, Math.max(0, x[AUX.tintCurious + i]!)) * TINT_STRENGTH;
      if (w <= 0) continue;
      rim.lerp(this.tints[i]!, w);
      inner.lerp(this.tints[i]!, w * 0.8);
      heart.lerp(this.tints[i]!, w * 0.6);
    }
  }

  setLookTarget(worldPoint: Vector3 | null): void {
    if (worldPoint === null) {
      this.mind.setLook(0, 0, 0, false);
      return;
    }
    this.root.updateWorldMatrix(true, false);
    const p = this.root.worldToLocal(this.tmp.copy(worldPoint));
    this.mind.setLook(p.x, p.y, p.z, true);
  }

  play(action: Action): void {
    this.mind.play(action);
  }

  setMood(mood: Mood): void {
    this.mind.setMood(mood);
  }

  currentAction(): Action {
    return this.mind.current();
  }

  dispose(): void {
    this.built.bodyGeometry.dispose();
    this.built.haloGeometry.dispose();
    this.bodyMaterial.dispose();
    this.haloMaterial.dispose();
    this.light.dispose();
  }
}

export function createCat(ctx: EntryContext): CharacterInstance {
  return new GhostCat(ctx);
}
