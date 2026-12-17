import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { toSaved } from "../get-calibration.mjs";

const example = JSON.parse(readFileSync(new URL("../../living-frame/src/calibration/saved-calibration.example.json", import.meta.url), "utf8")).calibration;

test("a Go's visual.json is saved as the page reads it", () => {
  const s = toSaved(JSON.stringify(example), "test");
  assert.equal(s.source, "test");
  assert.equal(s.calibration.pitch.value, example.pitch.value);
});

test("a broken, incomplete or other display's calibration is refused", () => {
  assert.throws(() => toSaved("nope", "t"), /not JSON/);
  assert.throws(() => toSaved(JSON.stringify({ ...example, pitch: {} }), "t"), /no usable pitch/);
  assert.throws(() => toSaved(JSON.stringify({ ...example, screenW: { value: 3840 } }), "t"), /made for the Go/);
});
