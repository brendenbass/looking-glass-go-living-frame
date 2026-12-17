// Chrome on the Looking Glass Go: its own instance and profile, full screen on the Go,
// relaunched when the page stops sending heartbeats or its window is not pixel exact.
//
// Found on the real hardware (2026-11-27, Chrome 158, macOS 26, Go as second screen at
// -1440, 0): "--window-position=X,Y --kiosk" gives a true full-screen window, 1440 x 2560 at
// devicePixelRatio 1. Adding "--window-size=1440,2560" breaks it (a normal window under the
// menu bar, inner height 2443), and "--start-fullscreen" with a size leaves the toolbar
// (inner height 2472). So the first strategy has no --window-size.
//
// "In front" (added after the owner's first lid-shut test, 2026-11-27): the kiosk window
// lives in its own full-screen Space. When the screens are rearranged (lid shut or opened)
// macOS can show a different Space on the Go while the page keeps reporting "visible" and
// "pixel exact" (--disable-backgrounding-occluded-windows keeps it rendering). So the
// controller also asks macOS, once per check and without any permission, whether one of the
// kiosk's windows is on screen on the Go and which app is frontmost, and brings the kiosk
// back by activating its PID (never by app name: the owner's Chrome is the same app).
// Measured with the lid open: activation by PID switches the Go to the kiosk's Space, and
// giving focus back to the app that had it does not undo that switch. A Chrome launched while
// another full-screen Space is showing on the Go opens as a plain window on the Go's hidden
// desktop Space and cannot go full screen (both strategies); activating it and relaunching
// fixes that.

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { BIN, CHROME_TIMING, childPath } from "./config.mjs";
import { lineSplitter, RotatingLog } from "./log.mjs";
import { commandOf, isAlive, stopTree } from "./procs.mjs";
import { activatePid, arrangementKey, cursorHiddenFrom, describeScreen, findGo, kioskOnGo, movePointer, queryScreens, toTopLeft } from "./screens.mjs";

export const COMMON_FLAGS = [
  "--no-first-run",
  "--no-default-browser-check",
  "--autoplay-policy=no-user-gesture-required",
  "--disable-session-crashed-bubble",
  "--hide-crash-restore-bubble",
  "--noerrdialogs",
  "--disable-background-timer-throttling",
  "--disable-renderer-backgrounding",
  "--disable-backgrounding-occluded-windows",
  "--disable-features=Translate",
  "--password-store=basic",
  "--use-mock-keychain",
];

/** Launch strategies, tried in this order when a window does not come out pixel exact. */
export const STRATEGIES = {
  // Verified on the Go: true full screen, 1440 x 2560 at 1x.
  kiosk: { verified: true, flags: (go) => [`--window-position=${go.left},${go.top}`, "--kiosk"], urlAsApp: false },
  // Not verified: an app window asked to start full screen.
  "app-fullscreen": { verified: false, flags: (go) => [`--window-position=${go.left},${go.top}`, "--start-fullscreen"], urlAsApp: true },
};
export const STRATEGY_ORDER = ["kiosk", "app-fullscreen"];

export function chromeArgs({ url, profileDir, go, headless = false, strategy = "kiosk" }) {
  const args = [`--user-data-dir=${profileDir}`, ...COMMON_FLAGS];
  if (headless) {
    // Headless Chrome reports a 1440 x 2560 window only with --kiosk and a screen size.
    args.push("--headless=new", `--screen-info={0,0 ${go.width}x${go.height}}`, `--window-size=${go.width},${go.height}`, "--kiosk", url);
    return args;
  }
  const s = STRATEGIES[strategy] ?? STRATEGIES.kiosk;
  args.push(...s.flags(go));
  args.push(s.urlAsApp ? `--app=${url}` : url);
  return args;
}

/**
 * What to do about Chrome right now. Pure.
 *
 * s: { now, locked, goPresent, goMissingSince, running, launchedAt, unlockedAt,
 *      lastHeartbeatAt, notExactSince, nextLaunchAt }
 * Returns { action: "none"|"launch"|"relaunch"|"stop", reason, kind }.
 */
export function decideChrome(s, timing = CHROME_TIMING) {
  const { now } = s;
  if (!s.goPresent) {
    if (s.running && s.goMissingSince !== null && now - s.goMissingSince >= timing.goMissingStopMs) {
      return { action: "stop", reason: "the Looking Glass Go is not connected", kind: "no-go" };
    }
    return { action: "none", reason: "waiting for the Looking Glass Go", kind: "no-go" };
  }
  if (!s.running) {
    if (now >= (s.nextLaunchAt ?? 0)) return { action: "launch", reason: "the Go is connected", kind: "launch" };
    return { action: "none", reason: "waiting before launching Chrome again", kind: "backoff" };
  }
  if (s.locked) return { action: "none", reason: "the screen is locked; nothing can show until it is unlocked", kind: "locked" };
  // Time spent locked does not count against the page.
  const since = Math.max(s.launchedAt ?? 0, s.unlockedAt ?? 0);
  if (s.lastHeartbeatAt === null || s.lastHeartbeatAt === undefined || s.lastHeartbeatAt < (s.launchedAt ?? 0)) {
    if (now - since > timing.firstHeartbeatMs) {
      return { action: "relaunch", reason: `no heartbeat from the page within ${Math.round(timing.firstHeartbeatMs / 1000)} s of launch`, kind: "no-heartbeat" };
    }
    return { action: "none", reason: "waiting for the page's first heartbeat", kind: "starting" };
  }
  const gapFrom = Math.max(s.lastHeartbeatAt, since);
  if (now - gapFrom > timing.heartbeatGapMs) {
    return { action: "relaunch", reason: `no heartbeat from the page for ${Math.round((now - s.lastHeartbeatAt) / 1000)} s`, kind: "gap" };
  }
  if (s.notExactSince !== null && s.notExactSince !== undefined) {
    const from = Math.max(s.notExactSince, since);
    if (now - from > timing.notExactMs) {
      return { action: "relaunch", reason: `the window has not been exactly full screen for ${Math.round((now - s.notExactSince) / 1000)} s`, kind: "not-exact" };
    }
  }
  return { action: "none", reason: "running", kind: "ok" };
}

