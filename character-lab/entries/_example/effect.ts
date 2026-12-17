/**
 * The wall effect: one additive sprite on the wall plane where the cat passes through, a soft glow
 * with a ripple ring drawn on a small canvas. It blooms (grows and brightens) while the cat crosses
 * and fades after. A sprite faces every camera, so it reads as a glowing patch from all of the
 * display's views (a flat decal on the wall would be seen edge-on from the front). One draw call,
 * two triangles. Marked `userData.shell` and `userData.wallEffect`; it has no clipping planes (it
 * sits on the plane itself).
 */
import { AdditiveBlending, CanvasTexture, SRGBColorSpace, Sprite, SpriteMaterial } from "three";
import type { EntryContext } from "../../src/api";

export class WallEffect {
  readonly sprite: Sprite;
  readonly material: SpriteMaterial;
  readonly texture: CanvasTexture;

  constructor(ctx: EntryContext, private readonly height: number) {
    const size = 128;
    const canvas = ctx.createCanvas(size, size);
    const g = canvas.getContext("2d");
    if (!g) throw new Error("2d context unavailable");
    const c = size / 2;
    const core = g.createRadialGradient(c, c, 0, c, c, c);
    core.addColorStop(0, "rgba(220,250,255,0.95)");
    core.addColorStop(0.25, "rgba(130,220,245,0.55)");
    core.addColorStop(0.62, "rgba(80,170,220,0.18)");
    core.addColorStop(1, "rgba(40,90,140,0)");
    g.fillStyle = core;
    g.fillRect(0, 0, size, size);
    // ripple ring
    g.strokeStyle = "rgba(190,245,255,0.55)";
    g.lineWidth = 5;
    g.beginPath();
    g.arc(c, c, c * 0.72, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = "rgba(190,245,255,0.25)";
    g.lineWidth = 3;
    g.beginPath();
    g.arc(c, c, c * 0.5, 0, Math.PI * 2);
    g.stroke();
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.material = new SpriteMaterial({
      map: this.texture,
      color: 0x9fe8ff,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.sprite = new Sprite(this.material);
    this.sprite.name = "wall-effect";
    this.sprite.userData.shell = true;
    this.sprite.userData.wallEffect = true;
    this.sprite.visible = false;
    this.sprite.frustumCulled = false;
  }

  /** `glow` 0..1; `time` drives a slow ripple; x, y, z in root (stage) coordinates. */
  update(glow: number, time: number, x: number, y: number, z: number): void {
    const on = glow > 0.004;
    this.sprite.visible = on;
    if (!on) return;
    const bloom = 0.55 + 0.6 * glow + 0.05 * Math.sin(time * 9);
    this.sprite.scale.setScalar(this.height * 0.42 * bloom);
    this.sprite.position.set(x, y, z);
    this.material.opacity = 0.95 * glow;
    this.material.rotation = time * 0.8;
  }

  dispose(): void {
    this.material.dispose();
    this.texture.dispose();
  }
}
