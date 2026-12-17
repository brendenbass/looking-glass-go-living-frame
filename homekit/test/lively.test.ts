/**
 * Lively, the activity level in Apple Home (2026-11-28, PLAN-activity.md part 4): a fan tile whose
 * slider stops at three places (off or 0 % low, 50 % moderate, 100 % high), or the fallback, a
 * plain switch (off moderate, on high). Read and written the way a paired controller's requests
 * reach the characteristics, against the fake director, and against the real link with a fake socket.
 */
import { AccessoryInfo, Characteristic, Service } from "hap-nodejs";
import type { CharacteristicChange, PermissionTypes } from "hap-nodejs";
import { IdentifierCache } from "hap-nodejs/dist/lib/model/IdentifierCache.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FrameAccessory, LEVEL_SPEED, levelFromSpeed } from "../src/accessory.ts";
import { DirectorLink, LinkError } from "../src/directorLink.ts";
import { faulted } from "../src/launcherPoll.ts";
import { ROWS } from "../src/rows.ts";
import type { Row } from "../src/rows.ts";
import { TEST_IDENTITY, captureLogger, fakeAi, fakeWsFactory, waitFor } from "./helpers.ts";

const NO_RESPONSE = -70402;
const NOT_ALLOWED = -70412;
const AS_SWITCH: readonly Row[] = ROWS.map((r) => (r.kind === "level" ? { ...r, shownAs: "switch" as const } : r));

function build(opts: { rows?: readonly Row[]; ai?: ReturnType<typeof fakeAi> } = {}) {
  const ai = opts.ai ?? fakeAi();
  const { logger, lines } = captureLogger();
  const frame = new FrameAccessory({ name: "Living Frame Test", identity: TEST_IDENTITY, rows: opts.rows ?? ROWS, ai, readings: faulted("not read yet"), logger });
  const lively = frame.characteristics.lively!;
  return { frame, ai, lines, on: lively.on, speed: lively.speed };
}

/** Just the accessory, for tables with or without Lively. */
function frameOf(rows: readonly Row[]): FrameAccessory {
  return new FrameAccessory({ name: "Living Frame Test", identity: TEST_IDENTITY, rows, ai: fakeAi(), readings: faulted("not read yet"), logger: captureLogger().logger });
}

/** Lets the push that follows a write (setImmediate) run. */
const settle = () => new Promise((r) => setTimeout(r, 10));

