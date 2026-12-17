#!/usr/bin/env node
// The quick-look command: a still or a few seconds of any scene on the Go, in front of the day's
// show, until it is cleared (PLAN-speed-leftovers.md). See tools/README.md.
//
//   node tools/look.mjs still [--at 1000] [--page "hi=88&wx=storm"]
//   node tools/look.mjs clip --from 480 --to 630
//   node tools/look.mjs clear

import { parseArgs } from "node:util";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GO } from "../weather-show/daily/lib/config.mjs";
import { sshTransport } from "../weather-show/daily/lib/go.mjs";
import { compactStamp } from "../weather-show/daily/lib/util.mjs";
import { readTimeline } from "../loops/lib/timeline.mjs";
import { partRange } from "../loops/lib/part.mjs";
import { checkName } from "../loops/lib/naming.mjs";
import * as ops from "./lib/ops.mjs";
import { checkTitle, titleKey } from "./lib/goTools.mjs";
import { busyReasons, renderLockPath, takeDirLock } from "./lib/guard.mjs";
import { homeName } from "../homekit/src/goFrame/views.ts";

export const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
/** The look's name on the Go: before the day's show (01-…) and anything else (00a-…) in name order. */
export const LOOK_NAME = "00-look.mp4";
const SCRIPT = join(ROOT, "weather-show", "show-timeline.json");

export const USAGE = `usage: node tools/look.mjs still [--at <frame>] [scene options]
       node tools/look.mjs clip --from <frame> --to <frame> [scene options]
       node tools/look.mjs clear

still   one picture of a scene, as a short clip of that one picture (--hold-seconds, default 2)
clip    frames from..to-1 of a scene (at most 60 s)
clear   takes the look off the Go (one menu restart); the day's show is as it was

The look goes on the Go as media/${LOOK_NAME} (a finished double-wide H.265 clip, its sidecar
{"finished": true, "repeat": N, "wide": 2}) and plays first, for about --up seconds, then the day's
show plays on; every round, until "clear" or the 05:00 run takes it off. One menu restart puts it on
(the show stops for about 4 s). It never touches the day's show files (media/'s two-digit names).

Scene:
  --at <frame>        still: a frame of the show script's cycle (default 1000, the number turning)
  --from, --to        clip: frames of the script's cycle
  --page <settings>   page settings on top of the script's, e.g. "hi=88&lo=70&wx=storm"
  --no-cat            hide the cat
  --no-script         not the show's script: --page alone, scene time from 0, the cat idle
  --script <file>     another show script                  (default weather-show/show-timeline.json)
  --hold-seconds <s>  still: the one-picture clip's length  (default 2)
Where:
  --title "<name>"    its name in Apple Home's list (held/names.json); without it, "Look"
  --up <seconds>      how long the look plays before the show plays on   (default 60)
  --mac-only          make it on the Mac only; nothing goes to the Go
  --name <name>       the look's name on the Mac            (default look-<date>-<time>)
  --out <dir>         where it is kept                      (default loops/out/looks)
  --render-lock <dir> the render lock folder (default $RENDER_LOCK, else loops/out/.render.lock)
  --port <n>          the loop maker's page server port     (default 5191)
  --dry-run           say what it would do; do nothing

Refused while a loop maker or the daily job runs, and between 04:45 and 05:45.`;

export function parseLookCli(argv, { now = new Date() } = {}) {
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      at: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      page: { type: "string", default: "" },
      "no-cat": { type: "boolean", default: false },
      "no-script": { type: "boolean", default: false },
      script: { type: "string" },
      "hold-seconds": { type: "string", default: "2" },
      up: { type: "string", default: "60" },
      "mac-only": { type: "boolean", default: false },
      name: { type: "string" },
      out: { type: "string" },
      "render-lock": { type: "string" },
      port: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      title: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
    allowPositionals: true,
    strict: true,
  });
  const [command, ...rest] = positionals;
  if (values.help || !command) return { help: true };
  if (!["still", "clip", "clear"].includes(command) || rest.length) throw new Error(`unknown command ${[command, ...rest].join(" ")}`);
  const o = { command, dryRun: values["dry-run"], renderLock: values["render-lock"] ?? null };
  if (command === "clear") {
    if (values.title !== undefined) throw new Error("--title goes with still or clip");
    return o;
  }
  o.title = values.title === undefined ? null : checkTitle(values.title);
  if (o.title !== null && homeName(o.title) === null) throw new Error(`--title ${JSON.stringify(o.title)}: Home could show nothing of it (letters and digits are needed)`);
  if (values["no-script"] && values.script) throw new Error("--no-script or --script: pick one");
  o.scriptPath = values["no-script"] ? null : resolve(values.script ?? SCRIPT);
  const tl = o.scriptPath ? readTimeline(readFileSync(o.scriptPath, "utf8")) : null;
  o.fps = tl ? tl.fps : 30;
  const hold = Number(values["hold-seconds"]);
  if (command === "still") {
    if (values.from !== undefined || values.to !== undefined) throw new Error("still takes --at; a clip takes --from and --to");
    o.part = partRange({ at: values.at ?? (tl ? "1000" : "0"), cycleFrames: tl?.cycleFrames ?? null, fps: o.fps, holdSeconds: hold });
  } else {
    if (values.at !== undefined) throw new Error("clip takes --from and --to; a still takes --at");
    o.part = partRange({ from: values.from, to: values.to, cycleFrames: tl?.cycleFrames ?? null, fps: o.fps });
  }
  o.up = Number(values.up);
  if (!(o.up >= 1 && o.up <= 600)) throw new Error(`bad --up ${values.up} (1 to 600 seconds)`);
  o.clipSeconds = o.part.written / o.fps;
  o.repeat = Math.max(1, Math.round(o.up / o.clipSeconds));
  o.page = values.page;
  o.noCat = values["no-cat"];
  o.macOnly = values["mac-only"];
  o.name = checkName(values.name ?? `look-${compactStamp(now)}`);
  o.out = resolve(values.out ?? join(ROOT, "loops", "out", "looks"));
  o.port = values.port ?? null;
  o.holdSeconds = values["hold-seconds"];
  return o;
}

