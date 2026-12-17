import assert from "node:assert/strict";
import { test } from "node:test";
import { arrangementKey, cursorHiddenFrom, describeScreen, findGo, isGoName, kioskOnGo, movePointer, moveRequest, primaryScreen, toTopLeft } from "../lib/screens.mjs";

// What AppKit reported on 2026-11-27 with the lid open (Go to the left of the laptop).
const LID_OPEN = [
  { name: "Built-in Retina Display", x: 0, y: 0, w: 1710, h: 1107, scale: 2 },
  { name: "LKG-E00000", x: -1440, y: -1453, w: 1440, h: 2560, scale: 1 },
];

test("lid open, Go on the left: Chrome position is (-1440, 0)", () => {
  const go = findGo(LID_OPEN);
  assert.deepEqual(
    { left: go.left, top: go.top, width: go.width, height: go.height, scale: go.scale },
    { left: -1440, top: 0, width: 1440, height: 2560, scale: 1 },
  );
  assert.equal(go.name, "LKG-E00000");
});

test("lid shut: the Go is the only screen, at (0, 0)", () => {
  const go = findGo([{ name: "LKG-E00000", x: 0, y: 0, w: 1440, h: 2560, scale: 1 }]);
  assert.equal(go.left, 0);
  assert.equal(go.top, 0);
  assert.equal(go.primary, true);
});

test("Go on the right, bottoms aligned: top is above the laptop screen's top", () => {
  const go = findGo([
    { name: "Built-in Retina Display", x: 0, y: 0, w: 1710, h: 1107, scale: 2 },
    { name: "LKG-E00000", x: 1710, y: 0, w: 1440, h: 2560, scale: 1 },
  ]);
  assert.equal(go.left, 1710);
  assert.equal(go.top, 1107 - 2560);
});

test("Go as primary with the laptop beside it: laptop converts relative to the Go", () => {
  const conv = toTopLeft([
    { name: "LKG-E00000", x: 0, y: 0, w: 1440, h: 2560, scale: 1 },
    { name: "Built-in Retina Display", x: 1440, y: 1453, w: 1710, h: 1107, scale: 2 },
  ]);
  assert.equal(conv[0].top, 0);
  assert.equal(conv[1].left, 1440);
  assert.equal(conv[1].top, 2560 - (1453 + 1107));
});

test("the primary screen is the one at (0, 0) even if not listed first", () => {
  const p = primaryScreen([
    { name: "A", x: -100, y: 0, w: 100, h: 100 },
    { name: "B", x: 0, y: 0, w: 200, h: 300 },
  ]);
  assert.equal(p.name, "B");
});

test("no LKG screen: no Go", () => {
  assert.equal(findGo([{ name: "Built-in Retina Display", x: 0, y: 0, w: 1710, h: 1107, scale: 2 }]), null);
  assert.equal(findGo([]), null);
  assert.equal(isGoName("DELL U2720Q"), false);
  assert.equal(isGoName("LKG-E00000"), true);
});

test("describeScreen in plain words", () => {
  assert.equal(describeScreen(findGo(LID_OPEN)), "LKG-E00000, 1440 x 2560 at -1440, 0");
  assert.equal(describeScreen(null), "none");
});

const GO = { name: "LKG-E00000", left: -1440, top: 0, width: 1440, height: 2560, scale: 1 };

test("kiosk on the Go: a full-screen Chrome owns two Go-sized windows; either on screen means showing", () => {
  // Measured: one of the pair is on screen while the kiosk's Space shows.
  assert.deepEqual(kioskOnGo([{ x: -1440, y: 0, w: 1440, h: 2560, onscreen: false }, { x: -1440, y: 0, w: 1440, h: 2560, onscreen: true }], GO), { found: true, fullScreen: true, showing: true });
  assert.deepEqual(kioskOnGo([{ x: -1440, y: 0, w: 1440, h: 2560, onscreen: false }], GO), { found: true, fullScreen: true, showing: false });
});

