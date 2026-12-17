// The optional login item: a LaunchAgent that runs "frame start" when the owner logs in.
// Installing it is the owner's decision. Every function takes the folder to use, so tests
// work in a temporary folder and never touch ~/Library/LaunchAgents.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BIN, PATHS, childPath } from "./config.mjs";
import { run } from "./procs.mjs";

export const LABEL = "local.holographic-frame.frame";

export function defaultAgentDir() {
  return path.join(os.homedir(), "Library", "LaunchAgents");
}

export function plistPath(dir = defaultAgentDir()) {
  return path.join(dir, `${LABEL}.plist`);
}

function xml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * The LaunchAgent text. KeepAlive only on a crash: "frame stop" ends the launcher normally
 * (exit 0) and launchd then leaves it stopped until the next login.
 */
export function plistText({ node = BIN.node, script = PATHS.frameScript, projectRoot = PATHS.project, logFile = path.join(PATHS.logs, "launchd.log"), pathEnv = childPath() } = {}) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${xml(LABEL)}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xml(node)}</string>
    <string>${xml(script)}</string>
    <string>start</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${xml(projectRoot)}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>${xml(pathEnv)}</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>ThrottleInterval</key>
  <integer>30</integer>
  <key>LimitLoadToSessionType</key>
  <string>Aqua</string>
  <key>ProcessType</key>
  <string>Interactive</string>
  <key>StandardOutPath</key>
  <string>${xml(logFile)}</string>
  <key>StandardErrorPath</key>
  <string>${xml(logFile)}</string>
</dict>
</plist>
`;
}

/** Writes the login item. With load=true it is also loaded now (starts the frame). */
export async function installAgent({ dir = defaultAgentDir(), load = false, text = plistText() } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const file = plistPath(dir);
  fs.writeFileSync(file, text, { mode: 0o644 });
  let loaded = null;
  if (load) {
    const uid = process.getuid();
    const r = await run(BIN.launchctl, ["bootstrap", `gui/${uid}`, file], { timeoutMs: 10_000 });
    loaded = r.ok;
  }
  return { file, loaded };
}

/** Removes the login item. With unload=true it is also unloaded (does not stop a frame started by hand). */
export async function removeAgent({ dir = defaultAgentDir(), unload = false } = {}) {
  const file = plistPath(dir);
  let unloaded = null;
  if (unload) {
    const uid = process.getuid();
    const r = await run(BIN.launchctl, ["bootout", `gui/${uid}/${LABEL}`], { timeoutMs: 10_000 });
    unloaded = r.ok;
  }
  const existed = fs.existsSync(file);
  fs.rmSync(file, { force: true });
  return { file, existed, unloaded };
}

export function agentStatus({ dir = defaultAgentDir() } = {}) {
  const file = plistPath(dir);
  if (!fs.existsSync(file)) return { installed: false, file, current: false };
  const text = fs.readFileSync(file, "utf8");
  return { installed: true, file, current: text === plistText() };
}
