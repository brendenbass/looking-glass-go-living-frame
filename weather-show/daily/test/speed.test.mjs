// The four speed changes of Group 1 (PLAN-speed-group1.md, 3 Dec 2026), each on and off:
// the loop maker's faster encoding and clip store, the capped copy, and copying on the Go what it
// already holds. All four off is the job as it was (the older tests run that way: helpers' SPEED_OFF).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, relative } from "node:path";
import { runDaily } from "../lib/job.mjs";
import { renderArgs } from "../lib/render.mjs";
import { reuseScript, parseReuse, sshTransport, sshSettings, localTransport, goOps, COPY_SEND_BUFFER, partPath } from "../lib/go.mjs";
import { SPEED, STORE, PATHS, ROOT, GO, defaultConfig } from "../lib/config.mjs";
import { parseCli } from "../../../loops/make-loop.mjs";
import { makeWorld, deps, fakeFetch, fakeRender, forecastBody, countingTransport, listing, md5, SPEED_OFF } from "./helpers.mjs";

const ON = { ...SPEED };
const media = (w) => listing(join(w.goData, "media"));
const held = (w, d) => listing(join(w.goData, "held", d));
const day = (w, o) => fakeFetch(() => forecastBody({ date: w.today, ...o }));
const logOf = (w, r) => readFileSync(join(w.tmp, r.log), "utf8");
const sent = (t) => t.copies.map((p) => p.split("/").pop().replace(/^\./, "").replace(/\.part$/, ""));

test("speed switches: all four on by default; the store is weather-show/daily/store, 5 GB, kept out of git", () => {
  assert.deepEqual(SPEED, { fastEncode: true, clipStore: true, cappedCopy: true, reuseOnGo: true });
  assert.deepEqual(defaultConfig().speed, SPEED);
  assert.equal(relative(ROOT, STORE.dir), "weather-show/daily/store");
  assert.equal(PATHS.store, STORE.dir);
  assert.equal(STORE.maxGb, 5);
  assert.equal(defaultConfig().storeMaxGb, 5);
  assert.ok(readFileSync(join(ROOT, ".gitignore"), "utf8").split("\n").includes("weather-show/daily/store/"));
});

const base = { root: ROOT, makeLoop: PATHS.makeLoop, name: "daily-20261203-180000", timeline: PATHS.timeline, page: "hi=68&lo=52&wx=partly", out: PATHS.renders, store: PATHS.store, storeMaxGb: 5 };
const MAIN_ARGS = ["loops/make-loop.mjs", "--name", "daily-20261203-180000", "--views", "66", "--timeline", "weather-show/show-timeline.json", "--page", "hi=68&lo=52&wx=partly", "--out", "weather-show/daily/renders", "--hevc", "--no-psnr", "--no-live-status"];