test("kiosk on the Go: a plain window that never went full screen is reported as such", () => {
  // Measured: Chrome opened while another app's full-screen Space showed on the Go.
  assert.deepEqual(kioskOnGo([{ x: -1440, y: 30, w: 1200, h: 1029, onscreen: false }], GO), { found: true, fullScreen: false, showing: false });
  assert.deepEqual(kioskOnGo([{ x: 0, y: 0, w: 1710, h: 1107, onscreen: true }], GO), { found: false, fullScreen: false, showing: null }, "a window on the laptop screen does not count");
  assert.deepEqual(kioskOnGo([], GO), { found: false, fullScreen: false, showing: null });
  assert.deepEqual(kioskOnGo([{ x: 0, y: 0, w: 1440, h: 2560, onscreen: true }], { ...GO, left: 0 }), { found: true, fullScreen: true, showing: true }, "lid shut: Go at 0, 0");
});

test("arrangement key changes when the lid is shut or opened, not otherwise", () => {
  const open1 = arrangementKey(LID_OPEN);
  assert.equal(arrangementKey([...LID_OPEN].reverse()), open1, "order does not matter");
  const shut = arrangementKey([{ name: "LKG-E00000", x: 0, y: 0, w: 1440, h: 2560, scale: 1 }]);
  assert.notEqual(shut, open1);
  assert.equal(shut, "LKG-E00000@0,0,1440x2560");
});

test("pointer hidden or not, from the size of the system pointer's image", () => {
  // Measured: over the kiosk page Chrome shows a 1 x 1 empty image; the owner's arrow is 28 x 40.
  assert.equal(cursorHiddenFrom({ w: 1, h: 1 }), true);
  assert.equal(cursorHiddenFrom({ w: 2, h: 2 }), true);
  assert.equal(cursorHiddenFrom({ w: 0, h: 0 }), true);
  assert.equal(cursorHiddenFrom({ w: 28, h: 40 }), false);
  assert.equal(cursorHiddenFrom({ w: 3, h: 1 }), false);
  assert.equal(cursorHiddenFrom({ w: 1, h: 3 }), false);
  assert.equal(cursorHiddenFrom(null), null, "not readable");
  assert.equal(cursorHiddenFrom(undefined), null);
  assert.equal(cursorHiddenFrom({ w: NaN, h: 1 }), null);
  assert.equal(cursorHiddenFrom({ w: "1", h: "1" }), null);
});

test("the display number is carried into top-left coordinates (for moving the pointer)", () => {
  const go = findGo([
    { name: "Built-in Retina Display", id: 1, x: 0, y: 0, w: 1710, h: 1107, scale: 2 },
    { name: "LKG-E00000", id: 2, x: -1440, y: -1453, w: 1440, h: 2560, scale: 1 },
  ]);
  assert.equal(go.id, 2);
  assert.equal(findGo(LID_OPEN).id, null, "unknown when the check did not read it");
});

test("the move request is one argument that osascript cannot take for an option", () => {
  // Found live: a bare "-1" (the Go's right edge with the lid open) made osascript refuse to run.
  const r = moveRequest({ x: -1, y: 2400.4, method: "display", displayId: 2 });
  assert.ok(!r.startsWith("-"));
  assert.deepEqual(JSON.parse(r), { x: -1, y: 2400, method: "display", displayId: 2 });
  assert.equal(JSON.parse(moveRequest({ x: 5, y: 6, method: "warp" })).displayId, 0);
});

test("moving the pointer: bad requests are refused before anything runs", async () => {
  assert.deepEqual(await movePointer({ x: NaN, y: 1 }), { ok: false, after: null, error: "no position to move the pointer to" });
  assert.match((await movePointer({ x: 1, y: 1, method: "teleport" })).error, /unknown way/);
  assert.equal((await movePointer({ x: 1, y: 1, method: "display" })).error, "the display number is not known");
  assert.equal((await movePointer({ x: 1, y: 1, method: "display", displayId: 0 })).ok, false);
});
