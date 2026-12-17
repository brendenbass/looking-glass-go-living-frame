// film-view.mjs films the village exactly as before the nativity was added, and the nativity with its own settings.
//   node --test snow-globe/tools/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { CLIP_LIMITS, SCENES, builtScene, clipLimit, overLimit, takeSettings } from "../film-lib.mjs";

// the page settings in the village's own reports, filmed on 4 Dec (loops/out/snow-globe/mountain-view/{night,day,cost}/*-report.json)
const VILLAGE = [
  [{ page: "scene=globe&framing=mountain&slope=near&time=night", arrive: 8, loop: 16, leave: 7 }, "scene=globe&framing=mountain&slope=near&time=night&globeArriveS=8&globeLeaveS=7&globeLoopS=16"],
  [{ page: "scene=globe&framing=mountain&slope=near&time=day", arrive: 8, loop: 16, leave: 7 }, "scene=globe&framing=mountain&slope=near&time=day&globeArriveS=8&globeLeaveS=7&globeLoopS=16"],
  [{ page: "scene=globe&framing=mountain&slope=near&time=night", arrive: 8, loop: 16, leave: 7, cost: true }, "scene=globe&framing=mountain&slope=near&time=night"],
];

test("the village (no --scene) gets exactly the settings its clips were filmed with", () => {
  for (const [o, want] of VILLAGE) assert.equal(takeSettings(o), want);
  for (const [o, want] of VILLAGE) assert.equal(takeSettings({ ...o, scene: "globe" }), want);
});

test("the nativity gets its own settings", () => {
  assert.equal(takeSettings({ scene: "nativity", page: "scene=nativity", arrive: 8, loop: 16, leave: 7 }), "scene=nativity&nativityArriveS=8&nativityLeaveS=7&nativityLoopS=16");
  assert.equal(takeSettings({ scene: "nativity", page: "scene=nativity", arrive: 8, loop: 16, leave: 7, cost: true }), "scene=nativity");
});

test("an unknown scene is refused", () => {
  assert.throws(() => takeSettings({ scene: "crib", page: "", arrive: 1, loop: 12, leave: 1 }), /unknown --scene crib/);
});

test("the report reads what the page built for the scene filmed", () => {
  const info = { scene: { globe: { status: "ready", built: { a: 1 } }, nativity: { status: "ready", built: { b: 2 } } } };
  assert.deepEqual(builtScene(info), info.scene.globe);
  assert.deepEqual(builtScene(info, "nativity"), info.scene.nativity);
  assert.equal(builtScene({ scene: {} }, "nativity"), null);
  assert.deepEqual(Object.keys(SCENES), ["globe", "nativity"]);
});

test("the tool says so when a clip is over its limit: any clip 110 Mbit/s since 17 Dec", () => {
  assert.deepEqual(CLIP_LIMITS, { staying: 110, moving: 110 });
  assert.equal(clipLimit("02-nativity-stay.mp4"), 110);
  assert.equal(clipLimit("nativity-staying-2s.mp4"), 110);
  assert.equal(clipLimit("01-nativity-arrive.mp4"), 110);
  assert.equal(clipLimit("03-nativity-leave.mp4"), 110);
  assert.equal(overLimit({ name: "02-nativity-stay.mp4", mbits: 110 }), null);
  assert.match(overLimit({ name: "02-nativity-stay.mp4", mbits: 110.1 }), /OVER its limit: 110.1 Mbit\/s, at most 110/);
  assert.equal(overLimit({ name: "01-nativity-arrive.mp4", mbits: 109.9 }), null);
  assert.match(overLimit({ name: "03-nativity-leave.mp4", mbits: 111 }), /OVER its limit/);
});
