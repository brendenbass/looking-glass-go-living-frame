import type { ActionId, Beat } from "./protocol.ts";

/**
 * Rough time the page needs to play each action, in milliseconds. Travels are slow: a 7 cm cat
 * walks at about 6 to 10 cm/s and the bench lets a travel take up to 10 s (getting up, walking,
 * turning, sitting), so a travel is reckoned at 7 s and an entry (leap out of the wall, land, walk
 * home) at 8 s. An exit (walk to the wall, crouch, hop, the glow fading) is reckoned at 6 s, and
 * `away` the same, because on stage it leaves first.
 */
export const ACTION_MS: Record<ActionId, number> = {
  idle: 2000,
  look_around: 2000,
  acknowledge: 1500,
  paw_wave: 1800,
  lean_in: 1800,
  head_tilt: 1200,
  startle: 800,
  stretch: 2500,
  curl_sleep: 3000,
  wake: 2000,
  hide: 1200,
  peek: 1500,
  go_home: 7000,
  go_left: 7000,
  go_right: 7000,
  go_back: 7000,
  leave_left: 6000,
  leave_right: 6000,
  enter_left: 8000,
  enter_right: 8000,
  away: 6000,
  float: 3000,
};

/** beat_done is accepted until twice the expected playback time plus this slack. */
const DONE_SLACK_MS = 5000;
const DONE_TIMEOUT_MAX_MS = 60_000;

/**
 * Expected playback time of a beat. `delayMs` is measured from the end of the previous step
 * (from the start of the beat for the first step), so delays and step durations simply add up.
 */
export function expectedPlaybackMs(beat: Beat): number {
  return beat.steps.reduce((total, st) => total + (st.delayMs ?? 0) + ACTION_MS[st.action], 0);
}

/**
 * How long the director waits for the page's `beat_done` before falling back to timing the
 * cooldown from when the beat was sent (the behaviour for pages that never send beat_done).
 */
export function beatDoneTimeoutMs(beat: Beat): number {
  return Math.min(DONE_TIMEOUT_MAX_MS, 2 * expectedPlaybackMs(beat) + DONE_SLACK_MS);
}
