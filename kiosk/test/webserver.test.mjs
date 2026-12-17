import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import {
  contentTypeFor,
  createWebServer,
  hostAllowed,
  launchRedirect,
  originAllowed,
  readCookie,
  resolveStaticPath,
  whepSessionId,
} from "../lib/webserver.mjs";

const ROOT = "/srv/site";

test("static paths stay inside the site folder", () => {
  assert.equal(resolveStaticPath(ROOT, "/"), "/srv/site");
  assert.equal(resolveStaticPath(ROOT, "/assets/index-abc.js?v=1#x"), "/srv/site/assets/index-abc.js");
  assert.equal(resolveStaticPath(ROOT, "/a%20b.png"), "/srv/site/a b.png");
  for (const bad of [
    "/../secret",
    "/assets/../../etc/passwd",
    "/%2e%2e/secret",
    "/%2E%2E%2Fsecret",
    "/assets%2f..%2f..%2fsecret",
    "/..%5csecret",
    "/a\\b",
    "/x%00.js",
    "/.env",
    "/assets/.hidden",
    "/%zz",
    "relative",
    "//etc/passwd/..",
  ]) {
    assert.equal(resolveStaticPath(ROOT, bad), null, bad);
  }
  // A doubled slash is harmless: it still lands inside the folder.
  assert.equal(resolveStaticPath(ROOT, "//etc/passwd"), "/srv/site/etc/passwd");
});

test("content types for the page's files", () => {
  assert.equal(contentTypeFor("a.js"), "text/javascript; charset=utf-8");
  assert.equal(contentTypeFor("a.mjs"), "text/javascript; charset=utf-8");
  assert.equal(contentTypeFor("a.wasm"), "application/wasm");
  assert.equal(contentTypeFor("a.json"), "application/json; charset=utf-8");
  assert.equal(contentTypeFor("a.png"), "image/png");
  assert.equal(contentTypeFor("model.task"), "application/octet-stream");
  assert.equal(contentTypeFor("model.tflite"), "application/octet-stream");
  assert.equal(contentTypeFor("index.HTML"), "text/html; charset=utf-8");
  assert.equal(contentTypeFor("unknown.xyz"), "application/octet-stream");
});

test("host, origin, cookie and session-id helpers", () => {
  assert.equal(hostAllowed("localhost:5180", 5180), true);
  assert.equal(hostAllowed("127.0.0.1:5180", 5180), true);
  assert.equal(hostAllowed("evil.example:5180", 5180), false);
  assert.equal(hostAllowed("localhost:5181", 5180), false);
  assert.equal(hostAllowed(undefined, 5180), false);
  assert.equal(originAllowed(undefined, 5180), true);
  assert.equal(originAllowed("http://localhost:5180", 5180), true);
  assert.equal(originAllowed("http://localhost:5173", 5180), false);
  assert.equal(originAllowed("null", 5180), false);
  assert.equal(readCookie("a=1; frame_launch=xyz; b=2", "frame_launch"), "xyz");
  assert.equal(readCookie(undefined, "frame_launch"), null);
  assert.equal(whepSessionId("/cam/whep/2a53016a-b71d-4156-921a-277e86b98437"), "2a53016a-b71d-4156-921a-277e86b98437");
  assert.equal(whepSessionId("http://127.0.0.1:18889/camraw/whep/abc"), "abc");
  assert.equal(whepSessionId("/cam/other/abc"), null);
  assert.equal(whepSessionId("/cam/whep/../../x"), null);
});

test("launch link: sets the cookie and redirects only within the site", () => {
  const r = launchRedirect("/kiosk/launch?t=abcDEF123_-x&next=%2F%3Fkiosk%3D1");
  assert.equal(r.status, 302);
  assert.equal(r.headers.Location, "/?kiosk=1");
  assert.match(r.headers["Set-Cookie"], /^frame_launch=abcDEF123_-x; Path=\/; HttpOnly; SameSite=Strict$/);
  assert.equal(launchRedirect("/kiosk/launch?t=short&next=/"), null);
  assert.equal(launchRedirect("/kiosk/launch?t=abcDEF123_-x&next=%2F%2Fevil.example"), null);
  assert.equal(launchRedirect("/kiosk/launch?t=abcDEF123_-x&next=http%3A%2F%2Fevil.example"), null);
});

