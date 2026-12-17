// Step 5 of the weather show (a warm, wet climate): the kinds partly, cloudy and storm, the storm's bolt
// setting, the lightning's timing and the drifting clouds (the pure parts in weatherLayout.ts).
import { describe, expect, it } from "vitest";
import { applyUrlOverrides, defaultConfig } from "../src/config";
import {
  CLOUDS,
  FLASH,
  FLASH_GROUP_S,
  WEATHER_KINDS,
  cloudGlsl,
  cloudPattern,
  flashLevel,
  stormFlashes,
  sunThroughClouds,
} from "../src/scene/weatherLayout";

function parse(search: string) {
  const cfg = defaultConfig();
  const warnings = applyUrlOverrides(cfg, search);
  return { cfg, warnings };
}

describe("the new kinds in the address", () => {
  it("partly, cloudy and storm are accepted beside clear, rain and snow", () => {
    expect([...WEATHER_KINDS]).toEqual(["clear", "partly", "cloudy", "rain", "snow", "storm"]);
    for (const wx of ["partly", "cloudy", "storm"]) {
      const { cfg, warnings } = parse(`?offline=1&weather=1&wx=${wx}`);
      expect(warnings).toEqual([]);
      expect(cfg.weather?.wx).toBe(wx);
      expect(cfg.weather?.bolt).toBeUndefined();
    }
  });

  it("bolt=1 or 0 picks the storm's variant; with any other kind, or another value, it is refused", () => {
    expect(parse("?offline=1&weather=1&wx=storm&bolt=1").cfg.weather?.bolt).toBe(true);
    expect(parse("?offline=1&weather=1&wx=storm&bolt=0").cfg.weather?.bolt).toBe(false);
    const other = parse("?offline=1&weather=1&wx=rain&bolt=1");
    expect(other.cfg.weather?.bolt).toBeUndefined();
    expect(other.warnings).toEqual(["ignored bolt=1 (only with wx=storm)"]);
    const bad = parse("?offline=1&weather=1&wx=storm&bolt=yes");
    expect(bad.cfg.weather?.bolt).toBeUndefined();
    expect(bad.warnings).toEqual(["ignored bolt=yes (0 or 1)"]);
  });

  it("bolt without weather=1, or on the live page, is ignored and reported like the other settings", () => {
    expect(parse("?offline=1&bolt=1").warnings).toEqual(["ignored bolt=1 (needs weather=1)"]);
    const live = parse("?weather=1&wx=storm&bolt=1");
    expect(live.cfg.weather).toBeNull();
    expect(live.warnings.some((w) => w.startsWith("ignored bolt=1") && w.includes("offline mode only"))).toBe(true);
  });
});

/** Every frame's flash level over one turn, at `fps`. */
function levels(turnS: number, fps = 30, originS = 0): number[] {
  const groups = stormFlashes(turnS);
  return Array.from({ length: Math.round(turnS * fps) }, (_, k) => flashLevel(groups, originS + k / fps, turnS, originS));
}

