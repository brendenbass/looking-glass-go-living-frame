/**
 * The whole chain on this Mac: the accessory built from the table, the link to the REAL director
 * (its own code, in the frame start, on a random 127.0.0.1 port, with a made-up key and a fetch
 * that refuses everything, so no model request can leave), and a fake launcher over HTTP.
 * Nothing is published to the network here: HomeKit's side is driven through the library's own
 * characteristic handlers, which is where a paired controller's reads and writes end up.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../director/src/app.ts";
import type { App } from "../../director/src/app.ts";
import { loadConfig } from "../../director/src/config.ts";
import type { DirectorConfig } from "../../director/src/config.ts";
import { silentLogger } from "../../director/src/log.ts";
import type { FetchLike } from "../../director/src/modelClient.ts";
import { FrameAccessory } from "../src/accessory.ts";
import { DirectorLink } from "../src/directorLink.ts";
import { LauncherPoll } from "../src/launcherPoll.ts";
import { ROWS } from "../src/rows.ts";
import { TEST_IDENTITY, captureLogger, cleanupTmp, fakeLauncher, launcherStatus, makeTmpDir, waitFor } from "./helpers.ts";

const MADE_UP_KEY = "csk-made-up-homekit-test-key-0000";
const NO_RESPONSE = -70402;
const NOT_ALLOWED = -70412;

let dir: string;
let app: App | null = null;
let launcher: Awaited<ReturnType<typeof fakeLauncher>>;
let link: DirectorLink;
let poll: LauncherPoll;
const fetchCalls: string[] = [];
const refusingFetch: FetchLike = async (url) => {
  fetchCalls.push(url);
  throw new Error("no model request may be made in this test");
};

function directorConfig(mode: "frame" | "mock"): DirectorConfig {
  const c = loadConfig({}, { modeOverride: mode, dataDir: path.join(dir, "director-data") });
  return { ...c, port: 0, roam: { ...c.roam, enabled: false } };
}

async function startDirector(opts: { mode?: "frame" | "mock"; key?: boolean } = {}): Promise<App> {
  const o: Parameters<typeof createApp>[0] = { config: directorConfig(opts.mode ?? "frame"), logger: silentLogger, fetch: refusingFetch, modelEndpoint: "http://127.0.0.1:9/v1/chat/completions" };
  if (opts.key !== false) o.apiKey = MADE_UP_KEY;
  app = await createApp(o);
  return app;
}

function wire(port: number) {
  const { logger, lines } = captureLogger();
  let frame: FrameAccessory | null = null;
  link = new DirectorLink({ url: `ws://127.0.0.1:${port}`, logger, reconnectMs: [50], confirmTimeoutMs: 1500, onChange: (v) => frame?.applyDirector(v) });
  poll = new LauncherPoll({ url: launcher.url, logger, onChange: (r) => frame?.applySensors(r) });
  frame = new FrameAccessory({ name: "Living Frame Test", identity: TEST_IDENTITY, rows: ROWS, ai: link, readings: poll.readings(), logger });
  link.start();
  return { frame, lines, c: frame.characteristics };
}

beforeEach(async () => {
  dir = makeTmpDir();
  fetchCalls.length = 0;
  launcher = await fakeLauncher(launcherStatus({ mic: "off" }));
});
afterEach(async () => {
  link?.stop();
  poll?.stop();
  await app?.shutdown();
  app = null;
  await launcher.close();
  cleanupTmp(dir);
});

describe("HomeKit service against the real director and a fake launcher", () => {
  it("AI Mode reads off, switches on and off with confirmation, answers no response when the director stops; statuses follow the launcher", async () => {
    const director = await startDirector();
    const { frame, c, lines } = wire(director.server.port);
    await waitFor(() => link.view().connected);
    expect(link.view()).toMatchObject({ aiMode: false, aiAvailable: true });
    expect(await c.aiMode.handleGetRequest()).toBe(false);

    await poll.pollOnce();
    expect(await c.statuses.hologram!.handleGetRequest()).toBe(true);
    expect(await c.statuses.camera!.handleGetRequest()).toBe(true);
    expect(await c.statuses.microphone!.handleGetRequest()).toBe(false);
    expect(frame.values().sensors.camera).toEqual({ name: "Camera", active: true, fault: false });

    // A write from Home: confirmed by the director's status before it succeeds.
    await c.aiMode.handleSetRequest(true);
    expect(director.director.status()).toMatchObject({ aiMode: true, mode: "live" });
    expect(await c.aiMode.handleGetRequest()).toBe(true);
    await c.aiMode.handleSetRequest(false);
    expect(director.director.status()).toMatchObject({ aiMode: false, mode: "mock" });
    expect(director.director.aiActive()).toBe(false);

    // The launcher's heartbeat goes stale: all three read off (the state file marks the fault).
    launcher.set(launcherStatus({ ageMs: 25_000 }));
    await poll.pollOnce();
    for (const id of ["hologram", "camera", "microphone"]) {
      expect(await c.statuses[id]!.handleGetRequest()).toBe(false);
      expect(frame.values().sensors[id]!.fault).toBe(true);
    }

    // The director stops: AI Mode answers "No Response".
    await director.shutdown();
    app = null;
    await waitFor(() => !link.view().connected);
    await expect(c.aiMode.handleGetRequest()).rejects.toBe(NO_RESPONSE);
    await expect(c.aiMode.handleSetRequest(true)).rejects.toBe(NO_RESPONSE);

    // It comes back (the frame restarts it): off again, as at every director start.
    const again = await startDirector();
    link.stop();
    const second = wire(again.server.port);
    await waitFor(() => link.view().connected);
    expect(await second.c.aiMode.handleGetRequest()).toBe(false);

    expect(fetchCalls).toEqual([]);
    const log = [...lines, ...second.lines].join("\n");
    for (const s of [TEST_IDENTITY.setupCode, TEST_IDENTITY.setupCode.replace(/-/g, ""), TEST_IDENTITY.accessoryId, MADE_UP_KEY]) expect(log).not.toContain(s);
    expect(frame.values().aiMode).toBe("no response");
  });

  it("Home switching a status changes nothing: AI mode stays off in the director, the tiles snap back", async () => {
    const director = await startDirector();
    const { c, lines } = wire(director.server.port);
    await waitFor(() => link.view().connected);
    await poll.pollOnce();
    const launcherReads = launcher.requests();

    await c.statuses.hologram!.handleSetRequest(false);
    await c.statuses.microphone!.handleSetRequest(true);
    await c.statuses.camera!.handleSetRequest(true); // already on: still fine
    expect(director.director.status()).toMatchObject({ aiMode: false, mode: "mock" });
    expect(await c.aiMode.handleGetRequest()).toBe(false);
    await waitFor(() => c.statuses.hologram!.value === true && c.statuses.microphone!.value === false);
    expect(c.statuses.camera!.value).toBe(true);
    expect(launcher.requests()).toBe(launcherReads);
    expect(lines.filter((l) => /Home tried to switch "(Hologram|Microphone|Camera)"; it is a status and cannot be switched/.test(l))).toHaveLength(3);
    expect(fetchCalls).toEqual([]);
  });

  it("a director without a key: AI Mode reads off and switching it on fails with not-allowed", async () => {
    const director = await startDirector({ key: false });
    const { c } = wire(director.server.port);
    await waitFor(() => link.view().connected);
    expect(link.view()).toMatchObject({ aiMode: false, aiAvailable: false });
    await expect(c.aiMode.handleSetRequest(true)).rejects.toBe(NOT_ALLOWED);
    expect(director.director.status().aiMode).toBe(false);
    await c.aiMode.handleSetRequest(false); // the state it is in: fine
    expect(fetchCalls).toEqual([]);
  });

  it("a director started in mock mode (like the dev one from the Claude app): off, and on is refused", async () => {
    const director = await startDirector({ mode: "mock" });
    const { c } = wire(director.server.port);
    await waitFor(() => link.view().connected);
    expect(await c.aiMode.handleGetRequest()).toBe(false);
    await expect(c.aiMode.handleSetRequest(true)).rejects.toBe(NOT_ALLOWED);
  });

  it("Lively against the real director: reads moderate, each place sets the level it keeps, an odd percentage snaps, Terminal changes show", async () => {
    const director = await startDirector();
    const { c } = wire(director.server.port);
    await waitFor(() => link.view().connected);
    const lively = c.lively!;
    expect(await lively.on.handleGetRequest()).toBe(true);
    expect(await lively.speed!.handleGetRequest()).toBe(50);
    await lively.speed!.handleSetRequest(100);
    expect(director.director.status().activity).toBe("high");
    await lively.speed!.handleSetRequest(70);
    expect(director.director.status().activity).toBe("moderate");
    await waitFor(() => lively.speed!.value === 50);
    await lively.on.handleSetRequest(false);
    expect(director.director.status().activity).toBe("low");
    await waitFor(() => lively.on.value === false && lively.speed!.value === 0);
    // Kept by the director in its data folder (AI mode, as ever, is not), and AI mode untouched.
    expect(JSON.parse(fs.readFileSync(path.join(dir, "director-data", "activity.json"), "utf8"))).toEqual({ v: 1, level: "low" });
    expect(director.director.status().aiMode).toBe(false);
    // Set from Terminal (./frame activity high): the tile follows the director's status.
    director.director.setActivity("high");
    await waitFor(() => lively.speed!.value === 100 && lively.on.value === true);
    expect(fetchCalls).toEqual([]);
  });

  it("nothing in the director's data folder records AI mode", async () => {
    const director = await startDirector();
    const { c } = wire(director.server.port);
    await waitFor(() => link.view().connected);
    await c.aiMode.handleSetRequest(true);
    await c.aiMode.handleSetRequest(false);
    const dataDir = path.join(dir, "director-data");
    for (const f of fs.existsSync(dataDir) ? fs.readdirSync(dataDir) : []) expect(fs.readFileSync(path.join(dataDir, f), "utf8")).not.toMatch(/aiMode/);
  });
});
