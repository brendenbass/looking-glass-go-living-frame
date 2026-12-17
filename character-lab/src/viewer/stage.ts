/**
 * The fixed, neutral stage, in two layouts:
 * - Contract 2 (`set`, unchanged): the dark inside of a bookshelf recess around a cat sitting at the
 *   origin. Floor board top at y = 0 (front edge at z = +5), back panel at z = -7, side panels at
 *   x = ±8, top board at y = 14.
 * - Contract 3 (`set3`): the stage the walking cat is given (`STAGE_CM`): side walls (book covers)
 *   at x = ±3.725, the floor from the glass (z = 0, a faint line marks it) back to the back panel at
 *   z = -8, faint marks at the four spots. Walls can be switched off (`setWalls("off")`): the scene
 *   also has backdrops without walls, and with them off anything a cat fails to clip beyond a wall
 *   plane shows against the black (thin lines then mark the wall planes).
 * Walls are single-sided and face inward, so a camera outside (back, side, high views) sees straight
 * through them. Textures are drawn procedurally with fixed seeds, so the stage is identical
 * everywhere.
 *
 * Two fixed lighting presets: "on" (a dim rig: hemisphere, key, cool fill, warm rim) and "off"
 * (every bench light at zero, black background: only the cat's own glow and its capped PointLight).
 * Tone mapping (Neutral, exposure 1), sRGB output and local clipping (so entries can clip at the
 * walls with `Material.clippingPlanes`) are fixed. Entries cannot change any of it.
 */
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  FrontSide,
  Group,
  HemisphereLight,
  type Light,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  type WebGLRenderer,
} from "three";
import { SPOTS, STAGE_CM, TARGET_HEIGHT_CM, spotPosition } from "../api";
import type { Lighting, WallMode } from "../protocol";
import { createRandom } from "../random";

export const STAGE = {
  background: { on: "#050403", off: "#000000" } as Record<Lighting, string>,
  toneMapping: NeutralToneMapping,
  exposure: 1.0,
  floor: { minX: -8, maxX: 8, minZ: -7, maxZ: 5, thickness: 1.8 },
  height: 14,
  shadowRadius: 2.1,
  shadowOpacity: 0.45,
  /** The dim rig ("lights on"). "Lights off" sets every intensity to 0. */
  lights: {
    hemisphere: { sky: 0xffe8d0, ground: 0x0a0705, intensity: 0.6 },
    key: { color: 0xffeedd, intensity: 1.6, position: [-6, 12, 14] as const },
    fill: { color: 0xcfe0ff, intensity: 0.3, position: [10, 4, 8] as const },
    rim: { color: 0xffe6c8, intensity: 0.8, position: [3, 10, -10] as const },
  },
} as const;

/** Applies the fixed output settings to a renderer. */
export function configureRenderer(renderer: WebGLRenderer): void {
  renderer.toneMapping = STAGE.toneMapping;
  renderer.toneMappingExposure = STAGE.exposure;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = false;
  // Contract 3 entries clip themselves at the side walls with Material.clippingPlanes.
  renderer.localClippingEnabled = true;
}

interface WoodOptions {
  seed: number;
  width: number;
  height: number;
  base: [number, number, number];
  planks: number;
  seams: boolean;
}