describe("the storm's lightning", () => {
  it("the show's turn (14 s): two flashes, a triple flicker then a double, 6 to 15 s apart", () => {
    const g = stormFlashes(14);
    expect(g).toHaveLength(2);
    expect(g.map((x) => x.strokes.length)).toEqual([3, 2]);
    const gaps = [g[1]!.atS - g[0]!.atS, 14 - g[1]!.atS + g[0]!.atS];
    for (const gap of gaps) expect(gap >= FLASH.minGapS && gap <= FLASH.maxGapS).toBe(true);
  });

  it("flashes are 6 to 15 s apart for any turn of 6 s or more, and repeat every turn", () => {
    for (const turnS of [6, 8, 10, 12, 13.5, 14, 16, 20, 27, 30, 40.5, 45, 60]) {
      const g = stormFlashes(turnS);
      for (let i = 0; i < g.length; i++) {
        const next = i + 1 < g.length ? g[i + 1]!.atS : g[0]!.atS + turnS;
        const gap = next - g[i]!.atS;
        expect(gap, `turnS ${turnS}, gap ${i}`).toBeGreaterThanOrEqual(FLASH.minGapS - 1e-9);
        expect(gap, `turnS ${turnS}, gap ${i}`).toBeLessThanOrEqual(FLASH.maxGapS + 1e-9);
      }
      for (const t of [0.5, 2.1, 7.77, turnS - 0.2]) expect(flashLevel(g, t + turnS, turnS)).toBeCloseTo(flashLevel(g, t, turnS), 9);
    }
  });

  it("no light at all within 1 s of a turn's start or end (where the show changes clips), for every turn length", () => {
    for (const turnS of [4, 6, 10, 14, 20, 37, 60]) {
      const groups = stormFlashes(turnS);
      for (let t = 0; t <= turnS; t += 0.002) {
        const nearCut = t < FLASH.clearOfCutS || t > turnS - FLASH.clearOfCutS;
        if (nearCut) expect(flashLevel(groups, t, turnS), `turnS ${turnS} at ${t.toFixed(3)} s`).toBe(0);
      }
    }
  });

  it("counted from the show's spin start: no light within 1 s of the weather clip's ends (frames 885 and 1305)", () => {
    const fps = 30;
    const origin = 885 / fps;
    const groups = stormFlashes(14);
    for (const cut of [885, 1305]) {
      for (let k = cut - fps; k <= cut + fps; k++) expect(flashLevel(groups, k / fps, 14, origin)).toBe(0);
    }
    expect(Math.max(...levels(14, fps, origin))).toBeGreaterThan(0.85);
  });

  it("each stroke starts on a whole frame at its peak, and the flickers have dark frames between them", () => {
    const l = levels(14);
    // frames where a stroke begins: the level jumps up
    const starts = l.map((v, k) => (k > 0 && v > l[k - 1]! + 0.3 ? k : -1)).filter((k) => k >= 0);
    expect(starts).toHaveLength(5); // three strokes, then two
    for (const k of starts) expect(l[k - 1]!).toBeLessThan(0.05);
    for (const g of stormFlashes(14)) for (const s of g.strokes) expect(Math.abs(s.atS * 30 - Math.round(s.atS * 30))).toBeLessThan(1e-6);
    // lit about half a second per flash, dark the rest
    expect(l.filter((v) => v > 0.02).length).toBeLessThan(2 * FLASH_GROUP_S * 30);
  });

  it("the same flashes in every run", () => {
    expect(stormFlashes(14)).toEqual(stormFlashes(14));
    expect(levels(10)).toEqual(levels(10));
  });
});

describe("partly cloudy: the drifting clouds", () => {
  it("the pattern repeats every whole tile, both ways", () => {
    for (const [u, v] of [[0.1, 0.2], [0.73, -0.4], [-1.3, 2.25]] as const) {
      expect(cloudPattern(u + 1, v)).toBeCloseTo(cloudPattern(u, v), 9);
      expect(cloudPattern(u, v + 1)).toBeCloseTo(cloudPattern(u, v), 9);
      expect(Math.abs(cloudPattern(u, v))).toBeLessThanOrEqual(1);
    }
  });

  it("about half the sky is cloud, with soft edges", () => {
    let covered = 0, clear = 0, edge = 0;
    const n = 80;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const s = sunThroughClouds((i / n) * CLOUDS.tileCm, (j / n) * CLOUDS.tileCm, 0);
        if (s < 1 - CLOUDS.depth + 0.01) covered++;
        else if (s > 0.99) clear++;
        else edge++;
      }
    }
    const total = n * n;
    expect(covered / total).toBeGreaterThan(0.2);
    expect(clear / total).toBeGreaterThan(0.2);
    expect(edge / total).toBeGreaterThan(0.15);
  });

  it("over one turn the sun goes in and out over the middle of the shelf, and the turn loops", () => {
    const at = (p: number) => sunThroughClouds(2.3, -6.2, p);
    const s = Array.from({ length: 100 }, (_, k) => at(k / 100));
    expect(Math.min(...s)).toBeLessThan(0.4);
    expect(Math.max(...s)).toBeGreaterThan(0.95);
    expect(at(1)).toBeCloseTo(at(0), 9);
  });

  it("the GLSL copy carries the same waves and numbers", () => {
    const g = cloudGlsl();
    expect(g).toContain("float sunThroughClouds(float xTop, float zTop, float phase)");
    expect(g.match(/cos\(/g)).toHaveLength(CLOUDS.waves.length);
    expect(g).toContain(`/ ${CLOUDS.tileCm}.0`);
  });
});
