/**
 * Hand gestures from MediaPipe's canned gesture recogniser, mapped onto the contract's
 * GESTURES, with per-person debouncing. ("wave" is not here: it comes from WaveDetector.)
 */

import type { GestureId } from "../protocol";
import type { GestureConfig } from "./config";

/** Contract gestures that come from the hand model, in a fixed order (index = slot). */
export const HAND_GESTURES = ["thumbs_up", "thumbs_down", "point", "open_palm", "victory"] as const satisfies readonly GestureId[];
export type HandGestureId = (typeof HAND_GESTURES)[number];

/**
 * MediaPipe canned gesture names -> contract gestures. Closed_Fist, ILoveYou and None have no
 * counterpart in the contract and are ignored. Pointing_Up is the only pointing gesture the
 * canned model knows, so it maps to "point".
 */
export const CANNED_GESTURE_MAP: Readonly<Record<string, HandGestureId>> = {
  Thumb_Up: "thumbs_up",
  Thumb_Down: "thumbs_down",
  Pointing_Up: "point",
  Open_Palm: "open_palm",
  Victory: "victory",
};

/** Slot index in HAND_GESTURES for a canned name, or -1. */
export function handGestureSlot(cannedName: string): number {
  const id = CANNED_GESTURE_MAP[cannedName];
  return id === undefined ? -1 : HAND_GESTURES.indexOf(id);
}

export const OPEN_PALM_SLOT = HAND_GESTURES.indexOf("open_palm");

/**
 * Per-person debouncer for hand gestures. A gesture fires after `minConsecutiveFrames`
 * gesture frames in a row, then is disarmed until it has been absent for `rearmAbsentMs`,
 * with a per-gesture cooldown on top.
 */
export class GestureDebouncer {
  readonly consecutive = new Int32Array(HAND_GESTURES.length);
  private readonly firstSeen = new Float64Array(HAND_GESTURES.length);
  private readonly lastSeen = new Float64Array(HAND_GESTURES.length).fill(-Infinity);
  private readonly lastFire = new Float64Array(HAND_GESTURES.length).fill(-Infinity);
  private readonly armed = new Uint8Array(HAND_GESTURES.length).fill(1);

  constructor(private readonly cfg: GestureConfig) {}

  reset(): void {
    this.consecutive.fill(0);
    this.firstSeen.fill(0);
    this.lastSeen.fill(-Infinity);
    this.lastFire.fill(-Infinity);
    this.armed.fill(1);
  }

  /**
   * One gesture frame for this person. `seenMask` has bit i set if HAND_GESTURES[i] was seen
   * with enough score. Returns a mask of gestures that fire now.
   */
  update(ts: number, seenMask: number): number {
    let fired = 0;
    for (let i = 0; i < HAND_GESTURES.length; i++) {
      if (seenMask & (1 << i)) {
        if (this.consecutive[i] === 0) this.firstSeen[i] = ts;
        this.consecutive[i] = this.consecutive[i]! + 1;
        this.lastSeen[i] = ts;
        const holdMs = i === OPEN_PALM_SLOT ? this.cfg.openPalmMinHoldMs : 0;
        if (
          this.armed[i] &&
          this.consecutive[i]! >= this.cfg.minConsecutiveFrames &&
          ts - this.firstSeen[i]! >= holdMs &&
          ts - this.lastFire[i]! >= this.cfg.cooldownMs
        ) {
          this.armed[i] = 0;
          this.lastFire[i] = ts;
          fired |= 1 << i;
        }
      } else {
        this.consecutive[i] = 0;
        if (!this.armed[i] && ts - this.lastSeen[i]! >= this.cfg.rearmAbsentMs) this.armed[i] = 1;
      }
    }
    return fired;
  }
}
