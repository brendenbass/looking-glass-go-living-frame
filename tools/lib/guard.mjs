// What the tools check before they render or change the Go: the daily job's hour, its lock, a loop
// maker already running, and the render lock (one render at a time on this Mac, LESSONS.md).
// Pure where it can be (unit-tested); the process list and the lock file come from the daily job.

import { existsSync, mkdirSync, rmdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { PATHS } from "../../weather-show/daily/lib/config.mjs";
import { listProcesses, loopMakersRunning, readJson } from "../../weather-show/daily/lib/util.mjs";

/** The daily job starts at 05:00 and is done by about 05:20: nothing of ours runs or starts in this window (local time). */
export const DAILY_WINDOW = Object.freeze({ from: "04:45", to: "05:45" });

const minutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Is the local time of `date` inside the window? */
export function inDailyWindow(date, window = DAILY_WINDOW) {
  const m = date.getHours() * 60 + date.getMinutes();
  return m >= minutes(window.from) && m < minutes(window.to);
}

/** The daily job's lock (weather-show/daily/state/lock) if a live run holds it, else null. */
export function dailyLockHolder(path = join(PATHS.state, "lock"), isAlive = pidAlive) {
  if (!existsSync(path)) return null;
  const h = readJson(path);
  return h && Number.isInteger(h.pid) && isAlive(h.pid) ? h : null;
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
}

/**
 * Why we must not start now (an empty list: go ahead). `render`: also refuse while a loop maker runs
 * (for anything that renders). deps for tests: { now, processes, dailyLock }.
 */
export function busyReasons({ render = false, now = new Date(), processes = listProcesses, dailyLock = dailyLockHolder } = {}) {
  const out = [];
  if (inDailyWindow(now)) out.push(`it is ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}, inside the daily job's hour (${DAILY_WINDOW.from} to ${DAILY_WINDOW.to})`);
  const lock = dailyLock();
  if (lock) out.push(`the daily job is running (pid ${lock.pid}, since ${lock.since})`);
  if (render) {
    const makers = loopMakersRunning(processes());
    if (makers.length) out.push(`a loop maker is rendering (pid ${makers.map((p) => p.pid).join(", ")}): one render at a time`);
  }
  return out;
}

/** The render lock's folder: --render-lock, else $RENDER_LOCK, else loops/out/.render.lock in the project. */
export function renderLockPath({ flag = null, env = process.env, root }) {
  return flag ?? env.RENDER_LOCK ?? join(root, "loops", "out", ".render.lock");
}

/**
 * Takes a lock folder (mkdir is atomic: only one taker wins). Returns { ok: true, release } or
 * { ok: false } if someone else holds it. `release` removes the folder once, also after a failure.
 */
export function takeDirLock(dir) {
  mkdirSync(dirname(dir), { recursive: true });
  try {
    mkdirSync(dir);
  } catch (err) {
    if (err.code === "EEXIST") return { ok: false };
    throw err;
  }
  let held = true;
  return {
    ok: true,
    release() {
      if (!held) return;
      held = false;
      try {
        rmdirSync(dir);
      } catch {
        /* already gone */
      }
    },
  };
}
