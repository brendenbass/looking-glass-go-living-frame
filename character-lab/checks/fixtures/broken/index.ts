// Bench test fixture, not an entry: the contract 3 example cat with four deliberate faults, so the
// bench's own tests can prove the checks catch them.
// 1. Two unmarked extra Meshes under root (structure, and 4 draw calls in all).
// 2. A DirectionalLight under root (lights).
// 3. A teleport: `paw_wave` snaps the left paw by 60 degrees for one step (continuity).
// 4. Math.random() jitter on the head (determinism).
import { BoxGeometry, DirectionalLight, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from "three";
import type { CharacterInstance, EntryContext } from "../../../src/api";
import { createCat as createExampleCat } from "../../../entries/_example/index";

export const contractVersion = 3;

export function createCat(ctx: EntryContext): CharacterInstance {
  const inner = createExampleCat(ctx);
  const extra = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
  const extra2 = new Mesh(extra.geometry, extra.material);
  inner.root.add(extra, extra2, new DirectionalLight());
  const paw = inner.skeleton.bones.find((b) => b.name === "paw_l");
  const head = inner.skeleton.bones.find((b) => b.name === "head");
  const snap = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 3);
  let pendingSnap = false;
  return {
    root: inner.root,
    skeleton: inner.skeleton,
    update(t, dt) {
      inner.update(t, dt);
      if (pendingSnap && dt > 0 && paw) {
        paw.quaternion.premultiply(snap);
        pendingSnap = false;
      }
      if (head && dt > 0) head.rotateY((Math.random() - 0.5) * 1e-3);
    },
    setLookTarget: (p) => inner.setLookTarget(p),
    play(action) {
      if (action === "paw_wave") pendingSnap = true;
      inner.play(action);
    },
    setMood: (m) => inner.setMood(m),
    currentAction: () => inner.currentAction(),
    crossing: () => inner.crossing?.() ?? null,
    dispose() {
      inner.dispose();
      extra.geometry.dispose();
      extra.material.dispose();
    },
  };
}
