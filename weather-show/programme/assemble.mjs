#!/usr/bin/env node
/**
 * Assembles the programme for the Go (PLAN-show-structure.md) from a day's values: decides which
 * views apply (programme.json, countdown-dates.json), films only the views it does not already
 * have (each take kept in the store, keyed by its script, its page settings, the loop maker's
 * options and the page's and loop maker's code), checks that every join meets on the same home
 * picture (frame md5s of the takes' lossless masters: the woven picture before encoding) and
 * refuses a mismatch, then writes one folder of finished clips named in playing order with their
 * sidecars, a contact sheet of every join and a manifest.
 *
 *   node weather-show/programme/assemble.mjs --hi 81 --lo 69 --wx clear --rain 40 --today 2026-12-04 \
 *     --out loops/out/programme/<name> [--on temps-sway] [--off rain] [--store <dir>] [--lock <dir>] \
 *     [--refilm <view>] [--dry-run [--plan <file>]] [--store-max-gb <n>] [--port <n>]
 *
 * --port (6 Dec 2026): the loop maker's page server port, for a builder on its own ports; it is not
 * part of a take's store key.
 *
 * Filming takes the render lock folder (--lock, else $RENDER_LOCK, else loops/out/.render.lock) for
 * each take only, and refuses to start while another loop maker runs without that lock. On SIGTERM
 * or SIGINT it stops the loop maker it started (which stops its page server and Chrome), frees the
 * lock and exits (143 or 130). It sends nothing anywhere: the countdown's dates are read here, and
 * only the days and the prop reach the page.
 *
 * Added 4 Dec 2026 for the daily job (PLAN-morning-programme.md, part B):
 * - `--dry-run` says which takes are in the store and which would be filmed; `--plan <file>` also
 *   writes that as JSON (views, left out, takes, scenes, codeHash, fingerprint). Nothing is filmed.
 * - A scene whose clips cannot play (missing, no sidecar, not finished double-wide H.265) is left out
 *   with a note; the holograms still play.
 * - The manifest's clips carry bytes, md5, width, height, codec and pixFmt; the manifest carries the
 *   day's `fingerprint` (lib.mjs fingerprintOf).
 * - `--store-max-gb <n>`: after writing, the least recently used takes beyond n GB are deleted
 *   (never one used by this run, never a take without its entry.json).
 * - A scene may have "versions" in place of "folder" (the village: { "night": …, "day": … }). Each
 *   version's clips are named alike (NN-mountain-arrive.mp4, …); the first version plays in the
 *   folder itself, and every version is also written to versions/<name>/, listed in the manifest's
 *   `versions`. The daily job puts both on the Go and switches them at sunrise and sunset. A version
 *   that cannot play is left out with a note (the other plays all day).
 */
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, rmdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { checkJoins, chooseViews, clipRoles, fingerprintOf, playOrder, readDay, readProgramme, roundSeconds, sceneProblem, sceneVersions, versionPart } from "./lib.mjs";
import { findTool } from "../../loops/lib/find-tool.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const FF = findTool("ffmpeg");
const FFPROBE = findTool("ffprobe");
const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const many = (name) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]] : []));
const flag = (name) => args.includes(`--${name}`);
const say = (s) => console.log(s);
const sha256 = (s) => createHash("sha256").update(s).digest("hex");

/** The loop maker's options for every programme take (the show's own: double-wide H.265, 66 views, no cat). */
const LOOP_OPTS = ["--views", "66", "--no-cat", "--hevc", "--x265-threads", "10,2", "--seek-cut", "--keep-masters", "--no-psnr", "--no-live-status"];

const programme = readProgramme(readFileSync(join(ROOT, "weather-show/programme.json"), "utf8"));
const dates = JSON.parse(readFileSync(join(ROOT, "weather-show", programme.countdown?.dates ?? "countdown-dates.json"), "utf8")).dates ?? [];
const day = readDay({ hi: opt("hi"), lo: opt("lo"), wx: opt("wx", "clear"), rain: opt("rain", "0"), today: opt("today") });
const DRY = flag("dry-run");
const OUT = opt("out");
if (!OUT && !DRY) throw new Error("--out <folder> is needed");
const STORE = opt("store", join(ROOT, "loops/out/programme/store"));
const LOCK = opt("lock", process.env.RENDER_LOCK ?? join(ROOT, "loops/out/.render.lock"));
const PORT = opt("port");
if (PORT !== null && !/^\d+$/.test(PORT)) throw new Error("--port must be a port number");
const PLAN = opt("plan");
if (PLAN && !DRY) throw new Error("--plan goes with --dry-run");
const STORE_MAX_GB = opt("store-max-gb") === null ? null : Number(opt("store-max-gb"));
if (STORE_MAX_GB !== null && !(STORE_MAX_GB > 0)) throw new Error("--store-max-gb must be a number of GB above 0");
const refilm = new Set(many("refilm"));

