// The accessory's identity, made once at first run and kept: accessory id, setup code, serial.
//
// Stored in the pairing folder (homekit/.persist/ by default) next to the library's own pairing
// data, which lives in its `hap/` subfolder. The folder is 0700 and every file in it 0600: the
// setup code and the accessory's signing key are secrets. Nothing here ever logs them.

import { randomBytes, randomInt } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface Identity {
  v: 1;
  /** HomeKit's "username": a MAC-style id. Broadcast on the home network by design; still kept out of logs. */
  accessoryId: string;
  /** Eight digits as 123-45-678. SECRET: shown only by `./frame homekit` while not paired. */
  setupCode: string;
  serial: string;
  createdAt: string;
}

export const IDENTITY_FILE = "identity.json";
/** The library's storage folder inside the pairing folder. */
export const HAP_DIR = "hap";
/** Written by `./frame homekit reset`; the service forgets every pairing at its next start. */
export const RESET_MARKER = "reset-requested";
/** The service's own, non-secret state, read by `./frame homekit`. */
export const STATE_FILE = "state.json";

/** Codes HomeKit forbids: all one digit, and the two runs. */
export const FORBIDDEN_CODES: ReadonlySet<string> = new Set(["12345678", "87654321", ...Array.from({ length: 10 }, (_, d) => String(d).repeat(8))]);

export function makeSetupCode(nextInt: (max: number) => number = (max) => randomInt(0, max)): string {
  for (;;) {
    const digits = String(nextInt(100_000_000)).padStart(8, "0");
    if (!FORBIDDEN_CODES.has(digits)) return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
  }
}

/** A random MAC-style id: unicast, locally administered (first byte xxxxxx10). */
export function makeAccessoryId(bytes: Buffer = randomBytes(6)): string {
  const b = [...bytes.subarray(0, 6)];
  b[0] = ((b[0] ?? 0) & 0xfc) | 0x02;
  return b.map((x) => x.toString(16).padStart(2, "0").toUpperCase()).join(":");
}

export function makeSerial(): string {
  return `LF-${randomBytes(4).toString("hex").toUpperCase()}`;
}

function isIdentity(v: unknown): v is Identity {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    o.v === 1 &&
    typeof o.accessoryId === "string" &&
    /^[0-9A-F]{2}(:[0-9A-F]{2}){5}$/.test(o.accessoryId) &&
    typeof o.setupCode === "string" &&
    /^\d{3}-\d{2}-\d{3}$/.test(o.setupCode) &&
    !FORBIDDEN_CODES.has(o.setupCode.replace(/-/g, "")) &&
    typeof o.serial === "string" &&
    typeof o.createdAt === "string"
  );
}

/** Makes the folder 0700 and every file under it 0600 (the library does not do this itself). */
export function securePersistDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const walk = (d: string) => {
    fs.chmodSync(d, 0o700);
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) fs.chmodSync(p, 0o600);
    }
  };
  walk(dir);
}

/** Writes a file readable only by its owner. */
export function writePrivate(file: string, text: string): void {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file);
}

/**
 * Loads the identity, or makes and saves a new one. A missing or unreadable identity file means
 * a new accessory: the library's old pairing data is removed with it, so nothing stale remains.
 */
export function loadOrCreateIdentity(dir: string): { identity: Identity; created: boolean } {
  securePersistDir(dir);
  const file = path.join(dir, IDENTITY_FILE);
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    if (isIdentity(parsed)) return { identity: parsed, created: false };
  } catch {
    // missing or unreadable: make a new one below
  }
  fs.rmSync(path.join(dir, HAP_DIR), { recursive: true, force: true });
  const identity: Identity = { v: 1, accessoryId: makeAccessoryId(), setupCode: makeSetupCode(), serial: makeSerial(), createdAt: new Date().toISOString() };
  writePrivate(file, JSON.stringify(identity, null, 2) + "\n");
  return { identity, created: true };
}

/**
 * Honours `./frame homekit reset`: if the marker is there, forget every pairing (the library's
 * data) and the identity, so this start makes a new accessory with a new setup code.
 */
export function applyResetIfRequested(dir: string): boolean {
  const marker = path.join(dir, RESET_MARKER);
  if (!fs.existsSync(marker)) return false;
  fs.rmSync(path.join(dir, HAP_DIR), { recursive: true, force: true });
  fs.rmSync(path.join(dir, IDENTITY_FILE), { force: true });
  fs.rmSync(marker, { force: true });
  return true;
}
