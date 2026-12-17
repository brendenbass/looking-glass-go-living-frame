#!/usr/bin/env node
// The Go toolbox: one command for each set procedure on the Looking Glass Go, built on the daily
// job's Go code (weather-show/daily/lib/go.mjs). See tools/README.md.
//
//   node tools/go.mjs status | playing | put | aside | back | restart | framecheck | player

import { parseArgs } from "node:util";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GO, PATHS } from "../weather-show/daily/lib/config.mjs";
import { sshTransport } from "../weather-show/daily/lib/go.mjs";
import { compactStamp } from "../weather-show/daily/lib/util.mjs";
import * as T from "./lib/goTools.mjs";
import * as ops from "./lib/ops.mjs";
import { busyReasons } from "./lib/guard.mjs";
import { homeName } from "../homekit/src/goFrame/views.ts";

export const USAGE = `usage: node tools/go.mjs <command> [options]

Read only (the show plays on):
  status                       the player and its build, the screen, media/ with sidecars, held/,
                               free space, video memory, the menu's settings, the village (which
                               version is in media/, the switches armed for sunrise and sunset)
  playing [--seconds 15]       which clip plays and how many frames a second the player draws

Each of these restarts the Go's menu once (the show stops for about 4 s), and says so first:
  put <file>...                copy clips or pictures (each with its .json beside it) into media/:
                               hidden .part names, md5 checked on the Go, sidecars first
      [--title "<name>"]...    their name in Apple Home's list (held/names.json): one --title for
                               every file put (the clips of one view), or one per file in their
                               order. Without it Home tidies the file name (00d-nativity-deep:
                               "Nativity deep"). Taken out again when the file leaves media/.
  put <file>... --to held/<x>  copy them into held/<x>/ only (no restart)
  aside [<name or glob>...] [--as <label>]
                               move files out of media/ into held/aside-<label>/ (each clip's
                               sidecar goes with it). With no names: the day's show (every
                               two-digit name: the cat show's 01 to 06 or the programme's)
  back <label>                 bring held/aside-<label>/ back into media/ (the village in the
                               version for the time, if its switches are armed today)
  restart                      restart the menu and wait for the player
  player try <file>            try a player build in the Go's memory layer (a restart of the Go
                               brings back the installed one)
  player back [--from held/<file>]
                               go back to the permanent build (or a build kept in held/)
  framecheck <clip>... --yes-the-show-stops [--wait 300] [--keep]
                               frame-exact check of clips: the Go's video chip against the Mac's
                               decode. Needs the show STOPPED: the owner presses the Go's back
                               button when asked; the menu is restarted at the end

Refused between 04:45 and 05:45 and while the daily job runs (the read-only two always work).`;

const READ_ONLY = new Set(["status", "playing"]);

export function parseGoCli(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      seconds: { type: "string", default: "15" },
      to: { type: "string" },
      title: { type: "string", multiple: true },
      as: { type: "string" },
      from: { type: "string" },
      wait: { type: "string", default: "300" },
      keep: { type: "boolean", default: false },
      "yes-the-show-stops": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
    allowPositionals: true,
    strict: true,
  });
  const [command, ...args] = positionals;
  const o = { command: command ?? null, args, help: values.help || !command, values };
  const known = ["status", "playing", "put", "aside", "back", "restart", "player", "framecheck"];
  if (command && !known.includes(command)) throw new Error(`unknown command ${command}`);
  if (command === "playing") {
    o.seconds = Number(values.seconds);
    if (!(Number.isInteger(o.seconds) && o.seconds >= 1 && o.seconds <= 600)) throw new Error(`bad --seconds ${values.seconds}`);
  }
  if (command === "put") {
    if (!args.length) throw new Error("put: which files?");
    o.stage = values.to ? T.checkStage(values.to.replace(/\/+$/, "")) : null;
    if (values.title?.length && o.stage) throw new Error("--title is for files put into media/ (Apple Home's list), not --to held/<x>");
    o.titles = (values.title ?? []).map((t) => T.checkTitle(t));
    for (const t of o.titles) if (homeName(t) === null) throw new Error(`--title ${JSON.stringify(t)}: Home could show nothing of it (letters and digits are needed)`);
  } else if (values.title?.length) throw new Error("--title goes with put");
  if (command === "aside") o.label = T.checkLabel(values.as ?? `set-${compactStamp(new Date())}`.toLowerCase());
  if (command === "back") {
    if (args.length !== 1) throw new Error("back: which label? (held/aside-<label>)");
    o.label = T.checkLabel(args[0]);
  }
  if (command === "player") {
    if (values.from && !/^held\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(values.from)) throw new Error(`bad --from ${values.from} (held/<file>)`);
    if (args[0] === "try" && args.length === 2) o.file = resolve(args[1]);
    else if (args[0] === "back" && args.length === 1) o.fromHeld = values.from ?? null;
    else throw new Error("player try <file> | player back [--from held/<file>]");
  }
  if (command === "framecheck") {
    if (!args.length) throw new Error("framecheck: which clips?");
    o.wait = Number(values.wait);
    if (!(Number.isInteger(o.wait) && o.wait >= 10 && o.wait <= 1800)) throw new Error(`bad --wait ${values.wait}`);
  }
  return o;
}

