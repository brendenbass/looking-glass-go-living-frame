/**
 * Static inspection of a character's `root` subtree, shared by the checks (Node) and the viewer's
 * stats panel (browser). Draw calls and triangles are counted the way three r184's
 * `WebGLRenderer` issues them (`projectObject` and `renderObject` in WebGLRenderer.js): one draw per
 * object, or one per geometry group whose material exists and is visible when the material is an
 * array; a transparent `DoubleSide` material without `forceSinglePass` is drawn twice.
 */
import {
  AdditiveBlending,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  MultiplyBlending,
  NoBlending,
  NormalBlending,
  SubtractiveBlending,
  Material,
  Mesh,
  Object3D,
  ShaderMaterial,
  Skeleton,
  SkinnedMesh,
  Texture,
} from "three";

export type RenderableKind = "skinned" | "mesh" | "line" | "points" | "sprite" | "other";

export interface RenderableInfo {
  object: Object3D;
  kind: RenderableKind;
  /** Marked `userData.shell = true` (a glow or outline shell). */
  shell: boolean;
  draws: number;
  triangles: number;
  vertices: number;
}

interface MaybeRenderable extends Object3D {
  isMesh?: boolean;
  isSkinnedMesh?: boolean;
  isLine?: boolean;
  isPoints?: boolean;
  isSprite?: boolean;
  isBatchedMesh?: boolean;
  isInstancedMesh?: boolean;
  geometry?: BufferGeometry;
  material?: Material | Material[];
}

export function renderableKind(object: Object3D): RenderableKind | null {
  const o = object as MaybeRenderable;
  if (o.isSkinnedMesh) return "skinned";
  if (o.isMesh) return "mesh";
  if (o.isLine) return "line";
  if (o.isPoints) return "points";
  if (o.isSprite) return "sprite";
  if (o.geometry !== undefined && o.material !== undefined) return "other";
  return null;
}

function materialPasses(material: Material): number {
  if (!material.visible) return 0;
  return material.transparent && material.side === DoubleSide && !material.forceSinglePass ? 2 : 1;
}

function rangeCount(geometry: BufferGeometry, start: number, count: number): number {
  const total = geometry.index ? geometry.index.count : (geometry.getAttribute("position")?.count ?? 0);
  const drawStart = Math.max(start, geometry.drawRange.start, 0);
  const drawEnd = Math.min(start + count, geometry.drawRange.start + geometry.drawRange.count, total);
  return Math.max(0, drawEnd - drawStart);
}

/** Draws and triangles one object adds to a frame (one view). */
export function drawsAndTriangles(object: Object3D): { draws: number; triangles: number } {
  const o = object as MaybeRenderable;
  const kind = renderableKind(object);
  if (kind === null || o.material === undefined) return { draws: 0, triangles: 0 };
  if (kind === "sprite") {
    const passes = materialPasses(o.material as Material);
    return { draws: passes, triangles: 2 * passes };
  }
  const geometry = o.geometry;
  if (!geometry) return { draws: 0, triangles: 0 };
  const isTriangles = kind === "skinned" || kind === "mesh";
  const perVertexCount = (m: Material, n: number) =>
    isTriangles && !(m as Material & { wireframe?: boolean }).wireframe ? Math.floor(n / 3) : 0;
  let draws = 0;
  let triangles = 0;
  if (Array.isArray(o.material)) {
    for (const group of geometry.groups) {
      const m = o.material[group.materialIndex ?? 0];
      if (!m) continue;
      const passes = materialPasses(m);
      draws += passes;
      triangles += passes * perVertexCount(m, rangeCount(geometry, group.start, group.count));
    }
  } else {
    const m = o.material;
    const passes = materialPasses(m);
    draws += passes;
    triangles += passes * perVertexCount(m, rangeCount(geometry, 0, Infinity));
  }
  return { draws, triangles };
}

export function listRenderables(root: Object3D): RenderableInfo[] {
  const out: RenderableInfo[] = [];
  root.traverse((object) => {
    const kind = renderableKind(object);
    if (kind === null) return;
    const { draws, triangles } = drawsAndTriangles(object);
    const geometry = (object as MaybeRenderable).geometry;
    out.push({
      object,
      kind,
      shell: object.userData?.shell === true,
      draws,
      triangles,
      vertices: geometry?.getAttribute("position")?.count ?? 0,
    });
  });
  return out;
}

export function materialsOf(object: Object3D): Material[] {
  const m = (object as MaybeRenderable).material;
  if (m === undefined) return [];
  return Array.isArray(m) ? m.filter((x): x is Material => !!x) : [m];
}

