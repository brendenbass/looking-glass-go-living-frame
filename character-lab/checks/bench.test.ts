/**
 * `npm test`: the bench's own tests. They run the real check pipeline on fixtures (outside
 * `entries/`, so the viewer and `npm run check` never see them) to prove that
 * - the contract 3 example entry passes every check (no warnings either),
 * - a contract 2 entry (the old example, as a fixture) is checked by the contract 2 rules, passes
 *   them and is reported as a contract 2 entry, and an unknown contract version fails,
 * - an entry without `createCat` is reported as not provided,
 * - the checks catch the faults they claim to catch (structure, lights, pops, determinism, walls
 *   and clipping, the away state, foot sliding, floating, crossing without a hop, static source
 *   and glow rules),
 * - the light caps are applied, and discovery, the stage helpers and the protocol are complete.
 */
import { resolve } from "node:path";
import { Group, PointLight, SpotLight } from "three";
import { describe, expect, it } from "vitest";
import { ACTIONS, CONTRACT2_ACTIONS, LIGHT_CAPS, STAGE_CM, TARGET_HEIGHT_CM, entryContractVersion, spotPosition, type EntryModule } from "../src/api";
import { makeEntryContext } from "../src/context";
import { clampEntryLights } from "../src/light-caps";
import { POSE_PROTOCOL, POSE_PROTOCOL_V2 } from "../src/protocol";
import { listEntries } from "../src/registry";
import { createStubCanvas } from "./canvas-stub";
import { formatTable } from "./report";
import { runEntryChecks } from "./run";
import { PROJECT_ROOT, runStaticChecks } from "./static";

const fixture = (name: string) => resolve(PROJECT_ROOT, "checks/fixtures", name);
const statusOf = (report: Awaited<ReturnType<typeof runEntryChecks>>) => (id: string) => [...report.entryChecks, ...report.cat.checks].find((c) => c.id === id)?.status;

describe("discovery, stage and protocol", () => {
  it("discovers entries/_example and nothing from checks/fixtures", () => {
    const ids = listEntries().map((e) => e.id);
    expect(ids).toContain("_example");
    expect(ids.some((id) => ["broken", "bad-source", "no-cat", "contract2", "no-ghost", "slide", "floaty", "lowhop"].includes(id))).toBe(false);
  });
  it("has a pose key for every action of both contracts", () => {
    for (const a of ACTIONS) expect(POSE_PROTOCOL.keys[a], a).toBeDefined();
    for (const a of CONTRACT2_ACTIONS) expect(POSE_PROTOCOL_V2.keys[a], a).toBeDefined();
  });
  it("puts left at −x and right at +x (the viewer's left and right), home at the glass", () => {
    const H = TARGET_HEIGHT_CM;
    expect(spotPosition(STAGE_CM, "home", H)).toEqual({ x: 0, z: 0 });
    expect(spotPosition(STAGE_CM, "left", H).x).toBeLessThan(0);
    expect(spotPosition(STAGE_CM, "right", H).x).toBeGreaterThan(0);
    expect(spotPosition(STAGE_CM, "back", H).z).toBeCloseTo(-3.5, 6);
    expect(spotPosition(STAGE_CM, "left", 5).x).toBeLessThan(spotPosition(STAGE_CM, "left", 7).x);
  });
  it("gives entries the stage and the target height (defaults for the scene page's call)", () => {
    const ctx = makeEntryContext(1, createStubCanvas);
    expect(ctx.targetHeight).toBe(TARGET_HEIGHT_CM);
    expect(ctx.stage).toEqual(STAGE_CM);
    const ctx5 = makeEntryContext(1, createStubCanvas, undefined, { targetHeight: 5, stage: { width: 6, height: 10, depth: 7 } });
    expect(ctx5.targetHeight).toBe(5);
    expect(ctx5.stage.width).toBe(6);
  });
  it("reads the declared contract (absent = 2)", () => {
    expect(entryContractVersion({ createCat: () => null as never })).toBe(2);
    expect(entryContractVersion({ createCat: () => null as never, contractVersion: 3 })).toBe(3);
  });
});

describe("the contract 3 example entry", () => {
  it("passes every check with no warning", async () => {
    const report = await runEntryChecks({ id: "_example", dirAbs: resolve(PROJECT_ROOT, "entries/_example"), load: () => import("../entries/_example/index") });
    const notPass = [...report.entryChecks, ...report.cat.checks].filter((c) => c.status !== "pass").map((c) => `${c.id}: ${c.value}`);
    expect(notPass).toEqual([]);
    expect(report.contractVersion).toBe(3);
    expect(report.cat.checks.length).toBeGreaterThanOrEqual(50);
    expect(report.ok).toBe(true);
  });
});

