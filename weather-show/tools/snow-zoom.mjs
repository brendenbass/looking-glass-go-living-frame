#!/usr/bin/env node
/**
 * A strip of the countdown's snowflakes as the woven picture holds them, each cut out at full size
 * (doubled, nearest pixel) round where it falls, labelled with its depth: to see where a flake keeps
 * its six arms and where it smears into bars (PLAN-countdown.md, 6 Dec). Flakes fainter than `--fade`
 * are left out.
 *
 *   node weather-show/tools/snow-zoom.mjs <woven.png> <cycle frame> <out.png> [--fade 0.8] [--depth <snowDepth>]
 * (--depth: the page's snowDepth, if the still was made with one)
 */
import { execFileSync } from "node:child_process";
import { countdownSnow, snowFlakeAt, FULL_BEAM } from "../../living-frame/src/scene/weatherLayout.ts";
import { writeSheet } from "../../snow-globe/tools/sheet-lib.mjs";
import { findTool } from "../../loops/lib/find-tool.mjs";

const [file, frameArg, outFile] = process.argv.slice(2);
const fi = process.argv.indexOf("--fade");
const minFade = fi > 0 ? Number(process.argv[fi + 1]) : 0.8;
const di = process.argv.indexOf("--depth");
const depth = di > 0 ? Number(process.argv[di + 1]) : undefined;
if (!file || !frameArg || !outFile) {
  console.error("usage: node weather-show/tools/snow-zoom.mjs <woven.png> <cycle frame> <out.png> [--fade 0.8] [--depth <snowDepth>]");
  process.exit(2);
}
const W = 1440, H = 2560, PX_PER_CM = W / ((1440 / 491) * 2.54), S = 200, Z = 2;
const img = execFileSync(findTool("ffmpeg"), ["-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 30 });
const t = (Number(frameArg) % 420) / 30;
const items = [];
countdownSnow(depth)
  .map((f, i) => ({ f, i, p: snowFlakeAt(f, t, 14, FULL_BEAM.topY) }))
  .filter((o) => o.p.fade >= minFade)
  .sort((a, b) => b.f.z - a.f.z)
  .forEach(({ f, i, p }) => {
    const cx = Math.round(W / 2 + p.x * PX_PER_CM), cy = Math.round(H - p.y * PX_PER_CM);
    const rgb = new Uint8Array(S * Z * S * Z * 3);
    for (let y = 0; y < S * Z; y++) {
      for (let x = 0; x < S * Z; x++) {
        const sx = cx - S / 2 + Math.floor(x / Z), sy = cy - S / 2 + Math.floor(y / Z);
        if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
        const k = (sy * W + sx) * 3, o = (y * S * Z + x) * 3;
        rgb[o] = img[k]; rgb[o + 1] = img[k + 1]; rgb[o + 2] = img[k + 2];
      }
    }
    items.push({ label: `${i} ${f.z > 0 ? "FRONT" : f.z < 0 ? "BACK" : "AT"} ${Math.abs(f.z).toFixed(2)}`, rgb, w: S * Z, h: S * Z });
  });
writeSheet(items, items.length, outFile);
console.log(`${items.length} flakes: ${outFile}`);
