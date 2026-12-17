/**
 * show-code.sh's logic against scratch pairing folders (never the real one): what it says before
 * the helper's first start, while not paired, once paired, and after a reset request.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AccessoryInfo } from "hap-nodejs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HAP_DIR, IDENTITY_FILE, RESET_MARKER, STATE_FILE, writePrivate } from "../../src/identity.ts";
import { readPairingInfo, showCodeLines } from "../../src/goFrame/pairing.ts";
import { showCode } from "../../src/goFrame/showCode.ts";
import { TEST_IDENTITY } from "../helpers.ts";

let tmp: string;
let dir: string;
beforeEach(() => {
  // Outside the repository: the settings refuse a pairing folder inside it.
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "go-frame-test-"));
  dir = path.join(tmp, "go-frame-home");
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const env = () => ({ GO_FRAME_PERSIST_DIR: dir });
function writeIdentity() {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  writePrivate(path.join(dir, IDENTITY_FILE), JSON.stringify(TEST_IDENTITY));
}
function writePaired(n: number) {
  fs.mkdirSync(path.join(dir, HAP_DIR), { recursive: true });
  const clients = Object.fromEntries(Array.from({ length: n }, (_, i) => [`client-${i}`, { username: `client-${i}`, permission: 1 }]));
  fs.writeFileSync(path.join(dir, HAP_DIR, AccessoryInfo.persistKey(TEST_IDENTITY.accessoryId)), JSON.stringify({ pairedClients: clients }));
}
function writeState(pid: number, running = true) {
  fs.writeFileSync(path.join(dir, STATE_FILE), JSON.stringify({ v: 1, kind: "go-frame", pid, name: "Go Frame", hapPort: 51827, running, go: { reachable: true, dpms: "On", file: "on", player: "running", why: null } }));
}

describe("show-code", () => {
  it("before the helper's first start: no code, and what to do", () => {
    const { lines, code } = showCode(env(), true, tmp);
    expect(code).toBe(1);
    const text = lines.join("\n");
    expect(text).toMatch(/has not started yet/);
    expect(text).toContain("bash homekit/go-frame/install.sh");
    expect(text).toContain(path.join(tmp, "Library/Logs/living-frame/go-frame-home.log"));
    // It only looked: nothing was created.
    expect(fs.existsSync(dir)).toBe(false);
  });

  it("started but not published yet: no code until the library has written its pairing data", () => {
    writeIdentity();
    const text = showCode(env(), true, tmp).lines.join("\n");
    expect(text).toMatch(/not finished its first start/);
    expect(text).not.toContain(TEST_IDENTITY.setupCode);
  });

  it("running and not paired: the code and the steps, in a terminal only", () => {
    writeIdentity();
    writePaired(0);
    writeState(process.pid);
    const shown = showCode(env(), true, tmp);
    expect(shown.code).toBe(0);
    const text = shown.lines.join("\n");
    expect(text).toMatch(/is running \(HomeKit port 51827\)/);
    expect(text).toMatch(/It reaches the Go: screen on/);
    expect(text).toContain(`Type this setup code:  ${TEST_IDENTITY.setupCode}`);
    expect(text).toMatch(/shows as a TV/);
    const piped = showCode(env(), false, tmp).lines.join("\n");
    expect(piped).not.toContain(TEST_IDENTITY.setupCode);
    expect(piped).toMatch(/only in your own Terminal window/);
  });

  it("paired: no code", () => {
    writeIdentity();
    writePaired(2);
    const text = showCode(env(), true, tmp).lines.join("\n");
    expect(text).toMatch(/Paired: yes \(2 Home apps\)/);
    expect(text).not.toContain(TEST_IDENTITY.setupCode);
  });

  it("a reset waiting: no code (it is about to change)", () => {
    writeIdentity();
    writePaired(0);
    fs.writeFileSync(path.join(dir, RESET_MARKER), "");
    const text = showCode(env(), true, tmp).lines.join("\n");
    expect(text).toMatch(/A reset is waiting/);
    expect(text).not.toContain(TEST_IDENTITY.setupCode);
  });

  it("a helper that stopped is reported as not running", () => {
    writeIdentity();
    writePaired(0);
    writeState(999_999_999);
    expect(readPairingInfo(dir).running).toBe(false);
    writeState(process.pid, false);
    expect(readPairingInfo(dir).running).toBe(false);
    expect(showCode(env(), true, tmp).lines.join("\n")).toMatch(/is not running right now/);
  });

  it("bad settings: says so, shows nothing else", () => {
    const { lines, code } = showCode({ GO_FRAME_PERSIST_DIR: "relative" }, true, tmp);
    expect(code).toBe(2);
    expect(lines.join("\n")).toMatch(/^settings: GO_FRAME_PERSIST_DIR must be an absolute path/);
  });

  it("the lines for an unreachable Go say Home will show No Response", () => {
    const info = { exists: true, hasIdentity: true, paired: 1, running: true, resetPending: false, state: { go: { reachable: false, dpms: null, file: null, player: null, why: "the Go did not answer" } } as never };
    expect(showCodeLines({ info, name: "Go Frame", dir, logFile: "/x", code: null, tty: true }).join("\n")).toMatch(/cannot reach the Go right now: the Go did not answer/);
  });
});
