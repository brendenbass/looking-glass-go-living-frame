// The village by day and by night (PLAN-morning-programme.md part B, stage 2): the push puts both
// versions on the stand-in Go and arms the day's two switches (fake systemd-run and systemctl), and
// the switch script itself runs with bash against the stand-in Go. Nothing contacts the Go.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runProgramme } from "../lib/programme.mjs";
import { runDaily } from "../lib/job.mjs";
import { localTransport } from "../lib/go.mjs";
import { zonedToUtc, sunFor, sunEvents, villageFor, calendarUtc, unitName } from "../lib/sun.mjs";
import { armScript, switchScript, swapScript, villageLockLines, matchesProgramme } from "../lib/programme-go.mjs";
import { GO } from "../lib/config.mjs";
import { makeProgrammeWorld, programmeDeps, deps, fakeAssemble, fakeFetch, forecastBodySun, countingTransport, fakeGoBin, withPath, listing, readJsonFile } from "./helpers.mjs";

const media = (w) => listing(join(w.goData, "media"));
const held = (w, d) => listing(join(w.goData, "held", d));
const restarts = (w) => (existsSync(join(w.goData, "restarts.log")) ? readFileSync(join(w.goData, "restarts.log"), "utf8").split("\n").filter(Boolean).length : 0);
const pushed = (w) => readJsonFile(join(w.cfg.paths.state, "last-pushed.json"));
const VILLAGE = ["09-mountain-arrive.mp4", "10-mountain-stay.mp4", "11-mountain-leave.mp4"];
const isDay = (body) => /village by day/.test(body);
const isNight = (body) => /village night/.test(body);

/** A programme world with the fake systemd and a player running; deps whose transport sees them. */
function villageWorld(o = {}) {
  const w = makeProgrammeWorld(o);
  const bin = fakeGoBin(w, o);
  bin.setNow(new Date("2026-12-02T10:00:00Z")); // the Go's clock: 05:00 in New York, as the job's
  const sw = (...args) => spawnSync("/bin/bash", [join(w.cfg.go.run, "switch.sh"), ...args], { encoding: "utf8", env: { ...bin.env, ...(o.env ?? {}) } });
  const log = () => (existsSync(join(w.cfg.go.run, "switch.log")) ? readFileSync(join(w.cfg.go.run, "switch.log"), "utf8") : "");
  const self = { ...w, bin, sw, log };
  // deps read self.now when made, so a test may set its own clock first
  self.d = (x = {}) => programmeDeps(self, { assemble: fakeAssemble({ versions: true }), transport: countingTransport(withPath(localTransport(), bin.dir)), ...x });
  return self;
}

test("sun: New York's local times to UTC (winter and summer), which village plays, the timers' names and times", () => {
  const tz = "America/New_York";
  assert.equal(zonedToUtc("2026-12-04T07:07", tz).toISOString(), "2026-12-04T12:07:00.000Z");
  assert.equal(zonedToUtc("2026-07-04T06:35", tz).toISOString(), "2026-07-04T10:35:00.000Z");
  assert.equal(zonedToUtc("2026-03-08T07:40", tz).toISOString(), "2026-03-08T11:40:00.000Z"); // the day the clocks change
  assert.throws(() => zonedToUtc("7:07", tz), /not a local time/);
  const ev = sunEvents({ sunrise: "2026-12-04T07:07", sunset: "2026-12-04T17:30" }, tz);
  assert.deepEqual(ev.map((e) => [e.target, e.at.toISOString(), e.local]), [["day", "2026-12-04T12:07:00.000Z", "07:07"], ["night", "2026-12-04T22:30:00.000Z", "17:30"]]);
  assert.equal(villageFor(new Date("2026-12-04T10:00:00Z"), ev), "night"); // 05:00
  assert.equal(villageFor(new Date("2026-12-04T12:07:00Z"), ev), "day"); // sunrise
  assert.equal(villageFor(new Date("2026-12-04T22:29:59Z"), ev), "day");
  assert.equal(villageFor(new Date("2026-12-04T22:30:00Z"), ev), "night"); // sunset
  assert.equal(villageFor(new Date(), []), null);
  assert.equal(calendarUtc(ev[0].at), "2026-12-04 12:07:00 UTC");
  assert.equal(unitName(ev[1].at, "night"), "lf-village-20261204T2230Z-night");
  // without the forecast's times: the last push's on today's date, else none
  assert.deepEqual(sunFor({ sunrise: null }, { sun: { sunrise: "2026-12-03T07:06", sunset: "2026-12-03T17:30" } }, "2026-12-04"), { sunrise: "2026-12-04T07:06", sunset: "2026-12-04T17:30", from: "the last push's times (2026-12-03)" });
  assert.equal(sunFor({ sunrise: null }, null, "2026-12-04"), null);
  assert.equal(sunFor({ sunrise: "2026-12-04T07:07", sunset: "2026-12-04T17:30" }, null, "2026-12-04").from, "the forecast");
});

