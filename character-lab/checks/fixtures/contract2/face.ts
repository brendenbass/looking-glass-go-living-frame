/**
 * Crude example face: drawn on a small canvas used as the body's emissive map, so the eyes glow.
 * The canvas is filled with the base glow colour; the head sphere's front (u = 0.25, v = 0.5)
 * carries big bright eyes, and every other part samples the plain glow. Redrawn only on change.
 */
import { CanvasTexture, SRGBColorSpace } from "three";
import type { EntryContext, Mood } from "../../../src/api";

export interface FaceState {
  mood: Mood;
  eyesClosed: boolean;
  wide: boolean;
  /** Pupil offset in canvas pixels (quantised so the texture is not redrawn every frame). */
  lookX: number;
}

const GLOW = "#1b4f5c";

export class Face {
  readonly texture: CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private key = "";

  constructor(ctx: EntryContext) {
    const canvas = ctx.createCanvas(256, 128);
    const g = canvas.getContext("2d");
    if (!g) throw new Error("2d context unavailable");
    this.g = g;
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
  }

  draw(s: FaceState): void {
    const key = `${s.mood}|${s.eyesClosed}|${s.wide}|${s.lookX}`;
    if (key === this.key) return;
    this.key = key;
    const g = this.g;
    g.fillStyle = GLOW;
    g.fillRect(0, 0, 256, 128);
    const cx = 64;
    const eyeY = 58;
    for (const side of [-1, 1]) {
      const x = cx + side * 17;
      if (s.eyesClosed) {
        g.strokeStyle = "#fff3c4";
        g.lineWidth = 3;
        g.beginPath();
        g.arc(x, eyeY - 2, 8, Math.PI * 0.15, Math.PI * 0.85);
        g.stroke();
        continue;
      }
      const ry = s.mood === "sleepy" ? 6 : s.mood === "wary" ? 8 : s.wide || s.mood === "curious" ? 15 : 13;
      g.fillStyle = "#fff3c4";
      g.beginPath();
      g.ellipse(x, eyeY, 10, ry, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#0b1a1f";
      g.beginPath();
      g.ellipse(x + s.lookX, eyeY, s.wide ? 4 : 2.5, Math.max(3, ry - 3), 0, 0, Math.PI * 2);
      g.fill();
      if (s.mood === "playful") {
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.arc(x - 4, eyeY - 5, 2.5, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.strokeStyle = "#9fe3f0";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx - 5, 80);
    g.quadraticCurveTo(cx - 2.5, 84, cx, 80);
    g.quadraticCurveTo(cx + 2.5, 84, cx + 5, 80);
    g.stroke();
    this.texture.needsUpdate = true;
  }
}
