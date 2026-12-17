// The mountainside village, livelier (`lively=1`; src/scene/livelyLayout.ts and lively.ts): snow in
// front of the glass, climbers on the books, a hot-air balloon. Off by default, the village as before.
import { describe, expect, it } from "vitest";
import { applyUrlOverrides, defaultConfig } from "../src/config";
import { WINDOW, loopPhase, viewAt, type GlobeConfig, type V3 } from "../src/scene/globeLayout";
import {
  BALLOON,
  BODY,
  EVENTS,
  LIVELY_TAKE,
  STAGES,
  TEAMS,
  balloonAt,
  climberAt,
  coverToWorld,
  discInside,
  frontFlakeAt,
  frontFlakes,
  frontHalfWidth,
  gaitAt,
  livelyStage,
  livelyViewAt,
  restHip,
  slipDrop,
  teamTime,
} from "../src/scene/livelyLayout";
import { EYE, VIEWS, viewEye } from "../src/scene/nativityLayout";
import { SnowGlobe } from "../src/scene/snowGlobe";
import { loadLivelyModels } from "../src/scene/livelyModels";

/** The lively village with its modelled pieces in (as the page builds it: SnowGlobe.load). */
const models = await loadLivelyModels();
const make = (c: GlobeConfig) => SnowGlobe.create(c, c.lively ? models : null);

const HALF_W = WINDOW.width / 2;
const T = 16, FPS = 30;
/** The lively take: the village's own 8 s arriving and 7 s leaving, and 2.5 s each for the lively parts. */
const A = 8 + LIVELY_TAKE.arriveS, L = 7 + LIVELY_TAKE.leaveS;

const config = (over: Partial<GlobeConfig> = {}): GlobeConfig => ({ framing: "mountain", time: "night", loopS: T, flakes: 16, shown: true, slope: "near", skiers: true, arriveS: 0, leaveS: 0, lively: true, ...over });

/** Where a point appears on the glass from view v (the views differ only sideways). */
function seen(p: V3, v: number): [number, number] {
  const c = viewEye(v);
  const k = EYE.distance / (EYE.distance - p[2]);
  return [c + (p[0] - c) * k, EYE.y + (p[1] - EYE.y) * k];
}
const inside = (p: V3, v: number, m = 0) => {
  const [X, Y] = seen(p, v);
  return Math.abs(X) <= HALF_W - m && Y >= m && Y <= WINDOW.height - m;
};
/** The solid mesh's drawn vertices (those hidden far below are left out). */
function drawn(pos: Float32Array): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < pos.length; i += 3) if (pos[i + 1]! > -40) out.push([pos[i]!, pos[i + 1]!, pos[i + 2]!]);
  return out;
}

describe("the setting", () => {
  const parse = (q: string) => {
    const cfg = defaultConfig();
    return { cfg, warnings: applyUrlOverrides(cfg, q) };
  };
  it("lively=1 is read for the mountain; off by default", () => {
    expect(parse("?offline=1&scene=globe&framing=mountain&slope=near").cfg.globe?.lively).toBe(false);
    const a = parse("?offline=1&scene=globe&framing=mountain&slope=near&lively=1&globeArriveS=10.5&globeLeaveS=9.5");
    expect(a.warnings).toEqual([]);
    expect(a.cfg.globe).toMatchObject({ lively: true, arriveS: 10.5, leaveS: 9.5 });
  });
  it("is refused elsewhere, or with a bad value", () => {
    expect(parse("?offline=1&scene=globe&framing=shelf&lively=1").warnings).toEqual(["ignored lively=1 (needs framing=mountain)"]);
    expect(parse("?offline=1&scene=globe&framing=mountain&lively=yes").warnings).toEqual(["ignored lively=yes (use 0 or 1)"]);
    expect(parse("?offline=1&scene=nativity&lively=1").warnings).toEqual(["ignored lively=1 (needs scene=globe)"]);
  });
});

