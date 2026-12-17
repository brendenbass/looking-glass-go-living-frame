import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { defineConfig } from "vite";

const here = dirname(fileURLToPath(import.meta.url));
const capturesDir = resolve(here, "captures");

/**
 * Dev-server-only endpoint so an agent can save capture sheets to disk without a browser download:
 * POST /__lab/save {"name": "<entry>/<file>.png", "dataUrl": "data:image/png;base64,..."}
 * writes captures/<entry>/<file>.png. Names are restricted to [A-Za-z0-9_.-] segments.
 */
function saveCaptures(): Plugin {
  return {
    name: "character-lab-save-captures",
    configureServer(server) {
      server.middlewares.use("/__lab/save", (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("POST only");
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        req.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 64 * 1024 * 1024) req.destroy();
          else chunks.push(chunk);
        });
        req.on("end", () => {
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { name?: unknown; dataUrl?: unknown };
            const name = typeof body.name === "string" ? body.name : "";
            const dataUrl = typeof body.dataUrl === "string" ? body.dataUrl : "";
            const segments = name.split("/");
            const valid =
              segments.length >= 1 &&
              segments.length <= 3 &&
              segments.every((s) => /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(s) && !s.includes("..")) &&
              name.endsWith(".png");
            const prefix = "data:image/png;base64,";
            if (!valid || !dataUrl.startsWith(prefix)) throw new Error("bad name or data");
            const file = join(capturesDir, ...segments);
            mkdirSync(dirname(file), { recursive: true });
            writeFileSync(file, Buffer.from(dataUrl.slice(prefix.length), "base64"));
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify({ savedTo: `captures/${segments.join("/")}` }));
          } catch (error) {
            res.statusCode = 400;
            res.end(String(error));
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [saveCaptures()],
  server: { port: 5175, strictPort: true },
  preview: { port: 5177, strictPort: true },
  build: { chunkSizeWarningLimit: 2000 },
});