// ---- stopping cleanly (the daily job sends SIGTERM when it is stopped or runs over its time) ----
let child = null; // the loop maker filming now
let lockHeld = false;
let stopping = null;
function releaseLock() {
  if (!lockHeld) return;
  lockHeld = false;
  try {
    rmdirSync(LOCK);
  } catch {}
}
const exitFor = (sig) => (sig === "SIGINT" ? 130 : 143);
function onSignal(sig) {
  if (stopping) return;
  stopping = sig;
  say(`${sig}: stopping${child ? " the loop maker (it stops its page server and Chrome)" : ""}`);
  if (child) child.kill("SIGTERM"); // the lock is freed and the process ends when it has gone
  else {
    releaseLock();
    process.exit(exitFor(sig));
  }
}
process.on("SIGTERM", () => onSignal("SIGTERM"));
process.on("SIGINT", () => onSignal("SIGINT"));

// ---- which views ----
const { views, notes } = chooseViews(programme, day, dates, { on: many("on"), off: many("off") });
const holograms = views.filter((v) => v.kind === "hologram");
const scenes = views.filter((v) => v.kind === "scene");
say(`views: ${views.map((v) => `${v.id}${v.page ? ` (${v.page})` : ""}`).join(", ") || "none"}`);
for (const n of notes) say(`  left out: ${n}`);