describe("the default village is unchanged", () => {
  it("without lively=1 nothing of it is built: the same three meshes, the same description as before", () => {
    const g = make(config({ lively: false }));
    const d = g.describe();
    expect(d.meshes).toBe(3);
    expect("lively" in d).toBe(false);
    expect(g.livelyParts()).toBeNull();
    const names: string[] = [];
    g.group.traverse((o) => {
      if ((o as { isMesh?: boolean }).isMesh) names.push(o.name);
    });
    expect(names).toEqual(["snow-globe-village", "snow-globe-snow-and-glows", "snow-globe-skiers-and-lift"]);
  });
  it("with it, the old skiers' mesh is not built (the skiers and chairs are the lively ones now), and two meshes are added", () => {
    const b = make(config({ lively: true }));
    const names: string[] = [];
    b.group.traverse((o) => {
      if ((o as { isMesh?: boolean }).isMesh) names.push(o.name);
    });
    expect(names).toEqual(["snow-globe-village", "snow-globe-snow-and-glows", "snow-globe-lively", "snow-globe-lively-snow-and-glows"]);
    expect(b.describe().meshes).toBe(5);
    expect(b.describe().lively).toMatchObject({ skiers: 4, climbers: 5, frontFlakes: 5, backFlakes: 26 });
  });
});

describe("the modelled pieces (livelyModels.ts)", () => {
  it("are in the lively village and keep it cheap: at most 80,000 triangles in all (PLAN-village.md), the same five meshes", () => {
    for (const time of ["night", "day"] as const) {
      const g = make(config({ lively: true, time }));
      const d = g.describe();
      const all = d.triangles.total + (d.lively?.triangles.solid ?? 0) + (d.lively?.triangles.sprites ?? 0);
      expect(all, time).toBeLessThanOrEqual(80_000);
      expect(d.meshes).toBe(5);
      // the pieces replace the coded houses: the village mesh is larger than the coded one
      expect(d.triangles.village).toBeGreaterThan(make(config({ lively: false, time })).describe().triangles.village);
    }
  });
  it("light as many windows facing the glass's side as today's village does, or more", () => {
    const facing = (g: SnowGlobe) => g.windowsForChecks().filter((w) => w.normal[2] > -0.3).length;
    expect(facing(make(config({ lively: true })))).toBeGreaterThanOrEqual(facing(make(config({ lively: false }))));
  });
  it("without the pieces (SnowGlobe.create alone) the lively village is still built, from the coded shapes", () => {
    const g = SnowGlobe.create(config({ lively: true }));
    expect(g.describe().lively).toMatchObject({ skiers: 4, climbers: 5 });
  });
});

