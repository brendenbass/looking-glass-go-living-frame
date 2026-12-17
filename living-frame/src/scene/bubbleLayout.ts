/**
 * Pure layout for speech bubbles: wrapping and sizing the text, choosing where the bubble goes
 * in the window, and where its tail runs. Everything is in focal-plane centimetres (x right,
 * y up). No DOM or three.js here, so it is unit-tested directly.
 */

/** Width of `text` set at a font size of 1 (in the same units as the layout). */
export type Measure = (text: string) => number;

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Point2 {
  x: number;
  y: number;
}

/**
 * Greedy word wrap to `maxWidth` (in font-size-1 units). A word wider than a whole line is
 * broken between characters. Whitespace runs collapse.
 */
export function wrapWords(text: string, maxWidth: number, measure: Measure): string[] {
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    let w = word;
    if (measure(w) > maxWidth) {
      if (cur) lines.push(cur);
      cur = "";
      // Break the long word into chunks that fit (always at least one character per chunk).
      while (w.length > 0 && measure(w) > maxWidth) {
        let n = 1;
        while (n < w.length && measure(w.slice(0, n + 1)) <= maxWidth) n++;
        lines.push(w.slice(0, n));
        w = w.slice(n);
      }
      cur = w;
      continue;
    }
    const candidate = cur ? `${cur} ${w}` : w;
    if (measure(candidate) <= maxWidth) cur = candidate;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export interface FitOptions {
  /** Outer bubble width available, cm. */
  maxWidth: number;
  maxLines: number;
  /** Font size range (cm, the CSS font size), tried from large to small in `fontStep` steps. */
  minFont: number;
  maxFont: number;
  fontStep: number;
  /** Line spacing as a multiple of the font size. */
  lineHeight: number;
  padX: number;
  padY: number;
}

export interface TextFit {
  lines: string[];
  fontSize: number;
  /** Outer bubble size, cm. */
  width: number;
  height: number;
}

export const DEFAULT_FIT: Omit<FitOptions, "maxWidth"> = {
  maxLines: 5,
  minFont: 0.5,
  maxFont: 1.0,
  fontStep: 0.02,
  lineHeight: 1.08,
  padX: 0.32,
  padY: 0.24,
};

/**
 * The largest font (within range) at which the text, in capitals, fits `maxWidth` in at most
 * `maxLines` lines; then the narrowest wrap with that many lines, so lines come out balanced.
 * If nothing fits even at the smallest font, the smallest font is used with as many lines as needed.
 */
export function fitText(text: string, opts: FitOptions, measure: Measure): TextFit {
  const upper = text.toUpperCase().replace(/\s+/g, " ").trim();
  const steps = Math.max(0, Math.round((opts.maxFont - opts.minFont) / opts.fontStep));
  for (let i = 0; i <= steps; i++) {
    const font = opts.maxFont - i * opts.fontStep;
    const inner = (opts.maxWidth - 2 * opts.padX) / font;
    if (!(inner > 0)) continue;
    const lines = wrapWords(upper, inner, measure);
    if (lines.length <= opts.maxLines) return finish(upper, balance(upper, lines, inner, measure), font, opts, measure);
  }
  const font = opts.minFont;
  const inner = Math.max(1e-3, (opts.maxWidth - 2 * opts.padX) / font);
  return finish(upper, wrapWords(upper, inner, measure), font, opts, measure);
}

/** Narrowest wrap width that keeps the same number of lines (binary search). */
function balance(text: string, lines: string[], inner: number, measure: Measure): string[] {
  if (lines.length <= 1) return lines;
  let widest = 0;
  for (const word of text.split(" ")) widest = Math.max(widest, measure(word));
  let lo = Math.min(widest, inner);
  let hi = inner;
  let best = lines;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    const trial = wrapWords(text, mid, measure);
    if (trial.length <= lines.length) {
      best = trial;
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return best;
}

function finish(_text: string, lines: string[], font: number, opts: FitOptions, measure: Measure): TextFit {
  let widest = 0;
  for (const line of lines) widest = Math.max(widest, measure(line));
  const width = Math.max(widest * font + 2 * opts.padX, 1.4 * font + 2 * opts.padX);
  const height = lines.length * font * opts.lineHeight + 2 * opts.padY;
  return { lines, fontSize: font, width, height };
}

export interface PlacementInput {
  /** The visible window on the focal plane. */
  window: Rect;
  margin: number;
  /** Speaker's mouth, projected onto the focal plane. */
  mouth: Point2;
  /** Faces must stay clear: the speaker's strictly, the partner's nearly as strictly. */
  speakerFace: Rect;
  partnerFace: Rect | null;
  /** Soft obstacles: bodies, and another bubble still on screen. */
  soft: readonly Rect[];
  /** Hard-ish obstacles (another bubble). */
  others: readonly Rect[];
  /** Grid step for candidate positions, cm. */
  step: number;
}

export function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return w > 0 && h > 0 ? w * h : 0;
}

export function expand(r: Rect, by: number): Rect {
  return { x0: r.x0 - by, y0: r.y0 - by, x1: r.x1 + by, y1: r.y1 + by };
}

function distanceToRect(p: Point2, r: Rect): number {
  const dx = Math.max(r.x0 - p.x, 0, p.x - r.x1);
  const dy = Math.max(r.y0 - p.y, 0, p.y - r.y1);
  return Math.hypot(dx, dy);
}

/** Lower is better. Faces dominate; then a short tail, a bubble above the mouth, and staying near the speaker. */
export function scorePlacement(r: Rect, input: PlacementInput): number {
  let s = 1000 * overlapArea(r, expand(input.speakerFace, 0.25));
  if (input.partnerFace) s += 400 * overlapArea(r, expand(input.partnerFace, 0.15));
  for (const o of input.others) s += 300 * overlapArea(r, o);
  for (const b of input.soft) s += 6 * overlapArea(r, b);
  const m = input.mouth;
  s += 2.5 * distanceToRect(m, r);
  if (r.y0 < m.y) s += 0.8 * (m.y - r.y0);
  s += 0.3 * Math.abs((r.x0 + r.x1) / 2 - m.x);
  return s;
}

/** Best position for a w x h bubble inside the window, or null if it cannot fit at all. */
export function placeBubble(w: number, h: number, input: PlacementInput): { rect: Rect; score: number } | null {
  const win = input.window;
  const xMin = win.x0 + input.margin;
  const xMax = win.x1 - input.margin - w;
  const yMin = win.y0 + input.margin;
  const yMax = win.y1 - input.margin - h;
  if (xMax < xMin - 1e-9 || yMax < yMin - 1e-9) return null;
  const nx = Math.max(1, Math.ceil((xMax - xMin) / input.step));
  const ny = Math.max(1, Math.ceil((yMax - yMin) / input.step));
  let best: { rect: Rect; score: number } | null = null;
  const r: Rect = { x0: 0, y0: 0, x1: 0, y1: 0 };
  for (let i = 0; i <= nx; i++) {
    r.x0 = xMin + ((xMax - xMin) * i) / nx;
    r.x1 = r.x0 + w;
    for (let j = 0; j <= ny; j++) {
      r.y0 = yMin + ((yMax - yMin) * j) / ny;
      r.y1 = r.y0 + h;
      const score = scorePlacement(r, input);
      if (!best || score < best.score) best = { rect: { ...r }, score };
    }
  }
  return best;
}

export interface BubbleLayout {
  fit: TextFit;
  rect: Rect;
  score: number;
}

/**
 * Tries a full-width, a medium and a narrow bubble and keeps the best overall: faces clear
 * first, then larger type and fewer lines, then a short tail.
 */
export function layoutBubble(text: string, measure: Measure, input: PlacementInput, fit: Omit<FitOptions, "maxWidth"> = DEFAULT_FIT): BubbleLayout | null {
  const full = input.window.x1 - input.window.x0 - 2 * input.margin;
  let best: BubbleLayout | null = null;
  for (const fraction of [1, 0.72, 0.5]) {
    const f = fitText(text, { ...fit, maxWidth: full * fraction }, measure);
    const placed = placeBubble(f.width, f.height, input);
    if (!placed) continue;
    const total = placed.score - 4 * f.fontSize + 0.3 * f.lines.length;
    if (!best || total < best.score) best = { fit: f, rect: placed.rect, score: total };
  }
  return best;
}

export interface Tail {
  /** Base corners on (just inside) the bubble edge, and the tip near the speaker's mouth. */
  a: Point2;
  b: Point2;
  tip: Point2;
  /** Unit direction from the base toward the tip. */
  dir: Point2;
  /** False when the mouth is inside the bubble and no tail can be drawn. */
  ok: boolean;
}

/** Distance from p (inside r) along unit d to r's boundary. */
function exitDistance(p: Point2, d: Point2, r: Rect): number {
  let t = Infinity;
  if (d.x > 1e-9) t = Math.min(t, (r.x1 - p.x) / d.x);
  else if (d.x < -1e-9) t = Math.min(t, (r.x0 - p.x) / d.x);
  if (d.y > 1e-9) t = Math.min(t, (r.y1 - p.y) / d.y);
  else if (d.y < -1e-9) t = Math.min(t, (r.y0 - p.y) / d.y);
  return Number.isFinite(t) ? Math.max(0, t) : 0;
}

function inside(p: Point2, r: Rect): boolean {
  return p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1;
}

/**
 * The tail runs from the bubble edge toward the mouth and stops `gap` outside the speaker's
 * face box, so it points at the speaker without covering the face. Its base stays clear of the
 * rounded corners (`cornerRadius`).
 */
export function tailFor(rect: Rect, mouth: Point2, face: Rect, opts: { baseHalf: number; gap: number; inset: number; cornerRadius: number }): Tail {
  const c = { x: (rect.x0 + rect.x1) / 2, y: (rect.y0 + rect.y1) / 2 };
  const none: Tail = { a: c, b: c, tip: c, dir: { x: 0, y: -1 }, ok: false };
  if (inside(mouth, rect)) return none;
  let dx = c.x - mouth.x;
  let dy = c.y - mouth.y;
  let len = Math.hypot(dx, dy);
  if (len < 1e-6) return none;
  dx /= len;
  dy /= len;
  const guard = expand(face, opts.gap);
  const toGuardEdge = inside(mouth, guard) ? exitDistance(mouth, { x: dx, y: dy }, guard) : opts.gap;
  const toBubble = exitDistance(c, { x: -dx, y: -dy }, rect);
  // Never let the tip reach back into the bubble.
  const tipDist = Math.min(toGuardEdge, Math.max(0, len - toBubble - 0.15));
  const tip = { x: mouth.x + dx * tipDist, y: mouth.y + dy * tipDist };

  // Base: where the line from the centre to the tip leaves the bubble, slid along that edge to
  // stay off the corners, then pulled `inset` inside so the tail's fill covers the border.
  let ux = tip.x - c.x;
  let uy = tip.y - c.y;
  len = Math.hypot(ux, uy);
  if (len < 1e-6) return none;
  ux /= len;
  uy /= len;
  const s = exitDistance(c, { x: ux, y: uy }, rect);
  const base = { x: c.x + ux * s, y: c.y + uy * s };
  const half = Math.min(opts.baseHalf, 0.3 * Math.min(rect.x1 - rect.x0, rect.y1 - rect.y0));
  const keep = opts.cornerRadius + half;
  const onHorizontal = Math.abs(base.y - rect.y0) < 1e-6 || Math.abs(base.y - rect.y1) < 1e-6;
  if (onHorizontal) base.x = clampMid(base.x, rect.x0 + keep, rect.x1 - keep);
  else base.y = clampMid(base.y, rect.y0 + keep, rect.y1 - keep);
  let bx = tip.x - base.x;
  let by = tip.y - base.y;
  const blen = Math.hypot(bx, by);
  if (blen < 1e-6) return none;
  bx /= blen;
  by /= blen;
  const inner = { x: base.x - bx * opts.inset, y: base.y - by * opts.inset };
  const px = -by * half;
  const py = bx * half;
  return {
    a: { x: inner.x + px, y: inner.y + py },
    b: { x: inner.x - px, y: inner.y - py },
    tip,
    dir: { x: bx, y: by },
    ok: true,
  };
}

function clampMid(v: number, lo: number, hi: number): number {
  if (lo > hi) return (lo + hi) / 2;
  return v < lo ? lo : v > hi ? hi : v;
}
