// Fixed paths, ports and program locations for the frame launcher.
// Everything here is a constant or a pure lookup; nothing starts or changes anything.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const KIOSK_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PROJECT_ROOT = path.resolve(KIOSK_DIR, "..");

/**
 * A second, fully separate frame for tests: with FRAME_INSTANCE_DIR set, its run folder, logs,
 * Chrome profile and extra-services file live in that folder instead of kiosk/, so it never sees
 * or touches the main frame's pid file, state or logs. Unset (the normal case), nothing changes.
 * Use it together with other ports (see kiosk/HANDOFF.md, "A second instance for tests").
 */
export const INSTANCE_DIR = process.env.FRAME_INSTANCE_DIR ? path.resolve(process.env.FRAME_INSTANCE_DIR) : null;
const STATE_ROOT = INSTANCE_DIR ?? KIOSK_DIR;

export const PATHS = {
  kiosk: KIOSK_DIR,
  project: PROJECT_ROOT,
  run: path.join(STATE_ROOT, INSTANCE_DIR ? "run" : ".run"),
  logs: path.join(STATE_ROOT, "logs"),
  pidFile: path.join(STATE_ROOT, INSTANCE_DIR ? "run" : ".run", "frame.pid"),
  stateFile: path.join(STATE_ROOT, INSTANCE_DIR ? "run" : ".run", "state.json"),
  chromeProfile: path.join(STATE_ROOT, INSTANCE_DIR ? "chrome-profile" : ".chrome-profile"),
  cameraEnv: path.join(KIOSK_DIR, "camera.local.env"),
  cameraExample: path.join(KIOSK_DIR, "camera.example.env"),
  extraServices: path.join(STATE_ROOT, "frame.config.json"),
  site: path.join(PROJECT_ROOT, "living-frame", "dist"),
  livingFrame: path.join(PROJECT_ROOT, "living-frame"),
  director: path.join(PROJECT_ROOT, "director"),
  homekit: path.join(PROJECT_ROOT, "homekit"),
  /** The HomeKit service's pairing folder (setup code, pairing keys): 0700, files 0600. */
  homekitPersist: path.join(PROJECT_ROOT, "homekit", ".persist"),
  frameScript: path.join(KIOSK_DIR, "frame.mjs"),
};

export const DEFAULT_PORT = 5180;
export const DIRECTOR_PORT = 8787;
/** The HomeKit port: the only port of the frame that faces the home network. Fixed, so a firewall choice sticks. */
export const HOMEKIT_PORT = 51826;
export const HOMEKIT_NAME = "Living Frame";
/**
 * The HomeKit service's pairing folder, name and port when no option says otherwise. A test
 * instance (FRAME_INSTANCE_DIR) gets its own folder, a test name and another port, so it can never
 * touch the real pairing data or clash with the real accessory.
 */
export const HOMEKIT_DEFAULTS = INSTANCE_DIR
  ? { dir: path.join(INSTANCE_DIR, "homekit"), name: "Living Frame Test", port: 51836 }
  : { dir: PATHS.homekitPersist, name: HOMEKIT_NAME, port: HOMEKIT_PORT };

/** The private camera relay. Every listener is bound to 127.0.0.1 on a non-default port. */
export const RELAY = {
  host: "127.0.0.1",
  rtspPort: 18554,
  rtpPort: 18000,
  rtcpPort: 18001,
  webrtcHttpPort: 18889,
  webrtcUdpPort: 18189,
  rawPath: "camraw", // what MediaMTX pulls from the camera (or the fake camera)
  pagePath: "cam", // what the page reads when the sound or picture had to be converted
  fakeSourcePath: "fake", // where the fake camera publishes
};

/** Heartbeat and relaunch timings for the Chrome window on the Go (milliseconds). */
export const CHROME_TIMING = {
  firstHeartbeatMs: 45_000,
  heartbeatGapMs: 30_000,
  notExactMs: 20_000,
  goMissingStopMs: 10_000,
  relaunchDelaysMs: [5_000, 15_000, 30_000, 60_000, 120_000, 300_000],
  stableResetMs: 10 * 60_000,
  screenPollMs: 5_000,
};

export const CAMERA_TIMING = {
  probeEveryMs: 3_000,
  probeTimeoutMs: 12_000,
  noVideoMs: 10_000,
  startGraceMs: 20_000,
  failuresBeforeFallback: 3,
  fallbackHoldMs: 10 * 60_000,
  restartDelaysMs: [0, 2_000, 5_000, 15_000, 30_000],
};

export const DEFAULT_BACKOFF_MS = [1_000, 2_000, 5_000, 15_000, 30_000];
export const DEFAULT_RESET_AFTER_MS = 60_000;

export const LOG_LIMITS = { maxBytes: 5 * 1024 * 1024, keep: 3 };

function firstExisting(candidates) {
  for (const c of candidates) {
    try {
      fs.accessSync(c, fs.constants.X_OK);
      return c;
    } catch {
      // try the next one
    }
  }
  return candidates[0];
}

/** Program locations. Homebrew on Apple silicon first, then Intel Homebrew. */
export const BIN = {
  node: process.execPath,
  npm: firstExisting([path.join(path.dirname(process.execPath), "npm"), "/opt/homebrew/bin/npm", "/usr/local/bin/npm"]),
  mediamtx: firstExisting(["/opt/homebrew/bin/mediamtx", "/usr/local/bin/mediamtx"]),
  ffmpeg: firstExisting(["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"]),
  ffprobe: firstExisting(["/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe"]),
  chrome: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  caffeinate: "/usr/bin/caffeinate",
  osascript: "/usr/bin/osascript",
  pmset: "/usr/bin/pmset",
  launchctl: "/bin/launchctl",
};

/** PATH for children: launchd gives a bare PATH, and npm needs to find node. */
export function childPath() {
  const dirs = [path.dirname(process.execPath), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"];
  return [...new Set(dirs)].join(":");
}
