// The Go toolbox's operations (tools/go.mjs and tools/look.mjs use them): each runs the scripts of
// goTools.mjs over a transport (ssh to the Go, or bash on the Mac in tests) and says what happened.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, statSync } from "node:fs";
import { basename } from "node:path";
import { GoError } from "../../weather-show/daily/lib/go.mjs";
import * as T from "./goTools.mjs";
import { findTool } from "../../loops/lib/find-tool.mjs";

export const md5File = (path) =>
  new Promise((resolve, reject) => {
    const h = createHash("md5");
    createReadStream(path).on("data", (d) => h.update(d)).on("end", () => resolve(h.digest("hex"))).on("error", reject);
  });
export const md5Text = (text) => createHash("md5").update(text).digest("hex");
const secs = (t) => Math.round((Date.now() - t) / 100) / 10;
const tail = (s, n = 400) => {
  const t = String(s ?? "").trim();
  return t.length > n ? `…${t.slice(-n)}` : t || "(no output)";
};

/** Runs a script; throws a GoError with the Go's own words unless the exit code is allowed. */
export async function runScript(transport, script, { what, ok = [0], timeoutMs = 120_000 } = {}) {
  const r = await transport.run(script, { timeoutMs });
  if (!ok.includes(r.code)) {
    const fail = String(r.stdout).split("\n").filter((l) => /^(FAIL|BAD-MD5|NO-SPACE|SHOW-PLAYING|NO-|RESTART-FAIL|UNDONE)/.test(l));
    throw new GoError(`${what} (exit ${r.code}${r.timedOut ? ", timed out" : ""}): ${fail.length ? fail.join("; ") : tail(r.stdout + r.stderr)}`);
  }
  return r;
}

/** The files to put: each clip or picture given, with its sidecar (<file>.json) if one is beside it. */
export function withSidecars(paths) {
  const out = [];
  for (const p of paths) {
    if (!existsSync(p)) throw new Error(`no such file: ${p}`);
    const name = T.checkMediaName(basename(p));
    if (!out.some((f) => f.name === name)) out.push({ path: p, name });
    if (!name.endsWith(".json") && existsSync(`${p}.json`) && !out.some((f) => f.name === `${name}.json`)) out.push({ path: `${p}.json`, name: `${name}.json` });
  }
  return out;
}

/**
 * Puts files on the Go: stage (held/<x>), copy each under a hidden .part name, check every md5 on
 * the Go, name sidecars first; with `toMedia` move them into media/ right before one menu restart.
 * files: [{ name, path } | { name, text }] (text: small files written by the script itself).
 * titles (toMedia only): { <file name without its extension>: <title> } for Apple Home's list
 * (held/names.json); a file put without one loses any old title.
 * Resolves { seconds: { stage, copy, finish }, bytes, out, restart, names }.
 */
export async function putFiles({ transport, go, files, stage, toMedia, clearLook = false, open = null, wait = 20, say = () => {}, titles = null }) {
  const t = {};
  const items = [];
  for (const f of files) {
    if (f.text !== undefined) items.push({ name: f.name, md5: md5Text(f.text), bytes: Buffer.byteLength(f.text), text: f.text });
    else items.push({ name: f.name, path: f.path, md5: await md5File(f.path), bytes: statSync(f.path).size });
  }
  const bytes = items.reduce((a, f) => a + f.bytes, 0);
  let s = Date.now();
  await runScript(transport, T.stageScript({ data: go.data, stage, needBytes: bytes + 100e6 }), { what: `could not prepare ${stage} on the Go` });
  t.stage = secs(s);
  s = Date.now();
  let copied = 0;
  for (const f of items.filter((x) => x.path)) {
    const r = await transport.copy(f.path, T.stagePart(go.data, stage, f.name), { timeoutMs: Math.round(f.bytes / 150) + 120_000 });
    if (r.code !== 0) throw new GoError(`the copy of ${f.name} failed (exit ${r.code}): ${tail(r.stderr)}`);
    copied += f.bytes;
    if (r.note) say(`  ${r.note}`);
  }
  t.copy = secs(s);
  s = Date.now();
  const script = T.putScript({ data: go.data, stage, files: items.map((f) => ({ name: f.name, md5: f.md5 })), toMedia, restart: go.restart, clearLook, inline: items.filter((f) => f.text !== undefined).map((f) => ({ name: f.name, text: f.text })), wait, open, titles: toMedia ? (titles ?? {}) : null });
  const r = await runScript(transport, script, { what: "the check and naming on the Go failed", timeoutMs: 15 * 60_000 });
  t.finish = secs(s);
  return { seconds: t, bytes, copied, out: r.stdout, restart: toMedia ? T.parseRestart(r.stdout) : null, names: T.parseNames(r.stdout) };
}