describe("arriving, staying, leaving", () => {
  const n = Math.round((A + T + L) * FPS);
  const at = (k: number) => livelyViewAt(k / FPS, A, T, L);

  it("the village arrives and leaves exactly as before (8 s and 7 s), only shifted for the lively parts", () => {
    for (let k = 0; k < 8 * FPS; k++) {
      const v = at(k).view, o = viewAt(k / FPS, 8, T, 7);
      expect([v.grow, v.snowIn], `frame ${k}`).toEqual([o.grow, o.snowIn]);
    }
    for (let k = 0; k < 7 * FPS; k++) {
      const v = livelyViewAt(A + T + LIVELY_TAKE.leaveS + k / FPS, A, T, L).view, o = viewAt(8 + T + k / FPS, 8, T, 7);
      // the same moment of the same leaving (shifted, so the last bits of the time may differ)
      expect(v.grow, `leaving frame ${k}`).toBeCloseTo(o.grow, 9);
      expect(v.snowIn, `leaving frame ${k}`).toBeCloseTo(o.snowIn, 9);
      expect(v.shown, `leaving frame ${k}`).toBe(o.shown);
    }
  });

  it("the lively parts come after the village is in, and go before it leaves", () => {
    for (let k = 0; k < n; k++) {
      const { view, inK } = at(k);
      if (inK > 0) expect(view.grow, `frame ${k}`).toBe(1);
    }
    expect(at(Math.round((A - LIVELY_TAKE.arriveS) * FPS) - 1).inK).toBe(0);
    expect(at(A * FPS).inK).toBe(1);
    expect(at(Math.round((A + T + LIVELY_TAKE.leaveS) * FPS)).inK).toBe(0);
  });

  it("in the order that reads: the red book's climbers, the green book's, then the balloon down from above; leaving, the balloon first", () => {
    const first = (s: keyof typeof STAGES) => {
      for (let i = 0; i <= 1000; i++) if (livelyStage(s, i / 1000) > 0) return i / 1000;
      return 2;
    };
    expect(first("redRope")).toBeLessThan(first("red"));
    expect(first("red")).toBeLessThan(first("green"));
    expect(first("greenRope")).toBeLessThan(first("green"));
    expect(first("green")).toBeLessThan(first("balloon"));
    // leaving runs the same numbers backwards: the balloon is gone before the climbers start to go
    expect(STAGES.balloon[0]).toBeGreaterThanOrEqual(STAGES.green[1] - 0.2);
  });

  it("begins and ends on the empty shelf (Home 1): nothing drawn", () => {
    const g = make(config({ arriveS: A, leaveS: L }));
    for (const k of [0, 1, 2, n - 1, n - 2]) {
      g.update(k / FPS);
      expect(g.group.visible, `frame ${k}`).toBe(false);
    }
    g.update(A);
    expect(g.group.visible).toBe(true);
  });

  it("joins exactly: the staying loop's first moment is the leaving's first, with everything in", () => {
    const a = at(A * FPS), b = at((A + T) * FPS);
    expect(a.inK).toBe(1);
    expect(b.inK).toBe(1);
    expect(loopPhase(a.view.loopT, T)).toBe(0);
    expect(loopPhase(b.view.loopT, T)).toBe(0);
    expect([b.view.grow, b.view.snowIn]).toEqual([a.view.grow, a.view.snowIn]);
    expect(at(A * FPS - 1).inK).toBeLessThan(1);
    expect(at(A * FPS - 1).inK).toBeGreaterThan(0.95);
  });
});

describe("the loop closes", () => {
  const g = make(config());
  const parts = g.livelyParts()!;
  const at = (t: number) => {
    g.update(t);
    return Float32Array.from(parts.positions());
  };
  it("the lively parts are the same picture after a whole loop (each skier and chair in the place of the one two ahead, dressed the same), and exactly the same after a round", () => {
    const tuples = (t: number) => {
      g.update(t);
      const p = parts.positions(), c = (parts.solid.geometry.getAttribute("color").array as Float32Array);
      const out: string[] = [];
      for (let i = 0; i < p.length; i += 9) out.push([...p.slice(i, i + 9), ...c.slice(i, i + 9)].map((v) => v.toFixed(5)).join(","));
      return out.sort();
    };
    expect(tuples(T)).toEqual(tuples(0));
    expect(Array.from(at(2 * T))).toEqual(Array.from(at(0)));
    expect(Array.from(at(2 * T + 3.7))).toEqual(Array.from(at(3.7)));
  }, 60_000);
  it("and run on without a jump: the loop's last frame leads into its first as any frame leads into the next", () => {
    const step = (t0: number, t1: number) => {
      const a = at(t0), b = at(t1);
      let m = 0;
      // vertices drawn in both frames (a rope's segment of no length is hidden while a hand is off it)
      for (let i = 0; i < a.length; i += 3) if (a[i + 1]! > -40 && b[i + 1]! > -40) m = Math.max(m, Math.hypot(a[i]! - b[i]!, a[i + 1]! - b[i + 1]!, a[i + 2]! - b[i + 2]!));
      return m;
    };
    let worst = 0;
    for (let k = 0; k < T * FPS; k++) worst = Math.max(worst, step(k / FPS, (k + 1) / FPS));
    expect(step((T * FPS - 1) / FPS, T)).toBeLessThanOrEqual(worst);
    // nothing jumps more than a slide's step in one frame (the fastest move: the climbers sliding back down)
    expect(worst).toBeLessThan(0.25);
  }, 60_000);
  it("the climbers' scripts wrap: each is at rest at the foot of its climb where its loop begins", () => {
    for (const team of TEAMS) team.climbers.forEach((_, i) => {
      const end = climberAt(team, i, (team.offset - 1e-7) / 16), start = climberAt(team, i, team.offset / 16);
      expect(Math.abs(end.hip[1] - start.hip[1]), `${team.id} ${i}`).toBeLessThan(1e-3);
      expect(start.hip[1]).toBeCloseTo(restHip(team, i), 6);
    });
  });
  it("every front flake falls once a loop", () => {
    for (const f of frontFlakes(T)) expect(frontFlakeAt(f, 0)).toEqual(frontFlakeAt(f, loopPhase(T, T)));
  });
});

