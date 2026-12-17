/**
 * The accessory built from the table, read and written through the real hap-nodejs
 * characteristics the way a paired controller's requests reach them (handleGetRequest and
 * handleSetRequest), against a fake director link and fake launcher readings.
 */
import { Accessory, AccessoryInfo, Characteristic, Service, uuid } from "hap-nodejs";
import type { CharacteristicChange, PermissionTypes } from "hap-nodejs";
import { IdentifierCache } from "hap-nodejs/dist/lib/model/IdentifierCache.js";
import { describe, expect, it, vi } from "vitest";
import { FrameAccessory, HAP_STATUS } from "../src/accessory.ts";
import { TIMING } from "../src/config.ts";
import { LinkError } from "../src/directorLink.ts";
import { faulted, readingsFromStatus } from "../src/launcherPoll.ts";
import { ROWS } from "../src/rows.ts";
import type { Row } from "../src/rows.ts";
import { TEST_IDENTITY, captureLogger, fakeAi, launcherStatus, waitFor } from "./helpers.ts";

const NO_RESPONSE = -70402;
const NOT_ALLOWED = -70412;

function build(opts: { rows?: readonly Row[]; ai?: ReturnType<typeof fakeAi>; readings?: ReturnType<typeof faulted> } = {}) {
  const ai = opts.ai ?? fakeAi();
  const { logger, lines } = captureLogger();
  const frame = new FrameAccessory({ name: "Living Frame Test", identity: TEST_IDENTITY, rows: opts.rows ?? ROWS, ai, readings: opts.readings ?? faulted("not read yet"), logger });
  return { frame, ai, lines, c: frame.characteristics };
}

/** The ConfiguredName a service carries, read without adding one. */
function configuredName(svc: Service): unknown {
  return svc.characteristics.find((ch) => ch.UUID === Characteristic.ConfiguredName.UUID)?.value;
}

/** The services of the table's rows (AccessoryInformation and the library's ProtocolInformation aside). */
function rowServices(frame: FrameAccessory): Service[] {
  return frame.accessory.services.filter((s) => s.UUID !== Service.AccessoryInformation.UUID && s.UUID !== Service.ProtocolInformation.UUID);
}

