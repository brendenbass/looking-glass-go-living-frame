// Small helpers: the run log, the lock, JSON files, the process list, the clock.

import { execFileSync } from "node:child_process";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** The real clock's stamp, from `date` (as the loop maker does): "2026-12-01 16:05:12 EST". */
export function dateStamp() {
  return execFileSync("/bin/date", ["+%Y-%m-%d %H:%M:%S %Z"]).toString().trim();
}

const pad = (n) => String(n).padStart(2, "0");
export const localDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const localTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
/** YYYYMMDD-HHMMSS, local time. */
export const compactStamp = (d) => `${localDay(d).replaceAll("-", "")}-${localTime(d).replaceAll(":", "")}`;

/** One log file a day (logs/YYYY-MM-DD.log), appended; `echo` also prints each line. */
export function openLog({ dir, now, echo }) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${localDay(now())}.log`);
  const log = (text) => {
    const line = `${localTime(now())} ${text}`;
    appendFileSync(file, `${line}\n`);
    if (echo) console.log(text);
  };
  log.file = file;
  return log;
}

export function readJson(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/** Written to a temporary name first, then renamed: never half a file. */
export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n");
  renameSync(tmp, path);
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
}

/**
 * Takes the job's lock file (one daily run at a time). A lock left by a run that no longer exists
 * is taken over. Returns { ok: true, release } or { ok: false, holder }.
 */
export function takeLock(path, { pid = process.pid, stamp, isAlive = alive } = {}) {
  mkdirSync(dirname(path), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(path, "wx");
      writeFileSync(fd, JSON.stringify({ pid, since: stamp }) + "\n");
      closeSync(fd);
      return {
        ok: true,
        release: () => {
          const now = readJson(path);
          if (now?.pid === pid) rmSync(path, { force: true });
        },
      };
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
      const holder = readJson(path);
      if (holder && Number.isInteger(holder.pid) && isAlive(holder.pid)) return { ok: false, holder };
      rmSync(path, { force: true }); // stale: its run is gone
    }
  }
  return { ok: false, holder: readJson(path) };
}

/** Every process as { pid, command } (`ps`, read only). */
export function listProcesses() {
  const out = execFileSync("/bin/ps", ["-axo", "pid=,command="], { maxBuffer: 16 * 1024 * 1024 }).toString();
  return out
    .split("\n")
    .map((l) => /^\s*(\d+)\s+(.*)$/.exec(l))
    .filter(Boolean)
    .map((m) => ({ pid: Number(m[1]), command: m[2] }));
}

/** Loop makers running now (one render at a time on this Mac: LESSONS.md). */
export function loopMakersRunning(processes, ownPid = process.pid) {
  return processes.filter((p) => p.pid !== ownPid && /make-loop\.mjs/.test(p.command));
}
