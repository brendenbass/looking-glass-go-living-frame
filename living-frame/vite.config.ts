import { defineConfig, type Plugin } from "vitest/config";

/** The launcher (`kiosk/`) serves the camera relay and the heartbeat endpoint here. */
const LAUNCHER = "http://127.0.0.1:5180";

/** The parts of Node's request and response used here (this project has no Node type package). */
interface NodeRequest {
  url?: string;
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  on(event: "data", cb: (chunk: Uint8Array) => void): void;
  on(event: "end", cb: () => void): void;
}
interface NodeResponse {
  headersSent: boolean;
  writeHead(status: number, headers: Record<string, string>): void;
  end(data?: Uint8Array | string): void;
}

/**
 * Dev convenience: forwards `/camera/...` (the network camera's WHEP relay) and `/kiosk/...`
 * (the kiosk heartbeat) from this dev server to the launcher, so the page on 5173 can use the
 * network camera while the launcher runs. When it does not, the answer is a quiet 503 (JSON
 * `{"error": ...}`, the shape the page shows as the camera's error) and nothing is logged here.
 * A small middleware rather than `server.proxy`, because Vite's proxy logs a stack trace on
 * every refused connection.
 */
function launcherRelay(): Plugin {
  return {
    name: "living-frame:launcher-relay",
    configureServer(server) {
      server.middlewares.use((rawReq, rawRes, next) => {
        const req = rawReq as unknown as NodeRequest;
        const res = rawRes as unknown as NodeResponse;
        const url = req.url ?? "";
        const camera = url === "/camera" || url.startsWith("/camera/");
        const kiosk = url.startsWith("/kiosk/");
        if (!camera && !kiosk) {
          next();
          return;
        }
        const chunks: Uint8Array[] = [];
        req.on("data", (c: Uint8Array) => chunks.push(c));
        req.on("end", () => {
          void (async () => {
            const method = req.method ?? "GET";
            const headers: Record<string, string> = {};
            for (const k of ["content-type", "accept", "if-match", "authorization"]) {
              const v = req.headers[k];
              if (typeof v === "string") headers[k] = v;
            }
            let body: Uint8Array<ArrayBuffer> | undefined;
            if (method !== "GET" && method !== "HEAD" && chunks.length) {
              body = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
              let at = 0;
              for (const c of chunks) {
                body.set(c, at);
                at += c.length;
              }
            }
            try {
              const up = await fetch(`${LAUNCHER}${url}`, { method, headers, body, redirect: "manual", signal: AbortSignal.timeout(15000) });
              const out: Record<string, string> = {};
              up.headers.forEach((v, k) => {
                if (k !== "content-encoding" && k !== "content-length" && k !== "transfer-encoding" && k !== "connection") out[k] = v;
              });
              const data = new Uint8Array(await up.arrayBuffer());
              res.writeHead(up.status, out);
              res.end(data);
            } catch {
              if (res.headersSent) {
                res.end();
                return;
              }
              res.writeHead(503, { "Content-Type": "application/json", "Cache-Control": "no-store" });
              res.end(JSON.stringify({ error: camera ? "the launcher's camera relay is not running (nothing answers on 127.0.0.1:5180)" : "the launcher is not running" }));
            }
          })();
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [launcherRelay()],
  server: {
    // The perception library, the shared contract and the character bench (its contract,
    // entry context, light clamp and entries) are imported as TypeScript source from the
    // sibling folders; allow serving exactly those plus this project. The live preview
    // (`?offline=1&preview=1&show=weather`, src/preview.ts) reads the weather show's script.
    fs: { allow: [".", "../perception", "../shared", "../character-lab", "../weather-show"] },
  },
  resolve: {
    // Bench entries import "three" from their own folder, which would otherwise resolve to
    // character-lab/node_modules: a second copy of three (instanceof checks fail, two
    // renderers' worth of state). Always use this project's copy, in the page and in tests.
    dedupe: ["three"],
  },
  optimizeDeps: {
    // MediaPipe is a single ESM file resolved from ../perception/node_modules and is only
    // imported when the camera is switched on. Leaving it out of pre-bundling stops Vite from
    // discovering it late and reloading the page at that moment.
    exclude: ["@mediapipe/tasks-vision"],
  },
  // The microphone's sound classifier runs in a module Worker (perception/README.md).
  worker: { format: "es" },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
