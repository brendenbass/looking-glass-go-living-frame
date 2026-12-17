import {
  BufferAttribute,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Plane,
  PlaneGeometry,
  ShaderChunk,
  Vector3,
  Vector4,
  type BufferGeometry,
  type Material,
  type Texture,
} from "three";
import type { Backdrop, FrameConfig, LightingPreset } from "../config";
import { createBlobTexture, createCoverTexture, createWoodTexture } from "./textures";

/** Wood texture repeat length, cm. */
const WOOD_TILE = 24;
/** Real book cover size, cm: the walls show the part nearest the spine. */
const COVER = { width: 16, height: 21 };

type Surface = "floor" | "back" | "left" | "right" | "top";
type Wall = "left" | "right";

/**
 * The contact shadow under the cat. The stage decides whether a shadow may show at all (lights
 * on, a backdrop with a floor, no test chart); the cat host decides where it is, whether the cat
 * draws anything, and how strong it is.
 */
export interface ContactShadowControl {
  readonly mesh: Mesh;
  /** The cat's part: anything drawn at all, and the strength (1 with its paws on the floor, fading to 0 as it lifts off). */
  setCat(drawn: boolean, strength: number): void;
  /** Clip the shadow at the side walls x = +-halfWidth (a contract 3 cat; nothing beyond a wall plane is drawn), or not (null). */
  setWallClip(halfWidth: number | null): void;
}

/** Where a cat crosses a side wall, for the wall's own glow (world cm on the wall plane). */
export interface WallGlowTarget {
  side: Wall;
  z: number;
  y: number;
  /** The entry's own effect strength, 0..1 (`crossing().glow`). */
  glow: number;
  /** How far through the wall the cat is, 0..1 (`crossing().progress`). */
  progress: number;
}

/**
 * The book-cover wall's answer to a crossing: a soft light on the cover where the cat passes, with
 * a faint ring that widens as it goes through, following the entry's own glow. Added inside the
 * walls' existing shader (no extra draw call); the cat's own wall effect is the main event, this is
 * an accent. Peak added light (linear) and the glow radius as a fraction of the cat's height.
 */
export const WALL_GLOW = { strength: 0.3, radiusOfHeight: 0.16, ringReach: 2.2, followSeconds: 0.12 } as const;

/**
 * The shelf's colours were chosen for an unlit set, where only colour times baked light
 * mattered; as reflectances they are very dark (about 4 % for the board), half the bench floor's.
 * Reflectance is scaled up by this factor so the board and walls catch the cat's light about as
 * strongly as the bench's floor does, and the baked room light is divided by the same factor, so
 * "lights on" looks exactly as before.
 */
const ALBEDO_GAIN = 2;

/**
 * The lights loop of three r184's lit materials with the directional and hemisphere lights
 * left out, so the shelf takes only point lights (the cat's glow) and its own baked room light,
 * never the bench rig that lights the cat. Checked once: if three's chunk ever changes, the
 * shelf falls back to taking every light and says so.
 */
const DIR_LIGHTS = "#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )";
const HEMI_LIGHTS = "#if ( NUM_HEMI_LIGHTS > 0 )";
const POINT_LIGHTS_ONLY = ShaderChunk.lights_fragment_begin.includes(DIR_LIGHTS) && ShaderChunk.lights_fragment_begin.includes(HEMI_LIGHTS)
  ? ShaderChunk.lights_fragment_begin.replace(DIR_LIGHTS, "#if 0").replace(HEMI_LIGHTS, "#if 0")
  : null;
if (!POINT_LIGHTS_ONLY) console.warn("shelf: three's lights chunk changed; the shelf now also takes the bench rig");

/**
 * The bookcase cavity behind the glass: a box whose opening is the window at the focal plane.
 * Floor = shelf board, side walls = the covers of the real books standing either side of the
 * Go, back = the bookcase back panel, and an optional dark shelf underside on top.
 *
 * Light on the shelf:
 * - Room light spilling in through the opening ("lights on" only) is baked per vertex, as before:
 *   bright at the front, dim at the back, soft darkening in the corners. It is added to the
 *   material as irradiance (`bakedLight` attribute times `bakedIntensity`), so with no other light
 *   the surfaces look exactly as the earlier unlit, vertex-coloured shelf did.
 * - The cat's PointLight (clamped to the bench's LIGHT_CAPS) is lit per fragment by three's
 *   Lambert model, so its glow pools on the board and the nearby walls, in both presets. In
 *   "lights off" it is the only light.
 * - The bench rig that lights the cat does not reach the shelf (see POINT_LIGHTS_ONLY), so the
 *   box keeps its designed falloff. The shelf is not tone mapped, again so its colours stay as
 *   they were; the cat is (Neutral, as on the bench).
 *
 * Still four draw calls (five with the underside), plus the contact shadow.
 */
