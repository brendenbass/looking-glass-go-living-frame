// Labelled contact sheets for the snow globe's tools: a 5 x 7 capital font and a grid of RGB pictures.
import { execFileSync } from "node:child_process";
import { findTool } from "../../loops/lib/find-tool.mjs";

export const FFMPEG = findTool("ffmpeg");

const G = {
  A: "01110 10001 10001 11111 10001 10001 10001", B: "11110 10001 10001 11110 10001 10001 11110", C: "01110 10001 10000 10000 10000 10001 01110",
  D: "11110 10001 10001 10001 10001 10001 11110", E: "11111 10000 10000 11110 10000 10000 11111", F: "11111 10000 10000 11110 10000 10000 10000",
  G: "01110 10001 10000 10111 10001 10001 01111", H: "10001 10001 10001 11111 10001 10001 10001", I: "01110 00100 00100 00100 00100 00100 01110",
  K: "10001 10010 10100 11000 10100 10010 10001", L: "10000 10000 10000 10000 10000 10000 11111", M: "10001 11011 10101 10101 10001 10001 10001",
  N: "10001 11001 10101 10011 10001 10001 10001", O: "01110 10001 10001 10001 10001 10001 01110", P: "11110 10001 10001 11110 10000 10000 10000",
  R: "11110 10001 10001 11110 10100 10010 10001", S: "01111 10000 10000 01110 00001 00001 11110", T: "11111 00100 00100 00100 00100 00100 00100",
  U: "10001 10001 10001 10001 10001 10001 01110", V: "10001 10001 10001 10001 10001 01010 00100", W: "10001 10001 10001 10101 10101 10101 01010",
  Y: "10001 10001 01010 00100 00100 00100 00100", " ": "00000 00000 00000 00000 00000 00000 00000", ".": "00000 00000 00000 00000 00000 01100 01100",
  0: "01110 10001 10011 10101 11001 10001 01110", 1: "00100 01100 00100 00100 00100 00100 01110", 2: "01110 10001 00001 00010 00100 01000 11111",
  3: "11110 00001 00001 01110 00001 00001 11110", 4: "00010 00110 01010 10010 11111 00010 00010", 5: "11111 10000 11110 00001 00001 10001 01110",
  6: "00110 01000 10000 11110 10001 10001 01110", 7: "11111 00001 00010 00100 01000 01000 01000", 8: "01110 10001 10001 01110 10001 10001 01110",
  9: "01110 10001 10001 01111 00001 00010 01100",
};

export function text(rgb, W, x, y, s, k = 3) {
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

/** Writes a PNG of `items` ({ label, rgb, w, h }, all the same size) in `cols` columns, each labelled above. */
export function writeSheet(items, cols, file) {
  const { w, h } = items[0];
  const pad = 14, labelH = 7 * 3 + 10;
  const rows = Math.ceil(items.length / cols);
  const W = pad + cols * (w + pad), H = pad + rows * (labelH + h + pad);
  const rgb = Buffer.alloc(W * H * 3, 24);
  items.forEach((it, k) => {
    const cx = pad + (k % cols) * (w + pad), cy = pad + Math.floor(k / cols) * (labelH + h + pad);
    text(rgb, W, cx, cy, it.label, Math.max(1, Math.min(3, Math.floor(w / (it.label.length * 6)))));
    for (let r = 0; r < h; r++) Buffer.from(it.rgb.buffer, it.rgb.byteOffset, it.rgb.length).copy(rgb, ((cy + labelH + r) * W + cx) * 3, r * w * 3, (r + 1) * w * 3);
  });
  execFileSync(FFMPEG, ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-i", "-", "-frames:v", "1", file], { input: rgb, maxBuffer: 1 << 30 });
  return { width: W, height: H };
}
