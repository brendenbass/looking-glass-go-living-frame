import type { Bone, SkinnedMesh } from "three";
import { describe, expect, it } from "vitest";
import type { CharacterInstance, EntryModule } from "../../character-lab/src/api";
import { createStubCanvas } from "../../character-lab/checks/canvas-stub";
import { makeEntryContext } from "../../character-lab/src/context";
import { SEED, SIM_DT } from "../../character-lab/src/protocol";
import { GO_WINDOW } from "../src/config";
import script from "../../weather-show/show-timeline.json";
import { BEAM_NARROW, LOAD_REACH, hologramStateAt, parseShowTimeline } from "../src/scene/showTimeline";
import { WEATHER_LAYOUT } from "../src/scene/weather";

// The cat itself, as the page builds it (a glob keeps the type-checker out of the entry's files).
const emberEntry = import.meta.glob<EntryModule>("../../character-lab/entries/ember/index.ts");

type ShowCat = CharacterInstance & {
  playExtra(name: string): boolean;
  setShow(s: { home?: { x: number; z: number } | null; periodS?: number | null; leaveZ?: number | null }): boolean;
  tapButton(): { x: number; z: number; radius: number; paw: string };
};

const STAGE = { width: GO_WINDOW.width, height: GO_WINDOW.height, depth: 8 };
const TL = parseShowTimeline(script, 14);
const H = script.hologram;
const CYCLE = script.cycleFrames;
const page = new URLSearchParams(script.page);
// While the cat is on stage the projector stands parked beside it (`hologram.park`); its loading
// light is the beam built for its own place (`puckX`, `puckZ`), moved with it.
const OWN = { x: Number(page.get("puckX")), z: Number(page.get("puckZ")) };
const PARK = H.park;

// The puck as weather.ts builds it: its lathe profile (radius, height) and four lugs (radial 0.42,
// tangential 0.34, 0.18 high, centred 1.38 from the axis at 45 degrees).
const PROFILE: [number, number][] = [[0, 0], [1.25, 0], [1.3, 0.04], [1.3, 0.2], [1.24, 0.25], [1.1, 0.27], [1.06, 0.36], [1.0, 0.42], [0.62, 0.44], [0.56, 0.48], [0.44, 0.5], [0.36, 0.46], [0.3, 0.45], [0, 0.45]];
function segDist(px: number, py: number, a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}
/** Signed distance (cm) from a point to the puck standing at (cx, cz) with its base at height `base`. */
function puckDistance(x: number, y0: number, z: number, cx: number, cz: number, base: number): number {
  const y = y0 - base;
  const lx = x - cx, lz = z - cz;
  const r = Math.hypot(lx, lz);
  let d = Infinity;
  let rMax = 0;
  for (let i = 0; i < PROFILE.length - 1; i++) {
    const a = PROFILE[i]!, b = PROFILE[i + 1]!;
    d = Math.min(d, segDist(r, y, a, b));
    if ((a[1] <= y && y < b[1]) || (b[1] <= y && y < a[1])) rMax = Math.max(rMax, a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
  }
  if (y >= 0 && r < rMax) d = -d;
  for (let i = 0; i < 4; i++) {
    const ang = Math.PI / 4 + (i * Math.PI) / 2;
    const ux = Math.cos(ang), uz = Math.sin(ang);
    const qx = Math.abs(lx * ux + lz * uz - 1.38) - 0.21, qz = Math.abs(-lx * uz + lz * ux) - 0.17, qy = Math.abs(y - 0.09) - 0.09;
    d = Math.min(d, Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0));
  }
  return d;
}
// The loading light: a short narrow ray up from the lens (LOAD_REACH of the beam's height, which runs
// from the lens to the number's lower part at about 8.1 cm).
const LENS_Y = WEATHER_LAYOUT.puck.height - 0.02;
const BEAM_TOP = { y: 8.1, z: WEATHER_LAYOUT.number.z };
const beamR = (h: number) => 0.14 + (2.3 - 0.14) * h * BEAM_NARROW;

async function showCat(): Promise<ShowCat> {
  const mod = await Object.values(emberEntry)[0]!();
  const cat = mod.createCat(makeEntryContext(SEED, createStubCanvas, undefined, { targetHeight: 7, stage: STAGE })) as ShowCat;
  expect(cat.setShow({ home: script.cat.home, periodS: script.cat.breathFrames / script.fps, leaveZ: script.cat.leaveZ })).toBe(true);
  return cat;
}

