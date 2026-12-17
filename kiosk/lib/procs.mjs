// Small process and network helpers. Nothing here ever signals a process by name: only by
// a PID this launcher recorded, and only after checking its command line still matches.

import { execFile, execFileSync } from "node:child_process";
import net from "node:net";

export function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
}

/** The full command line of a process, or null if it is gone. */
export function commandOf(pid) {
  if (!Number.isInteger(pid) || pid <= 1) return null;
  try {
    const out = execFileSync("/bin/ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8", timeout: 3000 });
    const s = out.trim();
    return s === "" ? null : s;
  } catch {
    return null;
  }
}

/** The process group of a process, or null. */
export function pgidOf(pid) {
  try {
    const out = execFileSync("/bin/ps", ["-o", "pgid=", "-p", String(pid)], { encoding: "utf8", timeout: 3000 });
    const n = Number(out.trim());
    return Number.isInteger(n) && n > 1 ? n : null;
  } catch {
    return null;
  }
}

/**
 * Signals a child we started. Children are started as their own process group leaders, so
 * the whole group (npm and its node, Chrome and its helpers) gets the signal. Falls back to
 * the single PID if the group is gone.
 */
export function signalTree(pid, signal = "SIGTERM") {
  if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid) return false;
  let sent = false;
  if (pgidOf(pid) === pid) {
    try {
      process.kill(-pid, signal);
      sent = true;
    } catch {
      // group gone
    }
  }
  if (!sent) {
    try {
      process.kill(pid, signal);
      sent = true;
    } catch {
      // already gone
    }
  }
  return sent;
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function waitForExit(pid, timeoutMs) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (!isAlive(pid)) return true;
    await sleep(100);
  }
  return !isAlive(pid);
}

/** SIGTERM, wait, then SIGKILL the group. */
export async function stopTree(pid, { timeoutMs = 5000, signal = "SIGTERM" } = {}) {
  if (!isAlive(pid)) return true;
  signalTree(pid, signal);
  if (await waitForExit(pid, timeoutMs)) {
    // Helpers in the group may linger a moment after the leader.
    try {
      process.kill(-pid, 0);
      process.kill(-pid, "SIGKILL");
    } catch {
      // group gone
    }
    return true;
  }
  signalTree(pid, "SIGKILL");
  return waitForExit(pid, 2000);
}

/** True when something accepts TCP connections on host:port. */
export function portAnswers(port, host = "127.0.0.1", timeoutMs = 800) {
  return new Promise((resolve) => {
    const sock = net.connect({ port, host });
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      sock.destroy();
      resolve(v);
    };
    sock.setTimeout(timeoutMs, () => finish(false));
    sock.once("connect", () => finish(true));
    sock.once("error", () => finish(false));
  });
}

/** True when nothing is bound to host:port (TCP). */
export function portFree(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.listen({ port, host, exclusive: true }, () => srv.close(() => resolve(true)));
  });
}

/** Runs a program and collects its output, with a time limit. Never throws. */
export function run(cmd, args, { timeoutMs = 10_000, env, cwd } = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs, env, cwd, maxBuffer: 8 * 1024 * 1024, encoding: "utf8" }, (err, stdout, stderr) => {
      resolve({ ok: !err, code: err ? (err.code ?? 1) : 0, stdout: stdout ?? "", stderr: stderr ?? "", error: err });
    });
  });
}