const mb = (b) => (b / 1e6).toFixed(1);
const restartLine = (r) => (!r ? "" : r.ms === null ? "the menu restarted; no player seen yet" : `the menu restarted; the player ran after ${(r.ms / 1000).toFixed(1)} s${r.build ? ` (${r.build})` : ""}`);

/** Runs one command. deps (tests): { transport, go, say, busy, wait, pollMs, record (in place of state/last-pushed.json) }. Resolves the exit code. */
export async function runGo(o, deps = {}) {
  const say = deps.say ?? ((s) => console.log(s));
  const go = deps.go ?? { ...GO };
  const transport = deps.transport ?? sshTransport(go);
  const wait = deps.wait ?? 20;
  if (!READ_ONLY.has(o.command)) {
    const why = (deps.busy ?? busyReasons)({ render: false });
    if (why.length) {
      say(`Not now: ${why.join("; ")}. Nothing was done.`);
      return 3;
    }
  }
  switch (o.command) {
    case "status": {
      const s = await ops.status({ transport, go });
      say(`player: ${s.player ? `pid ${s.player.pid}, ${s.player.build ?? `unknown build ${s.player.sha.slice(0, 16)}`}, running ${Math.round(s.player.seconds / 60)} min` : "none (the menu shows, or the show is stopped)"}`);
      say(`screen: ${s.dpms}${s.screenFile !== "none" ? ` (state file: ${s.screenFile})` : ""}`);
      say(`media/: ${s.media.length} files, ${mb(s.media.reduce((a, f) => a + f.bytes, 0))} MB`);
      for (const f of s.media) say(`  ${f.name}  ${mb(f.bytes)} MB${f.sidecar ? `  ${f.sidecar}` : ""}${T.SHOW_FILE.test(f.name) ? "" : T.LOOK_FILE.test(f.name) ? "  (a quick look)" : "  (not the day's show)"}`);
      if (s.orphanSidecars.length) say(`  sidecars without their file: ${s.orphanSidecars.join(", ")}`);
      const record = deps.record !== undefined ? deps.record : readJsonMaybe(join(PATHS.state, "last-pushed.json"));
      if (record?.files) say(`the day's show: ${T.asPushed(s, record) ? "as the daily job last pushed it" : "NOT what the daily job last pushed"}: ${T.pushedWords(record)}`);
      for (const l of T.villageLines(s)) say(l);
      say(`held/:${s.held.map((h) => `${h.name}${h.dir ? `/ (${h.entries})` : ""}`).join(", ") || "empty"}`);
      say(`free: ${(s.freeBytes / 1e9).toFixed(1)} GB; video memory free (CmaFree): ${s.cmaFreeKb ?? "?"} KB; menu: ${s.menu ?? "?"}`);
      return 0;
    }
    case "playing": {
      say(`Watching the player for ${o.seconds} s (read only: the show plays on)…`);
      const p = await ops.playing({ transport, seconds: o.seconds });
      if (!p.player) {
        say("no player is running (the menu shows, or the show is stopped)");
        return 1;
      }
      say(`player pid ${p.player.pid}: ${p.player.build ?? `unknown build ${p.player.sha.slice(0, 16)}`}; playlist: ${p.items.map((i) => i.name.replace(/\.json$/, "")).join(", ")}`);
      for (const s of p.segments) say(`  ${s.name} (index ${s.index}): ${s.seconds} s${s.whole ? "" : " (part of its play)"}, ${s.file === "-" ? "a picture (no video open)" : `drawing ${s.drawn} frames a second, decoding ${s.decoded}`}`);
      return 0;
    }
    case "put": {
      const files = ops.withSidecars(o.args);
      const toMedia = !o.stage;
      if (toMedia) for (const f of files) if (T.SHOW_FILE.test(f.name) || T.LOOK_FILE.test(f.name)) throw new Error(`${f.name}: two-digit names (01-* to 99-*) are the daily job's (the cat show or the programme), 00-look* the look tool's; put another name (such as 00a-…), or use --to held/<x>`);
      const bytes = files.reduce((a, f) => a + statSize(f.path), 0);
      const titles = titlesFor(files, o.titles ?? []);
      say(`Will copy ${files.length} files (${mb(bytes)} MB) to the Go: ${files.map((f) => f.name).join(", ")}; hidden .part names, md5 checked on the Go, sidecars named first; then ${toMedia ? "move them into media/ and restart the menu once (the show stops for about 4 s). They play in name order with the rest of media/." : `leave them in ${o.stage}/ (no restart).`}`);
      if (titles) for (const [k, t] of Object.entries(titles)) say(`In Apple Home's list, ${k} is called ${JSON.stringify(t)}${homeName(t) !== t ? ` (Home shows it as ${JSON.stringify(homeName(t))})` : ""}.`);
      const r = await ops.putFiles({ transport, go, files, stage: o.stage ?? "held/put-next", toMedia, wait, say, titles });
      if (toMedia && r.names && !r.names.ok) say(`Note: the titles were not written (${r.names.why}); Home tidies the file names instead.`);
      say(`done: stage ${r.seconds.stage} s, copy ${r.seconds.copy} s (${mb(r.copied)} MB${r.seconds.copy > 0 ? `, ${(r.copied / 1e6 / r.seconds.copy).toFixed(1)} MB/s` : ""}), check and ${toMedia ? "move" : "name"} ${r.seconds.finish} s. ${restartLine(r.restart)}`);
      return 0;
    }
    case "aside": {
      const s = await ops.status({ transport, go });
      const all = s.media.flatMap((f) => (f.sidecar !== null ? [f.name, `${f.name}.json`] : [f.name])).concat(s.orphanSidecars);
      const names = o.args.length ? T.pickNames(all, o.args) : T.pickNames(all.filter((n) => T.SHOW_FILE.test(n)), ["*"]);
      if (!names.length) {
        say(`Nothing in media/ matches ${o.args.length ? o.args.join(" ") : "the day's show (its two-digit names)"}. Nothing was done.`);
        return 1;
      }
      say(`Will move ${names.length} files out of media/ into held/aside-${o.label}/ (${names.join(", ")}) and restart the menu once (the show stops for about 4 s). Bring them back with: node tools/go.mjs back ${o.label}`);
      if (names.length === all.length) say("media/ will then be empty: the Go shows its menu until something is put back.");
      if (names.some((n) => T.SHOW_FILE.test(n))) say("Note: with the day's show set aside, the 05:00 job pushes a new one into media/; bring this one back before then, or it stays in held/. The village's switches at sunrise and sunset leave media/ alone while the village is set aside; back puts in the version for the time.");
      const r = await ops.aside({ transport, go, label: o.label, names, wait });
      say(`done: moved ${r.moved.length} files. ${restartLine(r.restart)}`);
      return 0;
    }
    case "back": {
      say(`Will move everything in held/aside-${o.label}/ back into media/ (sidecars first), remove the empty folder and restart the menu once (the show stops for about 4 s). Refused if a name is already in media/.`);
      const r = await ops.back({ transport, go, label: o.label, wait });
      for (const l of r.village) say(`village: ${l}`);
      say(`done: brought back ${r.moved.length} files. ${restartLine(r.restart)}`);
      return 0;
    }
    case "restart": {
      say("Will restart the Go's menu (the show stops for about 4 s) and wait for the player.");
      say(`done: ${restartLine(await ops.restart({ transport, go, wait }))}`);
      return 0;
    }
    case "player": {
      if (o.file) {
        say(`Will copy ${basename(o.file)} to the Go as /home/lkg/bin/.lkg-player.new, check its md5 and its libraries, put it in place of the player in the memory layer, and restart the menu once (the show stops for about 4 s). A restart of the Go brings back the installed build. Back with: node tools/go.mjs player back`);
        const r = await ops.playerInstall({ transport, go, file: o.file, bin: deps.bin, wait });
        say(`done: installed ${r.installed?.slice(0, 16)}${r.build ? ` (${r.build})` : ""}; ${r.asWanted ? "it is the one running" : "the running player is NOT this file"}. ${restartLine(r.restart)}`);
        return r.asWanted ? 0 : 1;
      }
      const from = o.fromHeld ? `${go.data}/${o.fromHeld}` : "/media/root-ro/home/lkg/bin/lkg-player";
      say(`Will copy ${from}${o.fromHeld ? "" : " (the permanent build)"} over the player in the Go's memory layer and restart the menu once (the show stops for about 4 s).`);
      const r = await ops.playerInstall({ transport, go, src: from, bin: deps.bin, wait });
      say(`done: ${r.build ?? r.installed?.slice(0, 16)} installed; ${r.asWanted ? "it is the one running" : "the running player is NOT that file"}. ${restartLine(r.restart)}`);
      return r.asWanted ? 0 : 1;
    }
    case "framecheck":
      return framecheck(o, { transport, go, say, wait, pollMs: deps.pollMs ?? 3000, ffmpegDir: deps.ffmpegDir });
    default:
      return 2;
  }
}

