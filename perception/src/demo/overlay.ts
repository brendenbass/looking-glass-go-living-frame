/** Drawing for the demo page: landmarks over the camera picture, and a top-down map. */

import type { ViewerState } from "../protocol";
import type { DebugFrame } from "../browser/perception";
import { handConnections, poseConnections } from "../browser/tasks";
import { FACE, POSE_LANDMARK_COUNT, type LandmarkList } from "../core/types";

const COLORS = ["#6cc4ff", "#ffb86c", "#b48cff", "#6fdc8c", "#ff7ab2", "#f1fa8c"];
const STALE_MS = 600;

export function colorFor(id: number): string {
  return COLORS[(id - 1 + COLORS.length) % COLORS.length]!;
}

/** Size a canvas's backing store to its CSS box (sharp on Retina). Returns CSS width/height. */
function fit(canvas: HTMLCanvasElement): { w: number; h: number; ctx: CanvasRenderingContext2D } {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h, ctx };
}

/**
 * Draw landmarks over the picture. The video is letterboxed with object-fit: contain, so the
 * same box is computed here. `mirror` flips the drawing to match a mirrored preview.
 */
export function drawOverlay(canvas: HTMLCanvasElement, dbg: DebugFrame | undefined, mirror: boolean, nowEpoch: number): void {
  const { w, h, ctx } = fit(canvas);
  ctx.clearRect(0, 0, w, h);
  if (!dbg || !dbg.imageWidth) return;

  const scale = Math.min(w / dbg.imageWidth, h / dbg.imageHeight);
  const bw = dbg.imageWidth * scale;
  const bh = dbg.imageHeight * scale;
  const ox = (w - bw) / 2;
  const oy = (h - bh) / 2;
  const X = (x: number) => ox + (mirror ? 1 - x : x) * bw;
  const Y = (y: number) => oy + y * bh;

  // Raw poses (thin grey): everything MediaPipe returned, tracked or not.
  if (nowEpoch - dbg.poseTs < STALE_MS) {
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    for (const lm of dbg.poses) drawSkeleton(ctx, lm, X, Y);
  }

  // Tracked people (coloured, labelled), from the core's own copy of their last pose.
  const core = dbg.core;
  const focus = core.focusId;
  for (const t of core.tracker.tracks) {
    if (!t.active || !t.confirmed) continue;
    const p = core.persons[t.slot]!;
    if (!p.hasLm || nowEpoch - t.lastSeenTs > STALE_MS) continue;
    const color = colorFor(t.id);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = t.id === focus ? 4 : 2;
    for (const c of poseConnections()) {
      if (c.start >= POSE_LANDMARK_COUNT || c.end >= POSE_LANDMARK_COUNT) continue;
      if (p.lmVis(c.start) < 0.5 || p.lmVis(c.end) < 0.5) continue;
      ctx.beginPath();
      ctx.moveTo(X(p.lmX(c.start)), Y(p.lmY(c.start)));
      ctx.lineTo(X(p.lmX(c.end)), Y(p.lmY(c.end)));
      ctx.stroke();
    }
    const o = p.obs;
    const lines = [
      `#${t.id}${t.id === focus ? "  ★ focus" : ""}${o.coasting ? "  (coasting)" : ""}`,
      `${o.angleDeg.toFixed(1)}° ↕${o.elevationDeg !== undefined ? `${o.elevationDeg.toFixed(1)}°` : "?"}  ${o.distanceM !== undefined ? `~${o.distanceM.toFixed(2)} m` : "? m"}`,
      `${o.facing ? "facing" : "not facing"} (${p.turnSource} ${p.facing.smoothed.toFixed(2)})`,
    ];
    if (o.approachSpeedMps !== undefined) lines.push(`approach ${o.approachSpeedMps.toFixed(2)} m/s`);
    const waveL = p.waveL.raised ? `L↑${p.waveL.reversalsInWindow}${p.waveL.armed ? "" : "×"}` : "";
    const waveR = p.waveR.raised ? `R↑${p.waveR.reversalsInWindow}${p.waveR.armed ? "" : "×"}` : "";
    if (waveL || waveR) lines.push(`wave ${waveL} ${waveR}`.trim());
    if (p.lastGestureLabel && nowEpoch - dbg.handsTs < STALE_MS) lines.push(`hand: ${p.lastGestureLabel}`);
    // Label above the head.
    let minY = 1;
    for (let i = 0; i < POSE_LANDMARK_COUNT; i++) if (p.lmVis(i) >= 0.5 && p.lmY(i) < minY) minY = p.lmY(i);
    const lx = X(p.lmX(0));
    let ly = Math.max(14, Y(minY) - 8 - (lines.length - 1) * 15);
    ctx.font = "13px ui-monospace, Menlo, monospace";
    ctx.textAlign = "center";
    for (const line of lines) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(0,0,0,0.8)";
      ctx.strokeText(line, lx, ly);
      ctx.fillStyle = color;
      ctx.fillText(line, lx, ly);
      ly += 15;
    }
  }

  // Hands.
  if (nowEpoch - dbg.handsTs < STALE_MS) {
    ctx.strokeStyle = "rgba(255,230,120,0.9)";
    ctx.lineWidth = 1.5;
    dbg.hands.forEach((hand, i) => {
      for (const c of handConnections()) {
        const a = hand[c.start];
        const b = hand[c.end];
        if (!a || !b) continue;
        ctx.beginPath();
        ctx.moveTo(X(a.x), Y(a.y));
        ctx.lineTo(X(b.x), Y(b.y));
        ctx.stroke();
      }
      const top = dbg.handGestures[i]?.[0];
      const wrist = hand[0];
      if (top && wrist && top.categoryName !== "None") {
        ctx.fillStyle = "rgba(255,230,120,1)";
        ctx.font = "12px ui-monospace, Menlo, monospace";
        ctx.textAlign = "center";
        ctx.fillText(`${top.categoryName} ${(top.score * 100).toFixed(0)}%`, X(wrist.x), Y(wrist.y) + 18);
      }
    });
  }

  // Face key points used for "facing".
  if (nowEpoch - dbg.facesTs < STALE_MS) {
    ctx.fillStyle = "rgba(120,255,200,0.9)";
    for (const face of dbg.faces) {
      for (const i of [FACE.NOSE_TIP, FACE.SIDE_A, FACE.SIDE_B, FACE.FOREHEAD, FACE.CHIN, FACE.IRIS_A, FACE.IRIS_B]) {
        const l = face[i];
        if (!l) continue;
        ctx.beginPath();
        ctx.arc(X(l.x), Y(l.y), 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawSkeleton(ctx: CanvasRenderingContext2D, lm: LandmarkList, X: (x: number) => number, Y: (y: number) => number): void {
  for (const c of poseConnections()) {
    const a = lm[c.start];
    const b = lm[c.end];
    if (!a || !b || (a.visibility ?? 0) < 0.5 || (b.visibility ?? 0) < 0.5) continue;
    ctx.beginPath();
    ctx.moveTo(X(a.x), Y(a.y));
    ctx.lineTo(X(b.x), Y(b.y));
    ctx.stroke();
  }
}

/**
 * Top-down map: the display at the bottom centre, the room above it. Positive angleDeg (the
 * viewer's own right, facing the display) is drawn on the right, as the viewer sees the screen.
 */
export function drawMap(canvas: HTMLCanvasElement, state: ViewerState, fovDeg: number, maxRangeM = 5): void {
  const { w, h, ctx } = fit(canvas);
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h - 12;
  const pxPerM = Math.min(w / 2, h - 24) / maxRangeM;

  // Range rings.
  ctx.strokeStyle = "#2c333d";
  ctx.fillStyle = "#6b7685";
  ctx.font = "11px ui-sans-serif, system-ui";
  ctx.textAlign = "left";
  for (let r = 1; r <= maxRangeM; r++) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * pxPerM, Math.PI, 2 * Math.PI);
    ctx.stroke();
    ctx.fillText(`${r} m`, cx + 3, cy - r * pxPerM + 12);
  }
  // Camera field of view.
  const half = (fovDeg / 2) * (Math.PI / 180);
  ctx.strokeStyle = "#3d4a5a";
  ctx.setLineDash([4, 4]);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + s * Math.sin(half) * maxRangeM * pxPerM, cy - Math.cos(half) * maxRangeM * pxPerM);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // The display.
  ctx.fillStyle = "#9aa4b2";
  ctx.fillRect(cx - 24, cy, 48, 6);

  for (const p of state.people) {
    const d = p.distanceM ?? maxRangeM * 0.9;
    const a = p.angleDeg * (Math.PI / 180);
    const x = cx + Math.sin(a) * d * pxPerM;
    const y = cy - Math.cos(a) * d * pxPerM;
    const color = colorFor(p.id);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    if (p.coasting) ctx.stroke(); // held through a dropout: hollow
    else ctx.fill();
    if (p.id === state.focusId) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 12, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (p.facing) {
      // A short tick toward the display.
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (cx - x) * (14 / Math.hypot(cx - x, cy - y)), y + (cy - y) * (14 / Math.hypot(cx - x, cy - y)));
      ctx.stroke();
    }
    ctx.fillStyle = "#e6e9ee";
    ctx.textAlign = "center";
    ctx.fillText(`#${p.id}`, x, y - 14);
  }
}
