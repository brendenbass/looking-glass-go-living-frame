// A part of a scene as one finished clip (--at, --from/--to): which frames are filmed and how
// many times each is written. Pure (unit-tested). Used by tools/look.mjs for quick looks on the Go.

/** The most frames a part may film: 60 s at 30 frames a second (a look, not a show). */
export const PART_MAX_FRAMES = 1800;

const frame = (flag, v) => {
  const n = Number(v);
  if (v === undefined || v === null || String(v).trim() === "" || !Number.isInteger(n) || n < 0) throw new Error(`bad ${flag} ${v} (a whole frame number from 0)`);
  return n;
};

/**
 * The part asked for. `at`: one picture (a still), written `holdSeconds` long; `from`/`to`: frames
 * from..to-1. With a script (`cycleFrames`), frames of its cycle; without (null), frames of scene time.
 * Returns { from, to, frames, still, holdFrames, written }: `frames` filmed, `written` into the clip.
 */
export function partRange({ at, from, to, cycleFrames = null, fps, holdSeconds = 2 }) {
  if (!(Number.isInteger(fps) && fps > 0)) throw new RangeError(`partRange: fps ${fps}`);
  if (at !== undefined && (from !== undefined || to !== undefined)) throw new Error("--at is one picture, --from and --to a part: pick one");
  const limit = cycleFrames ?? Infinity;
  const where = cycleFrames ? `the script's cycle (0 to ${cycleFrames - 1})` : "scene time";
  if (at !== undefined) {
    const a = frame("--at", at);
    if (a >= limit) throw new Error(`--at ${a} is not a frame of ${where}`);
    if (!(holdSeconds > 0 && holdSeconds <= 60)) throw new Error(`bad --hold-seconds ${holdSeconds}`);
    const holdFrames = Math.max(1, Math.round(holdSeconds * fps));
    return { from: a, to: a + 1, frames: 1, still: true, holdFrames, written: holdFrames };
  }
  if (from === undefined || to === undefined) throw new Error("--from and --to go together");
  const f = frame("--from", from);
  const t = frame("--to", to);
  if (t <= f) throw new Error(`--to ${t} must be after --from ${f}`);
  if (t > limit) throw new Error(`--to ${t} is past the end of ${where}`);
  if (t - f > PART_MAX_FRAMES) throw new Error(`--from ${f} --to ${t} is ${t - f} frames; a part is at most ${PART_MAX_FRAMES}`);
  return { from: f, to: t, frames: t - f, still: false, holdFrames: 1, written: t - f };
}
