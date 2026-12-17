/**
 * Per-detection features from one 33-landmark pose: where the person is in the image, how
 * big they appear (for distance and for distance-independent thresholds), and a head-turn cue.
 * All outputs go into a preallocated `PoseFeatures` object.
 */

import type { BodyConfig } from "./config";
import { POSE, type LandmarkLike, type LandmarkList } from "./types";

export class PoseFeatures {
  /** Association point in pixels (shoulder midpoint when available). */
  cx = 0;
  cy = 0;
  /** Normalised x of the head (nose, else ears, else shoulders), used for angleDeg. */
  headXNorm = 0.5;
  /** Normalised y of the head (nose, else ears, else estimated above the shoulders), for elevationDeg. */
  headYNorm = 0.5;
  /**
   * Apparent pixels per metre from horizontal measures (shoulder width, else head width) and
   * from the vertical torso measure, in image space; NaN when unavailable. The engine turns
   * these into a distance with an off-axis correction.
   */
  pxPerMH = Number.NaN;
  pxPerMV = Number.NaN;
  /** Apparent shoulder width in pixels from the combined measures (image space), NaN if none. */
  shoulderPx = Number.NaN;
  /** Which horizontal measure was used: 0 none, 1 shoulders, 3 head. */
  scaleSource = 0;
  /** Bounding box of visible landmarks, normalised. */
  minX = 0;
  minY = 0;
  maxX = 0;
  maxY = 0;
  visibleCount = 0;
}

function vis(l: LandmarkLike | undefined): number {
  return l?.visibility ?? 0;
}

function inFrame(l: LandmarkLike): boolean {
  return l.x >= 0 && l.x <= 1 && l.y >= 0 && l.y <= 1;
}

/**
 * Fill `out` from `lm`. Returns false when the pose is too sparse to be a person (no visible
 * head or shoulder), which filters most ghost detections.
 */
export function extractPoseFeatures(
  lm: LandmarkList,
  imageWidth: number,
  imageHeight: number,
  body: BodyConfig,
  out: PoseFeatures,
): boolean {
  const minVis = body.minVisibility;
  if (lm.length <= POSE.RIGHT_HIP) return false;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let count = 0;
  for (let i = 0; i < lm.length; i++) {
    const l = lm[i]!;
    if (vis(l) < minVis) continue;
    count++;
    if (l.x < minX) minX = l.x;
    if (l.y < minY) minY = l.y;
    if (l.x > maxX) maxX = l.x;
    if (l.y > maxY) maxY = l.y;
  }
  out.visibleCount = count;

  const nose = lm[POSE.NOSE]!;
  const ls = lm[POSE.LEFT_SHOULDER]!;
  const rs = lm[POSE.RIGHT_SHOULDER]!;
  const lh = lm[POSE.LEFT_HIP]!;
  const rh = lm[POSE.RIGHT_HIP]!;
  const le = lm[POSE.LEFT_EAR]!;
  const re = lm[POSE.RIGHT_EAR]!;
  const noseOk = vis(nose) >= minVis;
  const shouldersOk = vis(ls) >= minVis && vis(rs) >= minVis;
  const anyShoulder = vis(ls) >= minVis || vis(rs) >= minVis;
  const hipsOk = vis(lh) >= minVis && vis(rh) >= minVis && inFrame(lh) && inFrame(rh);
  const earsOk = vis(le) >= minVis && vis(re) >= minVis;
  if (!(noseOk || anyShoulder) || count < 4) return false;

  out.minX = minX;
  out.minY = minY;
  out.maxX = maxX;
  out.maxY = maxY;

  // Association point: shoulder midpoint, else nose, else box centre.
  if (shouldersOk) {
    out.cx = ((ls.x + rs.x) / 2) * imageWidth;
    out.cy = ((ls.y + rs.y) / 2) * imageHeight;
  } else if (noseOk) {
    out.cx = nose.x * imageWidth;
    out.cy = nose.y * imageHeight;
  } else {
    out.cx = ((minX + maxX) / 2) * imageWidth;
    out.cy = ((minY + maxY) / 2) * imageHeight;
  }

  // Head x for the angle.
  if (noseOk) out.headXNorm = nose.x;
  else if (earsOk) out.headXNorm = (le.x + re.x) / 2;
  else if (shouldersOk) out.headXNorm = (ls.x + rs.x) / 2;
  else out.headXNorm = (minX + maxX) / 2;
  if (noseOk) out.headYNorm = nose.y;
  else if (earsOk) out.headYNorm = (le.y + re.y) / 2;
  else if (shouldersOk) {
    // The nose sits roughly two thirds of a shoulder width above the shoulder line.
    const swPx = Math.hypot((ls.x - rs.x) * imageWidth, (ls.y - rs.y) * imageHeight);
    out.headYNorm = (ls.y + rs.y) / 2 - (0.65 * swPx) / imageHeight;
  } else out.headYNorm = minY;

  // Apparent scale. Turning the body only ever shrinks a measure (foreshortening), so the
  // largest pixels-per-metre among the available measures is the least-foreshortened one.
  let h = Number.NaN;
  let source = 0;
  if (shouldersOk) {
    h = Math.hypot((ls.x - rs.x) * imageWidth, (ls.y - rs.y) * imageHeight) / body.shoulderWidthM;
    source = 1;
  }
  if (earsOk && Number.isNaN(h)) {
    // Ears are close together, so a pixel of noise matters a lot: head width is only a
    // fallback for when the shoulders are out of frame (someone very close).
    h = Math.hypot((le.x - re.x) * imageWidth, (le.y - re.y) * imageHeight) / body.headWidthM;
    source = 3;
  }
  let v = Number.NaN;
  if (shouldersOk && hipsOk) {
    const sx = ((ls.x + rs.x) / 2 - (lh.x + rh.x) / 2) * imageWidth;
    const sy = ((ls.y + rs.y) / 2 - (lh.y + rh.y) / 2) * imageHeight;
    v = Math.hypot(sx, sy) / body.torsoLengthM;
  }
  out.pxPerMH = h;
  out.pxPerMV = v;
  out.scaleSource = source;
  const best = combineScales(h, v);
  out.shoulderPx = best * body.shoulderWidthM;
  return true;
}