/** Timings for keeping the kiosk in front (milliseconds). */
export const FRONT_TIMING = {
  settleMs: 2_000, // a rearrangement must be stable this long before acting
  onlyScreenNotFrontMs: 3_000, // lid shut: not in front for this long -> activate
  activateEveryMs: 5_000, // lid shut: at most one activation per this
  relaunchAfterActivateMs: 10_000, // lid shut: still not in front this long after the first try -> relaunch
  notFullScreenMs: 8_000, // a new window still not full screen this long after launch -> relaunch
  notFullScreenWindowMs: 60_000, // ... checked only this long after a launch (later, the 20 s pixel rule applies)
  afterActivateMs: 3_000, // ... and not sooner than this after bringing it to the front
  postLaunchSettleMs: 15_000, // give up waiting for a new window to report "exact" before the post-launch check
  traceMs: 60_000, // log every check this long after a rearrangement
  launchTraceMs: 30_000, // ... and after a launch
  giveBackDelayMs: 800,
  pollFastMs: 1_000,
  pollOnlyScreenMs: 2_000,
};

/**
 * Is the kiosk in front? Pure. With other screens present (lid open) it only has to be the
 * window showing on the Go; the owner may be working in another app. With the Go as the only
 * screen it must also be the frontmost app, or the next window another app opens can take
 * the Go over.
 */
export function inFrontOf({ showing, kioskFrontmost, onlyScreen }) {
  if (showing === false) return false;
  if (onlyScreen && kioskFrontmost === false) return false;
  return true;
}

/**
 * What to do to keep the kiosk in front. Pure. Only called while Chrome runs and
 * decideChrome() had nothing to do.
 *
 * s: { now, locked, running, goPresent, onlyScreen, inFront, windowFullScreen, launchedAt,
 *      pageReported, pageExact, postLaunchDone, rearrangedAt, rearrangeHandled,
 *      notInFrontSince, firstActivateAt, lastActivateAt }
 * Returns { action: "none"|"activate"|"handled"|"relaunch", kind, reason, giveBack }.
 * Focus is only ever taken: once after a launch, once after a rearrangement, and (lid shut
 * only) repeatedly while the kiosk is not in front. Never on a timer with another screen.
 */
export function decideFront(s, t = FRONT_TIMING) {
  const none = (kind, reason) => ({ action: "none", kind, reason, giveBack: false });
  if (s.locked) return none("locked", "the screen is locked");
  if (!s.running || !s.goPresent) return none("idle", "no kiosk window");
  const otherScreen = !s.onlyScreen;
  if (s.rearrangedAt !== null && s.rearrangedAt !== undefined && !s.rearrangeHandled) {
    if (s.now - s.rearrangedAt < t.settleMs) return none("settling", "waiting for the screens to settle");
    if (!s.inFront) return { action: "activate", kind: "rearranged", reason: "the screens were rearranged and the kiosk is not in front", giveBack: otherScreen };
    return { action: "handled", kind: "rearranged", reason: "the screens were rearranged and the kiosk is still in front", giveBack: false };
  }
  if (s.pageReported && !s.postLaunchDone) {
    if (!s.inFront) return { action: "activate", kind: "launched", reason: "the new window is not in front", giveBack: otherScreen };
    if (s.pageExact === true && s.windowFullScreen !== false) return { action: "handled", kind: "launched", reason: "the new window is in front", giveBack: otherScreen };
    if (s.now - (s.launchedAt ?? 0) > t.postLaunchSettleMs) return { action: "handled", kind: "launched", reason: "the new window is in front", giveBack: false };
    if (s.windowFullScreen !== false) return none("starting", "waiting for the new window to settle");
  }
  // Measured: Chrome launched while another app's full-screen Space shows on the Go opens a
  // plain window on the Go's desktop and never goes full screen. Activating it (above, when it
  // is hidden) makes the Go show that desktop; a fresh launch there goes full screen.
  if (
    s.windowFullScreen === false &&
    s.pageExact !== true &&
    s.now - (s.launchedAt ?? 0) > t.notFullScreenMs &&
    s.now - (s.launchedAt ?? 0) < t.notFullScreenWindowMs &&
    (s.lastActivateAt === null || s.lastActivateAt === undefined || s.now - s.lastActivateAt > t.afterActivateMs)
  ) {
    return { action: "relaunch", kind: "opened-not-full-screen", reason: "Chrome opened as a plain window (another full-screen window was showing on the Go) and did not go full screen", giveBack: false };
  }
  if (s.onlyScreen && !s.inFront) {
    if (s.firstActivateAt !== null && s.firstActivateAt !== undefined && s.now - s.firstActivateAt > t.relaunchAfterActivateMs) {
      return { action: "relaunch", kind: "not-in-front", reason: `the Go has not shown the kiosk for ${Math.round((s.now - (s.notInFrontSince ?? s.firstActivateAt)) / 1000)} s even after bringing it to the front`, giveBack: false };
    }
    if (
      s.notInFrontSince !== null &&
      s.notInFrontSince !== undefined &&
      s.now - s.notInFrontSince > t.onlyScreenNotFrontMs &&
      (s.lastActivateAt === null || s.lastActivateAt === undefined || s.now - s.lastActivateAt >= t.activateEveryMs)
    ) {
      return { action: "activate", kind: "only-screen", reason: "the Go is the only screen and the kiosk is not in front", giveBack: false };
    }
    return none("not-in-front", "the Go is showing something else");
  }
  return none(s.inFront ? "in-front" : "not-in-front", s.inFront ? "in front" : "the Go is showing something else");
}