describe("a contract 2 entry", () => {
  it("is checked by the contract 2 rules, passes them and is reported as contract 2", async () => {
    const report = await runEntryChecks({ id: "fixture-contract2", dirAbs: fixture("contract2"), load: () => import("./fixtures/contract2/index") });
    const s = statusOf(report);
    expect(report.contractVersion).toBe(2);
    expect(s("entry.contract")).toBe("info");
    expect(s("size.hover")).toBe("pass"); // a contract 2 check
    expect(s("walls.hop")).toBeUndefined(); // no contract 3 checks
    const failed = [...report.entryChecks, ...report.cat.checks].filter((c) => c.status === "fail").map((c) => `${c.id}: ${c.value}`);
    expect(failed).toEqual([]);
    expect(report.ok).toBe(true);
    expect(formatTable([report])).toContain("old contract");
  });
  it("an unknown contract version fails", async () => {
    const mod = { createCat: () => null as never, contractVersion: 4 } as EntryModule;
    const report = await runEntryChecks({ id: "fixture-v4", dirAbs: fixture("no-cat"), load: async () => mod }, { staticChecks: false });
    expect(statusOf(report)("entry.contract")).toBe("fail");
    expect(report.ok).toBe(false);
  });
});

describe("an entry without createCat", () => {
  it("fails the exports check and is not provided", async () => {
    const report = await runEntryChecks({ id: "fixture-no-cat", dirAbs: fixture("no-cat"), load: () => import("./fixtures/no-cat/index") as never }, { staticChecks: false });
    expect(report.entryChecks.find((c) => c.id === "entry.exports")?.status).toBe("fail");
    expect(report.cat.provided).toBe(false);
    expect(report.ok).toBe(false);
    expect(formatTable([report])).toContain("not provided");
  });
});

describe("faults are caught", () => {
  it("flags the extra mesh, the extra light, the teleport and Math.random", async () => {
    const report = await runEntryChecks({ id: "fixture-broken", dirAbs: fixture("broken"), load: () => import("./fixtures/broken/index") }, { staticChecks: false });
    const s = statusOf(report);
    expect(s("structure.renderables")).toBe("fail");
    expect(s("structure.drawCalls")).toBe("fail");
    expect(s("structure.lights")).toBe("fail");
    expect(s("motion.continuity")).toBe("fail");
    expect(s("robust.determinism")).toBe("fail");
    // ...while unrelated checks still pass
    expect(s("skeleton.names")).toBe("pass");
    expect(s("structure.weights")).toBe("pass");
    expect(s("size.height")).toBe("pass");
    expect(report.ok).toBe(false);
  });

  it("flags a cat that does not clip at the walls and stays drawn while away", async () => {
    const report = await runEntryChecks({ id: "fixture-no-ghost", dirAbs: fixture("no-ghost"), load: () => import("./fixtures/no-ghost/index") }, { staticChecks: false });
    const s = statusOf(report);
    expect(s("walls.clip")).toBe("fail");
    expect(s("walls.away")).toBe("fail");
    expect(s("size.height")).toBe("pass");
    expect(s("skeleton.bind")).toBe("pass");
  });

  it("flags a planted paw that slides", async () => {
    const report = await runEntryChecks({ id: "fixture-slide", dirAbs: fixture("slide"), load: () => import("./fixtures/slide/index") }, { staticChecks: false });
    const s = statusOf(report);
    expect(s("travel.feet")).toBe("fail");
    expect(s("motion.continuity")).not.toBe("fail");
    expect(s("walls.clip")).toBe("pass");
  });

  it("flags a cat floating off the floor", async () => {
    const report = await runEntryChecks({ id: "fixture-floaty", dirAbs: fixture("floaty"), load: () => import("./fixtures/floaty/index") }, { staticChecks: false });
    const s = statusOf(report);
    expect(s("size.ground")).toBe("fail");
    expect(s("motion.locator")).toBe("fail");
    expect(s("skeleton.names")).toBe("pass");
  });

  it("flags a wall crossing that is not a hop", async () => {
    const report = await runEntryChecks({ id: "fixture-lowhop", dirAbs: fixture("lowhop"), load: () => import("./fixtures/lowhop/index") }, { staticChecks: false });
    const s = statusOf(report);
    expect(s("walls.hop")).toBe("fail");
    expect(s("walls.clip")).toBe("pass");
  });

  it("static rules catch bad imports, globals and glow-rule breaches", () => {
    const bad = runStaticChecks("bad-source", fixture("bad-source"), { typecheck: false });
    const s = (id: string) => bad.checks.find((c) => c.id === id)?.status;
    expect(s("entry.files")).toBe("pass");
    expect(s("entry.imports")).toBe("fail");
    expect(s("entry.source")).toBe("fail");
    expect(s("entry.glow")).toBe("fail");
    const glow = bad.checks.find((c) => c.id === "entry.glow")?.detail as string[];
    expect(glow.join(" ")).toMatch(/EffectComposer/);
    expect(glow.join(" ")).toMatch(/gl_FragCoord/);
    expect(glow.join(" ")).toMatch(/AmbientLight/);
  });
});

describe("light caps", () => {
  it("clamps the first PointLight and switches off anything else", () => {
    const root = new Group();
    const p = new PointLight(0xffffff, 50, 0, 1);
    p.castShadow = true;
    const extra = new PointLight(0xffffff, 1, 5);
    const spot = new SpotLight();
    root.add(p, extra, spot);
    clampEntryLights(root);
    expect(p.intensity).toBe(LIGHT_CAPS.maxIntensity);
    expect(p.distance).toBe(LIGHT_CAPS.maxDistance);
    expect(p.decay).toBe(LIGHT_CAPS.decay);
    expect(p.castShadow).toBe(false);
    expect(extra.visible).toBe(false);
    expect(spot.visible).toBe(false);
  });
});
