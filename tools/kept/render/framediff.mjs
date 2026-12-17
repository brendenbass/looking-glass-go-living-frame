// usage: node framediff.mjs masterA masterB frame [frame...]: per frame, how two lossless masters differ (RGB 0..255)
import { spawnSync } from "node:child_process";
const [a, b, ...fs] = process.argv.slice(2);
const W = 1440, H = 2560;
const grab = (path, n) => spawnSync("/opt/homebrew/bin/ffmpeg", ["-hide_banner", "-loglevel", "error", ...(n > 0 ? ["-ss", ((n - 0.5) / 30).toFixed(6)] : []), "-i", path, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 }).stdout;
for (const n of fs.map(Number)) {
  const [x, y] = [grab(a, n), grab(b, n)];
  let px = 0, sum = 0, max = 0, r0 = H, r1 = -1, c0 = W, c1 = -1;
  for (let i = 0, p = 0; i < x.length; i += 3, p++) {
    const d0 = Math.abs(x[i] - y[i]), d1 = Math.abs(x[i + 1] - y[i + 1]), d2 = Math.abs(x[i + 2] - y[i + 2]);
    const d = Math.max(d0, d1, d2);
    sum += d0 + d1 + d2;
    if (d) {
      px++;
      if (d > max) max = d;
      const r = Math.floor(p / W), c = p % W;
      if (r < r0) r0 = r;
      if (r > r1) r1 = r;
      if (c < c0) c0 = c;
      if (c > c1) c1 = c;
    }
  }
  console.log(`frame ${n}: pixels differing ${px} (${((100 * px) / (W * H)).toFixed(3)} %), mean diff ${(sum / (W * H * 3)).toFixed(4)}, max ${max}${px ? `, rows ${r0}-${r1}, cols ${c0}-${c1}` : ""}`);
}
