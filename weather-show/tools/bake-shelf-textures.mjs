#!/usr/bin/env node
/**
 * Draws the shelf's wood and its two book covers once in headless Chrome (living-frame's own
 * drawWood and drawCover) and stores them as pictures in living-frame/src/scene/baked/, which the
 * page loads instead of drawing them at every load (textures.ts; the one-level fault, LESSONS.md,
 * 17 Dec 2026).
 *
 * Chrome's GPU canvas sometimes lays a few anti-aliased lines down differently, so each one is drawn
 * until its pixels are those every stored home picture was made from (SHA-256 below), up to 20 times,
 * and the stored picture is read back through an <img> and checked against the same hash.
 *
 *   node weather-show/tools/bake-shelf-textures.mjs [--port 5214] [--accept-new]
 *
 * --accept-new stores the most frequent drawing when none matches (only after the drawing code is
 * changed on purpose; every home picture then changes and must be made again).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startChrome, startVite, stopProcess } from "../../loops/lib/procs.mjs";
import { CdpPage } from "../../loops/lib/cdp.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const PORT = Number(args.includes("--port") ? args[args.indexOf("--port") + 1] : "5214");
const ACCEPT_NEW = args.includes("--accept-new");
const OUT = join(ROOT, "living-frame/src/scene/baked");

/** The pixels (RGBA, as getImageData gives them) that the stored home pictures were made from: SHA-256, first 6 bytes (flake-probe.mjs). */
const GOOD = { wood: "8a3a19014de6", "cover-3": "6abf81f75fcc", "cover-9": "b009c45a3adc" };
const DRAW = { wood: "m.drawWood()", "cover-3": "m.drawCover(3)", "cover-9": "m.drawCover(9)" };

/** A PNG of RGBA pixels (8 bits, no colour chunks: the page uploads it unchanged). */
function pngOf(rgba, w, h) {
  const crcTable = new Int32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c;
  });
  const crc = (buf) => {
    let c = -1;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bits
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

const HASH = `async (d) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", d))].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("")`;

const profileDir = mkdtempSync(join(tmpdir(), "bake-shelf-"));
let vite = null;
let chrome = null;
let failed = false;
try {
  vite = await startVite({ livingFrameDir: join(ROOT, "living-frame"), port: PORT, log: () => {} });
  chrome = await startChrome({ profileDir, log: () => {} });
  // any document of the dev server's origin, so the page's modules can be imported
  const page = await CdpPage.open(chrome.cdp, `${vite.url}src/scene/textures.ts`);
  await new Promise((r) => setTimeout(r, 1000));
  mkdirSync(OUT, { recursive: true });
  for (const [name, good] of Object.entries(GOOD)) {
    const got = await page.evaluate(`(async () => {
      const m = await import("/src/scene/textures.ts");
      const hash = ${HASH};
      const seen = {};
      for (let i = 0; i < 20; i++) {
        const c = ${DRAW[name]};
        const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        const h = await hash(d);
        seen[h] = (seen[h] || 0) + 1;
        if (h === ${JSON.stringify(good)} || (${ACCEPT_NEW} && i === 19)) {
          let s = "";
          for (let j = 0; j < d.length; j += 0x8000) s += String.fromCharCode(...d.subarray(j, j + 0x8000));
          return { w: c.width, h: c.height, hash: h, tries: i + 1, seen, b64: btoa(s) };
        }
      }
      return { seen };
    })()`);
    if (!got.b64) {
      console.error(`${name}: none of 20 drawings matched the stored pictures' ${good} (seen ${JSON.stringify(got.seen)}); nothing stored`);
      failed = true;
      continue;
    }
    const rgba = Buffer.from(got.b64, "base64");
    for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) throw new Error(`${name}: not opaque at pixel ${(i - 3) / 4}`);
    const file = join(OUT, `shelf-${name}.png`);
    writeFileSync(file, pngOf(rgba, got.w, got.h));
    // read back through an <img>, as the page will load it
    const back = await page.evaluate(`(async () => {
      const img = new Image();
      img.src = "/src/scene/baked/shelf-${name}.png?t=" + Date.now();
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      const x = c.getContext("2d", { willReadFrequently: true });
      x.drawImage(img, 0, 0);
      return (${HASH})(x.getImageData(0, 0, c.width, c.height).data);
    })()`);
    console.log(`${name}: ${got.w}x${got.h}, drawn ${got.tries} time(s) (seen ${JSON.stringify(got.seen)}), stored ${file.replace(ROOT + "/", "")}, read back ${back}${back === got.hash ? " (same)" : " DIFFERS"}`);
    if (back !== got.hash) failed = true;
  }
} finally {
  if (chrome) await stopProcess(chrome.proc).catch(() => {});
  if (vite) await stopProcess(vite.proc).catch(() => {});
  rmSync(profileDir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
