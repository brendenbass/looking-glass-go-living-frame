// The login item is only ever written to a temporary folder here.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { LABEL, agentStatus, defaultAgentDir, installAgent, plistPath, plistText, removeAgent } from "../lib/autostart.mjs";

test("plist text runs frame start at login, restarts only after a crash", () => {
  const t = plistText({ node: "/opt/homebrew/bin/node", script: "/p/kiosk/frame.mjs", projectRoot: "/p", logFile: "/p/kiosk/logs/launchd.log", pathEnv: "/opt/homebrew/bin:/usr/bin:/bin" });
  assert.match(t, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  assert.match(t, new RegExp(`<key>Label</key>\\s*<string>${LABEL.replace(/\./g, "\\.")}</string>`));
  assert.match(t, /<key>ProgramArguments<\/key>\s*<array>\s*<string>\/opt\/homebrew\/bin\/node<\/string>\s*<string>\/p\/kiosk\/frame\.mjs<\/string>\s*<string>start<\/string>\s*<\/array>/);
  assert.match(t, /<key>RunAtLoad<\/key>\s*<true\/>/);
  assert.match(t, /<key>KeepAlive<\/key>\s*<dict>\s*<key>SuccessfulExit<\/key>\s*<false\/>\s*<\/dict>/);
  assert.match(t, /<key>LimitLoadToSessionType<\/key>\s*<string>Aqua<\/string>/);
  assert.match(t, /<key>WorkingDirectory<\/key>\s*<string>\/p<\/string>/);
  assert.match(t, /<key>PATH<\/key>\s*<string>\/opt\/homebrew\/bin:\/usr\/bin:\/bin<\/string>/);
  assert.ok(!t.includes("--live"), "never live by default");
});

test("special characters in paths are escaped", () => {
  const t = plistText({ projectRoot: "/Users/a&b/<frame>" });
  assert.match(t, /\/Users\/a&amp;b\/&lt;frame&gt;/);
});

test("install, status and remove in a temporary folder", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frame-agents-"));
  const realFile = plistPath(defaultAgentDir());
  const realBefore = fs.existsSync(realFile);
  try {
    assert.equal(agentStatus({ dir }).installed, false);
    const r = await installAgent({ dir });
    assert.equal(r.file, path.join(dir, `${LABEL}.plist`));
    assert.equal(r.loaded, null, "not loaded");
    const s = agentStatus({ dir });
    assert.equal(s.installed, true);
    assert.equal(s.current, true);
    assert.equal(fs.readFileSync(r.file, "utf8"), plistText());
    const gone = await removeAgent({ dir });
    assert.equal(gone.existed, true);
    assert.equal(gone.unloaded, null);
    assert.equal(agentStatus({ dir }).installed, false);
    assert.equal((await removeAgent({ dir })).existed, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(fs.existsSync(realFile), realBefore, "the real LaunchAgents folder was not touched");
});
