/**
 * "Is this face turned toward the display?" from face-mesh landmarks, plus the hysteresis
 * that turns a noisy measure into a steady boolean.
 *
 * With the camera at the display, a person looking at the display presents a frontal face to
 * the camera wherever they stand, so "facing" is simply "the face is frontal in the image".
 */

import { FACE, type LandmarkList } from "./types";

export interface FaceMeasure {
  /** Head-turn measure in [0, 1]: 0 square to the camera, 1 profile. */
  turn: number;
  /** Nose height between forehead (0) and chin (1). */
  pitch: number;
  /** Distance between the iris centres in pixels, or NaN. */
  ipdPx: number;
  /** Nose-tip position, normalised. */
  noseX: number;
  noseY: number;
}

/** Fill `out` from one face's landmarks. Returns false if the key points are missing. */
export function measureFace(lm: LandmarkList, imageWidth: number, imageHeight: number, out: FaceMeasure): boolean {
  const nose = lm[FACE.NOSE_TIP];
  const a = lm[FACE.SIDE_A];
  const b = lm[FACE.SIDE_B];
  const top = lm[FACE.FOREHEAD];
  const chin = lm[FACE.CHIN];
  if (!nose || !a || !b || !top || !chin) return false;
  const span = b.x - a.x;
  if (Math.abs(span) < 1e-4) return false;
  const r = (nose.x - a.x) / span;
  out.turn = Math.min(1, Math.abs(r - 0.5) * 2);
  const h = chin.y - top.y;
  out.pitch = Math.abs(h) < 1e-4 ? 0.5 : (nose.y - top.y) / h;
  const ia = lm[FACE.IRIS_A];
  const ib = lm[FACE.IRIS_B];
  out.ipdPx = ia && ib ? Math.hypot((ia.x - ib.x) * imageWidth, (ia.y - ib.y) * imageHeight) : Number.NaN;
  out.noseX = nose.x;
  out.noseY = nose.y;
  return true;
}

/** Steady facing boolean from a smoothed head-turn measure. */
export class FacingHysteresis {
  facing = false;
  smoothed = 1;
  private primed = false;

  reset(): void {
    this.facing = false;
    this.smoothed = 1;
    this.primed = false;
  }

  /** `alpha` is the smoothing factor for this step (see emaAlpha). */
  update(turn: number, alpha: number, enter: number, exit: number): boolean {
    if (!this.primed) {
      this.smoothed = turn;
      this.primed = true;
    } else {
      this.smoothed += alpha * (turn - this.smoothed);
    }
    if (this.facing) {
      if (this.smoothed > exit) this.facing = false;
    } else if (this.smoothed < enter) {
      this.facing = true;
    }
    return this.facing;
  }
}
