/**
 * The tap button (weather show, step 2): a small glowing disc on the shelf floor, in front of the
 * sitting cat and a little to one side, that the cat presses with a front paw in the loop maker's
 * `--action tap` clip. A low metal bezel (the projector puck's metal) holding a domed cap of the
 * weather hologram's cyan, a soft cyan glow around the cap (it faces every view: the Go sees the
 * floor almost edge-on) and another lying on the floor. While the paw is on it, the cap goes down
 * with the paw, and the cap, both glows and a small cyan light on the shelf brighten.
 *
 * Loaded by the page only in offline mode with `button=1` (src/config.ts), so the live frame never
 * builds it. Where it sits, how big it is and which paw presses it come from the cat
 * (`tapButton()` of the entry `ember`); a cat without one shows no button.
 */
import {
  AdditiveBlending,
  Color,
  DataTexture,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  type Object3D,
} from "three";

/** The weather hologram's cyan (src/scene/weather.ts) and its hot white. */
export const BUTTON_CYAN = 0x6fe6ff;
export const BUTTON_HOT = 0xd8fbff;

/** What the cat says about its button (root space, cm). */
export interface ButtonSpec {
  x: number;
  z: number;
  radius: number;
  /** Height of the cap's top at rest. */
  top: number;
  /** How far the paw pushes the cap down. */
  press: number;
  paw: string;
}

/** Glow level of the idle button (1 = fully pressed). */
export const IDLE_LEVEL = 0.4;

const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a: number, b: number, x: number) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * The button under a paw: `soleY` is the height of the middle of the paw's sole above the floor,
 * `d` its distance from the button's centre along the floor (both cm). The cap's top follows the
 * paw down (never below a full press); the glow level rises as the paw comes onto the cap and is
 * full when it pushes the cap down.
 */
export function pressState(soleY: number, d: number, b: Pick<ButtonSpec, "radius" | "top" | "press">): { capTop: number; level: number; pressed: number } {
  const over = 1 - ss(0.9 * b.radius, 1.8 * b.radius, d);
  const down = over * sat((b.top - soleY) / b.press);
  const touch = over * (1 - ss(b.top - 0.5 * b.press, b.top + 0.6 * b.press, soleY));
  const capTop = b.top - b.press * down;
  const level = IDLE_LEVEL + (1 - IDLE_LEVEL) * Math.max(0.65 * touch, down);
  return { capTop, level, pressed: down };
}

/** The cat as the button reads it (src/cat/host.ts). */
export interface ButtonCat {
  instance: { root: Object3D; skeleton: { bones: Object3D[] } } | null;
}

