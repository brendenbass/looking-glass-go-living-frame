// Bench test fixture, not an entry: the contract 3 example cat whose left front leg swings to and
// fro about a vertical axis through the shoulder, all the time (smoothly, so nothing pops). A
// planted paw_l then skates over the floor while the cat walks: the foot-planting check must fail.
import { Quaternion, Vector3, type Object3D } from "three";
import type { CharacterInstance, EntryContext } from "../../../src/api";
import { createCat as createExampleCat } from "../../../entries/_example/index";

export const contractVersion = 3;

export function createCat(ctx: EntryContext): CharacterInstance {
  const inner = createExampleCat(ctx);
  const arm = inner.skeleton.bones.find((b) => b.name === "arm_l") as Object3D;
  const parentQ = new Quaternion();
  const yaw = new Quaternion();
  const Y = new Vector3(0, 1, 0);
  return {
    root: inner.root,
    skeleton: inner.skeleton,
    update(t, dt) {
      inner.update(t, dt);
      if (!(dt > 0)) return;
      // rotation about the world vertical through the shoulder, expressed in the parent's frame
      inner.root.updateMatrixWorld(true);
      arm.parent!.getWorldQuaternion(parentQ);
      yaw.setFromAxisAngle(Y, 0.12 * Math.sin(t * 9));
      const local = parentQ.clone().invert().multiply(yaw).multiply(parentQ);
      arm.quaternion.premultiply(local);
    },
    setLookTarget: (p) => inner.setLookTarget(p),
    play: (a) => inner.play(a),
    setMood: (m) => inner.setMood(m),
    currentAction: () => inner.currentAction(),
    crossing: () => inner.crossing?.() ?? null,
    dispose: () => inner.dispose(),
  };
}
