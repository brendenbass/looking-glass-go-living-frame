import assert from "node:assert/strict";
import { test } from "node:test";
import { CameraRelay, chooseSource, decideRelayMode, explainCameraError, fakeCameraArgs, probeArgs, stallReason, workerArgs } from "../lib/camera.mjs";
import { CAMERA_TIMING, RELAY } from "../lib/config.mjs";
import { mediamtxEnv, mediamtxYaml } from "../lib/mediamtx.mjs";

const V = (codec, extra = {}) => ({ codec_type: "video", codec_name: codec, width: 1280, height: 720, ...extra });
const A = (codec, extra = {}) => ({ codec_type: "audio", codec_name: codec, sample_rate: "16000", channels: 1, ...extra });

test("H.264 with AAC: picture copied, sound converted to Opus", () => {
  const d = decideRelayMode([V("h264"), A("aac")]);
  assert.equal(d.mode, "convert");
  assert.equal(d.video, "copy");
  assert.equal(d.audio, "opus");
});

test("H.264 with Opus, G.711 at 8 kHz, or no sound: served as it is", () => {
  assert.equal(decideRelayMode([V("h264"), A("opus", { sample_rate: "48000" })]).mode, "passthrough");
  assert.equal(decideRelayMode([V("h264"), A("pcm_mulaw", { sample_rate: "8000" })]).mode, "passthrough");
  assert.equal(decideRelayMode([V("h264"), A("pcm_alaw", { sample_rate: "8000" })]).mode, "passthrough");
  const none = decideRelayMode([V("h264")]);
  assert.equal(none.mode, "passthrough");
  assert.equal(none.audio, "none");
});

test("G.711 at 16 kHz is not valid WebRTC G.711: converted", () => {
  assert.equal(decideRelayMode([V("h264"), A("pcm_mulaw", { sample_rate: "16000" })]).audio, "opus");
});

test("H.265 picture: re-encoded to H.264", () => {
  const d = decideRelayMode([V("hevc"), A("aac")]);
  assert.equal(d.video, "encode");
  assert.equal(d.audio, "opus");
  const d2 = decideRelayMode([V("hevc"), A("opus")]);
  assert.equal(d2.audio, "copy");
});

test("no picture: not usable", () => {
  const d = decideRelayMode([A("aac")]);
  assert.equal(d.ok, false);
  assert.equal(decideRelayMode(undefined).ok, false);
});

test("worker arguments for each mode", () => {
  const pass = workerArgs({ mode: "passthrough", video: "copy", audio: "none" });
  assert.deepEqual(pass.slice(-3), ["-f", "null", "-"]);
  assert.ok(pass.includes(`rtsp://127.0.0.1:${RELAY.rtspPort}/${RELAY.rawPath}`));
  const conv = workerArgs({ mode: "convert", video: "copy", audio: "opus" });
  assert.ok(conv.includes("libopus"));
  assert.equal(conv[conv.indexOf("-ar") + 1], "48000");
  assert.equal(conv[conv.indexOf("-ac") + 1], "1");
  assert.equal(conv.at(-1), `rtsp://127.0.0.1:${RELAY.rtspPort}/${RELAY.pagePath}`);
  assert.equal(conv[conv.indexOf("-rtsp_transport") + 1], "tcp");
  const enc = workerArgs({ mode: "convert", video: "encode", audio: "none" });
  assert.ok(enc.includes("h264_videotoolbox"));
  assert.equal(enc[enc.indexOf("-bf") + 1], "0");
  assert.ok(enc.includes("-an"));
  for (const args of [pass, conv, enc, probeArgs()]) assert.ok(!args.join(" ").includes("@"), "no credentials in local reads");
});

test("fake camera: 1280x720 at 15 fps, H.264 baseline without B-frames, keyframe every second, AAC sound", () => {
  const args = fakeCameraArgs({ startEpochMs: 1_795_814_000_000, publishUrl: "rtsp://127.0.0.1:18554/fake" });
  const s = args.join(" ");
  assert.match(s, /testsrc=size=1280x720:rate=15/);
  assert.equal(args[args.indexOf("-profile:v") + 1], "baseline");
  assert.equal(args[args.indexOf("-bf") + 1], "0");
  assert.equal(args[args.indexOf("-g") + 1], "15");
  assert.equal(args[args.indexOf("-c:a") + 1], "aac");
  assert.match(s, /aevalsrc=.*lt\(mod\(t,1\),0\.5\)/);
  assert.match(s, /1795814000000\+T\*1000/);
  assert.equal(args.filter((a) => a === "-readrate_initial_burst").length, 3);
  assert.equal(args.at(-1), "rtsp://127.0.0.1:18554/fake");
});

test("fallback: after 3 failures on main, then back to main after the hold", () => {
  const t = CAMERA_TIMING;
  assert.equal(chooseSource({ current: "main", failures: 3, hasFallback: false, fallbackSince: null, now: 0 }).source, "main");
  assert.equal(chooseSource({ current: "main", failures: 2, hasFallback: true, fallbackSince: null, now: 0 }).source, "main");
  assert.equal(chooseSource({ current: "main", failures: 3, hasFallback: true, fallbackSince: null, now: 0 }).source, "fallback");
  assert.equal(chooseSource({ current: "fallback", failures: 0, hasFallback: true, fallbackSince: 0, now: t.fallbackHoldMs - 1 }).source, "fallback");
  assert.equal(chooseSource({ current: "fallback", failures: 0, hasFallback: true, fallbackSince: 0, now: t.fallbackHoldMs }).source, "main");
  assert.equal(chooseSource({ current: "fallback", failures: 3, hasFallback: true, fallbackSince: 0, now: 1 }).source, "main");
});

