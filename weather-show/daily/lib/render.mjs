// The render: the loop maker's timeline mode with the day's numbers, then a check of its manifest.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/** daily-YYYYMMDD-HHMMSS, local time (a valid loop maker --name). */
export function renderName(date) {
  const p = (n) => String(n).padStart(2, "0");
  return `daily-${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

/**
 * The loop maker's arguments (relative to the project folder). Double-wide is its default for --timeline.
 * `speed` (config.mjs): fastEncode adds `--seek-cut --x265-threads 10,2`; clipStore adds
 * `--clip-store <store> --clip-store-max-gb <storeMaxGb>`. Without them, the command of 3 Dec.
 */
export function renderArgs({ root, makeLoop, name, timeline, page, out, speed = {}, store = null, storeMaxGb = 5 }) {
  const args = [relative(root, makeLoop), "--name", name, "--views", "66", "--timeline", relative(root, timeline), "--page", page, "--out", relative(root, out), "--hevc", "--no-psnr", "--no-live-status"];
  if (speed.fastEncode) args.push("--seek-cut", "--x265-threads", "10,2");
  if (speed.clipStore) {
    if (!store) throw new Error("renderArgs: speed.clipStore needs the store's folder");
    args.push("--clip-store", relative(root, store), "--clip-store-max-gb", String(storeMaxGb));
  }
  return args;
}

/** Runs the loop maker with node; its output goes line by line into the job's log. Resolves its exit code. */
export function runRender({ node = process.execPath, args, cwd, log, timeoutMs, onChild = () => {} }) {
  return new Promise((resolve) => {
    const child = spawn(node, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    onChild(child);
    const lines = (prefix) => {
      let buf = "";
      return (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          log(`${prefix}${buf.slice(0, i)}`);
          buf = buf.slice(i + 1);
        }
      };
    };
    child.stdout.on("data", lines("  render: "));
    child.stderr.on("data", lines("  render! "));
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      log(`render: still running after ${Math.round(timeoutMs / 60000)} min, stopping it`);
      child.kill("SIGTERM"); // the loop maker stops its dev server and Chrome on SIGTERM
      setTimeout(() => child.kill("SIGKILL"), 30_000).unref();
    }, timeoutMs);
    child.on("error", (err) => {
      clearTimeout(timer);
      log(`render: could not start: ${err.message}`);
      resolve(-1);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      onChild(null);
      resolve(timedOut ? 124 : code ?? (signal ? 128 : -1));
    });
  });
}

export function md5File(path) {
  return new Promise((resolve, reject) => {
    const h = createHash("md5");
    createReadStream(path)
      .on("data", (d) => h.update(d))
      .on("end", () => resolve(h.digest("hex")))
      .on("error", reject);
  });
}

export function md5Text(text) {
  return createHash("md5").update(text).digest("hex");
}

function pageValues(page) {
  const m = new Map();
  for (const pair of String(page ?? "").split("&")) {
    const i = pair.indexOf("=");
    if (i > 0) m.set(pair.slice(0, i), pair.slice(i + 1));
  }
  return m;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Checks the render against the script and the day: the six clips in order, each with the frames,
 * repeat, size, md5, format and sidecar the manifest and the script say. Returns the clips to copy:
 * [{ name, path, bytes, md5, sidecarPath, sidecarBytes, sidecarMd5 }]. Throws on the first problem.
 */
export async function checkManifest({ dir, name, timeline, want, format }) {
  const manifestPath = join(dir, `${name}-manifest.json`);
  if (!existsSync(manifestPath)) throw new Error(`no manifest at ${manifestPath}`);
  const m = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (m.fps !== timeline.fps) throw new Error(`manifest fps ${m.fps}, script ${timeline.fps}`);
  const page = pageValues(m.page);
  for (const [k, v] of Object.entries(want)) if (page.get(k) !== String(v)) throw new Error(`manifest page has ${k}=${page.get(k)}, wanted ${v}`);
  const names = (m.clips ?? []).map((c) => c.name);
  const wantNames = timeline.clips.map((c) => c.name);
  if (!same(names, wantNames)) throw new Error(`manifest clips ${names.join(", ")}; the script has ${wantNames.join(", ")}`);
  const out = [];
  for (const [i, c] of m.clips.entries()) {
    const t = timeline.clips[i];
    const wantSidecar = { finished: true, repeat: t.repeat, wide: format.wide };
    if (c.frames !== t.to - t.from) throw new Error(`${c.name}: ${c.frames} frames, the script cuts ${t.to - t.from}`);
    if (c.repeat !== t.repeat) throw new Error(`${c.name}: repeat ${c.repeat}, the script says ${t.repeat}`);
    if (!same(c.sidecar, wantSidecar)) throw new Error(`${c.name}: sidecar ${JSON.stringify(c.sidecar)}, wanted ${JSON.stringify(wantSidecar)}`);
    if (c.width !== format.width || c.height !== format.height) throw new Error(`${c.name}: ${c.width}x${c.height}, wanted ${format.width}x${format.height} (double-wide)`);
    if (c.codec !== format.codec || c.pixFmt !== format.pixFmt) throw new Error(`${c.name}: ${c.codec} ${c.pixFmt}, wanted ${format.codec} ${format.pixFmt}`);
    const path = join(dir, `${c.name}.mp4`);
    if (!existsSync(path)) throw new Error(`${c.name}.mp4 is missing`);
    const bytes = statSync(path).size;
    if (bytes !== c.bytes) throw new Error(`${c.name}.mp4 is ${bytes} bytes, the manifest says ${c.bytes}`);
    const md5 = await md5File(path);
    if (md5 !== c.md5) throw new Error(`${c.name}.mp4 md5 ${md5}, the manifest says ${c.md5}`);
    const sidecarPath = `${path}.json`;
    if (!existsSync(sidecarPath)) throw new Error(`${c.name}.mp4.json is missing`);
    const sidecarText = readFileSync(sidecarPath, "utf8");
    let sidecar;
    try {
      sidecar = JSON.parse(sidecarText);
    } catch {
      throw new Error(`${c.name}.mp4.json is not JSON`);
    }
    if (!same(sidecar, wantSidecar)) throw new Error(`${c.name}.mp4.json holds ${sidecarText.trim()}, wanted ${JSON.stringify(wantSidecar)}`);
    out.push({ name: `${c.name}.mp4`, path, bytes, md5, sidecarPath, sidecarBytes: Buffer.byteLength(sidecarText), sidecarMd5: md5Text(sidecarText) });
  }
  return { clips: out, roundSeconds: m.roundSeconds, page: m.page };
}

/** Deletes the job's older render folders (daily-YYYYMMDD-HHMMSS), keeping the newest `keep`. Returns what it deleted. */
export function pruneRenders(rendersDir, keep) {
  if (!existsSync(rendersDir)) return [];
  const dirs = readdirSync(rendersDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^daily-\d{8}-\d{6}$/.test(d.name))
    .map((d) => d.name)
    .sort();
  const gone = dirs.slice(0, Math.max(0, dirs.length - keep));
  for (const d of gone) rmSync(join(rendersDir, d), { recursive: true, force: true });
  return gone;
}
