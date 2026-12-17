// Un-weave a 1440x2560 interlaced picture into what one view sees, to compare the full-colour
// still (A) with the 4:2:0 video frame (B). Scratch diagnosis tool.
// Usage: node unweave.mjs <dir> <A.rgb> <B.rgb> <quilt.rgb> <quiltW> <quiltH> <cols> <rows> <view,view,...>
import fs from "node:fs";
import path from "node:path";

const [dir, aFile, bFile, qFile, qWs, qHs, colsS, rowsS, viewsS] = process.argv.slice(2);
const W = 1440, H = 2560;
const qW = Number(qWs), qH = Number(qHs), cols = Number(colsS), rows = Number(rowsS);
const N = cols * rows;
const A = fs.readFileSync(aFile), B = fs.readFileSync(bFile), Q = fs.readFileSync(qFile);
if (A.length !== W * H * 3 || B.length !== W * H * 3 || Q.length !== qW * qH * 3) throw new Error("sizes");

const cal = { pitch: 80.72966854674557, slope: -6.623988462067681, center: 0.5643844339360533, dpi: 491 };
const tilt = H / (W * cal.slope);
const subp = 1 / (3 * W);
const pitch = (cal.pitch * W / cal.dpi) * Math.cos(Math.atan(1 / cal.slope));

/** View position 0..1 of sub-pixel c of pixel (x, y); y counted from the top of the picture. */
function viewPos(x, y, c, variant) {
  const u = (x + 0.5) / W;
  const v = variant.flipY ? 1 - (y + 0.5) / H : (y + 0.5) / H;
  let z = (u + c * subp + v * tilt) * pitch - cal.center;
  z = z - Math.floor(z);
  return variant.inv ? 1 - z : z;
}

/** The quilt's value for view k (0 = bottom-left tile) at picture place (x, y from the top), channel c. */
function quiltAt(k, x, y, c) {
  const tw = qW / cols, th = qH / rows;
  const col = k % cols, rowFromBottom = Math.floor(k / cols);
  const px = Math.min(qW - 1, Math.floor((col + (x + 0.5) / W) * tw));
  const py = Math.min(qH - 1, Math.floor((rows - 1 - rowFromBottom + (y + 0.5) / H) * th));
  return Q[(py * qW + px) * 3 + c];
}

// 1. Which variant of the formula matches the still? (sampled, mean absolute error in levels)
const variants = [
  { inv: true, flipY: true }, { inv: true, flipY: false }, { inv: false, flipY: true }, { inv: false, flipY: false },
];
let best = null;
for (const variant of variants) {
  let err = 0, n = 0;
  for (let y = 3; y < H; y += 17) for (let x = 2; x < W; x += 13) for (let c = 0; c < 3; c++) {
    const k = Math.min(N - 1, Math.floor(viewPos(x, y, c, variant) * N));
    err += Math.abs(quiltAt(k, x, y, c) - A[(y * W + x) * 3 + c]);
    n++;
  }
  variant.err = err / n;
  if (!best || variant.err < best.err) best = variant;
}
console.log("formula check (mean abs error against the still, levels of 255):", variants.map((v) => `inv ${v.inv} flipY ${v.flipY}: ${v.err.toFixed(2)}`).join(" | "));
console.log("using", JSON.stringify(best));

// 2. Sub-pixel error of B against A.
{
  let sum = 0, big = 0, n = 0, bright = 0, brightBig = 0, brightSum = 0;
  for (let i = 0; i < A.length; i++) {
    const d = Math.abs(A[i] - B[i]);
    sum += d; n++;
    if (d > 32) big++;
    if (A[i] > 96 || B[i] > 96) { bright++; brightSum += d; if (d > 32) brightBig++; }
  }
  console.log(`sub-pixel error of the video frame: mean ${(sum / n).toFixed(2)} levels; over 32 levels: ${(100 * big / n).toFixed(2)} % of all sub-pixels; among bright sub-pixels (${(100 * bright / n).toFixed(1)} % of the picture): mean ${(brightSum / bright).toFixed(1)} levels, ${(100 * brightBig / bright).toFixed(1)} % off by more than 32`);
}

// 3. What one view sees: each sub-pixel counts by how close its view is to the wanted one; the
//    picture is the weighted mean over a small neighbourhood (the lens shows one sub-pixel per
//    colour per lens every few rows, so rows must be pooled too).
function tent(buf, radiusX, radiusY) {
  const tmp = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0;
    for (let k = -radiusX; k <= radiusX; k++) { const xx = x + k; if (xx >= 0 && xx < W) s += buf[y * W + xx] * (1 - Math.abs(k) / (radiusX + 1)); }
    tmp[y * W + x] = s;
  }
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0;
    for (let k = -radiusY; k <= radiusY; k++) { const yy = y + k; if (yy >= 0 && yy < H) s += tmp[yy * W + x] * (1 - Math.abs(k) / (radiusY + 1)); }
    out[y * W + x] = s;
  }
  return out;
}
function unweave(src, view, accept = 1.2) {
  const out = Buffer.alloc(W * H * 3);
  const target = (view + 0.5) / N;
  for (let c = 0; c < 3; c++) {
    const num = new Float32Array(W * H), den = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let d = Math.abs(viewPos(x, y, c, best) - target);
      d = Math.min(d, 1 - d) * N;
      const w = d < accept ? 1 - d / accept : 0;
      den[y * W + x] = w;
      num[y * W + x] = w * src[(y * W + x) * 3 + c];
    }
    const n2 = tent(num, 4, 4), d2 = tent(den, 4, 4);
    for (let i = 0; i < W * H; i++) out[i * 3 + c] = d2[i] > 1e-4 ? Math.max(0, Math.min(255, Math.round(n2[i] / d2[i]))) : 0;
  }
  return out;
}

for (const view of viewsS.split(",").map(Number)) {
  fs.writeFileSync(path.join(dir, `view${view}-still.rgb`), unweave(A, view));
  fs.writeFileSync(path.join(dir, `view${view}-video.rgb`), unweave(B, view));
  // the true picture of that view, from the quilt, for reference
  const truth = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) truth[(y * W + x) * 3 + c] = quiltAt(view, x, y, c);
  fs.writeFileSync(path.join(dir, `view${view}-truth.rgb`), truth);
  console.log("wrote view", view);
}
