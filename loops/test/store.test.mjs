// Unit tests for the clip store (--clip-store; speed review, 3 Dec 2026): node --test loops/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { dayWindow, showsDay, canonical, keyPage, clipKey, chromeKeyVersion, sampleFrames, stepFrames, sourceFiles, codeHash, openStore, DAY_KEYS, STORE_FORMAT, STORE_MAX_BYTES } from "../lib/store.mjs";
import { readTimeline } from "../lib/timeline.mjs";
import { parseCli } from "../make-loop.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SCRIPT_PATH = join(ROOT, "weather-show", "show-timeline.json");
const TL = readTimeline(readFileSync(SCRIPT_PATH, "utf8"));
const tmp = () => mkdtempSync(join(tmpdir(), "clip-store-test-"));

test("store: the day window runs from the projector rising to it sinking, one frame either side", () => {
  // rise [480, 540] ... sink [1430, 1480]: the beam's width follows the number, so the projector's
  // light differs by day from frame 517 to 1448 (four takes, 3 Dec 2026)
  assert.deepEqual(dayWindow(TL.hologram), { from: 479, to: 1481 });
  assert.deepEqual(dayWindow(TL.hologram, 0), { from: 480, to: 1480 });
  // without the projector's windows, the number's and the weather's
  const { rise, loading, glide, expand, close, lightOff, sink, ...bare } = TL.hologram;
  assert.deepEqual(dayWindow(bare, 0), { from: 800, to: 1385 });
  assert.throws(() => dayWindow({ ...TL.hologram, digitsOff: undefined }), /digitsOff/);
  assert.throws(() => dayWindow({ ...TL.hologram, weatherOn: [10, 5] }), /weatherOn/);
  assert.throws(() => dayWindow({ ...TL.hologram, rise: [1] }), /rise/);
});

test("store: today's script: only sleep and return do not show the day", () => {
  const w = dayWindow(TL.hologram);
  assert.deepEqual(Object.fromEntries(TL.clips.map((c) => [c.name, showsDay(c, w)])), { "01-sleep": false, "02-wake": true, "03-digits-on": true, "04-weather": true, "05-digits-off": true, "06-return": false });
  // edges: a clip ending on the window's first frame, or starting on its last, shows the day
  assert.equal(showsDay({ from: 0, to: 800 }, { from: 799, to: 1386 }), true);
  assert.equal(showsDay({ from: 0, to: 799 }, { from: 799, to: 1386 }), false);
  assert.equal(showsDay({ from: 1386, to: 2000 }, { from: 799, to: 1386 }), true);
  assert.equal(showsDay({ from: 1387, to: 2000 }, { from: 799, to: 1386 }), false);
});

test("store: canonical JSON does not depend on key order", () => {
  assert.equal(canonical({ b: 1, a: [{ d: 2, c: 3 }] }), canonical({ a: [{ c: 3, d: 2 }], b: 1 }));
  assert.notEqual(canonical({ a: [1, 2] }), canonical({ a: [2, 1] }));
  assert.equal(canonical({ a: undefined }), '{"a":null}');
});

test("store: a clip outside the day window is keyed without hi, lo, wx and bolt; one inside with them", () => {
  assert.deepEqual(DAY_KEYS, ["hi", "lo", "wx", "bolt"]);
  const page = "weather=1&button=1&hi=77&lo=64&wx=cloudy&turnS=14&puckX=0&puckZ=-1.3";
  assert.equal(keyPage(page, false), "button=1&puckX=0&puckZ=-1.3&turnS=14&weather=1");
  assert.equal(keyPage(page, true), "button=1&hi=77&lo=64&puckX=0&puckZ=-1.3&turnS=14&weather=1&wx=cloudy");
  assert.equal(keyPage("", true), "");
});

