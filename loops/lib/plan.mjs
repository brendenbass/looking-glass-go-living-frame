// Planning one loop: the scene clock, and where a loop of about the asked length closes best.
// Pure functions (unit-tested).
//
// The scene clock: frame k of `fps` is scene time k / fps. The cat runs in the bench's fixed steps
// (1/60 s), so frame k shows it after round(k / fps * 60) steps since it was created; the page's
// living layer is updated once per frame at k * 1000 / fps ms, before the cat's steps of that
// frame (as the live page's frame loop does). The one action is played at the start of its frame.
//
// The loop: frames are numbered from the cat's creation. A loop is `n` frames starting at frame
// `s` (frames s .. s + n - 1; playback then returns to s). It closes well when frame s + n (the
// frame that would follow the last one) looks like frame s; the search compares small renders of
// the centre view around both ends (frames s + k and s + n + k for k in -window..window, so the
// motion through the seam matches as well as the pose) and keeps the closest.

export const SIM_DT = 1 / 60;

/** Same as the page's stepsForFrame (living-frame/src/offline.ts). */
export function stepsForFrame(frame, fps, simDt = SIM_DT) {
  if (!(fps > 0) || !(simDt > 0) || !Number.isFinite(frame) || frame < 0) throw new RangeError(`stepsForFrame(${frame}, ${fps})`);
  return Math.round(frame / fps / simDt);
}

/** What the page is told for frame k: its scene time, the cat's step count, and the action if it starts now. */
/**
 * Whether a plan's action fits it: a loop must hold its action (s <= A < s + n); a --still (one
 * frame) may show any moment of the action, so the action may start at or before its frame.
 */
export function actionFits({ actionFrame, s, n, still, noAction }) {
  if (noAction) return true;
  return still ? actionFrame >= 0 && actionFrame <= s : actionFrame >= s && actionFrame < s + n;
}

export function frameStep(k, { fps, actionFrame, action }) {
  return { frameMs: (k * 1000) / fps, toStep: stepsForFrame(k, fps), play: k === actionFrame ? action : null };
}

/**
 * The search window, in frames, from the request: the action at `actionFrame`; the loop starts
 * `stillBefore` seconds ([min, max]) before it; it lasts `lengthS` seconds ([min, max]); it may
 * not end before the action plus `settleS` seconds is over.
 */
export function searchWindow({ fps, actionFrame, stillBefore, lengthS, settleS, window = 2 }) {
  const sMin = actionFrame - Math.round(stillBefore[1] * fps);
  const sMax = actionFrame - Math.round(stillBefore[0] * fps);
  const nMin = Math.round(lengthS[0] * fps);
  const nMax = Math.round(lengthS[1] * fps);
  const endMin = actionFrame + Math.round(settleS * fps);
  if (sMin - window < 0) throw new RangeError(`the action is too early for ${stillBefore[1]} s of stillness before it`);
  if (nMin > nMax || sMin > sMax) throw new RangeError("empty search window");
  return { sMin, sMax, nMin, nMax, endMin, window, firstFrame: sMin - window, lastFrame: sMax + nMax + window };
}

/**
 * Seam cost of every (s, n) in the window: the mean over k = -window..window of
 * `distance(frame s + k, frame s + n + k)`. `get(k)` returns frame k's picture. Distances are
 * computed once per pair. Returns { best, byLength } where byLength[n] is the best s for that n.
 */
export function searchSeam(get, distance, win) {
  const { sMin, sMax, nMin, nMax, endMin, window } = win;
  const memo = new Map();
  const d = (i, j) => {
    const key = i * 1_000_003 + j;
    let v = memo.get(key);
    if (v === undefined) {
      const a = get(i);
      const b = get(j);
      if (!a || !b) throw new Error(`searchSeam: no picture for frame ${a ? j : i}`);
      v = distance(a, b);
      memo.set(key, v);
    }
    return v;
  };
  let best = null;
  const byLength = [];
  for (let n = nMin; n <= nMax; n++) {
    let bestN = null;
    for (let s = sMin; s <= sMax; s++) {
      if (s + n < endMin) continue;
      let cost = 0;
      for (let k = -window; k <= window; k++) cost += d(s + k, s + n + k);
      cost /= 2 * window + 1;
      if (!bestN || cost < bestN.cost) bestN = { s, n, cost };
    }
    if (!bestN) continue;
    byLength.push(bestN);
    if (!best || bestN.cost < best.cost) best = bestN;
  }
  return { best, byLength, pairs: memo.size };
}

/**
 * Picks the loop among candidate searches: the lowest seam cost, but a loop whose length is off
 * the asked one must be clearly better to win: cost * (1 + lengthWeight * |n - target| / target).
 */
export function pickLoop(candidates, { targetFrames, lengthWeight = 1 }) {
  let pick = null;
  for (const c of candidates) {
    const score = c.cost * (1 + (lengthWeight * Math.abs(c.n - targetFrames)) / targetFrames);
    if (!pick || score < pick.score) pick = { ...c, score };
  }
  return pick;
}

export function percentile(values, q) {
  if (!values.length) return NaN;
  const v = [...values].sort((a, b) => a - b);
  return v[Math.min(v.length - 1, Math.max(0, Math.ceil(q * v.length) - 1))];
}

/**
 * Whether the seam needs a cross-fade: the jump from the last frame back to the first, against the
 * ordinary frame-to-frame changes in the still parts of the clip (before the action and after it
 * settles). A jump counts as visible when its mean difference is more than 1.5 times the 95th
 * percentile of those steps' means, or its 99.9th-percentile pixel difference is more than the
 * largest of theirs.
 */
export function crossfadeDecision(seam, stillSteps) {
  if (!stillSteps.length) return { fade: true, reason: "no still steps to compare with" };
  const meanLimit = 1.5 * percentile(stillSteps.map((s) => s.mean), 0.95);
  const p999Limit = Math.max(...stillSteps.map((s) => s.p999));
  const tooMean = seam.mean > meanLimit;
  const tooSharp = seam.p999 > p999Limit;
  return {
    fade: tooMean || tooSharp,
    meanLimit,
    p999Limit,
    reason: tooMean || tooSharp
      ? `seam ${tooMean ? `mean ${seam.mean.toFixed(4)} > ${meanLimit.toFixed(4)}` : ""}${tooMean && tooSharp ? " and " : ""}${tooSharp ? `99.9th percentile ${seam.p999} > ${p999Limit}` : ""}`
      : `seam mean ${seam.mean.toFixed(4)} <= ${meanLimit.toFixed(4)} and 99.9th percentile ${seam.p999} <= ${p999Limit}: no cross-fade`,
  };
}
