// The toolbox with the village by day and by night (PLAN-morning-programme.md part B, stage 2):
// status says which version is in media/ and what is armed; aside and back hold the switch's lock,
// a switch leaves a set-aside village alone, and back puts in the version for the time. The daily
// job's own switch script runs here against a folder on the Mac; nothing contacts the Go.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import * as T from "../lib/goTools.mjs";
import * as ops from "../lib/ops.mjs";
import { parseGoCli, runGo } from "../go.mjs";
import { switchScript } from "../../weather-show/daily/lib/programme-go.mjs";
import { GO } from "../../weather-show/daily/lib/config.mjs";
import { goWorld, restarts, tree, SHOW, fakeBin, withPath } from "./helpers.mjs";

const SIDECAR = `{"finished":true,"repeat":1,"wide":2}\n`;
const OTHERS = ["01-projector-up.mp4", "02-temps-in.mp4", "03-temps-stay.mp4", "04-temps-out.mp4", "05-projector-down.mp4"];
const VILLAGE = ["06-mountain-arrive.mp4", "07-mountain-stay.mp4", "08-mountain-leave.mp4"];
const body = (v, n) => (v === "day" ? `the village by day ${n}` : `night ${n}`);

/**
 * A stand-in Go with a programme whose village is in media/ by night, both versions in
 * held/village/, the switch script and the day's plan in the run folder (`plan`: which version the
 * time calls for), and a fake systemctl (one switch still pending).
 */