// The pointer with the lid shut (added 2026-11-27, after the owner's second lid-shut test:
// "the mouse showed up over the cat"). The page has cursor: none, but Chrome applies a page's
// cursor only when the pointer moves over its window. When the lid shuts, macOS drops the
// pointer onto the Go and it sits still, so the last arrow stays. Measured with the lid open
// (kiosk/PLAN-pointer.md): right after the kiosk Chrome was activated, moving the pointer onto
// its window by script (no permission needed) made the system pointer a 1 x 1 empty image, and
// it stayed that way when moved on to the Go's right edge. Without activating the kiosk first,
// no scripted move hid it, at the edge or 60 points inside: macOS lets only the app in front
// set the pointer. With the lid shut the kiosk is the app in front before any move is made.
// Not measured: a move straight to the edge, and a move that starts and ends on the Go.

/** Timings for hiding the pointer (milliseconds; distances in points). */
export const POINTER_TIMING = {
  retryMs: 5_000, // at most one move per this
  slowAfterTries: 4, // after this many moves that did not hide it ...
  slowRetryMs: 60_000, // ... at most one move per this
  nearPx: 2, // a pointer this close to a parking place is "at" it
  settleMs: 700, // check again this long after a move (the trial read it after 0.7 s; 0.2 s was too soon once)
};

/**
 * Where the pointer is parked on the Go. Pure. The right edge, clear of the bottom edge (the
 * Dock hides there on this Mac) and of the bottom-right hot corner. At the edge only a sliver
 * about 6 points wide could show if Chrome did not hide it.
 * Returns [A, B]: B is 40 points above A, so a move can always change the position.
 */
export function parkingSpots(go) {
  const x = go.left + go.width - 1;
  const a = { x, y: go.top + go.height - 160 };
  return [a, { x, y: a.y - 40 }];
}

/**
 * What to do about the pointer. Pure. Only with the Go as the only screen and the kiosk in
 * front: with another screen present the pointer is the owner's, and Chrome hides it by itself
 * whenever it crosses the Go.
 *
 * s: { now, locked, running, go, onlyScreen, inFront, pointer, cursorHidden, lastMoveAt, tries }
 *    cursorHidden: true | false | null (null: the system pointer could not be read);
 *    tries: moves made since the pointer last read hidden (or since this lid-shut stretch began).
 * Returns { action: "none"|"move", kind, to, method, reason }. kind "idle" means the rules do
 * not apply right now (the controller then starts a fresh count).
 * Moves alternate between two calls, because it is not known which one makes Chrome notice a
 * move that starts and ends on the Go: "warp" on even tries, "display" on odd ones.
 */
export function decidePointer(s, t = POINTER_TIMING) {
  const none = (kind, reason) => ({ action: "none", kind, to: null, method: null, reason });
  if (s.locked) return none("idle", "the screen is locked");
  if (!s.running || !s.go) return none("idle", "no kiosk window on the Go");
  if (!s.onlyScreen) return none("idle", "another screen is present; the pointer is the owner's");
  if (s.inFront !== true) return none("idle", "the kiosk is not in front");
  const p = s.pointer;
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return none("unknown", "the pointer position is unknown");
  if (s.cursorHidden === true) return none("hidden", "the pointer is hidden");
  const [a, b] = parkingSpots(s.go);
  const near = (q) => Math.abs(p.x - q.x) <= t.nearPx && Math.abs(p.y - q.y) <= t.nearPx;
  const tries = s.tries ?? 0;
  const unknown = s.cursorHidden !== false;
  if (unknown) {
    // Cannot tell whether it shows: park it once by position, then leave it alone (so a hand
    // on a real mouse is never fought).
    if (near(a) || near(b)) return none("parked", "the pointer is parked; whether it is hidden cannot be read");
    if (tries > 0) return none("parked", "the pointer was parked once; whether it is hidden cannot be read");
  }
  const wait = tries >= t.slowAfterTries ? t.slowRetryMs : t.retryMs;
  if (s.lastMoveAt !== null && s.lastMoveAt !== undefined && s.now - s.lastMoveAt < wait) {
    return none("waiting", `the pointer was moved ${Math.round((s.now - s.lastMoveAt) / 1000)} s ago`);
  }
  let method = tries % 2 === 0 ? "warp" : "display";
  if (method === "display" && !(Number.isInteger(s.go.id) && s.go.id > 0)) method = "warp"; // needs the Go's display number
  return {
    action: "move",
    kind: unknown ? "park-once" : "showing",
    to: near(a) ? b : a,
    method,
    reason: unknown ? "whether the pointer is hidden cannot be read; parking it once" : "the pointer is showing on the Go",
  };
}

/** Marks our own profile as cleanly closed so Chrome never offers to restore pages. */
export function markProfileClean(profileDir) {
  const file = path.join(profileDir, "Default", "Preferences");
  try {
    const prefs = JSON.parse(fs.readFileSync(file, "utf8"));
    prefs.profile = { ...(prefs.profile ?? {}), exit_type: "Normal", exited_cleanly: true };
    fs.writeFileSync(file, JSON.stringify(prefs));
    return true;
  } catch {
    return false; // first run: no preferences yet
  }
}