test("render command: off, exactly 3 Dec's; fastEncode and clipStore each add their own options", () => {
  assert.deepEqual(renderArgs({ ...base, speed: SPEED_OFF }), MAIN_ARGS);
  assert.deepEqual(renderArgs({ ...base }), MAIN_ARGS);
  assert.deepEqual(renderArgs({ ...base, speed: { ...SPEED_OFF, fastEncode: true } }), [...MAIN_ARGS, "--seek-cut", "--x265-threads", "10,2"]);
  assert.deepEqual(renderArgs({ ...base, speed: { ...SPEED_OFF, clipStore: true } }), [...MAIN_ARGS, "--clip-store", "weather-show/daily/store", "--clip-store-max-gb", "5"]);
  assert.deepEqual(renderArgs({ ...base, speed: ON }), [...MAIN_ARGS, "--seek-cut", "--x265-threads", "10,2", "--clip-store", "weather-show/daily/store", "--clip-store-max-gb", "5"]);
  assert.throws(() => renderArgs({ ...base, store: null, speed: ON }), /needs the store's folder/);
});

test("render command: the loop maker accepts it as the job sends it (all on)", () => {
  // the job runs it from the project folder; here the relative paths are made whole
  const args = renderArgs({ ...base, speed: ON }).slice(1).map((a) => (a === "weather-show/show-timeline.json" ? PATHS.timeline : a === "weather-show/daily/store" ? STORE.dir : a));
  const o = parseCli(args);
  assert.equal(o.hevc, true);
  assert.equal(o.seekCut, true);
  assert.deepEqual(o.x265Threads, { pools: 10, frameThreads: 2 });
  assert.equal(o.clipStore, STORE.dir);
  assert.equal(o.clipStoreMaxBytes, 5e9);
  assert.equal(o.page, "hi=68&lo=52&wx=partly");
});

/** A spawn that answers from a list and records the calls; `clock` moves as told. */
function fakeSpawn(answers, clockStep = []) {
  let now = 0;
  const f = async (cmd, args, o) => {
    f.calls.push(args);
    now += clockStep.shift() ?? 1000;
    return answers.shift() ?? { code: 0, stdout: "", stderr: "", timedOut: false };
  };
  f.calls = [];
  f.clock = () => now;
  return f;
}

test("capped copy: the switch sets the send buffer; off is plain ssh, as before", async () => {
  assert.equal(sshSettings({ go: GO, speed: ON }).copySendBuffer, COPY_SEND_BUFFER);
  assert.equal(COPY_SEND_BUFFER, 262_144);
  assert.equal(sshSettings({ go: GO, speed: SPEED_OFF }).copySendBuffer, 0);
  assert.equal(sshSettings({ go: GO, speed: SPEED_OFF }).host, GO.host);
  const off = fakeSpawn([]);
  const r = await sshTransport({ ...GO, copySendBuffer: 0 }, { spawn: off, clock: off.clock }).copy("/x", "/home/lkg/data/held/show-next/.a.part");
  assert.equal(r.via, "plain");
  assert.equal(off.calls.length, 1);
  assert.ok(!off.calls[0].some((a) => /ProxyCommand/.test(a)));
  assert.equal(off.calls[0].at(-1), "cat > '/home/lkg/data/held/show-next/.a.part'");
  const on = fakeSpawn([]);
  const c = await sshTransport({ ...GO, copySendBuffer: COPY_SEND_BUFFER }, { spawn: on, clock: on.clock }).copy("/x", "/y");
  assert.equal(c.via, "capped");
  assert.equal(on.calls.length, 1);
  assert.ok(on.calls[0].includes("ProxyUseFdpass=yes"));
  assert.match(on.calls[0].find((a) => a.startsWith("ProxyCommand=")), /capped-socket\.py' %h %p 262144$/);
  // scripts never go through the helper
  await sshTransport({ ...GO, copySendBuffer: COPY_SEND_BUFFER }, { spawn: on, clock: on.clock }).run("true");
  assert.ok(!on.calls.at(-1).some((a) => /ProxyCommand/.test(a)));
});

test("capped copy falls back to plain ssh only when it could not connect", async () => {
  const fail = { code: 255, stdout: "", stderr: "capped-socket: could not connect to lkg.local port 22", timedOut: false };
  // fails at once: plain ssh copies it, and says why
  const a = fakeSpawn([fail, { code: 0, stdout: "", stderr: "", timedOut: false }], [500, 500]);
  const r = await sshTransport({ ...GO }, { spawn: a, clock: a.clock }).copy("/x", "/y");
  assert.equal(a.calls.length, 2);
  assert.ok(!a.calls[1].some((x) => /ProxyCommand/.test(x)));
  assert.equal(r.code, 0);
  assert.equal(r.via, "plain");
  assert.match(r.note, /the capped connection failed .*plain ssh copied it/);
  // failed after 25 s (cut halfway): no second try, the failure stands
  const b = fakeSpawn([fail], [25_000]);
  const s = await sshTransport({ ...GO }, { spawn: b, clock: b.clock }).copy("/x", "/y");
  assert.equal(b.calls.length, 1);
  assert.equal(s.code, 255);
  // timed out: no second try either
  const c = fakeSpawn([{ ...fail, timedOut: true }], [500]);
  assert.equal((await sshTransport({ ...GO }, { spawn: c, clock: c.clock }).copy("/x", "/y")).code, 255);
  assert.equal(c.calls.length, 1);
});

test("re-use on the Go: same size and md5 in media/ or held/show-prev/ is copied into show-next as .part; nothing else is touched", async () => {
  const w = makeWorld();
  const P = join(w.goData, "held", "show-prev");
  mkdirSync(P, { recursive: true });
  writeFileSync(join(w.goData, "media", "01-sleep.mp4"), "the same sleep");
  writeFileSync(join(P, "06-return.mp4"), "the same return");
  writeFileSync(join(P, ".made-by-daily"), "x");
  writeFileSync(join(w.goData, "media", "02-wake.mp4"), "old wake 77"); // same size, other bytes
  const before = { media: media(w), prev: held(w, "show-prev") };
  const files = [
    { name: "01-sleep.mp4", body: "the same sleep" },
    { name: "06-return.mp4", body: "the same return" },
    { name: "02-wake.mp4", body: "new wake 68" },
    { name: "03-digits-on.mp4", body: "never seen" },
    { name: "04-weather.mp4.json", body: `{"finished":true,"repeat":2,"wide":2}\n` },
  ].map((f) => ({ name: f.name, bytes: Buffer.byteLength(f.body), md5: md5(f.body) }));
  const got = await goOps(localTransport(), { data: w.goData }).reuse(files);
  assert.deepEqual(got, [
    { name: "01-sleep.mp4", from: "media/01-sleep.mp4" },
    { name: "06-return.mp4", from: "held/show-prev/06-return.mp4" },
    { name: "04-weather.mp4.json", from: "media/04-weather.mp4.json" },
  ]);
  const next = held(w, "show-next");
  assert.deepEqual(Object.keys(next).sort(), [".01-sleep.mp4.part", ".04-weather.mp4.json.part", ".06-return.mp4.part"]);
  assert.equal(next[".06-return.mp4.part"], "the same return");
  assert.deepEqual({ media: media(w), prev: held(w, "show-prev") }, before);
});

test("re-use on the Go: the script is safe to cut short, refuses odd names, and reads its answer strictly", () => {
  const s = reuseScript({ data: GO.data, files: [{ name: "01-sleep.mp4", bytes: 1, md5: "a".repeat(32) }] });
  assert.match(s, /^\{\n/);
  assert.match(s, /trap '' HUP PIPE/);
  assert.ok(!/\bmv\b|rm -rf|sudo/.test(s));
  for (const m of s.matchAll(/(?:cp|rm -f) ([^\n|;&]+)/g)) assert.match(m[1], /\$N\/\.\$1\.part|"\$f" "\$N/, m[0]);
  assert.throws(() => reuseScript({ data: "/x", files: [{ name: "../01-sleep.mp4", bytes: 1, md5: "a".repeat(32) }] }), /unexpected clip name/);
  assert.throws(() => reuseScript({ data: "/x", files: [{ name: "07-x.mp4.json", bytes: 1, md5: "a".repeat(32) }] }), /unexpected clip name/);
  assert.throws(() => reuseScript({ data: "/x", files: [{ name: "01-a.mp4", bytes: 1, md5: "nope" }] }), /bad md5/);
  assert.throws(() => reuseScript({ data: "/x", files: [{ name: "01-a.mp4", bytes: -1, md5: "a".repeat(32) }] }), /bad size/);
  execFileSync("/bin/bash", ["-n"], { input: reuseScript({ data: GO.data, files: [{ name: "01-sleep.mp4", bytes: 1, md5: "a".repeat(32) }, { name: "06-return.mp4.json", bytes: 38, md5: "b".repeat(32) }] }) });
  assert.throws(() => parseReuse("REUSED 01-a.mp4 media/01-a.mp4\n"), /did not finish/);
  assert.deepEqual(parseReuse("NOT-ON-GO 02-b.mp4\nREUSED 01-a.mp4 media/01-a.mp4\nREUSE-OK\n"), [{ name: "01-a.mp4", from: "media/01-a.mp4" }]);
});

test("job, re-use on: a new day sends only the four day clips; sleep, return and the sidecars are copied on the Go", async () => {
  const w = makeWorld({ speed: { ...SPEED_OFF, reuseOnGo: true } });
  const render = () => fakeRender(w.cfg, { sameEveryDay: ["01-sleep", "06-return"] });
  const d1 = deps(w, { render: render() });
  assert.equal((await runDaily({}, d1, w.cfg)).outcome, "pushed");
  // day 1 against the hand-made show: only the sidecars (same text) are on the Go already
  assert.deepEqual(sent(d1.transport), ["01-sleep.mp4", "02-wake.mp4", "03-digits-on.mp4", "04-weather.mp4", "05-digits-off.mp4", "06-return.mp4"]);
  const d2 = deps(w, { render: render(), fetch: day(w, { hi: 68, lo: 52, code: 2 }) });
  const r = await runDaily({}, d2, w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  assert.deepEqual(sent(d2.transport), ["02-wake.mp4", "03-digits-on.mp4", "04-weather.mp4", "05-digits-off.mp4"]);
  assert.match(media(w)["03-digits-on.mp4"], /hi=68&lo=52&wx=partly/);
  assert.equal(media(w)["06-return.mp4"], held(w, "show-prev")["06-return.mp4"]);
  assert.deepEqual(held(w, "show-next"), {});
  const log = logOf(w, r);
  assert.match(log, /on the Go: re-used 01-sleep\.mp4 from media\/01-sleep\.mp4/);
  assert.match(log, /re-used on the Go: 8 of 12 files, .* MB, in \d+ s; the other 4 go over Wi-Fi/);
  assert.match(log, /md5 of all 12 files matched/);
  // a repeat (forced): everything is on the Go already, nothing goes over Wi-Fi
  const d3 = deps(w, { render: render(), fetch: day(w, { hi: 68, lo: 52, code: 2 }) });
  assert.equal((await runDaily({ force: true }, d3, w.cfg)).outcome, "pushed");
  assert.deepEqual(sent(d3.transport), []);
  // back to day 1's numbers: the day clips come from held/show-prev
  const d4 = deps(w, { render: render() });
  const r4 = await runDaily({}, d4, w.cfg);
  assert.equal(r4.outcome, "pushed", r4.message);
  assert.deepEqual(sent(d4.transport), ["02-wake.mp4", "03-digits-on.mp4", "04-weather.mp4", "05-digits-off.mp4"]);
});

test("job, re-use on: a file damaged after the re-use is caught by the md5 check like any copy; media/ untouched", async () => {
  const w = makeWorld({ speed: { ...SPEED_OFF, reuseOnGo: true } });
  const render = () => fakeRender(w.cfg, { sameEveryDay: ["01-sleep", "06-return"] });
  await runDaily({}, deps(w, { render: render() }), w.cfg);
  const before = media(w);
  const inner = localTransport();
  const t = countingTransport({
    describe: "damaging",
    run: async (script, o) => {
      const r = await inner.run(script, o);
      if (script.includes("REUSE-OK")) writeFileSync(partPath(w.goData, "06-return.mp4"), "damaged");
      return r;
    },
    copy: inner.copy,
  });
  const r = await runDaily({}, deps(w, { render: render(), transport: t, fetch: day(w, { hi: 68, lo: 52, code: 2 }) }), w.cfg);
  assert.equal(r.outcome, "failed");
  assert.equal(r.step, "verify");
  assert.match(r.message, /md5 mismatch.*06-return\.mp4/);
  assert.deepEqual(media(w), before);
});

test("job, re-use on: if the re-use fails, every file goes over Wi-Fi and the push still happens", async () => {
  const w = makeWorld({ speed: { ...SPEED_OFF, reuseOnGo: true } });
  const inner = localTransport();
  const t = countingTransport({
    describe: "no reuse",
    run: async (script, o) => (script.includes("REUSE-OK") ? { code: 255, stdout: "", stderr: "ssh: connection reset", timedOut: false } : inner.run(script, o)),
    copy: inner.copy,
  });
  const r = await runDaily({}, deps(w, { transport: t }), w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  assert.equal(t.copies.length, 12);
  assert.match(logOf(w, r), /re-use on the Go failed .*every file goes over Wi-Fi/);
});

test("job, each switch alone: re-use off sends all 12; all on renders with the store and the fast encode", async () => {
  for (const speed of [SPEED_OFF, { ...SPEED, reuseOnGo: false }]) {
    const w = makeWorld({ speed });
    const d = deps(w);
    assert.equal((await runDaily({}, d, w.cfg)).outcome, "pushed");
    assert.equal(d.transport.copies.length, 12);
    assert.equal(d.transport.runs, 5); // state, prepare, finish, state, swap: as before
  }
  const w = makeWorld({ speed: ON });
  const d = deps(w);
  const r = await runDaily({}, d, w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  const args = d.render.calls[0];
  assert.deepEqual(args.slice(args.indexOf("--seek-cut")), ["--seek-cut", "--x265-threads", "10,2", "--clip-store", relative(w.tmp, w.cfg.paths.store), "--clip-store-max-gb", "5"]);
  assert.equal(d.transport.runs, 6); // + the re-use
  assert.equal(d.transport.copies.length, 6); // the sidecars were on the Go
  // all off: exactly the old command
  const o = makeWorld();
  const od = deps(o);
  const or = await runDaily({}, od, o.cfg);
  assert.ok(!od.render.calls[0].some((a) => /--seek-cut|--clip-store|--x265-threads/.test(a)));
  assert.ok(!logOf(o, or).includes("re-use"));
});
