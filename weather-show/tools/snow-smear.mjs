#!/usr/bin/env node
/**
 * How wide each of the countdown's snowflakes lies in the woven picture (PLAN-countdown.md, 6 Dec).
 * An object off the Go's sharp plane is shifted from view to view, and the woven picture holds every
 * view side by side within a few pixels, so its footprint there is its own width plus about
 * 2 tan(27 deg) times its distance from that plane (the Go's 54-degree view cone), combed into bars
 * when that is more than its width; its height is not changed. That spread is the depth itself, not
 * blur: on the Go the eye sees a blend of only a few neighbouring views (the orchestrator, 6 Dec, after
 * a look on the Go). So this measures depth in the woven picture; the Go judges sharpness.
 *
 * Takes the woven stills and the centre view (view 33) of one frame from hologram-stills.mjs, with
 * and without the snow (snow=1, snow=0); finds each flake round where it falls (snowFlakeAt) in the
 * differences, and prints its footprint in the woven picture against its own size in the centre view
 * (scaled to the woven picture's pixels): `smear` is the woven width over the centre view's width, 1
 * for a flake that does not smear at all. A flake that overlaps another, or the number, is marked.
 *
 *   node weather-show/tools/snow-smear.mjs <dir> <with-case> <without-case> <cycle frame> [--json out.json] [--depth <snowDepth>]
 *   (files <dir>/<case>-f<frame>-woven.png and -v33.png; --depth: the page's snowDepth, if one was given)
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { countdownSnow, snowFlakeAt, FULL_BEAM } from "../../living-frame/src/scene/weatherLayout.ts";
import { findTool } from "../../loops/lib/find-tool.mjs";

const [dir, withCase, withoutCase, frameArg] = process.argv.slice(2);
const jsonAt = process.argv.indexOf("--json");
if (!dir || !withCase || !withoutCase || !frameArg) {
  console.error("usage: node weather-show/tools/snow-smear.mjs <dir> <with-case> <without-case> <cycle frame> [--json out.json]");
  process.exit(2);
}
const W = 1440, H = 2560, TW = 372, TH = 682;
/** The window (cm): 1440 x 2560 pixels for 7.45 x 13.24 cm, its bottom the board (y 0), its middle x 0. */
const PX_PER_CM = W / ((1440 / 491) * 2.54);
const rgb = (file) => execFileSync(findTool("ffmpeg"), ["-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 30 });
const file = (c, kind) => join(dir, `${c}-f${frameArg}-${kind}.png`);
const wovenA = rgb(file(withCase, "woven")), wovenB = rgb(file(withoutCase, "woven"));
const viewA = rgb(file(withCase, "v33")), viewB = rgb(file(withoutCase, "v33"));
const luma = (buf, i) => 0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2];
const THRESHOLD = 24;
/** The box (pixels) round (cx, cy) where the picture with snow is brighter than without, and how much of it is lit. */
function box(A, B, w, h, cx, cy, R) {
  let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1, lit = 0;
  for (let y = Math.max(0, cy - R); y < Math.min(h, cy + R); y++) {
    for (let x = Math.max(0, cx - R); x < Math.min(w, cx + R); x++) {
      const k = (y * w + x) * 3;
      if (luma(A, k) - luma(B, k) > THRESHOLD) {
        lit++;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
    }
  }
  const bw = x1 >= x0 ? x1 - x0 + 1 : 0, bh = y1 >= y0 ? y1 - y0 + 1 : 0;
  return { w: bw, h: bh, lit: bw && bh ? lit / (bw * bh) : 0 };
}
const t = (Number(frameArg) % 420) / 30;
const di = process.argv.indexOf("--depth");
const flakes = countdownSnow(di > 0 ? Number(process.argv[di + 1]) : undefined).map((f, i) => ({ i, f, p: snowFlakeAt(f, t, 14, FULL_BEAM.topY) }));
const out = [];
for (const { i, f, p } of flakes) {
  const cx = Math.round(W / 2 + p.x * PX_PER_CM);
  const cy = Math.round(H - p.y * PX_PER_CM);
  // another flake within reach of the box would be counted in it
  const near = flakes.some((o) => o.i !== i && o.p.fade > 0.05 && Math.abs(o.p.x - p.x) < 1.4 && Math.abs(o.p.y - p.y) < 1.4);
  const woven = box(wovenA, wovenB, W, H, cx, cy, 130);
  const view = box(viewA, viewB, TW, TH, Math.round((cx * TW) / W), Math.round((cy * TH) / H), 34);
  const ownW = (view.w * W) / TW, ownH = (view.h * H) / TH;
  const r = {
    flake: i, z: f.z, radiusCm: +f.radius.toFixed(3), fade: +p.fade.toFixed(2), at: [cx, cy],
    woven: { w: woven.w, h: woven.h, lit: +woven.lit.toFixed(2) }, ownPx: { w: Math.round(ownW), h: Math.round(ownH) },
    smear: ownW ? +(woven.w / ownW).toFixed(2) : null, extraPx: Math.round(woven.w - ownW),
    ...(near ? { note: "another flake nearby: not counted" } : {}),
    ...(p.fade < 0.8 ? { note: "faded: not counted" } : {}),
  };
  out.push(r);
  console.log(`flake ${i}: z ${f.z.toFixed(2)} r ${f.radius.toFixed(2)} fade ${r.fade}: woven ${woven.w} x ${woven.h} px (lit ${r.woven.lit}), own ${r.ownPx.w} x ${r.ownPx.h} px, smear ${r.smear} (+${r.extraPx} px)${r.note ? `  [${r.note}]` : ""}`);
}
if (jsonAt > 0) writeFileSync(process.argv[jsonAt + 1], JSON.stringify({ dir, withCase, withoutCase, frame: Number(frameArg), threshold: THRESHOLD, flakes: out }, null, 2) + "\n");