const base = () => ({
  clip: TL.clips[1],
  take: { script: TL, page: "weather=1&button=1&hi=77&lo=64&wx=cloudy&turnS=14", views: "66", cat: "ember", fps: 30, calibration: { serial: "LKG-X", screenW: 1440, screenH: 2560, pitch: 1, slope: 2, center: 0.1 } },
  encode: { args: ["-crf", "18"], sidecar: { finished: true, repeat: 1, wide: 2 } },
  code: "c0de",
  tools: { chrome: "Chrome/1", gl: "M5", ffmpeg: ["ffmpeg version 8"], x265: "/x265/4.1", os: "darwin 25" },
});

test("store: the key of a clip that does not show the day ignores the day's numbers and weather", () => {
  const a = clipKey({ ...base(), day: false });
  const b = clipKey({ ...base(), day: false, take: { ...base().take, page: "weather=1&button=1&hi=55&lo=41&wx=rain&turnS=14&bolt=1" } });
  assert.equal(a.key, b.key);
  assert.match(a.key, /^[0-9a-f]{40}$/);
  assert.equal(a.ingredients.format, STORE_FORMAT);
  // but a clip that shows the day is keyed by them: a repeat forecast finds it, another day does not
  const c = clipKey({ ...base(), day: true });
  const d = clipKey({ ...base(), day: true, take: { ...base().take, page: "turnS=14&wx=cloudy&lo=64&hi=77&button=1&weather=1" } });
  const e = clipKey({ ...base(), day: true, take: { ...base().take, page: "weather=1&button=1&hi=78&lo=64&wx=cloudy&turnS=14" } });
  assert.equal(c.key, d.key);
  assert.notEqual(c.key, e.key);
  assert.notEqual(a.key, c.key);
});

test("store: the key changes with anything else that makes the clip's bytes", () => {
  const k = (over) => clipKey({ ...base(), day: false, ...over }).key;
  const ref = k({});
  const t = base().take;
  const changed = {
    code: k({ code: "other" }),
    chrome: k({ tools: { ...base().tools, chrome: "Chrome/2" } }),
    os: k({ tools: { ...base().tools, os: "darwin 26" } }),
    encoder: k({ encode: { ...base().encode, args: ["-crf", "17"] } }),
    sidecar: k({ encode: { ...base().encode, sidecar: { finished: true, repeat: 2, wide: 2 } } }),
    views: k({ take: { ...t, views: "48" } }),
    cat: k({ take: { ...t, cat: "ember-2" } }),
    calibration: k({ take: { ...t, calibration: { ...t.calibration, center: 0.2 } } }),
    otherSetting: k({ take: { ...t, page: t.page.replace("turnS=14", "turnS=12") } }),
    script: k({ take: { ...t, script: { ...TL, cat: { ...TL.cat, leaveZ: -5 } } } }),
    clip: k({ clip: { ...TL.clips[1], to: TL.clips[1].to + 1 } }),
  };
  for (const [what, key] of Object.entries(changed)) assert.notEqual(key, ref, what);
  assert.equal(new Set(Object.values(changed)).size, Object.keys(changed).length);
});

