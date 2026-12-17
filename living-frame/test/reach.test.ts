import { Box3, Mesh, SkinnedMesh, Vector3, type Object3D } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { CONTRACT2_ACTIONS, type EntryModule } from "../../character-lab/src/api";
import { createStubCanvas } from "../../character-lab/checks/canvas-stub";
import { makeEntryContext } from "../../character-lab/src/context";
import { SEED } from "../../character-lab/src/protocol";
import { measureReach } from "../src/cat/bounds";
import { CatHost } from "../src/cat/host";
import { defaultConfig } from "../src/config";
import type { ContactShadowControl, WallGlowTarget } from "../src/scene/shelf";

// The bench's own contract 2 example (a test fixture there, never an entry): a glob keeps the
// type-checker out of its files, which follow the bench's settings.
const contract2Fixture = import.meta.glob<EntryModule>("../../character-lab/checks/fixtures/contract2/index.ts");

async function loadFixture(): Promise<EntryModule> {
  const load = Object.values(contract2Fixture)[0];
  if (!load) throw new Error("the bench's contract 2 fixture was not found");
  return load();
}

/** A contact shadow that records what the host tells it. */
function fakeShadow() {
  const s = {
    mesh: new Mesh(),
    drawn: true,
    strength: 1,
    clip: undefined as number | null | undefined,
    setCat(drawn: boolean, strength: number) {
      s.drawn = drawn;
      s.strength = strength;
    },
    setWallClip(halfWidth: number | null) {
      s.clip = halfWidth;
    },
  };
  return s satisfies ContactShadowControl;
}

const cfg = defaultConfig();
const STAGE = { width: cfg.box.width, height: cfg.box.height, depth: cfg.box.depth };
const hosts: CatHost[] = [];

function makeHost(over: Partial<ConstructorParameters<typeof CatHost>[0]> = {}) {
  const shadow = fakeShadow();
  const host = new CatHost({
    setback: cfg.cat.setback,
    forwardLimit: cfg.cat.forwardLimit,
    viewerPoint: new Vector3(0, cfg.lookingGlass.targetY, cfg.reflex.defaultDistanceM * 100),
    stage: STAGE,
    height: cfg.cat.height,
    shadow,
    createCanvas: createStubCanvas,
    ...over,
  });
  hosts.push(host);
  return { host, shadow };
}

afterEach(() => {
  for (const h of hosts.splice(0)) h.dispose();
});

/** Top of the body mesh (the shells excluded), world cm: the sitting height at rest. */
function bodyTop(root: Object3D): number {
  root.updateMatrixWorld(true);
  let top = -Infinity;
  const v = new Vector3();
  root.traverse((o) => {
    if (!(o instanceof SkinnedMesh) || o.userData["shell"] === true) return;
    const n = o.geometry.getAttribute("position").count;
    for (let i = 0; i < n; i++) top = Math.max(top, o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).y);
  });
  return top;
}

function run(host: CatHost, seconds: number, each?: () => void): void {
  for (let t = 0; t < seconds; t += 1 / 60) {
    host.step(1 / 60);
    each?.();
  }
}

describe("contract 2 cats keep their placement (they stay on one spot)", () => {
  it("the bench's contract 2 example keeps every one of its 12 actions within the forward limit at the default setback", async () => {
    const mod = await loadFixture();
    const report = measureReach(mod.createCat, makeEntryContext(SEED, createStubCanvas), new Vector3(0, cfg.lookingGlass.targetY, cfg.reflex.defaultDistanceM * 100));
    expect(Object.keys(report.perAction).sort()).toEqual([...CONTRACT2_ACTIONS].sort());
    // The host puts the rest-pose front at the setback: root z = setback - restFront.
    const rootZ = cfg.cat.setback - report.restFront;
    const furthest = rootZ + report.maxFront;
    expect(cfg.cat.setback).toBe(0);
    expect(furthest).toBeLessThanOrEqual(cfg.cat.forwardLimit);
    expect(report.minY).toBeGreaterThan(-0.05);
  });

  it("entry-b loads as contract 2: front at the setback, 7 cm whatever the size setting, no wall clip, walking actions ignored", async () => {
    const { host, shadow } = makeHost({ height: 5 });
    await host.load("entry-b");
    expect(host.status).toBe("ready");
    expect(host.contract).toBe(2);
    expect(host.builtHeight).toBe(7);
    expect(host.holderZ).toBeCloseTo(cfg.cat.setback - host.restFront, 6);
    expect(shadow.clip).toBeNull();
    expect(shadow.drawn).toBe(true);
    host.play("go_back");
    host.play("leave_left");
    run(host, 0.5);
    expect(host.currentAction()).toBe("idle");
    expect(host.where()?.spot).toBe("home");
  });
});

