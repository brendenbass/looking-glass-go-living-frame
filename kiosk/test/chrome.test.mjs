import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  COMMON_FLAGS,
  ChromeController,
  FRONT_TIMING,
  POINTER_TIMING,
  chromeArgs,
  decideChrome,
  decideFront,
  decidePointer,
  inFrontOf,
  launchUrl,
  markProfileClean,
  parkingSpots,
  profileLockPid,
} from "../lib/chrome.mjs";
import { CHROME_TIMING } from "../lib/config.mjs";

const GO = { name: "LKG-E00000", left: -1440, top: 0, width: 1440, height: 2560, scale: 1 };
const base = { now: 100_000, locked: false, goPresent: true, goMissingSince: null, running: true, launchedAt: 50_000, unlockedAt: null, lastHeartbeatAt: null, notExactSince: null, nextLaunchAt: 0 };

test("no Go: wait; Go gone for 10 s while Chrome runs: stop it", () => {
  assert.equal(decideChrome({ ...base, goPresent: false, running: false, goMissingSince: 0 }).action, "none");
  assert.equal(decideChrome({ ...base, goPresent: false, goMissingSince: base.now - 5000 }).action, "none");
  const d = decideChrome({ ...base, goPresent: false, goMissingSince: base.now - 10_000 });
  assert.equal(d.action, "stop");
  assert.match(d.reason, /not connected/);
});

test("Go present and Chrome not running: launch, unless still backing off", () => {
  assert.equal(decideChrome({ ...base, running: false }).action, "launch");
  assert.equal(decideChrome({ ...base, running: false, nextLaunchAt: base.now + 1000 }).action, "none");
});

test("no heartbeat within 45 s of launch: relaunch", () => {
  assert.equal(decideChrome({ ...base, launchedAt: base.now - 44_000 }).action, "none");
  const d = decideChrome({ ...base, launchedAt: base.now - 46_000 });
  assert.equal(d.action, "relaunch");
  assert.equal(d.kind, "no-heartbeat");
});

test("a heartbeat gap over 30 s: relaunch", () => {
  assert.equal(decideChrome({ ...base, lastHeartbeatAt: base.now - 29_000 }).action, "none");
  const d = decideChrome({ ...base, lastHeartbeatAt: base.now - 31_000 });
  assert.equal(d.action, "relaunch");
  assert.equal(d.kind, "gap");
});

test("not pixel exact for over 20 s: relaunch", () => {
  const ok = { ...base, lastHeartbeatAt: base.now - 1000 };
  assert.equal(decideChrome({ ...ok, notExactSince: base.now - 19_000 }).action, "none");
  const d = decideChrome({ ...ok, notExactSince: base.now - 21_000 });
  assert.equal(d.action, "relaunch");
  assert.equal(d.kind, "not-exact");
});

test("while the screen is locked nothing is relaunched; after unlocking the clocks restart", () => {
  const stale = { ...base, launchedAt: base.now - 200_000, lastHeartbeatAt: base.now - 120_000, notExactSince: base.now - 120_000 };
  assert.equal(decideChrome({ ...stale, locked: true }).action, "none");
  assert.equal(decideChrome({ ...stale, unlockedAt: base.now - 5000 }).action, "none");
  assert.equal(decideChrome({ ...stale, unlockedAt: base.now - 31_000 }).action, "relaunch");
});

test("a heartbeat from before this launch does not count", () => {
  const d = decideChrome({ ...base, lastHeartbeatAt: base.launchedAt - 1, launchedAt: base.now - 46_000 });
  assert.equal(d.kind, "no-heartbeat");
});

test("timings are the brief's: 45 s, 30 s, 20 s", () => {
  assert.equal(CHROME_TIMING.firstHeartbeatMs, 45_000);
  assert.equal(CHROME_TIMING.heartbeatGapMs, 30_000);
  assert.equal(CHROME_TIMING.notExactMs, 20_000);
});