/** The loop maker's arguments for a look (relative to the project folder). */
export function lookArgs(o, root = ROOT) {
  const a = [relative(root, join(root, "loops", "make-loop.mjs")), "--name", o.name, "--views", "66"];
  if (o.scriptPath) a.push("--timeline", relative(root, o.scriptPath));
  else a.push("--action", "none");
  if (o.part.still) a.push("--at", String(o.part.from), "--hold-seconds", String(o.holdSeconds));
  else a.push("--from", String(o.part.from), "--to", String(o.part.to));
  if (o.page) a.push("--page", o.page);
  if (o.noCat) a.push("--no-cat");
  a.push("--repeat", String(o.repeat), "--hevc", "--quick", "--x265-threads", "10,2", "--no-psnr", "--no-live-status", "--out", o.out);
  if (o.port) a.push("--port", o.port);
  return a;
}

/** Runs the loop maker; its lines are passed on. Resolves its exit code. */
function runLoopMaker(args, { say, onChild }) {
  return new Promise((res) => {
    const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    onChild?.(child);
    let buf = "";
    const line = (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const l = buf.slice(0, i);
        buf = buf.slice(i + 1);
        if (l.trim()) say(`  render: ${l}`);
      }
    };
    child.stdout.on("data", line);
    child.stderr.on("data", line);
    child.on("error", (err) => {
      say(`  render: could not start: ${err.message}`);
      res(-1);
    });
    child.on("close", (code) => res(code ?? 1));
  });
}

const s1 = (x) => (Math.round(x * 10) / 10).toFixed(1);