function villageWorld({ plan = "day" } = {}) {
  const w = goWorld();
  for (const n of SHOW) {
    rmSync(join(w.data, "media", n));
    rmSync(join(w.data, "media", `${n}.json`));
  }
  for (const n of OTHERS) {
    writeFileSync(join(w.data, "media", n), `programme ${n}`);
    writeFileSync(join(w.data, "media", `${n}.json`), SIDECAR);
  }
  for (const n of VILLAGE) {
    writeFileSync(join(w.data, "media", n), body("night", n));
    writeFileSync(join(w.data, "media", `${n}.json`), SIDECAR);
    for (const v of ["day", "night"]) {
      mkdirSync(join(w.data, "held", "village", v), { recursive: true });
      writeFileSync(join(w.data, "held", "village", v, n), body(v, n));
      writeFileSync(join(w.data, "held", "village", v, `${n}.json`), SIDECAR);
    }
  }
  const run = join(w.tmp, "run");
  mkdirSync(run, { recursive: true });
  const screen = join(w.tmp, "screen");
  writeFileSync(screen, "on\n");
  writeFileSync(join(run, "switch.sh"), switchScript({ data: w.data, run, restart: w.go.restart, screenFile: screen, dpms: join(w.tmp, "dpms"), settle: 0 }));
  // the day's two moments: the version for now is `plan`
  const t = Math.floor(Date.now() / 1000);
  const [day, night] = plan === "day" ? [t - 3600, t + 36000] : [t - 7200, t - 3600];
  writeFileSync(join(run, "plan"), `${day} day\n${night} night\n`);
  writeFileSync(join(run, "armed"), "lf-village-20261205T1205Z-day day 2026-12-05 12:05:00 UTC\nlf-village-20261205T2231Z-night night 2026-12-05 22:31:00 UTC\n");
  // (no player runs here: the Mac's date has no %N for the restart lines' player timing)
  const bin = fakeBin(join(w.tmp, "bin"), {
    systemctl: `case "$*" in *list-timers*) echo "Sat 2026-12-05 22:31:00 UTC 10h - - lf-village-20261205T2231Z-night.timer lf-village-20261205T2231Z-night.service";; esac; exit 0`,
  });
  const go = { ...w.go, run, lockWait: 1 };
  const transport = withPath(w.transport, bin);
  const sw = (...args) => spawnSync("/bin/bash", [join(run, "switch.sh"), ...args], { encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  return { ...w, go, transport, run, bin, sw };
}

const inMedia = (w, n) => readFileSync(join(w.data, "media", n), "utf8");
const quietSay = () => {
  const lines = [];
  const say = (s) => lines.push(s);
  say.lines = lines;
  return say;
};

test("status: which village version is in media/, what the 05:00 job armed and what is still pending; changes nothing", async () => {
  const w = villageWorld();
  const before = tree(w.data);
  const s = await ops.status(w);
  assert.equal(s.village.day.size, 6);
  assert.equal(T.villageInMedia(s), "night");
  assert.deepEqual(s.village.timers, ["lf-village-20261205T2231Z-night.timer"]);
  assert.equal(s.village.plan.length, 2);
  const say = quietSay();
  assert.equal(await runGo(parseGoCli(["status"]), { ...w, say, record: null }), 0);
  const out = say.lines.join("\n");
  assert.match(out, /village: the night version in media\/; held\/village\/: day 3 clips, night 3 clips/);
  assert.match(out, /armed by the 05:00 job: day at 2026-12-05 12:05:00 UTC \(done or cancelled\), night at 2026-12-05 22:31:00 UTC \(pending\)/);
  assert.deepEqual(tree(w.data), before);
  // after a switch to day; then with the village set aside
  w.sw("day", "t");
  assert.equal(T.villageInMedia(await ops.status(w)), "day");
  rmSync(join(w.data, "media", "07-mountain-stay.mp4"));
  assert.equal(T.villageInMedia(await ops.status(w)), "not in media/");
  // the cat show's Go (no held/village, nothing armed): no village line
  const c = goWorld();
  const say2 = quietSay();
  await runGo(parseGoCli(["status"]), { ...c, go: { ...c.go, run: join(c.tmp, "run") }, say: say2, record: null });
  assert.ok(!say2.lines.some((l) => l.startsWith("village")));
});

test("aside and back hold the switch's lock: refused while a switch runs, nothing moved; a gone holder's lock is taken over", async () => {
  const w = villageWorld();
  const lock = join(w.run, "lock.d");
  mkdirSync(lock);
  writeFileSync(join(lock, "pid"), `${process.pid} switch day\n`);
  const before = tree(w.data);
  await assert.rejects(ops.aside({ ...w, label: "v", names: ["06-mountain-arrive.mp4"], wait: 1 }), /a village switch holds its lock/);
  assert.deepEqual(tree(w.data), before);
  assert.equal(restarts(w), 0);
  writeFileSync(join(lock, "pid"), "999999 switch day\n");
  const r = await ops.aside({ ...w, label: "v", names: ["06-mountain-arrive.mp4", "06-mountain-arrive.mp4.json"], wait: 1 });
  assert.deepEqual(r.moved, ["06-mountain-arrive.mp4", "06-mountain-arrive.mp4.json"]);
  assert.ok(!existsSync(lock), "the lock is let go at the end");
});

test("a switch leaves a set-aside village alone; back puts in the version for the time before its one restart", async () => {
  const w = villageWorld({ plan: "day" });
  const all = [...VILLAGE.flatMap((n) => [n, `${n}.json`])];
  await ops.aside({ ...w, label: "village", names: all, wait: 1 });
  assert.equal(restarts(w), 1);
  // sunrise while the village is aside: nothing changes, no restart
  const s = w.sw("day", "lf-sunrise");
  assert.match(s.stdout, /SKIP: media\/06-mountain-arrive\.mp4 or held\/village\/night\/06-mountain-arrive\.mp4 is not there/);
  assert.ok(!existsSync(join(w.data, "media", "06-mountain-arrive.mp4")));
  assert.equal(restarts(w), 1);
  // back: the night version comes back, the switch puts in the day version, then one restart
  const say = quietSay();
  assert.equal(await runGo(parseGoCli(["back", "village"]), { ...w, say, busy: () => [], wait: 1 }), 0);
  const out = say.lines.join("\n");
  assert.match(out, /village: SWITCHED to day: 06-mountain-arrive\.mp4 07-mountain-stay\.mp4 08-mountain-leave\.mp4/);
  assert.match(out, /village: NO-RESTART \(the caller restarts the menu\)/);
  for (const n of VILLAGE) assert.equal(inMedia(w, n), body("day", n));
  assert.equal(restarts(w), 2);
  assert.ok(!existsSync(join(w.run, "lock.d")));
  assert.ok(!existsSync(join(w.run, "restart-owed")));
  assert.match(readFileSync(join(w.run, "switch.log"), "utf8"), /\[back\] SWITCHED to day/);
});

test("back after sunset: the village as it was set aside if that is the version for the time; without a switch script, back as before", async () => {
  const w = villageWorld({ plan: "night" });
  await ops.aside({ ...w, label: "v", names: ["07-mountain-stay.mp4", "07-mountain-stay.mp4.json"], wait: 1 });
  const r = await ops.back({ ...w, label: "v", wait: 1 });
  assert.deepEqual(r.village, ["ALREADY night"]);
  assert.equal(inMedia(w, "07-mountain-stay.mp4"), body("night", "07-mountain-stay.mp4"));
  rmSync(join(w.run, "switch.sh"));
  await ops.aside({ ...w, label: "v", names: ["07-mountain-stay.mp4", "07-mountain-stay.mp4.json"], wait: 1 });
  const b = await ops.back({ ...w, label: "v", wait: 1 });
  assert.deepEqual(b.village, []);
  assert.equal(b.moved.length, 2);
  assert.equal(restarts(w), 4);
});

test("village scripts in the toolbox: valid bash; the lock only with a run folder; no timer is stopped or armed", () => {
  const r = GO.restart;
  for (const s of [T.statusScript({ data: GO.data, run: GO.run }), T.asideScript({ data: GO.data, label: "x", names: ["06-m.mp4"], restart: r, run: GO.run }), T.backScript({ data: GO.data, label: "x", restart: r, run: GO.run })]) {
    assert.equal(spawnSync("/bin/bash", ["-n"], { input: s }).status, 0);
    // the shared lock lines define lf_cancel; the toolbox never calls it, nor arms anything
    const body = s.replace(/lf_cancel\(\) \{[\s\S]*?\n\}/, "");
    assert.ok(!/systemd-run|lf_cancel|systemctl --user stop/.test(body), "nothing armed or cancelled");
    for (const m of s.match(/sudo[^\n;"]*/g) ?? []) assert.equal(m, "sudo -n systemctl restart lkg-menu.service");
  }
  assert.ok(!/lf_lock/.test(T.asideScript({ data: GO.data, label: "x", names: ["06-m.mp4"], restart: r })));
  assert.match(T.backScript({ data: GO.data, label: "x", restart: r, run: GO.run }), /LF_LOCK_HELD=1 bash "\$R\/switch\.sh" now back --no-restart/);
  assert.throws(() => T.asideScript({ data: GO.data, label: "x", names: ["06-m.mp4"], restart: r, run: GO.run, lockWait: -1 }), /bad lock wait/);
});