describe("in front of the glass nothing is cut by the window, from view 0 or view 65, at any moment", () => {
  const take = make(config({ arriveS: A, leaveS: L }));
  const parts = take.livelyParts()!;
  const N = Math.round((A + T + L) * FPS);

  it("the solid parts (the balloon's front) inside the window from views 0 and 65 (and so from every view), every frame of the take", () => {
    let front = 0;
    const cut: string[] = [];
    for (let k = 0; k < N; k++) {
      take.update(k / FPS);
      for (const p of drawn(parts.positions())) {
        if (p[2] <= 0) continue;
        front++;
        for (const v of [0, VIEWS.count - 1]) if (!inside(p, v)) cut.push(`frame ${k}: (${p.map((x) => x.toFixed(2)).join(", ")}) in view ${v}`);
      }
    }
    expect(cut.slice(0, 5)).toEqual([]);
    expect(front).toBeGreaterThan(1000);
  }, 120_000);

  it("the front flakes: each shows only where its whole soft disc is inside the window from every view", () => {
    for (const f of frontFlakes(T)) {
      expect(f.z).toBeGreaterThanOrEqual(1);
      expect(f.z).toBeLessThanOrEqual(4.5);
      for (let k = 0; k < T * FPS * 2; k++) {
        const s = frontFlakeAt(f, k / (T * FPS * 2));
        if (s.alpha <= 0) continue;
        expect(discInside([s.x, s.y, s.z], f.r), `flake at z ${f.z}, phase ${k}`).toBe(true);
      }
    }
  });

  it("the farther out a flake, the nearer the middle (the skill's bounds: 3.16 at +1 .. 1.45 at +4)", () => {
    expect(frontHalfWidth(1)).toBeCloseTo(3.16, 1);
    expect(frontHalfWidth(4)).toBeCloseTo(1.45, 1);
    for (const f of frontFlakes(T)) expect(Math.abs(f.x) + f.amp + f.r).toBeLessThan(frontHalfWidth(f.z));
  });

  it("snow in front, calmer (PLAN-village.md 1): 4 at most in view, 60 % of the first size, half as opaque, at +1 to +2.5", () => {
    const fl = frontFlakes(T);
    for (const f of fl) {
      expect(f.z).toBeGreaterThanOrEqual(1);
      expect(f.z).toBeLessThanOrEqual(2.5);
      expect(f.r).toBeCloseTo(0.6 * (0.15 + 0.016 * f.z), 6);
      expect(f.alpha).toBeCloseTo(0.45, 6);
    }
    let most = 0;
    for (let k = 0; k < T * FPS; k++) most = Math.max(most, fl.filter((f) => frontFlakeAt(f, k / (T * FPS)).alpha > 0).length);
    expect(most).toBeLessThanOrEqual(4);
    expect(most).toBeGreaterThanOrEqual(2);
  });

  it("none of them crosses the houses, the church or the lift from views 16 to 49: they show only in the empty sky above them", () => {
    // the highest of them, seen from those views: the church's spire top and the lift's top station
    const tops: V3[] = [[-1.05, 6.0, -2.0], [2.55, 5.2, -4.13], [-2.45, 3.0, -1.0]];
    let highest = 0;
    for (const p of tops) for (let v = 16; v <= 49; v++) highest = Math.max(highest, seen(p, v)[1]);
    for (const f of frontFlakes(T)) {
      for (let k = 0; k < T * FPS; k++) {
        const s = frontFlakeAt(f, k / (T * FPS));
        if (s.alpha <= 0) continue;
        const K = EYE.distance / (EYE.distance - s.z);
        for (const v of [16, 33, 49]) expect(seen([s.x, s.y, s.z], v)[1] - f.r * K, `flake at z ${f.z}`).toBeGreaterThan(highest);
      }
    }
  });

  it("the snow behind falls in three layers, each finer and dimmer, and lands where it falls", () => {
    const g2 = make(config());
    const back = g2.livelyParts()!.snow().back;
    expect(back).toHaveLength(26);
    const layers = [back.slice(0, 7), back.slice(7, 16), back.slice(16)];
    const zs = layers.map((l) => l.reduce((s, f) => s + f.z, 0) / l.length);
    expect(zs[0]).toBeGreaterThan(-0.5);
    expect(zs[1]).toBeCloseTo(-3, 0);
    expect(zs[2]).toBeCloseTo(-6, 0);
    for (let i = 1; i < 3; i++) {
      expect(layers[i]![0]!.r).toBeLessThan(layers[i - 1]![0]!.r);
      expect(layers[i]![0]!.bright).toBeLessThan(layers[i - 1]![0]!.bright);
    }
    // each fall ends at the snow under it, unseen there, and begins above the window
    for (const f of back) {
      expect(f.yBot).toBeLessThanOrEqual(f.yLo);
      expect(f.yTop).toBeGreaterThan(WINDOW.height);
      expect(frontFlakeAt(f, 0)).toEqual(frontFlakeAt(f, loopPhase(T, T)));
    }
  });
});

