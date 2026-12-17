// Pixel maths on raw RGBA / RGB byte arrays. Pure functions (unit-tested).
//
// Conventions: buffers are row-major, `channels` bytes a pixel (4 for RGBA as WebGL reads it, 3 for
// RGB from ffmpeg), alpha ignored. Frames read from WebGL have their BOTTOM row first; the quilt
// helpers say which order they use.

/**
 * How much two pictures differ, over R, G and B (alpha ignored), on the 0..255 scale:
 * - `mean`: mean absolute difference over every pixel and colour channel;
 * - `max`: the largest difference of any channel of any pixel;
 * - `perChannel`: mean and largest per channel (r, g, b);
 * - `p99`, `p999`: percentiles of each pixel's largest channel difference;
 * - `over`: the fraction of pixels whose largest channel difference is more than `threshold`;
 * - `mse`: mean squared difference (for ranking).
 */
export function diffStats(a, b, { channels = 4, threshold = 16 } = {}) {
  if (a.length !== b.length) throw new RangeError(`diffStats: ${a.length} and ${b.length} bytes`);
  const n = Math.floor(a.length / channels);
  const hist = new Float64Array(256);
  let sr = 0, sg = 0, sb = 0, mr = 0, mg = 0, mb = 0, sq = 0;
  for (let p = 0, i = 0; p < n; p++, i += channels) {
    const dr = Math.abs(a[i] - b[i]);
    const dg = Math.abs(a[i + 1] - b[i + 1]);
    const db = Math.abs(a[i + 2] - b[i + 2]);
    sr += dr;
    sg += dg;
    sb += db;
    sq += dr * dr + dg * dg + db * db;
    if (dr > mr) mr = dr;
    if (dg > mg) mg = dg;
    if (db > mb) mb = db;
    hist[dr > dg ? (dr > db ? dr : db) : dg > db ? dg : db]++;
  }
  const pct = (q) => {
    const want = q * n;
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= want) return v;
    }
    return 255;
  };
  let over = 0;
  for (let v = threshold + 1; v < 256; v++) over += hist[v];
  return {
    mean: (sr + sg + sb) / (3 * n),
    max: Math.max(mr, mg, mb),
    perChannel: { mean: [sr / n, sg / n, sb / n], max: [mr, mg, mb] },
    p99: pct(0.99),
    p999: pct(0.999),
    over: over / n,
    threshold,
    mse: sq / (3 * n),
  };
}

/** Mean squared difference over R, G, B only (fast; for ranking loop candidates). */
export function mseRGB(a, b, channels = 3) {
  let s = 0;
  const len = a.length;
  for (let i = 0; i < len; i += channels) {
    const dr = a[i] - b[i];
    const dg = a[i + 1] - b[i + 1];
    const db = a[i + 2] - b[i + 2];
    s += dr * dr + dg * dg + db * db;
  }
  return s / ((len / channels) * 3);
}

/** The view the library's "center" inline view shows: round(views / 2) (holoplay-core's shader). */
export function centreViewIndex(views) {
  return Math.round(views / 2);
}

/**
 * Where view `view` sits in a quilt of `columns` x `rows` tiles of `tileW` x `tileH`: view 0 at the
 * bottom left, along the bottom row first. `x` from the left; `yBottom` from the bottom (WebGL's
 * order); `yTop` from the top (an image file's order) for a quilt `quiltH` tall.
 */
export function tileRect(view, columns, rows, tileW, tileH, quiltH = rows * tileH) {
  if (!Number.isInteger(view) || view < 0 || view >= columns * rows) throw new RangeError(`view ${view} not in ${columns}x${rows}`);
  const col = view % columns;
  const row = Math.floor(view / columns);
  return { col, row, x: col * tileW, yBottom: row * tileH, yTop: quiltH - (row + 1) * tileH, w: tileW, h: tileH };
}