function woodTexture(o: WoodOptions): CanvasTexture {
  const random = createRandom(o.seed);
  const canvas = document.createElement("canvas");
  canvas.width = o.width;
  canvas.height = o.height;
  const g = canvas.getContext("2d")!;
  const plankH = o.height / o.planks;
  for (let p = 0; p < o.planks; p++) {
    const k = 0.88 + random() * 0.2;
    const [r, gg, b] = o.base.map((c) => Math.round(c * k)) as [number, number, number];
    g.fillStyle = `rgb(${r},${gg},${b})`;
    g.fillRect(0, p * plankH, o.width, plankH);
    for (let i = 0; i < 26; i++) {
      const y0 = p * plankH + random() * plankH;
      const amp = 1 + random() * 3;
      const freq = (1 + random() * 3) * ((Math.PI * 2) / o.width);
      const phase = random() * Math.PI * 2;
      const light = random() < 0.4;
      g.strokeStyle = light ? `rgba(255,220,180,${0.03 + random() * 0.04})` : `rgba(0,0,0,${0.08 + random() * 0.1})`;
      g.lineWidth = 0.6 + random() * 1.6;
      g.beginPath();
      for (let x = 0; x <= o.width; x += 8) {
        const y = y0 + amp * Math.sin(x * freq + phase);
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    if (random() < 0.5) {
      g.fillStyle = "rgba(10,5,2,0.35)";
      g.beginPath();
      g.ellipse(random() * o.width, p * plankH + plankH * (0.3 + random() * 0.4), 6 + random() * 8, 2 + random() * 3, 0, 0, Math.PI * 2);
      g.fill();
    }
    if (o.seams) {
      g.fillStyle = "rgba(0,0,0,0.55)";
      g.fillRect(0, p * plankH, o.width, 2);
    }
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function shadowTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const g = canvas.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(0,0,0,1)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.55)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

export interface Stage {
  /** Floor, walls and lights. */
  group: Group;
  /** Contract 2 floor and walls. */
  set: Group;
  /** Contract 3 floor and walls (the walking cat's stage). */
  set3: Group;
  lighting: Lighting;
  walls: WallMode;
  /** Which layout is shown (2 or 3). */
  layout: number;
  background: Color;
  setLighting(mode: Lighting): void;
  setWalls(mode: WallMode): void;
  /** Shows the contract 2 or contract 3 layout. */
  setLayout(contract: number): void;
  /** Hides or shows the floor and walls of the current layout (alpha renders hide them; lights stay). */
  setSetVisible(visible: boolean): void;
  /** A soft contact shadow (shown with lights on only). */
  makeShadow(): Mesh;
  dispose(): void;
}

export function buildStage(): Stage {
  const group = new Group();
  group.name = "lab-stage";
  const set = new Group();
  set.name = "lab-set";
  group.add(set);
  const textures: Texture[] = [];
  const disposables: Array<{ dispose(): void }> = [];

  const f = STAGE.floor;
  const W = f.maxX - f.minX;
  const D = f.maxZ - f.minZ;
  const floorTex = woodTexture({ seed: 7, width: 1024, height: 512, base: [92, 62, 42], planks: 4, seams: true });
  floorTex.repeat.set(W / 16, D / 8);
  const floorMat = new MeshStandardMaterial({ map: floorTex, roughness: 0.8, metalness: 0 });
  const floorGeo = new BoxGeometry(W, f.thickness, D);
  const floor = new Mesh(floorGeo, floorMat);
  floor.position.set((f.minX + f.maxX) / 2, -f.thickness / 2, (f.minZ + f.maxZ) / 2);
  floor.name = "floor";
  set.add(floor);

  const backTex = woodTexture({ seed: 11, width: 1024, height: 1024, base: [64, 45, 32], planks: 1, seams: false });
  const backMat = new MeshStandardMaterial({ map: backTex, roughness: 0.9, metalness: 0, side: FrontSide });
  const sideTex = woodTexture({ seed: 13, width: 1024, height: 512, base: [74, 51, 36], planks: 1, seams: false });
  const sideMat = new MeshStandardMaterial({ map: sideTex, roughness: 0.85, metalness: 0, side: FrontSide });
  textures.push(floorTex, backTex, sideTex);
  disposables.push(floorMat, floorGeo, backMat, sideMat);

  const Ht = STAGE.height;
  const back = new Mesh(new PlaneGeometry(W, Ht), backMat);
  back.position.set(0, Ht / 2, f.minZ);
  back.name = "back-panel";
  const left = new Mesh(new PlaneGeometry(D, Ht), sideMat);
  left.rotation.y = Math.PI / 2;
  left.position.set(f.minX, Ht / 2, (f.minZ + f.maxZ) / 2);
  left.name = "left-panel";
  const right = new Mesh(new PlaneGeometry(D, Ht), sideMat);
  right.rotation.y = -Math.PI / 2;
  right.position.set(f.maxX, Ht / 2, (f.minZ + f.maxZ) / 2);
  right.name = "right-panel";
  const top = new Mesh(new PlaneGeometry(W, D), sideMat);
  top.rotation.x = Math.PI / 2;
  top.position.set(0, Ht, (f.minZ + f.maxZ) / 2);
  top.name = "top-board";
  for (const m of [back, left, right, top]) {
    set.add(m);
    disposables.push(m.geometry);
  }

  // ── contract 3 layout ──
  const set3 = new Group();
  set3.name = "lab-set-v3";
  set3.visible = false;
  group.add(set3);
  const w3 = STAGE_CM.width / 2;
  const d3 = STAGE_CM.depth;
  const h3 = STAGE_CM.height;
  const lip = 0.8;
  const floor3Geo = new BoxGeometry(STAGE_CM.width, f.thickness, d3 + lip);
  const floor3Tex = woodTexture({ seed: 17, width: 512, height: 512, base: [92, 62, 42], planks: 3, seams: true });
  floor3Tex.repeat.set(STAGE_CM.width / 8, (d3 + lip) / 8);
  const floor3Mat = new MeshStandardMaterial({ map: floor3Tex, roughness: 0.8, metalness: 0 });
  const floor3 = new Mesh(floor3Geo, floor3Mat);
  floor3.position.set(0, -f.thickness / 2, (lip - d3) / 2);
  floor3.name = "floor-v3";
  set3.add(floor3);
  const back3 = new Mesh(new PlaneGeometry(STAGE_CM.width, h3), backMat);
  back3.position.set(0, h3 / 2, -d3);
  back3.name = "back-panel-v3";
  set3.add(back3);
  const coverMat = (color: number) => new MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, side: FrontSide });
  const leftMat3 = coverMat(0x4a2629);
  const rightMat3 = coverMat(0x263a33);
  const wallGeo3 = new PlaneGeometry(d3, h3);
  const left3 = new Mesh(wallGeo3, leftMat3);
  left3.rotation.y = Math.PI / 2;
  left3.position.set(-w3, h3 / 2, -d3 / 2);
  left3.name = "left-wall-v3";
  const right3 = new Mesh(wallGeo3, rightMat3);
  right3.rotation.y = -Math.PI / 2;
  right3.position.set(w3, h3 / 2, -d3 / 2);
  right3.name = "right-wall-v3";
  const walls3 = new Group();
  walls3.name = "walls-v3";
  walls3.add(left3, right3);
  set3.add(walls3);
  // marks: the glass line, the spots, and (walls off) the wall planes
  const markMat = new MeshBasicMaterial({ color: 0xb8a37a, transparent: true, opacity: 0.45, depthWrite: false });
  const glassGeo = new PlaneGeometry(STAGE_CM.width, 0.05);
  glassGeo.rotateX(-Math.PI / 2);
  const glass = new Mesh(glassGeo, markMat);
  glass.position.set(0, 0.004, 0);
  glass.name = "glass-line";
  set3.add(glass);
  const crossGeo = new PlaneGeometry(0.36, 0.05);
  crossGeo.rotateX(-Math.PI / 2);
  for (const spot of SPOTS) {
    const p = spotPosition(STAGE_CM, spot, TARGET_HEIGHT_CM);
    const zMark = p.z; // where the front of the sitting cat belongs
    for (const r of [Math.PI / 4, -Math.PI / 4]) {
      const m = new Mesh(crossGeo, markMat);
      m.rotation.y = r;
      m.position.set(p.x, 0.004, zMark);
      m.name = `spot-${spot}`;
      set3.add(m);
    }
  }
  const lineMat = new MeshBasicMaterial({ color: 0x8fa3b8, transparent: true, opacity: 0.5, depthWrite: false });
  const vLineGeo = new PlaneGeometry(0.03, h3);
  const floorLineGeo = new PlaneGeometry(0.03, d3);
  floorLineGeo.rotateX(-Math.PI / 2);
  const wallLines = new Group();
  wallLines.name = "wall-planes";
  for (const x of [-w3, w3]) {
    const v = new Mesh(vLineGeo, lineMat);
    v.position.set(x, h3 / 2, 0);
    const fl = new Mesh(floorLineGeo, lineMat);
    fl.position.set(x, 0.004, -d3 / 2);
    wallLines.add(v, fl);
  }
  wallLines.visible = false;
  set3.add(wallLines);
  textures.push(floor3Tex);
  disposables.push(floor3Geo, floor3Mat, back3.geometry, leftMat3, rightMat3, wallGeo3, markMat, glassGeo, crossGeo, lineMat, vLineGeo, floorLineGeo);

  const L = STAGE.lights;
  const hemi = new HemisphereLight(L.hemisphere.sky, L.hemisphere.ground, L.hemisphere.intensity);
  const key = new DirectionalLight(L.key.color, L.key.intensity);
  key.position.set(...L.key.position);
  const fill = new DirectionalLight(L.fill.color, L.fill.intensity);
  fill.position.set(...L.fill.position);
  const rim = new DirectionalLight(L.rim.color, L.rim.intensity);
  rim.position.set(...L.rim.position);
  const rig: Array<[Light, number]> = [
    [hemi, L.hemisphere.intensity],
    [key, L.key.intensity],
    [fill, L.fill.intensity],
    [rim, L.rim.intensity],
  ];
  group.add(hemi, key, fill, rim);

  const shadowTex = shadowTexture();
  textures.push(shadowTex);
  const shadowGeo = new PlaneGeometry(2, 2);
  shadowGeo.rotateX(-Math.PI / 2);
  disposables.push(shadowGeo);
  const shadows: Mesh[] = [];
  const shadowMats: MeshBasicMaterial[] = [];

  let setVisible = true;
  const stage: Stage = {
    group,
    set,
    set3,
    lighting: "on",
    walls: "on",
    layout: 2,
    background: new Color(STAGE.background.on),
    setLighting(mode: Lighting) {
      stage.lighting = mode;
      for (const [light, on] of rig) light.intensity = mode === "on" ? on : 0;
      stage.background.set(STAGE.background[mode]);
      for (const s of shadows) s.userData.stageVisible = mode === "on";
    },
    setWalls(mode: WallMode) {
      stage.walls = mode;
      walls3.visible = mode === "on";
      wallLines.visible = mode === "off";
    },
    setLayout(contract: number) {
      stage.layout = contract >= 3 ? 3 : 2;
      set.visible = setVisible && stage.layout === 2;
      set3.visible = setVisible && stage.layout === 3;
    },
    setSetVisible(visible: boolean) {
      setVisible = visible;
      stage.setLayout(stage.layout);
    },
    makeShadow(): Mesh {
      const mat = new MeshBasicMaterial({
        map: shadowTex,
        color: 0x000000,
        transparent: true,
        opacity: STAGE.shadowOpacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      shadowMats.push(mat);
      const mesh = new Mesh(shadowGeo, mat);
      mesh.scale.setScalar(STAGE.shadowRadius);
      mesh.position.y = 0.005;
      mesh.renderOrder = -1;
      mesh.name = "contact-shadow";
      mesh.userData.stageVisible = stage.lighting === "on";
      shadows.push(mesh);
      return mesh;
    },
    dispose() {
      textures.forEach((t) => t.dispose());
      disposables.forEach((d) => d.dispose());
      shadowMats.forEach((m) => m.dispose());
    },
  };
  return stage;
}
