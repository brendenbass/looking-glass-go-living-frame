// Finding the Looking Glass Go among the Mac's screens, and whether the kiosk window is the
// thing it shows, without any permission prompt.
//
// AppKit (NSScreen) gives frames with the origin at the bottom-left of the primary screen
// and y going up. Chrome's --window-position wants the origin at the top-left of the
// primary screen and y going down: x stays, top = primaryHeight - (y + h).
//
// One osascript call per check reads:
// - the screens (NSScreen),
// - whether the session's screen is locked (CGSessionCopyCurrentDictionary): a locked Mac
//   shows the lock screen on every display, the Go included,
// - the frontmost application (NSWorkspace),
// - the kiosk Chrome's windows (CGWindowListCopyWindowInfo, owner PID, bounds and the
//   "on screen" flag only; these need no Screen Recording permission, window titles would).
//   A full-screen window whose Space is not the one showing reports "on screen" false.
// - the pointer: where it is (NSEvent.mouseLocation, turned into top-left coordinates) and
//   the size of the image the whole system is showing for it (NSCursor.currentSystemCursor).
//   Measured 2026-11-27: over the kiosk page (cursor: none) that image is 1 x 1; the owner's
//   arrow is 28 x 40. Only the size is read here; looking at its pixels is too slow per check.

import { BIN } from "./config.mjs";
import { run } from "./procs.mjs";

const JXA = `function run(argv) {
ObjC.import("AppKit"); ObjC.import("CoreGraphics"); ObjC.import("Foundation");
var kioskPid = Number(argv[0] || 0);
var s = $.NSScreen.screens; var out = []; var primaryH = null;
for (var i = 0; i < s.count; i++) {
  var sc = s.objectAtIndex(i); var f = sc.frame; var id = null;
  try { id = sc.deviceDescription.objectForKey("NSScreenNumber").unsignedIntValue; } catch (e) {}
  if (f.origin.x === 0 && f.origin.y === 0) primaryH = f.size.height;
  out.push({ name: ObjC.unwrap(sc.localizedName), id: typeof id === "number" ? id : null, x: f.origin.x, y: f.origin.y, w: f.size.width, h: f.size.height, scale: sc.backingScaleFactor });
}
if (primaryH === null && out.length > 0) primaryH = out[0].h;
var pointer = null;
try {
  var p = $.NSEvent.mouseLocation;
  if (primaryH !== null) pointer = { x: Math.round(p.x), y: Math.round(primaryH - p.y) };
} catch (e) {}
var cursor = null;
try {
  var c = $.NSCursor.currentSystemCursor;
  if (c && !c.isNil()) { var sz = c.image.size; cursor = { w: sz.width, h: sz.height }; }
} catch (e) {}
var locked = null, onConsole = null;
try {
  var d = ObjC.castRefToObject($.CGSessionCopyCurrentDictionary());
  var l = d.objectForKey("CGSSessionScreenIsLocked"); locked = l ? Boolean(ObjC.unwrap(l)) : false;
  var c = d.objectForKey("kCGSSessionOnConsoleKey"); onConsole = c ? Boolean(ObjC.unwrap(c)) : null;
} catch (e) {}
var front = null;
try {
  var a = $.NSWorkspace.sharedWorkspace.frontmostApplication;
  if (a && !a.isNil()) front = { pid: a.processIdentifier, name: ObjC.unwrap(a.localizedName) };
} catch (e) {}
var wins = [];
if (kioskPid > 0) {
  try {
    var list = ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionAll, 0));
    for (var j = 0; j < list.count; j++) {
      var w = list.objectAtIndex(j);
      if (w.objectForKey("kCGWindowOwnerPID").js !== kioskPid) continue;
      if (w.objectForKey("kCGWindowLayer").js !== 0) continue;
      var b = w.objectForKey("kCGWindowBounds");
      var on = w.objectForKey("kCGWindowIsOnscreen");
      var bw = b.objectForKey("Width").js, bh = b.objectForKey("Height").js;
      if (bw < 200 || bh < 200) continue;
      wins.push({ id: w.objectForKey("kCGWindowNumber").js, onscreen: on ? Boolean(on.js) : false, x: b.objectForKey("X").js, y: b.objectForKey("Y").js, w: bw, h: bh });
    }
  } catch (e) {}
}
return JSON.stringify({ screens: out, locked: locked, onConsole: onConsole, frontmost: front, kioskWindows: wins, pointer: pointer, cursor: cursor });
}`;

const EMPTY = { screens: [], locked: null, onConsole: null, frontmost: null, kioskWindows: [], pointer: null, cursor: null };

function point(p) {
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : null;
}

function size(c) {
  return c && Number.isFinite(c.w) && Number.isFinite(c.h) ? { w: c.w, h: c.h } : null;
}