/** Copies a w x h rectangle at (x, y) out of `src` (`srcW` pixels wide), keeping its row order. */
export function extractRect(src, srcW, x, y, w, h, channels = 4) {
  const out = new Uint8Array(w * h * channels);
  for (let r = 0; r < h; r++) {
    const from = ((y + r) * srcW + x) * channels;
    out.set(src.subarray(from, from + w * channels), r * w * channels);
  }
  return out;
}

/** A tile of a quilt read from WebGL (bottom row first); the tile keeps that order. */
export function extractTileGL(quilt, quiltW, view, columns, rows, tileW, tileH, channels = 4) {
  const t = tileRect(view, columns, rows, tileW, tileH);
  return extractRect(quilt, quiltW, t.x, t.yBottom, tileW, tileH, channels);
}

/** Reverses the row order (bottom-first <-> top-first). */
export function flipRows(src, w, h, channels = 4) {
  const out = new Uint8Array(src.length);
  const row = w * channels;
  for (let r = 0; r < h; r++) out.set(src.subarray(r * row, (r + 1) * row), (h - 1 - r) * row);
  return out;
}

/**
 * Samples a full-screen picture (`screenW` x `screenH`) at the centre of every pixel of a
 * `tileW` x `tileH` grid (nearest pixel): how the library's centre inline view, which stretches one
 * tile over the screen, compares pixel for pixel with that tile. Same row order in and out.
 */
export function sampleToGrid(screen, screenW, screenH, tileW, tileH, channels = 4) {
  const out = new Uint8Array(tileW * tileH * channels);
  for (let y = 0; y < tileH; y++) {
    const sy = Math.min(screenH - 1, Math.floor(((y + 0.5) * screenH) / tileH));
    for (let x = 0; x < tileW; x++) {
      const sx = Math.min(screenW - 1, Math.floor(((x + 0.5) * screenW) / tileW));
      const from = (sy * screenW + sx) * channels;
      const to = (y * tileW + x) * channels;
      for (let c = 0; c < channels; c++) out[to + c] = screen[from + c];
    }
  }
  return out;
}

/**
 * Where something added to a background sits: the centroid of the pixels whose largest channel
 * difference from `bg` is more than `threshold`, weighted by that difference. Coordinates are
 * pixel centres in the buffers' own row order.
 */
export function maskCentroid(img, bg, w, h, { threshold = 24, channels = 4 } = {}) {
  let sw = 0, sx = 0, sy = 0, count = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * channels;
      const d = Math.max(Math.abs(img[i] - bg[i]), Math.abs(img[i + 1] - bg[i + 1]), Math.abs(img[i + 2] - bg[i + 2]));
      if (d <= threshold) continue;
      sw += d;
      sx += d * (x + 0.5);
      sy += d * (y + 0.5);
      count++;
    }
  }
  return sw > 0 ? { x: sx / sw, y: sy / sw, weight: sw, pixels: count } : { x: NaN, y: NaN, weight: 0, pixels: 0 };
}

/** Least squares y = slope * x + intercept, with r^2 and the largest residual. */
export function linearFit(xs, ys) {
  const n = xs.length;
  if (n < 2 || ys.length !== n) throw new RangeError("linearFit needs two or more points");
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) ** 2;
    sxy += (xs[i] - mx) * (ys[i] - my);
    syy += (ys[i] - my) ** 2;
  }
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  let ssr = 0, maxResidual = 0;
  for (let i = 0; i < n; i++) {
    const r = ys[i] - (slope * xs[i] + intercept);
    ssr += r * r;
    maxResidual = Math.max(maxResidual, Math.abs(r));
  }
  return { slope, intercept, r2: syy > 0 ? 1 - ssr / syy : 1, maxResidual };
}

/**
 * The library's per-view camera offset (LookingGlassXRDevice.onFrameStart, 0.6.0): view `b` of
 * `views` sits at distance * tan(viewCone * ((b + 0.5) / views - 0.5)) along the camera's x axis,
 * with viewCone = calibration viewCone * depthiness (radians). Returns that tangent.
 */
