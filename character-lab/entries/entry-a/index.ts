/**
 * entry-a: "Wisp", a ghost cat for the holographic shelf.
 *
 * One body SkinnedMesh (a smooth signed-distance surface, Lambert + Fresnel rim, slightly
 * translucent), one additive halo shell and one face shell (eye lenses, pupils, catchlights, nose),
 * all on one 23-bone skeleton: three draws. One PointLight inside the chest lets the glow pool on
 * the board. All motion is spring-driven (`motion.ts`); see SPEC.md for the design.
 */
import { Bone, Color, Euler, Group, Matrix4, MeshBasicMaterial, MeshLambertMaterial, PointLight, ShaderMaterial, Skeleton, SkinnedMesh, Vector3 } from "three";
import { LIGHT_CAPS, type Action, type CharacterInstance, type EntryContext, type Mood } from "../../src/api";
import { buildCat } from "./build";
import { DESIGN_HEIGHT, FLOOR_MARGIN_CM, LOOK, MOOD_GLOW, PALETTE } from "./design";
import { makeBodyMaterial, makeFaceMaterial, makeHaloMaterial, type BodyUniforms, type HaloUniforms } from "./materials";
import { CH, Motion, ROT_BONES } from "./motion";

const D2R = Math.PI / 180;
const MOODS: readonly Mood[] = ["calm", "curious", "playful", "sleepy", "wary"];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

class GhostCat implements CharacterInstance {
  readonly root: Group;
  readonly skeleton: Skeleton;
  private readonly body: SkinnedMesh;
  private readonly halo: SkinnedMesh;
  private readonly face: SkinnedMesh;
  private readonly bodyMaterial: MeshLambertMaterial;
  private readonly bodyUniforms: BodyUniforms;
  private readonly haloMaterial: ShaderMaterial;
  private readonly haloUniforms: HaloUniforms;
  private readonly faceMaterial: MeshBasicMaterial;
  private readonly light: PointLight;
  private readonly motion: Motion;
  private readonly unit: number;

  private readonly rotBones: Bone[];
  private readonly body1: Bone;
  private readonly body1Rest = new Vector3();
  /** Rest height of the PointLight (root space) and a scratch vector for its current position. */
  private readonly lightRestY: number;
  private readonly lightPos = new Vector3();
  private readonly lids: [Bone, Bone];
  private readonly pupils: [Bone, Bone];
  private readonly euler = new Euler(0, 0, 0, "YXZ");

  private readonly lookPoint = new Vector3();
  private readonly lookLocal = new Vector3();
  private readonly lookRef = new Vector3();
  private hasLook = false;

  // floor guard
  private readonly floorPos: Float32Array;
  private readonly floorIndex: Uint16Array;
  private readonly floorWeight: Float32Array;
  private readonly parentIndex: Int16Array;
  private readonly rootSpace: Matrix4[];
  private readonly tmpMatrix = new Matrix4();
  private readonly skinRowY: Float64Array;
  private readonly floorMargin: number;

  // mood colours
  private readonly moodRim: Color[];
  private readonly moodTint: Color[];
  private readonly baseHalo = new Color(PALETTE.halo);
  private readonly baseLight = new Color(PALETTE.light);
  private readonly calmRim = new Color(PALETTE.rim);