/** Reads the Go's state (read only). */
export async function status({ transport, go }) {
  const r = await runScript(transport, T.statusScript({ data: go.data, run: go.run ?? null }), { what: "could not read the Go" });
  return T.parseStatus(r.stdout);
}

/** Watches the player for `seconds` (read only). */
export async function playing({ transport, seconds }) {
  const r = await runScript(transport, T.playingScript({ seconds }), { what: "could not watch the player", ok: [0, 4], timeoutMs: (seconds + 60) * 1000 });
  return T.parsePlaying(r.stdout);
}

export async function restart({ transport, go, wait = 20 }) {
  const r = await runScript(transport, T.restartScript({ data: go.data, restart: go.restart, wait }), { what: "the menu restart failed" });
  return T.parseRestart(r.stdout);
}

/** Takes a quick look off: deletes media/00-look* and restarts once, only if there was one. */
export async function lookClear({ transport, go, wait = 20 }) {
  const r = await runScript(transport, T.lookClearScript({ data: go.data, restart: go.restart, wait }), { what: "could not take the look off" });
  const cleared = r.stdout.split("\n").filter((l) => l.startsWith("LOOK-CLEARED ")).map((l) => l.slice(13));
  if (/LOOK-CLEAR-FAIL/.test(r.stdout)) throw new GoError(`could not delete the look: ${tail(r.stdout)}`);
  return { cleared, restart: cleared.length ? T.parseRestart(r.stdout) : null };
}

export async function aside({ transport, go, label, names, wait = 20 }) {
  const r = await runScript(transport, T.asideScript({ data: go.data, label, names, restart: go.restart, wait, run: go.run ?? null, ...(go.lockWait !== undefined ? { lockWait: go.lockWait } : {}) }), { what: "could not set the files aside" });
  return { moved: r.stdout.split("\n").filter((l) => l.startsWith("ASIDE ")).map((l) => l.slice(6)), restart: T.parseRestart(r.stdout) };
}

export async function back({ transport, go, label, wait = 20 }) {
  const r = await runScript(transport, T.backScript({ data: go.data, label, restart: go.restart, wait, run: go.run ?? null, ...(go.lockWait !== undefined ? { lockWait: go.lockWait } : {}) }), { what: "could not bring the files back" });
  const lines = r.stdout.split("\n");
  return { moved: lines.filter((l) => l.startsWith("BACK ")).map((l) => l.slice(5)), village: lines.filter((l) => l.startsWith("VILLAGE ")).map((l) => l.slice(8)), restart: T.parseRestart(r.stdout) };
}

/** A player build tried in the Go's memory layer: copied (or taken from `src` on the Go), checked, one menu restart. */
export async function playerInstall({ transport, go, file = null, src = null, bin = "/home/lkg/bin", wait = 20 }) {
  let md5 = null;
  if (file) {
    md5 = await md5File(file);
    const r = await transport.copy(file, `${bin}/.lkg-player.new`, { timeoutMs: 120_000 });
    if (r.code !== 0) throw new GoError(`the copy of the player failed (exit ${r.code}): ${tail(r.stderr)}`);
  }
  const r = await runScript(transport, T.playerScript({ data: go.data, bin, src, md5, restart: go.restart, wait }), { what: "the player was not installed" });
  const installed = /^INSTALLED ([0-9a-f]{64})$/m.exec(r.stdout)?.[1] ?? null;
  return { installed, build: T.playerName(installed), asWanted: /^RUNNING-AS-WANTED$/m.test(r.stdout), restart: T.parseRestart(r.stdout) };
}

/** One md5 a frame of the Mac's software decode (NV12), as the Go's checksumsink gives them. */
export function macFrameMd5s(clip, { ffmpeg = findTool("ffmpeg") } = {}) {
  const out = execFileSync(ffmpeg, ["-v", "error", "-i", clip, "-map", "0:v", "-f", "framemd5", "-pix_fmt", "nv12", "-"], { maxBuffer: 64 * 1024 * 1024 }).toString();
  return out.split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(/,\s*/).pop()).join("\n") + "\n";
}

/** The clip's codec by ffprobe (h264 or hevc). */
export function codecOf(clip, { ffprobe = findTool("ffprobe") } = {}) {
  return execFileSync(ffprobe, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name", "-of", "csv=p=0", clip]).toString().trim();
}