test("kiosk flags: own profile, position on the Go, --kiosk and no --window-size", () => {
  const args = chromeArgs({ url: "http://localhost:5180/?kiosk=1", profileDir: "/p", go: GO });
  assert.equal(args[0], "--user-data-dir=/p");
  for (const f of COMMON_FLAGS) assert.ok(args.includes(f), f);
  assert.ok(args.includes("--window-position=-1440,0"));
  assert.ok(args.includes("--kiosk"));
  assert.ok(!args.some((a) => a.startsWith("--window-size")), "window-size breaks kiosk on macOS");
  assert.equal(args.at(-1), "http://localhost:5180/?kiosk=1");
  assert.ok(args.includes("--use-mock-keychain") && args.includes("--password-store=basic"));
});

test("fallback strategy opens the page as an app window, full screen", () => {
  const args = chromeArgs({ url: "http://x/", profileDir: "/p", go: { ...GO, left: 0 }, strategy: "app-fullscreen" });
  assert.ok(args.includes("--start-fullscreen"));
  assert.ok(args.includes("--window-position=0,0"));
  assert.equal(args.at(-1), "--app=http://x/");
});

test("headless flags give a 1440 x 2560 window", () => {
  const args = chromeArgs({ url: "http://x/", profileDir: "/p", go: { ...GO, left: 0 }, headless: true });
  assert.ok(args.includes("--headless=new"));
  assert.ok(args.includes("--screen-info={0,0 1440x2560}"));
  assert.ok(args.includes("--kiosk"));
});

test("launch link sets the token, then goes to the page", () => {
  assert.equal(launchUrl("http://localhost:5180", "/?kiosk=1", "abcDEF123_-x"), "http://localhost:5180/kiosk/launch?t=abcDEF123_-x&next=%2F%3Fkiosk%3D1");
});

