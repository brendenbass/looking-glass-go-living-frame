// The programme's assembling, from the daily job's side (MODE "programme"): the assembling tool's
// command, running it as a child the job can stop, reading its plan (a dry run) and checking every
// clip it wrote before anything goes to the Go.

import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { md5File, md5Text } from "./render.mjs";

/** programme-YYYYMMDD-HHMMSS, local time: one run's folder of clips in renders/. */
export function programmeName(prefix, date) {
  const p = (n) => String(n).padStart(2, "0");
  return `${prefix}-${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

/**
 * The assembling tool's arguments (paths relative to the project folder). With `plan`: a dry run
 * that writes its plan there and films nothing.
 */
export function assembleArgs({ root, assemble, day, out = null, store, lock, storeMaxGb = null, plan = null }) {
  const a = [relative(root, assemble), "--hi", String(day.hi), "--lo", String(day.lo), "--wx", day.wx, "--rain", String(day.rain), "--today", day.today, "--store", store, "--lock", lock];
  if (plan) a.push("--dry-run", "--plan", plan);
  else {
    if (!out) throw new Error("assembleArgs: a real run needs its --out folder");
    a.push("--out", relative(root, out));
    if (storeMaxGb !== null) a.push("--store-max-gb", String(storeMaxGb));
  }
  return a;
}

/**
 * Runs the assembling tool with node; its output goes line by line into the job's log. After
 * `timeoutMs` it is sent SIGTERM (it stops the loop maker it started, frees the render lock and
 * exits), and SIGKILL a minute later if it is still there. Resolves its exit code (124: timed out).
 */
export function runAssemble({ node = process.execPath, args, cwd, log, timeoutMs, onChild = () => {}, prefix = "  assemble: " }) {
  return new Promise((resolve) => {
    const child = spawn(node, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    onChild(child);
    const lines = (p) => {
      let buf = "";
      return (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          log(`${p}${buf.slice(0, i)}`);
          buf = buf.slice(i + 1);
        }
      };
    };
    child.stdout.on("data", lines(prefix));
    child.stderr.on("data", lines(prefix.replace(/: $/, "! ")));
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      log(`assemble: still running after ${Math.round(timeoutMs / 60000)} min, stopping it`);
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 60_000).unref();
    }, timeoutMs);
    child.on("error", (err) => {
      clearTimeout(timer);
      log(`assemble: could not start: ${err.message}`);
      resolve(-1);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      onChild(null);
      resolve(timedOut ? 124 : code ?? (signal ? 128 : -1));
    });
  });
}

/** The assembler's plan (its dry run with --plan), checked for what the job needs. */
export function readPlan(path) {
  if (!existsSync(path)) throw new Error(`the assembler wrote no plan at ${path}`);
  const p = JSON.parse(readFileSync(path, "utf8"));
  if (!/^[0-9a-f]{64}$/.test(p.codeHash ?? "") || !/^[0-9a-f]{64}$/.test(p.fingerprint ?? "")) throw new Error("the plan has no codeHash or fingerprint");
  if (!Array.isArray(p.takes) || !Array.isArray(p.views)) throw new Error("the plan has no views or takes");
  return p;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const CLIP = /^(\d{2})-[a-z0-9][a-z0-9-]*\.mp4$/;

/**
 * Checks the assembled folder against its manifest and the day before anything is copied: the day's
 * values, names in playing order (01, 02, … with no gap), and for every clip its size and md5 (read
 * here), its format (2880x2560 H.265, as the tool's ffprobe found it) and its sidecar
 * {"finished":true,"repeat":N,"wide":2} with the manifest's repeat. Throws on the first problem.
 * Returns { files: [{ rel, path, bytes, md5 }] (clips and sidecars), clips (the manifest's rows),
 * roundSeconds, leftOut, codeHash, fingerprint }.
 */
export async function checkProgramme({ dir, day, format }) {
  const manifestPath = join(dir, "programme-manifest.json");
  if (!existsSync(manifestPath)) throw new Error(`no manifest at ${manifestPath}`);
  const m = JSON.parse(readFileSync(manifestPath, "utf8"));
  for (const k of ["hi", "lo", "wx", "rain", "today"]) if (m.day?.[k] !== day[k]) throw new Error(`the manifest's day has ${k}=${m.day?.[k]}, wanted ${day[k]}`);
  if (!Array.isArray(m.clips) || !m.clips.length) throw new Error("the manifest lists no clips");
  if (!/^[0-9a-f]{64}$/.test(m.fingerprint ?? "") || !/^[0-9a-f]{64}$/.test(m.codeHash ?? "")) throw new Error("the manifest has no fingerprint or codeHash");
  const files = [];
  for (const [i, c] of m.clips.entries()) {
    const n = CLIP.exec(c.name ?? "");
    if (!n || Number(n[1]) !== i + 1) throw new Error(`clip ${i + 1} is named ${c.name}: the names must run 01, 02, … in playing order`);
    files.push(...(await checkClip(dir, c.name, c, format, c.name)));
  }
  const onDisk = readdirSync(dir).filter((f) => /^\d{2}-.*\.mp4$/.test(f)).sort();
  if (!same(onDisk, m.clips.map((c) => c.name))) throw new Error(`the folder holds ${onDisk.join(", ")}; the manifest lists ${m.clips.map((c) => c.name).join(", ")}`);
  const village = await checkVillage({ dir, m, format });
  return { files, clips: m.clips, roundSeconds: m.roundSeconds, leftOut: m.leftOut ?? [], codeHash: m.codeHash, fingerprint: m.fingerprint, views: m.views ?? [], village };
}