// ---------- the real server, on free ports ----------

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}

let site;
let web;
let port;
let relay;
let relayPort;
let whepOk = true;
const beats = [];
const relayLog = [];

function req(method, p, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: "127.0.0.1", port, method, path: p, headers: { Host: `localhost:${port}`, ...headers } }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
    });
    r.on("error", reject);
    if (body) r.write(body);
    r.end();
  });
}

before(async () => {
  site = fs.mkdtempSync(path.join(os.tmpdir(), "frame-site-"));
  fs.writeFileSync(path.join(site, "index.html"), "<!doctype html><title>t</title>");
  fs.writeFileSync(path.join(site, "m.wasm"), Buffer.from([0, 97, 115, 109]));
  fs.mkdirSync(path.join(site, "sub"));
  fs.writeFileSync(path.join(site, "sub", "a.js"), "export {}");
  fs.writeFileSync(path.join(site, ".env"), "SECRET=1");
  fs.writeFileSync(path.join(os.tmpdir(), "frame-outside.txt"), "outside");
  fs.symlinkSync(path.join(os.tmpdir(), "frame-outside.txt"), path.join(site, "link.txt"));
  // A stand-in for MediaMTX's WHEP server.
  relayPort = await freePort();
  relay = http.createServer((rq, rs) => {
    const chunks = [];
    rq.on("data", (c) => chunks.push(c));
    rq.on("end", () => {
      relayLog.push({ method: rq.method, url: rq.url, body: Buffer.concat(chunks).toString(), type: rq.headers["content-type"] });
      if (rq.method === "POST") {
        rs.writeHead(201, { "Content-Type": "application/sdp", Location: "/cam/whep/sess-1234", ETag: '"e1"', "Accept-Patch": "application/trickle-ice-sdpfrag" });
        rs.end("v=0 answer");
      } else {
        rs.writeHead(rq.method === "DELETE" ? 200 : 204);
        rs.end();
      }
    });
  });
  await new Promise((r) => relay.listen(relayPort, "127.0.0.1", r));
  port = await freePort();
  web = createWebServer({
    siteDir: site,
    port,
    getWhepTarget: () => (whepOk ? { ok: true, url: `http://127.0.0.1:${relayPort}/cam/whep`, path: "cam" } : { ok: false, error: "The camera stream is not ready yet." }),
    onHeartbeat: (b, at, meta) => beats.push({ b, at, meta }),
    getStatus: () => ({ running: true, hello: "status" }),
  });
  await web.listen();
});

after(async () => {
  await web.close();
  await new Promise((r) => relay.close(r));
  fs.rmSync(site, { recursive: true, force: true });
  fs.rmSync(path.join(os.tmpdir(), "frame-outside.txt"), { force: true });
});

test("serves index.html and files with the right type; no listing, no dotfiles, no escapes", async () => {
  const idx = await req("GET", "/");
  assert.equal(idx.status, 200);
  assert.equal(idx.headers["content-type"], "text/html; charset=utf-8");
  assert.match(idx.body, /<title>t<\/title>/);
  assert.equal((await req("GET", "/?kiosk=1")).status, 200);
  const w = await req("GET", "/m.wasm");
  assert.equal(w.headers["content-type"], "application/wasm");
  assert.equal((await req("GET", "/sub/a.js")).headers["content-type"], "text/javascript; charset=utf-8");
  assert.equal((await req("GET", "/sub/")).status, 404, "a folder without index.html is not listed");
  assert.equal((await req("GET", "/.env")).status, 404);
  assert.equal((await req("GET", "/%2e%2e/%2e%2e/etc/passwd")).status, 404);
  assert.equal((await req("GET", "/link.txt")).status, 404, "symlink out of the folder");
  assert.equal((await req("GET", "/nope.js")).status, 404);
  assert.equal((await req("PUT", "/index.html")).status, 405);
  const head = await req("HEAD", "/m.wasm");
  assert.equal(head.status, 200);
  assert.equal(head.body, "");
});

