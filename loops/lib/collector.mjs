// The small local collector the page posts its frames to: POST /frame?tag=&kind=&w=&h= with the
// raw RGBA bytes (bottom row first, as WebGL reads them). Listens on 127.0.0.1 only, on a port the
// system picks. CORS is answered because the page's origin is the dev server's port.

import { createServer } from "node:http";

export async function startCollector({ log = () => {} } = {}) {
  /** @type {Map<string, {kinds: Set<string>, got: Map<string, any>, resolve: Function, reject: Function}>} */
  const waiters = new Map();
  /** @type {Map<string, Map<string, any>>} */
  const early = new Map();
  let bytesIn = 0;

  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };

  const deliver = (tag, kind, frame) => {
    const w = waiters.get(tag);
    if (!w) {
      if (!early.has(tag)) early.set(tag, new Map());
      early.get(tag).set(kind, frame);
      return;
    }
    w.got.set(kind, frame);
    if ([...w.kinds].every((k) => w.got.has(k))) {
      waiters.delete(tag);
      w.resolve(Object.fromEntries(w.got));
    }
  };

  const server = createServer((req, res) => {
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      res.end();
      return;
    }
    const u = new URL(req.url ?? "/", "http://127.0.0.1");
    if (req.method !== "POST" || u.pathname !== "/frame") {
      res.writeHead(404, cors);
      res.end();
      return;
    }
    const tag = u.searchParams.get("tag") ?? "";
    const kind = u.searchParams.get("kind") ?? "";
    const width = Number(u.searchParams.get("w"));
    const height = Number(u.searchParams.get("h"));
    const expected = width * height * 4;
    const length = Number(req.headers["content-length"]);
    if (!tag || !kind || !(expected > 0) || length !== expected) {
      res.writeHead(400, cors);
      res.end(`bad frame: ${tag}/${kind} ${width}x${height}, ${length} bytes`);
      req.resume();
      return;
    }
    // Into the caller's buffer when it gave one of the right size (the tool reuses two), so
    // memory stays flat over hundreds of 67 MB frames.
    const target = waiters.get(tag)?.into?.[kind];
    const data = target && target.length === expected ? target : Buffer.allocUnsafe(expected);
    let at = 0;
    req.on("data", (chunk) => {
      chunk.copy(data, at);
      at += chunk.length;
    });
    req.on("end", () => {
      bytesIn += at;
      if (at !== expected) {
        res.writeHead(400, cors);
        res.end("short body");
        return;
      }
      res.writeHead(204, cors);
      res.end();
      deliver(tag, kind, { width, height, data });
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/frame`;
  log(`collector on ${url}`);

  return {
    url,
    port,
    get bytesIn() {
      return bytesIn;
    },
    /**
     * Resolves with { [kind]: { width, height, data } } once every kind of `tag` has arrived.
     * `into` ({ [kind]: Buffer }) receives the bytes instead of a new buffer when the size fits.
     */
    expect(tag, kinds, timeoutMs = 180_000, into = null) {
      const p = new Promise((resolve, reject) => {
        const got = early.get(tag) ?? new Map();
        early.delete(tag);
        const set = new Set(kinds);
        if ([...set].every((k) => got.has(k))) {
          resolve(Object.fromEntries(got));
          return;
        }
        const timer = setTimeout(() => {
          waiters.delete(tag);
          reject(new Error(`collector: ${tag} (${kinds.join(", ")}) did not arrive within ${timeoutMs} ms`));
        }, timeoutMs);
        waiters.set(tag, {
          kinds: set,
          got,
          into,
          timer,
          resolve: (v) => {
            clearTimeout(timer);
            resolve(v);
          },
          reject: (e) => {
            clearTimeout(timer);
            reject(e);
          },
        });
      });
      // A capture that fails in the page leaves this waiting: never let that crash the tool.
      p.catch(() => {});
      return p;
    },
    /** Stops waiting for `tag` (its promise rejects). */
    cancel(tag) {
      const w = waiters.get(tag);
      if (!w) return;
      waiters.delete(tag);
      w.reject(new Error(`collector: ${tag} cancelled`));
    },
    close() {
      for (const tag of [...waiters.keys()]) this.cancel(tag);
      return new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      });
    },
  };
}
