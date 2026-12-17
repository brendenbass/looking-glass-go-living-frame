// Whole runs of the daily job with a fake forecast, a fake render and a folder standing in for the Go.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { runDaily, exitCode } from "../lib/job.mjs";
import { takeLock, loopMakersRunning } from "../lib/util.mjs";
import { makeWorld, deps, fakeFetch, fakeRender, forecastBody, countingTransport, forbiddenTransport, listing, readJsonFile } from "./helpers.mjs";

const media = (w) => listing(join(w.goData, "media"));
const held = (w, d) => listing(join(w.goData, "held", d));
const restarts = (w) => (existsSync(join(w.goData, "restarts.log")) ? readFileSync(join(w.goData, "restarts.log"), "utf8").split("\n").filter(Boolean).length : 0);
const day = (w, o) => fakeFetch(() => forecastBody({ date: w.today, ...o }));

test("first run: renders, copies and swaps; the hand-made show goes to held/show-prev; all logged", async () => {
  const w = makeWorld();
  const d = deps(w);
  const r = await runDaily({}, d, w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  assert.equal(exitCode(r.outcome), 0);
  assert.deepEqual(r.show, { hi: 76, lo: 52, wx: "clear" });
  assert.equal(d.render.calls.length, 1);
  assert.equal(d.render.calls[0][d.render.calls[0].indexOf("--page") + 1], "hi=76&lo=52&wx=clear");
  const m = media(w);
  assert.match(m["03-digits-on.mp4"], /hi=76&lo=52&wx=clear/);
  assert.equal(m["07-other-clip.mp4"], "not part of the show");
  assert.equal(JSON.parse(m["04-weather.mp4.json"]).wide, 2);
  const prev = held(w, "show-prev");
  assert.match(prev["03-digits-on.mp4"], /hand-made/);
  assert.ok(!(".made-by-daily" in prev));
  assert.deepEqual(held(w, "show-next"), {});
  assert.equal(restarts(w), 1);
  assert.equal(d.transport.copies.length, 12);
  assert.ok(d.transport.copies.every((p) => /\/held\/show-next\/\.0[1-6]-[a-z-]+\.mp4(\.json)?\.part$/.test(p)));
  const pushed = readJsonFile(join(w.cfg.paths.state, "last-pushed.json"));
  assert.equal(pushed.hi, 76);
  assert.equal(pushed.files.length, 12);
  assert.equal(pushed.restarted, true);
  assert.equal(readJsonFile(join(w.cfg.paths.state, "last-run.json")).outcome, "pushed");
  assert.equal(readJsonFile(join(w.cfg.paths.state, "today.json")).decision.wx, "clear");
  assert.ok(!existsSync(join(w.cfg.paths.state, "lock")));
  const log = readFileSync(join(w.tmp, r.log), "utf8");
  assert.match(log, /forecast for New York, New York/);
  assert.match(log, /md5 of all 12 files matched/);
  assert.match(log, /==== pushed at step swap/);
});

test("same numbers, same show on the Go: nothing rendered or copied", async () => {
  const w = makeWorld();
  await runDaily({}, deps(w), w.cfg);
  const d = deps(w);
  const r = await runDaily({}, d, w.cfg);
  assert.equal(r.outcome, "unchanged", r.message);
  assert.equal(d.render.calls.length, 0);
  assert.equal(d.transport.copies.length, 0);
  assert.equal(d.transport.runs, 1); // the one cheap check
  assert.equal(restarts(w), 1);
  // --force pushes anyway
  const f = deps(w);
  assert.equal((await runDaily({ force: true }, f, w.cfg)).outcome, "pushed");
  assert.equal(f.render.calls.length, 1);
});

test("new numbers each day: held/show-prev keeps one day back; the hand-made show is set aside, not deleted", async () => {
  const w = makeWorld();
  await runDaily({}, deps(w), w.cfg); // 76/52 clear
  assert.equal((await runDaily({}, deps(w, { fetch: day(w, { hi: 80, lo: 60, code: 63, chance: 80 }) }), w.cfg)).outcome, "pushed");
  assert.match(media(w)["03-digits-on.mp4"], /hi=80&lo=60&wx=rain/); // rain enabled 3 Dec (H.265)
  assert.match(held(w, "show-prev")["03-digits-on.mp4"], /hi=76/);
  assert.ok(".made-by-daily" in held(w, "show-prev"));
  const kept = readdirSync(join(w.goData, "held")).filter((n) => n.startsWith("show-kept-"));
  assert.equal(kept.length, 1);
  assert.match(held(w, kept[0])["03-digits-on.mp4"], /hand-made/);
  // third day: the first daily show (in held/show-prev) is deleted
  assert.equal((await runDaily({}, deps(w, { fetch: day(w, { hi: 70, lo: 55, code: 0 }) }), w.cfg)).outcome, "pushed");
  assert.match(held(w, "show-prev")["03-digits-on.mp4"], /hi=80/);
  assert.equal(readdirSync(join(w.goData, "held")).filter((n) => n.startsWith("show-kept-")).length, 1);
});

test("someone else's show on the Go with the same numbers: rendered and pushed again", async () => {
  const w = makeWorld();
  await runDaily({}, deps(w), w.cfg);
  writeFileSync(join(w.goData, "media", "03-digits-on.mp4"), media(w)["03-digits-on.mp4"].replace("76", "77"));
  const d = deps(w);
  const r = await runDaily({}, d, w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  assert.equal(d.render.calls.length, 1);
  assert.ok(!(".made-by-daily" in held(w, "show-prev")));
});

test("busy: a loop maker is running, so nothing is fetched or rendered", async () => {
  const w = makeWorld();
  const d = deps(w, { processes: () => [{ pid: 4242, command: "node loops/make-loop.mjs --name weather-partly --views 66" }] });
  const r = await runDaily({}, d, w.cfg);
  assert.equal(r.outcome, "busy");
  assert.match(r.message, /pid 4242/);
  assert.equal(exitCode(r.outcome), 1);
  assert.equal(d.fetch.calls.length, 0);
  assert.equal(d.render.calls.length, 0);
  assert.ok(!existsSync(join(w.cfg.paths.state, "lock")));
  assert.equal(readJsonFile(join(w.cfg.paths.state, "last-run.json")).outcome, "busy");
  assert.deepEqual(loopMakersRunning([{ pid: process.pid, command: "make-loop.mjs" }, { pid: 1, command: "node run.mjs" }]), []);
});

test("busy: another daily run holds the lock; a stale lock is taken over", async () => {
  const w = makeWorld();
  mkdirSync(w.cfg.paths.state, { recursive: true });
  writeFileSync(join(w.cfg.paths.state, "lock"), JSON.stringify({ pid: process.ppid, since: "earlier" }));
  const r = await runDaily({}, deps(w), w.cfg);
  assert.equal(r.outcome, "busy");
  assert.match(r.message, /holds the lock/);
  assert.ok(existsSync(join(w.cfg.paths.state, "lock")), "someone else's lock is left alone");
  writeFileSync(join(w.cfg.paths.state, "lock"), JSON.stringify({ pid: 999_999_9, since: "a dead run" }));
  assert.equal((await runDaily({}, deps(w), w.cfg)).outcome, "pushed");
  const l = takeLock(join(w.tmp, "l2"), { stamp: "x", isAlive: () => true });
  assert.equal(l.ok, true);
  assert.equal(takeLock(join(w.tmp, "l2"), { stamp: "y", isAlive: () => true }).ok, false);
  l.release();
  assert.ok(!existsSync(join(w.tmp, "l2")));
});

test("render fails: the Go keeps its show; the next run tries again", async () => {
  const w = makeWorld();
  const before = media(w);
  const d = deps(w, { render: fakeRender(w.cfg, { fail: true }) });
  const r = await runDaily({}, d, w.cfg);
  assert.equal(r.outcome, "failed");
  assert.equal(r.step, "render");
  assert.match(r.message, /exit code 1.*the Go keeps the show it had/);
  assert.deepEqual(media(w), before);
  assert.equal(d.transport.copies.length, 0);
  assert.ok(!existsSync(join(w.cfg.paths.state, "last-pushed.json")));
  assert.equal((await runDaily({}, deps(w), w.cfg)).outcome, "pushed");
});

test("manifest wrong: nothing is copied", async () => {
  const w = makeWorld();
  const before = media(w);
  const d = deps(w, { render: fakeRender(w.cfg, { corrupt: "md5" }) });
  const r = await runDaily({}, d, w.cfg);
  assert.equal(r.outcome, "failed");
  assert.equal(r.step, "manifest");
  assert.equal(d.transport.copies.length, 0);
  assert.deepEqual(media(w), before);
});

test("not enough space on the Go: nothing is copied", async () => {
  const w = makeWorld();
  w.cfg.limits.freeMarginBytes = 1e18;
  const before = media(w);
  const d = deps(w);
  const r = await runDaily({}, d, w.cfg);
  assert.equal(r.outcome, "failed");
  assert.equal(r.step, "space");
  assert.match(r.message, /not enough free space/);
  assert.equal(d.transport.copies.length, 0);
  assert.deepEqual(media(w), before);
});

test("a copy arrives damaged: md5 catches it, media/ untouched; the next run clears the leftovers", async () => {
  const w = makeWorld();
  const before = media(w);
  const d = deps(w, { transport: countingTransport(undefined, { corruptCopyOf: "02-wake.mp4" }) });
  const r = await runDaily({}, d, w.cfg);
  assert.equal(r.outcome, "failed");
  assert.equal(r.step, "verify");
  assert.match(r.message, /md5 mismatch.*02-wake\.mp4/);
  assert.deepEqual(media(w), before);
  assert.ok(".02-wake.mp4.part" in held(w, "show-next"));
  assert.equal((await runDaily({}, deps(w), w.cfg)).outcome, "pushed");
  assert.deepEqual(held(w, "show-next"), {});
});

test("the Go does not answer: tried three times, nothing rendered", async () => {
  const w = makeWorld();
  const d = deps(w, { transport: countingTransport(undefined, { downRuns: 99 }) });
  const r = await runDaily({}, d, w.cfg);
  assert.equal(r.outcome, "failed");
  assert.equal(r.step, "check");
  assert.match(r.message, /the Go did not answer.*Operation timed out/);
  assert.equal(d.transport.runs, 3);
  assert.equal(d.render.calls.length, 0);
  // it answers on the second try: fine
  const ok = deps(w, { transport: countingTransport(undefined, { downRuns: 1 }) });
  assert.equal((await runDaily({}, ok, w.cfg)).outcome, "pushed");
});

test("the menu restart fails: recorded; the next run only restarts", async () => {
  const w = makeWorld({ restart: "false" });
  const r = await runDaily({}, deps(w), w.cfg);
  assert.equal(r.outcome, "failed");
  assert.equal(r.step, "restart");
  assert.match(r.message, /menu did not restart/);
  assert.match(media(w)["03-digits-on.mp4"], /hi=76/);
  assert.equal(readJsonFile(join(w.cfg.paths.state, "last-pushed.json")).restarted, false);
  w.cfg.go.restart = `echo restarted >> "$D/restarts.log"`;
  const d = deps(w);
  const again = await runDaily({}, d, w.cfg);
  assert.equal(again.outcome, "restarted", again.message);
  assert.equal(d.render.calls.length, 0);
  assert.equal(restarts(w), 1);
  assert.equal(readJsonFile(join(w.cfg.paths.state, "last-pushed.json")).restarted, true);
  assert.equal((await runDaily({}, deps(w), w.cfg)).outcome, "unchanged");
});

test("a number the hologram cannot show is refused; the show stays", async () => {
  const w = makeWorld();
  const before = media(w);
  const d = deps(w, { fetch: day(w, { hi: 200.4 }) });
  const r = await runDaily({}, d, w.cfg);
  assert.equal(r.outcome, "refused");
  assert.match(r.message, /high 200° is outside.*stays as it is/);
  assert.equal(d.render.calls.length, 0);
  assert.equal(d.transport.runs, 0);
  assert.deepEqual(media(w), before);
  assert.equal(readJsonFile(join(w.cfg.paths.state, "today.json")).decision.ok, false);
});

test("a snow day is shown as snow", async () => {
  const w = makeWorld();
  const d = deps(w, { fetch: day(w, { code: 71, chance: 70 }) });
  const r = await runDaily({}, d, w.cfg);
  assert.equal(r.outcome, "pushed");
  assert.equal(r.wanted, "snow");
  assert.equal(r.show.wx, "snow");
  assert.equal(readJsonFile(join(w.cfg.paths.state, "last-pushed.json")).wanted, "snow");
});

test("the forecast cannot be fetched: failed, the Go not contacted", async () => {
  const w = makeWorld();
  const d = deps(w, { fetch: day(w, {}), transport: forbiddenTransport });
  d.fetch = fakeFetch(() => forecastBody({ date: w.today }), { fail: 99 });
  const r = await runDaily({}, d, w.cfg);
  assert.equal(r.outcome, "failed");
  assert.equal(r.step, "fetch");
  assert.equal(d.fetch.calls.length, 3);
});

test("dry run: prints the plan; no render, no Go, no record", async () => {
  const w = makeWorld();
  const before = media(w);
  const d = deps(w, { transport: forbiddenTransport, processes: () => [{ pid: 77, command: "node loops/make-loop.mjs" }] });
  const r = await runDaily({ dryRun: true }, d, w.cfg);
  assert.equal(r.outcome, "dry-run", r.message);
  assert.equal(exitCode(r.outcome), 0);
  assert.equal(d.render.calls.length, 0);
  assert.equal(d.fetch.calls.length, 1);
  assert.deepEqual(media(w), before);
  assert.ok(!existsSync(join(w.cfg.paths.state, "last-run.json")));
  assert.ok(!existsSync(join(w.cfg.paths.state, "last-pushed.json")));
  assert.ok(!existsSync(join(w.cfg.paths.state, "lock")));
  const log = readFileSync(join(w.tmp, r.log), "utf8");
  assert.match(log, /DRY RUN/);
  assert.match(log, /a loop maker is running now \(pid 77\)/);
  assert.match(log, /render \(about 7 minutes, one at a time\): node loops\/make-loop\.mjs --name daily-\d{8}-\d{6} --views 66 --timeline .*show-timeline\.json --page 'hi=76&lo=52&wx=clear'/);
});

test("dry run with --check-go reads the Go only", async () => {
  const w = makeWorld();
  await runDaily({}, deps(w), w.cfg);
  const d = deps(w);
  const r = await runDaily({ dryRun: true, checkGo: true }, d, w.cfg);
  assert.equal(r.outcome, "unchanged");
  assert.equal(d.transport.runs, 1);
  assert.equal(d.transport.copies.length, 0);
});
