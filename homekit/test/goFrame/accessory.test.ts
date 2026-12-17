/**
 * The Go Frame accessory, read and written through the real hap-nodejs characteristics the way a
 * paired controller's requests reach them (handleGetRequest, handleSetRequest), on top of the real
 * screen link and monitor (a fake transport) and the real player monitor (stand-in folders and a
 * stand-in player that obeys the contract). Nothing is published.
 */
import fs from "node:fs";
import path from "node:path";
import { AccessoryInfo, Characteristic, HAPStorage, Service } from "hap-nodejs";
import { IdentifierCache } from "hap-nodejs/dist/lib/model/IdentifierCache.js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CHOICE_WAIT_MS, GoFrameAccessory, PLAY_ALL_SUBTYPE, SAME_BREATH_MS, TV_SUBTYPE, checkInputNames, decodeOrder, viewSubtype } from "../../src/goFrame/accessory.ts";
import { GoLink } from "../../src/goFrame/goLink.ts";
import { PlayerMonitor } from "../../src/goFrame/player.ts";
import type { PlayerTiming } from "../../src/goFrame/player.ts";
import { ScreenMonitor } from "../../src/goFrame/screen.ts";
import { GO_FRAME_TIMING } from "../../src/goFrame/settings.ts";
import { localShowFiles } from "../../src/goFrame/showFiles.ts";
import { ViewRegistry, displayOrder } from "../../src/goFrame/viewIds.ts";
import { TEST_IDENTITY, captureLogger, cleanupTmp, makeTmpDir, waitFor } from "../helpers.ts";
import { fakeGo } from "./fakeGo.ts";
import { HAND_PUT, PROGRAMME, standInGo, standInPlayer } from "./standInPlayer.ts";

const NO_RESPONSE = -70402;
const INVALID_VALUE = -70410;
const FAST: PlayerTiming = { tickMs: 20, listMs: 100, oldAfterMs: 300 };
const VIS = Characteristic.CurrentVisibilityState;
const CONF = Characteristic.IsConfigured;
const KEY = Characteristic.RemoteKey;

let dir = "";
let stops: (() => void)[] = [];
// The library's storage (identifier cache, accessory info) in a scratch folder, set once for this
// file before anything uses it: it refuses to change once used, so it can never be the real one here.
let storage = "";
beforeAll(() => {
  storage = makeTmpDir();
  HAPStorage.setCustomStoragePath(storage);
});
afterAll(() => cleanupTmp(storage));
beforeEach(() => {
  dir = makeTmpDir();
  stops = [];
});
afterEach(() => {
  for (const s of stops) s();
  cleanupTmp(dir);
});

/** files: what media/ holds (null: an accessory without a player, as the first version). */
async function build(opts: { go?: ReturnType<typeof fakeGo>; read?: boolean; files?: string[] | null; player?: boolean; titles?: Record<string, string>; viewsFile?: string; root?: string; spares?: number } = {}) {
  const go = opts.go ?? fakeGo({ file: "on", dpms: "On" });
  const { logger, lines } = captureLogger();
  const link = new GoLink({ transport: go.transport, timing: GO_FRAME_TIMING });
  let frame: GoFrameAccessory | null = null;
  const monitor = new ScreenMonitor({ link, pollMs: GO_FRAME_TIMING.pollMs, logger, onChange: (v) => frame?.apply(v) });
  const files = opts.files === undefined ? [...PROGRAMME, ...HAND_PUT] : opts.files;
  let player: PlayerMonitor | null = null;
  let stand: ReturnType<typeof standInPlayer> | null = null;
  let world: ReturnType<typeof standInGo> | null = null;
  let registry: ViewRegistry | null = null;
  if (files !== null) {
    world = standInGo(opts.root ?? dir, files, opts.titles);
    player = new PlayerMonitor({ files: localShowFiles(world.paths), logger, timing: FAST, onChange: (v, w) => frame?.syncPlayer(v, w) });
    registry = ViewRegistry.load(opts.viewsFile ?? path.join(dir, "go-frame-views.json"), logger);
    stand = standInPlayer({ runDir: world.runDir, playlist: [...files].sort() });
    if (opts.player !== false) stand.start();
    stops.push(() => stand?.stop(), () => player?.stop());
  }
  frame = new GoFrameAccessory({ name: "Go Frame Test", identity: TEST_IDENTITY, screen: monitor, player, registry, logger, spares: opts.spares });
  if (opts.read !== false) {
    await monitor.refresh();
    await player?.refresh();
  }
  const input = (name: string) => frame!.parts.inputs.find((s) => s.getCharacteristic(Characteristic.ConfiguredName).value === name)!;
  const idOf = (name: string) => input(name).getCharacteristic(Characteristic.Identifier).value as number;
  return { frame, monitor, go, lines, p: frame.parts, player, stand, world, registry, input, idOf };
}

/** Lets the screen monitor's read after a switch finish. */
async function settle(go: ReturnType<typeof fakeGo>, statusCalls: number) {
  await waitFor(() => go.calls.filter((c) => c.kind === "status").length >= statusCalls);
  await new Promise((r) => setTimeout(r, 10));
}