// ---- the store: one entry per take ----
function filesUnder(dir, exts) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...filesUnder(p, exts));
    else if (exts.some((x) => e.name.endsWith(x))) out.push(p);
  }
  return out.sort();
}
const codeHash = (() => {
  const h = createHash("sha256");
  for (const f of [...filesUnder(join(ROOT, "living-frame/src"), [".ts", ".json", ".glsl"]), join(ROOT, "loops/make-loop.mjs"), ...filesUnder(join(ROOT, "loops/lib"), [".mjs"])]) h.update(relative(ROOT, f)).update(readFileSync(f));
  return h.digest("hex");
})();
function takeKey(script, page) {
  const h = createHash("sha256");
  h.update(readFileSync(join(ROOT, "weather-show", script))).update(`\n${page}\n${LOOP_OPTS.join(" ")}\n${codeHash}`);
  return h.digest("hex").slice(0, 12);
}
function md5Frames(master, frames) {
  const sel = frames.map((f) => `eq(n\\,${f})`).join("+");
  const out = execFileSync(FF, ["-v", "error", "-i", master, "-vf", `select='${sel}'`, "-fps_mode", "passthrough", "-pix_fmt", "rgb24", "-f", "framemd5", "-"], { maxBuffer: 1 << 24 }).toString();
  const md5s = out.split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(",").pop().trim());
  if (md5s.length !== frames.length) throw new Error(`${master}: ${md5s.length} of ${frames.length} frames hashed`);
  return Object.fromEntries(frames.map((f, i) => [f, md5s[i]]));
}
function loopMakerBusy() {
  const r = spawnSync("pgrep", ["-f", "loops/make-loop.mjs"], { encoding: "utf8" });
  return r.stdout.trim().split("\n").filter((x) => x && Number(x) !== process.pid).length > 0;
}
async function withLock(fn) {
  for (let i = 0; ; i++) {
    try {
      mkdirSync(LOCK);
      lockHeld = true;
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      if (i >= 240) throw new Error(`the render lock ${LOCK} was held for 40 minutes`);
      if (i === 0) say(`  waiting for the render lock ${LOCK}`);
      await new Promise((r) => setTimeout(r, 10_000));
      if (stopping) process.exit(exitFor(stopping));
    }
  }
  try {
    if (loopMakerBusy()) throw new Error("another loop maker is running without the render lock: not filming beside it");
    return await fn();
  } finally {
    releaseLock();
  }
}
/** The loop maker, as a child this process can stop; resolves { status, out }. */
function runLoopMaker(loopArgs) {
  return new Promise((resolve) => {
    let out = "";
    child = spawn(process.execPath, loopArgs, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", (d) => (out = (out + d).slice(-1 << 20)));
    child.stderr.on("data", (d) => (out = (out + d).slice(-1 << 20)));
    child.on("error", (err) => {
      child = null;
      resolve({ status: -1, out: `${out}\n${err.message}` });
    });
    child.on("close", (code, signal) => {
      child = null;
      if (stopping) {
        releaseLock();
        say(`  the loop maker has stopped (${signal ?? code}); the render lock is free`);
        process.exit(exitFor(stopping));
      }
      resolve({ status: code ?? 128, out });
    });
  });
}

/** Is a take's entry in the store, with every clip? Resolves the entry or null. */
function stored(dir) {
  const entryFile = join(dir, "entry.json");
  if (!existsSync(entryFile)) return null;
  try {
    const e = JSON.parse(readFileSync(entryFile, "utf8"));
    return e.clips.every((c) => existsSync(join(dir, c.name + ".mp4"))) ? e : null;
  } catch {
    return null;
  }
}

const planned = []; // { id, key, script, page, kind, inStore }
const usedEntries = new Set();
/** A take from the store, filmed now if it is not there (or --refilm). In a dry run: null, after saying which. */
async function take(id, script, page, kind) {
  const key = takeKey(script, page);
  const name = `${id}-${key}`;
  const dir = join(STORE, name);
  const entryFile = join(dir, "entry.json");
  const e = refilm.has(id) ? null : stored(dir);
  planned.push({ id, key, script, page, kind, inStore: Boolean(e) });
  if (DRY) {
    say(e ? `  ${id}: from the store (${name})` : `  ${id}: would film ${script} with ${page || "its own settings"} (${name})`);
    return null;
  }
  if (e) {
    say(`  ${id}: from the store (${name})`);
    usedEntries.add(name);
    const now = new Date();
    utimesSync(entryFile, now, now); // the store's pruning deletes the least recently used first
    return { ...e, dir, reused: true };
  }
  mkdirSync(join(STORE, ".work"), { recursive: true });
  rmSync(dir, { recursive: true, force: true });
  const t0 = Date.now();
  say(`  ${id}: filming ${script}${page ? ` with ${page}` : ""} (${name})`);
  await withLock(async () => {
    const r = await runLoopMaker(["loops/make-loop.mjs", "--name", name, "--timeline", `weather-show/${script}`, ...(page ? ["--page", page] : []), ...LOOP_OPTS, ...(PORT ? ["--port", PORT] : []), "--out", STORE, "--work-dir", join(STORE, ".work")]);
    if (r.status !== 0) throw new Error(`the loop maker failed for ${id}:\n${r.out.split("\n").slice(-12).join("\n")}`);
  });
  const m = JSON.parse(readFileSync(join(dir, `${name}-manifest.json`), "utf8"));
  const clips = m.clips.map((c) => ({ name: c.name, from: c.filmedFrames[0], to: c.filmedFrames[1], frames: c.frames, seconds: c.seconds, repeat: c.repeat, bytes: c.bytes, mbit: c.mbitPerSecond, md5: c.md5 }));
  const roles = clipRoles(clips, kind);
  const homeFrames = kind === "projector" ? [roles.up.from, roles.up.to, roles.down.from, roles.down.to] : [roles.in.from, roles.out.to];
  const master = join(dir, "work-66v", `${name}-66v-interlaced-master.mkv`);
  const homes = md5Frames(master, [...new Set(homeFrames)].sort((a, b) => a - b));
  rmSync(join(dir, "work-66v"), { recursive: true, force: true }); // the lossless master: hashed, no longer needed
  const entry = { id, key, script, page, kind, made: new Date().toISOString(), seconds: Math.round((Date.now() - t0) / 1000), codeHash, clips, homes, joins: m.joins };
  writeFileSync(entryFile, JSON.stringify(entry, null, 2) + "\n");
  usedEntries.add(name);
  return { ...entry, dir, reused: false };
}

// ---- a clip's format by ffprobe ----
function probeClip(file) {
  try {
    const j = JSON.parse(execFileSync(FFPROBE, ["-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets,width,height,codec_name,pix_fmt:format=duration", "-of", "json", file]).toString());
    const s = j.streams?.[0] ?? {};
    return { frames: Number(s.nb_read_packets), seconds: Number(j.format?.duration), width: s.width, height: s.height, codec: s.codec_name, pixFmt: s.pix_fmt };
  } catch {
    return null;
  }
}

// ---- a scene's folder of finished clips ----
function readScene(folder) {
  if (!existsSync(folder)) return { problem: `no clips at ${relative(ROOT, folder) || folder} yet` };
  const names = readdirSync(folder).filter((f) => /^\d{2}-.*\.mp4$/.test(f)).sort();
  const clips = names.map((f) => {
    const file = join(folder, f);
    const st = statSync(file);
    let sidecar = null;
    try {
      sidecar = JSON.parse(readFileSync(file + ".json", "utf8"));
    } catch {}
    return { name: f, file, bytes: st.size, mtimeMs: Math.round(st.mtimeMs), sidecar, repeat: sidecar?.repeat ?? 1, probe: probeClip(file) };
  });
  const problem = sceneProblem(clips);
  return problem ? { problem: `${problem} in ${relative(ROOT, folder) || folder}` } : { clips };
}

// ---- film or reuse ----
const projectorTake = holograms.length ? await take("projector", programme.projector.script, "", "projector") : null;
const hologramTakes = [];
for (const v of holograms) hologramTakes.push({ view: v, take: await take(v.id, v.script, v.page, "hologram") });
// sceneClips: [{ id, clips (the first version's, played), versions: [{ version, clips }] | null }]
const sceneClips = [];
for (const s of scenes) {
  // a scene's folder is given from the project's root (or as a full path); the village has two
  // versions (night and day), each a folder, played under the same names (lib.mjs versionPart)
  const ok = [];
  const problems = [];
  for (const { version, folder: f } of sceneVersions(s)) {
    const folder = isAbsolute(f) ? f : join(ROOT, f);
    const r = readScene(folder);
    if (r.problem) problems.push({ version, problem: r.problem });
    else ok.push({ version, folder, clips: version ? r.clips.map((c) => ({ ...c, part: versionPart(c.name, s.id, version) })) : r.clips });
  }
  if (!ok.length) {
    const why = problems.map((p) => (p.version ? `${p.version}: ${p.problem}` : p.problem)).join("; ");
    notes.push(`${s.id}: ${why}`); // the notes are the manifest's leftOut
    say(`  left out: ${s.id} (${why})`);
    continue;
  }
  const first = ok[0];
  const parts = (v) => v.clips.map((c) => c.part).join(",");
  const same = ok.filter((v) => parts(v) === parts(first));
  for (const v of ok.filter((x) => parts(x) !== parts(first))) problems.push({ version: v.version, problem: `its clips (${parts(v)}) are not ${first.version}'s (${parts(first)})` });
  for (const p of problems) {
    notes.push(`${s.id}: the ${p.version} version is left out (${p.problem}); ${first.version} plays all day`);
    say(`  left out: ${s.id}'s ${p.version} version (${p.problem})`);
  }
  sceneClips.push({ id: s.id, clips: first.clips, versions: first.version && same.length >= 2 ? same.map((v) => ({ version: v.version, clips: v.clips })) : null });
  if (DRY) for (const v of ok) say(`  ${s.id}${v.version ? ` (${v.version})` : ""}: ${v.clips.length} clips from ${relative(ROOT, v.folder)}`);
}
// the fingerprint holds every version's clips, whichever plays first
const fingerprintScenes = sceneClips.flatMap((s) => (s.versions ? s.versions.map((v) => ({ id: s.id, version: v.version, clips: v.clips })) : [{ id: s.id, clips: s.clips }]));
const fingerprint = fingerprintOf({ views: views.filter((v) => v.kind === "hologram" || sceneClips.some((s) => s.id === v.id)), takes: planned, scenes: fingerprintScenes }, sha256);
if (DRY) {
  if (PLAN) {
    const plan = {
      made: new Date().toISOString(),
      day,
      views: views.map((v) => ({ id: v.id, kind: v.kind, page: v.page ?? null, stay: v.stay ?? null })),
      leftOut: notes,
      takes: planned,
      scenes: sceneClips.map((s) => ({
        id: s.id,
        clips: s.clips.map((c) => ({ name: c.name, bytes: c.bytes, repeat: c.repeat, file: relative(ROOT, c.file) })),
        ...(s.versions ? { versions: Object.fromEntries(s.versions.map((v) => [v.version, v.clips.map((c) => ({ name: c.name, part: c.part, bytes: c.bytes, repeat: c.repeat, file: relative(ROOT, c.file) }))])) } : {}),
      })),
      codeHash,
      fingerprint,
    };
    mkdirSync(dirname(PLAN), { recursive: true });
    writeFileSync(PLAN, JSON.stringify(plan, null, 2) + "\n");
  }
  say(`dry run: ${planned.filter((t) => t.inStore).length} of ${planned.length} takes in the store, ${planned.filter((t) => !t.inStore).length} to film; fingerprint ${fingerprint.slice(0, 12)}`);
  process.exit(0);
}

// ---- the order, the joins ----
const clipOf = (t, c) => ({ ...c, file: join(t.dir, `${c.name}.mp4`), take: t });
const items = playOrder({
  projector: projectorTake ? { up: clipOf(projectorTake, clipRoles(projectorTake.clips, "projector").up), down: clipOf(projectorTake, clipRoles(projectorTake.clips, "projector").down) } : null,
  holograms: hologramTakes.map(({ view, take: t }) => {
    const r = clipRoles(t.clips, "hologram");
    return { id: view.id, stay: view.stay, roles: { in: clipOf(t, r.in), stay: clipOf(t, r.stay), out: clipOf(t, r.out) } };
  }),
  scenes: sceneClips,
});
const homeMd5 = (it, side) => {
  const t = it.clip.take;
  if (!t) return null;
  const f = side === "start" ? it.clip.from : it.clip.to;
  return t.homes[f] ?? null;
};
const { joins, problems } = checkJoins(items, homeMd5);
if (problems.length) {
  for (const p of problems) say(`REFUSED: ${p}`);
  say("Nothing written. Film the view again (--refilm <view>) and compare once more.");
  process.exit(2);
}

// ---- the folder ----
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (/^\d{2}-.*\.mp4(\.json)?$/.test(f)) rmSync(join(OUT, f));
rmSync(join(OUT, "versions"), { recursive: true, force: true }); // this tool's own subfolder, written again below
const md5File = (f) => createHash("md5").update(readFileSync(f)).digest("hex");
/** One clip into `dest` (an APFS clone) with its sidecar; its manifest row. */
function writeClip(it, clip, dest, repeat) {
  execFileSync("cp", ["-c", clip.file, dest]);
  const sidecar = clip.sidecar ? { ...clip.sidecar, repeat } : { finished: true, repeat, wide: 2 };
  writeFileSync(dest + ".json", JSON.stringify(sidecar));
  const p = probeClip(dest);
  if (!p) throw new Error(`ffprobe could not read ${dest}`);
  const bytes = statSync(dest).size;
  return { name: it.name, view: it.view, part: it.part, frames: p.frames, seconds: Math.round(p.seconds * 100) / 100, repeat, mbit: Math.round(((bytes * 8) / p.seconds / 1e6) * 10) / 10, mb: Math.round(bytes / 1e5) / 10, bytes, md5: md5File(dest), width: p.width, height: p.height, codec: p.codec, pixFmt: p.pixFmt, from: clip.take ? (clip.take.reused ? "store" : "filmed now") : relative(ROOT, clip.file) };
}
const rows = items.map((it) => writeClip(it, it.clip, join(OUT, it.name), it.repeat));
// a scene with versions (the village by night and by day): every version under the same names in
// versions/<name>/, so the Go can put one in place of the other (the daily job, PLAN-morning-programme.md)
const versionRows = [];
for (const s of sceneClips.filter((x) => x.versions)) {
  const its = items.filter((it) => it.view === s.id);
  const list = {};
  for (const v of s.versions) {
    mkdirSync(join(OUT, "versions", v.version), { recursive: true });
    list[v.version] = its.map((it, i) => writeClip(it, v.clips[i], join(OUT, "versions", v.version, it.name), v.clips[i].repeat ?? 1));
  }
  versionRows.push({ id: s.id, names: its.map((it) => it.name), inRoot: s.versions[0].version, list });
}
const total = roundSeconds(rows, (r) => r.seconds);

// ---- a contact sheet of every join: the last picture of each clip and the first of the next, as the Go plays them ----
function lastFirst(file, which, frames) {
  const vf = which === "first" ? "select=eq(n\\,0)" : `select=eq(n\\,${frames - 1})`;
  return execFileSync(FF, ["-v", "error", "-i", file, "-vf", `${vf},scale=1440:2560:flags=area,scale=270:480:flags=area`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 24 });
}
const sheet = join(OUT, "programme-joins.png");
{
  const W = 270, H = 480, LBL = 44, GAP = 10, COLS = 4;
  const cellW = 2 * W + 4, cellH = LBL + H;
  const rowsN = Math.ceil(joins.length / COLS);
  const SW = COLS * cellW + (COLS + 1) * GAP, SH = rowsN * cellH + (rowsN + 1) * GAP;
  const img = Buffer.alloc(SW * SH * 3, 24);
  joins.forEach((j, k) => {
    const a = rows.find((r) => r.name === j.from);
    const b = rows.find((r) => r.name === j.to);
    const cx = GAP + (k % COLS) * (cellW + GAP), cy = GAP + Math.floor(k / COLS) * (cellH + GAP);
    label(img, SW, `${a.name.slice(0, 2)}>${b.name.slice(0, 2)}`, cx + 6, cy + 8);
    [lastFirst(join(OUT, a.name), "last", a.frames), lastFirst(join(OUT, b.name), "first", b.frames)].forEach((t, i) => {
      for (let y = 0; y < H; y++) t.copy(img, ((cy + LBL + y) * SW + cx + i * (W + 4)) * 3, y * W * 3, (y + 1) * W * 3);
    });
  });
  const raw = sheet + ".rgb";
  writeFileSync(raw, img);
  execFileSync(FF, ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${SW}x${SH}`, "-i", raw, sheet]);
  rmSync(raw);
}

// ---- the manifest ----
const manifest = {
  made: new Date().toISOString(),
  day: { hi: day.hi, lo: day.lo, wx: day.wx, rain: day.rain, today: day.today },
  views: views.map((v) => ({ id: v.id, kind: v.kind, page: v.page ?? null, ...(v.countdown ? { countdown: { name: v.countdown.name, days: v.countdown.days, prop: v.countdown.prop } } : {}) })),
  leftOut: notes,
  clips: rows,
  roundSeconds: Math.round(total * 10) / 10,
  joins: joins.map((j) => ({ from: j.from, to: j.to, home: j.home, samePicture: j.same })),
  homesChecked: joins.filter((j) => j.same === true).length,
  takes: [projectorTake, ...hologramTakes.map((h) => h.take)].filter(Boolean).map((t) => ({ id: t.id, key: t.key, page: t.page, from: t.reused ? "store" : "filmed now", filmSeconds: t.reused ? 0 : t.seconds })),
  // a scene's versions: [{ id, names (as in clips), inRoot (the version in this folder), list: { <version>: rows } }]
  versions: versionRows,
  codeHash,
  fingerprint,
};
writeFileSync(join(OUT, "programme-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
say("");
for (const r of rows) say(`${r.name.padEnd(28)} ${String(r.seconds).padStart(6)} s x${r.repeat}  ${String(r.mbit).padStart(6)} Mbit/s ${String(r.mb).padStart(7)} MB  ${r.from}`);
say(`round: ${manifest.roundSeconds} s; joins ${joins.length}, ${manifest.homesChecked} of them checked on the same home picture; written to ${OUT}`);

// ---- the store's size (--store-max-gb): the least recently used takes go first ----
if (STORE_MAX_GB !== null) {
  const gone = pruneStore(STORE_MAX_GB * 1e9, usedEntries);
  if (gone.length) say(`store: deleted ${gone.length} takes used least recently (${gone.join(", ")}), to stay under ${STORE_MAX_GB} GB`);
}

function dirBytes(dir) {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) n += e.isDirectory() ? dirBytes(join(dir, e.name)) : statSync(join(dir, e.name)).size;
  return n;
}
function pruneStore(maxBytes, keep) {
  if (!existsSync(STORE)) return [];
  const entries = readdirSync(STORE, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith(".") && existsSync(join(STORE, e.name, "entry.json")))
    .map((e) => ({ name: e.name, used: statSync(join(STORE, e.name, "entry.json")).mtimeMs, bytes: dirBytes(join(STORE, e.name)) }))
    .sort((a, b) => a.used - b.used); // oldest first
  let sum = entries.reduce((a, e) => a + e.bytes, 0);
  const gone = [];
  for (const e of entries) {
    if (sum <= maxBytes) break;
    if (keep.has(e.name)) continue;
    rmSync(join(STORE, e.name), { recursive: true, force: true });
    sum -= e.bytes;
    gone.push(e.name);
  }
  return gone;
}

function label(img, SW, s, x0, y0) {
  const F = {
    0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"], 1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"], 3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"], 5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"], 7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"], 9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
    ">": ["10000", "01000", "00100", "00010", "00100", "01000", "10000"],
  };
  const S = 4;
  let x = x0;
  for (const ch of s) {
    const g = F[ch];
    if (g) for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r][c] === "1") for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) img.fill(240, ((y0 + r * S + dy) * SW + x + c * S + dx) * 3, ((y0 + r * S + dy) * SW + x + c * S + dx) * 3 + 3);
    x += 6 * S;
  }
}