describe("contract 3 cats (the cat walks)", () => {
  it("_example loads as contract 3 at the stage origin, with the page's stage and the chosen sitting height", async () => {
    const { host, shadow } = makeHost();
    await host.load("_example");
    expect(host.contract).toBe(3);
    expect(host.holderZ).toBe(0);
    expect(host.reach).toBeNull();
    expect(host.furthestZ).toBeNull();
    expect(shadow.clip).toBeCloseTo(STAGE.width / 2, 6);
    expect(bodyTop(host.instance!.root)).toBeGreaterThan(7 * 0.95);
    expect(bodyTop(host.instance!.root)).toBeLessThan(7 * 1.05);
    const w = host.where()!;
    expect(w.spot).toBe("home");
    expect(w.drawn).toBe(true);
    expect(Math.abs(w.headingDeg)).toBeLessThan(10);
    // Its front is at the glass at home (the entry's job): within 4 % of its height.
    expect(Math.abs(new Box3().setFromObject(host.instance!.root).max.z)).toBeLessThan(1.5);
  });

  it("a new size rebuilds the cat at that sitting height", async () => {
    const { host } = makeHost();
    await host.load("_example");
    const first = host.instance;
    await host.setHeight(5);
    expect(host.instance).not.toBe(first);
    expect(host.builtHeight).toBe(5);
    const top = bodyTop(host.instance!.root);
    expect(top).toBeGreaterThan(5 * 0.95);
    expect(top).toBeLessThan(5 * 1.05);
  });

  it("Cat front nudges the holder in z only, clamped to -3..+2 cm", async () => {
    const { host } = makeHost();
    await host.load("_example");
    host.setSetback(-1.2);
    expect(host.holder.position.toArray()).toEqual([0, 0, -1.2]);
    host.setSetback(-8);
    expect(host.holderZ).toBe(-3);
    host.setSetback(5);
    expect(host.holderZ).toBe(2);
  });

  it("walks to a spot; the shadow follows the root bone and fades while it floats", async () => {
    const { host, shadow } = makeHost();
    await host.load("_example");
    host.play("go_left");
    run(host, 10);
    const w = host.where()!;
    expect(w.spot).toBe("left");
    expect(host.currentAction()).toBe("idle");
    expect(shadow.mesh.position.x).toBeCloseTo(w.x, 5);
    expect(shadow.strength).toBeCloseTo(1, 3);
    let weakest = 1;
    host.play("float");
    run(host, 6, () => (weakest = Math.min(weakest, shadow.strength)));
    expect(weakest).toBeLessThan(0.7);
    expect(shadow.strength).toBeGreaterThan(0.95);
  });

  it("leaves through a wall: crossing() is reported (and mapped onto the scene's wall), then nothing is drawn and the shadow hides", async () => {
    const { host, shadow } = makeHost();
    await host.load("_example");
    host.setSetback(-1); // the crossing point must follow the holder
    const out: WallGlowTarget = { side: "right", z: 0, y: 0, glow: 0, progress: 0 };
    let seen: WallGlowTarget | null = null;
    let maxGlow = 0;
    host.play("leave_left");
    run(host, 10, () => {
      const c = host.crossingTarget(out);
      if (c) {
        maxGlow = Math.max(maxGlow, c.glow);
        if (!seen) seen = { ...c };
        expect(c.side).toBe("left");
        const raw = host.where()!.crossing!;
        expect(c.z).toBeCloseTo(raw.point.z - 1, 5);
        expect(c.y).toBeCloseTo(raw.point.y, 5);
      }
    });
    expect(seen).not.toBeNull();
    expect(maxGlow).toBeGreaterThan(0.3);
    expect(host.currentAction()).toBe("away");
    expect(host.where()!.drawn).toBe(false);
    expect(host.drawsSomething()).toBe(false);
    expect(shadow.drawn).toBe(false);
    expect(host.crossingTarget(out)).toBeNull();
    // And comes back in.
    host.play("enter_right");
    run(host, 10);
    expect(host.where()!.spot).toBe("home");
    expect(shadow.drawn).toBe(true);
  });
});