/** The PID in Chrome's SingletonLock link ("hostname-12345"), if any. */
export function profileLockPid(profileDir) {
  try {
    const target = fs.readlinkSync(path.join(profileDir, "SingletonLock"));
    const m = /-(\d+)$/.exec(target);
    return m ? Number(m[1]) : null;
  } catch {
    return null;
  }
}

/** Finds a Chrome left running on OUR profile (for example after a crash). Never any other. */
export function strayChromePid(profileDir) {
  const pid = profileLockPid(profileDir);
  if (!pid || !isAlive(pid)) return null;
  const cmd = commandOf(pid);
  if (cmd && cmd.includes("Google Chrome") && cmd.includes(`--user-data-dir=${profileDir}`)) return pid;
  return null;
}

/** The address Chrome is opened at: sets this launch's cookie, then goes to the page. */
export function launchUrl(origin, pagePath, token) {
  return `${origin}/kiosk/launch?t=${encodeURIComponent(token)}&next=${encodeURIComponent(pagePath)}`;
}

export class ChromeController {
  /**
   * origin: "http://localhost:5180"; pagePath: "/?kiosk=1".
   * forceStrategy: a STRATEGIES name to always use (for experiments), or null.
   */
  constructor({ origin, pagePath = "/?kiosk=1", profileDir, headless = false, logDir, logger, runDir, timing = CHROME_TIMING, enabled = true, forceStrategy = null }) {
    this.origin = origin;
    this.pagePath = pagePath;
    this.url = `${origin}${pagePath}`;
    this.forceStrategy = forceStrategy && STRATEGIES[forceStrategy] ? forceStrategy : null;
    this.launchToken = null;
    this.otherHeartbeat = null;
    this.profileDir = profileDir;
    this.headless = headless;
    this.logger = logger;
    this.runDir = runDir;
    this.timing = timing;
    this.enabled = enabled;
    this.log = logDir ? new RotatingLog(path.join(logDir, "chrome.log")) : null;
    this.proc = null;
    this.pid = null;
    this.state = enabled ? "starting" : "off";
    this.note = "";
    this.go = null;
    this.screens = [];
    this.screenError = null;
    this.locked = null;
    this.unlockedAt = null;
    this.goMissingSince = null;
    this.launchedAt = null;
    this.launchedGo = null;
    this.launches = 0;
    this.relaunches = 0;
    this.failures = 0;
    this.nextLaunchAt = 0;
    this.lastReason = null;
    this.lastHeartbeatAt = null;
    this.lastHeartbeat = null;
    this.notExactSince = null;
    this.exactSince = null;
    this.stopping = false;
    this.strategyIndex = 0;
    this.strategyFile = path.join(runDir, "chrome-strategy.json");
    this.lastArgs = null;
    this.timers = [];
    this.frontTiming = FRONT_TIMING;
    // "In front" state (see decideFront).
    this.arrangement = null;
    this.rearrangedAt = null;
    this.rearrangeHandled = true;
    this.onlyScreen = false;
    this.frontmost = null;
    this.kioskFrontmost = null;
    this.kioskShowing = null;
    this.kioskFullScreen = null;
    this.inFront = null;
    this.notInFrontSince = null;
    this.firstActivateAt = null;
    this.lastActivateAt = null;
    this.activations = 0;
    this.lastActivation = null;
    this.lastFrontAction = null;
    this.postLaunchDone = true;
    this.frontBeforeLaunch = null;
    this.traceUntil = 0;
    this.pageVisible = null;
    this.pageExact = null;
    this.pollPromise = null;
    this.pollTimer = null;
    // The pointer with the lid shut (see decidePointer).
    this.pointerTiming = POINTER_TIMING;
    this.pointer = null;
    this.cursorHidden = null;
    this.pointerReadAt = null;
    this.pointerTries = 0;
    this.pointerMoves = 0;
    this.lastPointerMoveAt = null;
    this.lastPointerMove = null;
    this.pointerWarned = false;
    this.pointerMover = movePointer; // replaced in tests
    // For tests only: behave as if the Go were the only screen (the lid cannot be shut by a test).
    this.simulateOnlyScreen = false;
    try {
      const saved = JSON.parse(fs.readFileSync(this.strategyFile, "utf8"));
      const i = STRATEGY_ORDER.indexOf(saved.strategy);
      if (i >= 0) this.strategyIndex = i;
    } catch {
      // nothing saved yet
    }
  }

  strategy() {
    if (this.forceStrategy) return this.forceStrategy;
    return STRATEGY_ORDER[this.strategyIndex % STRATEGY_ORDER.length];
  }

  /** One check at a time; a caller that needs fresh data uses freshPoll(). */
  pollScreens() {
    if (!this.pollPromise) this.pollPromise = this.doPoll().finally(() => (this.pollPromise = null));
    return this.pollPromise;
  }

  async freshPoll() {
    if (this.pollPromise) await this.pollPromise;
    return this.pollScreens();
  }

