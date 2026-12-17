/**
 * A cast: one entry's cat inside a bench-owned holder (translated only), with a contact shadow.
 * Used identically by the live viewer and by every capture, so the same code path drives every
 * entry. After every step the cat's light is clamped to `LIGHT_CAPS`.
 *
 * Contract 3 cats get the stage in their context and their shadow follows the `root` bone (the
 * locator), hides while the cat draws nothing, and is clipped at the side walls like the cat.
 * Contract 2 cats behave exactly as before (the shadow follows `body_1`).
 */
import { Bone, Group, Mesh, MeshBasicMaterial, Plane, Vector3, type Object3D } from "three";
import { ACTIONS, STAGE_CM, TARGET_HEIGHT_CM, entryContractVersion, type Action, type CharacterInstance, type EntryModule, type Mood } from "../api";
import { makeEntryContext } from "../context";
import { listRenderables } from "../inspect";
import { clampEntryLights } from "../light-caps";
import { SEED, framingFor, type Framing } from "../protocol";
import type { Stage } from "./stage";

function browserCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

const _v = new Vector3();

export class Cast {
  readonly group = new Group();
  readonly instance: CharacterInstance;
  readonly holder = new Group();
  readonly shadow: Mesh;
  readonly anchor: Bone | null;
  /** The contract the entry declares (2 or 3). */
  readonly contract: number;
  readonly framing: Framing;
  time = 0;
  private shadowAllowed = true;
  private readonly drawables: Object3D[];
  private readonly shadowPlanes: Plane[] = [];

  constructor(readonly entryId: string, mod: EntryModule, stage: Stage) {
    this.group.name = `cast-${entryId}`;
    if (typeof mod.createCat !== "function") throw new Error(`${entryId} does not export createCat`);
    this.contract = entryContractVersion(mod);
    this.framing = framingFor(this.contract);
    this.instance = mod.createCat(makeEntryContext(SEED, browserCanvas, undefined, { targetHeight: TARGET_HEIGHT_CM, stage: STAGE_CM }));
    this.holder.name = "holder";
    this.holder.add(this.instance.root);
    this.shadow = stage.makeShadow();
    this.group.add(this.holder, this.shadow);
    const bones = this.instance.skeleton.bones;
    this.anchor = ((this.contract >= 3 ? bones.find((b) => b.name === "root") : bones.find((b) => b.name === "body_1")) as Bone | undefined) ?? null;
    this.drawables = listRenderables(this.instance.root).filter((r) => r.object.userData?.wallEffect !== true).map((r) => r.object);
    if (this.contract >= 3) {
      const w = STAGE_CM.width / 2;
      this.shadowPlanes.push(new Plane(new Vector3(1, 0, 0), w), new Plane(new Vector3(-1, 0, 0), w));
      (this.shadow.material as MeshBasicMaterial).clippingPlanes = this.shadowPlanes;
    }
    clampEntryLights(this.instance.root);
    this.group.updateMatrixWorld(true);
    this.syncShadow();
  }

  /** One fixed step. */
  step(dt: number): void {
    this.time += dt;
    this.instance.update(this.time, dt);
    clampEntryLights(this.instance.root);
    this.group.updateMatrixWorld(true);
    this.syncShadow();
  }

  /**
   * Puts the cat in its rest pose without calling update: for a contract 2 cat the bind pose (as
   * before); a contract 3 cat rests as built (sitting at home), which is what a fresh cast shows.
   */
  restPose(): void {
    if (this.contract < 3) this.instance.skeleton.pose();
    this.group.updateMatrixWorld(true);
    this.syncShadow();
  }

  /** True while any part of the cat is drawn (a contract 3 cat that is away draws nothing). */
  drawsSomething(): boolean {
    return this.drawables.some((o) => {
      let p: Object3D | null = o;
      while (p) {
        if (!p.visible) return false;
        if (p === this.instance.root) return true;
        p = p.parent;
      }
      return true;
    });
  }

  syncShadow(): void {
    if (this.anchor) {
      this.anchor.getWorldPosition(_v);
      this.shadow.position.x = _v.x;
      this.shadow.position.z = _v.z;
    }
    const present = this.contract < 3 || this.drawsSomething();
    this.shadow.visible = this.shadowAllowed && present && this.shadow.userData.stageVisible === true;
  }

  /** Hide the contact shadow (alpha renders) or let the lighting preset decide. */
  setShadowAllowed(allowed: boolean): void {
    this.shadowAllowed = allowed;
    this.syncShadow();
  }

  /** Plays an action; a contract 2 cat ignores the contract 3 actions it does not know. */
  play(action: Action): boolean {
    if (this.contract < 3 && ACTION_INDEX[action] >= 12) return false;
    this.instance.play(action);
    return true;
  }

  setMood(mood: Mood): void {
    this.instance.setMood(mood);
  }

  setLookTarget(point: Vector3 | null): void {
    this.instance.setLookTarget(point);
  }

  dispose(): void {
    this.instance.dispose();
    this.holder.remove(this.instance.root);
    (this.shadow.material as Mesh["material"] & { dispose(): void }).dispose();
    this.group.removeFromParent();
  }
}

const ACTION_INDEX = Object.fromEntries(ACTIONS.map((a, i) => [a, i])) as Record<Action, number>;