describe("the accessory follows the table", () => {
  it("one accessory: an AI Mode switch (primary), Lively (a fan, 2026-11-28) and three status switches, named as in Home", () => {
    const { frame } = build();
    const acc = frame.accessory;
    expect(acc.displayName).toBe("Living Frame Test");
    const sw = acc.getServiceById(Service.Switch, "ai-mode")!;
    expect(sw.displayName).toBe("AI Mode");
    expect(sw.isPrimaryService).toBe(true);
    for (const [id, name] of [["hologram", "Hologram"], ["camera", "Camera"], ["microphone", "Microphone"]] as const) {
      const s = acc.getServiceById(Service.Switch, id)!;
      expect(s.displayName).toBe(name);
      expect(s.isPrimaryService).toBe(false);
      // A status has no fault flag: off already means "not running, or not known".
      expect(s.testCharacteristic(Characteristic.StatusFault)).toBe(false);
    }
    const lively = acc.getServiceById(Service.Fan, "lively")!;
    expect(lively.displayName).toBe("Lively");
    expect(lively.isPrimaryService).toBe(false);
    // Nothing else: no sleep switch, no buttons, no sensors.
    expect(rowServices(frame)).toHaveLength(5);
    expect(rowServices(frame).filter((s) => s.UUID === Service.Switch.UUID)).toHaveLength(4);
  });

  it("every service, the AI switch included, carries ConfiguredName equal to its row name", () => {
    const { frame, c } = build();
    for (const row of ROWS) {
      const svc = rowServices(frame).find((s) => s.subtype === row.id)!;
      expect(configuredName(svc), row.id).toBe(row.name);
      expect(c.names[row.id]!.value).toBe(row.name);
    }
    expect(rowServices(frame).map(configuredName)).toEqual(["AI Mode", "Lively", "Hologram", "Camera", "Microphone"]);
  });

  it("adding ConfiguredName raises no library warning (it is declared as optional before it is added)", () => {
    // While nothing listens yet, the library prints its warnings with console.warn / console.error.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { frame } = build();
      for (const svc of rowServices(frame)) expect(svc.characteristics.filter((ch) => ch.UUID === Characteristic.ConfiguredName.UUID)).toHaveLength(1);
      expect(warn).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
      // The check can see a warning: adding it undeclared does print one.
      new Accessory("Warning Check", uuid.generate("living-frame:warning-check")).addService(Service.Switch, "X", "x").getCharacteristic(Characteristic.ConfiguredName);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toMatch(/not in required or optional characteristic section/);
    } finally {
      warn.mockRestore();
      error.mockRestore();
    }
  });

  it("the sensor kinds still build (going back is a one-line change per row), with ConfiguredName too", () => {
    const rows = ROWS.map((r) => (r.id === "hologram" ? { ...r, kind: "contact" as const } : r.id === "camera" ? { ...r, kind: "occupancy" as const } : r.id === "microphone" ? { ...r, kind: "motion" as const } : r)) as Row[];
    const { frame, c } = build({ rows, readings: readingsFromStatus(launcherStatus({ mic: "off" })) });
    const acc = frame.accessory;
    expect(acc.getServiceById(Service.ContactSensor, "hologram")).toBeDefined();
    expect(acc.getServiceById(Service.OccupancySensor, "camera")).toBeDefined();
    expect(acc.getServiceById(Service.MotionSensor, "microphone")).toBeDefined();
    expect(acc.getServiceById(Service.Switch, "hologram")).toBeUndefined();
    expect(c.sensors.hologram!.detected.value).toBe(1); // "open" = showing
    expect(c.sensors.camera!.detected.value).toBe(1); // detected
    expect(c.sensors.microphone!.detected.value).toBe(false); // motion: not detected
    expect(c.sensors.camera!.fault.value).toBe(0);
    expect(Object.keys(c.statuses)).toEqual([]);
    expect(configuredName(acc.getServiceById(Service.OccupancySensor, "camera")!)).toBe("Camera");
  });

  it("publishes with the fixed port, the ciao advertiser and the exact name", () => {
    const { frame } = build();
    const info = frame.publishInfo(51836);
    expect(info).toMatchObject({ port: 51836, category: 8, advertiser: "ciao", addIdentifyingMaterial: false, username: TEST_IDENTITY.accessoryId });
  });
});

