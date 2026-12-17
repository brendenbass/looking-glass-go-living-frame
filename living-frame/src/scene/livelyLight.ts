/**
 * The lively village's light on the shelf (hologram-scene, L6b; PLAN-village.md, section 5): what
 * glows lights the bookshelf. By night every street lamp and every house's lit windows throw their
 * warm light on the red book, the green book, the back wall and the board, and the balloon's burner
 * goes with the balloon (snowGlobe.ts moves it each frame, its strength the flame's); by day the
 * bright snow throws a cool light up on them. As the nativity's light pass does it: one three.js
 * point light a source, on the shelf's own lit material only (the scene's meshes are unlit), the
 * strengths set so the book beside a source reaches about grey 60 to 90 in the views.
 */
import { Color, PointLight } from "three";
import type { V3 } from "./globeLayout";

export const SHELF_LIGHT = {
  /** A street lamp (its lantern's warm colour), and how far it reaches before fading out (cm; 0: no cut-off). */
  lamp: 8,
  lampColor: [1.0, 0.68, 0.38] as [number, number, number],
  /** A house's lit windows together (one light a house, at its windows' middle, a little out from the wall). */
  window: 2.6,
  windowColor: [1.0, 0.6, 0.26] as [number, number, number],
  /** The burner at full flame; its pilot's rest lights the shelf at `burnerRest` of its own share, so the bursts are what shows on the books. */
  burner: 40,
  burnerRest: 0.35,
  burnerColor: [1.0, 0.6, 0.25] as [number, number, number],
  /** By day: the snow's cool light, from low over the slope near each book. */
  snow: 40,
  snowColor: [0.8, 0.87, 1.0] as [number, number, number],
  snowAt: [[-2.4, 0.9, -2.2], [2.4, 0.9, -2.2]] as V3[],
} as const;

/** The steady shelf lights of the lively village (the burner's is made and moved by snowGlobe.ts). */
export function livelyShelfLights(night: boolean, lamps: V3[], windows: { c: V3; normal: V3 }[]): PointLight[] {
  const out: PointLight[] = [];
  if (night) {
    for (const h of lamps) {
      const l = new PointLight(new Color(...SHELF_LIGHT.lampColor), SHELF_LIGHT.lamp, 0, 2);
      l.position.set(h[0], h[1], h[2]);
      out.push(l);
    }
    // one light a building: the middle of its windows (each building's windows are listed together), out from its walls
    const groups: { c: V3; normal: V3 }[][] = [];
    for (const w of windows) {
      const g = groups.find((q) => Math.hypot(q[0]!.c[0] - w.c[0], q[0]!.c[2] - w.c[2]) < 1.2);
      if (g) g.push(w);
      else groups.push([w]);
    }
    for (const g of groups) {
      const c: V3 = [0, 0, 0];
      for (const w of g) for (let k = 0; k < 3; k++) c[k] = c[k]! + (w.c[k]! + w.normal[k]! * 0.15) / g.length;
      const l = new PointLight(new Color(...SHELF_LIGHT.windowColor), SHELF_LIGHT.window, 0, 2);
      l.position.set(c[0], c[1], c[2]);
      out.push(l);
    }
  } else {
    for (const at of SHELF_LIGHT.snowAt) {
      const l = new PointLight(new Color(...SHELF_LIGHT.snowColor), SHELF_LIGHT.snow, 0, 2);
      l.position.set(at[0], at[1], at[2]);
      out.push(l);
    }
  }
  return out;
}