describe("the accessory is a television", () => {
  it("published on its own as category Television (31), with the fixed port and the exact name", async () => {
    const { frame } = await build({ files: null });
    expect(frame.publishInfo(51827)).toMatchObject({ port: 51827, category: 31, advertiser: "ciao", addIdentifyingMaterial: false, username: TEST_IDENTITY.accessoryId, pincode: TEST_IDENTITY.setupCode });
    expect(frame.accessory.displayName).toBe("Go Frame Test");
    expect(frame.accessory.bridged).toBe(false);
    expect(frame.accessory.bridgedAccessories).toHaveLength(0);
  });

  it("the Television service: primary, Active, ActiveIdentifier 1, ConfiguredName, always discoverable", async () => {
    const { frame, p } = await build({ files: null });
    const tv = frame.accessory.getServiceById(Service.Television, TV_SUBTYPE)!;
    expect(tv).toBe(p.tv);
    expect(tv.isPrimaryService).toBe(true);
    expect(tv.getCharacteristic(Characteristic.ConfiguredName).value).toBe("Go Frame Test");
    expect(tv.getCharacteristic(Characteristic.ActiveIdentifier).value).toBe(1);
    expect(tv.getCharacteristic(Characteristic.SleepDiscoveryMode).value).toBe(Characteristic.SleepDiscoveryMode.ALWAYS_DISCOVERABLE);
    expect(tv.getCharacteristic(Characteristic.Active).value).toBe(Characteristic.Active.ACTIVE);
    const info = frame.accessory.getService(Service.AccessoryInformation)!;
    expect(info.getCharacteristic(Characteristic.Model).value).toBe("Go Frame");
    expect(info.getCharacteristic(Characteristic.SerialNumber).value).toBe(TEST_IDENTITY.serial);
  });

  it("Play all is the first version's input renamed: identifier 1, the same service, configured, shown, an application", async () => {
    const { frame, p } = await build({ files: null });
    const inputs = frame.accessory.services.filter((s) => s.UUID === Service.InputSource.UUID);
    expect(inputs).toEqual([p.playAll]);
    expect(p.playAll.subtype).toBe(PLAY_ALL_SUBTYPE);
    expect(p.tv.linkedServices).toEqual([p.playAll]);
    expect(p.playAll.getCharacteristic(Characteristic.Identifier).value).toBe(1);
    expect(p.playAll.getCharacteristic(Characteristic.ConfiguredName).value).toBe("Play all");
    expect(p.playAll.getCharacteristic(Characteristic.Name).value).toBe("Play all");
    expect(p.playAll.getCharacteristic(CONF).value).toBe(CONF.CONFIGURED);
    expect(p.playAll.getCharacteristic(VIS).value).toBe(VIS.SHOWN);
    expect(p.playAll.getCharacteristic(Characteristic.InputSourceType).value).toBe(Characteristic.InputSourceType.APPLICATION);
    expect(p.displayOrder.value).toBe(displayOrder([1]));
    const others = frame.accessory.services.filter((s) => ![Service.AccessoryInformation.UUID, Service.ProtocolInformation.UUID, Service.Television.UUID, Service.InputSource.UUID].includes(s.UUID));
    expect(others).toEqual([]);
  });

  it("building it and listing the views raises no library warning (every characteristic used is declared for its service)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { frame } = await build();
      expect(frame.inputList().filter((i) => i.shown).length).toBe(11);
      expect(warn).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      error.mockRestore();
    }
  });
});