/**
 * Combine two pixels-per-metre estimates. When they agree (within 25%) their geometric mean
 * is less noisy than either; when they disagree, the larger is the one less foreshortened by
 * the body being turned or bent. (Always taking the larger would bias distances short under
 * landmark noise.) NaN inputs are ignored.
 */
export function combineScales(a: number, b: number): number {
  if (Number.isNaN(a)) return b;
  if (Number.isNaN(b)) return a;
  const r = a / b;
  return r > 0.8 && r < 1.25 ? Math.sqrt(a * b) : Math.max(a, b);
}

/**
 * Pose-based head-turn measure in [0, 1]: 0 = face square to the camera, 1 = profile or back.
 * Uses the nose position between the ears (or eyes). Returns 1 when the cues are missing.
 * `mirrored` is needed only for the back-view cue.
 */
export function poseHeadTurn(
  lm: LandmarkList,
  minVis: number,
  mirrored: boolean,
  backViewCue: boolean,
): number {
  const nose = lm[POSE.NOSE];
  const leye = lm[POSE.LEFT_EYE];
  const reye = lm[POSE.RIGHT_EYE];
  if (!nose || !leye || !reye) return 1;
  if (vis(nose) < minVis || vis(leye) < minVis || vis(reye) < minVis) return 1;

  if (backViewCue) {
    const ls = lm[POSE.LEFT_SHOULDER];
    const rs = lm[POSE.RIGHT_SHOULDER];
    if (ls && rs && vis(ls) >= minVis && vis(rs) >= minVis) {
      // Facing an unmirrored camera, the person's left shoulder is on the image's right.
      const frontSign = mirrored ? -1 : 1;
      const span = ls.x - rs.x;
      if (span * frontSign < 0 && Math.abs(span) > 0.02) return 1;
    }
  }

  const le = lm[POSE.LEFT_EAR];
  const re = lm[POSE.RIGHT_EAR];
  let a: LandmarkLike = leye;
  let b: LandmarkLike = reye;
  if (le && re && vis(le) >= minVis * 0.6 && vis(re) >= minVis * 0.6) {
    a = le;
    b = re;
  }
  const span = a.x - b.x;
  if (Math.abs(span) < 1e-4) return 1;
  const r = (nose.x - b.x) / span; // 0.5 when the nose is midway
  return Math.min(1, Math.abs(r - 0.5) * 2);
}
