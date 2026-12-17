/**
 * Where a cat actually is: world-space bounds of everything it draws (the skinned body posed on
 * the CPU, shells, sprites, points), and a sweep that plays every action to find how far forward
 * an entry ever reaches. The page uses the sweep to keep every action behind the glass; the tests
 * use it to report the room left.
 *
 * Nothing here changes the cat: skinned vertices are posed into a scratch vector, never written.
 */
import { Box3, Vector3, type BufferGeometry, type Object3D, type SkinnedMesh } from "three";
import { CONTRACT2_ACTIONS, type CharacterFactory, type CharacterInstance, type Contract2Action, type EntryContext } from "../../../character-lab/src/api";
import { MOODS, isResting } from "../contract";

/** The sweep is for contract 2 cats (they stay on one spot), so it plays their twelve actions. */
type ActionId = Contract2Action;
const ACTIONS: readonly Contract2Action[] = CONTRACT2_ACTIONS;

interface Drawable extends Object3D {
  isSkinnedMesh?: boolean;
  isMesh?: boolean;
  isPoints?: boolean;
  isSprite?: boolean;
  geometry?: BufferGeometry;
}

const _v = new Vector3();
const _s = new Vector3();
const _box = new Box3();

/** Expands `out` by every visible drawable under `root`, in world coordinates. Updates world matrices first. */
export function expandByDrawables(root: Object3D, out: Box3): Box3 {
  root.updateMatrixWorld(true);
  root.traverseVisible((o) => {
    const d = o as Drawable;
    if (d.isSkinnedMesh && d.geometry) {
      const mesh = o as SkinnedMesh;
      const pos = d.geometry.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        mesh.getVertexPosition(i, _v);
        out.expandByPoint(_v.applyMatrix4(mesh.matrixWorld));
      }
    } else if ((d.isMesh || d.isPoints) && d.geometry) {
      if (d.geometry.boundingBox === null) d.geometry.computeBoundingBox();
      if (d.geometry.boundingBox) out.union(_box.copy(d.geometry.boundingBox).applyMatrix4(o.matrixWorld));
    } else if (d.isSprite) {
      o.getWorldPosition(_v);
      o.getWorldScale(_s);
      const half = Math.max(Math.abs(_s.x), Math.abs(_s.y)) / 2;
      out.expandByPoint(_s.set(_v.x - half, _v.y - half, _v.z - half));
      out.expandByPoint(_s.set(_v.x + half, _v.y + half, _v.z + half));
    }
  });
  return out;
}

export interface ReachReport {
  /** Frontmost z of the cat in its rest pose, cm, with its root at the origin (root-local). */
  restFront: number;
  /** Furthest forward z any part reached during the sweep (root-local cm), and during which action. */
  maxFront: number;
  maxFrontAction: ActionId;
  /** Furthest forward per action (root-local cm). */
  perAction: Record<ActionId, number>;
  /** Lowest point during the sweep (cm above the board) and the overall extent. */
  minY: number;
  maxY: number;
  maxAbsX: number;
  samples: number;
}

/** Fixed step of the sweep (the bench's simulation step) and how often bounds are sampled. */
const SWEEP_DT = 1 / 60;
const SAMPLE_EVERY = 3;
const ONE_SHOT_MAX_S = 4;
const RESTING_RUN_S = 3;

/**
 * Plays the 12 contract 2 actions on a fresh instance, one after another, cycling the five moods and
 * alternating a look target straight out through the glass with none, and records how far
 * forward any part of the cat reaches. `wake` starts from `curl_sleep`, `peek` from `hide`, as in
 * the bench's pose protocol. A generator: it yields after each action, so a page can spread
 * the work over several tasks. The instance is disposed at the end.
 */
export function* reachSweep(factory: CharacterFactory, ctx: EntryContext, lookPoint: Vector3): Generator<ActionId, ReachReport> {
  const cat = factory(ctx);
  const box = new Box3();
  let time = 0;
  let samples = 0;
  let current: ActionId = "idle";
  const perAction = {} as Record<ActionId, number>;
  let maxFront = -Infinity;
  let maxFrontAction: ActionId = "idle";
  let minY = Infinity;
  let maxY = -Infinity;
  let maxAbsX = 0;
  try {
    const rest = expandByDrawables(cat.root, new Box3()).max.z;
    const sample = (): void => {
      box.makeEmpty();
      expandByDrawables(cat.root, box);
      if (box.isEmpty()) return;
      samples++;
      perAction[current] = Math.max(perAction[current] ?? -Infinity, box.max.z);
      if (box.max.z > maxFront) {
        maxFront = box.max.z;
        maxFrontAction = current;
      }
      minY = Math.min(minY, box.min.y);
      maxY = Math.max(maxY, box.max.y);
      maxAbsX = Math.max(maxAbsX, Math.abs(box.min.x), Math.abs(box.max.x));
    };
    const run = (seconds: number, until?: () => boolean): void => {
      const steps = Math.round(seconds / SWEEP_DT);
      for (let k = 1; k <= steps; k++) {
        time += SWEEP_DT;
        cat.update(time, SWEEP_DT);
        if (k % SAMPLE_EVERY === 0) sample();
        if (until?.()) return;
      }
    };
    cat.setMood("calm");
    cat.play("idle");
    run(1);
    for (let i = 0; i < ACTIONS.length; i++) {
      const action = ACTIONS[i]!;
      cat.setMood(MOODS[i % MOODS.length]!);
      cat.setLookTarget(i % 2 === 0 ? lookPoint : null);
      const setup: ActionId | null = action === "wake" ? "curl_sleep" : action === "peek" ? "hide" : null;
      if (setup) {
        current = setup;
        cat.play(setup);
        run(RESTING_RUN_S);
      }
      current = action;
      cat.play(action);
      if (isResting(action)) {
        run(RESTING_RUN_S);
      } else {
        let saw = false;
        let after = 0;
        run(ONE_SHOT_MAX_S, () => {
          const now = cat.currentAction();
          if (now === action) saw = true;
          else if (saw || isResting(now)) after += SWEEP_DT;
          return after >= 0.4;
        });
      }
      // Back to idle; the way out still counts as part of this action.
      cat.play("idle");
      run(0.6);
      yield action;
    }
    return { restFront: rest, maxFront, maxFrontAction, perAction, minY, maxY, maxAbsX, samples };
  } finally {
    cat.dispose();
  }
}

/** Runs the whole sweep at once (tests, or when a page does not need to spread it out). */
export function measureReach(factory: CharacterFactory, ctx: EntryContext, lookPoint: Vector3): ReachReport {
  const gen = reachSweep(factory, ctx, lookPoint);
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
  }
}

/** Frontmost z of a live instance right now (world cm). */
export function frontOf(instance: CharacterInstance): number {
  return expandByDrawables(instance.root, new Box3()).max.z;
}
