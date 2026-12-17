// The frame's own web server on 127.0.0.1: the built page, the camera's WHEP door, the
// page's heartbeat and the launcher's status. Built-in node:http only.

import fs from "node:fs";
import http from "node:http";
import path from "node:path";

export const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".cjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".bin": "application/octet-stream",
  ".task": "application/octet-stream",
  ".tflite": "application/octet-stream",
  ".onnx": "application/octet-stream",
  ".hdr": "application/octet-stream",
  ".ktx2": "image/ktx2",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
};

export function contentTypeFor(file) {
  return CONTENT_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";
}

/**
 * Maps a request path to a file inside `root`, or null when the path must not be served:
 * anything that is not valid percent-encoding, holds a NUL or a backslash, climbs out with
 * "..", or names a hidden (dot) file or folder. Pure: does not touch the disk.
 */
export function resolveStaticPath(root, urlPath) {
  if (typeof urlPath !== "string" || !urlPath.startsWith("/")) return null;
  const q = urlPath.search(/[?#]/);
  const rawPath = q >= 0 ? urlPath.slice(0, q) : urlPath;
  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.includes("\\")) return null;
  const segments = decoded.split("/");
  for (const seg of segments) {
    if (seg === "..") return null;
    if (seg.startsWith(".") && seg !== "") return null;
  }
  const rootAbs = path.resolve(root);
  const full = path.resolve(rootAbs, `.${path.posix.normalize(decoded)}`);
  if (full !== rootAbs && !full.startsWith(rootAbs + path.sep)) return null;
  return full;
}

function sendJson(res, status, body, extraHeaders = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(text),
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  res.end(text);
}

function sendText(res, status, text) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Content-Length": Buffer.byteLength(text) });
  res.end(text);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error("too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/** Host header check: blocks DNS-rebinding pages from reading the camera through us. */
export function hostAllowed(hostHeader, port) {
  if (!hostHeader) return false;
  const allowed = new Set([`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]);
  return allowed.has(hostHeader.toLowerCase());
}

/** Origin check for POSTs: none (same-origin fetch may omit it), or our own origin. */
export function originAllowed(origin, port) {
  if (origin === undefined || origin === "") return true;
  return origin === `http://localhost:${port}` || origin === `http://127.0.0.1:${port}`;
}

/** Reads one cookie from a Cookie header. */
export function readCookie(header, name) {
  if (typeof header !== "string") return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

export const LAUNCH_COOKIE = "frame_launch";
const TOKEN = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * /kiosk/launch?t=<token>&next=<path>: the launcher opens Chrome here. The answer sets a
 * cookie with this launch's token and sends the browser on to the page, so every heartbeat
 * from that Chrome carries the token and heartbeats from any other page can be told apart.
 * Returns { status, headers } or null when the request is not valid.
 */
export function launchRedirect(urlPath) {
  let u;
  try {
    u = new URL(urlPath, "http://frame.invalid");
  } catch {
    return null;
  }
  const t = u.searchParams.get("t") ?? "";
  const next = u.searchParams.get("next") ?? "/";
  if (!TOKEN.test(t)) return null;
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return null;
  return {
    status: 302,
    headers: {
      Location: next,
      "Set-Cookie": `${LAUNCH_COOKIE}=${t}; Path=/; HttpOnly; SameSite=Strict`,
      "Cache-Control": "no-store",
    },
  };
}

/** Turns the relay's Location header into the id we hand out under /camera/whep/. */
export function whepSessionId(location) {
  if (!location) return null;
  let p = location;
  try {
    p = new URL(location, "http://relay.invalid").pathname;
  } catch {
    return null;
  }
  const i = p.indexOf("/whep/");
  if (i < 0) return null;
  const id = p.slice(i + "/whep/".length);
  if (!/^[A-Za-z0-9._~-]{1,200}$/.test(id)) return null;
  return id;
}

/**
 * opts:
 *   siteDir, port, host,
 *   getWhepTarget(): { ok: true, url: "http://127.0.0.1:18889/cam/whep", path } | { ok: false, error }
 *   onHeartbeat(body, receivedAt)
 *   getStatus(): object
 *   logger
 */
export function createWebServer(opts) {
  const { siteDir, port, host = "127.0.0.1", logger } = opts;
  const sessions = new Map(); // our id -> { base: "http://127.0.0.1:18889/cam/whep", createdAt }
  const stats = { requests: 0, whepOffers: 0, whepOk: 0, whepRefused: 0, heartbeats: 0 };

  async function serveStatic(req, res, urlPath) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" });
      res.end();
      return;
    }
    const full = resolveStaticPath(siteDir, urlPath);
    if (!full) return sendText(res, 404, "Not found");
    let file = full;
    let st;
    try {
      st = await fs.promises.stat(file);
      if (st.isDirectory()) {
        file = path.join(file, "index.html");
        st = await fs.promises.stat(file);
      }
      if (!st.isFile()) return sendText(res, 404, "Not found");
      // Symlinks must not lead outside the site folder either.
      const [realRoot, realFile] = await Promise.all([fs.promises.realpath(siteDir), fs.promises.realpath(file)]);
      if (realFile !== realRoot && !realFile.startsWith(realRoot + path.sep)) return sendText(res, 404, "Not found");
    } catch {
      return sendText(res, 404, "Not found");
    }
    res.writeHead(200, {
      "Content-Type": contentTypeFor(file),
      "Content-Length": st.size,
      // The page is rebuilt in place; always check for a newer copy.
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
    });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file)
      .on("error", () => res.destroy())
      .pipe(res);
  }

  async function whepOffer(req, res) {
    stats.whepOffers += 1;
    const target = opts.getWhepTarget();
    if (!target.ok) {
      stats.whepRefused += 1;
      return sendJson(res, 503, { error: target.error });
    }
    let body;
    try {
      body = await readBody(req, 256 * 1024);
    } catch (err) {
      return sendJson(res, err.status ?? 400, { error: "The offer could not be read." });
    }
    let upstream;
    try {
      upstream = await fetch(target.url, {
        method: "POST",
        headers: { "Content-Type": "application/sdp" },
        body,
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      stats.whepRefused += 1;
      return sendJson(res, 503, { error: "The camera relay is not answering right now." });
    }
    const answer = Buffer.from(await upstream.arrayBuffer());
    if (upstream.status === 404) {
      stats.whepRefused += 1;
      return sendJson(res, 503, { error: "The camera stream is not ready yet." });
    }
    if (upstream.status !== 201) {
      stats.whepRefused += 1;
      logger?.warn("camera relay refused a WHEP offer", { status: upstream.status, body: answer.toString("utf8").slice(0, 200) });
      return sendJson(res, upstream.status >= 500 ? 502 : upstream.status, {
        error: `The camera relay refused the connection (status ${upstream.status}).`,
      });
    }
    stats.whepOk += 1;
    const headers = { "Content-Type": "application/sdp", "Content-Length": answer.length, "Cache-Control": "no-store" };
    const id = whepSessionId(upstream.headers.get("location"));
    if (id) {
      sessions.set(id, { base: target.url, createdAt: Date.now() });
      headers.Location = `/camera/whep/${id}`;
      // Forget sessions after a day; the relay drops them far sooner.
      for (const [k, v] of sessions) if (Date.now() - v.createdAt > 86_400_000) sessions.delete(k);
    }
    for (const h of ["etag", "accept-patch", "link"]) {
      const v = upstream.headers.get(h);
      if (v) headers[h.replace(/(^|-)([a-z])/g, (m) => m.toUpperCase())] = v;
    }
    res.writeHead(201, headers);
    res.end(answer);
  }

  async function whepSession(req, res, id) {
    if (req.method !== "DELETE" && req.method !== "PATCH") {
      res.writeHead(405, { Allow: "DELETE, PATCH" });
      return res.end();
    }
    const s = sessions.get(id);
    if (!s) return sendJson(res, 404, { error: "That camera session is not known." });
    let body;
    try {
      body = await readBody(req, 64 * 1024);
    } catch (err) {
      return sendJson(res, err.status ?? 400, { error: "The request could not be read." });
    }
    const headers = {};
    for (const h of ["content-type", "if-match"]) if (req.headers[h]) headers[h] = req.headers[h];
    let upstream;
    try {
      upstream = await fetch(`${s.base}/${id}`, {
        method: req.method,
        headers,
        body: req.method === "PATCH" ? body : undefined,
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      if (req.method === "DELETE") sessions.delete(id);
      return sendJson(res, 503, { error: "The camera relay is not answering right now." });
    }
    if (req.method === "DELETE") sessions.delete(id);
    const out = Buffer.from(await upstream.arrayBuffer());
    const h = { "Content-Length": out.length };
    const ct = upstream.headers.get("content-type");
    if (ct) h["Content-Type"] = ct;
    const etag = upstream.headers.get("etag");
    if (etag) h.ETag = etag;
    res.writeHead(upstream.status, h);
    res.end(out);
  }

  async function heartbeat(req, res) {
    let body;
    try {
      body = await readBody(req, 64 * 1024);
    } catch (err) {
      return sendJson(res, err.status ?? 400, { error: "The heartbeat could not be read." });
    }
    let data;
    try {
      data = JSON.parse(body.toString("utf8") || "{}");
    } catch {
      return sendJson(res, 400, { error: "The heartbeat is not JSON." });
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) return sendJson(res, 400, { error: "The heartbeat must be a JSON object." });
    stats.heartbeats += 1;
    try {
      opts.onHeartbeat?.(data, Date.now(), { launchToken: readCookie(req.headers.cookie, LAUNCH_COOKIE) });
    } catch (err) {
      logger?.warn("heartbeat handler failed", String(err?.message ?? err));
    }
    res.writeHead(204, { "Cache-Control": "no-store" });
    res.end();
  }

  const server = http.createServer(async (req, res) => {
    stats.requests += 1;
    try {
      if (!hostAllowed(req.headers.host, port)) return sendText(res, 421, "Wrong host");
      const urlPath = (req.url ?? "/").split("?")[0];
      if (urlPath === "/camera/whep") {
        if (req.method !== "POST") {
          res.writeHead(405, { Allow: "POST" });
          return res.end();
        }
        if (!originAllowed(req.headers.origin, port)) return sendJson(res, 403, { error: "Not allowed from this page." });
        return await whepOffer(req, res);
      }
      if (urlPath.startsWith("/camera/whep/")) {
        if (!originAllowed(req.headers.origin, port)) return sendJson(res, 403, { error: "Not allowed from this page." });
        const id = urlPath.slice("/camera/whep/".length);
        if (!/^[A-Za-z0-9._~-]{1,200}$/.test(id)) return sendJson(res, 404, { error: "That camera session is not known." });
        return await whepSession(req, res, id);
      }
      if (urlPath === "/kiosk/heartbeat") {
        if (req.method !== "POST") {
          res.writeHead(405, { Allow: "POST" });
          return res.end();
        }
        if (!originAllowed(req.headers.origin, port)) return sendJson(res, 403, { error: "Not allowed from this page." });
        return await heartbeat(req, res);
      }
      if (urlPath === "/kiosk/launch") {
        const r = launchRedirect(req.url ?? "/");
        if (!r) return sendText(res, 400, "Bad launch link");
        res.writeHead(r.status, r.headers);
        return res.end();
      }
      if (urlPath === "/kiosk/status") {
        if (req.method !== "GET" && req.method !== "HEAD") {
          res.writeHead(405, { Allow: "GET" });
          return res.end();
        }
        return sendJson(res, 200, opts.getStatus ? opts.getStatus() : {});
      }
      return await serveStatic(req, res, req.url ?? "/");
    } catch (err) {
      logger?.error("web server error", String(err?.stack ?? err));
      if (!res.headersSent) sendText(res, 500, "Internal error");
      else res.destroy();
    }
  });
  server.keepAliveTimeout = 5000;

  return {
    server,
    stats,
    sessions,
    listen() {
      return new Promise((resolve, reject) => {
        const onError = (err) => {
          server.off("listening", onListening);
          reject(err);
        };
        const onListening = () => {
          server.off("error", onError);
          resolve(server.address());
        };
        server.once("error", onError);
        server.once("listening", onListening);
        server.listen({ port, host, exclusive: true });
      });
    },
    close() {
      return new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      });
    },
  };
}