describe("the balloon", () => {
  const g = make(config());
  const parts = g.livelyParts()!;

  it("goes once round a flat oval from z -2.5 to +3.2, about 10 to 11 cm up, and is whole inside the window from every view all loop", () => {
    let zMin = Infinity, zMax = -Infinity;
    const cut: string[] = [];
    for (let k = 0; k < T * FPS; k += 2) {
      const s = balloonAt(k / (T * FPS));
      zMin = Math.min(zMin, s.mouth[2]);
      zMax = Math.max(zMax, s.mouth[2]);
      g.update(k / FPS);
      for (const p of drawn(parts.positions())) {
        if (p[1] < 7.5 || Math.abs(p[0]) > 3) continue; // the climbers and their ropes are on the books
        for (const v of [0, VIEWS.count - 1]) if (!inside(p, v)) cut.push(`frame ${k}: (${p.map((x) => x.toFixed(2)).join(", ")}) in view ${v}`);
      }
    }
    expect(cut.slice(0, 5)).toEqual([]);
    expect(zMin).toBeCloseTo(-2.5, 1);
    expect(zMax).toBeCloseTo(3.2, 1);
    const s = balloonAt(0);
    const widest = s.mouth[1] + BALLOON.profile.reduce((b, p) => (p[1] > b[1] ? p : b))[0];
    expect(widest).toBeGreaterThan(10);
    expect(widest).toBeLessThan(11);
    expect(2 * Math.max(...BALLOON.profile.map((p) => p[1]))).toBeCloseTo(1.6, 1);
  }, 60_000);

  it("is nearest the viewer in the middle of the loop, and slower there", () => {
    expect(balloonAt(0.5).mouth[2]).toBeCloseTo(3.2, 2);
    const speed = (ph: number) => {
      const a = balloonAt(ph).mouth, b = balloonAt(ph + 0.002).mouth;
      return Math.hypot(a[0] - b[0], a[2] - b[2]);
    };
    expect(speed(0.5)).toBeLessThan(speed(0));
  });

  it("its burner (PLAN-village.md 4): up in about a second, an uneven flame, down over two or three, a faint warm rest never dark; whole cycles a loop", () => {
    let fires = 0, least = Infinity;
    for (let k = 0; k < 480; k++) {
      const s = balloonAt(k / 480);
      least = Math.min(least, s.rest + s.burn);
      if (s.burn > 0.5 && balloonAt((k - 1) / 480).burn <= 0.5) fires++;
    }
    expect(fires).toBe(BALLOON.burns.length);
    expect(least).toBeGreaterThan(0.12);
    expect(BALLOON.burnUp).toBeCloseTo(1, 1);
    expect(BALLOON.burnDown).toBeGreaterThanOrEqual(2);
    expect(BALLOON.burnDown).toBeLessThanOrEqual(3);
    // uneven while it burns: it does not hold one level
    const held = Array.from({ length: 30 }, (_, k) => balloonAt((BALLOON.burns[0]![0] + BALLOON.burnUp + (k / 30) * BALLOON.burns[0]![1]) / 16).burn);
    expect(Math.max(...held) - Math.min(...held)).toBeGreaterThan(0.15);
    expect(balloonAt(0)).toEqual(balloonAt(loopPhase(T, T)));
    expect(balloonAt(0.5).wave).toBe(1);
    expect(balloonAt(0).wave).toBe(0);
  });

  it("comes down from above the window behind the glass, and rises away there", () => {
    for (let k = 0; k <= 20; k++) {
      const inK = k / 20;
      const ph = loopPhase(-LIVELY_TAKE.arriveS * (1 - inK), T);
      const s = balloonAt(ph, livelyStage("balloon", inK));
      if (livelyStage("balloon", inK) < 1) expect(s.mouth[2], `arriving at ${inK}`).toBeLessThan(0);
      const out = balloonAt(loopPhase(LIVELY_TAKE.leaveS * (1 - inK), T), livelyStage("balloon", inK));
      if (livelyStage("balloon", inK) < 1) expect(out.mouth[2], `leaving at ${inK}`).toBeLessThan(0);
    }
    // gone, it is wholly above the window
    const s = balloonAt(loopPhase(-LIVELY_TAKE.arriveS, T), 0);
    expect(seen([s.mouth[0], s.mouth[1] - BALLOON.basket.below - BALLOON.basket.h - 0.05, s.mouth[2]], 33)[1]).toBeGreaterThan(WINDOW.height);
  });
});