/** Textures a material references: texture-valued properties and shader uniforms. */
export function texturesOfMaterial(material: Material): Texture[] {
  const found = new Set<Texture>();
  const consider = (value: unknown) => {
    if (value && typeof value === "object" && (value as Texture).isTexture === true) {
      found.add(value as Texture);
    }
  };
  for (const key of Object.keys(material)) {
    consider((material as unknown as Record<string, unknown>)[key]);
  }
  const uniforms = (material as ShaderMaterial).uniforms;
  if (uniforms && typeof uniforms === "object") {
    for (const u of Object.values(uniforms)) {
      const v = (u as { value?: unknown } | undefined)?.value;
      if (Array.isArray(v)) v.forEach(consider);
      else consider(v);
    }
  }
  return [...found];
}

export interface Resources {
  geometries: Set<BufferGeometry>;
  materials: Set<Material>;
  textures: Set<Texture>;
}

/**
 * Geometries, materials and textures the cat owns. A `Sprite`'s geometry is left out: three.js
 * gives every sprite the same internal quad, which no entry creates or may dispose.
 */
export function collectResources(root: Object3D): Resources {
  const res: Resources = { geometries: new Set(), materials: new Set(), textures: new Set() };
  root.traverse((object) => {
    const geometry = (object as MaybeRenderable).geometry;
    if (geometry && (geometry as BufferGeometry).isBufferGeometry && !(object as MaybeRenderable).isSprite) res.geometries.add(geometry);
    for (const m of materialsOf(object)) {
      res.materials.add(m);
      for (const t of texturesOfMaterial(m)) res.textures.add(t);
    }
  });
  return res;
}

interface SizedImage {
  width?: number;
  height?: number;
  depth?: number;
}

export function texturePixels(texture: Texture): number {
  const image = (texture as Texture & { image: unknown }).image as SizedImage | SizedImage[] | null;
  const one = (img: SizedImage | null | undefined) =>
    img && typeof img.width === "number" && typeof img.height === "number"
      ? img.width * img.height * (typeof img.depth === "number" ? img.depth : 1)
      : 0;
  if (Array.isArray(image)) return image.reduce((sum, img) => sum + one(img), 0);
  return one(image);
}

export interface CharacterStats {
  renderables: number;
  drawCalls: number;
  triangles: number;
  vertices: number;
  bones: number;
  materials: number;
  textures: number;
  texturePixels: number;
}

export function characterStats(root: Object3D, skeleton: Skeleton | undefined): CharacterStats {
  const renderables = listRenderables(root);
  const res = collectResources(root);
  let texturePx = 0;
  for (const t of res.textures) texturePx += texturePixels(t);
  return {
    renderables: renderables.length,
    drawCalls: renderables.reduce((s, r) => s + r.draws, 0),
    triangles: renderables.reduce((s, r) => s + r.triangles, 0),
    vertices: renderables.reduce((s, r) => s + r.vertices, 0),
    bones: skeleton?.bones.length ?? 0,
    materials: res.materials.size,
    textures: res.textures.size,
    texturePixels: texturePx,
  };
}

/** The body mesh: the one renderable not marked as a shell, if it is a SkinnedMesh. */
export function findBody(root: Object3D): SkinnedMesh | null {
  const bodies = listRenderables(root).filter((r) => !r.shell);
  const first = bodies[0];
  if (bodies.length !== 1 || !first || first.kind !== "skinned") return null;
  return first.object as SkinnedMesh;
}

export function isMesh(object: Object3D): object is Mesh {
  return (object as MaybeRenderable).isMesh === true;
}

const BLENDING_NAMES: Record<number, string> = {
  [NoBlending]: "none",
  [NormalBlending]: "normal",
  [AdditiveBlending]: "additive",
  [SubtractiveBlending]: "subtractive",
  [MultiplyBlending]: "multiply",
  [CustomBlending]: "custom",
};

/** One line per renderable: name, kind, and each material's blending, transparency and side. */
export function describeMaterials(root: Object3D): string[] {
  return listRenderables(root).map((r) => {
    const mats = materialsOf(r.object).map((m) => {
      const blend = BLENDING_NAMES[m.blending] ?? String(m.blending);
      const bits = [blend, m.transparent ? `transparent ${m.opacity.toFixed(2)}` : "opaque"];
      if (!m.depthWrite) bits.push("no depth write");
      if (m.side === DoubleSide) bits.push("double-sided");
      else if (m.side === 1) bits.push("back faces");
      return `${m.type}(${bits.join(", ")})`;
    });
    return `${r.object.name || "(unnamed)"} [${r.shell ? "shell" : "body"} ${r.kind}]: ${mats.join(" + ")}`;
  });
}

interface MaybeLight extends Object3D {
  isLight?: boolean;
  isPointLight?: boolean;
}

/** Lights in the subtree. */
export function listLights(root: Object3D): Object3D[] {
  const out: Object3D[] = [];
  root.traverse((o) => {
    if ((o as MaybeLight).isLight) out.push(o);
  });
  return out;
}