export function viewTan(view, views, viewConeRad) {
  return Math.tan(viewConeRad * ((view + 0.5) / views - 0.5));
}

/** The library's camera distance from the focal target: 0.5 * targetDiam / tan(fovy / 2). */
export function cameraDistance(targetDiam, fovDeg) {
  return (0.5 * targetDiam) / Math.tan((fovDeg * Math.PI) / 360);
}

/**
 * Horizontal shift on the focal plane (same units as `distance`) of a point at depth `z` (behind
 * the glass is negative) seen from a camera moved `offset` sideways: offset * (-z) / (distance - z).
 */
export function parallaxShift(offset, z, distance) {
  return (offset * -z) / (distance - z);
}

// ---- a small bitmap font for the contact sheet's labels (5 x 7, ASCII subset) ----

const GLYPHS = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  s: ["00000", "00000", "01111", "10000", "01110", "00001", "11110"],
  f: ["00110", "01001", "01000", "11100", "01000", "01000", "01000"],
  v: ["00000", "00000", "10001", "10001", "10001", "01010", "00100"],
  w: ["00000", "00000", "10001", "10001", "10101", "10101", "01010"],
  a: ["00000", "00000", "01110", "00001", "01111", "10001", "01111"],
  e: ["00000", "00000", "01110", "10001", "11111", "10000", "01110"],
};

/** Width in pixels of `text` drawn at `scale` (6 columns a character, the last one blank). */
export function textWidth(text, scale = 1) {
  return text.length * 6 * scale - scale;
}

/** Draws `text` into an RGB picture (top row first) at (x, y), each font pixel `scale` x `scale`. Unknown characters draw as blanks. */
export function drawText(rgb, width, height, x, y, text, { scale = 2, color = [255, 255, 255] } = {}) {
  for (let c = 0; c < text.length; c++) {
    const g = GLYPHS[text[c]] ?? GLYPHS[" "];
    for (let gy = 0; gy < 7; gy++) {
      for (let gx = 0; gx < 5; gx++) {
        if (g[gy][gx] !== "1") continue;
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            const px = x + (c * 6 + gx) * scale + dx;
            const py = y + gy * scale + dy;
            if (px < 0 || py < 0 || px >= width || py >= height) continue;
            const i = (py * width + px) * 3;
            rgb[i] = color[0];
            rgb[i + 1] = color[1];
            rgb[i + 2] = color[2];
          }
        }
      }
    }
  }
}

/**
 * A contact sheet: `items` ({ rgb, w, h, label }, RGB, top row first, all the same size) in a grid
 * of `columns`, each with its label above it. Returns { width, height, rgb }.
 */
export function composeSheet(items, { columns = 6, pad = 12, labelScale = 3, background = [24, 24, 24], labelColor = [235, 235, 235] } = {}) {
  if (!items.length) throw new RangeError("composeSheet: no pictures");
  const { w, h } = items[0];
  const labelH = 7 * labelScale + 8;
  const cols = Math.min(columns, items.length);
  const rows = Math.ceil(items.length / cols);
  const width = pad + cols * (w + pad);
  const height = pad + rows * (labelH + h + pad);
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    rgb[i * 3] = background[0];
    rgb[i * 3 + 1] = background[1];
    rgb[i * 3 + 2] = background[2];
  }
  items.forEach((it, k) => {
    if (it.w !== w || it.h !== h) throw new RangeError("composeSheet: pictures differ in size");
    const cx = pad + (k % cols) * (w + pad);
    const cy = pad + Math.floor(k / cols) * (labelH + h + pad);
    drawText(rgb, width, height, cx, cy, it.label ?? "", { scale: labelScale, color: labelColor });
    for (let r = 0; r < h; r++) rgb.set(it.rgb.subarray(r * w * 3, (r + 1) * w * 3), ((cy + labelH + r) * width + cx) * 3);
  });
  return { width, height, rgb };
}