/** The frame check: refuses without --yes-the-show-stops; copies, waits for the show to be stopped, checks, restarts. */
async function framecheck(o, { transport, go, say, wait, pollMs }) {
  const clips = o.args.map((p) => resolve(p));
  for (const c of clips) if (!existsSync(c)) throw new Error(`no such file: ${c}`);
  say(`The frame check decodes ${clips.map((c) => basename(c)).join(", ")} on the Go's video chip and compares every frame with the Mac's decode.`);
  say("It needs the show STOPPED: a second decoder beside the playing show fails for lack of video memory (LESSONS.md). Someone must press the Go's back button so its menu shows; nothing on the Mac can stop the player.");
  say(`Steps: copy the clips and their frame lists to held/framecheck-<time>/ while the show plays; wait up to ${o.wait} s for the show to be stopped; decode (about 4.6 frames a second for a 2880-wide clip); restart the menu so the show plays again (about 4 s); ${o.values.keep ? "keep" : "remove"} the folder.`);
  if (!o.values["yes-the-show-stops"]) {
    say("Not started: add --yes-the-show-stops once the owner has agreed to stop the show.");
    return 2;
  }
  const work = mkdtempSync(join(tmpdir(), "framecheck-"));
  const stage = `held/framecheck-${compactStamp(new Date())}`;
  try {
    const files = [];
    const list = [];
    for (const c of clips) {
      const name = T.checkMediaName(basename(c));
      const codec = ops.codecOf(c);
      T.decoderFor(codec);
      const mac = join(work, `${name}.mac`);
      writeFileSync(mac, ops.macFrameMd5s(c));
      files.push({ name, path: c }, { name: `${name}.mac`, path: mac });
      list.push({ name, codec, frames: readFileSync(mac, "utf8").split("\n").filter(Boolean).length });
    }
    say(`Mac decode: ${list.map((c) => `${c.name} ${c.codec} ${c.frames} frames`).join(", ")}`);
    const put = await ops.putFiles({ transport, go, files, stage, toMedia: false, say });
    say(`copied in ${put.seconds.copy} s, md5 checked on the Go. Now press the back button on the Go (the menu shows, the show stops). Waiting up to ${o.wait} s…`);
    const until = Date.now() + o.wait * 1000;
    for (;;) {
      const r = await ops.runScript(transport, T.playerRunningScript, { what: "could not ask the Go" });
      if (/^PLAYER none$/m.test(r.stdout)) break;
      if (Date.now() > until) {
        say("The show is still playing: nothing was checked. The clips stay in " + stage + "/ for another try.");
        return 4;
      }
      await new Promise((res) => setTimeout(res, pollMs));
    }
    say("The show is stopped: checking…");
    const r = await ops.runScript(transport, T.framecheckScript({ data: go.data, dir: stage, clips: list }), { what: "the frame check failed", timeoutMs: 60 * 60_000 });
    const res = T.parseFramecheck(r.stdout);
    for (const x of res) say(`  ${x.name}: Mac ${x.macFrames} frames, Go ${x.goFrames} frames, ${x.result} (${x.seconds} s)`);
    const rs = await ops.restart({ transport, go, wait });
    say(`The show is back: ${restartLine(rs)}`);
    if (!o.values.keep) await ops.runScript(transport, T.unstageScript({ data: go.data, stage }), { what: `could not remove ${stage}` });
    return res.length === list.length && res.every((x) => x.result === "IDENTICAL") ? 0 : 1;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/**
 * The titles for the files put: one --title for all of them (the clips of one view), or one per
 * file in their order (sidecars do not count). null without --title.
 */
export function titlesFor(files, titles) {
  if (!titles.length) return null;
  const media = files.filter((f) => !f.name.endsWith(".json"));
  if (titles.length !== 1 && titles.length !== media.length) throw new Error(`--title: give one for all ${media.length} files, or one per file in their order (${titles.length} given)`);
  return Object.fromEntries(media.map((f, i) => [T.titleKey(f.name), titles.length === 1 ? titles[0] : titles[i]]));
}

function readJsonMaybe(p) {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}
function statSize(p) {
  return statSync(p).size;
}

async function main(argv) {
  let o;
  try {
    o = parseGoCli(argv);
  } catch (err) {
    console.error(`${err.message}\n\n${USAGE}`);
    return 2;
  }
  if (o.help) {
    console.log(USAGE);
    return 0;
  }
  try {
    return await runGo(o);
  } catch (err) {
    console.error(`FAILED: ${err.message}`);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then((c) => process.exit(c));
