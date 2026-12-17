import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FORBIDDEN_CODES, HAP_DIR, IDENTITY_FILE, RESET_MARKER, applyResetIfRequested, loadOrCreateIdentity, makeAccessoryId, makeSetupCode, securePersistDir } from "../src/identity.ts";
import { cleanupTmp, makeTmpDir } from "./helpers.ts";

let dir: string;
beforeEach(() => {
  dir = path.join(makeTmpDir(), "persist");
});
afterEach(() => cleanupTmp(path.dirname(dir)));

const mode = (p: string) => fs.statSync(p).mode & 0o777;

describe("identity", () => {
  it("is made once at first run and reused afterwards", () => {
    const first = loadOrCreateIdentity(dir);
    expect(first.created).toBe(true);
    expect(first.identity.accessoryId).toMatch(/^[0-9A-F]{2}(:[0-9A-F]{2}){5}$/);
    expect(first.identity.setupCode).toMatch(/^\d{3}-\d{2}-\d{3}$/);
    expect(first.identity.serial).toMatch(/^LF-[0-9A-F]{8}$/);
    const second = loadOrCreateIdentity(dir);
    expect(second.created).toBe(false);
    expect(second.identity).toEqual(first.identity);
  });

  it("the folder is 0700 and every file in it 0600, including files another program made readable", () => {
    loadOrCreateIdentity(dir);
    expect(mode(dir)).toBe(0o700);
    expect(mode(path.join(dir, IDENTITY_FILE))).toBe(0o600);
    // The library writes with the default umask; the service fixes it.
    fs.mkdirSync(path.join(dir, HAP_DIR), { mode: 0o755 });
    fs.writeFileSync(path.join(dir, HAP_DIR, "AccessoryInfo.X.json"), "{}", { mode: 0o644 });
    fs.chmodSync(path.join(dir, HAP_DIR), 0o755);
    fs.chmodSync(path.join(dir, HAP_DIR, "AccessoryInfo.X.json"), 0o644);
    securePersistDir(dir);
    expect(mode(path.join(dir, HAP_DIR))).toBe(0o700);
    expect(mode(path.join(dir, HAP_DIR, "AccessoryInfo.X.json"))).toBe(0o600);
  });

  it("setup codes are eight digits and never one HomeKit forbids", () => {
    const forbidden = ["00000000", "11111111", "12345678", "87654321", "99999999"];
    let i = 0;
    const code = makeSetupCode(() => (i < forbidden.length ? Number(forbidden[i++]) : 4_937_120));
    expect(code).toBe("049-37-120");
    for (let n = 0; n < 200; n++) expect(FORBIDDEN_CODES.has(makeSetupCode().replace(/-/g, ""))).toBe(false);
  });

  it("accessory ids are unicast and locally administered", () => {
    expect(makeAccessoryId(Buffer.from([0xff, 1, 2, 3, 4, 5]))).toBe("FE:01:02:03:04:05");
    expect(makeAccessoryId(Buffer.from([0x01, 0xab, 0xcd, 0xef, 0x10, 0x20]))).toBe("02:AB:CD:EF:10:20");
  });

  it("an unreadable identity makes a new accessory, and the old pairing data goes with it", () => {
    loadOrCreateIdentity(dir);
    fs.mkdirSync(path.join(dir, HAP_DIR), { recursive: true });
    fs.writeFileSync(path.join(dir, HAP_DIR, "AccessoryInfo.OLD.json"), "{}");
    fs.writeFileSync(path.join(dir, IDENTITY_FILE), "not json");
    const again = loadOrCreateIdentity(dir);
    expect(again.created).toBe(true);
    expect(fs.existsSync(path.join(dir, HAP_DIR))).toBe(false);
  });

  it("./frame homekit reset: the marker makes the next start forget every pairing and the identity", () => {
    const first = loadOrCreateIdentity(dir).identity;
    fs.mkdirSync(path.join(dir, HAP_DIR), { recursive: true });
    fs.writeFileSync(path.join(dir, HAP_DIR, "AccessoryInfo.X.json"), "{}");
    expect(applyResetIfRequested(dir)).toBe(false);
    fs.writeFileSync(path.join(dir, RESET_MARKER), "");
    expect(applyResetIfRequested(dir)).toBe(true);
    expect(fs.existsSync(path.join(dir, RESET_MARKER))).toBe(false);
    expect(fs.existsSync(path.join(dir, HAP_DIR))).toBe(false);
    const fresh = loadOrCreateIdentity(dir);
    expect(fresh.created).toBe(true);
    expect(fresh.identity.accessoryId).not.toBe(first.accessoryId);
  });
});
