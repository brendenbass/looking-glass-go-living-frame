// Whole runs of the daily job in programme mode (MODE "programme") with a fake forecast, a fake
// assembling tool and a folder standing in for the Go. Nothing is filmed, nothing reaches the Go.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runProgramme, dayValues, probeFor } from "../lib/programme.mjs";
import { runDaily, exitCode } from "../lib/job.mjs";
import { assembleArgs, checkProgramme, programmeName, pruneProgrammes, runAssemble } from "../lib/assemble.mjs";
import { makeProgrammeWorld, programmeDeps, deps, fakeAssemble, fakeFetch, forecastBodySun, countingTransport, forbiddenTransport, listing, readJsonFile, SPEED_OFF } from "./helpers.mjs";

const media = (w) => listing(join(w.goData, "media"));
const held = (w, d) => listing(join(w.goData, "held", d));
const restarts = (w) => (existsSync(join(w.goData, "restarts.log")) ? readFileSync(join(w.goData, "restarts.log"), "utf8").split("\n").filter(Boolean).length : 0);
const day = (w, o) => fakeFetch(() => forecastBodySun({ date: w.today, chance: 40, ...o }));
const show = (listingOf) => Object.keys(listingOf).filter((n) => /^\d{2}-/.test(n)).sort();
const logOf = (w, r) => readFileSync(join(w.tmp, r.log), "utf8");
const pushed = (w) => readJsonFile(join(w.cfg.paths.state, "last-pushed.json"));