  async doPoll() {
    if (this.headless) {
      this.go = { name: "headless", left: 0, top: 0, width: 1440, height: 2560, scale: 1 };
      this.locked = false;
      this.inFront = null;
      return;
    }
    const kioskPid = this.proc ? this.pid : null;
    const r = await queryScreens({ kioskPid: kioskPid ?? 0 });
    if (!r.ok) {
      this.screenError = r.error;
      return; // keep the last known picture of the screens
    }
    this.screenError = null;
    this.screens = toTopLeft(r.screens);
    const go = findGo(r.screens);
    const now = Date.now();
    const key = arrangementKey(r.screens);
    if (this.arrangement !== null && key !== this.arrangement) {
      this.rearrangedAt = now;
      this.rearrangeHandled = false;
      this.traceUntil = now + this.frontTiming.traceMs;
      this.logger?.info(`screens rearranged: ${this.screens.map(describeScreen).join("; ")}`);
    }
    this.arrangement = key;
    this.onlyScreen = Boolean(go) && (r.screens.length === 1 || this.simulateOnlyScreen);
    this.frontmost = r.frontmost;
    if (go && !this.go) this.logger?.info(`Looking Glass Go found: ${go.name}, ${go.width} x ${go.height} at ${go.left}, ${go.top}`);
    if (!go && this.go) this.logger?.warn("Looking Glass Go is no longer connected");
    if (go && this.go && (go.left !== this.go.left || go.top !== this.go.top)) {
      this.logger?.info(`Looking Glass Go moved to ${go.left}, ${go.top} (screens were rearranged)`);
    }
    this.go = go;
    this.goMissingSince = go ? null : (this.goMissingSince ?? now);
    if (r.locked !== null) {
      if (this.locked === true && r.locked === false) {
        this.unlockedAt = now;
        this.logger?.info("the screen was unlocked");
      }
      if (this.locked !== true && r.locked === true) this.logger?.warn("the screen is locked: the hologram cannot show until it is unlocked");
      this.locked = r.locked;
    }
    this.updateFront(r, go, kioskPid, now);
    this.notePointer(r.pointer, r.cursor, now);
    // Every check is logged for a minute after a rearrangement (and after a launch), and
    // whenever the Go is the only screen and the kiosk is not in front.
    if (now < this.traceUntil || (this.onlyScreen && this.inFront === false)) this.logger?.info(this.traceLine(now));
  }

  /** Works out whether the kiosk is in front from one check, and logs what matters. */
  updateFront(r, go, kioskPid, now) {
    if (!kioskPid || kioskPid !== this.pid || !this.proc) {
      this.kioskFrontmost = null;
      this.kioskShowing = null;
      this.kioskFullScreen = null;
      this.inFront = null;
      this.notInFrontSince = null;
      return;
    }
    const on = kioskOnGo(r.kioskWindows, go);
    this.kioskShowing = on.showing;
    this.kioskFullScreen = on.found ? on.fullScreen : null;
    this.kioskFrontmost = r.frontmost ? r.frontmost.pid === kioskPid : null;
    const before = this.inFront;
    this.inFront = inFrontOf({ showing: this.kioskShowing, kioskFrontmost: this.kioskFrontmost, onlyScreen: this.onlyScreen });
    if (this.inFront) {
      this.notInFrontSince = null;
      this.firstActivateAt = null;
    } else if (this.notInFrontSince === null) {
      this.notInFrontSince = now;
    }
    if (before !== null && before !== this.inFront) {
      if (this.inFront) this.logger?.info("the kiosk is in front again");
      else this.logger?.warn(`the kiosk is not in front: ${this.kioskShowing === false ? "the Go is showing something else" : `${r.frontmost?.name ?? "another app"} is frontmost while the Go is the only screen`}`);
    }
  }

  /**
   * Keeps the pointer reading from one check. A pointer that reads hidden after the frame moved
   * it ends the count of tries.
   */
  notePointer(pointer, cursor, now = Date.now()) {
    this.pointer = pointer ?? null;
    this.cursorHidden = cursorHiddenFrom(cursor);
    this.pointerReadAt = now;
    if (this.cursorHidden === true && this.pointerTries > 0) {
      this.logger?.info("the pointer is hidden");
      this.pointerTries = 0;
      this.pointerWarned = false;
    }
  }

  traceLine(now = Date.now()) {
    const yn = (v) => (v === true ? "yes" : v === false ? "no" : "unknown");
    const a = this.lastFrontAction;
    const p = this.pointer;
    return (
      `front check: screens [${this.screens.map((x) => `${x.name}@${x.left},${x.top} ${x.width}x${x.height}`).join("; ")}]` +
      ` | frontmost ${this.frontmost ? `${this.frontmost.name} (${this.frontmost.pid})` : "unknown"}` +
      ` | kiosk pid ${this.pid ?? "-"} frontmost ${yn(this.kioskFrontmost)}` +
      ` | kiosk showing on the Go ${yn(this.kioskShowing)}${this.kioskFullScreen === false ? " (not full screen)" : ""}` +
      ` | page visible ${this.pageVisible ?? "?"}, exact ${this.pageExact ?? "?"}` +
      ` | in front ${yn(this.inFront)}` +
      ` | pointer ${p ? `${p.x},${p.y}` : "unknown"} hidden ${yn(this.cursorHidden)}` +
      ` | last action ${a ? `${a.action} ${a.kind} ${Math.round((now - a.at) / 1000)} s ago` : "none"}`
    );
  }

  /**
   * Only heartbeats carrying this launch's cookie count: the dev server on 5173 forwards its
   * page's heartbeats here too, and anyone may open the page in another browser.
   * Returns true when the heartbeat came from the Chrome this controller launched.
   */
  onHeartbeat(body, at, meta = {}) {
    if (!this.launchToken || meta.launchToken !== this.launchToken) {
      this.otherHeartbeat = { at, window: body?.window ?? null, hologram: body?.hologram ?? null };
      return false;
    }
    this.lastHeartbeat = body;
    this.lastAnyHeartbeatAt = at;
    this.pageVisible = typeof body?.visible === "boolean" ? body.visible : null;
    this.pageExact = typeof body?.window?.pixelExact === "boolean" ? body.window.pixelExact : null;
    if (this.launchedAt === null || at < this.launchedAt) return true;
    this.lastHeartbeatAt = at;
    const exact = body?.window?.pixelExact;
    if (exact === false) {
      if (this.notExactSince === null) this.notExactSince = at;
      this.exactSince = null;
    } else if (exact === true) {
      this.notExactSince = null;
      if (this.exactSince === null) {
        this.exactSince = at;
        this.rememberStrategy();
      }
    }
    return true;
  }

