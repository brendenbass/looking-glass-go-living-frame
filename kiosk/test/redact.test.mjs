import assert from "node:assert/strict";
import { test } from "node:test";
import { displayUrl, makeRedactor, normalizeStreamUrl, redactDeep, secretsOfUrl, splitStreamUrl } from "../lib/redact.mjs";

const URL1 = "rtsp://admin:S3cretPw@192.168.1.50:8554/ch2";

test("display form hides user and password", () => {
  assert.equal(displayUrl(URL1), "rtsp://***@192.168.1.50:8554/ch2");
  assert.equal(displayUrl("rtsp://192.168.1.50:8554/ch2"), "rtsp://192.168.1.50:8554/ch2");
  assert.equal(displayUrl("not a url"), "(not a stream address)");
});

test("passwords with @ / : # are split at the last @", () => {
  const raw = "rtsp://admin:p@ss/w:rd#1@192.168.1.50:8554/ch3";
  const p = splitStreamUrl(raw);
  assert.equal(p.user, "admin");
  assert.equal(p.pass, "p@ss/w:rd#1");
  assert.equal(p.authority, "192.168.1.50:8554");
  assert.equal(p.pathAndQuery, "/ch3");
  assert.equal(displayUrl(raw), "rtsp://***@192.168.1.50:8554/ch3");
});

test("normalize percent-encodes user and password exactly once", () => {
  assert.equal(normalizeStreamUrl("rtsp://admin:p@ss/w@10.0.0.2:8554/ch2"), "rtsp://admin:p%40ss%2Fw@10.0.0.2:8554/ch2");
  // Already encoded stays the same.
  assert.equal(normalizeStreamUrl("rtsp://admin:p%40ss%2Fw@10.0.0.2:8554/ch2"), "rtsp://admin:p%40ss%2Fw@10.0.0.2:8554/ch2");
  assert.equal(normalizeStreamUrl(URL1), URL1);
});

test("redactor removes the password everywhere, in every spelling", () => {
  const r = makeRedactor(secretsOfUrl("rtsp://admin:p@ss/w@10.0.0.2:8554/ch2"));
  const out = r("pulling rtsp://admin:p%40ss%2Fw@10.0.0.2:8554/ch2 failed; raw p@ss/w; encoded p%40ss%2Fw");
  assert.ok(!out.includes("p@ss/w"), out);
  assert.ok(!out.includes("p%40ss%2Fw"), out);
  assert.ok(out.includes("rtsp://***@10.0.0.2:8554/ch2"), out);
});

test("redactor hides any user:password@ in an address even without knowing it", () => {
  const r = makeRedactor([]);
  assert.equal(r("dial rtsp://bob:hunter2@cam.local:554/live"), "dial rtsp://***@cam.local:554/live");
  assert.equal(r("no address here"), "no address here");
});

test("very short secrets are not replaced loosely (only inside addresses)", () => {
  const r = makeRedactor(["ab"]);
  assert.equal(r("absolutely"), "absolutely");
});

// Added 2026-11-27: a secret is masked only where it stands alone. Made-up secrets only.
test("a secret inside a longer run of letters or digits is left alone; on its own it is masked", () => {
  const r = makeRedactor(["7319", "Zq9x"]);
  assert.equal(r("screen 173190 x 4096, window 7319x88"), "screen 173190 x 4096, window 7319x88");
  assert.equal(r("pass 7319, (7319) and 7319."), "pass ***, (***) and ***.");
  assert.equal(r("Zq9xLong and longZq9x stay; Zq9x goes, so does 'Zq9x'"), "Zq9xLong and longZq9x stay; *** goes, so does '***'");
});

test("a digits-only password is still masked inside an address, and the user part by pattern", () => {
  const raw = "rtsp://viewer:7319@10.0.0.2:8554/ch2";
  const r = makeRedactor(secretsOfUrl(raw));
  assert.equal(r(`pulling ${raw} failed`), "pulling rtsp://***@10.0.0.2:8554/ch2 failed");
  assert.equal(r("auth viewer:7319 refused; frame 173190 ok"), "auth *** refused; frame 173190 ok");
  // An address with another host: the known password goes, and the user part goes by pattern.
  assert.equal(r("dial rtsp://viewer:7319@10.9.9.9/x"), "dial rtsp://***@10.9.9.9/x");
});

test("a secret that starts or ends with a sign is masked even next to letters", () => {
  const r = makeRedactor(["#hunter#", "pa$$"]);
  assert.equal(r("x#hunter#y"), "x***y");
  // Only the letter side needs a boundary: "xpa$$" is inside a longer run, "pa$$word" is not.
  assert.equal(r("xpa$$ and pa$$word and pa$$"), "xpa$$ and ***word and ***");
});

test("redactDeep walks objects and arrays", () => {
  const r = makeRedactor(["S3cretPw"]);
  const v = redactDeep({ a: ["x S3cretPw", { b: URL1 }], n: 3, t: true, z: null }, r);
  assert.equal(v.a[0], "x ***");
  assert.equal(v.a[1].b, "rtsp://***@192.168.1.50:8554/ch2");
  assert.equal(v.n, 3);
  assert.equal(v.z, null);
});