/**
 * The village by day and night (stage 2): the manifest's versioned scene with exactly the versions
 * "day" and "night", each in versions/<version>/ under the programme's names, every clip checked as
 * the others. Returns null when there is none (the village then plays as the folder has it, all day).
 * Returns { id, names, inRoot, files: { day: [{ rel: "village/day/<name>", path, bytes, md5 }, …], night: […] }, rows }.
 */
async function checkVillage({ dir, m, format }) {
  const v = (m.versions ?? []).find((x) => x.list?.day && x.list?.night);
  if (!v) return null;
  if (Object.keys(v.list).length !== 2) throw new Error(`the scene ${v.id} has the versions ${Object.keys(v.list).join(", ")}; the daily job switches day and night only`);
  const inMain = m.clips.filter((c) => c.view === v.id).map((c) => c.name);
  if (!v.names?.length || !same(inMain, v.names)) throw new Error(`the scene ${v.id}'s versions list ${v.names?.join(", ")}, the programme plays ${inMain.join(", ")}`);
  const files = {};
  for (const version of ["day", "night"]) {
    const rows = v.list[version];
    if (!same(rows.map((r) => r.name), v.names)) throw new Error(`the ${version} version of ${v.id} has ${rows.map((r) => r.name).join(", ")}, wanted ${v.names.join(", ")}`);
    const sub = join(dir, "versions", version);
    const onDisk = existsSync(sub) ? readdirSync(sub).filter((f) => /^\d{2}-.*\.mp4$/.test(f)).sort() : [];
    if (!same(onDisk, [...v.names].sort())) throw new Error(`versions/${version}/ holds ${onDisk.join(", ") || "nothing"}; wanted ${v.names.join(", ")}`);
    files[version] = [];
    for (const r of rows) files[version].push(...(await checkClip(sub, r.name, r, format, `village/${version}/${r.name}`)));
  }
  // the version in the programme's own folder is one of the two, byte for byte
  for (const c of m.clips.filter((x) => x.view === v.id)) {
    const r = v.list[v.inRoot]?.find((x) => x.name === c.name);
    if (!r || r.md5 !== c.md5) throw new Error(`${c.name} in the folder is not the ${v.inRoot} version's`);
  }
  return { id: v.id, names: v.names, inRoot: v.inRoot, files, rows: v.list };
}

/** One clip and its sidecar: [{ rel, path, bytes, md5 }, { rel: rel + ".json", … }]. */
async function checkClip(dir, fileName, row, format, rel) {
  const path = join(dir, fileName);
  if (!existsSync(path)) throw new Error(`${rel} is missing`);
  const bytes = statSync(path).size;
  if (bytes !== row.bytes) throw new Error(`${rel} is ${bytes} bytes, the manifest says ${row.bytes}`);
  if (row.width !== format.width || row.height !== format.height) throw new Error(`${rel}: ${row.width}x${row.height}, wanted ${format.width}x${format.height} (double-wide)`);
  if (row.codec !== format.codec || row.pixFmt !== format.pixFmt) throw new Error(`${rel}: ${row.codec} ${row.pixFmt}, wanted ${format.codec} ${format.pixFmt}`);
  const md5 = await md5File(path);
  if (md5 !== row.md5) throw new Error(`${rel} md5 ${md5}, the manifest says ${row.md5}`);
  const sidecarPath = `${path}.json`;
  if (!existsSync(sidecarPath)) throw new Error(`${rel}.json is missing`);
  const text = readFileSync(sidecarPath, "utf8");
  let sidecar;
  try {
    sidecar = JSON.parse(text);
  } catch {
    throw new Error(`${rel}.json is not JSON`);
  }
  const want = { finished: true, repeat: row.repeat, wide: format.wide };
  if (!Number.isInteger(row.repeat) || row.repeat < 1 || !same(sidecar, want)) throw new Error(`${rel}.json holds ${text.trim()}, wanted ${JSON.stringify(want)}`);
  return [
    { rel, path, bytes, md5 },
    { rel: `${rel}.json`, path: sidecarPath, bytes: Buffer.byteLength(text), md5: md5Text(text) },
  ];
}

/** Deletes the job's older programme folders (<prefix>-YYYYMMDD-HHMMSS), keeping the newest `keep`. Returns what it deleted. */
export function pruneProgrammes(rendersDir, prefix, keep) {
  if (!existsSync(rendersDir)) return [];
  const re = new RegExp(`^${prefix}-\\d{8}-\\d{6}$`);
  const dirs = readdirSync(rendersDir, { withFileTypes: true }).filter((d) => d.isDirectory() && re.test(d.name)).map((d) => d.name).sort();
  const gone = dirs.slice(0, Math.max(0, dirs.length - keep));
  for (const d of gone) rmSync(join(rendersDir, d), { recursive: true, force: true });
  return gone;
}