/** deps (tests): { render(args) -> code, transport, go, say, busy, lockPath, wait }. Resolves the exit code. */
export async function runLook(o, deps = {}) {
  const say = deps.say ?? ((s) => console.log(s));
  const go = deps.go ?? { ...GO };
  const transport = deps.transport ?? sshTransport(go);
  const busy = deps.busy ?? busyReasons;
  const wait = deps.wait ?? 20;
  const t0 = Date.now();

  if (o.command === "clear") {
    say(`Will delete media/00-look* on the Go and, if there was a look, restart the menu once (the show stops for about 4 s). Nothing else in media/ is touched.`);
    if (o.dryRun) return 0;
    const why = busy({ render: false });
    if (why.length) {
      say(`Not now: ${why.join("; ")}. Nothing was done (the 05:00 run takes a look off by itself).`);
      return 3;
    }
    const r = await ops.lookClear({ transport, go, wait });
    if (!r.cleared.length) say("There was no look on the Go: nothing changed, no restart.");
    else say(`Took off ${r.cleared.join(", ")} in ${s1((Date.now() - t0) / 1000)} s; ${r.restart?.ms != null ? `the player ran again ${s1(r.restart.ms / 1000)} s after the restart` : "the menu restarted"}. The day's show is as it was.`);
    return 0;
  }

  const p = o.part;
  const scene = `${o.scriptPath ? `the show's script (${relative(ROOT, o.scriptPath)})${p.still ? ` at frame ${p.from}` : `, frames ${p.from} to ${p.to - 1}`}` : `the page alone${p.still ? ` at scene frame ${p.from}` : `, scene frames ${p.from} to ${p.to - 1}`}`}${o.page ? `, with ${o.page}` : ""}${o.noCat ? ", no cat" : ""}`;
  const plays = o.repeat * o.clipSeconds;
  const args = lookArgs(o);
  say(`Will render ${p.still ? `a still (one picture held ${s1(o.clipSeconds)} s)` : `${s1(o.clipSeconds)} s of motion (${p.frames} frames)`} of ${scene}: the loop maker, one render, under the render lock.`);
  if (!o.macOnly) {
    if (o.title) say(`In Apple Home's list it is called ${JSON.stringify(o.title)}${homeName(o.title) !== o.title ? ` (Home shows it as ${JSON.stringify(homeName(o.title))})` : ""}.`);
    say(`Then put it on the Go as media/${LOOK_NAME}, repeat ${o.repeat} (about ${Math.round(plays)} s, plus about 0.15 s held at each repeat), in front of everything else in media/, and restart the menu once (the show stops for about 4 s). It stays until "node tools/look.mjs clear" or the 05:00 run.`);
  }
  if (o.dryRun) {
    say(`dry run: node ${args.join(" ")}`);
    return 0;
  }
  const why = busy({ render: true });
  if (why.length) {
    say(`Not now: ${why.join("; ")}. Nothing was done.`);
    return 3;
  }
  const lockPath = deps.lockPath ?? renderLockPath({ flag: o.renderLock, root: ROOT });
  const lock = takeDirLock(lockPath);
  if (!lock.ok) {
    say(`Another render holds the render lock (${lockPath}): one render at a time. Nothing was done; try again when it is free.`);
    return 3;
  }
  let child = null;
  const onSignal = () => {
    child?.kill("SIGTERM");
    lock.release();
    process.exit(130);
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  let code;
  const tr = Date.now();
  try {
    code = await (deps.render ? deps.render(args) : runLoopMaker(args, { say, onChild: (c) => (child = c) }));
  } finally {
    lock.release();
    process.removeListener("SIGINT", onSignal);
    process.removeListener("SIGTERM", onSignal);
  }
  const renderSeconds = (Date.now() - tr) / 1000;
  if (code !== 0) {
    say(`The loop maker stopped with exit code ${code}: nothing went to the Go (its log: ${relative(ROOT, join(o.out, o.name))}/).`);
    return 1;
  }
  const report = JSON.parse(readFileSync(join(o.out, o.name, `${o.name}-66v-report.json`), "utf8"));
  const part = report.part;
  const tm = report.timings ?? {};
  const stages = [["render (loop maker)", renderSeconds, `page start ${tm.startSeconds} s, stepping ${tm.stepSeconds} s, filming ${tm.captureSeconds} s, encoding ${tm.encodeSeconds} s`]];
  say(`made ${relative(ROOT, part.path)}: ${part.frames} frames, ${(part.bytes / 1e6).toFixed(1)} MB, ${part.mbitPerSecond} Mbit/s; centre view: ${part.centre}`);
  const record = { name: o.name, made: new Date().toISOString(), scene, args, repeat: o.repeat, clip: part.path, md5: part.md5, stages: {} };
  if (!o.macOnly) {
    const why2 = busy({ render: false });
    if (why2.length) {
      say(`Not putting it on the Go now: ${why2.join("; ")}. The look is kept on the Mac.`);
      return 3;
    }
    const sidecar = readFileSync(part.sidecarPath, "utf8");
    const r = await ops.putFiles({ transport, go, files: [{ name: LOOK_NAME, path: part.path }, { name: `${LOOK_NAME}.json`, text: sidecar }], stage: "held/look-next", toMedia: true, clearLook: true, open: "00-look*.mp4", wait, say, titles: o.title ? { [titleKey(LOOK_NAME)]: o.title } : {} });
    if (r.names && !r.names.ok) say(`Note: the title was not written (${r.names.why}); Home calls it "Look".`);
    stages.push(["make room on the Go", r.seconds.stage, ""], ["copy", r.seconds.copy, `${(r.copied / 1e6).toFixed(1)} MB${r.seconds.copy > 0 ? `, ${(r.copied / 1e6 / r.seconds.copy).toFixed(1)} MB/s` : ""}`], ["md5, into media/, restart, until the look plays", r.seconds.finish, r.restart?.open ? `on the Go: player up ${s1(r.restart.ms / 1000)} s after the restart, the look open at ${s1(r.restart.open.ms / 1000)} s` : "the look was not seen playing yet"]);
    record.restart = r.restart;
    if (!r.restart?.open) say("Warning: the player was not seen with the look open within the wait; check with: node tools/go.mjs playing");
  }
  const total = (Date.now() - t0) / 1000;
  for (const [what, sec, note] of stages) say(`  ${what.padEnd(48)} ${s1(sec).padStart(6)} s${note ? `  (${note})` : ""}`);
  say(`  ${"total, command to playing".padEnd(48)} ${s1(total).padStart(6)} s`);
  record.stages = Object.fromEntries(stages.map(([k, v, n]) => [k, { seconds: Math.round(v * 10) / 10, note: n }]));
  record.totalSeconds = Math.round(total * 10) / 10;
  writeFileSync(join(o.out, o.name, `${o.name}-look.json`), JSON.stringify(record, null, 2) + "\n");
  if (!o.macOnly) say(`The look is on: about ${Math.round(plays)} s before the show each round. Take it off with: node tools/look.mjs clear`);
  return 0;
}

async function main(argv) {
  let o;
  try {
    o = parseLookCli(argv);
  } catch (err) {
    console.error(`${err.message}\n\n${USAGE}`);
    return 2;
  }
  if (o.help) {
    console.log(USAGE);
    return 0;
  }
  try {
    return await runLook(o);
  } catch (err) {
    console.error(`FAILED: ${err.message}`);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then((c) => process.exit(c));
