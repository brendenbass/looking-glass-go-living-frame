/**
 * Applies `LIGHT_CAPS` to an entry's lights. The viewer and every capture call this after each
 * update, so no entry can wash out the stage: the first `PointLight` is clamped (intensity, range,
 * decay, no shadows); any other light is switched off (and fails the checks).
 */
import type { Object3D, PointLight } from "three";
import { LIGHT_CAPS } from "./api";

interface MaybeLight extends Object3D {
  isLight?: boolean;
  isPointLight?: boolean;
}

export function clampEntryLights(root: Object3D): void {
  let kept = false;
  root.traverse((o) => {
    const l = o as MaybeLight;
    if (!l.isLight) return;
    if (l.isPointLight && !kept) {
      kept = true;
      const p = o as PointLight;
      p.intensity = Math.min(Math.max(0, Number.isFinite(p.intensity) ? p.intensity : 0), LIGHT_CAPS.maxIntensity);
      p.distance = p.distance > 0 && p.distance <= LIGHT_CAPS.maxDistance ? p.distance : LIGHT_CAPS.maxDistance;
      p.decay = LIGHT_CAPS.decay;
      p.castShadow = LIGHT_CAPS.castShadow;
    } else {
      o.visible = false;
    }
  });
}