  rememberStrategy() {
    if (this.headless) return;
    try {
      fs.mkdirSync(this.runDir, { recursive: true });
      fs.writeFileSync(this.strategyFile, JSON.stringify({ strategy: this.strategy(), at: new Date().toISOString() }));
    } catch {
      // not important
    }
  }

  start() {
    if (!this.enabled) return;
    this.state = "waiting";
    const poll = async () => {
      try {
        await this.pollScreens();
      } catch (err) {
        this.screenError = String(err.message ?? err);
      }
    };
    const loop = async () => {
      if (this.stopping) return;
      await poll();
      if (this.stopping) return;
      this.pollTimer = setTimeout(loop, this.pollInterval());
    };
    loop().then(() => this.tick());
    this.timers.push(setInterval(() => this.tick(), 1000));
  }

  /** Checks more often while something is changing or the kiosk is not in front. */
  pollInterval(now = Date.now()) {
    const t = this.frontTiming;
    if (this.headless) return 60_000;
    if (now < this.traceUntil) return t.pollFastMs;
    if (this.rearrangedAt !== null && !this.rearrangeHandled) return t.pollFastMs;
    if (this.proc && !this.postLaunchDone) return t.pollFastMs;
    if (this.onlyScreen && this.inFront === false) return t.pollFastMs;
    if (this.onlyScreen) return t.pollOnlyScreenMs;
    return this.timing.screenPollMs;
  }

  async tick() {
    if (!this.enabled || this.stopping || this.busy) return;
    this.busy = true;
    try {
      const now = Date.now();
      // A good long run forgives earlier relaunches.
      if (this.exactSince !== null && now - this.exactSince > this.timing.stableResetMs && this.lastHeartbeatAt && now - this.lastHeartbeatAt < 15_000) {
        this.failures = 0;
      }
      const d = decideChrome(
        {
          now,
          locked: this.locked === true,
          goPresent: Boolean(this.go),
          goMissingSince: this.goMissingSince,
          running: this.proc !== null,
          launchedAt: this.launchedAt,
          unlockedAt: this.unlockedAt,
          lastHeartbeatAt: this.lastHeartbeatAt,
          notExactSince: this.notExactSince,
          nextLaunchAt: this.nextLaunchAt,
        },
        this.timing,
      );
      this.note = d.reason;
      if (d.action === "launch") await this.launch();
      else if (d.action === "relaunch") await this.relaunch(d);
      else if (d.action === "stop") {
        this.logger?.warn(`closing Chrome: ${d.reason}`);
        await this.kill(d.reason);
        this.state = "waiting";
      } else if (this.proc === null) this.state = d.kind === "no-go" ? "waiting-for-go" : "waiting";
      else {
        this.state = d.kind === "ok" ? "running" : d.kind;
        if (!this.headless) {
          await this.keepInFront(now);
          await this.keepPointerHidden(Date.now());
        }
      }
    } catch (err) {
      this.logger?.error("chrome tick failed", String(err?.stack ?? err));
    } finally {
      this.busy = false;
    }
  }

