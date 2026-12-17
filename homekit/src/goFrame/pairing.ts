// The Go Frame helper's pairing folder, seen from outside: its own state file (nothing secret),
// whether Home is paired, and the lines show-code.sh prints for the owner.
//
// File names are the Living Frame service's (../identity.ts) and the library's own. The setup
// code is read only by showCodeLines' caller, only for the owner's own terminal, only while no
// Home app is paired. Nothing here logs.

import fs from "node:fs";
import path from "node:path";
import { AccessoryInfo } from "hap-nodejs";
import { HAP_DIR, IDENTITY_FILE, RESET_MARKER, STATE_FILE, writePrivate } from "../identity.ts";
import type { GoFrameValues } from "./accessory.ts";
import type { ScreenView } from "./screen.ts";

/** The helper's own state file (pairing folder / state.json). No setup code, no accessory id, no keys. */
export interface GoFrameState {
  v: 1;
  kind: "go-frame";
  pid: number;
  name: string;
  hapPort: number;
  startedAt: number;
  updatedAt: number;
  running: boolean;
  published: boolean;
  advertised: boolean;
  paired: boolean;
  go: { reachable: boolean; dpms: string | null; file: string | null; player: string | null; why: string | null };
  values: GoFrameValues;
}

export function buildGoFrameState(input: {
  name: string;
  hapPort: number;
  startedAt: number;
  running: boolean;
  published: boolean;
  advertised: boolean;
  paired: boolean;
  view: ScreenView;
  values: GoFrameValues;
}): GoFrameState {
  const v = input.view;
  return {
    v: 1,
    kind: "go-frame",
    pid: process.pid,
    name: input.name,
    hapPort: input.hapPort,
    startedAt: input.startedAt,
    updatedAt: Date.now(),
    running: input.running,
    published: input.published,
    advertised: input.advertised,
    paired: input.paired,
    go: v.reachable ? { reachable: true, dpms: v.status.dpms, file: v.status.file, player: v.status.player, why: null } : { reachable: false, dpms: null, file: null, player: null, why: v.why },
    values: input.values,
  };
}

export function writeGoFrameState(dir: string, state: GoFrameState): void {
  writePrivate(path.join(dir, STATE_FILE), JSON.stringify(state, null, 2) + "\n");
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

export interface PairingInfo {
  exists: boolean;
  hasIdentity: boolean;
  /** How many Home apps are paired; null if the library has not written its data yet. */
  paired: number | null;
  /** The helper's process is alive (from its state file). */
  running: boolean;
  resetPending: boolean;
  state: GoFrameState | null;
}

/** What the pairing folder says, without any secret. */
export function readPairingInfo(dir: string, alive: (pid: number) => boolean = pidAlive): PairingInfo {
  const identity = readJson(path.join(dir, IDENTITY_FILE)) as { accessoryId?: unknown } | null;
  const raw = readJson(path.join(dir, STATE_FILE)) as GoFrameState | null;
  const state = raw && typeof raw === "object" && raw.kind === "go-frame" ? raw : null;
  const accessoryId = identity && typeof identity.accessoryId === "string" ? identity.accessoryId : null;
  let paired: number | null = null;
  if (accessoryId) {
    const info = readJson(path.join(dir, HAP_DIR, AccessoryInfo.persistKey(accessoryId))) as { pairedClients?: unknown } | null;
    if (info) paired = info.pairedClients && typeof info.pairedClients === "object" ? Object.keys(info.pairedClients).length : 0;
  }
  return {
    exists: fs.existsSync(dir),
    hasIdentity: accessoryId !== null,
    paired,
    running: Boolean(state?.running && Number.isInteger(state.pid) && state.pid > 0 && alive(state.pid)),
    resetPending: fs.existsSync(path.join(dir, RESET_MARKER)),
    state,
  };
}

/** The setup code from the identity file; null if there is none (yet). */
export function readSetupCode(dir: string): string | null {
  const identity = readJson(path.join(dir, IDENTITY_FILE)) as { setupCode?: unknown } | null;
  const code = identity?.setupCode;
  return typeof code === "string" && /^\d{3}-\d{2}-\d{3}$/.test(code) ? code : null;
}

/**
 * The lines show-code.sh prints. The code is in them only when `code` is given, which the caller
 * does only for a terminal (a person), only while nothing is paired.
 */
export function showCodeLines(opts: { info: PairingInfo; name: string; dir: string; logFile: string; code: string | null; tty: boolean; place?: "mac" | "go" }): string[] {
  const { info, name } = opts;
  const onGo = opts.place === "go";
  const out: string[] = [];
  const install = onGo ? "bash homekit/go-frame/on-go/trial.sh start (on the Mac; see homekit/go-frame/on-go/README.md)" : "bash homekit/go-frame/install.sh";
  if (!info.hasIdentity) {
    out.push(`The "${name}" helper has not started yet, so there is no setup code yet.`);
    out.push(`  1. ${onGo ? "Start it on the Go:" : "Install it (once):"}            ${install}`);
    out.push(`  2. Wait about ten seconds, then run this again: ${onGo ? "bash homekit/go-frame/on-go/show-code.sh" : "bash homekit/go-frame/show-code.sh"}`);
    out.push(`If it still says this, look at the log: ${opts.logFile}`);
    if (!onGo) out.push(`  (and check it is loaded: launchctl print gui/$(id -u)/com.livingframe.go-frame-home)`);
    return out;
  }
  out.push(info.running ? `The "${name}" helper is running (HomeKit port ${info.state?.hapPort ?? "?"}).` : `The "${name}" helper is not running right now. Start it with: ${install}`);
  if (info.state?.go) out.push(info.state.go.reachable ? `It reaches the Go: screen ${info.state.go.dpms === "On" ? "on" : info.state.go.dpms === "unknown" ? "state unknown" : "off"}.` : `It cannot reach the Go right now: ${info.state.go.why ?? "no answer"}. Home will show "No Response" until it can.`);
  if (info.resetPending) out.push("A reset is waiting: every pairing is forgotten when the helper next starts.");
  if (info.paired && info.paired > 0) {
    out.push(`Paired: yes (${info.paired} Home ${info.paired === 1 ? "app" : "apps"}). The setup code is not shown once it is paired.`);
    return out;
  }
  out.push(info.paired === null ? "Paired: not yet (the helper has not finished its first start)." : "Paired: not yet.");
  if (!opts.tty) {
    out.push("The setup code is shown only in your own Terminal window: run this script there.");
    return out;
  }
  if (opts.code) {
    out.push("");
    out.push(`To add it to Apple Home (your iPhone on the same Wi-Fi as ${onGo ? "the Go" : "this Mac"}):`);
    out.push("  1. Open the Home app and tap + (Add), then Add Accessory.");
    out.push("  2. Tap More options... (you do not need to scan a code).");
    out.push(`  3. Choose "${info.state?.name ?? name}" from the list (it shows as a TV).`);
    out.push("  4. When it says it is an uncertified accessory, tap Add Anyway.");
    out.push(`  5. Type this setup code:  ${opts.code}`);
    out.push("  6. Pick a room, keep the name, and tap Done.");
    out.push("Keep the code to yourself: anyone on your Wi-Fi with it could add the Go before you do.");
  } else {
    out.push(`No setup code was found in ${opts.dir}. Look at the log: ${opts.logFile}`);
  }
  return out;
}
