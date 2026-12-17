import { CanvasTexture, RepeatWrapping, SRGBColorSpace, Texture } from "three";
import woodUrl from "./baked/shelf-wood.png?url";
import cover3Url from "./baked/shelf-cover-3.png?url";
import cover9Url from "./baked/shelf-cover-9.png?url";

/*
 * The wood and the two book covers are drawn once (drawWood, drawCover) and kept as pictures in
 * ./baked (weather-show/tools/bake-shelf-textures.mjs), and the page loads those. Drawn at every
 * load, Chrome's GPU canvas now and then laid a few of the wood's anti-aliased grain lines down one
 * level differently, and that load's every picture was one level off on the wood, Home 1 and Home 2
 * included (LESSONS.md, 17 Dec 2026). The pictures are the drawing as the stored home pictures were
 * made from it; a PNG goes to the GPU unchanged (no colour conversion for sRGB in three r184).
 */
const BAKED: Record<string, string> = { wood: woodUrl, "cover-3": cover3Url, "cover-9": cover9Url };
let pending = 0;
let failed: string | null = null;

/** Whether the shelf's stored pictures are loaded: "loading", "ready" or "failed: <why>" (the offline page waits for it). */
export function shelfTexturesState(): string {
  return failed ? `failed: ${failed}` : pending > 0 ? "loading" : "ready";
}

/** A texture of one of the stored pictures, its image set when it has loaded. */
function bakedTexture(name: string, anisotropy: number, repeat: boolean): Texture {
  const tex = new Texture();
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeat) tex.wrapS = tex.wrapT = RepeatWrapping;
  const img = new Image();
  pending++;
  img.onload = () => {
    tex.image = img;
    tex.needsUpdate = true;
    pending--;
  };
  img.onerror = () => {
    failed = `the shelf's ${name} picture did not load`;
    pending--;
  };
  img.src = BAKED[name]!;
  return tex;
}

/** Small deterministic PRNG so the generated art is identical on every load. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas2d(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  return [canvas, ctx];
}

/**
 * Wood with grain running along U; tiles seamlessly in both directions. Drawn
 * as a grey-scale-ish modulation around mid grey so the base colour comes from
 * the material (and so from config). Loaded from its stored picture.
 */
export function createWoodTexture(anisotropy: number): Texture {
  return bakedTexture("wood", anisotropy, true);
}

/** The wood as drawn (for weather-show/tools/bake-shelf-textures.mjs). */
export function drawWood(): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = canvas2d(size, size);
  const rand = mulberry32(7);
  ctx.fillStyle = "#b8b8b8";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 26; i++) {
    const y = rand() * size;
    const h = 6 + rand() * 30;
    ctx.fillStyle = rand() < 0.5 ? `rgba(0,0,0,${0.06 + rand() * 0.12})` : `rgba(255,255,255,${0.05 + rand() * 0.1})`;
    ctx.fillRect(0, y, size, h);
  }
  for (let i = 0; i < 160; i++) {
    const y0 = rand() * size;
    const amp = 1 + rand() * 5;
    const freq = (1 + Math.floor(rand() * 3)) * ((2 * Math.PI) / size);
    const phase = rand() * Math.PI * 2;
    ctx.strokeStyle = rand() < 0.7 ? `rgba(0,0,0,${0.1 + rand() * 0.22})` : `rgba(255,255,255,${0.06 + rand() * 0.12})`;
    ctx.lineWidth = 0.6 + rand() * 1.6;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 8) {
      const y = y0 + Math.sin(x * freq + phase) * amp;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return canvas;
}

/**
 * A cloth-bound book cover seen from the side: fine weave, scuffs, and a faint
 * blind-embossed border inset from the spine, head and tail edges. Grey-scale
 * modulation; the cover colour comes from config via the material.
 * U runs from the spine (0) to the fore-edge (1); V from tail (0) to head (1).
 * Loaded from its stored picture (seed 3: the left book, 9: the right).
 */
export function createCoverTexture(anisotropy: number, seed: 3 | 9): Texture {
  return bakedTexture(`cover-${seed}`, anisotropy, false);
}

/** A cover as drawn (for weather-show/tools/bake-shelf-textures.mjs). */
export function drawCover(seed: number): HTMLCanvasElement {
  const w = 512;
  const h = 768;
  const [canvas, ctx] = canvas2d(w, h);
  const rand = mulberry32(seed);
  ctx.fillStyle = "#b4b4b4";
  ctx.fillRect(0, 0, w, h);
  // Weave: alternating faint horizontal and vertical threads.
  for (let y = 0; y < h; y += 2) {
    ctx.fillStyle = `rgba(0,0,0,${0.03 + rand() * 0.05})`;
    ctx.fillRect(0, y, w, 1);
  }
  for (let x = 0; x < w; x += 2) {
    ctx.fillStyle = `rgba(255,255,255,${0.02 + rand() * 0.04})`;
    ctx.fillRect(x, 0, 1, h);
  }
  // Scuffs and worn patches.
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(${rand() < 0.5 ? "0,0,0" : "255,255,255"},${0.03 + rand() * 0.05})`;
    ctx.beginPath();
    ctx.ellipse(rand() * w, rand() * h, 4 + rand() * 30, 2 + rand() * 14, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Blind-embossed border: a dark groove with a light lip below/right of it.
  const inset = 34;
  const drawFrame = (offset: number, style: string, width: number): void => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.strokeRect(inset + offset, inset + offset, w - 2 * inset, h - 2 * inset);
  };
  drawFrame(0, "rgba(0,0,0,0.32)", 3);
  drawFrame(3, "rgba(255,255,255,0.16)", 2);
  drawFrame(14, "rgba(0,0,0,0.18)", 1.5);
  // Darker band along the spine hinge.
  const hinge = ctx.createLinearGradient(0, 0, 26, 0);
  hinge.addColorStop(0, "rgba(0,0,0,0.35)");
  hinge.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = hinge;
  ctx.fillRect(0, 0, 26, h);
  return canvas;
}

/** Soft radial blob for contact shadows (black, alpha falls off to zero). */
export function createBlobTexture(): Texture {
  const size = 128;
  const [canvas, ctx] = canvas2d(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(0,0,0,1)");
  g.addColorStop(0.45, "rgba(0,0,0,0.7)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}