describe("AI Mode", () => {
  it("reads the director's setting", async () => {
    const { c, ai } = build();
    expect(await c.aiMode.handleGetRequest()).toBe(false);
    ai.set({ aiMode: true });
    expect(await c.aiMode.handleGetRequest()).toBe(true);
  });

  it("while the director link is down, a read and a write answer HomeKit's no-response error", async () => {
    const { c, ai } = build({ ai: fakeAi({ connected: false }) });
    await expect(c.aiMode.handleGetRequest()).rejects.toBe(NO_RESPONSE);
    await expect(c.aiMode.handleSetRequest(true)).rejects.toBe(NO_RESPONSE);
    expect(ai.calls).toEqual([]);
    expect(HAP_STATUS.communicationFailure).toBe(NO_RESPONSE);
  });

  it("a write from Home succeeds only after the director confirms it", async () => {
    const ai = fakeAi();
    let confirm: () => void = () => {};
    ai.behave(
      (on) =>
        new Promise<void>((resolve) => {
          confirm = () => {
            ai.set({ aiMode: on });
            resolve();
          };
        }),
    );
    const { c, lines } = build({ ai });
    let settled = false;
    const write = c.aiMode.handleSetRequest(true).then(() => (settled = true));
    await new Promise((r) => setTimeout(r, 30));
    expect(settled).toBe(false);
    expect(ai.calls).toEqual([true]);
    confirm();
    await write;
    expect(settled).toBe(true);
    expect(c.aiMode.value).toBe(true);
    expect(lines.join("\n")).toMatch(/AI Mode switched on from Home \(confirmed by the director\)/);
  });

  it("refused (no key): a not-allowed error, and the switch stays off", async () => {
    const ai = fakeAi({ aiAvailable: false });
    ai.behave(async () => {
      throw new LinkError("refused", "AI mode cannot be switched on: no CEREBRAS_API_KEY");
    });
    const { c } = build({ ai });
    await expect(c.aiMode.handleSetRequest(true)).rejects.toBe(NOT_ALLOWED);
    expect(c.aiMode.value).toBe(false);
    await new Promise((r) => setImmediate(r));
    expect(await c.aiMode.handleGetRequest()).toBe(false);
  });

  it("no confirmation in time, or the link drops: no-response error, the switch shows the truth", async () => {
    const ai = fakeAi();
    ai.behave(async () => {
      throw new LinkError("timeout", "the director did not confirm");
    });
    const { c } = build({ ai });
    await expect(c.aiMode.handleSetRequest(true)).rejects.toBe(NO_RESPONSE);
    expect(c.aiMode.value).toBe(false);
    ai.behave(async () => {
      throw new LinkError("down", "gone");
    });
    await expect(c.aiMode.handleSetRequest(true)).rejects.toBe(NO_RESPONSE);
  });

  it("the director's changes are pushed to the switch (for example back to off after a restart)", async () => {
    const { frame, c } = build({ ai: fakeAi({ aiMode: true }) });
    expect(c.aiMode.value).toBe(true);
    frame.applyDirector({ connected: true, aiMode: false, aiAvailable: true });
    expect(c.aiMode.value).toBe(false);
  });
});

