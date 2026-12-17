#!/usr/bin/env node
/**
 * Contact sheets for the snow globe's stills (the loop maker's `--still` quilt PNGs):
 *  - `<out>/globe-stills-centre.png`: the centre view of each look, labelled;
 *  - `<out>/globe-stills-outer-views.png`: per look, the leftmost view, the centre and the
 *    rightmost view side by side (the outer-view check: nothing clipped at the cone's edges).
 *
 *   node snow-globe/tools/contact-sheet.mjs <out dir>   (the folder holding globe-<framing>-<time>/)
 *   node snow-globe/tools/contact-sheet.mjs <out dir> --looks "mountain-deep-day=mountain deep day,..." \
 *     [--outer <how many of the looks, from the first, get an outer-view row>] [--prefix mountain]
 *
 * Needs ffmpeg. Reads only; writes the two PNGs.
 */
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { findTool } from "../../loops/lib/find-tool.mjs";

const FFMPEG = findTool("ffmpeg");
const out = process.argv[2];
if (!out) throw new Error("usage: contact-sheet.mjs <out dir> [--looks dir=label,...] [--outer n] [--prefix name]");
const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : null;
};
const COLS = 11, ROWS = 6, VIEWS = 66, QW = 4092, QH = 4092;
const TW = QW / COLS, TH = QH / ROWS;
const CENTRE = Math.round(VIEWS / 2);
/** [folder under <out>, label] */
const LOOKS = arg("looks")
  ? arg("looks").split(",").map((x) => x.split("="))
  : [["ball", "day"], ["ball", "night"], ["shelf", "day"], ["shelf", "night"]].map(([f, t]) => [`globe-${f}-${t}`, `${f} ${t}`]);
const OUTER = Number(arg("outer") ?? LOOKS.length);
const PREFIX = arg("prefix") ?? "globe";

/** One view of a quilt PNG (view 0 at the bottom left) as RGB bytes. */
function tile(png, view) {
  const col = view % COLS, row = Math.floor(view / COLS);
  const x = Math.round(col * TW), y = Math.round(QH - (row + 1) * TH);
  return execFileSync(FFMPEG, ["-v", "error", "-i", png, "-vf", `crop=${Math.round(TW)}:${Math.round(TH)}:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 64 << 20 });
}

// a 5 x 7 capital font for the labels
const G = {
  A: "01110 10001 10001 11111 10001 10001 10001", B: "11110 10001 10001 11110 10001 10001 11110", C: "01110 10001 10000 10000 10000 10001 01110",
  D: "11110 10001 10001 10001 10001 10001 11110", E: "11111 10000 10000 11110 10000 10000 11111", F: "11111 10000 10000 11110 10000 10000 10000",
  G: "01110 10001 10000 10111 10001 10001 01111", H: "10001 10001 10001 11111 10001 10001 10001", I: "01110 00100 00100 00100 00100 00100 01110",
  L: "10000 10000 10000 10000 10000 10000 11111", M: "10001 11011 10101 10101 10001 10001 10001", P: "11110 10001 10001 11110 10000 10000 10000", N: "10001 11001 10101 10011 10001 10001 10001", O: "01110 10001 10001 10001 10001 10001 01110",
  R: "11110 10001 10001 11110 10100 10010 10001", S: "01111 10000 10000 01110 00001 00001 11110", T: "11111 00100 00100 00100 00100 00100 00100",
  U: "10001 10001 10001 10001 10001 10001 01110", V: "10001 10001 10001 10001 10001 01010 00100", W: "10001 10001 10001 10101 10101 10101 01010",
  Y: "10001 10001 01010 00100 00100 00100 00100", " ": "00000 00000 00000 00000 00000 00000 00000",
  0: "01110 10001 10011 10101 11001 10001 01110", 1: "00100 01100 00100 00100 00100 00100 01110", 2: "01110 10001 00001 00010 00100 01000 11111",
  3: "11110 00001 00001 01110 00001 00001 11110", 4: "00010 00110 01010 10010 11111 00010 00010", 5: "11111 10000 11110 00001 00001 10001 01110",
  6: "00110 01000 10000 11110 10001 10001 01110", 7: "11111 00001 00010 00100 01000 01000 01000", 8: "01110 10001 10001 01110 10001 10001 01110",
  9: "01110 10001 10001 01111 00001 00010 01100",
};
function text(rgb, W, x, y, s, k = 3) {
  [...s.toUpperCase()].forEach((ch, i) => {
    const rows = (G[ch] ?? G[" "]).split(" ");
    rows.forEach((r, ry) => [...r].forEach((b, rx) => {
      if (b !== "1") return;
      for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) {
        const p = ((y + ry * k + dy) * W + x + (i * 6 + rx) * k + dx) * 3;
        rgb[p] = rgb[p + 1] = rgb[p + 2] = 235;
      }
    }));
  });
}

function sheet(items, cols, file) {
  const w = Math.round(TW), h = Math.round(TH), pad = 14, labelH = 7 * 3 + 10;
  const rows = Math.ceil(items.length / cols);
  const W = pad + cols * (w + pad), H = pad + rows * (labelH + h + pad);
  const rgb = Buffer.alloc(W * H * 3, 24);
  items.forEach((it, k) => {
    const cx = pad + (k % cols) * (w + pad), cy = pad + Math.floor(k / cols) * (labelH + h + pad);
    text(rgb, W, cx, cy, it.label, Math.max(1, Math.min(3, Math.floor(w / (it.label.length * 6)))));
    for (let r = 0; r < h; r++) it.rgb.copy(rgb, ((cy + labelH + r) * W + cx) * 3, r * w * 3, (r + 1) * w * 3);
  });
  execFileSync(FFMPEG, ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-i", "-", "-frames:v", "1", file], { input: rgb });
  console.log(`${file} (${W}x${H})`);
}

const quilt = (name) => {
  const dir = join(out, name);
  const png = readdirSync(dir).find((n) => /-frame0_qs11x6a0\.5625\.png$/.test(n));
  if (!png) throw new Error(`no quilt PNG in ${dir}`);
  return join(dir, png);
};
sheet(LOOKS.map(([name, label]) => ({ label, rgb: tile(quilt(name), CENTRE) })), Math.min(5, LOOKS.length), join(out, `${PREFIX}-stills-centre.png`));
sheet(LOOKS.slice(0, OUTER).flatMap(([name, label]) => [0, CENTRE, VIEWS - 1].map((v) => ({ label: `${label} view ${v}`, rgb: tile(quilt(name), v) }))), 3, join(out, `${PREFIX}-stills-outer-views.png`));