test("store: sample frames are a clip's first, one a second, and its last; step frames 30 in from each end", () => {
  assert.deepEqual(sampleFrames({ from: 0, to: 200 }), [0, 30, 60, 90, 120, 150, 180, 199]);
  assert.deepEqual(sampleFrames({ from: 795, to: 885 }), [795, 825, 855, 884]);
  assert.deepEqual(sampleFrames({ from: 5, to: 6 }), [5]);
  const s = stepFrames({ from: 200, to: 795 });
  assert.equal(s.length, 60);
  assert.deepEqual([s[0], s[29], s[30], s[59]], [201, 230, 765, 794]);
  assert.deepEqual(stepFrames({ from: 0, to: 10 }), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("store: the code hash covers source files, not tests, notes or installed packages, and follows their contents", () => {
  const root = tmp();
  try {
    mkdirSync(join(root, "app", "src", "deep"), { recursive: true });
    mkdirSync(join(root, "app", "node_modules", "x"), { recursive: true });
    mkdirSync(join(root, "app", "test"), { recursive: true });
    writeFileSync(join(root, "app", "src", "a.ts"), "a");
    writeFileSync(join(root, "app", "src", "deep", "b.glsl"), "b");
    writeFileSync(join(root, "app", "src", "a.test.ts"), "t");
    writeFileSync(join(root, "app", "src", "NOTES.md"), "n");
    writeFileSync(join(root, "app", "src", ".hidden"), "h");
    writeFileSync(join(root, "app", "node_modules", "x", "i.js"), "i");
    writeFileSync(join(root, "app", "test", "t.mjs"), "t");
    writeFileSync(join(root, "one.mjs"), "1");
    const files = sourceFiles(root, ["app", "one.mjs", "missing"]);
    assert.deepEqual(files, ["app/src/a.ts", "app/src/deep/b.glsl", "one.mjs"]);
    const h1 = codeHash(root, files);
    writeFileSync(join(root, "app", "src", "a.test.ts"), "changed test");
    assert.equal(codeHash(root, sourceFiles(root, ["app", "one.mjs"])), h1);
    writeFileSync(join(root, "app", "src", "deep", "b.glsl"), "b2");
    assert.notEqual(codeHash(root, sourceFiles(root, ["app", "one.mjs"])), h1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("store: put, lookup, a damaged clip is refused and deleted, interrupted writes are cleaned", () => {
  const dir = tmp();
  try {
    let clock = Date.parse("2026-12-03T12:00:00Z");
    const store = openStore(join(dir, "store"), { now: () => new Date(clock) });
    const clip = join(dir, "clip.mp4");
    writeFileSync(clip, Buffer.alloc(1000, 7));
    assert.equal(store.lookup("k1"), null);
    const e = store.put("k1", clip, { ingredients: { code: "c", tools: { t: 1 } }, samples: { 0: "h" } });
    assert.equal(e.file.bytes, 1000);
    const got = store.lookup("k1");
    assert.equal(got.key, "k1");
    assert.equal(got.samples[0], "h");
    assert.ok(existsSync(got.clipPath));
    // a clip changed on disk (same size) is refused and its entry deleted
    writeFileSync(got.clipPath, Buffer.alloc(1000, 8));
    assert.equal(store.lookup("k1"), null);
    assert.equal(existsSync(join(dir, "store", "k1")), false);
    // a folder without entry.json is not an entry
    mkdirSync(join(dir, "store", "k2"));
    assert.equal(store.lookup("k2"), null);
    assert.equal(existsSync(join(dir, "store", "k2")), false);
    // leftovers of an interrupted write go at the next prune
    mkdirSync(join(dir, "store", ".tmp-k3-123"));
    store.prune({});
    assert.equal(existsSync(join(dir, "store", ".tmp-k3-123")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("store: prune deletes entries of other code or tools, then the least recently used beyond the limit", () => {
  const dir = tmp();
  try {
    let clock = Date.parse("2026-12-03T12:00:00Z");
    const store = openStore(join(dir, "store"), { now: () => new Date(clock) });
    const clip = join(dir, "clip.mp4");
    writeFileSync(clip, Buffer.alloc(100, 1));
    const tools = { chrome: "1" };
    for (const k of ["a", "b", "c", "d"]) {
      clock += 1000;
      store.put(k, clip, { ingredients: { code: k === "d" ? "old" : "now", tools } });
    }
    clock += 1000;
    store.used("a"); // a is now the most recently used
    const gone = store.prune({ code: "now", tools, maxBytes: 250 });
    // d: other code; then newest first a (100), c (200), b over the limit
    assert.deepEqual(gone.sort(), ["b", "d"]);
    assert.deepEqual(store.list().map((e) => e.key).sort(), ["a", "c"]);
    assert.deepEqual(store.prune({ code: "now", tools: { chrome: "2" } }).sort(), ["a", "c"]);
    assert.equal(STORE_MAX_BYTES, 4e9);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("store: Chrome counts without its patch number; odd strings and null unchanged", () => {
  assert.equal(chromeKeyVersion("Chrome/158.0.8127.107"), "Chrome/158.0.8127");
  assert.equal(chromeKeyVersion("HeadlessChrome/158.0.8127.108"), "HeadlessChrome/158.0.8127");
  for (const odd of ["Chrome/158.0.8127", "Chrome/158.0.8127.107.1", "Chrome/158.0.8127.x", "158.0.8127.107", "Chrome/158.0.8127.107 beta", "", "Chrome"]) assert.equal(chromeKeyVersion(odd), odd);
  assert.equal(chromeKeyVersion(null), null);
});

test("store: a Chrome patch update keeps the key and the store; a build or major update does not", () => {
  const tools = (chrome) => ({ ...base().tools, chrome: chromeKeyVersion(chrome) });
  const k = (chrome) => clipKey({ ...base(), day: false, tools: tools(chrome) }).key;
  const ref = k("Chrome/158.0.8127.107");
  assert.equal(k("Chrome/158.0.8127.108"), ref);
  assert.notEqual(k("Chrome/158.0.8128.1"), ref);
  assert.notEqual(k("Chrome/159.0.8127.107"), ref);
  // odd strings are kept whole: any change in them is a new key
  assert.notEqual(k("Chrome/158.0.8127.107-x"), k("Chrome/158.0.8127.108-x"));
  assert.notEqual(k(null), ref);
  const dir = tmp();
  try {
    const store = openStore(join(dir, "store"));
    const clip = join(dir, "clip.mp4");
    writeFileSync(clip, Buffer.alloc(10, 1));
    store.put("a", clip, { ingredients: { code: "now", tools: tools("Chrome/158.0.8127.107") } });
    assert.deepEqual(store.prune({ code: "now", tools: tools("Chrome/158.0.8127.108") }), []);
    assert.deepEqual(store.prune({ code: "now", tools: tools("Chrome/158.0.8128.1") }), ["a"]);
    store.put("b", clip, { ingredients: { code: "now", tools: tools("Chrome/158.0.8127.108") } });
    assert.deepEqual(store.prune({ code: "now", tools: tools("Chrome/159.0.8127.108") }), ["b"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("cli: --clip-store is off by default, needs --timeline, and not with --film-only", () => {
  const tl = ["--timeline", SCRIPT_PATH];
  assert.equal(parseCli(tl).clipStore, null);
  assert.equal(parseCli(tl).filmOnly, false);
  const o = parseCli([...tl, "--clip-store", "/tmp/x-store", "--clip-store-max-gb", "2.5"]);
  assert.equal(o.clipStore, "/tmp/x-store");
  assert.equal(o.clipStoreMaxBytes, 2.5e9);
  assert.equal(parseCli([...tl, "--clip-store", "/tmp/x"]).clipStoreMaxBytes, STORE_MAX_BYTES);
  assert.throws(() => parseCli(["--clip-store", "/tmp/x"]), /--clip-store is for --timeline/);
  assert.throws(() => parseCli([...tl, "--clip-store", "/tmp/x", "--film-only"]), /not with --film-only/);
  assert.throws(() => parseCli([...tl, "--clip-store-max-gb", "2"]), /is for --clip-store/);
  assert.throws(() => parseCli([...tl, "--clip-store", "/tmp/x", "--clip-store-max-gb", "0"]), /bad --clip-store-max-gb/);
});

test("cli: --film-only keeps the master and is for --timeline", () => {
  const o = parseCli(["--timeline", SCRIPT_PATH, "--film-only"]);
  assert.equal(o.filmOnly, true);
  assert.equal(o.keepMasters, true);
  assert.throws(() => parseCli(["--film-only"]), /--film-only is for --timeline/);
});
