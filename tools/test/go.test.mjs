// The Go toolbox: its scripts run by bash on the Mac against a folder standing in for the Go.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as T from "../lib/goTools.mjs";
import * as ops from "../lib/ops.mjs";
import { parseGoCli, runGo } from "../go.mjs";
import { inDailyWindow, busyReasons, takeDirLock, renderLockPath } from "../lib/guard.mjs";
import { GO } from "../../weather-show/daily/lib/config.mjs";
import { goWorld, restarts, tree, corrupting, withPath, fakeBin, md5, SHOW } from "./helpers.mjs";

const media = (w) => tree(join(w.data, "media"));
const showOf = (m) => Object.fromEntries(Object.entries(m).filter(([k]) => /^0[1-6]-/.test(k)));
const quiet = () => {};
const OK = () => [];

test("guard: the daily job's hour, its lock, a running loop maker; the render lock", () => {
  const at = (h, m) => new Date(2026, 11, 4, h, m);
  assert.equal(inDailyWindow(at(4, 44)), false);
  assert.equal(inDailyWindow(at(4, 45)), true);
  assert.equal(inDailyWindow(at(5, 44)), true);
  assert.equal(inDailyWindow(at(5, 45)), false);
  const free = { now: at(10, 0), processes: () => [], dailyLock: () => null };
  assert.deepEqual(busyReasons({ ...free, render: true }), []);
  assert.match(busyReasons({ ...free, now: at(5, 0) })[0], /daily job's hour/);
  assert.match(busyReasons({ ...free, dailyLock: () => ({ pid: 7, since: "05:00" }) })[0], /daily job is running/);
  const maker = { ...free, processes: () => [{ pid: 9, command: "node loops/make-loop.mjs --name x" }] };
  assert.deepEqual(busyReasons({ ...maker, render: false }), []);
  assert.match(busyReasons({ ...maker, render: true })[0], /loop maker is rendering \(pid 9\)/);
  const w = goWorld();
  const dir = join(w.tmp, "locks", "render.lock");
  const a = takeDirLock(dir);
  assert.equal(a.ok, true);
  assert.equal(takeDirLock(dir).ok, false);
  a.release();
  a.release();
  assert.equal(existsSync(dir), false);
  assert.equal(takeDirLock(dir).ok, true);
  assert.equal(renderLockPath({ root: "/p", env: {} }), "/p/loops/out/.render.lock");
  assert.equal(renderLockPath({ root: "/p", env: { RENDER_LOCK: "/l" } }), "/l");
  assert.equal(renderLockPath({ root: "/p", env: { RENDER_LOCK: "/l" }, flag: "/f" }), "/f");
});

test("scripts: valid bash; the only sudo is the menu restart; nothing permanent, no rm -rf", () => {
  const r = GO.restart;
  const files = [{ name: "07-a.mp4", md5: "a".repeat(32) }, { name: "07-a.mp4.json", md5: "b".repeat(32) }];
  const scripts = [
    T.statusScript({ data: GO.data }),
    T.playingScript({ seconds: 10 }),
    T.stageScript({ data: GO.data, stage: "held/put-next", needBytes: 1e6 }),
    T.putScript({ data: GO.data, stage: "held/put-next", files, toMedia: true, restart: r }),
    T.putScript({ data: GO.data, stage: "held/look-next", files: [{ name: "00-look.mp4", md5: "a".repeat(32) }], toMedia: true, restart: r, clearLook: true, open: "00-look*.mp4" }),
    T.lookClearScript({ data: GO.data, restart: r }),
    T.asideScript({ data: GO.data, label: "show", names: ["01-sleep.mp4", "01-sleep.mp4.json"], restart: r }),
    T.backScript({ data: GO.data, label: "show", restart: r }),
    T.restartScript({ data: GO.data, restart: r }),
    T.playerScript({ data: GO.data, src: "/media/root-ro/home/lkg/bin/lkg-player", restart: r }),
    T.framecheckScript({ data: GO.data, dir: "held/framecheck-1", clips: [{ name: "a.mp4", codec: "hevc" }, { name: "b.mp4", codec: "h264" }] }),
    T.unstageScript({ data: GO.data, stage: "held/framecheck-1" }),
    T.playerRunningScript,
  ];
  for (const s of scripts) {
    execFileSync("/bin/bash", ["-n"], { input: s });
    assert.ok(s.trimStart().startsWith("{") && s.trimEnd().endsWith("}"));
    for (const m of s.match(/sudo[^\n;"]*/g) ?? []) assert.equal(m, "sudo -n systemctl restart lkg-menu.service");
    assert.ok(!/root-ro[^\n]*(mount|>)|mount -o|reboot|poweroff|rm -rf|systemctl (stop|disable)/.test(s), s.slice(0, 80));
  }
  // what the tools write into media/ never names the day's show
  for (const s of scripts.slice(3, 6)) assert.ok(!/\$M\/0[1-6]/.test(s));
});

test("names from outside are refused", () => {
  assert.throws(() => T.checkMediaName("../x.mp4"), /not a media file name/);
  assert.throws(() => T.checkMediaName("a b.mp4"), /not a media file name/);
  assert.throws(() => T.checkMediaName("x.sh"), /not a media file name/);
  assert.throws(() => T.checkStage("held/../media"), /bad folder/);
  assert.throws(() => T.checkStage("media"), /bad folder/);
  assert.throws(() => T.checkLabel("A;b"), /bad label/);
  assert.throws(() => T.playerScript({ data: "/d", src: "/x; rm", restart: "true" }), /bad source/);
  assert.throws(() => T.restartLines({ restart: "true", open: "*; rm" }), /bad pattern/);
  assert.throws(() => T.playingScript({ seconds: 0 }), /bad --seconds/);
});

test("status: media with sidecars, held/, free space; changes nothing", async () => {
  const w = goWorld();
  const before = tree(w.data);
  const s = await ops.status(w);
  assert.equal(s.player, null);
  assert.equal(s.media.length, 7);
  assert.equal(s.media.find((f) => f.name === "02-wake.mp4").sidecar, `{"finished":true,"repeat":1,"wide":2}`);
  assert.deepEqual(s.held, [{ name: "lkg-player.stock", dir: false, bytes: 12 }]);
  assert.ok(s.freeBytes > 0);
  assert.deepEqual(tree(w.data), before);
});

test("playing: frames drawn and decoded a second for each clip, from the interrupt counts", () => {
  const out = ["PLAYER 42 6235bd957a0da26d" + "0".repeat(48), "ITEM 0 01-sleep.mp4.json", "ITEM 1 02-wake.mp4.json", "AT 1000 0 01-sleep.mp4 100 50", "AT 5000 1 02-wake.mp4 334 168", "AT 25000 0 01-sleep.mp4 1514 758", "END 27000 1630 816", "PLAYING-OK"].join("\n");
  const p = T.parsePlaying(out);
  assert.equal(p.player.build, "0005 (H.265, the permanent build since 3 Dec)");
  assert.deepEqual(p.segments.map((s) => [s.name, s.seconds, s.drawn, s.decoded, s.whole]), [
    ["01-sleep.mp4", 4, 29.3, 29.5, false],
    ["02-wake.mp4", 20, 29.5, 29.5, true],
    ["01-sleep.mp4", 2, 29, 29, false],
  ]);
  assert.deepEqual(T.parsePlaying("NO-PLAYER\n"), { player: null, items: [], segments: [] });
});

test("put: hidden .part names, md5 on the Go, sidecars first, into media/ with one restart; the show untouched", async () => {
  const w = goWorld();
  const src = join(w.tmp, "mac");
  mkdirSync(src);
  writeFileSync(join(src, "07-test.mp4"), "clip seven");
  writeFileSync(join(src, "07-test.mp4.json"), `{"finished":true,"repeat":2,"wide":2}\n`);
  const show = showOf(media(w));
  const files = ops.withSidecars([join(src, "07-test.mp4")]);
  assert.deepEqual(files.map((f) => f.name), ["07-test.mp4", "07-test.mp4.json"]);
  const r = await ops.putFiles({ ...w, files, stage: "held/put-next", toMedia: true, wait: 1 });
  assert.equal(r.restart.restarted, true);
  assert.equal(media(w)["07-test.mp4"], "clip seven");
  assert.equal(media(w)["07-test.mp4.json"], `{"finished":true,"repeat":2,"wide":2}\n`);
  assert.deepEqual(showOf(media(w)), show);
  assert.equal(existsSync(join(w.data, "held", "put-next")), false);
  assert.equal(restarts(w), 1);
  const out = r.out.split("\n");
  assert.ok(out.indexOf("PUT 07-test.mp4.json") < out.indexOf("PUT 07-test.mp4"));
  // the same name again is refused before anything changes
  await assert.rejects(ops.putFiles({ ...w, files, stage: "held/put-next", toMedia: true, wait: 1 }), /media\/07-test\.mp4 is already there/);
  assert.equal(restarts(w), 1);
  assert.equal(media(w)["07-test.mp4"], "clip seven");
});

test("put: a damaged copy is caught by md5; media/ untouched, no restart", async () => {
  const w = goWorld();
  writeFileSync(join(w.tmp, "08-x.mp4"), "eight");
  const before = media(w);
  const t = corrupting(w.transport, "08-x.mp4");
  await assert.rejects(ops.putFiles({ ...w, transport: t, files: ops.withSidecars([join(w.tmp, "08-x.mp4")]), stage: "held/put-next", toMedia: true, wait: 1 }), /BAD-MD5 08-x\.mp4/);
  assert.deepEqual(media(w), before);
  assert.equal(restarts(w), 0);
});

test("put --to held/<x>: copied and named there, no restart", async () => {
  const w = goWorld();
  writeFileSync(join(w.tmp, "09-y.mp4"), "nine");
  const r = await ops.putFiles({ ...w, files: ops.withSidecars([join(w.tmp, "09-y.mp4")]), stage: "held/try-y", toMedia: false, wait: 1 });
  assert.equal(r.restart, null);
  assert.deepEqual(tree(join(w.data, "held", "try-y")), { "09-y.mp4": "nine" });
  assert.equal(restarts(w), 0);
});

test("aside and back: any set of files with their sidecars, one restart each; refusals change nothing", async () => {
  const w = goWorld();
  const all = media(w);
  assert.deepEqual(T.pickNames(Object.keys(all).sort(), ["00a-*"]), ["00a-globe.png", "00a-globe.png.json"]);
  assert.deepEqual(T.pickNames(["01-a.mp4", "01-a.mp4.json", "02-b.mp4"], ["0?-a.mp4"]), ["01-a.mp4", "01-a.mp4.json"]);
  const code = await runGo(parseGoCli(["aside", "--as", "show"]), { ...w, say: quiet, busy: OK, wait: 1 });
  assert.equal(code, 0);
  assert.deepEqual(Object.keys(media(w)).sort(), ["00a-globe.png", "00a-globe.png.json"]);
  assert.equal(Object.keys(tree(join(w.data, "held", "aside-show"))).length, 12);
  assert.equal(restarts(w), 1);
  await assert.rejects(ops.aside({ ...w, label: "show", names: ["00a-globe.png"], wait: 1 }), /already exists/);
  await assert.rejects(ops.aside({ ...w, label: "other", names: ["01-sleep.mp4"], wait: 1 }), /media\/01-sleep\.mp4 is not there/);
  assert.equal(restarts(w), 1);
  // a new show pushed meanwhile: back is refused, nothing moves
  writeFileSync(join(w.data, "media", "01-sleep.mp4"), "a newer show");
  await assert.rejects(ops.back({ ...w, label: "show", wait: 1 }), /media\/01-sleep\.mp4 is already there/);
  assert.equal(Object.keys(tree(join(w.data, "held", "aside-show"))).length, 12);
  execFileSync("/bin/rm", [join(w.data, "media", "01-sleep.mp4")]);
  assert.equal(await runGo(parseGoCli(["back", "show"]), { ...w, say: quiet, busy: OK, wait: 1 }), 0);
  assert.deepEqual(media(w), all);
  assert.equal(existsSync(join(w.data, "held", "aside-show")), false);
  assert.equal(restarts(w), 2);
});

test("commands that change the Go are refused in the daily job's hour; status is not", async () => {
  const w = goWorld();
  const said = [];
  const busy = () => ["inside the daily job's hour"];
  assert.equal(await runGo(parseGoCli(["aside"]), { ...w, say: (s) => said.push(s), busy, wait: 1 }), 3);
  assert.match(said[0], /Not now/);
  assert.equal(await runGo(parseGoCli(["status"]), { ...w, say: quiet, busy, wait: 1 }), 0);
  assert.equal(restarts(w), 0);
});

test("player: a build is copied, checked and put in place (memory layer), one restart; a bad copy is refused", async () => {
  const w = goWorld();
  const bin = join(w.tmp, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "lkg-player"), "old player");
  writeFileSync(join(w.tmp, "lkg-player-new"), "new player");
  const r = await ops.playerInstall({ ...w, file: join(w.tmp, "lkg-player-new"), bin, wait: 1 });
  assert.equal(readFileSync(join(bin, "lkg-player"), "utf8"), "new player");
  assert.equal(r.installed.length, 64);
  assert.equal(existsSync(join(bin, ".lkg-player.new")), false);
  assert.equal(restarts(w), 1);
  // back to a build kept in held/
  await ops.playerInstall({ ...w, src: join(w.data, "held", "lkg-player.stock"), bin, wait: 1 });
  assert.equal(readFileSync(join(bin, "lkg-player"), "utf8"), "stock player");
  assert.equal(restarts(w), 2);
  const t = corrupting(w.transport, "lkg-player.new".replace(/^/, "")); // the copy's hidden name is .lkg-player.new
  t.copy = async (l, remote, o) => {
    const x = await w.transport.copy(l, remote, o);
    writeFileSync(remote, "damaged");
    return x;
  };
  await assert.rejects(ops.playerInstall({ ...w, transport: t, file: join(w.tmp, "lkg-player-new"), bin, wait: 1 }), /md5 of the copy/);
  assert.equal(readFileSync(join(bin, "lkg-player"), "utf8"), "stock player");
  assert.equal(restarts(w), 2);
});

test("framecheck: refused without --yes-the-show-stops; the check compares the Go's frames with the Mac's", async () => {
  const w = goWorld();
  const said = [];
  writeFileSync(join(w.tmp, "a.mp4"), "x");
  assert.equal(await runGo(parseGoCli(["framecheck", join(w.tmp, "a.mp4")]), { ...w, say: (s) => said.push(s), busy: OK }), 2);
  assert.match(said.join("\n"), /needs the show STOPPED/);
  assert.match(said.at(-1), /add --yes-the-show-stops/);
  // the Go side, with a fake GStreamer: frames as the Mac decoded them, or not
  const dir = join(w.data, "held", "framecheck-1");
  mkdirSync(dir, { recursive: true });
  for (const [n, mac, go] of [["same.mp4", "h1\nh2\n", "h1\nh2\n"], ["other.mp4", "h1\nh2\n", "h1\nzz\n"]]) {
    writeFileSync(join(dir, n), "clip");
    writeFileSync(join(dir, `${n}.mac`), mac);
    writeFileSync(join(dir, `${n}.fake`), go.split("\n").filter(Boolean).map((h) => `checksum ${h}`).join("\n") + "\n");
  }
  const bin = fakeBin(join(w.tmp, "fake"), {
    "gst-launch-1.0": `for a in "$@"; do case "$a" in location=*) f=\${a#location=};; esac; done; cat "$f.fake"`,
    "gst-inspect-1.0": "exit 0",
    pgrep: "exit 1",
  });
  const script = T.framecheckScript({ data: w.data, dir: "held/framecheck-1", clips: [{ name: "same.mp4", codec: "hevc" }, { name: "other.mp4", codec: "h264" }] });
  const r = await withPath(w.transport, bin).run(script);
  assert.deepEqual(T.parseFramecheck(r.stdout).map((x) => [x.name, x.macFrames, x.goFrames, x.result]), [["same.mp4", 2, 2, "IDENTICAL"], ["other.mp4", 2, 2, "DIFFER"]]);
  // while the show plays it refuses
  const playing = fakeBin(join(w.tmp, "fake2"), { pgrep: "exit 0", "gst-launch-1.0": "exit 1" });
  const p = await withPath(w.transport, playing).run(script);
  assert.equal(p.code, 7);
  assert.match(p.stdout, /SHOW-PLAYING/);
  await ops.runScript(w.transport, T.unstageScript({ data: w.data, stage: "held/framecheck-1" }));
  assert.equal(existsSync(dir), false);
  assert.throws(() => T.decoderFor("vp9"), /no hardware decoder/);
});

test("cli: commands and their checks", () => {
  assert.equal(parseGoCli([]).help, true);
  assert.equal(parseGoCli(["playing", "--seconds", "30"]).seconds, 30);
  assert.equal(parseGoCli(["put", "a.mp4", "--to", "held/x/"]).stage, "held/x");
  assert.equal(parseGoCli(["back", "show"]).label, "show");
  assert.match(parseGoCli(["aside"]).label, /^set-\d{8}-\d{6}$/);
  assert.equal(parseGoCli(["player", "back"]).fromHeld, null);
  assert.equal(parseGoCli(["player", "back", "--from", "held/lkg-player-0003"]).fromHeld, "held/lkg-player-0003");
  for (const bad of [["bogus"], ["put"], ["back"], ["player"], ["player", "try"], ["player", "back", "--from", "/etc/x"], ["playing", "--seconds", "0"], ["put", "a.mp4", "--to", "media"], ["framecheck"]]) {
    assert.throws(() => parseGoCli(bad), bad.join(" "));
  }
  void md5;
  void SHOW;
});