/**
 * Asks macOS for the screens, the lock state, the frontmost app, the pointer and (when
 * kioskPid is given) that process's windows.
 * Resolves to { ok, screens, locked, onConsole, frontmost, kioskWindows, pointer, cursor, error }:
 * pointer { x, y } in top-left coordinates or null; cursor { w, h } (points) or null.
 */
export async function queryScreens({ kioskPid = 0 } = {}) {
  const r = await run(BIN.osascript, ["-l", "JavaScript", "-e", JXA, String(kioskPid || 0)], { timeoutMs: 5000 });
  if (!r.ok) return { ok: false, ...EMPTY, error: (r.stderr || String(r.error?.message ?? "osascript failed")).trim().slice(0, 200) };
  try {
    const data = JSON.parse(r.stdout.trim());
    if (!data || !Array.isArray(data.screens)) throw new Error("not a list");
    return {
      ok: true,
      screens: data.screens,
      locked: data.locked,
      onConsole: data.onConsole,
      frontmost: data.frontmost ?? null,
      kioskWindows: Array.isArray(data.kioskWindows) ? data.kioskWindows : [],
      pointer: point(data.pointer),
      cursor: size(data.cursor),
      error: null,
    };
  } catch (err) {
    return { ok: false, ...EMPTY, error: `could not read the screen list (${err.message})` };
  }
}

/**
 * Whether the system is hiding the pointer, from the size of the image it shows. Pure.
 * A page with cursor: none makes Chrome show a 1 x 1 image with nothing in it; every real
 * pointer is far bigger. Returns true, false, or null when the size could not be read.
 */
export function cursorHiddenFrom(cursor, maxPoints = 2) {
  const c = size(cursor);
  if (!c) return null;
  return c.w <= maxPoints && c.h <= maxPoints;
}

// Moves the pointer without any permission prompt (measured 2026-11-27).
// "warp": CGWarpMouseCursorPosition, global top-left coordinates.
// "display": CGDisplayMoveCursorToPoint, relative to that display's top-left corner
// (CGDisplayBounds gives the corner in the same global coordinates).
// Reads the position back afterwards, the same way the check does.
// The request is one JSON argument: osascript takes a bare negative number such as "-1" (the
// Go's right edge with the lid open) for one of its own options and refuses to run.
const MOVE_JXA = `function run(argv) {
ObjC.import("AppKit"); ObjC.import("CoreGraphics");
var a = JSON.parse(argv[0]);
var x = Number(a.x), y = Number(a.y), method = String(a.method), id = Number(a.displayId || 0);
var result;
if (method === "display") {
  var b = $.CGDisplayBounds(id);
  if (b.size.width <= 0 || b.size.height <= 0) return JSON.stringify({ result: null, error: "no display with number " + id });
  result = $.CGDisplayMoveCursorToPoint(id, { x: x - b.origin.x, y: y - b.origin.y });
} else {
  result = $.CGWarpMouseCursorPosition({ x: x, y: y });
}
delay(0.1);
var after = null;
try {
  var s = $.NSScreen.screens; var ph = null;
  for (var i = 0; i < s.count; i++) { var f = s.objectAtIndex(i).frame; if (f.origin.x === 0 && f.origin.y === 0) ph = f.size.height; }
  if (ph === null && s.count > 0) ph = s.objectAtIndex(0).frame.size.height;
  var p = $.NSEvent.mouseLocation;
  if (ph !== null) after = { x: Math.round(p.x), y: Math.round(ph - p.y) };
} catch (e) {}
return JSON.stringify({ result: Number(result), after: after });
}`;

export const POINTER_METHODS = ["warp", "display"];

/** The single argument given to the move script. Pure. Never starts with "-". */
export function moveRequest({ x, y, method, displayId = null }) {
  return JSON.stringify({ x: Math.round(x), y: Math.round(y), method, displayId: displayId ?? 0 });
}

/**
 * Moves the pointer to (x, y) in global top-left coordinates.
 * method "warp" or "display"; "display" needs displayId (NSScreenNumber of the screen the
 * point is on). Resolves to { ok, after, error } with after the position read back, or null.
 */
export async function movePointer({ x, y, method = "warp", displayId = null } = {}) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, after: null, error: "no position to move the pointer to" };
  if (!POINTER_METHODS.includes(method)) return { ok: false, after: null, error: `unknown way to move the pointer: ${method}` };
  if (method === "display" && !(Number.isInteger(displayId) && displayId > 0)) return { ok: false, after: null, error: "the display number is not known" };
  const args = ["-l", "JavaScript", "-e", MOVE_JXA, moveRequest({ x, y, method, displayId })];
  const r = await run(BIN.osascript, args, { timeoutMs: 5000 });
  if (!r.ok) return { ok: false, after: null, error: (r.stderr || String(r.error?.message ?? "osascript failed")).trim().slice(0, 200) };
  try {
    const d = JSON.parse(r.stdout.trim());
    const after = point(d.after);
    if (d.error) return { ok: false, after, error: d.error };
    if (d.result !== 0) return { ok: false, after, error: `${method === "display" ? "CGDisplayMoveCursorToPoint" : "CGWarpMouseCursorPosition"} returned ${d.result}` };
    return { ok: true, after, error: null };
  } catch (err) {
    return { ok: false, after: null, error: `could not read the answer (${err.message})` };
  }
}

