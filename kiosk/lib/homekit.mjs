// The launcher's side of the HomeKit service: what `./frame homekit` and `./frame status` show,
// `./frame homekit reset`, and a read-only look at the director's AI mode.
//
// File names here match homekit/src/identity.ts. The setup code is read only for
// `./frame homekit` while the accessory is not paired; it is never logged or put in a status.

import fs from "node:fs";
import path from "node:path";

export const HOMEKIT_FILES = {
  identity: "identity.json",
  hapDir: "hap",
  resetMarker: "reset-requested",
  state: "state.json",
};

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/** How many controllers (Home apps) are paired, from the library's AccessoryInfo file; null if unknown. */
export function pairedCount(persistDir, accessoryId) {
  if (typeof accessoryId !== "string") return null;
  const file = path.join(persistDir, HOMEKIT_FILES.hapDir, `AccessoryInfo.${accessoryId.replace(/:/g, "").toUpperCase()}.json`);
  const info = readJson(file);
  if (!info) return null;
  const clients = info.pairedClients;
  return clients && typeof clients === "object" ? Object.keys(clients).length : 0;
}

/**
 * What the pairing folder says, with no secrets: whether an identity exists, how many Home apps
 * are paired, and the service's own state file (advertised, director link, statuses).
 */
export function homekitInfo(persistDir) {
  const identity = readJson(path.join(persistDir, HOMEKIT_FILES.identity));
  const state = readJson(path.join(persistDir, HOMEKIT_FILES.state));
  const hasIdentity = Boolean(identity && typeof identity.accessoryId === "string");
  const paired = hasIdentity ? pairedCount(persistDir, identity.accessoryId) : null;
  return {
    persistDir,
    exists: fs.existsSync(persistDir),
    hasIdentity,
    paired,
    resetPending: fs.existsSync(path.join(persistDir, HOMEKIT_FILES.resetMarker)),
    state: state && typeof state === "object" ? state : null,
  };
}

/** The setup code, for `./frame homekit` only. Returns null when there is none (yet). */
export function readSetupCode(persistDir) {
  const identity = readJson(path.join(persistDir, HOMEKIT_FILES.identity));
  const code = identity?.setupCode;
  return typeof code === "string" && /^\d{3}-\d{2}-\d{3}$/.test(code) ? code : null;
}

/** Forgets every pairing at once (the service is not running): the next start makes a new accessory. */
export function forgetPairingsNow(persistDir) {
  fs.rmSync(path.join(persistDir, HOMEKIT_FILES.hapDir), { recursive: true, force: true });
  fs.rmSync(path.join(persistDir, HOMEKIT_FILES.identity), { force: true });
  fs.rmSync(path.join(persistDir, HOMEKIT_FILES.resetMarker), { force: true });
  fs.rmSync(path.join(persistDir, HOMEKIT_FILES.state), { force: true });
}

/** Asks a running service to forget every pairing at its next start (it is then restarted). */
export function requestReset(persistDir) {
  fs.mkdirSync(persistDir, { recursive: true, mode: 0o700 });
  const file = path.join(persistDir, HOMEKIT_FILES.resetMarker);
  fs.writeFileSync(file, `${new Date().toISOString()}\n`, { mode: 0o600 });
}

/** The plain-words lines of `./frame homekit`. `code` is passed in only when it may be shown. */
export function homekitLines({ info, name, port, running, code }) {
  const lines = [];
  const st = info.state;
  if (running) lines.push(`The HomeKit service is running: "${st?.name ?? name}" on HomeKit port ${st?.hapPort ?? port}${st?.advertised ? ", advertised on your home network" : ""}.`);
  else lines.push(`The HomeKit service is not running right now ("${name}", HomeKit port ${port}). It runs while the frame runs (./frame start).`);
  if (info.resetPending) lines.push("A reset is waiting: every pairing is forgotten when the service next starts.");
  if (!info.hasIdentity) {
    lines.push("It has not been set up yet: the accessory and its setup code are made the first time the service starts.");
    return lines;
  }
  if (info.paired && info.paired > 0) {
    lines.push(`Paired: yes (${info.paired} Home ${info.paired === 1 ? "app" : "apps"}). The setup code is not shown once it is paired.`);
    lines.push("To start again from scratch: ./frame homekit reset, then remove the old tile in the Home app and add it again.");
    return lines;
  }
  lines.push(info.paired === null ? "Paired: not yet (the service has not finished its first start)." : "Paired: not yet.");
  if (code) {
    lines.push("");
    lines.push("To add it to Apple Home (your iPhone on the same Wi-Fi as this Mac, the frame running):");
    lines.push("  1. Open the Home app and tap + (Add), then Add Accessory.");
    lines.push("  2. Tap More options... (you do not need to scan a code).");
    lines.push(`  3. Choose "${st?.name ?? name}" from the list.`);
    lines.push("  4. When it says it is an uncertified accessory, tap Add Anyway.");
    lines.push(`  5. Type this setup code:  ${code}`);
    lines.push("  6. Pick a room and keep the names, or change them, and tap Done.");
    lines.push("Keep the code to yourself: anyone on your Wi-Fi with it could add the frame before you do.");
  }
  return lines;
}

/**
 * Reads the director's status once over its WebSocket, without sending anything (no hello, no
 * command): the director greets every connection with its status. Resolves { ok, status } or
 * { ok: false, error }.
 */
export function readDirectorStatus(port, timeoutMs = 2000) {
  return new Promise((resolve) => {
    let ws = null;
    let finished = false;
    const done = (v) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // already closed
      }
      resolve(v);
    };
    const timer = setTimeout(() => done({ ok: false, error: "no answer in time" }), timeoutMs);
    try {
      ws = new WebSocket(`ws://127.0.0.1:${port}`);
    } catch (err) {
      done({ ok: false, error: String(err?.message ?? err) });
      return;
    }
    ws.onmessage = (ev) => {
      try {
        const m = JSON.parse(String(ev.data));
        if (m && m.kind === "status" && m.status && typeof m.status === "object") done({ ok: true, status: m.status });
      } catch {
        // not JSON: keep waiting
      }
    };
    ws.onerror = () => done({ ok: false, error: "not reachable" });
    ws.onclose = () => done({ ok: false, error: "closed" });
  });
}

/** One plain line about AI mode, from a director status read (see readDirectorStatus). */
export function aiModeLine(read, port) {
  if (!read || !read.ok) return `unknown (no director answers on port ${port})`;
  const s = read.status;
  const usage = `${s.requestsToday ?? "?"} of ${s.requestsCap ?? "?"} requests today, about $${Number(s.estimatedCostTodayUsd ?? 0).toFixed(4)} of $${Number(s.costCapUsd ?? 0).toFixed(2)}`;
  if (s.aiMode === true && s.aiAvailable === true) {
    const limited = s.modelState && s.modelState !== "ok" ? `; the model is ${s.modelState} now${s.modelNote ? ` (${s.modelNote})` : ""}` : "";
    return `ON: the director may use the paid model (Cerebras), within its daily limits (${usage})${limited}. Switch it off in the Home app.`;
  }
  if (s.aiMode === true) return `ON, and it cannot be switched off from Home: this director was started in live mode (${usage}).`;
  if (s.aiAvailable === true) return "off, the default: rule-based, nothing is sent anywhere, no cost. It can be switched on in the Home app.";
  if (s.aiAvailable === false) return "off, and it cannot be switched on: the director found no API key when it started. Nothing is sent anywhere, no cost.";
  return "off: this director was not started the frame way (mock mode), so it cannot be switched on.";
}
