/**
 * Nothing secret reaches a log, the state file or a pipe: the setup code and the accessory id stay
 * in the identity file and the library. Uses the real redacting logger and a made-up identity.
 */
import fs from "node:fs";
import path from "node:path";
import { Characteristic } from "hap-nodejs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STATE_FILE } from "../../src/identity.ts";
import { createLogger } from "../../src/log.ts";
import { GoFrameAccessory } from "../../src/goFrame/accessory.ts";
import { GoLink } from "../../src/goFrame/goLink.ts";
import { logSecrets } from "../../src/goFrame/main.ts";
import { PlayerMonitor } from "../../src/goFrame/player.ts";
import { localShowFiles } from "../../src/goFrame/showFiles.ts";
import { ViewRegistry } from "../../src/goFrame/viewIds.ts";
import { standInGo, standInPlayer } from "./standInPlayer.ts";
import { buildGoFrameState, readPairingInfo, showCodeLines, writeGoFrameState } from "../../src/goFrame/pairing.ts";
import { ScreenMonitor } from "../../src/goFrame/screen.ts";
import { GO_FRAME_TIMING } from "../../src/goFrame/settings.ts";
import { TEST_IDENTITY, cleanupTmp, makeTmpDir } from "../helpers.ts";
import { fakeGo } from "./fakeGo.ts";

const SECRETS = [TEST_IDENTITY.setupCode, TEST_IDENTITY.setupCode.replace(/-/g, ""), TEST_IDENTITY.accessoryId, TEST_IDENTITY.accessoryId.replace(/:/g, "")];

let tmp: string;
beforeEach(() => {
  tmp = makeTmpDir();
});
afterEach(() => cleanupTmp(tmp));

