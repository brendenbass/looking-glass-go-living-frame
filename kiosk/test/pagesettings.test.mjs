// Page settings: frame.config.json "page" and --page, added to the kiosk page's address.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { ChromeController, launchUrl } from "../lib/chrome.mjs";
import { checkStartOptions } from "../lib/launcher.mjs";
import { mergePageSettings, PAGE_BASE_PATH, pagePathFor, parsePageObject, parsePageQuery, resolvePageSettings } from "../lib/pagesettings.mjs";
import { readExtraServices, readFrameConfigFile } from "../lib/services.mjs";
import { launchRedirect } from "../lib/webserver.mjs";

test("no settings anywhere: the page opens at /?kiosk=1 exactly as before", () => {
  const r = resolvePageSettings({ config: undefined, cli: undefined });
  assert.equal(r.path, "/?kiosk=1");
  assert.equal(PAGE_BASE_PATH, "/?kiosk=1");
  assert.deepEqual(r.settings, []);
  assert.deepEqual(r.fileProblems, []);
  assert.deepEqual(r.cliProblems, []);
  // A file with only services (today's shape) adds nothing either.
  assert.equal(resolvePageSettings({ config: { services: [] } }).path, "/?kiosk=1");
});

test("frame.config.json page: numbers and short texts are used, in the file's order", () => {
  const { entries, problems } = parsePageObject({ poseHz: 6, senseDelegate: "cpu", faceHz: 0, camFov: 118.5, camPitch: -5 });
  assert.deepEqual(problems, []);
  assert.deepEqual(entries, [
    { name: "poseHz", value: "6" },
    { name: "senseDelegate", value: "cpu" },
    { name: "faceHz", value: "0" },
    { name: "camFov", value: "118.5" },
    { name: "camPitch", value: "-5" },
  ]);
});

test("frame.config.json page: bad entries are refused with a plain sentence and left out; the rest still apply", () => {
  const { entries, problems } = parsePageObject({
    poseHz: 6,
    kiosk: 0,
    "pose Hz": 3,
    cameraUrl: "/camera/whep",
    camera: true,
    faceHz: "",
    mic: null,
    big: 1e21,
    "x&y": "1",
    gestureHz: "2",
  });
  assert.deepEqual(entries, [{ name: "poseHz", value: "6" }, { name: "gestureHz", value: "2" }]);
  assert.equal(problems.length, 8);
  assert.ok(problems.includes('page setting "kiosk": kiosk cannot be set; the frame always opens the page with kiosk=1; it is not used'));
  assert.ok(problems.includes('page setting "pose Hz": the name "pose Hz" may hold only letters, digits, dots and dashes (1 to 40 of them); it is not used'));
  assert.ok(problems.includes('page setting "cameraUrl": the value of cameraUrl ("/camera/whep") may hold only letters, digits, dots and dashes (1 to 80 of them); it is not used'));
  assert.ok(problems.includes('page setting "camera": the value must be a number or a short text (for a switch use 1 or 0); it is not used'));
  assert.ok(problems.some((p) => p.startsWith('page setting "big":')), "1e21 prints as 1e+21, which has a +");
  for (const p of problems) assert.match(p, /^page setting ".*": .*; it is not used$/);
  assert.deepEqual(parsePageObject(["poseHz=6"]).problems, ['"page" should be an object of settings, for example { "poseHz": 6 }; none of it is used']);
  assert.deepEqual(parsePageObject("poseHz=6").entries, []);
  assert.deepEqual(parsePageObject(undefined), { entries: [], problems: [] });
});

test("--page: name=value pairs joined with &", () => {
  assert.deepEqual(parsePageQuery("poseHz=6&faceHz=0&senseDelegate=cpu"), {
    entries: [
      { name: "poseHz", value: "6" },
      { name: "faceHz", value: "0" },
      { name: "senseDelegate", value: "cpu" },
    ],
    problems: [],
  });
  assert.deepEqual(parsePageQuery("poseHz=6&&").entries, [{ name: "poseHz", value: "6" }]);
});

test("--page: anything else is refused with a plain sentence", () => {
  const one = (text) => parsePageQuery(text).problems;
  assert.deepEqual(one("kiosk=0"), ["--page: kiosk cannot be set; the frame always opens the page with kiosk=1"]);
  assert.deepEqual(one("poseHz"), ['--page: "poseHz" is not name=value (for example poseHz=6)']);
  assert.deepEqual(one("=6"), ['--page: "=6" is not name=value (for example poseHz=6)']);
  assert.deepEqual(one("poseHz="), ['--page: the value of poseHz ("") may hold only letters, digits, dots and dashes (1 to 80 of them)']);
  assert.deepEqual(one("cameraUrl=http://evil.example/whep"), ['--page: the value of cameraUrl ("http://evil.example/whep") may hold only letters, digits, dots and dashes (1 to 80 of them)']);
  assert.deepEqual(one("pose%20Hz=6"), ['--page: the name "pose%20Hz" may hold only letters, digits, dots and dashes (1 to 40 of them)']);
  assert.deepEqual(one("a=1#x"), ['--page: the value of a ("1#x") may hold only letters, digits, dots and dashes (1 to 80 of them)']);
  assert.deepEqual(one("poseHz=6&poseHz=3"), ["--page gives poseHz more than once"]);
  assert.deepEqual(one(""), ['--page needs settings such as "poseHz=6&faceHz=0"']);
});