describe("statuses", () => {
  it("read on or off from a fresh heartbeat", async () => {
    const { frame, c } = build({ readings: readingsFromStatus(launcherStatus({ mic: "off" })) });
    expect(await c.statuses.hologram!.handleGetRequest()).toBe(true);
    expect(await c.statuses.camera!.handleGetRequest()).toBe(true);
    expect(await c.statuses.microphone!.handleGetRequest()).toBe(false);
    // The state file keeps its shape (the launcher reads it).
    expect(frame.values().sensors.microphone).toEqual({ name: "Microphone", active: false, fault: false });
    expect(frame.values().sensors.hologram).toEqual({ name: "Hologram", active: true, fault: false });
  });

  it("changes are pushed to Home as they happen", () => {
    const { frame, c } = build({ readings: readingsFromStatus(launcherStatus()) });
    expect(c.statuses.camera!.value).toBe(true);
    frame.applySensors(readingsFromStatus(launcherStatus({ camera: "stalled" })));
    expect(c.statuses.camera!.value).toBe(false);
    expect(c.statuses.hologram!.value).toBe(true);
  });

  it("stale heartbeat or no launcher: all three read off (never 'No Response'), and on again when it comes back", async () => {
    const { frame, c } = build({ readings: readingsFromStatus(launcherStatus()) });
    frame.applySensors(readingsFromStatus(launcherStatus({ ageMs: 30_000 })));
    for (const id of ["hologram", "camera", "microphone"]) {
      expect(await c.statuses[id]!.handleGetRequest()).toBe(false);
      expect(c.statuses[id]!.value).toBe(false);
    }
    frame.applySensors(faulted("the launcher cannot be read"));
    expect(frame.values().sensors.hologram).toEqual({ name: "Hologram", active: false, fault: true });
    expect(await c.statuses.hologram!.handleGetRequest()).toBe(false);
    frame.applySensors(readingsFromStatus(launcherStatus()));
    expect(await c.statuses.hologram!.handleGetRequest()).toBe(true);
    expect(frame.values().sensors.hologram).toEqual({ name: "Hologram", active: true, fault: false });
  });

  it("before the launcher is first read, all three read off", async () => {
    const { c } = build();
    for (const id of ["hologram", "camera", "microphone"]) expect(await c.statuses[id]!.handleGetRequest()).toBe(false);
  });

  it("a write from Home succeeds, changes nothing, and the true value is pushed back to every controller", async () => {
    const readings = readingsFromStatus(launcherStatus({ mic: "off" }));
    const { frame, c, lines, ai } = build({ readings });
    const changes: Pick<CharacteristicChange, "reason" | "newValue" | "originator">[] = [];
    c.statuses.hologram!.on("change", (ch: CharacteristicChange) => changes.push({ reason: ch.reason, newValue: ch.newValue, originator: ch.originator }));

    // Home switches the (showing) Hologram off: the write succeeds, and the library holds the
    // written value for the moment...
    const t0 = Date.now();
    await expect(c.statuses.hologram!.handleSetRequest(false)).resolves.toBeUndefined();
    expect(c.statuses.hologram!.value).toBe(false);
    // ...nothing else changed: not the readings, not the other rows, not AI Mode.
    expect(frame.values().sensors.hologram).toEqual({ name: "Hologram", active: true, fault: false });
    expect(c.statuses.camera!.value).toBe(true);
    expect(ai.calls).toEqual([]);
    expect(c.aiMode.value).toBe(false);
    expect(lines.join("\n")).toContain(`info Home tried to switch "Hologram"; it is a status and cannot be switched`);

    // ...and about 300 ms later the true value is pushed (an update from no controller, so the
    // library sends it to every controller, the one that wrote included).
    await waitFor(() => c.statuses.hologram!.value === true, 2000);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(TIMING.statusSnapBackMs - 50);
    expect(changes).toEqual([
      { reason: "write", newValue: false, originator: undefined },
      { reason: "update", newValue: true, originator: undefined },
    ]);
    expect(await c.statuses.hologram!.handleGetRequest()).toBe(true);

    // The other way: Home switches the (silent) Microphone on; a read in the meantime already
    // answers the truth, and it snaps back to off.
    await c.statuses.microphone!.handleSetRequest(true);
    expect(await c.statuses.microphone!.handleGetRequest()).toBe(false);
    await new Promise((r) => setTimeout(r, TIMING.statusSnapBackMs + 100));
    expect(c.statuses.microphone!.value).toBe(false);
    expect(frame.values().sensors.microphone!.active).toBe(false);
  });

  it("a write while the statuses are unknown snaps back to off; a change during the wait is what gets pushed", async () => {
    const { frame, c } = build();
    await c.statuses.camera!.handleSetRequest(true);
    expect(c.statuses.camera!.value).toBe(true); // what the library holds right after the write
    // The readings arrive before the snap-back: the push shows them, and the snap-back keeps them.
    frame.applySensors(readingsFromStatus(launcherStatus({ camera: "running" })));
    expect(c.statuses.camera!.value).toBe(true);
    await new Promise((r) => setTimeout(r, TIMING.statusSnapBackMs + 100));
    expect(c.statuses.camera!.value).toBe(true);
    // And again with no readings: back to off.
    frame.applySensors(faulted("gone"));
    await c.statuses.camera!.handleSetRequest(true);
    await waitFor(() => c.statuses.camera!.value === false, 2000);
  });

  it("Home renaming a service is accepted and logged", async () => {
    const { c, lines } = build();
    await c.names.camera!.handleSetRequest("Camera Input");
    expect(c.names.camera!.value).toBe("Camera Input");
    expect(lines.join("\n")).toContain(`info Home renamed "Camera" to "Camera Input"`);
  });
});