  constructor(ctx: EntryContext) {
    const built = buildCat(ctx.targetHeight);
    this.root = built.root;
    this.skeleton = built.skeleton;
    this.unit = built.unit;
    const bone = (name: string) => {
      const b = built.bones.get(name);
      if (!b) throw new Error(`missing bone ${name}`);
      return b;
    };

    const bodyMat = makeBodyMaterial();
    this.bodyMaterial = bodyMat.material;
    this.bodyUniforms = bodyMat.uniforms;
    const haloMat = makeHaloMaterial();
    this.haloMaterial = haloMat.material;
    this.haloUniforms = haloMat.uniforms;
    this.faceMaterial = makeFaceMaterial();

    this.body = new SkinnedMesh(built.body, this.bodyMaterial);
    this.body.name = "body";
    this.body.frustumCulled = false;
    this.body.renderOrder = 1;
    this.root.add(this.body);
    this.body.bind(this.skeleton);

    this.halo = new SkinnedMesh(built.halo, this.haloMaterial);
    this.halo.name = "halo-shell";
    this.halo.userData.shell = true;
    this.halo.frustumCulled = false;
    this.halo.renderOrder = 2;
    this.root.add(this.halo);
    this.halo.bind(this.skeleton, this.body.bindMatrix);

    this.face = new SkinnedMesh(built.face, this.faceMaterial);
    this.face.name = "face-shell";
    this.face.userData.shell = true;
    this.face.frustumCulled = false;
    this.root.add(this.face);
    this.face.bind(this.skeleton, this.body.bindMatrix);

    this.light = new PointLight(new Color(PALETTE.light), LOOK.lightIntensity, LOOK.lightRange, 2);
    this.light.name = "glow-light";
    this.light.position.set(LOOK.lightAt[0] * this.unit, LOOK.lightAt[1] * this.unit, LOOK.lightAt[2] * this.unit);
    bone("body_1").add(this.light);

    this.motion = new Motion(ctx.random);
    this.rotBones = ROT_BONES.map((n) => bone(n));
    this.body1 = bone("body_1");
    this.body1Rest.copy(this.body1.position);
    this.lightRestY = this.body1Rest.y + this.light.position.y;
    this.lids = [bone("lid_l"), bone("lid_r")];
    this.pupils = [bone("pupil_l"), bone("pupil_r")];

    // look reference: between the pupils, at rest
    const pl = new Vector3(), pr = new Vector3();
    this.root.updateMatrixWorld(true);
    this.pupils[0].getWorldPosition(pl);
    this.pupils[1].getWorldPosition(pr);
    this.lookRef.copy(pl).add(pr).multiplyScalar(0.5);

    // floor guard data
    this.floorPos = built.floor.positions;
    this.floorIndex = built.floor.index;
    this.floorWeight = built.floor.weight;
    const bones = this.skeleton.bones;
    this.parentIndex = new Int16Array(bones.map((b) => bones.indexOf(b.parent as Bone)));
    this.rootSpace = bones.map(() => new Matrix4());
    this.skinRowY = new Float64Array(bones.length * 4);
    this.floorMargin = FLOOR_MARGIN_CM * (ctx.targetHeight / DESIGN_HEIGHT);

    this.moodRim = MOODS.map((m) => new Color(MOOD_GLOW[m].rim));
    this.moodTint = MOODS.map((m) => new Color(MOOD_GLOW[m].tint[0], MOOD_GLOW[m].tint[1], MOOD_GLOW[m].tint[2]));
  }

  update(_timeSeconds: number, dt: number): void {
    if (!(dt > 0)) return;
    const step = Math.min(dt, 0.5);
    if (this.hasLook) {
      this.lookLocal.copy(this.lookPoint);
      this.root.worldToLocal(this.lookLocal);
      const dx = this.lookLocal.x - this.lookRef.x;
      const dy = this.lookLocal.y - this.lookRef.y;
      const dz = this.lookLocal.z - this.lookRef.z;
      const L = Math.hypot(dx, dy, dz) || 1;
      const horiz = Math.hypot(dx, dz);
      const back = smooth(-0.6, 0.15, dz / L);
      const overhead = smooth(0.05, 0.35, horiz / L);
      const yaw = Math.max(-70, Math.min(70, Math.atan2(dx, dz) / D2R)) * back * overhead;
      const pitch = Math.max(-35, Math.min(40, Math.atan2(dy, horiz) / D2R));
      this.motion.setLook(yaw, pitch, true);
    } else this.motion.setLook(0, 0, false);

    this.motion.step(step);
    this.apply();
    this.floorGuard();
    this.shade();
  }

  /** Channels → bones. */
  private apply(): void {
    const v = this.motion.bank.val;
    for (let i = 0; i < this.rotBones.length; i++) {
      this.euler.set(v[i * 3]! * D2R, v[i * 3 + 1]! * D2R, v[i * 3 + 2]! * D2R, "YXZ");
      this.rotBones[i]!.quaternion.setFromEuler(this.euler);
    }
    const u = this.unit;
    this.body1.position.set(this.body1Rest.x + v[CH.pos]! * u, this.body1Rest.y + v[CH.pos + 1]! * u, this.body1Rest.z + v[CH.pos + 2]! * u);
    for (let s = 0; s < 2; s++) {
      const lid = Math.max(0.05, v[s === 0 ? CH.lidL : CH.lidR]!);
      const dil = v[s === 0 ? CH.dilL : CH.dilR]!;
      // affine floor instead of a clamp: a clamp would kink the scale rate
      const keep = 0.06 + 0.94 * v[s === 0 ? CH.keepL : CH.keepR]!;
      this.lids[s]!.scale.set(1, lid, 1);
      this.pupils[s]!.scale.set(dil * keep, keep, 1);
    }
  }

