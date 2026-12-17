import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  SRGBColorSpace,
  Vector3,
} from "three";
import { layoutBubble, tailFor, type BubbleLayout, type Measure, type Point2, type Rect } from "./bubbleLayout";

/** Head extent in world cm, for keeping speech bubbles off the face. */
export interface FaceBounds {
  x: number;
  y: number;
  z: number;
  halfWidth: number;
  down: number;
  up: number;
}

/** Who speaks: the cat, through its `head` bone. Null when there is no cat on screen. */
export interface Speaker {
  getFaceBounds(out: FaceBounds): FaceBounds | null;
  getMouthWorldPosition(out: Vector3): Vector3 | null;
}

/** Where the focal plane and the centre view are, read fresh for every new bubble. */
export interface BubbleFrame {
  /** The visible window on the focal plane, world cm. */
  window: Rect;
  focalZ: number;
  /** The centre view's eye point, world cm (faces are projected onto the focal plane from here). */
  eye: { x: number; y: number; z: number };
}

const CANVAS = 1024;
/** Canvas pixels per cm: the largest bubble (8 cm) fills the canvas; each Go view has ~51 px/cm. */
const PX_PER_CM = 128;
/** Opaque white patch in the canvas corner that the tail triangles sample (all three vertices share one UV, so it is always the base mip level). */
const PATCH_UV = { u: (CANVAS - 8) / CANVAS, v: 8 / CANVAS };
const FONT_WEIGHT = "800";
const FONT_FAMILY = `"Avenir Next Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
const FILL = "#fffaf0";
const INK = "#1b1512";
const TEXT = "#15100c";
const BORDER_CM = 0.07;
const OUTLINE_CM = 0.07;
const POP_IN_S = 0.22;
const POP_OUT_S = 0.18;

type BubbleState = "hidden" | "shown" | "out";

/**
 * A comic speech bubble as world-space geometry on the focal plane (no screen-space effects,
 * which would differ between the Go's views). One mesh, so a visible bubble costs one draw call:
 * the rounded box and text are a canvas texture on a quad at z = focal plane, and the tail is two
 * triangles in the same mesh that run from the bubble edge back to the cat's mouth at its depth.
 * The canvas is redrawn only when a line starts.
 *
 * Version 3 beats carry no text and the cat does not speak, so the page creates this only when
 * it is switched on from the test panel, and only the panel's test lines use it.
 */
export class SpeechBubbles {
  readonly group = new Group();
  private readonly bubble: Bubble;
  private readonly measure: Measure;
  /** For the panel: the last layout chosen. */
  last: { fontSize: number; lines: number; width: number; height: number; chars: number } | null = null;
  shownCount = 0;

  constructor(
    private readonly speaker: Speaker,
    private readonly frame: () => BubbleFrame,
    private readonly now: () => number,
  ) {
    const c = document.createElement("canvas").getContext("2d");
    if (!c) throw new Error("2D canvas unavailable");
    c.font = `${FONT_WEIGHT} 100px ${FONT_FAMILY}`;
    const cache = new Map<string, number>();
    this.measure = (text) => {
      let w = cache.get(text);
      if (w === undefined) {
        w = c.measureText(text).width / 100;
        if (cache.size > 2000) cache.clear();
        cache.set(text, w);
      }
      return w;
    };
    this.bubble = new Bubble();
    this.group.add(this.bubble.mesh);
  }

  get visibleCount(): number {
    return this.bubble.state !== "hidden" ? 1 : 0;
  }

  /** Shows `text` from the cat's mouth for `durationMs`. Returns false when there is no cat or no room. */
  show(text: string, durationMs: number): boolean {
    const f = this.frame();
    const sb = this.speaker.getFaceBounds(scratchBounds);
    const mouthWorld = this.speaker.getMouthWorldPosition(new Vector3());
    if (!sb || !mouthWorld) return false;
    const speakerFace = this.projectBounds(sb, f);
    const mouth = this.project(mouthWorld, f);
    const layout = layoutBubble(text, this.measure, { window: f.window, margin: 0.22, mouth, speakerFace, partnerFace: null, soft: [bodyRect(speakerFace, f.window)], others: [], step: 0.1 });
    if (!layout) return false;
    const tail = tailFor(layout.rect, mouth, speakerFace, { baseHalf: 0.3, gap: 0.12, inset: 0.14, cornerRadius: cornerRadius(layout) });
    const b = this.bubble;
    b.draw(layout);
    b.setGeometry(layout.rect, tail, f, mouthWorld.z);
    const now = this.now();
    b.state = "shown";
    b.shownAt = now;
    b.hideAt = now + Math.max(0.6, durationMs / 1000);
    b.mesh.visible = true;
    this.shownCount++;
    this.last = { fontSize: layout.fit.fontSize, lines: layout.fit.lines.length, width: layout.fit.width, height: layout.fit.height, chars: text.length };
    return true;
  }

  hide(): void {
    const b = this.bubble;
    if (b.state !== "shown") return;
    b.state = "out";
    b.outAt = this.now();
  }

  /** Per frame: pop in, a gentle bob while shown, pop out. Allocation-free. */
  update(): void {
    this.bubble.animate(this.now());
  }

  private project(p: Vector3, f: BubbleFrame): Point2 {
    const k = (f.eye.z - f.focalZ) / (f.eye.z - p.z);
    return { x: f.eye.x + (p.x - f.eye.x) * k, y: f.eye.y + (p.y - f.eye.y) * k };
  }

  private projectBounds(b: FaceBounds, f: BubbleFrame): Rect {
    const k = (f.eye.z - f.focalZ) / (f.eye.z - b.z);
    const cx = f.eye.x + (b.x - f.eye.x) * k;
    const cy = f.eye.y + (b.y - f.eye.y) * k;
    return { x0: cx - b.halfWidth * k, x1: cx + b.halfWidth * k, y0: cy - b.down * k, y1: cy + b.up * k };
  }

  dispose(): void {
    this.group.removeFromParent();
    this.bubble.dispose();
  }
}

const scratchBounds: FaceBounds = { x: 0, y: 0, z: 0, halfWidth: 0, down: 0, up: 0 };

/** Rough body area under a face: soft obstacle, so bubbles prefer empty space. */
function bodyRect(face: Rect, win: Rect): Rect {
  const hw = (face.x1 - face.x0) * 0.4;
  const cx = (face.x0 + face.x1) / 2;
  return { x0: cx - hw, x1: cx + hw, y0: win.y0, y1: face.y0 };
}

function cornerRadius(layout: BubbleLayout): number {
  return Math.min(layout.fit.height / 2, 0.55);
}

function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
}

class Bubble {
  readonly mesh: Mesh;
  state: BubbleState = "hidden";
  shownAt = 0;
  hideAt = 0;
  outAt = 0;
  rect: Rect = { x0: 0, y0: 0, x1: 0, y1: 0 };
  private readonly canvas = document.createElement("canvas");
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: CanvasTexture;
  private readonly material: MeshBasicMaterial;
  private readonly positions = new Float32Array(10 * 3);
  private readonly uvs = new Float32Array(10 * 2);
  private readonly pivot = new Vector3();
  private readonly seed = 1.7;

  constructor() {
    this.canvas.width = CANVAS;
    this.canvas.height = CANVAS;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas unavailable");
    this.ctx = ctx;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.material = new MeshBasicMaterial({
      map: this.texture,
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: DoubleSide,
      // Transparent double-sided materials are otherwise drawn in two passes (two draw calls).
      forceSinglePass: true,
      // Drawn as designed, outside the scene's Neutral tone mapping (which is there for the cat).
      toneMapped: false,
    });
    // Vertex order: tail outline (0-2), bubble quad (3-6), tail fill (7-9). Drawn in that
    // order in one call, so the fill covers the bubble's border where the tail joins it.
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(this.positions, 3));
    geometry.setAttribute("uv", new BufferAttribute(this.uvs, 2));
    const colors = new Float32Array(10 * 3);
    const ink = new Color(INK);
    const fill = new Color(FILL);
    for (let i = 0; i < 10; i++) {
      const c = i < 3 ? ink : i < 7 ? WHITE : fill;
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geometry.setAttribute("color", new BufferAttribute(colors, 3));
    geometry.setIndex([0, 1, 2, 3, 4, 5, 3, 5, 6, 7, 8, 9]);
    this.mesh = new Mesh(geometry, this.material);
    this.mesh.name = "bubble";
    this.mesh.renderOrder = 60;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    for (const i of [0, 1, 2, 7, 8, 9]) this.uvs.set([PATCH_UV.u, PATCH_UV.v], i * 2);
  }

  draw(layout: BubbleLayout): void {
    const { ctx } = this;
    const { fit } = layout;
    const W = fit.width * PX_PER_CM;
    const H = fit.height * PX_PER_CM;
    ctx.clearRect(0, 0, CANVAS, CANVAS);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(CANVAS - 16, CANVAS - 16, 16, 16);
    const bw = BORDER_CM * PX_PER_CM;
    const r = cornerRadius(layout) * PX_PER_CM;
    ctx.beginPath();
    ctx.roundRect(bw / 2, bw / 2, W - bw, H - bw, Math.max(0, r - bw / 2));
    ctx.fillStyle = FILL;
    ctx.fill();
    ctx.lineWidth = bw;
    ctx.strokeStyle = INK;
    ctx.stroke();
    const fontPx = fit.fontSize * PX_PER_CM;
    ctx.font = `${FONT_WEIGHT} ${fontPx}px ${FONT_FAMILY}`;
    ctx.fillStyle = TEXT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lineH = fontPx * 1.08;
    const top = (H - lineH * fit.lines.length) / 2;
    fit.lines.forEach((line, i) => ctx.fillText(line, W / 2, top + (i + 0.5) * lineH + fontPx * 0.05));
    this.texture.needsUpdate = true;
    const u1 = W / CANVAS;
    const v0 = 1 - H / CANVAS;
    this.uvs.set([0, v0, u1, v0, u1, 1, 0, 1], 3 * 2);
    (this.mesh.geometry.getAttribute("uv") as BufferAttribute).needsUpdate = true;
  }

  /** Bubble quad on the focal plane; tail tip at the speaker's mouth depth. The mesh pivots at the tip, so the pop grows out of the mouth. */
  setGeometry(rect: Rect, tail: ReturnType<typeof tailFor>, f: BubbleFrame, mouthZ: number): void {
    this.rect = rect;
    const unproject = (p: Point2, z: number): Vector3 => {
      const k = (f.eye.z - z) / (f.eye.z - f.focalZ);
      return new Vector3(f.eye.x + (p.x - f.eye.x) * k, f.eye.y + (p.y - f.eye.y) * k, z);
    };
    const tipZ = Math.min(mouthZ, f.focalZ);
    const tip = unproject(tail.tip, tipZ);
    this.pivot.copy(tip);
    const P = this.positions;
    const put = (i: number, v: Vector3): void => {
      P[i * 3] = v.x - tip.x;
      P[i * 3 + 1] = v.y - tip.y;
      P[i * 3 + 2] = v.z - tip.z;
    };
    const fz = f.focalZ;
    put(3, new Vector3(rect.x0, rect.y0, fz));
    put(4, new Vector3(rect.x1, rect.y0, fz));
    put(5, new Vector3(rect.x1, rect.y1, fz));
    put(6, new Vector3(rect.x0, rect.y1, fz));
    if (tail.ok) {
      const px = -tail.dir.y * OUTLINE_CM;
      const py = tail.dir.x * OUTLINE_CM;
      put(0, new Vector3(tail.a.x + px, tail.a.y + py, fz));
      put(1, new Vector3(tail.b.x - px, tail.b.y - py, fz));
      put(2, unproject({ x: tail.tip.x + tail.dir.x * OUTLINE_CM * 1.6, y: tail.tip.y + tail.dir.y * OUTLINE_CM * 1.6 }, tipZ));
      put(7, new Vector3(tail.a.x, tail.a.y, fz));
      put(8, new Vector3(tail.b.x, tail.b.y, fz));
      put(9, tip);
    } else {
      for (const i of [0, 1, 2, 7, 8, 9]) put(i, tip);
    }
    (this.mesh.geometry.getAttribute("position") as BufferAttribute).needsUpdate = true;
  }

  animate(now: number): void {
    if (this.state === "hidden") return;
    const t = now - this.shownAt;
    let scale = 1;
    let opacity = 1;
    if (this.state === "shown") {
      scale = t < POP_IN_S ? easeOutBack(Math.max(0, t) / POP_IN_S) : 1;
      opacity = Math.min(1, t / 0.08);
      if (now >= this.hideAt - POP_OUT_S) {
        this.state = "out";
        this.outAt = now;
      }
    }
    if (this.state === "out") {
      const u = Math.min(1, (now - this.outAt) / POP_OUT_S);
      scale = 1 - 0.3 * u;
      opacity = 1 - u;
      if (u >= 1) {
        this.state = "hidden";
        this.mesh.visible = false;
        return;
      }
    }
    // A slow bob and sway so nothing holds perfectly still on the display.
    this.mesh.position.set(this.pivot.x, this.pivot.y + 0.03 * Math.sin(Math.PI * (t + this.seed)), this.pivot.z);
    this.mesh.rotation.z = 0.012 * Math.sin(2.3 * t + this.seed);
    this.mesh.scale.setScalar(Math.max(0.001, scale));
    this.material.opacity = opacity;
  }

  dispose(): void {
    this.texture.dispose();
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}

const WHITE = new Color(1, 1, 1);