describe("the update on an already-paired accessory (the library's configuration number)", () => {
  /**
   * What publish() does with the configuration (hap-nodejs 0.14.3, Accessory.publish): assign ids
   * from the accessory's id cache, take the accessory's description without values, and hand it to
   * AccessoryInfo.checkForCurrentConfigurationNumberIncrement. Here the id cache and the
   * AccessoryInfo live in memory only: their save() is replaced, so nothing is written anywhere.
   */
  function describeAsPublished(frame: FrameAccessory, cache: IdentifierCache): Parameters<AccessoryInfo["checkForCurrentConfigurationNumberIncrement"]>[0] {
    const acc = frame.accessory;
    acc.addService(Service.ProtocolInformation).setCharacteristic(Characteristic.Version, "1.1.0");
    acc._identifierCache = cache;
    acc._assignIDs(cache);
    return (acc as unknown as { internalHAPRepresentation(assignIds: boolean): Parameters<AccessoryInfo["checkForCurrentConfigurationNumberIncrement"]>[0] }).internalHAPRepresentation(false);
  }

  /** The table as it was before this change: three occupancy sensors, the old names, no ConfiguredName. */
  function buildOld(): FrameAccessory {
    const old: Row[] = [
      { id: "ai-mode", name: "AI Mode", kind: "switch", source: { from: "director", field: "aiMode" } },
      { id: "hologram", name: "Hologram", kind: "occupancy", source: { from: "launcher", reading: "hologram" } },
      { id: "camera", name: "Camera Input", kind: "occupancy", source: { from: "launcher", reading: "camera" } },
      { id: "microphone", name: "Microphone Input", kind: "occupancy", source: { from: "launcher", reading: "microphone" } },
    ];
    const { frame } = build({ rows: old });
    for (const svc of rowServices(frame)) {
      const cn = svc.characteristics.find((ch) => ch.UUID === Characteristic.ConfiguredName.UUID);
      if (cn) svc.removeCharacteristic(cn);
    }
    return frame;
  }

  it("goes up by one when the services change, keeps the pairing and the AI Mode switch's ids", () => {
    const cache = new IdentifierCache(TEST_IDENTITY.accessoryId);
    cache.save = () => {};
    const info = AccessoryInfo.create(TEST_IDENTITY.accessoryId);
    info.save = () => {};
    info.addPairedClient("00000000-0000-0000-0000-000000000001", Buffer.alloc(32), 1 as PermissionTypes);

    // The accessory as it was published and paired.
    const before = buildOld();
    info.checkForCurrentConfigurationNumberIncrement(describeAsPublished(before, cache), true);
    const numberBefore = info.getConfigVersion();
    const aiOnIid = before.characteristics.aiMode.iid;
    const oldSensorIids = rowServices(before).filter((s) => s.UUID === Service.OccupancySensor.UUID).map((s) => s.iid);
    expect(oldSensorIids).toHaveLength(3);

    // A restart with no change keeps the number.
    expect(info.checkForCurrentConfigurationNumberIncrement(describeAsPublished(buildOld(), cache), true)).toBe(false);
    expect(info.getConfigVersion()).toBe(numberBefore);

    // A restart with this change: the number goes up by one (paired controllers see it in the
    // advertisement's "c#" and read the accessory again); the pairing is untouched.
    const after = build().frame;
    expect(info.checkForCurrentConfigurationNumberIncrement(describeAsPublished(after, cache), true)).toBe(true);
    expect(info.getConfigVersion()).toBe(numberBefore + 1);
    expect(info.paired()).toBe(true);

    // AI Mode keeps its service and On ids (scenes and automations that use it keep working);
    // the statuses are new services with new ids, none reusing an old sensor's.
    expect(after.characteristics.aiMode.iid).toBe(aiOnIid);
    expect(after.accessory.getServiceById(Service.Switch, "ai-mode")!.iid).toBe(before.accessory.getServiceById(Service.Switch, "ai-mode")!.iid);
    for (const id of ["hologram", "camera", "microphone"]) {
      const iid = after.accessory.getServiceById(Service.Switch, id)!.iid;
      expect(iid).toBeGreaterThan(0);
      expect(oldSensorIids).not.toContain(iid);
    }
    // Names alone are values, which the configuration leaves out: renaming a row would not move the number.
    const renamed = build({ rows: ROWS.map((r) => (r.id === "camera" ? { ...r, name: "Cam" } : r)) }).frame;
    expect(info.checkForCurrentConfigurationNumberIncrement(describeAsPublished(renamed, cache), true)).toBe(false);
  });
});
