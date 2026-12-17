#!/usr/bin/env node
// The daily weather show job. Plain Node, no AI, no Claude, no paid service.
//
//   node weather-show/daily/run.mjs --dry-run     fetch the forecast once and print the plan (no render, no Go)
//   node weather-show/daily/run.mjs               a real run (what the LaunchAgent starts at 05:00)
//
// What it makes is `MODE` in lib/config.mjs: the morning programme (lib/programme.mjs) or the cat
// show (lib/job.mjs, exactly the job of 4 Dec). See weather-show/daily/README.md.

import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { parseArgs } from "node:util";
import { defaultConfig } from "./lib/config.mjs";
import { runDaily, exitCode } from "./lib/job.mjs";
import { runProgramme } from "./lib/programme.mjs";
import { sshTransport, sshSettings } from "./lib/go.mjs";
import { runRender } from "./lib/render.mjs";
import { runAssemble } from "./lib/assemble.mjs";
import { dateStamp, listProcesses, readJson, writeJson } from "./lib/util.mjs";

const USAGE = `usage: node weather-show/daily/run.mjs [--dry-run [--check-go]] [--force]

  (no options)   a real run: forecast, skip if the Go already shows it, else render (the cat show)
                 or assemble (the programme), copy, swap
  --dry-run      fetch the forecast once and print what a real run would do; renders nothing and
                 does not contact the Go (the programme: the assembler's own dry run says which
                 takes its store has; nothing is filmed)
  --check-go     with --dry-run: also read the Go's media folder (read only, one ssh call)
  --force        render and push even if the Go already shows the day's numbers
  -h, --help

What it makes: MODE in weather-show/daily/lib/config.mjs ("programme" or "cat").`;

let values;
try {
  ({ values } = parseArgs({
    options: {
      "dry-run": { type: "boolean", default: false },
      "check-go": { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
    strict: true,
    allowPositionals: false,
  }));
  if (values["check-go"] && !values["dry-run"]) throw new Error("--check-go goes with --dry-run");
} catch (err) {
  console.error(`${err.message}\n\n${USAGE}`);
  process.exit(2);
}
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

const dryRun = values["dry-run"];
const cfg = defaultConfig();

// Keep the Mac from idle-sleeping while a real run works; caffeinate ends when this process does.
if (!dryRun) spawn("/usr/bin/caffeinate", ["-i", "-w", String(process.pid)], { stdio: "ignore" }).unref();

let renderChild = null;
let live = null; // the run's record and log, for an interrupted exit
let stopping = false;

const onSignal = (sig) => {
  if (stopping) process.exit(130);
  stopping = true;
  if (renderChild) {
    // The loop maker stops its dev server and Chrome on SIGTERM, and the assembling tool stops the
    // loop maker it started and frees the render lock; the run then ends as failed at that step.
    live?.log(`${sig}: stopping the ${cfg.mode === "cat" ? "render" : "assembling tool"}`);
    renderChild.kill("SIGTERM");
    return;
  }
  process.exit(130);
};
process.on("SIGTERM", () => onSignal("SIGTERM"));
process.on("SIGINT", () => onSignal("SIGINT"));
process.on("exit", (code) => {
  // Interrupted outside the render: record it, free the lock if it is ours.
  if (!live || live.result.outcome) return;
  live.result.outcome = "interrupted";
  live.result.message = `stopped by a signal during "${live.result.step}"; the Go keeps the show it had unless the swap was under way (the swap finishes on the Go by itself)`;
  try {
    live.log(`==== interrupted at step ${live.result.step} (exit ${code}) ====`);
    if (!dryRun) writeJson(live.statePath("last-run.json"), live.result);
    const lock = readJson(live.statePath("lock"));
    if (lock?.pid === process.pid) rmSync(live.statePath("lock"), { force: true });
  } catch {}
});

const deps = {
  fetch: globalThis.fetch,
  render: (o) => runRender({ ...o, onChild: (c) => (renderChild = c) }),
  assemble: (o) => runAssemble({ ...o, onChild: (c) => (renderChild = c) }),
  transport: sshTransport(sshSettings(cfg)),
  processes: listProcesses,
  now: () => new Date(),
  stamp: dateStamp,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  onResult: (result, { log, statePath }) => (live = { result, log, statePath }),
};

const run = cfg.mode === "cat" ? runDaily : runProgramme;
const result = await run({ dryRun, force: values.force, checkGo: values["check-go"], echo: process.stdout.isTTY || dryRun }, deps, cfg);
process.exit(exitCode(result.outcome));