test("village push at 05:00: night in media/, both versions in held/village/, the day's two switches armed on the Go; one restart", async () => {
  const w = villageWorld();
  const d = w.d();
  const r = await runProgramme({}, d, w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  assert.match(r.message, /the village by night, switches armed: day at 2026-12-02 12:05:00 UTC, night at 2026-12-02 22:31:00 UTC/);
  const m = media(w);
  for (const n of VILLAGE) assert.ok(isNight(m[n]), n);
  assert.deepEqual(JSON.parse(m["10-mountain-stay.mp4.json"]), { finished: true, repeat: 4, wide: 2 });
  const day = held(w, "village/day");
  const night = held(w, "village/night");
  assert.deepEqual(Object.keys(day).sort(), VILLAGE.flatMap((n) => [n, `${n}.json`]).sort());
  assert.deepEqual(Object.keys(night).sort(), Object.keys(day).sort());
  for (const n of VILLAGE) {
    assert.ok(isDay(day[n]));
    assert.equal(night[n], m[n]);
  }
  assert.deepEqual(Object.keys(held(w, "show-next")).filter((n) => !["village"].includes(n)), []);
  assert.equal(restarts(w), 1);
  // armed with systemd-run as the user: a transient timer each, at the UTC time, the switch from `/`
  const runs = w.bin.calls().filter((c) => c.startsWith("systemd-run"));
  assert.equal(runs.length, 2);
  assert.match(runs[0], new RegExp(`^systemd-run --user --quiet --collect --unit=lf-village-20261202T1205Z-day --on-calendar=2026-12-02 12:05:00 UTC --timer-property=AccuracySec=1s --timer-property=RemainAfterElapse=no -p WorkingDirectory=/ /bin/bash ${w.cfg.go.run}/switch.sh day lf-village-20261202T1205Z-day$`));
  assert.match(runs[1], /--unit=lf-village-20261202T2231Z-night --on-calendar=2026-12-02 22:31:00 UTC .*\/switch\.sh night lf-village-20261202T2231Z-night$/);
  assert.deepEqual(w.bin.timers(), ["lf-village-20261202T1205Z-day.timer", "lf-village-20261202T2231Z-night.timer"]);
  assert.ok(existsSync(join(w.cfg.go.run, "switch.sh")));
  assert.equal(readFileSync(join(w.cfg.go.run, "plan"), "utf8"), `${Date.parse("2026-12-02T12:05:00Z") / 1000} day\n${Date.parse("2026-12-02T22:31:00Z") / 1000} night\n`);
  assert.match(w.log(), /\[arm\] ALREADY night/);
  // the record: the village's names may hold either version's size; both versions listed
  const p = pushed(w);
  assert.equal(p.village.inMedia, "night");
  assert.deepEqual(p.village.names, VILLAGE);
  assert.equal(p.village.versions.day.length, 6);
  assert.deepEqual(p.village.armed.map((a) => a.target), ["day", "night"]);
  const arrive = p.files.find((f) => f.name === "09-mountain-arrive.mp4");
  assert.deepEqual(arrive.alt, [day["09-mountain-arrive.mp4"].length]);
  assert.equal(p.files.length, 22);
  // the night version went over Wi-Fi once (for media/), and was copied on the Go into held/village/night/
  assert.ok(!d.transport.copies.some((c) => c.includes("/village/night/")));
  assert.equal(d.transport.copies.filter((c) => c.includes("/village/day/")).length, 3); // the day clips; its sidecars equal the night's
});

test("the switch at sunrise and at sunset: the three clips change places, sidecars first, one restart each; safe to run twice", async () => {
  const w = villageWorld();
  await runProgramme({}, w.d(), w.cfg);
  const day = held(w, "village/day");
  let r = w.sw("day", "lf-test");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /SWITCHED to day: 09-mountain-arrive\.mp4 10-mountain-stay\.mp4 11-mountain-leave\.mp4/);
  let m = media(w);
  for (const n of VILLAGE) assert.equal(m[n], day[n]);
  assert.equal(restarts(w), 2);
  assert.ok(!existsSync(join(w.cfg.go.run, "restart-owed")));
  assert.ok(!existsSync(join(w.goData, "held", "village", ".in")));
  // held/village keeps both versions whole
  assert.deepEqual(held(w, "village/day"), day);
  assert.equal(Object.keys(held(w, "village/night")).length, 6);
  // the rest of media/ is untouched, and the job still sees what it pushed
  assert.ok("03-temps-stay.mp4" in m);
  r = w.sw("day", "lf-again");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /ALREADY day/);
  assert.equal(restarts(w), 2);
  r = w.sw("night", "lf-sunset");
  assert.match(r.stdout, /SWITCHED to night/);
  m = media(w);
  for (const n of VILLAGE) assert.ok(isNight(m[n]));
  assert.equal(restarts(w), 3);
  assert.match(w.log(), /\[lf-test\] SWITCHED to day/);
  assert.match(w.log(), /\[lf-sunset\] RESTART-OK/);
  // "now" takes the version for the time from the day's plan (yesterday's events: night by now)
  r = w.sw("now", "by-hand");
  assert.match(r.stdout, /ALREADY night/);
});

