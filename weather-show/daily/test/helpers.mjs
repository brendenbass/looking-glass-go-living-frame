// Fakes for the daily job's tests: the forecast, the render, and a folder standing in for the Go
// (the job's real bash scripts run against it with bash on the Mac). Nothing here renders, touches
// the network or contacts the Go.

import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultConfig, PATHS } from "../lib/config.mjs";
import { dateIn } from "../lib/forecast.mjs";
import { localTransport } from "../lib/go.mjs";

export const TIMELINE = JSON.parse(readFileSync(PATHS.timeline, "utf8"));
export const md5 = (b) => createHash("md5").update(b).digest("hex");

/** Open-Meteo's answer for a day. */
export function forecastBody({ date, hi = 76.4, lo = 52.2, code = 0, chance = 0, unit = "°F" }) {
  return {
    latitude: 40.71,
    longitude: -74.01,
    timezone: "America/New_York",
    daily_units: { time: "iso8601", temperature_2m_max: unit, temperature_2m_min: unit, weather_code: "wmo code", precipitation_probability_max: "%" },
    daily: { time: [date], temperature_2m_max: [hi], temperature_2m_min: [lo], weather_code: [code], precipitation_probability_max: [chance] },
  };
}

/** A fetch that answers with `day()` each time (or `fail` errors first). Records its calls. */
export function fakeFetch(day, { fail = 0, status = 200 } = {}) {
  const f = async (url, init) => {
    f.calls.push({ url, init });
    if (f.calls.length <= fail) throw new TypeError("fetch failed (fake network down)");
    return { ok: status >= 200 && status < 300, status, json: async () => day() };
  };
  f.calls = [];
  return f;
}

/** Writes what the loop maker would (six clips, sidecars, a manifest) into <out>/<name>/. */
export function fakeRender(cfg, { fail = false, corrupt = null, sameEveryDay = ["01-sleep"] } = {}) {
  const r = async ({ args, cwd }) => {
    r.calls.push(args);
    if (fail) return 1;
    const get = (k) => args[args.indexOf(k) + 1];
    const name = get("--name");
    const page = get("--page");
    const dir = join(cwd, get("--out"), name);
    mkdirSync(dir, { recursive: true });
    const clips = [];
    for (const [i, c] of TIMELINE.clips.entries()) {
      // the sleep clip (and with the clip store, the return) is the same every day; the others carry the day's numbers
      const body = Buffer.from(`${c.name}|${sameEveryDay.includes(c.name) ? "" : page}|`.repeat(40 + i * 7));
      const file = join(dir, `${c.name}.mp4`);
      writeFileSync(file, body);
      const sidecar = { finished: true, repeat: c.repeat, wide: 2 };
      writeFileSync(`${file}.json`, JSON.stringify(sidecar) + "\n");
      clips.push({ name: c.name, file, sidecar, frames: c.to - c.from, repeat: c.repeat, bytes: body.length, md5: md5(body), codec: "hevc", pixFmt: "yuv420p", width: 2880, height: 2560 });
    }
    if (corrupt === "md5") clips[3].md5 = "0".repeat(32);
    const manifest = { show: name, fps: TIMELINE.fps, page: `${TIMELINE.page}&${corrupt === "page" ? page.replace(/hi=\d+/, "hi=1") : page}`, clips, roundSeconds: 100.67 };
    writeFileSync(join(dir, `${name}-manifest.json`), JSON.stringify(manifest, null, 2));
    return 0;
  };
  r.calls = [];
  return r;
}

/** A transport that wraps another and counts (or corrupts) what goes through it. */
export function countingTransport(inner = localTransport(), { corruptCopyOf = null, downRuns = 0 } = {}) {
  const t = {
    describe: inner.describe,
    runs: 0,
    copies: [],
    async run(script, o) {
      t.runs++;
      if (t.runs <= downRuns) return { code: 255, stdout: "", stderr: "ssh: connect to host lkg.local port 22: Operation timed out", timedOut: false };
      return inner.run(script, o);
    },
    async copy(local, remote, o) {
      t.copies.push(remote);
      const r = await inner.copy(local, remote, o);
      if (corruptCopyOf && remote.endsWith(`/.${corruptCopyOf}.part`)) writeFileSync(remote, Buffer.concat([readFileSync(remote), Buffer.from("x")]));
      return r;
    },
  };
  return t;
}