// Brings one process to the front. NSRunningApplication by PID: never by application name,
// because the owner's own Chrome is the same application. Needs no Accessibility permission.
const ACTIVATE_JXA = `function run(argv) {
ObjC.import("AppKit");
var pid = Number(argv[0]); var settle = Number(argv[1] || 0);
var app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(pid);
if (!app || app.isNil()) return JSON.stringify({ found: false, returned: false, frontmost: null });
var ok = app.activateWithOptions($.NSApplicationActivateAllWindows | $.NSApplicationActivateIgnoringOtherApps);
if (settle > 0) delay(settle / 1000);
var a = $.NSWorkspace.sharedWorkspace.frontmostApplication;
var front = (a && !a.isNil()) ? { pid: a.processIdentifier, name: ObjC.unwrap(a.localizedName) } : null;
return JSON.stringify({ found: true, returned: Boolean(ok), frontmost: front });
}`;

/** Activates the app with this PID. Resolves to { ok, found, returned, frontmost, error }. */
export async function activatePid(pid, { settleMs = 600 } = {}) {
  if (!Number.isInteger(pid) || pid <= 1) return { ok: false, found: false, returned: false, frontmost: null, error: "no such process" };
  const r = await run(BIN.osascript, ["-l", "JavaScript", "-e", ACTIVATE_JXA, String(pid), String(settleMs)], { timeoutMs: 5000 + settleMs });
  if (!r.ok) return { ok: false, found: null, returned: false, frontmost: null, error: (r.stderr || "osascript failed").trim().slice(0, 200) };
  try {
    const d = JSON.parse(r.stdout.trim());
    return { ok: true, ...d, error: null };
  } catch (err) {
    return { ok: false, found: null, returned: false, frontmost: null, error: err.message };
  }
}

/** The primary screen is the one AppKit puts at (0, 0); NSScreen.screens[0] otherwise. */
export function primaryScreen(screens) {
  return screens.find((s) => s.x === 0 && s.y === 0) ?? screens[0] ?? null;
}

/** Converts AppKit frames to Chrome's top-left coordinates. */
export function toTopLeft(screens) {
  const primary = primaryScreen(screens);
  if (!primary) return [];
  return screens.map((s) => ({
    name: s.name,
    id: Number.isInteger(s.id) ? s.id : null,
    left: Math.round(s.x),
    top: Math.round(primary.h - (s.y + s.h)),
    width: Math.round(s.w),
    height: Math.round(s.h),
    scale: s.scale,
    primary: s === primary,
  }));
}

export function isGoName(name) {
  return typeof name === "string" && /LKG/.test(name);
}

/** The Go in top-left coordinates, or null when no screen name contains "LKG". */
export function findGo(screens) {
  const converted = toTopLeft(screens);
  return converted.find((s) => isGoName(s.name)) ?? null;
}

/** A short text that changes whenever the screens are added, removed or moved. */
export function arrangementKey(screens) {
  return toTopLeft(screens)
    .map((s) => `${s.name}@${s.left},${s.top},${s.width}x${s.height}`)
    .sort()
    .join("|");
}

/**
 * Whether the kiosk window is the one showing on the Go. Pure.
 * windows: the kiosk process's windows in top-left coordinates (CGWindowList).
 * A full-screen Chrome owns two Go-sized windows; only one of them is "on screen" while its
 * Space is showing, so any match on screen counts. A kiosk window on the Go that is not full
 * screen (Chrome opened behind another app's full-screen Space) is reported with
 * fullScreen false. Returns { found, fullScreen, showing } with showing null when the
 * kiosk has no window on the Go at all.
 */
export function kioskOnGo(windows, go, tolerance = 2) {
  if (!go || !Array.isArray(windows) || windows.length === 0) return { found: false, fullScreen: false, showing: null };
  const near = (a, b) => Math.abs(a - b) <= tolerance;
  const full = windows.filter((x) => near(x.x, go.left) && near(x.y, go.top) && near(x.w, go.width) && near(x.h, go.height));
  if (full.length > 0) return { found: true, fullScreen: true, showing: full.some((x) => x.onscreen) };
  const onGo = windows.filter((x) => x.x < go.left + go.width && x.x + x.w > go.left && x.y < go.top + go.height && x.y + x.h > go.top);
  if (onGo.length > 0) return { found: true, fullScreen: false, showing: onGo.some((x) => x.onscreen) };
  return { found: false, fullScreen: false, showing: null };
}

export function describeScreen(s) {
  if (!s) return "none";
  return `${s.name}, ${s.width} x ${s.height} at ${s.left}, ${s.top}${s.scale && s.scale !== 1 ? ` (scale ${s.scale})` : ""}`;
}