test("a switch cut short is finished by the next run, and a restart it owed is done; media/ always holds every name", async () => {
  const w = villageWorld();
  await runProgramme({}, w.d(), w.cfg);
  // as if a switch to day was stopped after its first rename (sidecars are the same in both versions)
  const day = held(w, "village/day");
  writeFileSync(join(w.goData, "media", "09-mountain-arrive.mp4"), day["09-mountain-arrive.mp4"], "latin1");
  writeFileSync(join(w.cfg.go.run, "restart-owed"), "day lf-cut\n");
  let r = w.sw("day", "lf-again");
  assert.match(r.stdout, /SWITCHED to day: 10-mountain-stay\.mp4 11-mountain-leave\.mp4/);
  assert.equal(restarts(w), 2);
  // all in, but the restart owed (the switch was stopped before it): the next run restarts only
  writeFileSync(join(w.cfg.go.run, "restart-owed"), "day lf-cut\n");
  r = w.sw("day", "lf-owed");
  assert.match(r.stdout, /ALREADY day/);
  assert.match(r.stdout, /RESTART-OK/);
  assert.equal(restarts(w), 3);
  assert.ok(!existsSync(join(w.cfg.go.run, "restart-owed")));
});

test("the switch changes nothing unless media/ holds the village: set aside, the cat show, a foreign file, no versions on the Go", async () => {
  const w = villageWorld();
  await runProgramme({}, w.d(), w.cfg);
  const before = media(w);
  // a foreign file under a village name
  writeFileSync(join(w.goData, "media", "10-mountain-stay.mp4"), "someone else's clip");
  let r = w.sw("day", "lf-x");
  assert.match(r.stdout, /SKIP: media\/10-mountain-stay\.mp4 is neither village version; nothing changed/);
  assert.equal(media(w)["09-mountain-arrive.mp4"], before["09-mountain-arrive.mp4"]);
  writeFileSync(join(w.goData, "media", "10-mountain-stay.mp4"), before["10-mountain-stay.mp4"], "latin1");
  // the programme's village set aside
  rmSync(join(w.goData, "media", "11-mountain-leave.mp4"));
  r = w.sw("day", "lf-x");
  assert.match(r.stdout, /SKIP: media\/11-mountain-leave\.mp4 or held\/village\/night\/11-mountain-leave\.mp4 is not there/);
  assert.equal(media(w)["09-mountain-arrive.mp4"], before["09-mountain-arrive.mp4"]);
  // no versions on the Go
  rmSync(join(w.goData, "held", "village"), { recursive: true });
  r = w.sw("day", "lf-x");
  assert.match(r.stdout, /SKIP: no held\/village\/day and night/);
  assert.equal(restarts(w), 1);
  r = w.sw("dusk");
  assert.equal(r.status, 2);
});