test("watchdog: grace after start, then about 10 s without a new picture", () => {
  const t0 = 1_000_000;
  assert.equal(stallReason({ now: t0 + 5000, mtxStartedAt: t0, lastFrameAt: null, lastRestartAt: null }), null);
  assert.match(stallReason({ now: t0 + 21_000, mtxStartedAt: t0, lastFrameAt: null, lastRestartAt: null }), /within 20 s/);
  assert.equal(stallReason({ now: t0 + 30_000, mtxStartedAt: t0, lastFrameAt: t0 + 25_000, lastRestartAt: null }), null);
  assert.match(stallReason({ now: t0 + 40_000, mtxStartedAt: t0, lastFrameAt: t0 + 29_000, lastRestartAt: null }), /no new picture for 11 s/);
  assert.equal(stallReason({ now: t0 + 40_000, mtxStartedAt: t0, lastFrameAt: t0 + 29_000, lastRestartAt: t0 + 30_000 }), null);
  assert.equal(stallReason({ now: t0, mtxStartedAt: null, lastFrameAt: null, lastRestartAt: null }), null);
});

test("MediaMTX settings: every listener on 127.0.0.1, unneeded servers off, no camera address", () => {
  const y = mediamtxYaml({});
  for (const line of y.split("\n").filter((l) => /Address: /.test(l))) {
    if (/webrtcLocalTCPAddress/.test(line)) assert.match(line, /""/);
    else assert.match(line, /: 127\.0\.0\.1:\d+$/, line);
  }
  for (const k of ["api", "metrics", "pprof", "playback", "rtmp", "hls", "srt", "moq"]) assert.match(y, new RegExp(`^${k}: false$`, "m"));
  assert.match(y, /^rtspTransports: \[tcp\]$/m);
  assert.match(y, /^webrtcIPsFromInterfaces: false$/m);
  assert.match(y, /record: false/);
  assert.ok(!y.includes("rtsp://"), "camera address must not be in the file");
  for (const def of [8554, 8889, 8189, 1935, 8888, 8890, 9997]) assert.ok(!new RegExp(`:${def}\\b`).test(y), `default port ${def} not used`);
  assert.deepEqual(mediamtxEnv("rtsp://a:b@c/d"), { MTX_PATHS_CAMRAW_SOURCE: "rtsp://a:b@c/d" });
});

test("fake camera settings add a test user that can read only the fake path", () => {
  const y = mediamtxYaml({ fake: { user: "fakecam", pass: "pw" } });
  assert.match(y, /user: "fakecam"/);
  assert.match(y, /path: fake/);
});

test("WHEP door gives plain reasons when there is no camera", () => {
  const none = new CameraRelay({ camera: { present: false, configured: false, problems: [], notes: [], secrets: [] }, runDir: "/tmp/x", webPort: 5180 });
  assert.deepEqual(none.whepTarget(), { ok: false, error: "No camera is set up: the file kiosk/camera.local.env does not exist." });
  assert.deepEqual(none.specs(), []);
  const bad = new CameraRelay({ camera: { present: true, configured: false, problems: ["CAMERA_RTSP_URL is empty or missing"], notes: [], secrets: [] }, runDir: "/tmp/x", webPort: 5180 });
  assert.match(bad.whepTarget().error, /problem: CAMERA_RTSP_URL is empty or missing/);
  const fake = new CameraRelay({ camera: null, fake: "h264", runDir: "/tmp/x", webPort: 5180 });
  assert.equal(fake.enabled, true);
  assert.match(fake.currentUrl(), /^rtsp:\/\/fakecam:[A-Za-z0-9_-]+@127\.0\.0\.1:18554\/fake$/);
  assert.equal(fake.whepTarget().error, "The camera relay is starting.");
  assert.ok(fake.secrets().length === 1);
});

test("camera errors in plain words", () => {
  assert.match(explainCameraError("bad status code: 401 (Unauthorized)"), /^the camera refused the username or password \[/);
  assert.match(explainCameraError("bad status code: 404 (Not Found)"), /no stream at that address/);
  assert.match(explainCameraError("dial tcp 192.168.1.50:8554: connect: no route to host"), /local network access/);
  assert.match(explainCameraError("dial tcp 192.168.1.50:8554: i/o timeout"), /did not answer in time/);
  assert.match(explainCameraError("dial tcp 127.0.0.1:1: connect: connection refused"), /refused the connection/);
  assert.equal(explainCameraError(""), "");
  assert.equal(explainCameraError("something else"), "something else");
});

test("camera switched off for this run (--no-camera): status and the WHEP door say so, nothing is started", async () => {
  const { cameraSwitchedOff } = await import("../lib/envfile.mjs");
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frame-camoff-"));
  try {
    const file = path.join(dir, "camera.local.env");
    fs.writeFileSync(file, "not read\n");
    const off = new CameraRelay({ camera: cameraSwitchedOff("--no-camera", file), runDir: dir, webPort: 5180 });
    assert.equal(off.enabled, false);
    assert.deepEqual(off.specs(), []);
    const st = off.status();
    assert.equal(st.switchedOff, "--no-camera");
    assert.equal(st.fileExists, true, "the file exists, so status must not say it does not");
    assert.equal(st.state, "switched off for this run");
    assert.deepEqual(off.whepTarget(), { ok: false, error: "The camera is switched off for this run (--no-camera)." });
    assert.deepEqual(off.secrets(), []);
    assert.equal(cameraSwitchedOff("--no-camera", path.join(dir, "missing.env")).present, false);
    // Without --no-camera nothing changes.
    const none = new CameraRelay({ camera: { present: false, configured: false, problems: [], notes: [], secrets: [] }, runDir: dir, webPort: 5180 });
    assert.equal(none.status().switchedOff, null);
    assert.equal(none.status().state, "no camera set up");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