test("wrong Host header is refused (DNS rebinding)", async () => {
  const r = await req("GET", "/", { headers: { Host: "evil.example" } });
  assert.equal(r.status, 421);
});

test("heartbeat: 204, passed on with the launch cookie; bad JSON 400; other origins 403", async () => {
  const r = await req("POST", "/kiosk/heartbeat", {
    headers: { "Content-Type": "application/json", Cookie: "frame_launch=tok-12345678" },
    body: JSON.stringify({ v: 1, kiosk: true, window: { innerWidth: 1440 }, extra: { anything: 1 } }),
  });
  assert.equal(r.status, 204);
  const last = beats.at(-1);
  assert.equal(last.b.window.innerWidth, 1440);
  assert.equal(last.meta.launchToken, "tok-12345678");
  assert.equal((await req("POST", "/kiosk/heartbeat", { body: "{nope" })).status, 400);
  assert.equal((await req("POST", "/kiosk/heartbeat", { body: "[1,2]" })).status, 400);
  assert.equal((await req("POST", "/kiosk/heartbeat", { headers: { Origin: "https://evil.example" }, body: "{}" })).status, 403);
  assert.equal((await req("GET", "/kiosk/heartbeat")).status, 405);
  // Missing fields are fine.
  assert.equal((await req("POST", "/kiosk/heartbeat", { body: "{}" })).status, 204);
});

test("status is JSON", async () => {
  const r = await req("GET", "/kiosk/status");
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(r.body), { running: true, hello: "status" });
});

test("launch link sets the cookie and redirects", async () => {
  const r = await req("GET", "/kiosk/launch?t=abcDEF123_-x&next=%2F%3Fkiosk%3D1");
  assert.equal(r.status, 302);
  assert.equal(r.headers.location, "/?kiosk=1");
  assert.match(r.headers["set-cookie"][0], /frame_launch=abcDEF123_-x/);
  assert.equal((await req("GET", "/kiosk/launch?t=bad")).status, 400);
});

test("WHEP: offer passed to the relay, answer 201 with our own Location; DELETE and PATCH forwarded", async () => {
  whepOk = true;
  const r = await req("POST", "/camera/whep", { headers: { "Content-Type": "application/sdp" }, body: "v=0 offer" });
  assert.equal(r.status, 201);
  assert.equal(r.headers["content-type"], "application/sdp");
  assert.equal(r.headers.location, "/camera/whep/sess-1234");
  assert.equal(r.headers.etag, '"e1"');
  assert.equal(r.body, "v=0 answer");
  const posted = relayLog.at(-1);
  assert.equal(posted.url, "/cam/whep");
  assert.equal(posted.body, "v=0 offer");
  assert.equal(posted.type, "application/sdp");
  const p = await req("PATCH", "/camera/whep/sess-1234", { headers: { "Content-Type": "application/trickle-ice-sdpfrag", "If-Match": '"e1"' }, body: "a=candidate" });
  assert.equal(p.status, 204);
  assert.equal(relayLog.at(-1).url, "/cam/whep/sess-1234");
  assert.equal(relayLog.at(-1).method, "PATCH");
  const d = await req("DELETE", "/camera/whep/sess-1234");
  assert.equal(d.status, 200);
  assert.equal(relayLog.at(-1).method, "DELETE");
  assert.equal((await req("DELETE", "/camera/whep/sess-1234")).status, 404, "forgotten after DELETE");
});

test("WHEP: 503 with one plain sentence when the camera is not ready", async () => {
  whepOk = false;
  const r = await req("POST", "/camera/whep", { headers: { "Content-Type": "application/sdp" }, body: "v=0" });
  assert.equal(r.status, 503);
  assert.equal(r.headers["content-type"], "application/json; charset=utf-8");
  assert.deepEqual(JSON.parse(r.body), { error: "The camera stream is not ready yet." });
  whepOk = true;
  assert.equal((await req("GET", "/camera/whep")).status, 405);
});