test("programme, first push: plans, assembles, checks, copies and swaps; the cat show (every two-digit file) goes to held/show-prev", async () => {
  const w = makeProgrammeWorld();
  const d = programmeDeps(w);
  const r = await runProgramme({}, d, w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  assert.equal(exitCode(r.outcome), 0);
  assert.deepEqual(r.day, { hi: 76, lo: 52, wx: "clear", rain: 40, today: w.today });
  assert.equal(r.forecast.sunrise, `${w.today}T07:05`);
  // the assembler: its dry run for the plan, then the real run, with the job's store and render lock
  assert.equal(d.assemble.calls.length, 2);
  const [plan, real] = d.assemble.calls;
  assert.ok(plan.dry && plan.args.includes("--plan"));
  assert.ok(!real.dry);
  for (const a of [plan.args, real.args]) {
    assert.equal(a[0], "weather-show/programme/assemble.mjs");
    assert.equal(a[a.indexOf("--store") + 1], w.cfg.paths.programmeStore);
    assert.equal(a[a.indexOf("--lock") + 1], w.cfg.paths.renderLock);
    assert.equal(a[a.indexOf("--rain") + 1], "40");
    assert.equal(a[a.indexOf("--today") + 1], w.today);
  }
  assert.match(real.args[real.args.indexOf("--out") + 1], /^renders\/programme-\d{8}-\d{6}$/);
  assert.equal(real.args[real.args.indexOf("--store-max-gb") + 1], "8");
  // media/: exactly the programme, clips and sidecars
  const m = media(w);
  const names = show(m);
  assert.equal(names.length, 2 * 11);
  assert.deepEqual(names.filter((n) => n.endsWith(".mp4")), ["01-projector-up.mp4", "02-temps-in.mp4", "03-temps-stay.mp4", "04-temps-out.mp4", "05-rain-in.mp4", "06-rain-stay.mp4", "07-rain-out.mp4", "08-projector-down.mp4", "09-mountain-arrive.mp4", "10-mountain-stay.mp4", "11-mountain-leave.mp4"]);
  assert.match(m["03-temps-stay.mp4"], /hi=76&lo=52&wx=clear/);
  assert.deepEqual(JSON.parse(m["10-mountain-stay.mp4.json"]), { finished: true, repeat: 4, wide: 2 });
  // the cat show and the hand-made 07 went to held/show-prev (not marked: no push recorded)
  const prev = held(w, "show-prev");
  assert.match(prev["03-digits-on.mp4"], /hand-made/);
  assert.equal(prev["07-other-clip.mp4"], "not part of the show");
  assert.ok(!(".made-by-daily" in prev));
  assert.deepEqual(show(held(w, "show-next")), []);
  assert.equal(restarts(w), 1);
  // identical files (the sidecars with repeat 1) went over Wi-Fi once and were copied on the Go
  const md5s = new Set(Object.values(m).filter(Boolean));
  assert.ok(d.transport.copies.length < names.length);
  assert.ok(d.transport.copies.length >= md5s.size - 1);
  assert.ok(d.transport.copies.every((p) => /\/held\/show-next\/\.\d{2}-[a-z-]+\.mp4(\.json)?\.part$/.test(p)));
  const p = pushed(w);
  assert.equal(p.kind, "programme");
  assert.equal(p.files.length, names.length);
  assert.equal(p.probe.name, show(m).filter((n) => n.startsWith("0") && n.includes("temps") && n.endsWith(".mp4")).sort((a, b) => m[a].length - m[b].length)[0]);
  assert.deepEqual(p.sun, { sunrise: `${w.today}T07:05`, sunset: `${w.today}T17:31` });
  assert.equal(p.restarted, true);
  assert.equal(readJsonFile(join(w.cfg.paths.state, "last-run.json")).outcome, "pushed");
  assert.ok(!existsSync(join(w.cfg.paths.state, "lock")));
  const log = logOf(w, r);
  assert.match(log, /sunrise 07:05, sunset 17:31/);
  assert.match(log, /plan: views temps, rain, mountain; takes projector from the store, temps to film, rain to film/);
  assert.match(log, new RegExp(`md5 of all ${names.length} files matched`));
  assert.match(log, /==== pushed at step swap/);
});

test("programme, the same day again: nothing assembled or copied; --force pushes anyway", async () => {
  const w = makeProgrammeWorld();
  await runProgramme({}, programmeDeps(w), w.cfg);
  const d = programmeDeps(w);
  const r = await runProgramme({}, d, w.cfg);
  assert.equal(r.outcome, "unchanged", r.message);
  assert.equal(d.assemble.calls.length, 1); // the plan only
  assert.ok(d.assemble.calls[0].dry);
  assert.equal(d.transport.copies.length, 0);
  assert.equal(d.transport.runs, 1); // the one cheap check
  assert.equal(restarts(w), 1);
  const f = programmeDeps(w);
  assert.equal((await runProgramme({ force: true }, f, w.cfg)).outcome, "pushed");
  assert.equal(f.assemble.calls.length, 2);
  assert.equal(restarts(w), 2);
});

test("programme, what makes a new push: the day's values, the programme's clips, the code; or the Go no longer showing it", async () => {
  const w = makeProgrammeWorld();
  await runProgramme({}, programmeDeps(w), w.cfg);
  // the rain chance alone changes the day
  let d = programmeDeps(w, { fetch: day(w, { chance: 60 }) });
  assert.equal((await runProgramme({}, d, w.cfg)).outcome, "pushed");
  assert.match(media(w)["06-rain-stay.mp4"], /rain=60/);
  // a re-made village (the scene's clips differ): the fingerprint changes
  d = programmeDeps(w, { fetch: day(w, { chance: 60 }), assemble: fakeAssemble({ scene: "night2" }) });
  assert.equal((await runProgramme({}, d, w.cfg)).outcome, "pushed");
  // new code (the codeHash)
  d = programmeDeps(w, { fetch: day(w, { chance: 60 }), assemble: fakeAssemble({ scene: "night2", codeHash: "d".repeat(64) }) });
  assert.equal((await runProgramme({}, d, w.cfg)).outcome, "pushed");
  d = programmeDeps(w, { fetch: day(w, { chance: 60 }), assemble: fakeAssemble({ scene: "night2", codeHash: "d".repeat(64) }) });
  assert.equal((await runProgramme({}, d, w.cfg)).outcome, "unchanged");
  // someone changed media/ by hand: pushed again
  writeFileSync(join(w.goData, "media", "03-temps-stay.mp4"), "changed by hand");
  d = programmeDeps(w, { fetch: day(w, { chance: 60 }), assemble: fakeAssemble({ scene: "night2", codeHash: "d".repeat(64) }) });
  const r = await runProgramme({}, d, w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  assert.match(logOf(w, r), /not what the job last pushed/);
});

test("programme, day after day: held/show-prev keeps one programme back; the cat show is set aside once, never deleted", async () => {
  const w = makeProgrammeWorld();
  await runProgramme({}, programmeDeps(w), w.cfg);
  assert.equal((await runProgramme({}, programmeDeps(w, { fetch: day(w, { hi: 81.2, lo: 69 }) }), w.cfg)).outcome, "pushed");
  assert.match(media(w)["03-temps-stay.mp4"], /hi=81&lo=69/);
  const prev = held(w, "show-prev");
  assert.match(prev["03-temps-stay.mp4"], /hi=76/);
  assert.ok(".made-by-daily" in prev);
  assert.ok(!("03-digits-on.mp4" in prev));
  const kept = readdirSync(join(w.goData, "held")).filter((n) => n.startsWith("show-kept-"));
  assert.equal(kept.length, 1);
  assert.match(held(w, kept[0])["03-digits-on.mp4"], /hand-made/);
  // a third day: the first programme (in held/show-prev, marked) is deleted, nothing else is set aside
  assert.equal((await runProgramme({}, programmeDeps(w, { fetch: day(w, { hi: 70, lo: 55 }) }), w.cfg)).outcome, "pushed");
  assert.match(held(w, "show-prev")["03-temps-stay.mp4"], /hi=81/);
  assert.equal(readdirSync(join(w.goData, "held")).filter((n) => n.startsWith("show-kept-")).length, 1);
});

test("programme, a scene with no clips on the Mac is left out: the holograms still play, the log and the run's record say so", async () => {
  const w = makeProgrammeWorld();
  const d = programmeDeps(w, { assemble: fakeAssemble({ missing: ["mountain"] }) });
  const r = await runProgramme({}, d, w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  assert.ok(r.leftOut.some((n) => /^mountain: no clips/.test(n)));
  assert.match(r.message, /left out: mountain: no clips/);
  const m = media(w);
  assert.ok(!Object.keys(m).some((n) => n.includes("mountain")));
  assert.ok("03-temps-stay.mp4" in m);
  assert.ok(pushed(w).leftOut.some((n) => /^mountain/.test(n)));
  assert.ok(readJsonFile(join(w.cfg.paths.state, "last-run.json")).leftOut.some((n) => /^mountain/.test(n)));
  assert.match(logOf(w, r), /left out: mountain: no clips/);
  // a rain chance under 30 % leaves the rain view out the same way (the assembler's rule)
  const d2 = programmeDeps(w, { fetch: day(w, { chance: 10 }), assemble: fakeAssemble({ missing: ["mountain"] }) });
  const r2 = await runProgramme({}, d2, w.cfg);
  assert.equal(r2.outcome, "pushed");
  assert.ok(!Object.keys(media(w)).some((n) => n.includes("rain")));
});

test("programme, --dry-run: the plan from the assembler's own dry run; nothing filmed, nothing sent, no state written", async () => {
  const w = makeProgrammeWorld();
  const d = programmeDeps(w, { transport: forbiddenTransport });
  const r = await runProgramme({ dryRun: true }, d, w.cfg);
  assert.equal(r.outcome, "dry-run", r.message);
  assert.equal(exitCode(r.outcome), 0);
  assert.equal(d.assemble.calls.length, 1);
  assert.ok(d.assemble.calls[0].dry);
  assert.ok(!existsSync(w.cfg.paths.renders));
  assert.ok(!existsSync(join(w.cfg.paths.state, "last-run.json")));
  assert.ok(!existsSync(join(w.cfg.paths.state, "last-pushed.json")));
  assert.ok(!existsSync(join(w.cfg.paths.state, "lock")));
  assert.match(r.message, /would assemble and push the programme of .* \(hi 76, lo 52, clear, rain 40 %\)/);
  const log = logOf(w, r);
  assert.match(log, /DRY RUN: nothing is filmed/);
  assert.match(log, /1\. assemble \(films temps, rain, about 11 min by hand\): node weather-show\/programme\/assemble\.mjs --hi 76 --lo 52 --wx clear --rain 40 --today /);
  assert.match(log, /4\. right before the menu restart/);
  // a loop maker running: a dry run notes it, a real run stops (busy)
  const busy = programmeDeps(w, { transport: forbiddenTransport, processes: () => [{ pid: 4242, command: "node loops/make-loop.mjs --x" }] });
  assert.equal((await runProgramme({ dryRun: true }, busy, w.cfg)).outcome, "dry-run");
  const real = programmeDeps(w, { transport: forbiddenTransport, processes: () => [{ pid: 4242, command: "node loops/make-loop.mjs --x" }] });
  assert.equal((await runProgramme({}, real, w.cfg)).outcome, "busy");
  assert.equal(real.assemble.calls.length, 0);
});

test("programme, a fault in what the assembler wrote stops the run before anything is copied; media/ untouched", async () => {
  for (const corrupt of ["md5", "sidecar", "day", "format", "gap"]) {
    const w = makeProgrammeWorld();
    const before = media(w);
    const d = programmeDeps(w, { assemble: fakeAssemble({ corrupt }) });
    const r = await runProgramme({}, d, w.cfg);
    assert.equal(r.outcome, "failed", `${corrupt}: ${r.message}`);
    assert.equal(r.step, "manifest", corrupt);
    assert.equal(exitCode(r.outcome), 1);
    assert.equal(d.transport.copies.length, 0, corrupt);
    assert.deepEqual(media(w), before, corrupt);
    assert.equal(restarts(w), 0);
    assert.ok(!existsSync(join(w.cfg.paths.state, "last-pushed.json")));
  }
});

test("programme, the assembler fails or runs over: the run fails at that step and the Go keeps its show", async () => {
  const w = makeProgrammeWorld();
  const before = media(w);
  for (const [o, step, words] of [[{ failPlan: 1 }, "plan", /dry run stopped with exit code 1/], [{ fail: 2 }, "assemble", /exit code 2 \(a join was refused\)/], [{ fail: 124 }, "assemble", /ran over its time/]]) {
    const r = await runProgramme({}, programmeDeps(w, { assemble: fakeAssemble(o) }), w.cfg);
    assert.equal(r.outcome, "failed");
    assert.equal(r.step, step);
    assert.match(r.message, words);
    assert.match(r.message, /the Go keeps the show it had/);
  }
  assert.deepEqual(media(w), before);
  assert.ok(!existsSync(join(w.cfg.paths.state, "lock")));
});

test("programme, a copy damaged on the way is caught by the md5 check on the Go; media/ untouched", async () => {
  const w = makeProgrammeWorld();
  const before = media(w);
  const d = programmeDeps(w, { transport: countingTransport(undefined, { corruptCopyOf: "03-temps-stay.mp4" }) });
  const r = await runProgramme({}, d, w.cfg);
  assert.equal(r.outcome, "failed");
  assert.equal(r.step, "verify");
  assert.match(r.message, /md5 mismatch after the copy: BAD-MD5 03-temps-stay\.mp4/);
  assert.deepEqual(media(w), before);
  // the next run clears the leftovers and pushes
  const r2 = await runProgramme({}, programmeDeps(w), w.cfg);
  assert.equal(r2.outcome, "pushed", r2.message);
  assert.deepEqual(Object.keys(held(w, "show-next")).filter((n) => n.endsWith(".part")), []);
});

test("programme, not enough free space on the Go: nothing copied", async () => {
  const w = makeProgrammeWorld();
  w.cfg.limits = { ...w.cfg.limits, freeMarginBytes: 1e15 };
  const d = programmeDeps(w);
  const r = await runProgramme({}, d, w.cfg);
  assert.equal(r.outcome, "failed");
  assert.equal(r.step, "space");
  assert.match(r.message, /not enough free space/);
  assert.equal(d.transport.copies.length, 0);
});

test("programme, a menu restart that fails is tried again once, then owed: the next run only restarts", async () => {
  const w = makeProgrammeWorld({ restart: "false" });
  const r = await runProgramme({}, programmeDeps(w), w.cfg);
  assert.equal(r.outcome, "failed");
  assert.equal(r.step, "restart");
  assert.match(r.message, /the new programme is in media\/ but the menu did not restart/);
  assert.ok("03-temps-stay.mp4" in media(w));
  assert.equal(pushed(w).restarted, false);
  w.cfg.go.restart = `echo restarted >> "$D/restarts.log"`;
  const d = programmeDeps(w);
  const r2 = await runProgramme({}, d, w.cfg);
  assert.equal(r2.outcome, "restarted", r2.message);
  assert.equal(d.assemble.calls.length, 1); // the plan only
  assert.equal(d.transport.copies.length, 0);
  assert.equal(restarts(w), 1);
  assert.equal(pushed(w).restarted, true);
  // as in the cat job, a dry run that reads the Go says so on an unchanged day
  const dry = await runProgramme({ dryRun: true, checkGo: true }, programmeDeps(w), w.cfg);
  assert.equal(dry.outcome, "unchanged");
});

test("programme, a quick look left in media/ is taken off with the swap (CLEAR_LOOK on), and alone on an unchanged day", async () => {
  const w = makeProgrammeWorld({ clearLook: true });
  writeFileSync(join(w.goData, "media", "00-look.mp4"), "a look");
  writeFileSync(join(w.goData, "media", "00-look.mp4.json"), "{}");
  writeFileSync(join(w.goData, "media", "00a-globe.png"), "hand-made");
  const r = await runProgramme({}, programmeDeps(w), w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  assert.deepEqual(r.lookCleared.sort(), ["00-look.mp4", "00-look.mp4.json"]);
  assert.ok(!("00-look.mp4" in media(w)));
  assert.equal(media(w)["00a-globe.png"], "hand-made");
  writeFileSync(join(w.goData, "media", "00-look.mp4"), "another look");
  const d = programmeDeps(w);
  const r2 = await runProgramme({}, d, w.cfg);
  assert.equal(r2.outcome, "unchanged", r2.message);
  assert.match(r2.message, /the look left in front of it was taken off/);
  assert.ok(!("00-look.mp4" in media(w)));
  assert.equal(d.assemble.calls.length, 1);
});

test("programme, re-use on the Go: a new day sends only what changed; the projector, the village and the sidecars are copied on the Go", async () => {
  const w = makeProgrammeWorld({ speed: { ...SPEED_OFF, reuseOnGo: true } });
  await runProgramme({}, programmeDeps(w), w.cfg);
  const d = programmeDeps(w, { fetch: day(w, { hi: 81, lo: 69 }) });
  const r = await runProgramme({}, d, w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  // only the three temps clips carry the new numbers
  assert.deepEqual(d.transport.copies.map((p) => p.replace(/.*\/\./, "")).sort(), ["02-temps-in.mp4.part", "03-temps-stay.mp4.part", "04-temps-out.mp4.part"]);
  assert.match(media(w)["03-temps-stay.mp4"], /hi=81/);
  assert.match(logOf(w, r), /re-used on the Go: 19 of 22 files/);
});

test("programme then the cat show (MODE back to cat): the cat job swaps the whole programme out, marked as the job's own", async () => {
  const w = makeProgrammeWorld();
  await runProgramme({}, programmeDeps(w), w.cfg);
  w.cfg.mode = "cat";
  const d = deps(w);
  const r = await runDaily({}, d, w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  const m = media(w);
  assert.equal(show(m).length, 12);
  assert.ok(show(m).every((n) => /^0[1-6]-/.test(n)));
  assert.match(m["03-digits-on.mp4"], /hi=76&lo=52/);
  const prev = held(w, "show-prev");
  assert.ok("11-mountain-leave.mp4" in prev);
  assert.ok("03-temps-stay.mp4" in prev);
  assert.ok(".made-by-daily" in prev);
  assert.match(logOf(w, r), /the last push was a programme/);
  // and back to the programme: the cat show goes to held/show-prev, the programme before it is deleted
  w.cfg.mode = "programme";
  const r2 = await runProgramme({}, programmeDeps(w, { fetch: day(w, { hi: 70 }) }), w.cfg);
  assert.equal(r2.outcome, "pushed", r2.message);
  assert.ok("03-digits-on.mp4" in held(w, "show-prev"));
  assert.ok(".made-by-daily" in held(w, "show-prev"));
  assert.equal(readdirSync(join(w.goData, "held")).filter((n) => n.startsWith("show-kept-")).length, 1); // the hand-made cat show, from the first push
});

test("programme, the Go does not answer: the run fails at the check, nothing assembled", async () => {
  const w = makeProgrammeWorld();
  const d = programmeDeps(w, { transport: countingTransport(undefined, { downRuns: 99 }) });
  const r = await runProgramme({}, d, w.cfg);
  assert.equal(r.outcome, "failed");
  assert.equal(r.step, "check");
  assert.match(r.message, /the Go did not answer/);
  assert.equal(d.assemble.calls.length, 1); // the plan
});

test("programme, the day's values, the probe clip and the assembler's arguments", () => {
  assert.deepEqual(dayValues({ chance: 37.6, date: "2026-12-04" }, { hi: 81, lo: 69, wx: "rain" }), { hi: 81, lo: 69, wx: "rain", rain: 38, today: "2026-12-04" });
  assert.equal(dayValues({ chance: null, date: "2026-12-04" }, { hi: 81, lo: 69, wx: "rain" }).rain, 0);
  const clips = [{ name: "01-projector-up.mp4", view: "projector", bytes: 1, from: "store" }, { name: "02-temps-in.mp4", view: "temps", bytes: 30, from: "store" }, { name: "03-temps-stay.mp4", view: "temps", bytes: 20, from: "store" }];
  assert.equal(probeFor(clips).name, "03-temps-stay.mp4");
  assert.equal(probeFor([clips[0], { name: "05-rain-in.mp4", view: "rain", bytes: 9, from: "filmed now" }, { name: "09-mountain-arrive.mp4", view: "mountain", bytes: 2, from: "loops/out/x.mp4" }]).name, "05-rain-in.mp4");
  assert.equal(probeFor([clips[0]]), null);
  const day = { hi: 81, lo: 69, wx: "clear", rain: 40, today: "2026-12-04" };
  const a = assembleArgs({ root: "/r", assemble: "/r/weather-show/programme/assemble.mjs", day, out: "/r/weather-show/daily/renders/p", store: "/r/loops/out/programme/store", lock: "/r/loops/out/.render.lock", storeMaxGb: 8 });
  assert.deepEqual(a, ["weather-show/programme/assemble.mjs", "--hi", "81", "--lo", "69", "--wx", "clear", "--rain", "40", "--today", "2026-12-04", "--store", "/r/loops/out/programme/store", "--lock", "/r/loops/out/.render.lock", "--out", "weather-show/daily/renders/p", "--store-max-gb", "8"]);
  const p = assembleArgs({ root: "/r", assemble: "/r/weather-show/programme/assemble.mjs", day, store: "/s", lock: "/l", plan: "/r/state/plan.json" });
  assert.deepEqual(p.slice(-3), ["--dry-run", "--plan", "/r/state/plan.json"]);
  assert.ok(!p.includes("--out"));
  assert.throws(() => assembleArgs({ root: "/r", assemble: "/r/a.mjs", day, store: "/s", lock: "/l" }), /needs its --out/);
  assert.equal(programmeName("programme", new Date(2026, 11, 4, 5, 0, 7)), "programme-20261204-050007");
});

test("programme, checkProgramme refuses a folder that holds a clip the manifest does not list", async () => {
  const w = makeProgrammeWorld();
  const a = fakeAssemble();
  const day = { hi: 76, lo: 52, wx: "clear", rain: 40, today: w.today };
  const args = assembleArgs({ root: w.tmp, assemble: w.cfg.paths.assemble, day, out: join(w.cfg.paths.renders, "p"), store: "/s", lock: "/l" });
  assert.equal(await a({ args, cwd: w.tmp }), 0);
  const ok = await checkProgramme({ dir: join(w.cfg.paths.renders, "p"), day, format: w.cfg.clipFormat });
  assert.equal(ok.clips.length, 11);
  assert.equal(ok.files.length, 22);
  writeFileSync(join(w.cfg.paths.renders, "p", "12-extra.mp4"), "x");
  await assert.rejects(checkProgramme({ dir: join(w.cfg.paths.renders, "p"), day, format: w.cfg.clipFormat }), /the folder holds .*12-extra\.mp4/);
});

test("programme, old programme folders are pruned to the newest few; other folders are left alone", () => {
  const w = makeProgrammeWorld();
  const r = w.cfg.paths.renders;
  for (const n of ["programme-20261201-050000", "programme-20261202-050000", "programme-20261203-050000", "programme-20261204-050000", "weather-20261201-050000", "programme-x"]) mkdirSync(join(r, n), { recursive: true });
  assert.deepEqual(pruneProgrammes(r, "programme", 3), ["programme-20261201-050000"]);
  assert.deepEqual(readdirSync(r).sort(), ["programme-20261202-050000", "programme-20261203-050000", "programme-20261204-050000", "programme-x", "weather-20261201-050000"]);
});

test("runAssemble: passes the exit code through, logs line by line, and stops a tool that runs over its time with SIGTERM", async () => {
  const w = makeProgrammeWorld();
  const script = join(w.tmp, "fake-tool.mjs");
  writeFileSync(script, `
const mode = process.argv[2];
console.log("hello from the tool");
console.error("a warning");
if (mode === "exit3") process.exit(3);
if (mode === "hang") {
  process.on("SIGTERM", () => { console.log("stopping cleanly"); process.exit(143); });
  setInterval(() => {}, 1000);
}
`);
  const lines = [];
  const log = (s) => lines.push(s);
  assert.equal(await runAssemble({ args: [script, "exit3"], cwd: w.tmp, log, timeoutMs: 10_000 }), 3);
  assert.ok(lines.includes("  assemble: hello from the tool"));
  assert.ok(lines.includes("  assemble! a warning"));
  let child = null;
  const t = Date.now();
  assert.equal(await runAssemble({ args: [script, "hang"], cwd: w.tmp, log, timeoutMs: 300, onChild: (c) => c && (child = c) }), 124);
  assert.ok(Date.now() - t < 5000);
  assert.ok(child);
  assert.ok(lines.some((l) => /still running after/.test(l)));
  assert.ok(lines.includes("  assemble: stopping cleanly"));
});