test("--page wins over the file for a name both give; each name appears once, kiosk=1 always first", () => {
  const r = resolvePageSettings({ config: { page: { poseHz: 6, senseDelegate: "cpu" } }, cli: "poseHz=3&faceHz=0" });
  assert.deepEqual(r.settings, [
    { name: "poseHz", value: "3", from: "--page" },
    { name: "senseDelegate", value: "cpu", from: "frame.config.json" },
    { name: "faceHz", value: "0", from: "--page" },
  ]);
  assert.equal(r.path, "/?kiosk=1&poseHz=3&senseDelegate=cpu&faceHz=0");
  assert.deepEqual(mergePageSettings([{ name: "a", value: "1" }], []), [{ name: "a", value: "1", from: "frame.config.json" }]);
  assert.equal(pagePathFor([]), "/?kiosk=1");
});

test("a refused --page adds nothing (the start is stopped before this); the file's settings stay", () => {
  const r = resolvePageSettings({ config: { page: { poseHz: 6 } }, cli: "kiosk=0&faceHz=0" });
  assert.equal(r.path, "/?kiosk=1&poseHz=6");
  assert.deepEqual(r.cliProblems, ["--page: kiosk cannot be set; the frame always opens the page with kiosk=1"]);
  assert.ok(!/kiosk=0/.test(r.path));
});

test("./frame start refuses a bad --page with a plain sentence before anything starts", () => {
  assert.equal(checkStartOptions({ page: "kiosk=0" }), "--page: kiosk cannot be set; the frame always opens the page with kiosk=1; nothing was started");
  assert.equal(checkStartOptions({ page: "poseHz=6;rm" }), '--page: the value of poseHz ("6;rm") may hold only letters, digits, dots and dashes (1 to 80 of them); nothing was started');
  assert.equal(checkStartOptions({ page: "poseHz=6&senseDelegate=cpu" }), null);
  assert.equal(checkStartOptions({}), null);
});

test("the address Chrome is launched with carries the settings, and the launch link lands on exactly that page", () => {
  const p = resolvePageSettings({ config: { page: { poseHz: 6 } }, cli: "senseDelegate=cpu" }).path;
  const url = launchUrl("http://localhost:5180", p, "abcDEF123_-x");
  assert.equal(url, "http://localhost:5180/kiosk/launch?t=abcDEF123_-x&next=%2F%3Fkiosk%3D1%26poseHz%3D6%26senseDelegate%3Dcpu");
  const r = launchRedirect(new URL(url).pathname + new URL(url).search);
  assert.equal(r.status, 302);
  assert.equal(r.headers.Location, "/?kiosk=1&poseHz=6&senseDelegate=cpu");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frame-page-chrome-"));
  try {
    const c = new ChromeController({ origin: "http://localhost:5180", pagePath: p, profileDir: path.join(dir, "p"), runDir: dir, logDir: null, enabled: false });
    assert.equal(c.url, "http://localhost:5180/?kiosk=1&poseHz=6&senseDelegate=cpu");
    assert.equal(c.status().url, "http://localhost:5180/?kiosk=1&poseHz=6&senseDelegate=cpu");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("frame.config.json is read once; a file with only page settings has no services and no problem", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frame-page-"));
  try {
    const file = path.join(dir, "frame.config.json");
    assert.deepEqual(readFrameConfigFile(file), { present: false, json: undefined, problems: [] });
    fs.writeFileSync(file, JSON.stringify({ page: { poseHz: 6, senseDelegate: "cpu" } }));
    const loaded = readFrameConfigFile(file);
    assert.deepEqual(readExtraServices(file, loaded), { present: true, specs: [], problems: [] });
    assert.equal(resolvePageSettings({ config: loaded.json }).path, "/?kiosk=1&poseHz=6&senseDelegate=cpu");
    fs.writeFileSync(file, "{ not json");
    const bad = readFrameConfigFile(file);
    assert.equal(bad.json, undefined);
    assert.match(bad.problems[0], /^frame\.config\.json is not valid JSON/);
    assert.equal(resolvePageSettings({ config: bad.json }).path, "/?kiosk=1");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the example config's page settings are valid", () => {
  const json = JSON.parse(fs.readFileSync(new URL("../frame.config.example.json", import.meta.url), "utf8"));
  const r = resolvePageSettings({ config: json });
  assert.deepEqual(r.fileProblems, []);
  assert.equal(r.path, "/?kiosk=1&poseHz=6&senseDelegate=cpu");
});