describe("Lively as a slider (the default)", () => {
  it("is a fan named Lively whose slider stops at 0, 50 and 100", () => {
    const { frame, on, speed } = build();
    const svc = frame.accessory.getServiceById(Service.Fan, "lively")!;
    expect(svc.displayName).toBe("Lively");
    expect(svc.isPrimaryService).toBe(false);
    expect(svc.characteristics.find((c) => c.UUID === Characteristic.ConfiguredName.UUID)?.value).toBe("Lively");
    expect(on.UUID).toBe(Characteristic.On.UUID);
    expect(speed!.UUID).toBe(Characteristic.RotationSpeed.UUID);
    expect(speed!.props).toMatchObject({ minValue: 0, maxValue: 100, minStep: 50, unit: "percentage" });
    // AI Mode stays the primary service.
    expect(frame.accessory.getServiceById(Service.Switch, "ai-mode")!.isPrimaryService).toBe(true);
  });

  it("builds, and describes itself to a controller with values, without a library warning (both presentations)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      for (const rows of [ROWS, AS_SWITCH]) {
        const frame = frameOf(rows);
        const cache = new IdentifierCache(TEST_IDENTITY.accessoryId);
        cache.save = () => {};
        frame.accessory._identifierCache = cache;
        frame.accessory._assignIDs(cache);
        const acc = frame.accessory as unknown as { validateAccessory(main: boolean): void; internalHAPRepresentation(assignIds: boolean): unknown };
        acc.validateAccessory(true);
        // What a controller is told: a Fan (type 40) whose Rotation Speed (29) has minStep 50, or no fan at all.
        const json = JSON.stringify(acc.internalHAPRepresentation(false));
        if (rows === ROWS) expect(json).toMatch(/"type":"40".*"type":"29"[^}]*"minValue":0,"maxValue":100,"minStep":50/);
        else expect(json).not.toContain('"type":"40"');
      }
      expect(warn).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
      expect(log).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      error.mockRestore();
      log.mockRestore();
    }
  });

  it("reads each of the three places from the director's level", async () => {
    const ai = fakeAi({ activity: "low" });
    const { frame, on, speed } = build({ ai });
    expect([await on.handleGetRequest(), await speed!.handleGetRequest()]).toEqual([false, 0]);
    for (const [level, want] of [["moderate", [true, 50]], ["high", [true, 100]], ["low", [false, 0]]] as const) {
      ai.set({ activity: level });
      expect([await on.handleGetRequest(), await speed!.handleGetRequest()], level).toEqual(want);
      frame.applyDirector(ai.view());
      expect([on.value, speed!.value], level).toEqual(want);
    }
    expect(frame.values().activity).toBe("low");
  });

  it("each place written from Home sets that level, confirmed by the director", async () => {
    const { ai, on, speed, lines } = build({ ai: fakeAi({ activity: "low" }) });
    for (const [percent, level] of [[50, "moderate"], [100, "high"], [0, "low"]] as const) {
      await speed!.handleSetRequest(percent);
      await settle();
      expect(ai.view().activity).toBe(level);
      expect(speed!.value).toBe(percent);
      expect(on.value).toBe(level !== "low");
    }
    expect(ai.levelCalls).toEqual(["moderate", "high", "low"]);
    expect(lines.join("\n")).toMatch(/Lively set to high from Home \(slider at 100 %; confirmed by the director\)/);
  });

  it("off is low", async () => {
    const { ai, on, speed } = build({ ai: fakeAi({ activity: "high" }) });
    await on.handleSetRequest(false);
    await settle();
    expect(ai.levelCalls).toEqual(["low"]);
    expect([on.value, speed!.value]).toEqual([false, 0]);
  });

  it("on from off, with no speed, is moderate; on while already on changes nothing", async () => {
    const { ai, on, speed } = build({ ai: fakeAi({ activity: "low" }) });
    await on.handleSetRequest(true);
    await settle();
    expect(ai.view().activity).toBe("moderate");
    expect([on.value, speed!.value]).toEqual([true, 50]);
    ai.set({ activity: "high" });
    await on.handleSetRequest(true);
    await settle();
    expect(ai.view().activity).toBe("high");
    expect(speed!.value).toBe(100);
  });

  it("on from off together with a speed (as Home sends when the slider is dragged up from off): the speed wins", async () => {
    const { ai, on, speed } = build({ ai: fakeAi({ activity: "low" }) });
    await Promise.all([on.handleSetRequest(true), speed!.handleSetRequest(100)]);
    await settle();
    expect(ai.levelCalls).toEqual(["moderate", "high"]);
    expect(ai.view().activity).toBe("high");
    expect([on.value, speed!.value]).toEqual([true, 100]);
  });

  it("an odd percentage (Siri: 'set Lively to 70 percent') snaps to the nearest place, and the snapped value is pushed back", async () => {
    expect([0, 10, 24.9, 25, 49, 70, 74.9, 75, 80, 100].map(levelFromSpeed)).toEqual(["low", "low", "low", "moderate", "moderate", "moderate", "moderate", "high", "high", "high"]);
    expect(LEVEL_SPEED).toEqual({ low: 0, moderate: 50, high: 100 });
    const { ai, on, speed } = build({ ai: fakeAi({ activity: "low" }) });
    const changes: Pick<CharacteristicChange, "reason" | "newValue">[] = [];
    speed!.on("change", (ch: CharacteristicChange) => changes.push({ reason: ch.reason, newValue: ch.newValue }));
    await speed!.handleSetRequest(70);
    // The library holds the written 70 for a moment...
    expect(speed!.value).toBe(70);
    await settle();
    // ...then the confirmed place is pushed to every controller.
    expect(ai.levelCalls).toEqual(["moderate"]);
    expect(speed!.value).toBe(50);
    expect(changes).toEqual([
      { reason: "write", newValue: 70 },
      { reason: "update", newValue: 50 },
    ]);
    await speed!.handleSetRequest(80);
    await settle();
    expect([ai.view().activity, speed!.value, on.value]).toEqual(["high", 100, true]);
    await speed!.handleSetRequest(20);
    await settle();
    expect([ai.view().activity, speed!.value, on.value]).toEqual(["low", 0, false]);
  });

  it("the director's status changing the level changes the tile (for example ./frame activity from Terminal)", () => {
    const ai = fakeAi({ activity: "moderate" });
    const { frame, on, speed } = build({ ai });
    expect([on.value, speed!.value]).toEqual([true, 50]);
    ai.set({ activity: "high" });
    frame.applyDirector(ai.view());
    expect([on.value, speed!.value]).toEqual([true, 100]);
    ai.set({ activity: "low" });
    frame.applyDirector(ai.view());
    expect([on.value, speed!.value]).toEqual([false, 0]);
  });

  it("an unreachable director: reads and writes answer 'No Response', and nothing is asked of it", async () => {
    const ai = fakeAi({ connected: false });
    const { frame, on, speed } = build({ ai });
    await expect(on.handleGetRequest()).rejects.toBe(NO_RESPONSE);
    await expect(speed!.handleGetRequest()).rejects.toBe(NO_RESPONSE);
    await expect(speed!.handleSetRequest(100)).rejects.toBe(NO_RESPONSE);
    await expect(on.handleSetRequest(false)).rejects.toBe(NO_RESPONSE);
    expect(ai.levelCalls).toEqual([]);
    expect(frame.values().activity).toBe("no response");
  });

  it("an older director that reports no level: Lively shows moderate, and a write answers 'No Response'", async () => {
    const ai = fakeAi({ activity: undefined });
    const { frame, on, speed, lines } = build({ ai });
    expect([await on.handleGetRequest(), await speed!.handleGetRequest()]).toEqual([true, 50]);
    await expect(speed!.handleSetRequest(100)).rejects.toBe(NO_RESPONSE);
    await settle();
    expect([on.value, speed!.value]).toEqual([true, 50]);
    expect(frame.values().activity).toBe("not reported");
    expect(lines.join("\n")).toMatch(/Lively high from Home \(slider at 100 %\) failed \(unsupported\)/);
  });

  it("no confirmation in time: 'No Response' and the tile goes back to the truth; a refusal is not-allowed", async () => {
    const ai = fakeAi({ activity: "moderate" });
    ai.behaveLevel(async () => {
      throw new LinkError("timeout", "the director did not confirm");
    });
    const { on, speed } = build({ ai });
    await expect(speed!.handleSetRequest(100)).rejects.toBe(NO_RESPONSE);
    await settle();
    expect([on.value, speed!.value]).toEqual([true, 50]);
    ai.behaveLevel(async () => {
      throw new LinkError("refused", "commands are accepted only from a local tool");
    });
    await expect(on.handleSetRequest(false)).rejects.toBe(NOT_ALLOWED);
    await settle();
    expect(on.value).toBe(true);
  });
});