export class ShelfBox {
  readonly group = new Group();
  /** Soft blob on the board under the cat; the cat host moves it, the lighting preset shows or hides it. */
  readonly contactShadow: Mesh;
  private readonly surfaces = new Map<Surface, Mesh>();
  private readonly baked = { value: Math.PI / ALBEDO_GAIN };
  private readonly owned: (BufferGeometry | Material | Texture)[] = [];
  private mode: Backdrop = "shelf";
  private preset: LightingPreset = "on";
  private shadowAllowed = true;
  private shadowCatDrawn = true;
  private shadowStrength = 1;
  private readonly shadowBaseOpacity: number;
  private readonly shadowPlanes = [new Plane(new Vector3(1, 0, 0), 0), new Plane(new Vector3(-1, 0, 0), 0)];
  /** Per wall: (z, y, glow, progress) of the crossing, its colour and radius; smoothed toward the target. */
  private readonly wallGlow: Record<Wall, { cross: { value: Vector4 }; color: { value: Color }; radius: { value: number } }> = {
    left: { cross: { value: new Vector4(0, 0, 0, 0) }, color: { value: new Color() }, radius: { value: 1 } },
    right: { cross: { value: new Vector4(0, 0, 0, 0) }, color: { value: new Color() }, radius: { value: 1 } },
  };
  private glowTarget: WallGlowTarget | null = null;
  private glowColor = new Color(0.55, 0.85, 1);
  private glowRadius = 1.1;
  private lastUpdateS = -1;
  /** The shadow as the cat host drives it. */
  readonly shadow: ContactShadowControl;