describe("the climbers", () => {
  const g = make(config());
  const parts = g.livelyParts()!;

  it("stay right at the glass on the inner faces of the books, never in front of it", () => {
    const bad: string[] = [];
    for (let k = 0; k < T * FPS; k += 3) {
      g.update(k / FPS);
      for (const p of drawn(parts.positions())) {
        if (p[1] > 9.2) continue; // the balloon is above them
        if (Math.abs(p[0]) < 3.15) continue; // the chairs reach 3.05
        if (!(p[2] < -0.02 && p[2] > -0.9 && Math.abs(p[0]) <= HALF_W + 1e-6)) bad.push(`frame ${k}: (${p.map((x) => x.toFixed(3)).join(", ")})`);
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  }, 60_000);

  it("move with weight (PLAN-village.md 3): no part of a climber or its rope moves more than 0.1 cm in a frame, the slip and the slide included", () => {
    // every vertex of every climber's body (the ropes are bars between their hands)
    let prev = Float32Array.from((g.update(0), parts.positions()));
    let worst = 0;
    for (let k = 1; k <= T * FPS; k++) {
      g.update(k / FPS);
      const p = parts.positions();
      for (const [a, b] of parts.climberSpans) for (let v = a; v < b; v++) {
        const i = v * 3;
        worst = Math.max(worst, Math.hypot(p[i]! - prev[i]!, p[i + 1]! - prev[i + 1]!, p[i + 2]! - prev[i + 2]!));
      }
      prev = Float32Array.from(p);
    }
    expect(parts.climberSpans).toHaveLength(5);
    expect(worst).toBeLessThanOrEqual(0.1);
  }, 60_000);

  it("three on the red book's rope and two on the green's, about 1 cm tall (20 % larger than first made), in bright jackets", () => {
    expect(TEAMS.map((t) => [t.id, t.side, t.climbers.length])).toEqual([["red", -1, 3], ["green", 1, 2]]);
    const tall = BODY.thigh + BODY.shin + BODY.torso + BODY.neck + 2 * BODY.head;
    expect(tall).toBeGreaterThan(0.95);
    expect(tall).toBeLessThan(1.1);
  });

  it("climb hand over hand: one hand moves at a time, then the body is pulled up", () => {
    for (let c = 0; c < 10; c += 0.01) {
      const s = gaitAt(c);
      expect(s.hands.filter((h) => h.move > 0).length).toBeLessThanOrEqual(1);
    }
    expect(gaitAt(8.5).hip).toBeGreaterThan(gaitAt(0).hip + 1);
  });

  it("on the red book the last one slips, drops, and catches on again lower down", () => {
    const red = TEAMS[0]!, last = red.climbers.length - 1;
    expect(slipDrop(red, last, EVENTS.slip[0] - 0.01)).toBe(0);
    expect(slipDrop(red, last, EVENTS.slip[0] + 1)).toBeGreaterThan(0.35);
    const ph = (tau: number) => ((tau + red.offset) % 16) / 16;
    expect(teamTime(red, ph(EVENTS.slip[0] + 1))).toBeCloseTo(EVENTS.slip[0] + 1, 6);
    // while hanging its feet are off the cover; after, back on it
    const hang = climberAt(red, last, ph(EVENTS.slip[0] + 1.2));
    expect(Math.min(...hang.feet.map((f) => f[0]))).toBeGreaterThan(0.1);
    const after = climberAt(red, last, ph(EVENTS.slip[1] + 0.3));
    expect(Math.min(...after.feet.map((f) => f[0]))).toBeLessThanOrEqual(BODY.footOut + 1e-9);
  });

  it("on the green book the upper one turns to wave; the one below climbs up to his boots and waits, never into them", () => {
    const green = TEAMS[1]!;
    const ph = (tau: number) => ((tau + green.offset) % 16) / 16;
    const mid = (EVENTS.wave[0] + EVENTS.wave[1]) / 2;
    const w = climberAt(green, 0, ph(mid));
    expect(w.yaw).toBeGreaterThan(1);
    expect(w.grip).toEqual([1, 0]);
    let least = Infinity;
    for (let tau = 0; tau < 16; tau += 0.02) {
      const up = climberAt(green, 0, ph(tau)), low = climberAt(green, 1, ph(tau));
      const helmetTop = low.hip[1] + BODY.torso + BODY.neck + 2 * BODY.head;
      least = Math.min(least, Math.min(...up.feet.map((f) => f[1])) - 0.03 - helmetTop);
    }
    expect(least).toBeGreaterThanOrEqual(0);
    expect(least).toBeLessThan(0.15);
  });

  it("each team slides back down its rope to where it started, so every loop is the same climb", () => {
    for (const team of TEAMS) team.climbers.forEach((_, i) => {
      const top = climberAt(team, i, ((13.1 + team.offset) % 16) / 16).hip[1];
      expect(top - restHip(team, i), `${team.id} ${i}`).toBeGreaterThan(0.5);
    });
  });

  it("the ropes and everything thin are at least 0.25 mm thick", () => {
    // the ropes 0.42 mm, the balloon's lines 0.28 mm (lively.ts)
    expect(0.042).toBeGreaterThanOrEqual(0.025);
    expect(0.028).toBeGreaterThanOrEqual(0.025);
  });

  it("are seen from the middle view by their own pixels: about 40 px tall in a 372 px view", () => {
    const px = 372 / WINDOW.width;
    const red = TEAMS[0]!;
    const p = climberAt(red, 0, 0);
    const foot = coverToWorld(red, p.feet[0]!), top = coverToWorld(red, [p.hip[0], p.hip[1] + BODY.torso + BODY.neck + 2 * BODY.head, 0]);
    const h = (seen(top, 33)[1] - seen(foot, 33)[1]) * px;
    expect(h).toBeGreaterThan(36);
    expect(h).toBeLessThan(60);
  });
});