  /** Lifts body_1 if any skinned body vertex would dip below the floor margin. */
  private floorGuard(): void {
    const bones = this.skeleton.bones;
    const inv = this.skeleton.boneInverses;
    const rs = this.rootSpace;
    const row = this.skinRowY;
    for (let i = 0; i < bones.length; i++) {
      const b = bones[i]!;
      b.updateMatrix();
      const p = this.parentIndex[i]!;
      if (p < 0) rs[i]!.copy(b.matrix);
      else rs[i]!.multiplyMatrices(rs[p]!, b.matrix);
      const e = this.tmpMatrix.multiplyMatrices(rs[i]!, inv[i]!).elements;
      row[i * 4] = e[1]!;
      row[i * 4 + 1] = e[5]!;
      row[i * 4 + 2] = e[9]!;
      row[i * 4 + 3] = e[13]!;
    }
    const P = this.floorPos, I = this.floorIndex, W = this.floorWeight;
    let minY = Infinity;
    const n = P.length / 3;
    for (let k = 0; k < n; k++) {
      const x = P[k * 3]!, y = P[k * 3 + 1]!, z = P[k * 3 + 2]!;
      let oy = 0;
      for (let q = 0; q < 4; q++) {
        const w = W[k * 4 + q]!;
        if (w === 0) continue;
        const o = I[k * 4 + q]! * 4;
        oy += w * (row[o]! * x + row[o + 1]! * y + row[o + 2]! * z + row[o + 3]!);
      }
      if (oy < minY) minY = oy;
    }
    if (minY < this.floorMargin) {
      this.body1.position.y += this.floorMargin - minY;
      this.body1.updateMatrix();
    }
  }

  /** Channels → materials and light. */
  private shade(): void {
    const v = this.motion.bank.val;
    const mw = this.motion.moodWeights();
    const rim = this.bodyUniforms.uRimColor.value.setRGB(0, 0, 0);
    const tint = this.bodyUniforms.uGlowTint.value.setRGB(0, 0, 0);
    let wsum = 0;
    for (let i = 0; i < MOODS.length; i++) {
      const w = mw[i]!;
      wsum += w;
      rim.r += this.moodRim[i]!.r * w;
      rim.g += this.moodRim[i]!.g * w;
      rim.b += this.moodRim[i]!.b * w;
      tint.r += this.moodTint[i]!.r * w;
      tint.g += this.moodTint[i]!.g * w;
      tint.b += this.moodTint[i]!.b * w;
    }
    if (wsum > 1e-6) {
      rim.multiplyScalar(1 / wsum);
      tint.multiplyScalar(1 / wsum);
    } else {
      rim.copy(this.calmRim);
      tint.setRGB(1, 1, 1);
    }
    const glow = v[CH.glow]!, fade = v[CH.fade]!;
    this.bodyUniforms.uGlowLevel.value = LOOK.glowLevel * glow;
    this.bodyUniforms.uRimLevel.value = LOOK.rimLevel * v[CH.rim]!;
    this.bodyUniforms.uFade.value = fade;
    this.haloUniforms.uStrength.value = LOOK.haloStrength * v[CH.halo]!;
    this.haloUniforms.uColor.value.copy(this.baseHalo).multiply(tint);
    this.faceMaterial.color.setScalar(LOOK.eyeBright * v[CH.eye]!);
    // when the body sinks (sleep, hide) the light nears the board; dim it by the inverse square so
    // the pool under the cat stays soft instead of becoming a hot spot
    const lp = this.lightPos.copy(this.light.position).applyQuaternion(this.body1.quaternion).add(this.body1.position);
    const near = Math.min(1, Math.max(0.15, (Math.max(0, lp.y) / this.lightRestY) ** 2));
    this.light.intensity = Math.min(LIGHT_CAPS.maxIntensity, LOOK.lightIntensity * glow * near);
    this.light.color.copy(this.baseLight).multiply(tint);
  }

  setLookTarget(worldPoint: Vector3 | null): void {
    if (worldPoint) {
      this.lookPoint.copy(worldPoint);
      this.hasLook = true;
    } else this.hasLook = false;
  }

  play(action: Action): void {
    this.motion.play(action);
  }

  setMood(mood: Mood): void {
    this.motion.setMood(mood);
  }

  currentAction(): Action {
    return this.motion.currentAction();
  }

  dispose(): void {
    this.body.geometry.dispose();
    this.halo.geometry.dispose();
    this.face.geometry.dispose();
    this.bodyMaterial.dispose();
    this.haloMaterial.dispose();
    this.faceMaterial.dispose();
    this.light.dispose();
    this.skeleton.dispose();
  }
}

export function createCat(ctx: EntryContext): CharacterInstance {
  return new GhostCat(ctx);
}
