// A folder standing in for the Go's /home/lkg/data (the tools' real bash scripts run against it
// with bash on the Mac), and small fakes. Nothing here renders or contacts the Go.

import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localTransport } from "../../weather-show/daily/lib/go.mjs";

export const md5 = (b) => createHash("md5").update(b).digest("hex");
export const SHOW = ["01-sleep.mp4", "02-wake.mp4", "03-digits-on.mp4", "04-weather.mp4", "05-digits-off.mp4", "06-return.mp4"];

/** A stand-in Go: the day's show and someone's hand-made look (00a-…) in media/, a file in held/. */
export function goWorld() {
  const tmp = mkdtempSync(join(tmpdir(), "tools-go-"));
  const data = join(tmp, "data");
  mkdirSync(join(data, "media"), { recursive: true });
  mkdirSync(join(data, "held"), { recursive: true });
  for (const n of SHOW) {
    writeFileSync(join(data, "media", n), `show ${n}`);
    writeFileSync(join(data, "media", `${n}.json`), `{"finished":true,"repeat":1,"wide":2}\n`);
  }
  writeFileSync(join(data, "media", "00a-globe.png"), "a picture");
  writeFileSync(join(data, "media", "00a-globe.png.json"), `{"quilt_settings":{}}\n`);
  writeFileSync(join(data, "held", "lkg-player.stock"), "stock player");
  const go = { host: "test-go", key: "/nonexistent", data, restart: `echo restarted >> "$D/../restarts.log"` };
  return { tmp, data, go, transport: localTransport() };
}

export const restarts = (w) => (existsSync(join(w.tmp, "restarts.log")) ? readFileSync(join(w.tmp, "restarts.log"), "utf8").split("\n").filter(Boolean).length : 0);

/** Every file under a folder (hidden ones too) as { relative path: contents }. */
export function tree(dir, base = dir, out = {}) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) tree(p, base, out);
    else out[p.slice(base.length + 1)] = readFileSync(p, "utf8");
  }
  return out;
}

/** A transport that corrupts the copy of one file. */
export function corrupting(inner, name) {
  return {
    ...inner,
    async copy(local, remote, o) {
      const r = await inner.copy(local, remote, o);
      if (remote.endsWith(`/.${name}.part`)) writeFileSync(remote, readFileSync(remote, "utf8") + "x");
      return r;
    },
  };
}

/** A transport whose scripts first put `bin` on PATH (fake gst-launch-1.0, pgrep, …). */
export function withPath(inner, bin) {
  return { ...inner, run: (script, o) => inner.run(`export PATH=${bin}:$PATH\n${script}`, o) };
}

export function fakeBin(dir, files) {
  mkdirSync(dir, { recursive: true });
  for (const [name, body] of Object.entries(files)) {
    writeFileSync(join(dir, name), `#!/bin/bash\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  }
  return dir;
}