const GLOW_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const GLOW_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uLevel;
varying vec2 vUv;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float a = exp(-r * r * 7.0) * (1.0 - smoothstep(0.8, 1.0, r));
  gl_FragColor = vec4(uColor * a * uLevel, 1.0);
}`;

/** A soft round glow, white with its alpha in the colour (for additive sprites). */
function radialTexture(n: number): DataTexture {
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n) * 2 - 1;
      const y = ((j + 0.5) / n) * 2 - 1;
      const r2 = x * x + y * y;
      const a = r2 >= 1 ? 0 : Math.exp(-r2 * 4.5) * (1 - r2);
      const o = (j * n + i) * 4;
      data[o] = data[o + 1] = data[o + 2] = Math.round(255 * a);
      data[o + 3] = 255;
    }
  }
  const tex = new DataTexture(data, n, n);
  tex.needsUpdate = true;
  return tex;
}

export class TapButton {
  readonly group = new Group();
  private readonly cap: Mesh;
  private readonly capMat: MeshBasicMaterial;
  private readonly glowMat: ShaderMaterial;
  private readonly halo: Sprite;
  private readonly haloMat: SpriteMaterial;
  private readonly light: PointLight;
  private readonly owned: Array<{ dispose(): void }> = [];
  private spec: ButtonSpec | null = null;
  private placedFor: unknown = null;
  private readonly cyan = new Color(BUTTON_CYAN);
  private readonly hot = new Color(BUTTON_HOT);
  private readonly tmp = new Vector3();
  private readonly centre = new Vector3();
  /** Last state, for the loop maker's report. */
  state = { placed: false, level: IDLE_LEVEL, pressed: 0 };

  constructor() {
    this.group.name = "tap-button";
    this.group.visible = false;
    const bezelMat = new MeshStandardMaterial({ color: 0xb4bec6, metalness: 0.55, roughness: 0.32, emissive: 0x0c1216 });
    // unit-sized parts, scaled to the cat's button when it is placed
    const profile = [[0.78, 0], [1.12, 0], [1.16, 0.012], [1.16, 0.5], [1.1, 0.62], [0.96, 0.64], [0.86, 0.56], [0.84, 0.3]].map(([r, y]) => new Vector2(r!, y!));
    const bezelGeom = new LatheGeometry(profile, 48);
    const bezel = new Mesh(bezelGeom, bezelMat);
    bezel.name = "tap-button-bezel";
    // the cap: a low dome with a rounded rim, its top at y = 0 (placed at the cap's top), reaching
    // down far enough to stay in the bezel when pressed (profile bottom to top: faces outward)
    const capProfile = [[0, -1.2], [0.84, -1.2], [0.84, -0.36], [0.8, -0.24], [0.7, -0.14], [0.45, -0.05], [0, 0]].map(([r, y]) => new Vector2(r!, y!));
    const capGeom = new LatheGeometry(capProfile, 40);
    this.capMat = new MeshBasicMaterial({ color: this.cyan.clone(), toneMapped: false });
    this.cap = new Mesh(capGeom, this.capMat);
    this.cap.name = "tap-button-cap";
    const glowGeom = new PlaneGeometry(1, 1);
    glowGeom.rotateX(-Math.PI / 2);
    this.glowMat = new ShaderMaterial({
      uniforms: { uColor: { value: this.cyan.clone() }, uLevel: { value: IDLE_LEVEL } },
      vertexShader: GLOW_VERT,
      fragmentShader: GLOW_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    });
    const glow = new Mesh(glowGeom, this.glowMat);
    glow.name = "tap-button-glow";
    glow.position.y = 0.004;
    glow.renderOrder = 2;
    const haloTex = radialTexture(64);
    this.haloMat = new SpriteMaterial({ map: haloTex, color: this.cyan.clone(), blending: AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
    this.halo = new Sprite(this.haloMat);
    this.halo.name = "tap-button-halo";
    this.halo.renderOrder = 3;
    this.light = new PointLight(BUTTON_CYAN, 0, 4, 2);
    this.light.name = "tap-button-light";
    this.group.add(bezel, this.cap, glow, this.halo, this.light);
    this.owned.push(bezelMat, bezelGeom, capGeom, this.capMat, glowGeom, this.glowMat, haloTex, this.haloMat, this.light);
  }

  /**
   * Places the button where the cat's tap lands (once per cat instance) and follows the paw.
   * `raise` (the weather show's timeline): how far up out of the board it is, 0 to 1; at 0 it is
   * wholly under the board and not drawn.
   */
  update(cat: ButtonCat, raise = 1): void {
    const inst = cat.instance;
    const ask = inst as unknown as { tapButton?: () => ButtonSpec } | null;
    if (!inst || typeof ask?.tapButton !== "function") {
      this.group.visible = false;
      this.state.placed = false;
      return;
    }
    if (this.placedFor !== inst) {
      this.place(inst.root, ask.tapButton());
      this.placedFor = inst;
    }
    const spec = this.spec!;
    const paw = inst.skeleton.bones.find((b) => b.name === spec.paw);
    let soleY = Infinity;
    let d = Infinity;
    if (paw) {
      paw.getWorldPosition(this.tmp);
      soleY = this.tmp.y - this.centre.y;
      d = Math.hypot(this.tmp.x - this.centre.x, this.tmp.z - this.centre.z);
    }
    const s = pressState(soleY, d, spec);
    this.cap.position.y = s.capTop;
    this.capMat.color.copy(this.cyan).lerp(this.hot, 0.55 * s.pressed).multiplyScalar(0.55 + 0.75 * s.level);
    this.glowMat.uniforms.uLevel!.value = 0.8 * s.level + 0.9 * s.pressed;
    this.haloMat.color.copy(this.cyan).lerp(this.hot, 0.35 * s.pressed).multiplyScalar(0.5 + 1.1 * s.level + 0.9 * s.pressed);
    this.light.intensity = (0.6 * s.level + 1.6 * s.pressed) * raise;
    if (raise < 1) {
      // under the board it is hidden by the board itself; its glows dim with it on the way
      this.group.position.y = this.centre.y - (spec.top + 0.06) * (1 - raise);
      this.glowMat.uniforms.uLevel!.value *= raise;
      this.haloMat.color.multiplyScalar(raise);
    } else this.group.position.y = this.centre.y;
    this.group.visible = raise > 0.001;
    this.state = { placed: true, level: s.level, pressed: s.pressed };
  }

  private place(root: Object3D, spec: ButtonSpec): void {
    this.spec = spec;
    root.updateWorldMatrix(true, false);
    root.localToWorld(this.centre.set(spec.x, 0, spec.z));
    this.group.position.copy(this.centre);
    const r = spec.radius;
    const bezel = this.group.getObjectByName("tap-button-bezel")!;
    bezel.scale.set(r, spec.top, r);
    this.cap.scale.set(r, spec.top, r);
    const glow = this.group.getObjectByName("tap-button-glow")!;
    glow.scale.set(7 * r, 1, 7 * r);
    this.halo.scale.set(5.5 * r, 3.2 * r, 1);
    this.halo.position.set(0, 0.8 * spec.top, 0);
    this.light.position.set(0, 0.5, 0);
    this.light.distance = 12 * r;
    this.group.visible = true;
  }

  describe() {
    return this.spec ? { ...this.spec, centre: this.centre.toArray().map((v) => Math.round(v * 1000) / 1000) } : null;
  }

  dispose(): void {
    for (const o of this.owned) o.dispose();
  }
}