test("only heartbeats with this launch's cookie count", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frame-chrome-"));
  try {
    const c = new ChromeController({ origin: "http://localhost:5180", profileDir: path.join(dir, "p"), runDir: dir, logDir: null });
    c.launchToken = "token-123456";
    c.launchedAt = 1000;
    const exact = { window: { pixelExact: true, innerWidth: 1440, innerHeight: 2560, devicePixelRatio: 1 } };
    const notExact = { window: { pixelExact: false, innerWidth: 745, innerHeight: 930, devicePixelRatio: 2 } };
    assert.equal(c.onHeartbeat(notExact, 2000, { launchToken: null }), false);
    assert.equal(c.onHeartbeat(notExact, 2000, { launchToken: "old-token-999" }), false);
    assert.equal(c.notExactSince, null);
    assert.equal(c.lastHeartbeatAt, null);
    assert.equal(c.otherHeartbeat.window.innerWidth, 745);
    assert.equal(c.onHeartbeat(exact, 3000, { launchToken: "token-123456" }), true);
    assert.equal(c.lastHeartbeatAt, 3000);
    assert.equal(c.exactSince, 3000);
    c.onHeartbeat(notExact, 4000, { launchToken: "token-123456" });
    assert.equal(c.notExactSince, 4000);
    c.onHeartbeat(exact, 5000, { launchToken: "token-123456" });
    assert.equal(c.notExactSince, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("profile is marked as cleanly closed; lock PID is read from SingletonLock", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frame-profile-"));
  try {
    assert.equal(markProfileClean(dir), false); // first run, no prefs yet
    fs.mkdirSync(path.join(dir, "Default"));
    fs.writeFileSync(path.join(dir, "Default", "Preferences"), JSON.stringify({ profile: { exit_type: "Crashed", name: "x" } }));
    assert.equal(markProfileClean(dir), true);
    const prefs = JSON.parse(fs.readFileSync(path.join(dir, "Default", "Preferences"), "utf8"));
    assert.equal(prefs.profile.exit_type, "Normal");
    assert.equal(prefs.profile.exited_cleanly, true);
    assert.equal(prefs.profile.name, "x");
    assert.equal(profileLockPid(dir), null);
    fs.symlinkSync("Some-Mac.local-4242", path.join(dir, "SingletonLock"));
    assert.equal(profileLockPid(dir), 4242);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------- keeping the kiosk in front ----------

const F = {
  now: 1_000_000,
  locked: false,
  running: true,
  goPresent: true,
  onlyScreen: false,
  inFront: true,
  launchedAt: 900_000,
  pageReported: true,
  pageExact: true,
  postLaunchDone: true,
  landedHidden: false,
  rearrangedAt: null,
  rearrangeHandled: true,
  notInFrontSince: null,
  firstActivateAt: null,
  lastActivateAt: null,
};

test("in front: lid open needs only the window showing; lid shut also needs the kiosk frontmost", () => {
  assert.equal(inFrontOf({ showing: true, kioskFrontmost: false, onlyScreen: false }), true);
  assert.equal(inFrontOf({ showing: false, kioskFrontmost: true, onlyScreen: false }), false);
  assert.equal(inFrontOf({ showing: true, kioskFrontmost: false, onlyScreen: true }), false);
  assert.equal(inFrontOf({ showing: true, kioskFrontmost: true, onlyScreen: true }), true);
  assert.equal(inFrontOf({ showing: null, kioskFrontmost: null, onlyScreen: false }), true, "unknown is not acted on");
});

test("lid open: no focus-taking on a timer, even when the Go shows something else", () => {
  for (const extra of [{}, { inFront: false, notInFrontSince: F.now - 60_000 }, { inFront: false, notInFrontSince: F.now - 60_000, lastActivateAt: F.now - 600_000 }]) {
    const d = decideFront({ ...F, ...extra });
    assert.equal(d.action, "none", JSON.stringify(extra));
  }
});

test("lid shut and not in front: wait 3 s, activate at most every 5 s, relaunch 10 s after the first try", () => {
  const shut = { ...F, onlyScreen: true, inFront: false };
  assert.equal(decideFront({ ...shut, notInFrontSince: F.now - 2_000 }).action, "none");
  const a = decideFront({ ...shut, notInFrontSince: F.now - 3_500 });
  assert.equal(a.action, "activate");
  assert.equal(a.kind, "only-screen");
  assert.equal(a.giveBack, false, "never give focus away with the lid shut");
  assert.equal(decideFront({ ...shut, notInFrontSince: F.now - 6_000, firstActivateAt: F.now - 4_000, lastActivateAt: F.now - 4_000 }).action, "none");
  assert.equal(decideFront({ ...shut, notInFrontSince: F.now - 9_000, firstActivateAt: F.now - 6_000, lastActivateAt: F.now - 5_000 }).action, "activate");
  const r = decideFront({ ...shut, notInFrontSince: F.now - 14_000, firstActivateAt: F.now - 10_500, lastActivateAt: F.now - 500 });
  assert.equal(r.action, "relaunch");
  assert.equal(r.kind, "not-in-front");
  assert.equal(decideFront({ ...shut, inFront: true }).action, "none");
});

test("locked screen, no Chrome or no Go: nothing", () => {
  const bad = { ...F, onlyScreen: true, inFront: false, notInFrontSince: F.now - 60_000, firstActivateAt: F.now - 60_000, rearrangedAt: F.now - 10_000, rearrangeHandled: false };
  assert.equal(decideFront({ ...bad, locked: true }).action, "none");
  assert.equal(decideFront({ ...bad, running: false }).action, "none");
  assert.equal(decideFront({ ...bad, goPresent: false }).action, "none");
});

test("a rearrangement waits 2 s for the screens to settle, then acts once", () => {
  const re = { ...F, rearrangedAt: F.now - 1_500, rearrangeHandled: false, inFront: false };
  assert.equal(decideFront(re).kind, "settling");
  const lidOpen = decideFront({ ...re, rearrangedAt: F.now - 2_100 });
  assert.equal(lidOpen.action, "activate");
  assert.equal(lidOpen.kind, "rearranged");
  assert.equal(lidOpen.giveBack, true, "lid open: focus goes back to the owner's app");
  const lidShut = decideFront({ ...re, rearrangedAt: F.now - 2_100, onlyScreen: true });
  assert.equal(lidShut.action, "activate");
  assert.equal(lidShut.giveBack, false);
  const fine = decideFront({ ...re, rearrangedAt: F.now - 2_100, inFront: true });
  assert.equal(fine.action, "handled");
  // Handled: no more focus-taking with the lid open.
  assert.equal(decideFront({ ...re, rearrangedAt: F.now - 2_100, rearrangeHandled: true }).action, "none");
});

test("after a launch: activate once if the window is not in front; otherwise give focus back once it is exact", () => {
  const launched = { ...F, postLaunchDone: false, launchedAt: F.now - 3_000 };
  const hidden = decideFront({ ...launched, inFront: false, pageExact: false });
  assert.equal(hidden.action, "activate");
  assert.equal(hidden.kind, "launched");
  assert.equal(hidden.giveBack, true);
  assert.equal(decideFront({ ...launched, pageExact: false }).action, "none", "still settling into full screen");
  const ok = decideFront(launched);
  assert.equal(ok.action, "handled");
  assert.equal(ok.giveBack, true);
  assert.equal(decideFront({ ...launched, onlyScreen: true }).giveBack, false);
  assert.equal(decideFront({ ...launched, pageExact: false, launchedAt: F.now - FRONT_TIMING.postLaunchSettleMs - 1 }).action, "handled");
  assert.equal(decideFront({ ...launched, pageReported: false }).action, "none", "waits for the page to report in");
});

test("a new window that did not go full screen is relaunched after 8 s (activated first if hidden)", () => {
  // Measured: launched while another app's full-screen Space showed on the Go.
  const plain = { ...F, postLaunchDone: false, windowFullScreen: false, pageExact: false, launchedAt: F.now - 5_000 };
  assert.equal(decideFront(plain).action, "none", "too early");
  const hidden = decideFront({ ...plain, inFront: false });
  assert.equal(hidden.action, "activate", "hidden: bring the Go to it first");
  const r = decideFront({ ...plain, launchedAt: F.now - 9_000 });
  assert.equal(r.action, "relaunch");
  assert.equal(r.kind, "opened-not-full-screen");
  assert.equal(decideFront({ ...plain, postLaunchDone: true, launchedAt: F.now - 9_000, lastActivateAt: F.now - 1_000 }).action, "none", "not right after activating");
  assert.equal(decideFront({ ...plain, postLaunchDone: true, launchedAt: F.now - 9_000, lastActivateAt: F.now - 4_000 }).action, "relaunch");
  assert.equal(decideFront({ ...plain, launchedAt: F.now - 120_000, postLaunchDone: true }).action, "none", "long after launch the 20 s pixel rule applies instead");
  assert.equal(decideFront({ ...plain, windowFullScreen: true, pageExact: true }).action, "handled");
});

test("status says whether the kiosk is in front", async () => {
  const { statusLines } = await import("../lib/status.mjs");
  const base = {
    running: true, pid: 1, startedAt: Date.now(), uptimeMs: 1000, options: {}, web: {}, services: [], camera: { fileExists: false },
    chrome: { enabled: true, mode: "window", pid: 77, go: { name: "LKG-E00000", width: 1440, height: 2560, left: 0, top: 0 }, heartbeat: { lastAgoMs: 1000, pixelExact: true }, relaunches: 0 },
    power: { source: "ac", percent: 100 }, problems: [],
  };
  const line = (front) => statusLines({ ...base, chrome: { ...base.chrome, front } }).find((l) => l.includes("Chrome on the Go"));
  assert.match(line({ inFront: true, showingOnGo: true }), /pixel exact, in front\./);
  assert.match(line({ inFront: false, showingOnGo: false, notInFrontForMs: 12_000 }), /NOT in front \(the Go is showing something else for 12 s\)/);
  assert.match(line({ inFront: false, showingOnGo: true, frontmost: { name: "Messages" } }), /NOT in front \(Messages is in front\)/);
  assert.doesNotMatch(line(null), /in front/);
});

// ---------- hiding the pointer with the lid shut ----------

const SHUT_GO = { name: "LKG-E00000", id: 2, left: 0, top: 0, width: 1440, height: 2560, scale: 1 };
const P = {
  now: 2_000_000,
  locked: false,
  running: true,
  go: SHUT_GO,
  onlyScreen: true,
  inFront: true,
  pointer: { x: 720, y: 1280 },
  cursorHidden: false,
  lastMoveAt: null,
  tries: 0,
};

test("parking places: the Go's right edge, 160 and 200 points above the bottom", () => {
  assert.deepEqual(parkingSpots(SHUT_GO), [{ x: 1439, y: 2400 }, { x: 1439, y: 2360 }]);
  // Lid open, Go to the left of the laptop: same places in global coordinates.
  assert.deepEqual(parkingSpots({ left: -1440, top: 0, width: 1440, height: 2560 }), [{ x: -1, y: 2400 }, { x: -1, y: 2360 }]);
  assert.deepEqual(parkingSpots({ left: 1710, top: -1453, width: 1440, height: 2560 }), [{ x: 3149, y: 947 }, { x: 3149, y: 907 }]);
});

test("pointer: nothing unless the lid is shut, the kiosk is in front and the pointer position is known", () => {
  for (const [extra, kind] of [
    [{ locked: true }, "idle"],
    [{ running: false }, "idle"],
    [{ go: null }, "idle"],
    [{ onlyScreen: false }, "idle"],
    [{ inFront: false }, "idle"],
    [{ inFront: null }, "idle"],
    [{ pointer: null }, "unknown"],
    [{ pointer: { x: NaN, y: 3 } }, "unknown"],
  ]) {
    const d = decidePointer({ ...P, ...extra });
    assert.equal(d.action, "none", JSON.stringify(extra));
    assert.equal(d.kind, kind, JSON.stringify(extra));
  }
});

test("pointer: nothing when it reads hidden", () => {
  const d = decidePointer({ ...P, cursorHidden: true, tries: 3, lastMoveAt: P.now - 600_000 });
  assert.equal(d.action, "none");
  assert.equal(d.kind, "hidden");
});

test("pointer showing: moved to A with warp on the first try", () => {
  const d = decidePointer(P);
  assert.equal(d.action, "move");
  assert.equal(d.kind, "showing");
  assert.deepEqual(d.to, { x: 1439, y: 2400 });
  assert.equal(d.method, "warp");
  assert.match(d.reason, /showing on the Go/);
});

test("pointer showing at A (within 2 points): moved to B, so the position changes; at B: back to A", () => {
  assert.deepEqual(decidePointer({ ...P, pointer: { x: 1439, y: 2400 } }).to, { x: 1439, y: 2360 });
  assert.deepEqual(decidePointer({ ...P, pointer: { x: 1437, y: 2402 } }).to, { x: 1439, y: 2360 });
  assert.deepEqual(decidePointer({ ...P, pointer: { x: 1436, y: 2400 } }).to, { x: 1439, y: 2400 }, "3 points away is not at A");
  assert.deepEqual(decidePointer({ ...P, pointer: { x: 1439, y: 2360 } }).to, { x: 1439, y: 2400 });
});

test("pointer: warp on even tries, display on odd tries; display needs the Go's display number", () => {
  const long = P.now - 600_000;
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((tries) => decidePointer({ ...P, tries, lastMoveAt: long }).method), ["warp", "display", "warp", "display", "warp", "display"]);
  assert.equal(decidePointer({ ...P, tries: 1, lastMoveAt: long, go: { ...SHUT_GO, id: null } }).method, "warp");
});

test("pointer: at most one move per 5 s, and per 60 s once 4 tries have not hidden it", () => {
  assert.equal(POINTER_TIMING.retryMs, 5_000);
  assert.equal(POINTER_TIMING.slowRetryMs, 60_000);
  assert.equal(POINTER_TIMING.slowAfterTries, 4);
  const w = decidePointer({ ...P, tries: 1, lastMoveAt: P.now - 4_000 });
  assert.equal(w.action, "none");
  assert.equal(w.kind, "waiting");
  assert.equal(decidePointer({ ...P, tries: 1, lastMoveAt: P.now - 5_000 }).action, "move");
  assert.equal(decidePointer({ ...P, tries: 3, lastMoveAt: P.now - 6_000 }).action, "move");
  assert.equal(decidePointer({ ...P, tries: 4, lastMoveAt: P.now - 30_000 }).action, "none");
  assert.equal(decidePointer({ ...P, tries: 4, lastMoveAt: P.now - 59_000 }).action, "none");
  assert.equal(decidePointer({ ...P, tries: 4, lastMoveAt: P.now - 60_000 }).action, "move");
  assert.equal(decidePointer({ ...P, tries: 9, lastMoveAt: P.now - 61_000 }).action, "move");
});

test("pointer that cannot be read: parked once by position, never again while it is parked", () => {
  const u = { ...P, cursorHidden: null };
  const d = decidePointer(u);
  assert.equal(d.action, "move");
  assert.equal(d.kind, "park-once");
  assert.deepEqual(d.to, { x: 1439, y: 2400 });
  assert.equal(d.method, "warp");
  for (const pointer of [{ x: 1439, y: 2400 }, { x: 1441, y: 2398 }, { x: 1439, y: 2361 }]) {
    const n = decidePointer({ ...u, pointer, tries: 0 });
    assert.equal(n.action, "none", JSON.stringify(pointer));
    assert.equal(n.kind, "parked");
  }
  // Parked once and then moved away (a hand on a mouse, say): left alone.
  assert.equal(decidePointer({ ...u, tries: 1, lastMoveAt: P.now - 600_000 }).action, "none");
  assert.equal(decidePointer({ ...u, cursorHidden: undefined }).kind, "park-once", "missing counts as unknown");
});

function pointerController() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frame-pointer-"));
  const logs = [];
  const logger = { info: (m) => logs.push(`info: ${m}`), warn: (m) => logs.push(`warn: ${m}`), error: (m) => logs.push(`error: ${m}`) };
  const c = new ChromeController({ origin: "http://localhost:5180", profileDir: path.join(dir, "p"), runDir: dir, logDir: null, logger });
  const moves = [];
  c.pointerMover = async (m) => {
    moves.push(m);
    return { ok: true, after: { x: m.x, y: m.y }, error: null };
  };
  c.freshPoll = async () => {
    c.freshPolls = (c.freshPolls ?? 0) + 1;
  };
  c.pointerTiming = { ...POINTER_TIMING, settleMs: 0 };
  c.proc = {};
  c.pid = 4321;
  c.go = SHUT_GO;
  c.screens = [SHUT_GO];
  c.locked = false;
  c.onlyScreen = true;
  c.inFront = true;
  return { c, logs, moves, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test("controller: a showing pointer is moved, logged, and 'the pointer is hidden' once it reads hidden", async () => {
  const { c, logs, moves, done } = pointerController();
  try {
    const t0 = 5_000_000;
    c.notePointer({ x: 720, y: 1280 }, { w: 28, h: 40 }, t0);
    assert.match(c.traceLine(t0), /\| pointer 720,1280 hidden no \|/);
    await c.keepPointerHidden(t0);
    assert.deepEqual(moves, [{ x: 1439, y: 2400, method: "warp", displayId: 2 }]);
    assert.deepEqual(logs, ["info: the pointer was showing on the Go: moved it to the right edge (try 1, warp)"]);
    assert.equal(c.pointerTries, 1);
    assert.equal(c.freshPolls, 1, "checked again right after the move");
    assert.equal(POINTER_TIMING.settleMs, 700, "... after waiting 0.7 s for Chrome");
    assert.equal(c.status().front.pointerHidden, false);
    c.notePointer({ x: 1439, y: 2400 }, { w: 1, h: 1 }, t0 + 300);
    assert.equal(logs.at(-1), "info: the pointer is hidden");
    assert.equal(c.pointerTries, 0, "the count starts again");
    assert.equal(c.status().front.pointerHidden, true);
    assert.match(c.traceLine(t0), /\| pointer 1439,2400 hidden yes \|/);
    await c.keepPointerHidden(t0 + 10_000);
    assert.equal(moves.length, 1, "hidden: left alone");
    c.notePointer({ x: 1439, y: 2400 }, { w: 1, h: 1 }, t0 + 12_000);
    assert.equal(logs.filter((l) => l.endsWith("the pointer is hidden")).length, 1, "said once, not on every check");
  } finally {
    done();
  }
});

test("controller: still showing after 4 tries: warns once, then tries once a minute, alternating", async () => {
  const { c, logs, moves, done } = pointerController();
  try {
    let t = 6_000_000;
    let at = { x: 720, y: 1280 };
    c.pointerMover = async (m) => {
      moves.push(m);
      at = { x: m.x, y: m.y };
      return { ok: true, after: at, error: null };
    };
    const check = (when) => c.notePointer(at, { w: 28, h: 40 }, when);
    for (let i = 0; i < 4; i++) {
      check(t);
      await c.keepPointerHidden(t);
      t += 5_000;
    }
    assert.deepEqual(moves.map((m) => `${m.method} ${m.x},${m.y}`), ["warp 1439,2400", "display 1439,2360", "warp 1439,2400", "display 1439,2360"]);
    assert.ok(!logs.some((l) => l.startsWith("warn")), "no warning before a check after the fourth move");
    check(t);
    await c.keepPointerHidden(t);
    assert.equal(moves.length, 4, "the fifth try waits a minute");
    assert.equal(logs.at(-1), "warn: the pointer is still showing after 4 tries; it is parked at the right edge of the Go");
    check(t + 2_000);
    await c.keepPointerHidden(t + 2_000);
    assert.equal(logs.filter((l) => l.startsWith("warn")).length, 1, "warned once");
    const fifth = t - 5_000 + 60_000;
    check(fifth);
    await c.keepPointerHidden(fifth);
    assert.equal(moves.length, 5);
    assert.equal(moves[4].method, "warp");
    assert.match(logs.at(-1), /moved it to the right edge \(try 5, warp\)/);
    assert.equal(c.status().front.pointerMoves, 5);
  } finally {
    done();
  }
});

test("controller: the lid opening (or the kiosk leaving the front) ends the count; a failed move is a warning", async () => {
  const { c, logs, moves, done } = pointerController();
  try {
    const t0 = 7_000_000;
    c.notePointer({ x: 720, y: 1280 }, { w: 28, h: 40 }, t0);
    await c.keepPointerHidden(t0);
    assert.equal(c.pointerTries, 1);
    c.onlyScreen = false;
    await c.keepPointerHidden(t0 + 6_000);
    assert.equal(c.pointerTries, 0);
    assert.equal(moves.length, 1, "lid open: the pointer is the owner's");
    c.onlyScreen = true;
    c.pointerMover = async () => ({ ok: false, after: null, error: "CGWarpMouseCursorPosition returned 1001" });
    await c.keepPointerHidden(t0 + 12_000);
    assert.equal(logs.at(-1), "warn: the pointer was showing on the Go: could not move it to the right edge (try 1, warp): CGWarpMouseCursorPosition returned 1001");
    assert.equal(c.status().front.lastPointerMove.ok, false);
  } finally {
    done();
  }
});

test("controller: a pointer that cannot be read is parked once and the log says so", async () => {
  const { c, logs, moves, done } = pointerController();
  try {
    const t0 = 8_000_000;
    c.notePointer({ x: 100, y: 200 }, null, t0);
    assert.equal(c.cursorHidden, null);
    await c.keepPointerHidden(t0);
    assert.deepEqual(logs, ["info: whether the pointer is hidden cannot be read: moved it to the right edge (try 1, warp)"]);
    c.notePointer({ x: 1439, y: 2400 }, null, t0 + 300);
    await c.keepPointerHidden(t0 + 600_000);
    assert.equal(moves.length, 1);
    assert.equal(c.status().front.pointerHidden, null);
  } finally {
    done();
  }
});