describe("no secrets", () => {
  it("in the log, through every path: reads, failures, switches, renames, refused inputs", async () => {
    const lines: string[] = [];
    // As main.ts builds it: the identity's values are named secrets, on top of the shapes.
    const logger = createLogger({ sink: (l) => lines.push(l), secrets: () => SECRETS });
    const go = fakeGo({ file: "on", dpms: "On" });
    const link = new GoLink({ transport: go.transport, timing: GO_FRAME_TIMING });
    let frame: GoFrameAccessory | null = null;
    const monitor = new ScreenMonitor({ link, pollMs: GO_FRAME_TIMING.pollMs, logger, onChange: (v) => frame?.apply(v) });
    frame = new GoFrameAccessory({ name: "Go Frame Test", identity: TEST_IDENTITY, screen: monitor, logger });
    const p = frame.parts;

    await monitor.refresh();
    await p.active.handleSetRequest(0);
    go.set({ follows: false });
    await p.active.handleSetRequest(1).catch(() => {});
    await p.active.handleSetRequest(0).catch(() => {});
    // ssh's own words can carry anything: here, something shaped like the code and the id.
    go.once(() => ({ code: 255, stdout: "", stderr: `oops ${TEST_IDENTITY.setupCode} ${TEST_IDENTITY.accessoryId}\n`, timedOut: false }));
    await monitor.refresh();
    go.set({ reachable: true });
    await monitor.refresh();
    await p.activeIdentifier.handleSetRequest(Number(TEST_IDENTITY.setupCode.replace(/-/g, ""))).catch(() => {});
    await p.tv.getCharacteristic(Characteristic.ConfiguredName).handleSetRequest(`TV ${TEST_IDENTITY.setupCode}`);
    await new Promise((r) => setTimeout(r, 20));

    const all = lines.join("\n");
    expect(lines.length).toBeGreaterThan(5);
    for (const s of SECRETS) expect(all, s).not.toContain(s);
    expect(all).toContain("[hidden]");
    expect(all).toMatch(/renamed the TV "Go Frame Test" to "TV \[hidden\]"/);
    expect(all).toMatch(/no such input; refused/);
    expect(all).toMatch(/not confirmed/);
    // The publish info carries the code to the library only.
    expect(frame.publishInfo(51827).pincode).toBe(TEST_IDENTITY.setupCode);
  });

  it("in the log, through the playlist: titles and file names shaped like the code or the id", async () => {
    const lines: string[] = [];
    const logger = createLogger({ sink: (l) => lines.push(l), secrets: () => logSecrets(TEST_IDENTITY) });
    const files = ["00a-x.mp4", `00b-${TEST_IDENTITY.accessoryId.replace(/:/g, "")}.mp4`];
    const world = standInGo(tmp, files, { "00a-x": `Code ${TEST_IDENTITY.setupCode}` });
    const stand = standInPlayer({ runDir: world.runDir, playlist: files });
    stand.start();
    try {
      const go = fakeGo({ file: "on", dpms: "On" });
      const monitor = new ScreenMonitor({ link: new GoLink({ transport: go.transport, timing: GO_FRAME_TIMING }), pollMs: GO_FRAME_TIMING.pollMs, logger });
      let frame: GoFrameAccessory | null = null;
      const player = new PlayerMonitor({ files: localShowFiles(world.paths), logger, onChange: (v, w) => frame?.syncPlayer(v, w) });
      const viewsFile = path.join(tmp, "go-frame-views.json");
      frame = new GoFrameAccessory({ name: "Go Frame Test", identity: TEST_IDENTITY, screen: monitor, player, registry: ViewRegistry.load(viewsFile, logger), logger });
      await monitor.refresh();
      await player.refresh();
      expect(frame.inputList().filter((i) => i.shown)).toHaveLength(3);
      await frame.parts.activeIdentifier.handleSetRequest(2);
      await frame.parts.activeIdentifier.handleSetRequest(3);
      const all = lines.join("\n");
      expect(all).toContain("[hidden]");
      for (const s of logSecrets(TEST_IDENTITY)) expect(all, s).not.toContain(s);
      // The views file holds only what media/ and names.json already say (file names, names for Home), nothing of the identity's own.
      expect(fs.readFileSync(viewsFile, "utf8")).not.toContain(TEST_IDENTITY.setupCode);
    } finally {
      stand.stop();
    }
  });

  it("in the state file", () => {
    const go = fakeGo();
    const link = new GoLink({ transport: go.transport, timing: GO_FRAME_TIMING });
    const monitor = new ScreenMonitor({ link, pollMs: GO_FRAME_TIMING.pollMs });
    const frame = new GoFrameAccessory({ name: "Go Frame Test", identity: TEST_IDENTITY, screen: monitor });
    writeGoFrameState(tmp, buildGoFrameState({ name: "Go Frame Test", hapPort: 51827, startedAt: Date.now(), running: true, published: true, advertised: true, paired: false, view: monitor.view(), values: frame.values() }));
    const file = path.join(tmp, STATE_FILE);
    const text = fs.readFileSync(file, "utf8");
    for (const s of SECRETS) expect(text).not.toContain(s);
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect(JSON.parse(text)).toMatchObject({ kind: "go-frame", hapPort: 51827, go: { reachable: false, why: "not read yet" }, values: { screen: "no response", input: 1 } });
  });

  it("show-code never prints the code to a pipe, nor once paired", () => {
    const info = { exists: true, hasIdentity: true, paired: 0, running: true, resetPending: false, state: null };
    const base = { info, name: "Go Frame", dir: tmp, logFile: "/x.log", code: TEST_IDENTITY.setupCode };
    expect(showCodeLines({ ...base, tty: false }).join("\n")).not.toContain(TEST_IDENTITY.setupCode);
    expect(showCodeLines({ ...base, tty: true, info: { ...info, paired: 1 } }).join("\n")).not.toContain(TEST_IDENTITY.setupCode);
    // In the owner's own terminal, while not paired, it is shown (the caller passes it only then).
    expect(showCodeLines({ ...base, tty: true }).join("\n")).toContain(TEST_IDENTITY.setupCode);
    // Reading the folder's status never returns the code.
    expect(JSON.stringify(readPairingInfo(tmp))).not.toContain(TEST_IDENTITY.setupCode);
  });
});
