import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { cameraConfigFromValues, parseEnvText, readCameraConfig } from "../lib/envfile.mjs";

test("comments, blank lines, export, quotes", () => {
  const { values, warnings } = parseEnvText(
    [
      "# a comment",
      "",
      "A=1",
      "export B=two",
      'C="quoted value"',
      "D='single'",
      "E=value # trailing comment",
      "F=has#hash",
      'G="esc \\" quote"',
    ].join("\n"),
  );
  assert.deepEqual(values, { A: "1", B: "two", C: "quoted value", D: "single", E: "value", F: "has#hash", G: 'esc " quote' });
  assert.deepEqual(warnings, []);
});

test("bad lines are skipped with a warning that never shows the value", () => {
  const { values, warnings } = parseEnvText("just text\n1BAD=secret-value\nGOOD=x\nGOOD=y\r\n");
  assert.deepEqual(values, { GOOD: "y" });
  assert.equal(warnings.length, 3);
  for (const w of warnings) assert.ok(!w.includes("secret-value"), w);
});

test("camera settings: main, fallback and field of view", () => {
  const c = cameraConfigFromValues({
    CAMERA_RTSP_URL: "rtsp://admin:pw123@192.168.1.50:8554/ch2",
    CAMERA_RTSP_URL_FALLBACK: "rtsp://admin:pw123@192.168.1.50:8554/ch3",
    CAMERA_FOV_DEG: "110",
  });
  assert.equal(c.configured, true);
  assert.equal(c.main.display, "rtsp://***@192.168.1.50:8554/ch2");
  assert.equal(c.fallback.display, "rtsp://***@192.168.1.50:8554/ch3");
  assert.equal(c.fovDeg, 110);
  assert.ok(c.secrets.includes("pw123"));
  assert.deepEqual(c.problems, []);
});

test("camera settings: problems in plain words, never with the password", () => {
  const c = cameraConfigFromValues({ CAMERA_RTSP_URL: "http://admin:pw123@1.2.3.4/x", CAMERA_FOV_DEG: "wide", EXTRA: "1" });
  assert.equal(c.configured, false);
  assert.ok(c.problems.some((p) => p.includes("rtsp://")));
  assert.ok(c.problems.some((p) => p.includes("CAMERA_FOV_DEG")));
  assert.ok(c.notes.some((n) => n.includes("EXTRA")));
  for (const p of [...c.problems, ...c.notes]) assert.ok(!p.includes("pw123"), p);
  assert.equal(cameraConfigFromValues({}).problems[0], "CAMERA_RTSP_URL is empty or missing");
});

test("no password is noted (the G100 needs one)", () => {
  const c = cameraConfigFromValues({ CAMERA_RTSP_URL: "rtsp://192.168.1.50:8554/ch2" });
  assert.equal(c.configured, true);
  assert.ok(c.notes.some((n) => n.includes("no password")));
});

test("a missing camera file just means no camera", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frame-env-"));
  try {
    const none = readCameraConfig(path.join(dir, "camera.local.env"));
    assert.equal(none.present, false);
    assert.equal(none.configured, false);
    fs.writeFileSync(path.join(dir, "camera.local.env"), "CAMERA_RTSP_URL=rtsp://u:p4ss@10.1.1.1:8554/ch2\n");
    const some = readCameraConfig(path.join(dir, "camera.local.env"));
    assert.equal(some.present, true);
    assert.equal(some.configured, true);
    assert.equal(some.main.url, "rtsp://u:p4ss@10.1.1.1:8554/ch2");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the example file parses and is not a usable camera by itself", () => {
  const ex = readCameraConfig(new URL("../camera.example.env", import.meta.url).pathname);
  assert.equal(ex.present, true);
  // The example's address is a placeholder; it must still parse cleanly.
  assert.deepEqual(ex.problems, []);
  assert.equal(ex.main.display.startsWith("rtsp://***@"), true);
});