describe("Active is the Go's screen", () => {
  it("reads dpms: On is active, Off (or standby) is not", async () => {
    const { p, go, monitor } = await build({ files: null });
    expect(await p.active.handleGetRequest()).toBe(1);
    go.set({ dpms: "Off", file: "off" });
    await monitor.refresh();
    expect(await p.active.handleGetRequest()).toBe(0);
    expect(p.active.value).toBe(0);
    go.set({ dpms: "Standby" });
    await monitor.refresh();
    expect(await p.active.handleGetRequest()).toBe(0);
  });

  it("before the first read, and while dpms cannot be read: No Response", async () => {
    const { p, go, monitor } = await build({ files: null, read: false });
    await expect(p.active.handleGetRequest()).rejects.toBe(NO_RESPONSE);
    go.set({ dpms: "unknown" });
    await monitor.refresh();
    await expect(p.active.handleGetRequest()).rejects.toBe(NO_RESPONSE);
  });

  it("a confirmed switch: the write succeeds, the tile follows, and the Go is read again right after", async () => {
    const { p, go, lines, frame } = await build();
    await p.active.handleSetRequest(0);
    expect(go.calls.map((c) => c.kind).slice(0, 2)).toEqual(["status", "write-off"]);
    expect(go.model.file).toBe("off");
    expect(p.active.value).toBe(0);
    expect(frame.values().screen).toBe("off");
    await settle(go, 2);
    expect(await p.active.handleGetRequest()).toBe(0);
    await p.active.handleSetRequest(1);
    expect(go.model.file).toBe("on");
    expect(p.active.value).toBe(1);
    expect(lines.join("\n")).toMatch(/screen off from Home: confirmed \(dpms Off/);
    expect(lines.join("\n")).toMatch(/screen on from Home: confirmed \(dpms On/);
  });

  it("not confirmed (the player is not running): the file is put back to on, Home gets No Response, the tile shows the truth", async () => {
    const go = fakeGo({ file: "on", dpms: "On", player: "stopped", follows: false });
    const { p, lines } = await build({ go });
    await expect(p.active.handleSetRequest(0)).rejects.toBe(NO_RESPONSE);
    expect(go.model.file).toBe("on");
    await settle(go, 2);
    expect(p.active.value).toBe(1);
    expect(lines.join("\n")).toMatch(/screen off from Home: not confirmed \(dpms stayed On; the file was put back to on\)/);
  });

  it("the Go unreachable: reads and writes answer No Response; it comes back by itself", async () => {
    const go = fakeGo({ file: "on", dpms: "On" });
    const { p, monitor, lines } = await build({ go, files: null });
    go.set({ reachable: false });
    await monitor.refresh();
    await expect(p.active.handleGetRequest()).rejects.toBe(NO_RESPONSE);
    await expect(p.active.handleSetRequest(0)).rejects.toBe(NO_RESPONSE);
    go.set({ reachable: true });
    await monitor.refresh();
    expect(await p.active.handleGetRequest()).toBe(1);
    expect(lines.join("\n")).toMatch(/the Go answers again/);
  });

  it("the Go has no user session (no run folder): No Response, nothing changed", async () => {
    const go = fakeGo({ file: "on", dpms: "On", runDir: false });
    const { p, lines } = await build({ go, files: null });
    await expect(p.active.handleSetRequest(0)).rejects.toBe(NO_RESPONSE);
    expect(go.model.dpms).toBe("On");
    expect(lines.join("\n")).toMatch(/the Go refused \(no-runtime-dir\)/);
  });
});

describe("the list", () => {
  it("one input per view, Play all first, each with its identifier, linked to the TV, in the playlist's order", async () => {
    const { frame, p } = await build({ titles: { "00c-mary-meshy": "Mary, Meshy" } });
    const list = frame.inputList();
    expect(list.filter((i) => i.shown).map((i) => `${i.id} ${i.name}`)).toEqual(["1 Play all", "2 Look", "3 Mary today", "4 Mary blender", "5 Mary Meshy", "6 Nativity deep", "7 Temperatures", "8 Rain chance", "9 Countdown", "10 Village", "11 Nativity"]);
    // No spare places are made any more (places added later never reached the phone).
    expect(list.filter((i) => !i.shown)).toEqual([]);
    checkInputNames(list.map((i) => i.name));
    expect(p.tv.linkedServices).toHaveLength(11);
    expect(p.displayOrder.value).toBe(displayOrder([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]));
    for (const s of p.inputs.slice(1)) {
      const id = s.getCharacteristic(Characteristic.Identifier).value as number;
      expect(s.subtype).toBe(viewSubtype(id));
      expect(s.getCharacteristic(VIS).value).toBe(VIS.SHOWN);
      expect(s.getCharacteristic(CONF).value).toBe(CONF.CONFIGURED);
    }
  });

  it("a view that leaves media/ is hidden, not removed, and the layout stays (no new configuration number); a new view takes a place the phone shows, at once", async () => {
    const { frame, player, world, stand, input, lines, registry } = await build();
    // Stand in for publish(): the library's own identifier cache, accessory info and announcer.
    const acc = frame.accessory as unknown as { _identifierCache: unknown; _accessoryInfo: unknown; _advertiser: unknown; internalHAPRepresentation(): unknown };
    acc._identifierCache = new IdentifierCache(TEST_IDENTITY.accessoryId);
    const info = AccessoryInfo.create(TEST_IDENTITY.accessoryId);
    acc._accessoryInfo = info;
    let adverts = 0;
    acc._advertiser = { updateAdvertisement: () => adverts++ };
    type Layout = Parameters<typeof info.checkForCurrentConfigurationNumberIncrement>[0];
    info.checkForCurrentConfigurationNumberIncrement(acc.internalHAPRepresentation() as Layout);
    const c0 = info.getConfigVersion();
    const servicesBefore = frame.accessory.services.length;

    // The Mary stills are set aside and the menu restarts.
    for (const f of ["00a-mary-today.mp4", "00b-mary-blender.mp4", "00c-mary-meshy.mp4"]) fs.rmSync(path.join(world!.media, f));
    const left = [...PROGRAMME, "00-look.mp4", "00d-nativity-deep.mp4"].sort();
    stand!.restart(left);
    await player!.refresh();
    expect(input("Mary today").getCharacteristic(VIS).value).toBe(VIS.HIDDEN);
    expect(input("Mary today").getCharacteristic(CONF).value).toBe(CONF.NOT_CONFIGURED);
    expect(frame.accessory.services.length).toBe(servicesBefore);
    await new Promise((r) => setTimeout(r, 1200));
    expect(info.checkForCurrentConfigurationNumberIncrement(acc.internalHAPRepresentation() as Layout)).toBe(false);
    expect(adverts).toBe(0);
    expect(lines.join("\n")).toMatch(/hidden "Mary today", "Mary blender", "Mary meshy" \(not in media\/ now\)/);

    // Back again: shown in its place, the same service.
    const mary = input("Mary today");
    fs.writeFileSync(path.join(world!.media, "00a-mary-today.mp4"), "clip");
    stand!.restart([...left, "00a-mary-today.mp4"].sort());
    await player!.refresh();
    expect(input("Mary today")).toBe(mary);
    expect(mary.getCharacteristic(VIS).value).toBe(VIS.SHOWN);

    // Home chooses Mary today: the phone shows her place (#3), marked for good. (The other places
    // are marked directly, as if each had been chosen once.)
    await frame.parts.activeIdentifier.handleSetRequest(3);
    expect(lines.join("\n")).toMatch(/place #3 \("Mary today"\) was chosen in Home: the phone shows it/);
    for (let id = 2; id <= 11; id++) registry!.markChosen(id);
    // Mary today is set aside; a view never seen before takes her place: shown at once by events, no new layout.
    fs.rmSync(path.join(world!.media, "00a-mary-today.mp4"));
    fs.writeFileSync(path.join(world!.media, "00e-snow-globe.mp4"), "clip");
    stand!.restart([...left, "00e-snow-globe.mp4"].sort());
    await player!.refresh();
    expect(frame.inputList().find((i) => i.name === "Snow globe")).toMatchObject({ id: 3, shown: true });
    expect(input("Snow globe")).toBe(mary);
    expect(lines.join("\n")).toMatch(/shown at once "Snow globe" in a place the phone shows, once "Mary today" \(#3\)/);
    // Two more take Mary Blender's and Mary Meshy's places (set aside above).
    const more = ["00f-tree.mp4", "00g-star.mp4"];
    for (const f of more) fs.writeFileSync(path.join(world!.media, f), "clip");
    stand!.restart([...left, "00e-snow-globe.mp4", ...more].sort());
    await player!.refresh();
    expect(frame.inputList().filter((i) => ["Tree", "Star"].includes(i.name)).map((i) => i.id)).toEqual([4, 5]);
    await new Promise((r) => setTimeout(r, 1200));
    expect(adverts).toBe(0);
    expect(info.getConfigVersion()).toBe(c0);

    // One more, and no place the phone shows is free: a new place (a new layout, announced once),
    // and a warning that the phone may not show it.
    fs.writeFileSync(path.join(world!.media, "00h-angel.mp4"), "clip");
    stand!.restart([...left, "00e-snow-globe.mp4", ...more, "00h-angel.mp4"].sort());
    await player!.refresh();
    expect(frame.inputList().find((i) => i.name === "Angel")).toMatchObject({ id: 12, shown: true });
    await waitFor(() => adverts === 1, 3000);
    expect(info.getConfigVersion()).toBe(c0 + 1);
    expect(lines.join("\n")).toMatch(/"Angel" \(#12\) is in a place the phone has not been seen to show/);
  });

  it("what hap-nodejs sends Home for a place added later is the same as for a first-day place, but for its numbers (17 Dec: proved from the library, not from the phone)", async () => {
    const { frame, world, stand, player } = await build({ files: [...PROGRAMME, "00a-mary-today.mp4"] });
    const acc = frame.accessory as unknown as { _identifierCache: unknown; internalHAPRepresentation(): unknown; toHAP(c: unknown, get?: boolean): Promise<{ services: { type: string; iid: number; linked?: number[]; characteristics: { type: string; iid: number; value: unknown; perms: string[] }[] }[] }[]> };
    acc._identifierCache = new IdentifierCache(TEST_IDENTITY.accessoryId);
    acc.internalHAPRepresentation(); // ids assigned, as at publish
    // A place added later, first as a spare would be (hidden, not configured), then shown with a view.
    fs.writeFileSync(path.join(world!.media, "00e-snow-globe.mp4"), "clip");
    stand!.restart([...PROGRAMME, "00a-mary-today.mp4", "00e-snow-globe.mp4"].sort());
    await player!.refresh();
    acc.internalHAPRepresentation(); // and for the place added now, as at the next read
    const [db] = await acc.toHAP({ remoteAddress: "127.0.0.1", username: "test" }, true);
    const IDENT = "E6"; // Identifier
    const inputs = db!.services.filter((x) => x.type === "D9");
    const byId = (id: number) => inputs.find((x) => x.characteristics.find((c) => c.type === IDENT)!.value === id)!;
    const first = byId(2);
    const later = byId(frame.inputList().find((i) => i.name === "Snow globe")!.id);
    // The same characteristics, in the same order, with the same permissions; the values differ only in name and number.
    const shape = (svc: typeof first) => svc.characteristics.map((c) => ({ type: c.type, perms: c.perms, value: ["E6", "E3", "23"].includes(c.type) ? "…" : c.value }));
    expect(shape(later)).toEqual(shape(first));
    // Both are linked from the TV and both are in its DisplayOrder.
    const tvSvc = db!.services.find((x) => x.type === "D8")!;
    expect(tvSvc.linked).toEqual(expect.arrayContaining([first.iid, later.iid]));
    const order = decodeOrder(String(tvSvc.characteristics.find((c) => c.type === "136")!.value));
    expect(order).toEqual(expect.arrayContaining([2, frame.inputList().find((i) => i.name === "Snow globe")!.id]));
  });

  it("an older player (no lkg-playing): Play all only, views hidden; nothing added on a first start", async () => {
    const first = await build({ player: false });
    expect(first.frame.inputList()).toEqual([{ id: 1, name: "Play all", shown: true, key: null }]);
    expect(first.frame.accessory.services.filter((s) => s.UUID === Service.InputSource.UUID)).toHaveLength(1);
    // The new player comes: the views appear.
    first.stand!.start();
    await first.player!.refresh();
    expect(first.frame.inputList().filter((i) => i.shown)).toHaveLength(11);
    expect(first.frame.inputList()).toHaveLength(11);
    // It goes (a restart of the Go brings back the older build): hidden, kept.
    fs.rmSync(path.join(first.world!.runDir, "lkg-playing"));
    first.stand!.stop();
    await new Promise((r) => setTimeout(r, 350));
    await first.player!.refresh();
    expect(first.frame.inputList().filter((i) => i.shown).map((i) => i.name)).toEqual(["Play all"]);
    expect(first.frame.inputList()).toHaveLength(11);
  });

  it("the Go's views file of 17 Dec, 08:39, through a restart of the helper: the deeper countdown takes the hidden look's place, shown at once; its later place stays as a spare", async () => {
    const viewsFile = path.join(dir, "go-frame-views.json");
    const seen = new Date(Date.now() - 3600_000).toISOString();
    const rec = (id: number, name: string, listed = true) => ({ id, listed, seen, name });
    fs.writeFileSync(
      viewsFile,
      JSON.stringify({
        version: 1,
        next: 13,
        views: {
          "file:00-look": rec(2, "Countdown deeper 2"),
          "file:00a-mary-today": rec(3, "Mary today"),
          "file:00b-mary-blender": rec(4, "Mary Blender"),
          "file:00c-mary-meshy": rec(5, "Mary Meshy"),
          "file:00d-nativity-deep": rec(6, "Nativity deeper"),
          "programme:temps": rec(7, "Temperatures"),
          "programme:rain": rec(8, "Rain chance"),
          "programme:countdown": rec(9, "Countdown"),
          "programme:mountain": rec(10, "Village"),
          "programme:nativity": rec(11, "Nativity"),
          "file:00e-countdown-deeper": rec(12, "Countdown deeper"),
        },
      }),
    );
    const files = [...PROGRAMME.filter((f) => !f.includes("-rain-")), "00a-mary-today.mp4", "00b-mary-blender.mp4", "00c-mary-meshy.mp4", "00d-nativity-deep.mp4", "00e-countdown-deeper.mp4"];
    const titles = { "00a-mary-today": "Mary today", "00b-mary-blender": "Mary Blender", "00c-mary-meshy": "Mary Meshy", "00d-nativity-deep": "Nativity deeper", "00e-countdown-deeper": "Countdown deeper", "00-look": "Countdown deeper" };
    // The helper starts: every remembered place, hidden, names as they were.
    const { frame, player, lines, p } = await build({ files, titles, viewsFile, read: false });
    const byId = (id: number) => p.inputs.find((s) => s.getCharacteristic(Characteristic.Identifier).value === id);
    const two = byId(2)!;
    expect(two.getCharacteristic(Characteristic.ConfiguredName).value).toBe("Countdown deeper 2");
    expect(byId(12)).toBeDefined();
    // The first read of the player: the new player runs.
    await player!.refresh();
    expect(frame.parts.inputs.find((s) => s.getCharacteristic(Characteristic.Identifier).value === 2)).toBe(two);
    expect(two.getCharacteristic(Characteristic.ConfiguredName).value).toBe("Countdown deeper");
    expect(two.getCharacteristic(VIS).value).toBe(VIS.SHOWN);
    // Its own later place stays, hidden, as a spare: no new layout.
    expect(byId(12)!.getCharacteristic(Characteristic.ConfiguredName).value).toBe("Spare 12");
    expect(byId(12)!.getCharacteristic(VIS).value).toBe(VIS.HIDDEN);
    expect(frame.inputList().map((i) => `${i.id} ${i.name}${i.shown ? "" : " (hidden)"}`)).toEqual([
      "1 Play all",
      "3 Mary today",
      "4 Mary Blender",
      "5 Mary Meshy",
      "6 Nativity deeper",
      "2 Countdown deeper",
      "7 Temperatures",
      "9 Countdown",
      "10 Village",
      "11 Nativity",
      "8 Rain chance (hidden)",
      "12 Spare 12 (hidden)",
    ]);
    const saved = fs.readFileSync(viewsFile, "utf8");
    expect(saved).not.toContain("Countdown deeper 2");
    expect(JSON.parse(saved).views["file:00e-countdown-deeper"]).toMatchObject({ id: 2, listed: true });
    expect(JSON.parse(saved).views["file:00-look"]).toBeUndefined();
    expect(lines.join("\n")).toMatch(/shown at once "Countdown deeper" in the place of the hidden "Countdown deeper 2" \(#2\)/);
    expect(lines.join("\n")).toMatch(/places 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 marked as shown on the phone/);
    expect(lines.join("\n")).not.toMatch(/a new layout/);
  });

  it("a restart of the helper rebuilds the same inputs from the views file (same services, same identifiers)", async () => {
    const viewsFile = path.join(dir, "views.json");
    const a = await build({ viewsFile, root: path.join(dir, "a") });
    const before = a.frame.inputList();
    const subtypes = a.frame.parts.inputs.map((s) => s.subtype);
    a.player!.stop();
    // The helper starts again; before the player is read, every remembered view is there, hidden.
    const b = await build({ viewsFile, root: path.join(dir, "b"), read: false });
    expect(b.frame.parts.inputs.map((s) => s.subtype)).toEqual(subtypes);
    expect(b.frame.inputList().filter((i) => i.shown)).toHaveLength(1);
    await b.player!.refresh();
    expect(b.frame.inputList()).toEqual(before);
  });
});

describe("the tick", () => {
  it("follows what plays, view by view; the projector counts as the view after it", async () => {
    const { p, stand, idOf, player } = await build();
    expect(await p.activeIdentifier.handleGetRequest()).toBe(idOf("Look"));
    player!.start();
    stand!.restart([...PROGRAMME]);
    await waitFor(() => p.activeIdentifier.value === idOf("Temperatures"));
    for (let i = 0; i < 4; i++) stand!.advance();
    await waitFor(() => p.activeIdentifier.value === idOf("Rain chance"));
    expect(await p.activeIdentifier.handleGetRequest()).toBe(idOf("Rain chance"));
  });

  it("an older player: the tick stays on Play all", async () => {
    const { p } = await build({ player: false });
    expect(await p.activeIdentifier.handleGetRequest()).toBe(1);
  });
});

describe("choosing in Home", () => {
  it("a view plays at once and is held; Home has its answer in time; the tick stays on it", async () => {
    const { p, stand, idOf, player } = await build();
    player!.start();
    const t = Date.now();
    await p.activeIdentifier.handleSetRequest(idOf("Village"));
    expect(Date.now() - t).toBeLessThan(CHOICE_WAIT_MS);
    expect(stand!.seen).toEqual(["play 12-mountain-arrive.mp4 13-mountain-stay.mp4 13-mountain-stay.mp4"]);
    expect(stand!.state).toMatchObject({ file: "12-mountain-arrive.mp4", mode: "held" });
    stand!.advance();
    stand!.advance();
    stand!.advance();
    await new Promise((r) => setTimeout(r, 80));
    expect(stand!.state.file).toBe("13-mountain-stay.mp4");
    expect(p.activeIdentifier.value).toBe(idOf("Village"));
  });

  it("Play all: the round again, from the view playing", async () => {
    const { p, stand, idOf } = await build();
    await p.activeIdentifier.handleSetRequest(idOf("Countdown"));
    await p.activeIdentifier.handleSetRequest(1);
    expect(stand!.seen.at(-1)).toBe("all");
    expect(stand!.state.mode).toBe("all");
  });


  it("an input that is not in the list now, or never was: refused, and the tick is put back", async () => {
    const { p, world, stand, player, idOf } = await build();
    const mary = idOf("Mary today");
    fs.rmSync(path.join(world!.media, "00a-mary-today.mp4"));
    stand!.restart([...PROGRAMME, "00-look.mp4", "00b-mary-blender.mp4", "00c-mary-meshy.mp4", "00d-nativity-deep.mp4"].sort());
    await player!.refresh();
    for (const bad of [mary, 0, 99]) await expect(p.activeIdentifier.handleSetRequest(bad)).rejects.toBe(INVALID_VALUE);
    expect(stand!.seen).toEqual([]);
  });

  it("the player does not do it: No Response, in time", async () => {
    const { p, stand, idOf } = await build();
    stand!.reading(false);
    const t = Date.now();
    await expect(p.activeIdentifier.handleSetRequest(idOf("Village"))).rejects.toBe(NO_RESPONSE);
    expect(Date.now() - t).toBeLessThan(CHOICE_WAIT_MS + 1000);
  });

  it("an older player: Play all is accepted and changes nothing, as before; a view number is refused", async () => {
    const { p, world } = await build({ player: false });
    await p.activeIdentifier.handleSetRequest(1);
    await expect(p.activeIdentifier.handleSetRequest(2)).rejects.toBe(INVALID_VALUE);
    expect(fs.existsSync(path.join(world!.runDir, "lkg-play"))).toBe(false);
  });

  it("renames from Home are kept and logged", async () => {
    const { p, lines, input } = await build();
    await p.tv.getCharacteristic(Characteristic.ConfiguredName).handleSetRequest("Shelf TV");
    expect(p.tv.getCharacteristic(Characteristic.ConfiguredName).value).toBe("Shelf TV");
    await input("Village").getCharacteristic(Characteristic.ConfiguredName).handleSetRequest("Ski hill");
    expect(lines.join("\n")).toMatch(/renamed the TV "Go Frame Test" to "Shelf TV"/);
    expect(lines.join("\n")).toMatch(/renamed the input "Village" to "Ski hill"/);
  });
});

/**
 * Writes as a controller's request reaches the accessory: through hap-nodejs's own handler for a
 * PUT /characteristics (Accessory.handleSetCharacteristics), which starts every write of one
 * request at once, in the request's order. Resolves with the response once all are answered.
 */
function controller(frame: GoFrameAccessory) {
  const acc = frame.accessory as unknown as {
    _identifierCache: unknown;
    internalHAPRepresentation(): unknown;
    handleSetCharacteristics(conn: unknown, req: unknown, cb: (err: unknown, res: { characteristics: { iid: number; status: number }[] }) => void): void;
  };
  acc._identifierCache = new IdentifierCache(TEST_IDENTITY.accessoryId);
  acc.internalHAPRepresentation(); // aid and iids assigned, as at publish
  const conn = { username: "test-controller", remoteAddress: "127.0.0.1" };
  return (writes: [Characteristic, number][]) =>
    new Promise<{ ms: number; status: number[] }>((resolve) => {
      const t = Date.now();
      acc.handleSetCharacteristics(conn, { characteristics: writes.map(([c, value]) => ({ aid: 1, iid: c.iid, value })) }, (_err, res) =>
        resolve({ ms: Date.now() - t, status: writes.map(([c]) => res.characteristics.find((x) => x.iid === c.iid)!.status) }),
      );
    });
}
const kinds = (go: ReturnType<typeof fakeGo>) => go.calls.map((c) => c.kind).filter((k) => k !== "status");
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("the screen and a choice (16 Dec, 23:00: a scene turned the TV off with Play all, and the dark screen flashed)", () => {
  it("the log's order: one request, Play all then Active off, the screen dark: it stays dark; the round is unlocked", async () => {
    const go = fakeGo({ file: "off", dpms: "Off" });
    const { frame, p, stand } = await build({ go });
    const put = controller(frame);
    const r = await put([[p.activeIdentifier, 1], [p.active, 0]]);
    expect(r.status).toEqual([0, 0]);
    await pause(SAME_BREATH_MS + 400);
    expect(kinds(go)).toEqual(["write-off"]);
    expect(go.model.dpms).toBe("Off");
    expect(stand!.seen).toEqual(["all"]);
  });

  it("the other order (Active off first, then Play all), and two requests a moment apart either way: dark", async () => {
    for (const order of ["off-first", "two requests, choice first", "two requests, off first"] as const) {
      const go = fakeGo({ file: "off", dpms: "Off" });
      const { frame, p, stand } = await build({ go, root: path.join(dir, order.replace(/\W/g, "-")), viewsFile: path.join(dir, `${order.replace(/\W/g, "-")}.json`) });
      const put = controller(frame);
      if (order === "off-first") await put([[p.active, 0], [p.activeIdentifier, 1]]);
      else if (order === "two requests, choice first") {
        await put([[p.activeIdentifier, 1]]);
        await pause(300);
        await put([[p.active, 0]]);
      } else {
        await put([[p.active, 0]]);
        await pause(300);
        await put([[p.activeIdentifier, 1]]);
      }
      await pause(SAME_BREATH_MS + 400);
      expect(kinds(go), order).toEqual(["write-off"]);
      expect(go.model.dpms, order).toBe("Off");
      expect(stand!.seen, order).toEqual(["all"]);
    }
  });

  it("a view with Active off in the same breath, either order, one request or two: the view is chosen, the screen stays dark", async () => {
    for (const order of ["view first", "off first", "two requests, view first", "two requests, off first"] as const) {
      const go = fakeGo({ file: "off", dpms: "Off" });
      const { frame, p, stand, idOf, lines } = await build({ go, root: path.join(dir, order.replace(/\W/g, "-")), viewsFile: path.join(dir, `${order.replace(/\W/g, "-")}.json`) });
      const put = controller(frame);
      const view = idOf("Village");
      if (order === "view first") await put([[p.activeIdentifier, view], [p.active, 0]]);
      else if (order === "off first") await put([[p.active, 0], [p.activeIdentifier, view]]);
      else if (order === "two requests, view first") {
        await put([[p.activeIdentifier, view]]);
        await pause(300);
        await put([[p.active, 0]]);
      } else {
        await put([[p.active, 0]]);
        await pause(300);
        await put([[p.activeIdentifier, view]]);
      }
      await pause(SAME_BREATH_MS + 400);
      expect(kinds(go), order).toEqual(["write-off"]);
      expect(go.model.dpms, order).toBe("Off");
      expect(stand!.state.file, order).toBe("12-mountain-arrive.mp4");
      expect(lines.join("\n"), order).toMatch(/"Village" was chosen with the TV switched (off )?in the same breath: the screen follows the switch/);
    }
  });

  it("a view tapped with the screen dark: played at once, Home answered at once, the screen lit a breath later", async () => {
    const go = fakeGo({ file: "off", dpms: "Off" });
    const { frame, p, stand, idOf, lines } = await build({ go });
    const put = controller(frame);
    const r = await put([[p.activeIdentifier, idOf("Nativity")]]);
    expect(r.status).toEqual([0]);
    expect(r.ms).toBeLessThan(SAME_BREATH_MS);
    expect(stand!.state.file).toBe("15-nativity-nativity-arrive.mp4");
    expect(kinds(go)).toEqual([]);
    await waitFor(() => go.model.dpms === "On", SAME_BREATH_MS + 2000);
    expect(kinds(go)).toEqual(["write-on"]);
    expect(lines.join("\n")).toMatch(/screen on from Home \("Nativity" chosen\): confirmed/);
  });

  it("Play all alone never lights a dark screen; it only unlocks the round", async () => {
    const go = fakeGo({ file: "off", dpms: "Off" });
    const { frame, p, stand, idOf } = await build({ go });
    const put = controller(frame);
    await put([[p.activeIdentifier, idOf("Countdown")]]);
    await put([[p.active, 0]]); // within the breath: the countdown does not light it either
    await pause(SAME_BREATH_MS + 400);
    go.calls.length = 0;
    await put([[p.activeIdentifier, 1]]);
    await pause(SAME_BREATH_MS + 400);
    expect(kinds(go)).toEqual([]);
    expect(go.model.dpms).toBe("Off");
    expect(stand!.state.mode).toBe("all");
  });

  it("the 05:30 automation (on, with Play all): the screen lights, through Active, once", async () => {
    const go = fakeGo({ file: "off", dpms: "Off" });
    const { frame, p, stand } = await build({ go });
    const put = controller(frame);
    const r = await put([[p.active, 1], [p.activeIdentifier, 1]]);
    expect(r.status).toEqual([0, 0]);
    await pause(SAME_BREATH_MS + 400);
    expect(kinds(go)).toEqual(["write-on"]);
    expect(go.model.dpms).toBe("On");
    expect(stand!.seen).toEqual(["all"]);
  });

  it("a scene with a view and on: lit once, through Active, the view held", async () => {
    const go = fakeGo({ file: "off", dpms: "Off" });
    const { frame, p, stand, idOf } = await build({ go });
    const put = controller(frame);
    await put([[p.activeIdentifier, idOf("Village")], [p.active, 1]]);
    await pause(SAME_BREATH_MS + 400);
    expect(kinds(go)).toEqual(["write-on"]);
    expect(stand!.state).toMatchObject({ file: "12-mountain-arrive.mp4", mode: "held" });
  });
});

describe("the remote", () => {
  it("right and left (and next and previous track): the next or previous view, held; quick presses step on", async () => {
    const { p, stand, idOf } = await build();
    await p.activeIdentifier.handleSetRequest(idOf("Countdown"));
    await p.remoteKey.handleSetRequest(KEY.ARROW_RIGHT);
    expect(p.activeIdentifier.value).toBe(idOf("Village"));
    await waitFor(() => stand!.state.file === "12-mountain-arrive.mp4");
    await p.remoteKey.handleSetRequest(KEY.ARROW_LEFT);
    await waitFor(() => stand!.state.file === "08-countdown-in.mp4");
    await p.remoteKey.handleSetRequest(KEY.NEXT_TRACK);
    await p.remoteKey.handleSetRequest(KEY.NEXT_TRACK);
    expect(p.activeIdentifier.value).toBe(idOf("Nativity"));
    await waitFor(() => stand!.state.file === "15-nativity-nativity-arrive.mp4");
    expect(stand!.state.mode).toBe("held");
    await p.remoteKey.handleSetRequest(KEY.PREVIOUS_TRACK);
    await waitFor(() => stand!.state.file === "12-mountain-arrive.mp4");
  });

  it("play/pause pauses and resumes; select and the other keys do nothing", async () => {
    const { p, stand } = await build();
    await p.remoteKey.handleSetRequest(KEY.PLAY_PAUSE);
    await waitFor(() => stand!.state.state === "paused");
    await p.remoteKey.handleSetRequest(KEY.PLAY_PAUSE);
    await waitFor(() => stand!.state.state === "playing");
    const seen = stand!.seen.length;
    for (const k of [KEY.SELECT, KEY.ARROW_UP, KEY.ARROW_DOWN, KEY.BACK, KEY.INFORMATION]) await p.remoteKey.handleSetRequest(k);
    await new Promise((r) => setTimeout(r, 150));
    expect(stand!.seen.length).toBe(seen);
  });

  it("an older player: keys are accepted and do nothing", async () => {
    const { p, world } = await build({ player: false });
    for (const k of [KEY.ARROW_RIGHT, KEY.PLAY_PAUSE]) await p.remoteKey.handleSetRequest(k);
    expect(fs.existsSync(path.join(world!.runDir, "lkg-play"))).toBe(false);
  });
});

describe("names", () => {
  it("checkInputNames refuses names Home cannot show, and twins", () => {
    expect(() => checkInputNames(["Play all", "Village"])).not.toThrow();
    expect(() => checkInputNames(["<b>"])).toThrow(/Home can show/);
    expect(() => checkInputNames(["Mary", "mary"])).toThrow(/twice/);
  });
});