describe("Lively as a plain switch (the fallback, rows.ts LIVELY_SHOWN_AS = \"switch\")", () => {
  it("is a switch named Lively: on is high, off is moderate (low reads off and stays low on an off)", async () => {
    const ai = fakeAi({ activity: "moderate" });
    const { frame, on, speed } = build({ rows: AS_SWITCH, ai });
    const svc = frame.accessory.getServiceById(Service.Switch, "lively")!;
    expect(svc.displayName).toBe("Lively");
    expect(frame.accessory.getServiceById(Service.Fan, "lively")).toBeUndefined();
    expect(svc.testCharacteristic(Characteristic.RotationSpeed)).toBe(false);
    expect(speed).toBeNull();
    expect(await on.handleGetRequest()).toBe(false);
    await on.handleSetRequest(true);
    await settle();
    expect([ai.view().activity, on.value]).toEqual(["high", true]);
    await on.handleSetRequest(false);
    await settle();
    expect([ai.view().activity, on.value]).toEqual(["moderate", false]);
    ai.set({ activity: "low" });
    frame.applyDirector(ai.view());
    expect(await on.handleGetRequest()).toBe(false);
    await on.handleSetRequest(false);
    await settle();
    expect(ai.view().activity).toBe("low");
    expect(ai.levelCalls).toEqual(["high", "moderate", "low"]);
    // Unreachable: "No Response", as with the slider.
    ai.set({ connected: false });
    await expect(on.handleGetRequest()).rejects.toBe(NO_RESPONSE);
    await expect(on.handleSetRequest(true)).rejects.toBe(NO_RESPONSE);
  });
});