  constructor(private readonly config: FrameConfig, anisotropy: number, shadow: { radius: number; opacity: number }) {
    const b = config.box;
    const hw = b.width / 2;
    const wallTop = b.top === "underside" ? b.height : b.height + 0.15 * b.depth + 1;

    const wood = createWoodTexture(anisotropy);
    const woodMat = this.material(wood, b.woodColor);
    const backMat = this.material(wood, b.woodColor, 0.7);
    const leftTex = createCoverTexture(anisotropy, 3);
    const rightTex = createCoverTexture(anisotropy, 9);
    this.owned.push(wood, leftTex, rightTex);

    // Each surface is a subdivided plane so the baked falloff is smooth.
    this.addSurface("floor", this.plane(b.width, b.depth, 10, 12, (g) => {
      g.rotateX(-Math.PI / 2);
      g.translate(0, 0, -b.depth / 2);
    }, (x, _y, z) => [x / WOOD_TILE, z / WOOD_TILE]), woodMat);

    this.addSurface("back", this.plane(b.width, wallTop, 8, 12, (g) => {
      g.translate(0, wallTop / 2, -b.depth);
    }, (x, y) => [x / WOOD_TILE, y / WOOD_TILE]), backMat);

    this.addSurface("left", this.plane(b.depth, wallTop, 12, 14, (g) => {
      g.rotateY(Math.PI / 2);
      g.translate(-hw, wallTop / 2, -b.depth / 2);
    }, (_x, y, z) => [-z / COVER.width, y / COVER.height]), this.material(leftTex, b.leftCover, 1, "left"));

    this.addSurface("right", this.plane(b.depth, wallTop, 12, 14, (g) => {
      g.rotateY(-Math.PI / 2);
      g.translate(hw, wallTop / 2, -b.depth / 2);
    }, (_x, y, z) => [-z / COVER.width, y / COVER.height]), this.material(rightTex, b.rightCover, 1, "right"));

    if (b.top === "underside") {
      this.addSurface("top", this.plane(b.width, b.depth, 8, 8, (g) => {
        g.rotateX(Math.PI / 2);
        g.translate(0, b.height, -b.depth / 2);
      }, (x, _y, z) => [x / WOOD_TILE, z / WOOD_TILE]), this.material(wood, b.woodColor, 0.45));
    }

    const blob = createBlobTexture();
    const shadowMaterial = new MeshBasicMaterial({
      map: blob,
      color: 0x000000,
      transparent: true,
      opacity: shadow.opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const plane = new PlaneGeometry(2 * shadow.radius, 2 * shadow.radius);
    plane.rotateX(-Math.PI / 2);
    this.contactShadow = new Mesh(plane, shadowMaterial);
    this.contactShadow.name = "contact-shadow";
    this.contactShadow.position.y = 0.005;
    this.contactShadow.renderOrder = 1;
    this.shadowBaseOpacity = shadow.opacity;
    this.owned.push(blob, shadowMaterial, plane);

    this.shadow = {
      mesh: this.contactShadow,
      setCat: (drawn, strength) => {
        this.shadowCatDrawn = drawn;
        this.shadowStrength = Math.min(1, Math.max(0, strength));
        this.syncShadow();
      },
      setWallClip: (halfWidth) => {
        if (halfWidth === null) {
          shadowMaterial.clippingPlanes = null;
        } else {
          // Keeps x >= -halfWidth and x <= +halfWidth (three clips where the signed distance is negative).
          this.shadowPlanes[0]!.constant = halfWidth;
          this.shadowPlanes[1]!.constant = halfWidth;
          shadowMaterial.clippingPlanes = this.shadowPlanes;
        }
        shadowMaterial.needsUpdate = true;
      },
    };
  }

  /**
   * Lambert with the baked room light added as irradiance and the bench rig left out. The two
   * side walls also carry the crossing glow (WALL_GLOW), as emitted light.
   */
  private material(map: Texture, colour: string, tone = 1, wall: Wall | null = null): MeshLambertMaterial {
    const material = new MeshLambertMaterial({ map, color: colour });
    material.color.multiplyScalar(tone * ALBEDO_GAIN);
    material.toneMapped = false;
    const baked = this.baked;
    const glow = wall ? this.wallGlow[wall] : null;
    material.onBeforeCompile = (shader) => {
      shader.uniforms["bakedIntensity"] = baked;
      let vert = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec3 bakedLight;\nvarying vec3 vBakedLight;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBakedLight = bakedLight;");
      let frag = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vBakedLight;\nuniform float bakedIntensity;")
        .replace("#include <lights_fragment_maps>", "#include <lights_fragment_maps>\nirradiance += vBakedLight * bakedIntensity;");
      if (POINT_LIGHTS_ONLY) frag = frag.replace("#include <lights_fragment_begin>", POINT_LIGHTS_ONLY);
      if (glow) {
        shader.uniforms["wallCross"] = glow.cross;
        shader.uniforms["wallCrossColor"] = glow.color;
        shader.uniforms["wallCrossRadius"] = glow.radius;
        vert = vert
          .replace("#include <common>", "#include <common>\nvarying vec3 vShelfWorld;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShelfWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
        frag = frag
          .replace("#include <common>", "#include <common>\nvarying vec3 vShelfWorld;\nuniform vec4 wallCross;\nuniform vec3 wallCrossColor;\nuniform float wallCrossRadius;")
          .replace(
            "#include <emissivemap_fragment>",
            [
              "#include <emissivemap_fragment>",
              "if (wallCross.z > 0.001) {",
              "  float d = length(vec2(vShelfWorld.z - wallCross.x, vShelfWorld.y - wallCross.y));",
              "  float core = exp(-(d * d) / (wallCrossRadius * wallCrossRadius));",
              `  float ringR = wallCross.w * wallCrossRadius * ${WALL_GLOW.ringReach.toFixed(2)};`,
              "  float rd = (d - ringR) / (0.22 * wallCrossRadius);",
              "  float ring = exp(-rd * rd) * (1.0 - wallCross.w);",
              "  totalEmissiveRadiance += wallCrossColor * wallCross.z * (0.75 * core + 0.45 * ring);",
              "}",
            ].join("\n"),
          );
      }
      shader.vertexShader = vert;
      shader.fragmentShader = frag;
    };
    material.customProgramCacheKey = () => `living-frame-shelf-${POINT_LIGHTS_ONLY ? "point" : "all"}-${glow ? "wall" : "plain"}`;
    this.owned.push(material);
    return material;
  }

  /**
   * The crossing to answer on the walls (null: none), the glow's colour (the cat's light colour,
   * or a pale cyan) and the cat's sitting height (for the glow's size). The wall follows it
   * smoothly in `update`.
   */
  setWallGlow(target: WallGlowTarget | null, colour: Color | null, catHeight: number): void {
    this.glowTarget = target;
    if (colour) this.glowColor.copy(colour);
    this.glowRadius = WALL_GLOW.radiusOfHeight * catHeight;
  }

  /**
   * A plane placed by `place`, with world-space UVs and the baked light: brightest at the
   * opening, falling to `backLight` at the back panel, with corner darkening and the cavity
   * above the window fading into darkness.
   */
  private plane(
    w: number, h: number, segW: number, segH: number,
    place: (g: PlaneGeometry) => void,
    uvOf: (x: number, y: number, z: number) => [number, number],
  ): BufferGeometry {
    const b = this.config.box;
    const hw = b.width / 2;
    const g = new PlaneGeometry(w, h, segW, segH);
    place(g);
    const pos = g.getAttribute("position");
    const uv = g.getAttribute("uv");
    const light = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const s = Math.min(1, Math.max(0, -z / b.depth));
      let l = b.backLight + (b.frontLight - b.backLight) * Math.pow(1 - s, 1.6);
      l *= 1 - 0.35 * Math.exp(-Math.max(0, y) / 0.8); // floor corners
      l *= 1 - 0.3 * Math.exp(-Math.max(0, hw - Math.abs(x)) / 0.6); // wall corners
      l *= 1 - 0.3 * Math.exp(-Math.max(0, b.depth + z) / 0.8); // back corners
      l *= 1 - 0.6 * smoothstep(b.height - 2, b.height + 3, y); // cavity above the window
      light[i * 3] = light[i * 3 + 1] = light[i * 3 + 2] = l;
      const [u, v] = uvOf(x, y, z);
      uv.setXY(i, u, v);
    }
    g.setAttribute("bakedLight", new BufferAttribute(light, 3));
    return g;
  }

  private addSurface(name: Surface, geometry: BufferGeometry, material: Material): void {
    const mesh = new Mesh(geometry, material);
    mesh.name = `shelf-${name}`;
    this.surfaces.set(name, mesh);
    this.group.add(mesh);
    this.owned.push(geometry);
  }

  setMode(mode: Backdrop): void {
    this.mode = mode;
    for (const [name, mesh] of this.surfaces) mesh.visible = mode === "shelf" || (mode === "black" && name === "floor");
    this.syncShadow();
  }

  /** "on": baked room light and the contact shadow; "off": neither (only the cat's light). */
  setLighting(preset: LightingPreset): void {
    this.preset = preset;
    this.syncShadow();
  }

  /** The test chart hides the cat, and with it the shadow. */
  setShadowAllowed(allowed: boolean): void {
    this.shadowAllowed = allowed;
    this.syncShadow();
  }

  private syncShadow(): void {
    this.contactShadow.visible = this.shadowAllowed && this.preset === "on" && this.mode !== "none" && this.shadowCatDrawn && this.shadowStrength > 0.01;
    (this.contactShadow.material as MeshBasicMaterial).opacity = this.shadowBaseOpacity * this.shadowStrength;
  }

  /**
   * Very slow brightness drift of the room light so no pixel of the set holds one value for
   * minutes. One uniform; allocation-free.
   */
  update(timeS: number): void {
    const dt = this.lastUpdateS < 0 ? 0 : Math.max(0, Math.min(0.5, timeS - this.lastUpdateS));
    this.lastUpdateS = timeS;
    this.updateWallGlow(dt);
    if (this.preset === "off") {
      this.baked.value = 0;
      return;
    }
    const drift = this.config.lighting.interiorDrift;
    const k = 1 + drift * Math.sin((timeS * 2 * Math.PI) / 97) + drift * 0.5 * Math.sin((timeS * 2 * Math.PI) / 41 + 1.7);
    // Irradiance pi * L makes Lambert's outgoing light L * colour: the earlier unlit look.
    this.baked.value = (Math.PI * k) / ALBEDO_GAIN;
  }

  /** Smoothly follows the crossing target on the wall it names; the other wall fades out. Allocation-free. */
  private updateWallGlow(dt: number): void {
    const k = dt <= 0 ? 1 : 1 - Math.exp(-dt / WALL_GLOW.followSeconds);
    const t = this.glowTarget;
    for (const wall of ["left", "right"] as const) {
      const g = this.wallGlow[wall];
      const v = g.cross.value;
      const on = t !== null && t.side === wall;
      if (on) {
        // Jump to the place when the glow starts; follow it smoothly afterwards.
        if (v.z < 0.002) v.set(t.z, t.y, v.z, t.progress);
        v.x += (t.z - v.x) * k;
        v.y += (t.y - v.y) * k;
        v.w += (t.progress - v.w) * k;
      }
      const target = on ? Math.min(1, Math.max(0, t.glow)) : 0;
      v.z += (target - v.z) * k;
      if (v.z < 0.002) v.z = 0;
      g.color.value.copy(this.glowColor).multiplyScalar(WALL_GLOW.strength);
      g.radius.value = this.glowRadius;
    }
  }

  /** Current wall glow strength per wall (for the panel), 0..1. */
  wallGlowLevel(): { left: number; right: number } {
    return { left: this.wallGlow.left.cross.value.z, right: this.wallGlow.right.cross.value.z };
  }

  dispose(): void {
    this.owned.forEach((r) => r.dispose());
  }
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