/** Bone world matrices, flattened (the pose as drawn). */
function pose(cat: ShowCat): number[] {
  cat.root.updateMatrixWorld(true);
  return cat.skeleton.bones.flatMap((b: Bone) => [...b.matrixWorld.elements]);
}
const largestDiff = (a: number[], b: number[]) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i]!)), 0);

describe("ember in the weather show (step 3; offline only)", () => {
  it("refuses bad show settings and changes nothing", async () => {
    const cat = await showCat();
    expect(cat.setShow({ periodS: -1 })).toBe(false);
    expect(cat.setShow({ home: { x: Number.NaN, z: 0 } })).toBe(false);
    expect(cat.setShow({ leaveZ: 2 })).toBe(false);
    cat.dispose();
  });

  it("sits at its show home (the standard right spot, front at the glass) at once, and its doze repeats exactly every breath", async () => {
    expect(script.cat.home).toEqual({ x: 1.485, z: 0 });
    const cat = await showCat();
    const at = (n: string) => {
      cat.root.updateMatrixWorld(true);
      return cat.skeleton.bones.find((b: Bone) => b.name === n)!.getWorldPosition(cat.root.position.clone());
    };
    expect(at("paw_l").x + at("paw_r").x).toBeCloseTo(2 * script.cat.home.x, 2);
    let t = 0;
    const run = (frames: number) => {
      for (let i = 0; i < 2 * frames; i++) cat.update((t += SIM_DT), SIM_DT);
    };
    cat.play("curl_sleep");
    run(600);
    expect(cat.currentAction()).toBe("curl_sleep");
    const a = pose(cat);
    run(script.cat.breathFrames);
    expect(largestDiff(a, pose(cat))).toBeLessThan(1e-9);
    // and not after half a breath (it does breathe)
    run(script.cat.breathFrames / 2);
    expect(largestDiff(a, pose(cat))).toBeGreaterThan(1e-3);
    cat.dispose();
  });

  it("through a whole cycle: taps the button's centre, keeps clear of the risen projector and its loading light, and comes home to the very pose it left", async () => {
    const cat = await showCat();
    const meshes: Record<string, SkinnedMesh> = {};
    cat.root.traverse((o) => {
      if ((o as SkinnedMesh).isSkinnedMesh) meshes[o.name] = o as SkinnedMesh;
    });
    const v = cat.root.position.clone();
    /** The smallest distance from each drawn surface (the body, and its glow `halo`) to the metal and to the loading light. */
    const clearance = (f: number) => {
      const st = hologramStateAt(TL, (CYCLE + f) / TL.fps);
      const base = -(WEATHER_LAYOUT.puck.height + 0.08) * (1 - st.rise);
      const out: Record<string, { metal: number; light: number; widest: number }> = {};
      cat.root.updateMatrixWorld(true);
      for (const name of ["body", "halo"]) {
        const m = meshes[name]!;
        m.skeleton.update();
        let metal = Infinity, light = Infinity, widest = Infinity;
        const n = m.geometry.getAttribute("position").count;
        for (let i = 0; i < n; i++) {
          m.getVertexPosition(i, v);
          v.applyMatrix4(m.matrixWorld);
          if (v.y > 3 || Math.hypot(v.x - PARK.x, v.z - PARK.z) > 4) continue;
          metal = Math.min(metal, puckDistance(v.x, v.y, v.z, PARK.x, PARK.z, base));
          // the same puck against the wall it could stand nearest the middle of (the sitting cat's tail): for the record
          widest = Math.min(widest, puckDistance(v.x, v.y, v.z, -2.3, PARK.z, 0));
          const h = (v.y - (LENS_Y + base)) / (BEAM_TOP.y - LENS_Y);
          if (st.light > 0 && h > 0 && h < LOAD_REACH) light = Math.min(light, Math.hypot(v.x - PARK.x, v.z - (PARK.z + (BEAM_TOP.z - OWN.z) * h)) - beamR(h));
        }
        out[name] = { metal, light, widest };
      }
      return out;
    };
    let t = 0;
    let idleRun = 0;
    let waiting: { play: string; need: number } | null = null;
    let button: ReturnType<ShowCat["tapButton"]> | null = null;
    const starts: number[][] = [];
    let nearestTap = Infinity;
    const min = { body: { metal: Infinity, light: Infinity }, halo: { metal: Infinity, light: Infinity } };
    const sitting = { body: Infinity, halo: Infinity };
    let awayAt = -1;
    let homeAt = -1;
    const actions = new Set<string>();
    cat.play("curl_sleep");
    for (let cycle = 0; cycle < 2; cycle++) {
      for (let f = 0; f < CYCLE; f++) {
        if (f === 0) {
          starts.push(pose(cat));
          if (cycle === 1) button = cat.tapButton();
        }
        for (const e of script.cat.events) {
          if (e.at !== f) continue;
          if ("afterIdle" in e) waiting = { play: e.play, need: e.afterIdle as number };
          else if (e.play === "tap") cat.playExtra("tap");
          else cat.play(e.play as never);
          if ("afterIdle" in e) idleRun = 0;
        }
        if (waiting && idleRun >= waiting.need) {
          if (cycle === 1) homeAt = f;
          cat.play(waiting.play as never);
          waiting = null;
        }
        for (let i = 0; i < 2; i++) cat.update((t += SIM_DT), SIM_DT);
        const act = cat.currentAction();
        idleRun = act === "idle" ? idleRun + 1 : 0;
        if (cycle !== 1) continue;
        actions.add(act);
        if (act === "away" && awayAt < 0) awayAt = f;
        // the projector is up from the rise until it sinks; the cat is on stage until it has gone
        if (f >= H.rise[0]! && f < H.sink[1]! && act !== "away" && f % 2 === 0) {
          const c = clearance(f);
          for (const k of ["body", "halo"] as const) {
            min[k].metal = Math.min(min[k].metal, c[k]!.metal);
            min[k].light = Math.min(min[k].light, c[k]!.light);
          }
        }
        // the sitting cat after the tap, against the place nearest the wall: why the projector waits for it to get up
        if (f > H.buttonUp[1]! && f < script.cat.events.find((e) => e.play.startsWith("leave"))!.at && f % 4 === 0) {
          const c = clearance(f);
          sitting.body = Math.min(sitting.body, c.body!.widest);
          sitting.halo = Math.min(sitting.halo, c.halo!.widest);
        }
        if (button && f > 290 && f < 400) {
          cat.root.updateMatrixWorld(true);
          const paw = cat.skeleton.bones.find((b: Bone) => b.name === button!.paw)!;
          paw.getWorldPosition(v);
          nearestTap = Math.min(nearestTap, Math.hypot(v.x - button.x, v.z - button.z));
        }
      }
      expect(waiting).toBe(null);
    }
    starts.push(pose(cat));
    const r = (x: number) => Math.round(x * 100) / 100;
    console.log(`[show placement] button at (${r(button!.x)}, ${r(button!.z)}); projector parked at (${PARK.x}, ${PARK.z}), rising ${H.rise[0]}-${H.rise[1]}; gone at ${awayAt}, curl_sleep at ${homeAt}`);
    console.log(`[show placement] cat to metal: body ${r(min.body.metal)} halo ${r(min.halo.metal)}; to the loading light: body ${r(min.body.light)} halo ${r(min.halo.light)}; sitting cat to a puck at x -2.3: body ${r(sitting.body)} halo ${r(sitting.halo)}`);
    // gone through the right wall, and back by the left (the actions it reported)
    expect(actions.has("leave_right")).toBe(true);
    expect(actions.has("away")).toBe(true);
    expect(actions.has("enter_left")).toBe(true);
    // gone before the projector glides; home and curled up well before the cycle ends
    expect(awayAt).toBeGreaterThan(0);
    expect(awayAt).toBeLessThan(H.glide[0]! - 5);
    expect(homeAt).toBeLessThan(CYCLE - 200);
    // the tap lands on the button's centre
    expect(nearestTap).toBeLessThan(0.005);
    // the risen projector: the cat's surface at least 0.5 cm from the metal, its glow at least 0.2 cm, and both clear of the loading light
    expect(min.body.metal).toBeGreaterThan(0.5);
    expect(min.halo.metal).toBeGreaterThan(0.2);
    expect(min.body.light).toBeGreaterThan(0.5);
    expect(min.halo.light).toBeGreaterThan(0.2);
    // the sitting cat's tail leaves no room for the puck on its left at this depth, even against the wall
    expect(sitting.body).toBeLessThan(0.5);
    // the filmed cycle ends in the pose it began with (to a few micrometres)
    expect(largestDiff(starts[1]!, starts[2]!)).toBeLessThan(0.002);
    cat.dispose();
  }, 120_000);
});
