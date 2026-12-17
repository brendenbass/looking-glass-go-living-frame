// Bench test fixture, not an entry: the contract 3 example cat lifted 5 mm off the floor by its
// locator (the `root` bone), at rest and always. The ground and locator checks must fail.
import type { CharacterInstance, EntryContext } from "../../../src/api";
import { createCat as createExampleCat } from "../../../entries/_example/index";

export const contractVersion = 3;

export function createCat(ctx: EntryContext): CharacterInstance {
  const inner = createExampleCat(ctx);
  const root = inner.skeleton.bones.find((b) => b.name === "root")!;
  const lift = () => (root.position.y = 0.5);
  lift();
  return {
    root: inner.root,
    skeleton: inner.skeleton,
    update(t, dt) {
      inner.update(t, dt);
      lift();
    },
    setLookTarget: (p) => inner.setLookTarget(p),
    play: (a) => inner.play(a),
    setMood: (m) => inner.setMood(m),
    currentAction: () => inner.currentAction(),
    crossing: () => inner.crossing?.() ?? null,
    dispose: () => inner.dispose(),
  };
}
