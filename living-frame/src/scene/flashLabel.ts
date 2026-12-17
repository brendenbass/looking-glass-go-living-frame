import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from "three";

/** Size in cm and height above the window centre (it lives in the focal frame). */
const WIDTH = 6.4;
const HEIGHT = 1.3;
const OFFSET_Y = 5.2;

/**
 * A large, brief label drawn in the scene at the focal plane, so it is sharp
 * on the Go itself (a DOM overlay would be scrambled by the lenticular
 * interlacing). Used for the A/B flip and key feedback. Redrawn only when the
 * text changes, never per frame.
 */
export class FlashLabel {
  readonly mesh: Mesh;
  private readonly canvas = document.createElement("canvas");
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: CanvasTexture;
  private readonly material: MeshBasicMaterial;
  private hideAt = 0;
  private fadeS = 0.35;

  constructor() {
    this.canvas.width = 1024;
    this.canvas.height = Math.round((1024 * HEIGHT) / WIDTH);
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas unavailable");
    this.ctx = ctx;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.material = new MeshBasicMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false });
    this.mesh = new Mesh(new PlaneGeometry(WIDTH, HEIGHT), this.material);
    this.mesh.name = "flash-label";
    this.mesh.renderOrder = 100;
    this.mesh.position.set(0, OFFSET_Y, 0);
    this.mesh.visible = false;
  }

  show(text: string, nowS: number, seconds = 1.6): void {
    const { ctx, canvas } = this;
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(0,0,0,0.78)";
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, h * 0.25);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let size = Math.round(h * 0.62);
    ctx.font = `bold ${size}px Helvetica, Arial, sans-serif`;
    while (ctx.measureText(text).width > w * 0.92 && size > 10) {
      size -= 4;
      ctx.font = `bold ${size}px Helvetica, Arial, sans-serif`;
    }
    ctx.fillText(text, w / 2, h / 2 + size * 0.04);
    this.texture.needsUpdate = true;
    this.hideAt = nowS + seconds;
    this.material.opacity = 1;
    this.mesh.visible = true;
  }

  update(nowS: number): void {
    if (!this.mesh.visible) return;
    const left = this.hideAt - nowS;
    if (left <= 0) this.mesh.visible = false;
    else this.material.opacity = Math.min(1, left / this.fadeS);
  }

  dispose(): void {
    this.texture.dispose();
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}