/** A transport that must never be used (dry runs). */
export const forbiddenTransport = {
  describe: "forbidden",
  run: async () => {
    throw new Error("the Go was contacted");
  },
  copy: async () => {
    throw new Error("the Go was contacted");
  },
};

/** All four speed changes off: the job of 3 Dec at 14:22 (the tests written before them run this way). */
export const SPEED_OFF = Object.freeze({ fastEncode: false, clipStore: false, cappedCopy: false, reuseOnGo: false });

/**
 * A temporary world: config, a stand-in Go with a hand-made show in media/, and deps. `speed`: the
 * config's speed switches (default all off, so the older tests check the job as it was; the speed
 * tests pass `{ ...SPEED }` or single switches).
 */
export function makeWorld({ restart, speed = SPEED_OFF, clearLook = false } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), "weather-daily-test-"));
  const goData = join(tmp, "go");
  mkdirSync(join(goData, "media"), { recursive: true });
  mkdirSync(join(goData, "held"), { recursive: true });
  // the show on the Go before the daily job: hand-made, as on 1 Dec
  for (const c of TIMELINE.clips) {
    writeFileSync(join(goData, "media", `${c.name}.mp4`), Buffer.from(`hand-made ${c.name} `.repeat(30)));
    writeFileSync(join(goData, "media", `${c.name}.mp4.json`), JSON.stringify({ finished: true, repeat: c.repeat, wide: 2 }) + "\n");
  }
  writeFileSync(join(goData, "media", "07-other-clip.mp4"), "not part of the show");
  const cfg = defaultConfig();
  cfg.root = tmp;
  cfg.paths = { timeline: PATHS.timeline, makeLoop: join(tmp, "loops", "make-loop.mjs"), state: join(tmp, "state"), logs: join(tmp, "logs"), renders: join(tmp, "renders"), store: join(tmp, "store") };
  cfg.speed = { ...speed };
  // CLEAR_LOOK off unless asked: the older tests check the job as it was before it
  cfg.clearLook = clearLook;
  cfg.go = { host: "test-go", key: "/nonexistent", data: goData, restart: restart ?? `echo restarted >> "$D/restarts.log"` };
  cfg.limits = { ...cfg.limits, forecastWaitMs: [0], goWaitMs: 0 };
  let clock = new Date("2026-12-02T10:00:00Z").getTime(); // 05:00 EST
  const now = () => new Date((clock += 1000));
  const today = dateIn("America/New_York", new Date(clock));
  return { tmp, goData, cfg, now, today };
}

export function deps(world, { fetch, render, transport, processes = () => [] } = {}) {
  return {
    fetch: fetch ?? fakeFetch(() => forecastBody({ date: world.today })),
    render: render ?? fakeRender(world.cfg),
    transport: transport ?? countingTransport(),
    processes,
    now: world.now,
    stamp: () => world.now().toISOString(),
    sleep: async () => {},
  };
}

/** Open-Meteo's answer with the day's sunrise and sunset (the programme asks for them). */
export function forecastBodySun({ date, sunrise = "07:05", sunset = "17:31", ...rest }) {
  const b = forecastBody({ date, ...rest });
  b.daily_units.sunrise = "iso8601";
  b.daily_units.sunset = "iso8601";
  b.daily.sunrise = [sunrise === null ? null : `${date}T${sunrise}`];
  b.daily.sunset = [sunset === null ? null : `${date}T${sunset}`];
  return b;
}

