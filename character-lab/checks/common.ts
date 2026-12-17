/**
 * Helpers shared by the contract 3 checks (`run3.ts`) and the contract 2 checks (`run2.ts`).
 */
import { BufferGeometry, Group, Material, Matrix4, Object3D, Skeleton, SkinnedMesh, Texture, Vector3, type Bone } from "three";
import type { CharacterFactory, CharacterInstance } from "../src/api";
import { makeEntryContext, type ContextLog, type ContextOptions } from "../src/context";
import { listRenderables, type Resources } from "../src/inspect";
import { SEED } from "../src/protocol";
import { createStubCanvas } from "./canvas-stub";
import type { CheckResult, Status } from "./report";
import type { FuzzEvent } from "./sequence";

export const DEG = Math.PI / 180;

export class Results {
  readonly checks: CheckResult[] = [];
  add(id: string, group: string, label: string, status: Status, value: string, detail?: unknown): void {
    this.checks.push({ id, group, label, status, value, detail });
  }
  bool(id: string, group: string, label: string, ok: boolean, value: string, detail?: unknown): void {
    this.add(id, group, label, ok ? "pass" : "fail", value, detail);
  }
  skip(id: string, group: string, label: string, why: string): void {
    this.add(id, group, label, "fail", `not run: ${why}`);
  }
}

export const f2 = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : String(v));
export const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

/** Ids from three's global counters: how many objects of each kind exist so far. */
export function resourceCounters(): { geometry: number; material: number; texture: number; object: number } {
  return {
    geometry: new BufferGeometry().id,
    material: (new Material() as unknown as { id: number }).id,
    texture: new Texture().id,
    object: new Object3D().id,
  };
}

export interface Built {
  instance: CharacterInstance;
  holder: Group;
  log: ContextLog;
  ms: number;
  created: { geometry: number; material: number; texture: number; object: number };
}

export function build(factory: CharacterFactory, seed = SEED, options: ContextOptions = {}): Built {
  const log: ContextLog = { canvases: 0, canvasPixels: 0 };
  const ctx = makeEntryContext(seed, createStubCanvas, log, options);
  const before = resourceCounters();
  const t0 = performance.now();
  const instance = factory(ctx);
  const ms = performance.now() - t0;
  const after = resourceCounters();
  const holder = new Group();
  holder.name = "bench-holder";
  if (instance && instance.root instanceof Object3D) holder.add(instance.root);
  holder.updateMatrixWorld(true);
  return {
    instance,
    holder,
    log,
    ms,
    created: {
      geometry: after.geometry - before.geometry - 1,
      material: after.material - before.material - 1,
      texture: after.texture - before.texture - 1,
      object: after.object - before.object - 1,
    },
  };
}

export class Driver {
  t = 0;
  updateMs = 0;
  updates = 0;
  readonly look = new Vector3();
  constructor(readonly instance: CharacterInstance, readonly holder: Object3D, readonly height: number) {}
  step(dt: number): void {
    this.t += dt;
    const t0 = performance.now();
    this.instance.update(this.t, dt);
    this.updateMs += performance.now() - t0;
    this.updates++;
    this.holder.updateMatrixWorld(true);
  }
  apply(e: FuzzEvent): void {
    if (e.kind === "play") this.instance.play(e.action);
    else if (e.kind === "mood") this.instance.setMood(e.mood);
    else if (e.point) {
      this.look.set(e.point[0], e.point[1], e.point[2]).multiplyScalar(this.height);
      this.instance.setLookTarget(this.look);
    } else this.instance.setLookTarget(null);
  }
}

export function bodyOf(root: Object3D): SkinnedMesh | null {
  const rs = listRenderables(root).filter((r) => !r.shell && r.kind === "skinned");
  return (rs[0]?.object as SkinnedMesh | undefined) ?? null;
}

export function boneByName(skeleton: Skeleton, name: string): Bone | undefined {
  return skeleton.bones.find((b) => b.name === name);
}

export function chainLength(skeleton: Skeleton, prefix: string): number {
  let n = 0;
  while (boneByName(skeleton, `${prefix}${n + 1}`)) n++;
  return n;
}

export function isDescendant(node: Object3D, ancestor: Object3D): boolean {
  let p = node.parent;
  while (p) {
    if (p === ancestor) return true;
    p = p.parent;
  }
  return false;
}

export function attributesFinite(g: BufferGeometry): string | null {
  for (const [name, attr] of Object.entries(g.attributes)) {
    const arr = (attr as { array: ArrayLike<number> }).array;
    for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i]!)) return `${name}[${i}]`;
  }
  return null;
}

/** Rest (bind) world matrix of each bone, from `boneInverses`. */
export function restMatrices(skeleton: Skeleton): Matrix4[] {
  return skeleton.bones.map((_, i) => {
    const inv = skeleton.boneInverses[i];
    return inv ? inv.clone().invert() : new Matrix4();
  });
}

export function resourcesOverlap(a: Resources, b: Resources): number {
  let n = 0;
  for (const g of a.geometries) if (b.geometries.has(g)) n++;
  for (const m of a.materials) if (b.materials.has(m)) n++;
  for (const t of a.textures) if (b.textures.has(t)) n++;
  return n;
}

export function restPosition(skeleton: Skeleton, bone: Bone | undefined): Vector3 | null {
  if (!bone) return null;
  const inv = skeleton.boneInverses[skeleton.bones.indexOf(bone)];
  return inv ? new Vector3().setFromMatrixPosition(inv.clone().invert()) : null;
}