test("no player running (the menu shows): the files change, the menu is not restarted", async () => {
  const w = villageWorld({ player: false });
  await runProgramme({}, w.d(), w.cfg);
  const r = w.sw("day", "lf-x");
  assert.match(r.stdout, /SWITCHED to day/);
  assert.match(r.stdout, /NO-PLAYER: no restart/);
  assert.equal(restarts(w), 1);
  assert.ok(!existsSync(join(w.cfg.go.run, "restart-owed")));
});

test("the screen stays as it was: dark before, dark after; if the restart left it lit, the same word is put back once", async () => {
  const w = villageWorld();
  await runProgramme({}, w.d(), w.cfg);
  const sf = w.cfg.go.screenFile;
  const dp = w.cfg.go.dpms;
  writeFileSync(sf, "off\n");
  writeFileSync(dp, "Off\n");
  let r = w.sw("day", "lf-x");
  assert.match(r.stdout, /SCREEN Off \(before: Off\)/);
  assert.equal(readFileSync(sf, "utf8"), "off\n");
  // a restart that leaves the display lit (the fake's dpms does not follow the file)
  const restart = `echo restarted >> "$D/restarts.log"; echo On > ${JSON.stringify(dp)}`;
  writeFileSync(join(w.cfg.go.run, "switch.sh"), switchScript({ data: w.goData, run: w.cfg.go.run, restart, screenFile: sf, dpms: dp, settle: 0 }));
  r = w.sw("night", "lf-y");
  assert.match(r.stdout, /SCREEN-REPUT the same word \(off\): now On, before Off/);
  assert.equal(readFileSync(sf, "utf8"), "off\n");
  // screen on before: nothing to put back
  writeFileSync(sf, "on\n");
  writeFileSync(dp, "On\n");
  r = w.sw("day", "lf-z");
  assert.match(r.stdout, /SCREEN On \(before: On\)/);
});

test("the lock: a switch waits for a holder that is alive and takes over from one that has gone; the job's swap does the same", async () => {
  const w = villageWorld({ env: { LF_LOCK_WAIT: "1" } });
  await runProgramme({}, w.d(), w.cfg);
  const lock = join(w.cfg.go.run, "lock.d");
  mkdirSync(lock);
  writeFileSync(join(lock, "pid"), `${process.pid} test\n`); // alive
  let r = w.sw("day", "lf-x");
  assert.equal(r.status, 3);
  assert.match(r.stdout, /LOCK-BUSY/);
  assert.ok(isNight(media(w)["09-mountain-arrive.mp4"]));
  // the job's swap refuses while the lock is held (after its wait), and changes nothing
  w.cfg.go.lockWait = 1;
  const before = media(w);
  const s = await runProgramme({ force: true }, w.d(), w.cfg);
  assert.equal(s.outcome, "failed");
  assert.equal(s.step, "swap");
  assert.match(s.message, /the village switch's lock is held/);
  assert.deepEqual(media(w), before);
  // a holder that has gone: taken over
  writeFileSync(join(lock, "pid"), "999999 gone\n");
  r = w.sw("day", "lf-x");
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /LOCK-STALE taken over from 999999/);
  assert.match(r.stdout, /SWITCHED to day/);
  assert.ok(!existsSync(lock));
});