/** makeWorld for the programme: MODE "programme", the assembler's paths, the switch's run folder on the stand-in Go. */
export function makeProgrammeWorld(o = {}) {
  const w = makeWorld(o);
  w.cfg.mode = "programme";
  w.cfg.paths = { ...w.cfg.paths, assemble: join(w.tmp, "weather-show", "programme", "assemble.mjs"), programmeStore: join(w.tmp, "programme-store"), renderLock: join(w.tmp, "render.lock") };
  w.cfg.programme = { storeMaxGb: 8, prefix: "programme" };
  // the village switch's run folder, the screen's state file and dpms, in the stand-in Go
  w.cfg.go.run = join(w.tmp, "go-run");
  w.cfg.go.screenFile = join(w.tmp, "go-screen", "lkg-screen");
  w.cfg.go.dpms = join(w.tmp, "go-screen", "dpms");
  w.cfg.go.settle = 0;
  mkdirSync(join(w.tmp, "go-screen"), { recursive: true });
  return w;
}

/**
 * Fake systemd-run, systemctl and pgrep for the stand-in Go (in <tmp>/fakebin): systemd-run records
 * each armed unit, systemctl lists and stops them, pgrep finds a player while <tmp>/fakebin/player
 * exists. Every call goes to <tmp>/fakebin/calls.log. A transport that puts them first on PATH.
 */
export function fakeGoBin(world, { player = true, manager = "running" } = {}) {
  const dir = join(world.tmp, "fakebin");
  mkdirSync(dir, { recursive: true });
  const put = (name, body) => {
    writeFileSync(join(dir, name), `#!/bin/bash\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  };
  put("systemd-run", `echo "systemd-run $*" >> '${dir}/calls.log'
for a in "$@"; do case "$a" in --unit=*) echo "\${a#--unit=}.timer" >> '${dir}/timers';; esac; done
exit 0`);
  put("systemctl", `echo "systemctl $*" >> '${dir}/calls.log'
case "$*" in
  *is-system-running*) cat '${dir}/manager' 2>/dev/null || echo running;;
  *list-units*) [ -f '${dir}/timers' ] && while read -r u; do echo "$u loaded active waiting lf"; done < '${dir}/timers';;
  *stop*) u="\${@: -1}"; [ -f '${dir}/timers' ] && { grep -vx "$u" '${dir}/timers' > '${dir}/timers.new'; mv '${dir}/timers.new' '${dir}/timers'; };;
