// Bench test fixture, not an entry: the contract 3 example cat that is no ghost: it never clips at
// the walls (every material's clipping planes removed) and stays drawn while away. The walls
// checks must catch both.
import type { Material, Object3D } from "three";
import type { CharacterInstance, EntryContext } from "../../../src/api";
import { createCat as createExampleCat } from "../../../entries/_example/index";

export const contractVersion = 3;

export function createCat(ctx: EntryContext): CharacterInstance {
  const inner = createExampleCat(ctx);
  const unghost = () =>
    inner.root.traverse((o: Object3D) => {
      const m = (o as Object3D & { material?: Material | Material[] }).material;
      if (!m || o.userData.wallEffect) return;
      for (const mat of Array.isArray(m) ? m : [m]) mat.clippingPlanes = [];
      o.visible = true;
    });
  unghost();
  return {
    root: inner.root,
    skeleton: inner.skeleton,
    update(t, dt) {
      inner.update(t, dt);
      if (dt > 0) unghost();
    },
    setLookTarget: (p) => inner.setLookTarget(p),
    play: (a) => inner.play(a),
    setMood: (m) => inner.setMood(m),
    currentAction: () => inner.currentAction(),
    crossing: () => inner.crossing?.() ?? null,
    dispose: () => inner.dispose(),
  };
}