  async launch() {
    const go = this.go;
    if (!go) return;
    const profileDir = this.profileDir;
    fs.mkdirSync(profileDir, { recursive: true });
    const stray = strayChromePid(profileDir);
    if (stray) {
      this.logger?.warn(`closing a Chrome left running on the frame's own profile (pid ${stray})`);
      await stopTree(stray, { timeoutMs: 5000 });
    }
    markProfileClean(profileDir);
    this.launchToken = crypto.randomBytes(12).toString("base64url");
    const url = launchUrl(this.origin, this.pagePath, this.launchToken);
    const args = chromeArgs({ url, profileDir, go, headless: this.headless, strategy: this.strategy() });
    this.lastArgs = args;
    this.log?.write(`--- launching (${this.headless ? "headless" : `strategy ${this.strategy()}`}): ${args.join(" ")}`);
    let proc;
    try {
      proc = spawn(BIN.chrome, args, { detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, PATH: childPath() } });
    } catch (err) {
      this.logger?.error(`Chrome could not be started: ${err.message}`);
      this.failures += 1;
      this.nextLaunchAt = Date.now() + this.delay();
      return;
    }
    this.proc = proc;
    this.pid = proc.pid ?? null;
    this.launchedAt = Date.now();
    this.launchedGo = { ...go };
    this.lastHeartbeatAt = null;
    this.notExactSince = null;
    this.exactSince = null;
    this.frontBeforeLaunch = this.frontmost;
    this.postLaunchDone = false;
    this.inFront = null;
    this.kioskShowing = null;
    this.kioskFrontmost = null;
    this.notInFrontSince = null;
    this.firstActivateAt = null;
    this.pageVisible = null;
    this.pageExact = null;
    this.traceUntil = Math.max(this.traceUntil, Date.now() + this.frontTiming.launchTraceMs);
    this.launches += 1;
    this.state = "starting";
    this.logger?.info(`Chrome launched on ${go.name} at ${go.left}, ${go.top} (pid ${this.pid}, ${this.headless ? "headless" : `strategy ${this.strategy()}`})`);
    const out = lineSplitter((l) => this.log?.write(l));
    proc.stdout.on("data", (c) => out.push(c));
    proc.stderr.on("data", (c) => out.push(c));
    let ended = false;
    const onEnd = (code, signal, err) => {
      if (ended) return;
      ended = true;
      out.flush();
      if (this.proc !== proc) return;
      this.proc = null;
      this.pid = null;
      if (this.stopping || this.killing) return;
      this.failures += 1;
      const delay = this.delay();
      this.nextLaunchAt = Date.now() + delay;
      this.lastReason = err ? `Chrome could not start (${err.message})` : `Chrome closed by itself (${signal ? `signal ${signal}` : `exit code ${code}`})`;
      this.logger?.warn(`${this.lastReason}; launching again in ${Math.round(delay / 1000)} s`);
      this.log?.write(`--- ${this.lastReason}`);
    };
    proc.once("exit", (code, signal) => onEnd(code, signal, null));
    proc.once("error", (err) => onEnd(null, null, err));
  }

  /** Runs decideFront() and carries out what it says. */
  async keepInFront(now) {
    if (this.inFront === null && this.kioskShowing === null && this.kioskFrontmost === null) return; // no check since launch yet
    const d = decideFront(
      {
        now,
        locked: this.locked === true,
        running: this.proc !== null,
        goPresent: Boolean(this.go),
        onlyScreen: this.onlyScreen,
        inFront: this.inFront !== false,
        windowFullScreen: this.kioskFullScreen,
        launchedAt: this.launchedAt,
        pageReported: this.lastHeartbeatAt !== null,
        pageExact: this.pageExact,
        postLaunchDone: this.postLaunchDone,
        rearrangedAt: this.rearrangedAt,
        rearrangeHandled: this.rearrangeHandled,
        notInFrontSince: this.notInFrontSince,
        firstActivateAt: this.firstActivateAt,
        lastActivateAt: this.lastActivateAt,
      },
      this.frontTiming,
    );
    if (d.action === "none") return;
    this.lastFrontAction = { ...d, at: now };
    if (d.kind === "rearranged") this.rearrangeHandled = true;
    if (d.kind === "launched") this.postLaunchDone = true;
    if (d.action === "relaunch") {
      this.logger?.warn(`${d.kind === "not-in-front" ? "kiosk not in front: " : ""}${d.reason}; relaunching`);
      await this.relaunch(d);
      return;
    }
    if (d.action === "handled") {
      if (d.giveBack) await this.giveFocusBack(this.frontBeforeLaunch, d.kind);
      return;
    }
    await this.activate(d);
  }

  /** Brings the kiosk to the front by PID; with another screen present, gives focus back after. */
  async activate(d) {
    const pid = this.pid;
    if (!pid) return;
    const now = Date.now();
    const previous = d.kind === "launched" ? this.frontBeforeLaunch : this.frontmost;
    this.lastActivateAt = now;
    if (this.firstActivateAt === null && this.inFront === false) this.firstActivateAt = now;
    this.activations += 1;
    this.traceUntil = Math.max(this.traceUntil, now + 20_000);
    const r = await activatePid(pid, { settleMs: 600 });
    let gaveBack = null;
    if (d.giveBack) gaveBack = await this.giveFocusBack(previous, d.kind, true);
    await this.freshPoll();
    this.lastActivation = {
      at: now,
      kind: d.kind,
      returned: r.returned ?? false,
      frontmostAfter: r.frontmost ?? null,
      gaveBackTo: gaveBack,
      showingAfter: this.kioskShowing,
      inFrontAfter: this.inFront,
      error: r.error ?? null,
    };
    this.logger?.info(
      `brought the kiosk to the front (${d.reason}): activate returned ${r.returned ?? false}, frontmost then ${r.frontmost ? `${r.frontmost.name} (${r.frontmost.pid})` : "unknown"}` +
        `${gaveBack ? `; gave focus back to ${gaveBack.name} (${gaveBack.pid})` : ""}; kiosk showing on the Go now ${this.kioskShowing}, in front ${this.inFront}${r.error ? `; error: ${r.error}` : ""}`,
    );
  }

  /** Returns keyboard focus to the app that had it (lid open only). Returns that app or null. */
  async giveFocusBack(app, kind, afterActivation = false) {
    if (!app || !app.pid || app.pid === this.pid || this.onlyScreen) return null;
    if (!afterActivation && this.kioskFrontmost !== true) return null; // the owner already moved on
    await new Promise((res) => setTimeout(res, this.frontTiming.giveBackDelayMs));
    const r = await activatePid(app.pid, { settleMs: 300 });
    if (!r.returned) return null;
    if (!afterActivation) {
      await this.freshPoll();
      this.logger?.info(`gave focus back to ${app.name} (${app.pid}) after the ${kind === "launched" ? "launch" : kind}; kiosk showing on the Go ${this.kioskShowing}`);
    }
    return app;
  }

  /**
   * Runs decidePointer() on the last check's data and moves the pointer when it says so, then
   * checks again at once so the result is known (and logged) without waiting for the next check.
   */
  async keepPointerHidden(now) {
    const t = this.pointerTiming;
    const go = this.go;
    const d = decidePointer(
      {
        now,
        locked: this.locked === true,
        running: this.proc !== null,
        go,
        onlyScreen: this.onlyScreen,
        inFront: this.inFront,
        pointer: this.pointer,
        cursorHidden: this.cursorHidden,
        lastMoveAt: this.lastPointerMoveAt,
        tries: this.pointerTries,
      },
      t,
    );
    if (d.kind === "idle") {
      // Lid open, kiosk not in front, locked or no Chrome: the next lid-shut stretch starts afresh.
      this.pointerTries = 0;
      this.pointerWarned = false;
      return;
    }
    // Once, when a check made at least a second after the fourth move still reads "showing".
    if (
      !this.pointerWarned &&
      this.cursorHidden === false &&
      this.pointerTries >= t.slowAfterTries &&
      this.lastPointerMoveAt !== null &&
      this.pointerReadAt !== null &&
      this.pointerReadAt - this.lastPointerMoveAt >= 1000
    ) {
      this.pointerWarned = true;
      this.logger?.warn(`the pointer is still showing after ${this.pointerTries} tries; it is parked at the right edge of the Go`);
    }
    if (d.action !== "move") return;
    const tryNo = this.pointerTries + 1;
    this.pointerTries = tryNo;
    this.pointerMoves += 1;
    this.lastPointerMoveAt = now;
    const r = await this.pointerMover({ x: d.to.x, y: d.to.y, method: d.method, displayId: go?.id ?? null });
    this.lastPointerMove = { at: now, try: tryNo, kind: d.kind, method: d.method, to: d.to, ok: r.ok === true, after: r.after ?? null, error: r.error ?? null };
    const what = d.kind === "park-once" ? "whether the pointer is hidden cannot be read" : "the pointer was showing on the Go";
    if (r.ok) this.logger?.info(`${what}: moved it to the right edge (try ${tryNo}, ${d.method})`);
    else this.logger?.warn(`${what}: could not move it to the right edge (try ${tryNo}, ${d.method}): ${r.error}`);
    if (t.settleMs > 0) await new Promise((res) => setTimeout(res, t.settleMs));
    await this.freshPoll();
  }

  delay() {
    const steps = this.timing.relaunchDelaysMs;
    return steps[Math.max(0, Math.min(this.failures - 1, steps.length - 1))];
  }

  async relaunch(d) {
    this.relaunches += 1;
    this.failures += 1;
    this.lastReason = d.reason;
    if (d.kind === "not-exact" && !this.headless) {
      this.strategyIndex = (this.strategyIndex + 1) % STRATEGY_ORDER.length;
    }
    const delay = this.delay();
    this.logger?.warn(`relaunching Chrome: ${d.reason}; next try in ${Math.round(delay / 1000)} s with strategy ${this.strategy()}`);
    await this.kill(d.reason);
    this.nextLaunchAt = Date.now() + delay;
    this.state = "waiting";
  }

  async kill(reason) {
    if (!this.proc || !this.pid) return;
    this.killing = true;
    const pid = this.pid;
    this.log?.write(`--- closing Chrome (pid ${pid}): ${reason}`);
    try {
      await stopTree(pid, { timeoutMs: 6000 });
      for (let i = 0; i < 40 && this.proc; i++) await new Promise((r) => setTimeout(r, 50));
    } finally {
      this.proc = null;
      this.pid = null;
      this.killing = false;
    }
  }

  async stop() {
    this.stopping = true;
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    if (this.pollTimer) clearTimeout(this.pollTimer);
    await this.kill("the frame is stopping");
    if (this.headless) fs.rmSync(this.profileDir, { recursive: true, force: true });
    this.state = this.enabled ? "stopped" : "off";
  }

  status(now = Date.now()) {
    const hb = this.lastHeartbeat;
    return {
      enabled: this.enabled,
      mode: !this.enabled ? "off" : this.headless ? "headless" : "window",
      state: this.state,
      note: this.note,
      pid: this.pid,
      url: this.url,
      profileDir: this.profileDir,
      strategy: this.headless ? "headless" : this.strategy(),
      args: this.lastArgs ? this.lastArgs.map((a) => a.replace(/t=[A-Za-z0-9_-]+/, "t=…")) : null,
      forcedStrategy: this.forceStrategy,
      otherPage: this.otherHeartbeat
        ? { agoMs: now - this.otherHeartbeat.at, window: this.otherHeartbeat.window, hologram: this.otherHeartbeat.hologram }
        : null,
      launches: this.launches,
      relaunches: this.relaunches,
      lastRelaunchReason: this.lastReason,
      launchedAt: this.launchedAt,
      nextLaunchInMs: this.proc === null && this.nextLaunchAt > now ? this.nextLaunchAt - now : null,
      go: this.go,
      screens: this.screens,
      screenError: this.screenError,
      locked: this.locked,
      front:
        this.headless || !this.pid
          ? null
          : {
              inFront: this.inFront,
              showingOnGo: this.kioskShowing,
              fullScreen: this.kioskFullScreen,
              kioskFrontmost: this.kioskFrontmost,
              frontmost: this.frontmost,
              onlyScreen: this.onlyScreen,
              notInFrontForMs: this.notInFrontSince ? now - this.notInFrontSince : null,
              activations: this.activations,
              lastActivation: this.lastActivation,
              pageVisible: this.pageVisible,
              // The system pointer: hidden (true), showing (false) or not readable (null).
              // Shown in the text status only while the Go is the only screen.
              pointerHidden: this.cursorHidden,
              pointer: this.pointer,
              pointerMoves: this.pointerMoves,
              lastPointerMove: this.lastPointerMove,
            },
      heartbeat: {
        lastAgoMs: this.lastHeartbeatAt ? now - this.lastHeartbeatAt : null,
        anyAgoMs: this.lastAnyHeartbeatAt ? now - this.lastAnyHeartbeatAt : null,
        pixelExact: hb?.window?.pixelExact ?? null,
        notExactForMs: this.notExactSince ? now - this.notExactSince : null,
      },
    };
  }
}
