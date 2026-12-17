import {
  BoxGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  type BufferGeometry,
  type Material,
  type Texture,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Lives in the focal frame: a group at the focal target, oriented like the
// camera array, so local z = 0 is the glass and local z is depth towards the
// viewer. Units are cm. Layout is given in window coordinates (y from the
// window's bottom edge) and shifted by half the window height.

/** Bar widths of the line-pair groups, mm. A default 372x682 tile covers ~0.19 mm of the 13.24 cm window per pixel; a 580x1032 tile ~0.13 mm. */
const LINE_PAIR_MM = [0.8, 0.6, 0.4, 0.3, 0.2, 0.15];
/** Capital-letter heights, mm. */
const LETTER_MM = [4, 2.5, 1.5, 1, 0.7];
/** Depth posts, cm from the glass (+ is towards the viewer, outside the box). */
const POST_DEPTHS = [1, 0, -1, -2, -4, -6, -7.5];
const MOVING_BAR_DEPTH = -4;

const BLOCK = { x0: -3.5, x1: 3.5, y0: 7.3, y1: 12.9 };
const STRIP = { x0: -3.5, x1: 3.5, y0: 0.3, y1: 1.4 };
const PX_PER_CM = 290;

function textCanvas(widthPx: number, heightPx: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  return [canvas, ctx];
}

function canvasTexture(canvas: HTMLCanvasElement): Texture {
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const font = (cm: number, bold = false): string => `${bold ? "bold " : ""}${Math.round(cm * PX_PER_CM)}px Helvetica, Arial, sans-serif`;

/**
 * Resolution target on the glass (line pairs both ways, capital letters) and,
 * for view count, depth posts at labelled real-centimetre depths plus a slowly
 * moving bar. Unlit, so lighting does not change what is measured.
 */
export class TestChart {
  readonly group = new Group();
  private readonly movingBar: Mesh;
  private readonly owned: (BufferGeometry | Material | Texture)[] = [];

  constructor(windowHeight: number) {
    const y = (windowY: number): number => windowY - windowHeight / 2;
    const white = new MeshBasicMaterial({ color: "#f2f2f2" });
    const focal = new MeshBasicMaterial({ color: "#ffd23f" });
    this.owned.push(white, focal);

    const blockTex = this.drawBlock();
    const blockMat = new MeshBasicMaterial({ map: blockTex });
    const blockGeo = new PlaneGeometry(BLOCK.x1 - BLOCK.x0, BLOCK.y1 - BLOCK.y0);
    const block = new Mesh(blockGeo, blockMat);
    block.position.set((BLOCK.x0 + BLOCK.x1) / 2, y((BLOCK.y0 + BLOCK.y1) / 2), -0.02);
    this.owned.push(blockTex, blockMat, blockGeo);

    // Line pairs as real geometry, so each view rasterises them directly.
    const bars: BufferGeometry[] = [];
    let x = -3.3;
    for (const mm of LINE_PAIR_MM) {
      const w = mm / 10;
      for (let k = 0; k < 4; k++) {
        const v = new BoxGeometry(w, 1.0, 0.005);
        v.translate(x + w / 2 + k * 2 * w, y(11.4), 0);
        bars.push(v);
        const h = new BoxGeometry(0.5, w, 0.005);
        h.translate(x + 0.25, y(9.2) + w / 2 + k * 2 * w, 0);
        bars.push(h);
      }
      x += Math.max(7 * w, 0.5) + 0.5;
    }
    const barGeo = mergeGeometries(bars, false);
    bars.forEach((b) => b.dispose());
    if (!barGeo) throw new Error("chart merge failed");
    this.owned.push(barGeo);

    // Depth posts with a ball on top; the post on the glass is yellow.
    const posts = new Group();
    const postGeo = new BoxGeometry(0.06, 3.2, 0.06);
    const ballGeo = new SphereGeometry(0.12, 16, 12);
    this.owned.push(postGeo, ballGeo);
    POST_DEPTHS.forEach((depth, i) => {
      const material = depth === 0 ? focal : white;
      const px = -3 + i;
      const post = new Mesh(postGeo, material);
      post.position.set(px, y(3.4), depth);
      const ball = new Mesh(ballGeo, material);
      ball.position.set(px, y(5.3), depth);
      posts.add(post, ball);
    });

    const movingGeo = new BoxGeometry(0.08, 1.0, 0.08);
    this.movingBar = new Mesh(movingGeo, white);
    this.movingBar.position.set(0, y(6.5), MOVING_BAR_DEPTH);
    this.owned.push(movingGeo);

    const stripTex = this.drawStrip();
    const stripMat = new MeshBasicMaterial({ map: stripTex });
    const stripGeo = new PlaneGeometry(STRIP.x1 - STRIP.x0, STRIP.y1 - STRIP.y0);
    const strip = new Mesh(stripGeo, stripMat);
    strip.position.set((STRIP.x0 + STRIP.x1) / 2, y((STRIP.y0 + STRIP.y1) / 2), 0);
    this.owned.push(stripTex, stripMat, stripGeo);

    this.group.add(block, new Mesh(barGeo, white), posts, this.movingBar, strip);
    this.group.visible = false;
  }

  private drawBlock(): Texture {
    const W = Math.round((BLOCK.x1 - BLOCK.x0) * PX_PER_CM);
    const H = Math.round((BLOCK.y1 - BLOCK.y0) * PX_PER_CM);
    const [canvas, ctx] = textCanvas(W, H);
    const cx = (x: number): number => (x - BLOCK.x0) * PX_PER_CM;
    const cy = (y: number): number => (BLOCK.y1 - y) * PX_PER_CM;
    ctx.fillStyle = "#242424";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#e8e8e8";
    ctx.font = font(0.2, true);
    ctx.fillText("ON THE GLASS · LINE PAIRS, BAR WIDTH MM", cx(-3.3), cy(12.45));

    ctx.font = font(0.17);
    let x = -3.3;
    for (const mm of LINE_PAIR_MM) {
      const label = String(mm).replace(/^0/, "");
      ctx.fillText(label, cx(x), cy(10.55));
      ctx.fillText(label, cx(x), cy(8.85));
      x += Math.max(7 * (mm / 10), 0.5) + 0.5;
    }

    let lx = -3.3;
    for (const mm of LETTER_MM) {
      ctx.font = font(mm / 10 / 0.72, true);
      ctx.fillText("HEF8", cx(lx), cy(7.6));
      lx += ctx.measureText("HEF8").width / PX_PER_CM + 0.25;
    }
    return canvasTexture(canvas);
  }

  private drawStrip(): Texture {
    const W = Math.round((STRIP.x1 - STRIP.x0) * PX_PER_CM);
    const H = Math.round((STRIP.y1 - STRIP.y0) * PX_PER_CM);
    const [canvas, ctx] = textCanvas(W, H);
    const cx = (x: number): number => (x - STRIP.x0) * PX_PER_CM;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.font = font(0.36, true);
    POST_DEPTHS.forEach((depth, i) => {
      ctx.fillStyle = depth === 0 ? "#ffd23f" : "#e8e8e8";
      const label = depth > 0 ? `+${depth}` : depth < 0 ? `−${-depth}` : "0";
      ctx.fillText(label, cx(-3 + i), 0.42 * PX_PER_CM);
    });
    ctx.fillStyle = "#bdbdbd";
    ctx.font = font(0.17);
    ctx.fillText(`POST DEPTH, CM FROM THE GLASS  ·  MOVING BAR AT −${-MOVING_BAR_DEPTH} CM`, W / 2, 0.85 * PX_PER_CM);
    return canvasTexture(canvas);
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  /** Slow sweep so view stepping shows up as jumps rather than smooth motion. */
  update(timeS: number): void {
    this.movingBar.position.x = 2.8 * Math.sin((timeS * 2 * Math.PI) / 9);
  }

  dispose(): void {
    this.owned.forEach((r) => r.dispose());
  }
}
