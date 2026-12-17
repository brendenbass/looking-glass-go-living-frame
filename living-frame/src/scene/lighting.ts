/**
 * Light and output exactly as the character bench shows the cat
 * (`character-lab/src/viewer/stage.ts`, imported, not copied):
 *
 * - renderer: Neutral tone mapping, exposure 1, sRGB output, no shadow maps (`configureRenderer`);
 * - "lights on": the bench's dim rig (hemisphere 0.6, warm key 1.6, cool fill 0.3, warm rim 0.8);
 * - "lights off": every rig light at 0, so the cat's own glow and its clamped PointLight are the
 *   only light in the box.
 *
 * The shelf does not take the rig: in "lights on" it keeps the page's own baked room light (see
 * `shelf.ts`), so the box looks as it did; in "lights off" that is switched off too. Both presets
 * let the cat's PointLight fall on the shelf.
 *
 * One addition, kept from the page's earlier lights: the key light swings slowly about its
 * bench direction (default ±9° over 73 s) so no pixel on the display holds one value for
 * minutes (the maker warns about image retention). `?sway=0` keeps it exactly at the bench's.
 */
import { DirectionalLight, Group, HemisphereLight, type Light, type WebGLRenderer } from "three";
import { LIGHTING_LABEL, LIGHTINGS, type Lighting } from "../../../character-lab/src/protocol";
import { STAGE, configureRenderer } from "../../../character-lab/src/viewer/stage";

export { LIGHTINGS, LIGHTING_LABEL, type Lighting };

export interface SwayConfig {
  swayDeg: number;
  swayPeriodS: number;
}

export class StageLighting {
  readonly group = new Group();
  preset: Lighting;
  private readonly key: DirectionalLight;
  private readonly rig: [Light, number][];
  private readonly keyBase: readonly [number, number, number];

  constructor(preset: Lighting, private readonly sway: SwayConfig) {
    this.group.name = "bench-light-rig";
    const L = STAGE.lights;
    const hemi = new HemisphereLight(L.hemisphere.sky, L.hemisphere.ground, L.hemisphere.intensity);
    this.key = new DirectionalLight(L.key.color, L.key.intensity);
    this.keyBase = L.key.position;
    this.key.position.set(...L.key.position);
    const fill = new DirectionalLight(L.fill.color, L.fill.intensity);
    fill.position.set(...L.fill.position);
    const rim = new DirectionalLight(L.rim.color, L.rim.intensity);
    rim.position.set(...L.rim.position);
    // Directional lights aim at their target's world position; the targets stay at the origin
    // as on the bench (only the direction matters).
    this.rig = [
      [hemi, L.hemisphere.intensity],
      [this.key, L.key.intensity],
      [fill, L.fill.intensity],
      [rim, L.rim.intensity],
    ];
    this.group.add(hemi, this.key, fill, rim);
    this.preset = preset;
    this.apply(preset);
  }

  /** Neutral tone mapping, exposure 1, sRGB, no shadow maps: the bench's own settings. */
  static configureRenderer(renderer: WebGLRenderer): void {
    configureRenderer(renderer);
  }

  apply(preset: Lighting): void {
    this.preset = preset;
    for (const [light, on] of this.rig) light.intensity = preset === "on" ? on : 0;
  }

  /** Slow key sway about the bench direction (rotation about the vertical axis). Allocation-free. */
  update(timeS: number): void {
    const { swayDeg, swayPeriodS } = this.sway;
    const a = swayDeg > 0 && swayPeriodS > 0 ? ((swayDeg * Math.PI) / 180) * Math.sin((timeS * 2 * Math.PI) / swayPeriodS) : 0;
    const [x, y, z] = this.keyBase;
    const c = Math.cos(a);
    const s = Math.sin(a);
    this.key.position.set(x * c + z * s, y, -x * s + z * c);
  }
}