describe("the link's setActivity (works like setAiMode, with this morning's fix)", () => {
  let link: DirectorLink | null = null;
  afterEach(() => {
    link?.stop();
    link = null;
  });

  function connected(status: Record<string, unknown>) {
    const ws = fakeWsFactory();
    link = new DirectorLink({ url: "ws://127.0.0.1:8797", makeWs: ws.make, confirmTimeoutMs: 300, reconnectMs: [5000] });
    link.start();
    ws.last().open();
    ws.last().status({ aiMode: false, aiAvailable: true, ...status });
    return { link, s: ws.last() };
  }

  it("two quick opposite writes: both sent in order, both resolve, the tile ends on the last one", async () => {
    const { link, s } = connected({ activity: "moderate" });
    const { logger } = captureLogger();
    const frame = new FrameAccessory({ name: "Living Frame Test", identity: TEST_IDENTITY, rows: ROWS, ai: link, readings: faulted("x"), logger });
    const speed = frame.characteristics.lively!.speed!;
    const on = frame.characteristics.lively!.on;
    const before = s.sent.length;
    const results: string[] = [];
    const up = speed.handleSetRequest(100).then(() => results.push("high"), (e: unknown) => results.push(`high failed ${String(e)}`));
    const down = speed.handleSetRequest(0).then(() => results.push("low"), (e: unknown) => results.push(`low failed ${String(e)}`));
    await settle();
    expect(s.sent.slice(before)).toEqual([
      { kind: "command", command: { type: "activity", level: "high" } },
      { kind: "command", command: { type: "activity", level: "low" } },
    ]);
    // The director handles them in order and sends a status after each.
    s.status({ aiMode: false, aiAvailable: true, activity: "high" });
    frame.applyDirector(link.view());
    s.status({ aiMode: false, aiAvailable: true, activity: "low" });
    frame.applyDirector(link.view());
    await Promise.all([up, down]);
    await settle();
    expect(results.sort()).toEqual(["high", "low"]);
    expect(link.view().activity).toBe("low");
    expect([on.value, speed.value]).toEqual([false, 0]);
  });

  it("a status that confirms resolves; the same level with nothing waiting resolves at once without sending", async () => {
    const { link, s } = connected({ activity: "moderate" });
    const before = s.sent.length;
    await link.setActivity("moderate");
    expect(s.sent.length).toBe(before);
    let done = false;
    const p = link.setActivity("high").then(() => (done = true));
    s.status({ aiMode: false, aiAvailable: true, activity: "moderate" }); // not yet
    await settle();
    expect(done).toBe(false);
    s.status({ aiMode: false, aiAvailable: true, activity: "high" });
    await p;
    expect(link.view().activity).toBe("high");
  });

  it("an older director (no activity in its status): unsupported, and nothing is sent", async () => {
    const { link, s } = connected({});
    expect(link.view().activity).toBeUndefined();
    const before = s.sent.length;
    const err = (await link.setActivity("high").catch((e: unknown) => e)) as LinkError;
    expect(err.reason).toBe("unsupported");
    expect(s.sent.length).toBe(before);
  });

  it("refusals: invalid_command refuses the level; ai_unavailable concerns only AI mode", async () => {
    const { link, s } = connected({ activity: "moderate" });
    const p = link.setActivity("high").catch((e: unknown) => e);
    s.receive({ kind: "error", code: "invalid_command", message: "invalid command" });
    expect(((await p) as LinkError).reason).toBe("refused");
    const level = link.setActivity("low");
    const ai = link.setAiMode(true).catch((e: unknown) => e);
    s.receive({ kind: "error", code: "ai_unavailable", message: "AI mode cannot be switched on" });
    expect(((await ai) as LinkError).reason).toBe("refused");
    s.status({ aiMode: false, aiAvailable: true, activity: "low" });
    await expect(level).resolves.toBeUndefined();
  });

  it("down: an error at once; a level change in progress fails when the link drops", async () => {
    const { link, s } = connected({ activity: "moderate" });
    const p = link.setActivity("high").catch((e: unknown) => e);
    s.close();
    expect(((await p) as LinkError).reason).toBe("down");
    expect(((await link.setActivity("low").catch((e: unknown) => e)) as LinkError).reason).toBe("down");
    expect(link.view()).toEqual({ connected: false, aiMode: false, aiAvailable: false });
    await waitFor(() => true);
  });
});