test("the next day's push cancels yesterday's switches before its swap and arms its own; held/village moves to held/show-prev with the programme", async () => {
  const w = villageWorld();
  await runProgramme({}, w.d(), w.cfg);
  w.sw("day", "lf-x"); // the day version is in when the next push comes
  const r = await runProgramme({}, w.d({ fetch: fakeFetch(() => forecastBodySun({ date: w.today, chance: 40, hi: 81 })) }), w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  const stops = w.bin.calls().filter((c) => c.startsWith("systemctl --user stop"));
  assert.ok(stops.includes("systemctl --user stop lf-village-20261202T1205Z-day.timer"));
  assert.ok(stops.includes("systemctl --user stop lf-village-20261202T2231Z-night.timer"));
  assert.equal(w.bin.timers().length, 2);
  assert.equal(Object.keys(held(w, "show-prev/village/day")).length, 6);
  assert.ok(isDay(held(w, "show-prev")["09-mountain-arrive.mp4"]));
  assert.ok(isNight(media(w)["09-mountain-arrive.mp4"]));
  // the same day again: nothing assembled or copied; the switches armed again, the version for now checked
  const before = w.bin.calls().length;
  const u = await runProgramme({}, w.d({ fetch: fakeFetch(() => forecastBodySun({ date: w.today, chance: 40, hi: 81 })) }), w.cfg);
  assert.equal(u.outcome, "unchanged", u.message);
  assert.deepEqual(u.village.armed.map((a) => a.target), ["day", "night"]);
  assert.ok(w.bin.calls().slice(before).some((c) => c.startsWith("systemd-run")));
  assert.equal(restarts(w), 3);
  // with the day version in media/ (after sunrise), the job still sees its push
  w.sw("day", "lf-x");
  const again = await runProgramme({}, w.d({ fetch: fakeFetch(() => forecastBodySun({ date: w.today, chance: 40, hi: 81 })) }), w.cfg);
  assert.equal(again.outcome, "unchanged", again.message);
  // held/village gone: not what was pushed, so pushed again
  rmSync(join(w.goData, "held", "village", "day", "10-mountain-stay.mp4"));
  const re = await runProgramme({}, w.d({ fetch: fakeFetch(() => forecastBodySun({ date: w.today, chance: 40, hi: 81 })) }), w.cfg);
  assert.equal(re.outcome, "pushed", re.message);
});

test("a push in the afternoon puts the day version in and arms only the sunset; after sunset, nothing is armed and the night goes in", async () => {
  const w = villageWorld();
  let c = Date.parse("2026-12-02T17:00:00Z"); // noon in New York
  w.now = () => new Date((c += 1000));
  w.bin.setNow(new Date(c));
  const r = await runProgramme({}, w.d(), w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  assert.match(r.message, /the village by day, switches armed: night at 2026-12-02 22:31:00 UTC/);
  assert.ok(isDay(media(w)["10-mountain-stay.mp4"]));
  assert.deepEqual(w.bin.timers(), ["lf-village-20261202T2231Z-night.timer"]);
  assert.match(w.log(), /\[arm\] ALREADY day/);
  c = Date.parse("2026-12-02T23:30:00Z"); // 18:30 in New York
  w.bin.setNow(new Date(c));
  const n = await runProgramme({ force: true }, w.d(), w.cfg);
  assert.equal(n.outcome, "pushed", n.message);
  assert.match(n.message, /the village by night, nothing to arm today/);
  assert.ok(isNight(media(w)["10-mountain-stay.mp4"]));
  assert.deepEqual(w.bin.timers(), []);
});

test("a day the job cannot push (the assembler fails, no forecast): the Go keeps its programme and its village still switches today", async () => {
  const w = villageWorld();
  await runProgramme({}, w.d(), w.cfg);
  const before = w.bin.calls().filter((c) => c.startsWith("systemd-run")).length;
  // the next day at 05:00, the assembler fails: armed with the forecast's times
  w.today = "2026-12-03";
  let c = Date.parse("2026-12-03T10:00:00Z");
  w.now = () => new Date((c += 1000));
  w.bin.setNow(new Date(c));
  const sun = fakeFetch(() => forecastBodySun({ date: "2026-12-03", chance: 40, sunrise: "07:06", sunset: "17:31" }));
  const r = await runProgramme({}, w.d({ fetch: sun, assemble: fakeAssemble({ versions: true, fail: 1 }) }), w.cfg);
  assert.equal(r.outcome, "failed");
  assert.equal(r.step, "assemble");
  assert.deepEqual(w.bin.timers(), ["lf-village-20261203T1206Z-day.timer", "lf-village-20261203T2231Z-night.timer"]);
  assert.deepEqual(r.village.armed.map((a) => a.target), ["day", "night"]);
  assert.match(readFileSync(join(w.tmp, r.log), "utf8"), /the village of the programme the Go keeps: switches for today \(the forecast\)/);
  // no forecast at all: the last push's times on today's date
  const r2 = await runProgramme({}, w.d({ fetch: async () => { throw new Error("offline"); } }), w.cfg);
  assert.equal(r2.outcome, "failed");
  assert.equal(r2.step, "fetch");
  assert.match(readFileSync(join(w.tmp, r2.log), "utf8"), /switches for today \(the last push's times \(2026-12-02\)\)/);
  assert.deepEqual(w.bin.timers(), ["lf-village-20261203T1205Z-day.timer", "lf-village-20261203T2231Z-night.timer"]);
  assert.ok(w.bin.calls().filter((x) => x.startsWith("systemd-run")).length > before);
  // a busy day (another run holds the job's lock) arms nothing
  const n = w.bin.calls().length;
  mkdirSync(join(w.cfg.paths.state), { recursive: true });
  const lockRun = await runProgramme({}, w.d({ processes: () => [{ pid: 1, command: "node loops/make-loop.mjs" }] }), w.cfg);
  assert.equal(lockRun.outcome, "busy");
  assert.equal(w.bin.calls().length, n);
});

test("no user manager on the Go: the push goes on, nothing is armed, the log says so", async () => {
  const w = villageWorld({ manager: "offline" });
  const r = await runProgramme({}, w.d(), w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  assert.deepEqual(w.bin.timers(), []);
  assert.match(readFileSync(join(w.tmp, r.log), "utf8"), /NO-USER-MANAGER \(offline\): nothing armed/);
  assert.equal(r.village.noManager.startsWith("NO-USER-MANAGER"), true);
});

test("a village without its day version plays night all day: nothing staged in held/village, nothing armed, the note recorded", async () => {
  const w = villageWorld();
  const r = await runProgramme({}, w.d({ assemble: fakeAssemble({ versions: true, missing: ["mountain-day"] }) }), w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  assert.ok(r.leftOut.some((n) => /the day version is left out/.test(n)));
  assert.ok(!existsSync(join(w.goData, "held", "village")));
  assert.deepEqual(w.bin.calls().filter((x) => x.startsWith("systemd-run")), []);
  assert.equal(pushed(w).village, null);
});

test("a fault in a village version stops the run at the manifest; the Go untouched", async () => {
  for (const badVersion of ["md5", "names"]) {
    const w = villageWorld();
    const before = media(w);
    const r = await runProgramme({}, w.d({ assemble: fakeAssemble({ versions: true, badVersion }) }), w.cfg);
    assert.equal(r.outcome, "failed", badVersion);
    assert.equal(r.step, "manifest");
    assert.deepEqual(media(w), before);
    assert.deepEqual(w.bin.calls(), []);
  }
});

test("--dry-run names the village's version for now and the timers a real run would arm", async () => {
  const w = villageWorld();
  const d = w.d({ transport: { describe: "forbidden", run: async () => assert.fail("contacted"), copy: async () => assert.fail("contacted") } });
  const r = await runProgramme({ dryRun: true }, d, w.cfg);
  assert.equal(r.outcome, "dry-run", r.message);
  const log = readFileSync(join(w.tmp, r.log), "utf8");
  assert.match(log, /the village: night now; day from sunrise 07:05, night from sunset 17:31 \(the forecast\)/);
  assert.match(log, /5\. the village: both versions to .*held\/village\/day\/ and night\/, the night version in media\/; then arm on the Go \(as lkg, in .*go-run, gone at a restart of the Go\): lf-village-20261202T1205Z-day \(day at 07:05 local, 12:05 UTC\), lf-village-20261202T2231Z-night \(night at 17:31 local, 22:31 UTC\)/);
});

test("the cat show after a programme with the village: the whole programme and held/village go to held/show-prev, the switches are cancelled", async () => {
  const w = villageWorld();
  await runProgramme({}, w.d(), w.cfg);
  w.cfg.mode = "cat";
  const r = await runDaily({}, { ...deps(w), transport: countingTransport(withPath(localTransport(), w.bin.dir)) }, w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  assert.ok(!existsSync(join(w.goData, "held", "village")));
  assert.equal(Object.keys(held(w, "show-prev/village/night")).length, 6);
  assert.ok(".made-by-daily" in held(w, "show-prev"));
  assert.deepEqual(w.bin.timers(), []);
  assert.ok(!existsSync(join(w.cfg.go.run, "plan")));
  // a switch that fires anyway changes nothing
  const s = w.sw("day", "lf-late");
  assert.match(s.stdout, /SKIP: no held\/village/);
});

test("village scripts: valid bash; the only sudo is the menu restart; nothing under the data partition is kept open; no rm -rf", () => {
  const ev = sunEvents({ sunrise: "2026-12-04T07:07", sunset: "2026-12-04T17:30" }, "America/New_York");
  const scripts = [
    armScript({ data: GO.data, run: GO.run, restart: GO.restart, events: ev, now: new Date("2026-12-04T10:00:00Z") }),
    switchScript({ data: GO.data, run: GO.run, restart: GO.restart }),
    swapScript({ data: GO.data, files: [{ rel: "01-a.mp4", bytes: 1 }, { rel: "village/day/09-m-arrive.mp4", bytes: 2 }], prevIsDaily: true, stamp: "20261205-050000", restart: GO.restart, run: GO.run }),
  ];
  for (const s of scripts) {
    execFileSync("/bin/bash", ["-n"], { input: s });
    assert.ok(!/root-ro|reboot|poweroff|rm -rf|rm -r |systemctl (--user )?(enable|disable|daemon-reload|link)/.test(s));
    const sudo = s.match(/sudo[^\n;]*/g) ?? [];
    assert.ok(sudo.every((x) => x === "sudo -n systemctl restart lkg-menu.service"), sudo.join("; "));
    assert.ok(!/\/etc\/|\.config\/systemd|install /.test(s), "nothing installed");
  }
  const sw = scripts[1];
  assert.match(sw, /\ncd \/ \|\| exit 1\n/);
  assert.match(sw, /trap '' HUP PIPE INT TERM QUIT/);
  assert.match(scripts[0], /-p WorkingDirectory=\/ \/bin\/bash "\$R\/switch\.sh"/);
  assert.match(scripts[0], /R='\/run\/user\/1000\/lf-village'/);
  assert.match(villageLockLines(GO.run), /lf-village-\.\*\[\.\]timer/);
  assert.throws(() => villageLockLines("relative/path"), /bad run folder/);
  assert.throws(() => armScript({ data: GO.data, run: GO.run, restart: GO.restart, events: [{ at: new Date(), target: "dusk" }], now: new Date() }), /bad event/);
  void matchesProgramme;
  void readdirSync;
});