esac
exit 0`);
  put("pgrep", `[ -f '${dir}/player' ] && { echo 4242; exit 0; }; exit 1`);
  // the Go's clock for "switch.sh now": the world's time, not the Mac's (other uses of date pass through)
  put("date", `[ "$*" = "+%s" ] && [ -f '${dir}/now' ] && { cat '${dir}/now'; exit 0; }; exec /bin/date "$@"`);
  if (player) writeFileSync(join(dir, "player"), "");
  writeFileSync(join(dir, "manager"), `${manager}\n`);
  const env = { ...process.env, PATH: `${dir}:${process.env.PATH}` };
  const calls = () => (existsSync(join(dir, "calls.log")) ? readFileSync(join(dir, "calls.log"), "utf8").split("\n").filter(Boolean) : []);
  const timers = () => (existsSync(join(dir, "timers")) ? readFileSync(join(dir, "timers"), "utf8").split("\n").filter(Boolean) : []);
  /** Sets the stand-in Go's clock (a Date). */
  const setNow = (date) => writeFileSync(join(dir, "now"), `${Math.floor(date.getTime() / 1000)}\n`);
  return { dir, env, calls, timers, setNow };
}

/** A transport whose scripts run with `bin` first on PATH. */
export function withPath(inner, bin) {
  return { ...inner, describe: inner.describe, run: (script, o) => inner.run(`export PATH='${bin}':$PATH\n${script}`, o), copy: inner.copy };
}

const sha256 = (s) => createHash("sha256").update(s).digest("hex");

/**
 * Stands in for weather-show/programme/assemble.mjs (deps.assemble). With --dry-run --plan it writes
 * the plan; otherwise the programme's folder as the real tool does: clips named in playing order
 * (projector up, temps, rain when its chance is 30 % or more, projector down, the village), their
 * sidecars and programme-manifest.json with bytes, md5 and format. Nothing is filmed.
 *   missing: scene ids whose clips are "not on the Mac" (left out with a note)
 *   corrupt: "md5" | "sidecar" | "day" | "format" | "gap" (a fault in what it writes)
 *   fail / failPlan: exit codes for the real run / the dry run
 *   scene: a word in the village's bytes (a re-made village changes its clips)
 *   versions: the village by night and by day (stage 2): the night version in the folder, both in
 *     versions/<v>/ under the same names, listed in the manifest's `versions`; missing "mountain-day"
 *     leaves the day version out (a note; the night plays all day)
 *   badVersion: "md5" | "names" (a fault in the day version)
 */
export function fakeAssemble({ fail = 0, failPlan = 0, missing = [], codeHash = "c".repeat(64), corrupt = null, scene = "night", versions = false, badVersion = null } = {}) {
  const a = async ({ args, cwd, log = () => {} }) => {
    const get = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
    const dry = args.includes("--dry-run");
    a.calls.push({ args, dry });
    if (dry && failPlan) return failPlan;
    if (!dry && fail) return fail;
    const day = { hi: Number(get("--hi")), lo: Number(get("--lo")), wx: get("--wx"), rain: Number(get("--rain")), today: get("--today") };
    const views = [{ id: "temps", kind: "hologram", page: `hi=${day.hi}&lo=${day.lo}&wx=${day.wx}`, stay: 2 }];
    const leftOut = [];
    if (day.rain >= 30) views.push({ id: "rain", kind: "hologram", page: `rain=${day.rain}`, stay: 2 });
    else leftOut.push(`rain: rain chance ${day.rain} % is under 30 %`);
    const sceneOk = !missing.includes("mountain");
    if (sceneOk) views.push({ id: "mountain", kind: "scene", page: null, stay: null });
    else leftOut.push("mountain: no clips at loops/out/snow-globe/mountain-view/night yet");
    const takes = [{ id: "projector", key: sha256("projector"), page: "", kind: "projector", inStore: true }, ...views.filter((v) => v.kind === "hologram").map((v) => ({ id: v.id, key: sha256(`${v.id}|${v.page}`), page: v.page, kind: "hologram", inStore: a.store.has(`${v.id}|${v.page}`) }))];
    const sceneClips = sceneOk ? [["arrive", 1], ["stay", 4], ["leave", 1]].map(([part, repeat], i) => ({ part, repeat, body: Buffer.from(`village ${scene} ${part}|`.repeat(30 + i * 5)) })) : [];
    // the day version: brighter, so bigger (as the real one); the sidecars are the same as the night's
    const dayOk = versions && sceneOk && !missing.includes("mountain-day");
    const dayClips = dayOk ? sceneClips.map((c, i) => ({ ...c, body: Buffer.from(`village by day ${c.part}|`.repeat(50 + i * 5)) })) : [];
    if (versions && sceneOk && !dayOk) leftOut.push("mountain: the day version is left out (no clips at loops/out/snow-globe/mountain-view/day yet); night plays all day");
    const fingerprint = sha256(JSON.stringify({ takes: takes.map((t) => t.key), scene: sceneClips.map((c) => [c.part, c.body.length, md5(c.body)]), day: dayClips.map((c) => [c.part, c.body.length]) }));
    for (const n of leftOut) log(`  left out: ${n}`);
    if (dry) {
      const plan = get("--plan");
      const list = (cs, v) => cs.map((c, i) => ({ name: `0${i + 1}-mountain-${v}-${c.part}.mp4`, part: c.part, bytes: c.body.length, repeat: c.repeat }));
      const p = { made: "test", day, views, leftOut, takes, scenes: sceneOk ? [{ id: "mountain", clips: list(sceneClips, scene), ...(dayOk ? { versions: { night: list(sceneClips, scene), day: list(dayClips, "day") } } : {}) }] : [], codeHash, fingerprint };
      if (plan) writeFileSync(plan, JSON.stringify(p, null, 2));
      return 0;
    }
    for (const t of takes) a.store.add(`${t.id}|${t.page}`);
    // the playing order: projector up, each hologram's in, stay, out, projector down, the scene
    const items = [{ view: "projector", part: "up", repeat: 1, body: Buffer.from("projector up|".repeat(50)), from: "store" }];
    for (const v of views.filter((x) => x.kind === "hologram")) {
      for (const [part, repeat] of [["in", 1], ["stay", v.stay], ["out", 1]]) items.push({ view: v.id, part, repeat, body: Buffer.from(`${v.id} ${part} ${v.page}|`.repeat(40)), from: "filmed now" });
    }
    items.push({ view: "projector", part: "down", repeat: 1, body: Buffer.from("projector down|".repeat(45)), from: "store" });
    for (const c of sceneClips) items.push({ view: "mountain", part: c.part, repeat: c.repeat, body: c.body, from: `loops/out/snow-globe/mountain-view/${scene}/x.mp4` });
    const out = join(cwd, get("--out"));
    mkdirSync(out, { recursive: true });
    const rows = items.map((it, i) => {
      const n = corrupt === "gap" && i >= 2 ? i + 2 : i + 1;
      const name = `${String(n).padStart(2, "0")}-${it.view}-${it.part}.mp4`;
      writeFileSync(join(out, name), it.body);
      const sidecar = corrupt === "sidecar" && i === 1 ? { finished: false, repeat: it.repeat, wide: 2 } : { finished: true, repeat: it.repeat, wide: 2 };
      writeFileSync(join(out, `${name}.json`), JSON.stringify(sidecar));
      return { name, view: it.view, part: it.part, frames: 60, seconds: 2, repeat: it.repeat, bytes: it.body.length, md5: md5(it.body), width: corrupt === "format" && i === 2 ? 1440 : 2880, height: 2560, codec: "hevc", pixFmt: "yuv420p", from: it.from };
    });
    if (corrupt === "md5") rows[3].md5 = "0".repeat(32);
    const mday = corrupt === "day" ? { ...day, hi: day.hi + 1 } : day;
    const roundSeconds = rows.reduce((s, r) => s + r.seconds * r.repeat, 0);
    const vrows = [];
    if (dayOk) {
      const its = rows.filter((r) => r.view === "mountain");
      const list = {};
      for (const [v, cs] of [["night", sceneClips], ["day", dayClips]]) {
        mkdirSync(join(out, "versions", v), { recursive: true });
        list[v] = its.map((r, i) => {
          const name = badVersion === "names" && v === "day" && i === 0 ? r.name.replace("arrive", "come") : r.name;
          writeFileSync(join(out, "versions", v, name), cs[i].body);
          writeFileSync(join(out, "versions", v, `${name}.json`), JSON.stringify({ finished: true, repeat: cs[i].repeat, wide: 2 }));
          return { ...r, name, bytes: cs[i].body.length, md5: badVersion === "md5" && v === "day" && i === 1 ? "0".repeat(32) : md5(cs[i].body), from: `loops/out/snow-globe/mountain-view/${v}/x.mp4` };
        });
      }
      vrows.push({ id: "mountain", names: its.map((r) => r.name), inRoot: "night", list });
    }
    writeFileSync(join(out, "programme-manifest.json"), JSON.stringify({ made: "test", day: mday, views, leftOut, clips: rows, roundSeconds, takes, versions: vrows, codeHash, fingerprint }, null, 2));
    return 0;
  };
  a.calls = [];
  a.store = new Set();
  return a;
}

export function programmeDeps(world, { fetch, assemble, transport, processes = () => [] } = {}) {
  return {
    fetch: fetch ?? fakeFetch(() => forecastBodySun({ date: world.today, chance: 40 })),
    assemble: assemble ?? fakeAssemble(),
    transport: transport ?? countingTransport(),
    processes,
    now: world.now,
    stamp: () => world.now().toISOString(),
    sleep: async () => {},
  };
}

/** name -> content of a folder's files (dot files included). */
export function listing(dir) {
  if (!existsSync(dir)) return {};
  const out = {};
  for (const d of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) out[d.name] = d.isDirectory() ? "<dir>" : readFileSync(join(dir, d.name), "latin1");
  return out;
}

export function readJsonFile(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}
