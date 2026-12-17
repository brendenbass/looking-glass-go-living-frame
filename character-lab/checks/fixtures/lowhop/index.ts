// Bench test fixture, not an entry: the contract 3 example cat that does not really hop through the
// walls: while it crosses, its body is held down at standing height (body_1 lowered by the hop's
// lift). The hop check must fail.
import type { CharacterInstance, EntryContext } from "../../../src/api";
import { createCat as createExampleCat } from "../../../entries/_example/index";

export const contractVersion = 3;

export function createCat(ctx: EntryContext): CharacterInstance {
  const inner = createExampleCat(ctx);
  const body1 = inner.skeleton.bones.find((b) => b.name === "body_1")!;
  const standY = 2.72 * (ctx.targetHeight / 6.4);
  return {
    root: inner.root,
    skeleton: inner.skeleton,
    update(t, dt) {
      inner.update(t, dt);
      const c = inner.crossing?.();
      if (dt > 0 && c && c.progress > 0 && c.progress < 1) body1.position.y = Math.min(body1.position.y, standY);
    },
    setLookTarget: (p) => inner.setLookTarget(p),
    play: (a) => inner.play(a),
    setMood: (m) => inner.setMood(m),
    currentAction: () => inner.currentAction(),
    crossing: () => inner.crossing?.() ?? null,
    dispose: () => inner.dispose(),
  };
}