describe("adding Lively to the paired accessory (the library's configuration number)", () => {
  function describeAsPublished(frame: FrameAccessory, cache: IdentifierCache): Parameters<AccessoryInfo["checkForCurrentConfigurationNumberIncrement"]>[0] {
    const acc = frame.accessory;
    acc.addService(Service.ProtocolInformation).setCharacteristic(Characteristic.Version, "1.1.0");
    acc._identifierCache = cache;
    acc._assignIDs(cache);
    return (acc as unknown as { internalHAPRepresentation(assignIds: boolean): Parameters<AccessoryInfo["checkForCurrentConfigurationNumberIncrement"]>[0] }).internalHAPRepresentation(false);
  }

  it("goes up by one, keeps the pairing and every existing id; the switch fallback is one more step", () => {
    const cache = new IdentifierCache(TEST_IDENTITY.accessoryId);
    cache.save = () => {};
    const info = AccessoryInfo.create(TEST_IDENTITY.accessoryId);
    info.save = () => {};
    info.addPairedClient("00000000-0000-0000-0000-000000000001", Buffer.alloc(32), 1 as PermissionTypes);

    // The accessory as paired this morning: AI Mode and the three statuses.
    const before = frameOf(ROWS.filter((r) => r.kind !== "level"));
    info.checkForCurrentConfigurationNumberIncrement(describeAsPublished(before, cache), true);
    const n = info.getConfigVersion();
    const iids = (f: FrameAccessory) => f.accessory.services.flatMap((s) => [`${s.UUID}|${s.subtype ?? ""}=${s.iid}`, ...s.characteristics.map((c) => `${s.subtype ?? ""}|${c.UUID}=${c.iid}`)]);
    const oldIds = iids(before);

    // With Lively: the number goes up by one (paired controllers read the accessory again), the
    // pairing stays, and every service and characteristic that was there keeps its id.
    const after = frameOf(ROWS);
    expect(info.checkForCurrentConfigurationNumberIncrement(describeAsPublished(after, cache), true)).toBe(true);
    expect(info.getConfigVersion()).toBe(n + 1);
    expect(info.paired()).toBe(true);
    const newIds = iids(after);
    for (const id of oldIds) expect(newIds, id).toContain(id);
    const fan = after.accessory.getServiceById(Service.Fan, "lively")!;
    expect(fan.iid).toBeGreaterThan(Math.max(...before.accessory.services.map((s) => s.iid ?? 0)));
    // A restart with the same table keeps the number.
    expect(info.checkForCurrentConfigurationNumberIncrement(describeAsPublished(frameOf(ROWS), cache), true)).toBe(false);
    // The fallback (a switch in place of the fan) is another configuration: one more step, new ids for Lively only.
    const asSwitch = frameOf(AS_SWITCH);
    expect(info.checkForCurrentConfigurationNumberIncrement(describeAsPublished(asSwitch, cache), true)).toBe(true);
    expect(info.getConfigVersion()).toBe(n + 2);
    expect(asSwitch.accessory.getServiceById(Service.Switch, "lively")!.iid).not.toBe(fan.iid);
    expect(asSwitch.characteristics.aiMode.iid).toBe(before.characteristics.aiMode.iid);
    expect(info.paired()).toBe(true);
  });
});
