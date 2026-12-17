// Starting and stopping the two helpers the loop maker needs: the scene's dev server (vite) on a
// port of its own, and a headless Chrome with a throwaway profile. Both are started in their own
// process group and stopped by that process number (never by name), whether the run ends or fails.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "node:net";
import { CdpPipe } from "./cdp.mjs";

export const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/** Ports the project already uses: never take them. */
export const RESERVED_PORTS = new Set([5173, 5174, 5175, 5180, 8787]);

/** True when nothing listens on 127.0.0.1:`port` (we can bind it ourselves). */
export function portIsFree(port) {
  return new Promise((resolve) => {
    const s = createServer();
    s.once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });
}

/** Every process this run started, so a failure or Ctrl-C can still stop them. */
const started = new Set();

function onceExit(proc) {
  return new Promise((resolve) => {
    if (proc.exitCode !== null || proc.signalCode !== null) resolve();
    else proc.once("exit", () => resolve());
  });
}

/** Stops a process this run started: SIGTERM to its process group, then SIGKILL after `graceMs`. */
export async function stopProcess(proc, graceMs = 5000) {
  if (!proc || proc.pid === undefined) return;
  started.delete(proc);
  if (proc.exitCode !== null || proc.signalCode !== null) return;
  const signal = (sig) => {
    try {
      process.kill(-proc.pid, sig); // the group this run created for it (detached)
    } catch {
      try {
        process.kill(proc.pid, sig);
      } catch {
        /* already gone */
      }
    }
  };
  signal("SIGTERM");
  const done = await Promise.race([onceExit(proc).then(() => true), new Promise((r) => setTimeout(() => r(false), graceMs))]);
  if (!done) {
    signal("SIGKILL");
    await Promise.race([onceExit(proc), new Promise((r) => setTimeout(r, 2000))]);
  }
}

/** Synchronous last resort (process exit): SIGKILL every group still running. */
export function killAllStartedSync() {
  for (const proc of started) {
    try {
      process.kill(-proc.pid, "SIGKILL");
    } catch {
      /* gone */
    }
  }
  started.clear();
}

/**
 * Starts living-frame's dev server: `vite --port <port> --strictPort --host 127.0.0.1`, in
 * living-frame/ (its own vite.config.ts). Resolves when the page answers.
 */
export async function startVite({ livingFrameDir, port, log }) {
  const viteBin = join(livingFrameDir, "node_modules", "vite", "bin", "vite.js");
  if (!existsSync(viteBin)) throw new Error(`vite not found at ${viteBin} (npm install in living-frame first)`);
  const proc = spawn(process.execPath, [viteBin, "--port", String(port), "--strictPort", "--host", "127.0.0.1", "--clearScreen", "false"], {
    cwd: livingFrameDir,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
  });
  started.add(proc);
  proc.stdout.on("data", (d) => log(`vite: ${String(d).trimEnd()}`));
  proc.stderr.on("data", (d) => log(`vite! ${String(d).trimEnd()}`));
  const url = `http://127.0.0.1:${port}/`;
  const until = Date.now() + 60_000;
  for (;;) {
    if (proc.exitCode !== null) throw new Error(`vite exited with code ${proc.exitCode} (port ${port} taken?)`);
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (r.ok) break;
    } catch {
      /* not yet */
    }
    if (Date.now() > until) {
      await stopProcess(proc);
      throw new Error("vite did not answer within 60 s");
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return { proc, url };
}

/** Chrome's flags: new headless, a throwaway profile, no first-run or keychain prompts, the GPU through Metal, no throttling. */
export function chromeArgs(profileDir) {
  return [
    "--headless",
    `--user-data-dir=${profileDir}`,
    "--remote-debugging-pipe",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-component-update",
    "--disable-background-networking",
    "--disable-sync",
    "--disable-default-apps",
    "--metrics-recording-only",
    "--password-store=basic",
    "--use-mock-keychain",
    "--mute-audio",
    "--use-angle=metal",
    "--enable-gpu",
    "--ignore-gpu-blocklist",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    "--window-size=1440,2560",
    "--force-device-scale-factor=1",
    "about:blank",
  ];
}

/** Starts headless Chrome with DevTools on a pipe (no port). */
export async function startChrome({ profileDir, log }) {
  if (!existsSync(CHROME)) throw new Error(`Google Chrome not found at ${CHROME}`);
  const proc = spawn(CHROME, chromeArgs(profileDir), { detached: true, stdio: ["ignore", "pipe", "pipe", "pipe", "pipe"] });
  started.add(proc);
  proc.stdout.on("data", (d) => log(`chrome: ${String(d).trimEnd()}`));
  proc.stderr.on("data", (d) => log(`chrome! ${String(d).trimEnd()}`));
  const cdp = new CdpPipe(proc.stdio[3], proc.stdio[4]);
  const version = await Promise.race([
    cdp.send("Browser.getVersion"),
    new Promise((_, reject) => setTimeout(() => reject(new Error("Chrome did not answer on the DevTools pipe within 30 s")), 30_000)),
  ]);
  return { proc, cdp, version };
}
