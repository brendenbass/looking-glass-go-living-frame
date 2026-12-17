/**
 * Bench test fixture, not an entry: the bench's OLD contract 2 example, copied unchanged (only
 * the import path differs), so the tests prove a contract 2 entry is still checked by the contract 2
 * rules and passes them.
 *
 * `_example`: the bench's deliberately crude reference entry, a glowing blob with two ears and a
 * tail. It shows the mechanics the contract asks for (one merged rigidly skinned body, one additive
 * glow shell on the same skeleton, an emissive face drawn on a canvas, one capped PointLight,
 * spring-driven poses) and nothing more. It is NOT a design reference.
 */
import {
  AdditiveBlending,
  BackSide,
  Bone,
  BufferGeometry,
  Group,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PointLight,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from "three";
import type { Action, CharacterInstance, EntryContext, Mood } from "../../../src/api";
import { Face } from "./face";
import { HALFLIFE, ONE_SHOT, degToQuat, springQuat, springVec, targetPose } from "./motion";
import { buildRig } from "./rig";

interface BoneState {
  bone: Bone;
  velocity: Vector3;
  goal: Quaternion;
  halflife: number;
}

const LIGHT_INTENSITY = 3.2;

class ExampleCat implements CharacterInstance {
  readonly root: Group;
  readonly skeleton: Skeleton;
  private readonly body: SkinnedMesh;
  private readonly bodyMaterial: MeshLambertMaterial;
  private readonly glowMaterial: MeshBasicMaterial;
  private readonly haloGeometry: BufferGeometry;
  private readonly light: PointLight;
  private readonly face: Face;
  private readonly states: BoneState[] = [];
  private readonly body1: Bone;
  private readonly bodyRest = new Vector3();
  private readonly bodyVelocity = new Vector3();
  private readonly bodyGoal = new Vector3();
  private readonly headRest = new Vector3();
  private readonly lookTarget = new Vector3();
  private readonly scale: number;
  private hasLook = false;
  private posture: "idle" | "curl_sleep" | "hide" = "idle";
  private gesture: Action | null = null;
  private gestureTime = 0;
  private mood: Mood = "calm";
  private clock = 0;
  private glow = 1;
  private glowVelocity = 0;
  private nextBlink: number;
  private blinkUntil = -1;
  private nextFlick: number;
  private flickUntil = -1;
  private nextCurl: number;
  private curlUntil = -1;

  constructor(private readonly ctx: EntryContext) {
    const h = ctx.targetHeight;
    this.scale = h / 7;
    const rig = buildRig(h);
    this.root = rig.root;
    this.skeleton = rig.skeleton;

    this.face = new Face(ctx);
    this.bodyMaterial = new MeshLambertMaterial({
      vertexColors: true,
      emissive: 0xffffff,
      emissiveMap: this.face.texture,
    });
    this.body = new SkinnedMesh(rig.geometry, this.bodyMaterial);
    this.body.name = "body";
    this.body.frustumCulled = false;
    this.root.add(this.body);
    this.body.bind(this.skeleton);

    // Additive halo: a few larger spheres around body and head, back faces only, so it shows as a
    // soft rim around the silhouette and is hidden where the body is in front of it.
    this.glowMaterial = new MeshBasicMaterial({
      color: 0x6fd8f0,
      transparent: true,
      opacity: 0.22,
      blending: AdditiveBlending,
      depthWrite: false,
      side: BackSide,
    });
    this.haloGeometry = rig.haloGeometry;
    const glow = new SkinnedMesh(rig.haloGeometry, this.glowMaterial);
    glow.name = "glow-halo";
    glow.userData.shell = true;
    glow.frustumCulled = false;
    this.root.add(glow);
    glow.bind(this.skeleton, this.body.bindMatrix);

    const body1 = rig.bones.get("body_1");
    const head = rig.bones.get("head");
    if (!body1 || !head) throw new Error("rig is missing body_1 or head");
    this.body1 = body1;
    this.bodyRest.copy(body1.position);
    head.getWorldPosition(this.headRest);

    this.light = new PointLight(0x8fe6ff, LIGHT_INTENSITY, 12, 2);
    this.light.name = "glow-light";
    this.light.position.set(0, 0, 0.8 * this.scale);
    body1.add(this.light);

    for (const bone of this.skeleton.bones) {
      this.states.push({ bone, velocity: new Vector3(), goal: new Quaternion(), halflife: HALFLIFE[bone.name] ?? 0.12 });
    }
    this.nextBlink = 2 + 4 * ctx.random();
    this.nextFlick = 3 + 5 * ctx.random();
    this.nextCurl = 4 + 6 * ctx.random();
    this.face.draw({ mood: this.mood, eyesClosed: false, wide: false, lookX: 0 });
  }

  update(_timeSeconds: number, dt: number): void {
    this.clock += dt;
    const c = this.clock;
    const random = this.ctx.random;
    if (this.gesture) {
      this.gestureTime += dt;
      if (this.gestureTime >= (ONE_SHOT[this.gesture] ?? 0)) this.gesture = null;
    }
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

    let look: { yaw: number; pitch: number } | null = null;
    if (this.hasLook) {
      const local = this.root.worldToLocal(this.lookTarget.clone()).sub(this.headRest);
      const yaw = (Math.atan2(local.x, local.z) * 180) / Math.PI;
      const pitch = (-Math.atan2(local.y, Math.hypot(local.x, local.z)) * 180) / Math.PI;
      look = { yaw: Math.max(-50, Math.min(50, yaw)), pitch: Math.max(-25, Math.min(25, pitch)) };
    }

    const pose = targetPose({
      posture: this.posture,
      gesture: this.gesture,
      gestureTime: this.gestureTime,
      mood: this.mood,
      clock: c,
      look,
      earFlick: c < this.flickUntil ? 1 : 0,
      tailCurl: c < this.curlUntil ? 1 : 0,
    });

    const cautious = this.gesture === "peek";
    for (const s of this.states) {
      degToQuat(pose.rot[s.bone.name] ?? [0, 0, 0], s.goal);
      springQuat(s.bone.quaternion, s.velocity, s.goal, cautious ? s.halflife * 2 : s.halflife, dt);
    }
    const k = this.scale;
    this.bodyGoal.set(pose.body[0] * k, pose.body[1] * k, pose.body[2] * k).add(this.bodyRest);
    springVec(this.body1.position, this.bodyVelocity, this.bodyGoal, cautious ? 0.4 : 0.15, dt);

    // Glow follows its goal through a 1D spring too (no flicker on mood or action changes).
    const y = (4 * Math.LN2) / 0.3 / 2;
    const j0 = this.glow - pose.glow;
    const j1 = this.glowVelocity + j0 * y;
    const e = Math.exp(-y * dt);
    this.glow = e * (j0 + j1 * dt) + pose.glow;
    this.glowVelocity = e * (this.glowVelocity - j1 * y * dt);
    this.bodyMaterial.emissiveIntensity = 0.9 * this.glow;
    this.glowMaterial.opacity = 0.22 * this.glow;
    this.light.intensity = LIGHT_INTENSITY * this.glow;

    this.face.draw({
      mood: this.mood,
      eyesClosed: this.posture === "curl_sleep" || c < this.blinkUntil || (this.gesture === "acknowledge" && this.gestureTime > 0.3 && this.gestureTime < 0.7),
      wide: this.gesture === "startle" || this.gesture === "peek",
      lookX: look ? Math.round(look.yaw / 25) * 2 : 0,
    });
  }

  setLookTarget(worldPoint: Vector3 | null): void {
    this.hasLook = worldPoint !== null;
    if (worldPoint) this.lookTarget.copy(worldPoint);
  }

  play(action: Action): void {
    if (action === "idle" || action === "curl_sleep" || action === "hide") {
      this.posture = action;
      this.gesture = null;
      return;
    }
    if (action === "wake" || action === "peek" || this.posture === "curl_sleep") this.posture = "idle";
    this.gesture = action;
    this.gestureTime = 0;
  }

  setMood(mood: Mood): void {
    this.mood = mood;
  }

  currentAction(): Action {
    return this.gesture ?? this.posture;
  }

  dispose(): void {
    this.body.geometry.dispose();
    this.haloGeometry.dispose();
    this.bodyMaterial.dispose();
    this.glowMaterial.dispose();
    this.face.texture.dispose();
    this.light.dispose();
  }
}

export function createCat(ctx: EntryContext): CharacterInstance {
  return new ExampleCat(ctx);
}
