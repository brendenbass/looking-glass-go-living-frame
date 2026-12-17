// The timeline mode's pure parts (unit-tested): reading the show script, what the cat is told at
// each frame, which frames are filmed, where the clips are cut and which joins to measure.
// The script: weather-show/show-timeline.json; the page reads its `hologram` part itself
// (living-frame/src/scene/showTimeline.ts).

/** Gestures the page plays outside the contract (living-frame/src/offline.ts OFFLINE_EXTRA_ACTIONS). */
const NAME = /^[a-z_]+$/;
const CLIP_NAME = /^[0-9]{2}-[a-z0-9-]+$/;

/**
 * Reads and checks a show script. Throws with a reason. The clips must tile the cycle in order, the
 * first being exactly one breath of the doze from frame 0; the cycle a whole number of breaths (so
 * the cat ends the cycle at the breath it began it with); every cat event inside the cycle, in order.
 */
export function readTimeline(raw) {
  const t = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!t || typeof t !== "object") throw new Error("timeline: not an object");
  const int = (v, what, min = 0) => {
    if (!Number.isInteger(v) || v < min) throw new Error(`timeline: ${what} must be a whole number >= ${min} (got ${v})`);
    return v;
  };
  const fps = int(t.fps, "fps", 1);
  if (fps > 60) throw new Error("timeline: fps above 60");
  const cycle = int(t.cycleFrames, "cycleFrames", 1);
  const preroll = int(t.prerollCycles ?? 1, "prerollCycles", 1);
  if (typeof t.page !== "string") throw new Error("timeline: page must be a string of page settings");
  const cat = t.cat ?? {};
  const breath = int(cat.breathFrames, "cat.breathFrames", 1);
  if (cycle % breath !== 0) throw new Error(`timeline: cycleFrames (${cycle}) must be a whole number of breaths (${breath})`);
  const home = cat.home;
  if (!home || !Number.isFinite(home.x) || !Number.isFinite(home.z)) throw new Error("timeline: cat.home must be { x, z } in cm");
  const leaveZ = cat.leaveZ ?? null;
  if (leaveZ !== null && !(Number.isFinite(leaveZ) && leaveZ <= 0)) throw new Error("timeline: cat.leaveZ must be a depth in cm (0 or less)");
  const start = cat.start ?? [];
  if (!Array.isArray(start) || !start.every((s) => typeof s === "string" && NAME.test(s))) throw new Error("timeline: cat.start must be a list of action names");
  const events = (cat.events ?? []).map((e, i) => {
    if (!e || typeof e.play !== "string" || !NAME.test(e.play)) throw new Error(`timeline: cat.events[${i}] needs a play name`);
    const at = int(e.at, `cat.events[${i}].at`);
    if (at >= cycle) throw new Error(`timeline: cat.events[${i}] (${e.play}) is after the cycle`);
    const afterIdle = e.afterIdle === undefined ? null : int(e.afterIdle, `cat.events[${i}].afterIdle`);
    return { at, play: e.play, afterIdle };
  });
  for (let i = 1; i < events.length; i++) if (events[i].at <= events[i - 1].at) throw new Error("timeline: cat.events must be in time order, one per frame");
  const clips = (t.clips ?? []).map((c, i) => {
    if (!c || typeof c.name !== "string" || !CLIP_NAME.test(c.name)) throw new Error(`timeline: clips[${i}] needs a name like 01-sleep`);
    const from = int(c.from, `clips[${i}].from`);
    const to = int(c.to, `clips[${i}].to`, from + 1);
    const repeat = int(c.repeat ?? 1, `clips[${i}].repeat`, 1);
    return { name: c.name, from, to, repeat };
  });
  if (clips.length < 2) throw new Error("timeline: at least two clips");
  if (clips[0].from !== 0) throw new Error("timeline: the first clip starts at frame 0");
  for (let i = 1; i < clips.length; i++) if (clips[i].from !== clips[i - 1].to) throw new Error(`timeline: ${clips[i].name} must start where ${clips[i - 1].name} ends`);
  if (clips[clips.length - 1].to !== cycle) throw new Error("timeline: the last clip ends at cycleFrames");
  if (clips[0].to - clips[0].from !== breath) throw new Error(`timeline: the first clip (the doze) is exactly one breath, ${breath} frames`);
  if (new Set(clips.map((c) => c.name)).size !== clips.length) throw new Error("timeline: clip names repeat");
  const h = t.hologram;
  if (!h || typeof h !== "object" || !h.spin) throw new Error("timeline: no hologram part");
  // a repeating clip other than the doze must be the spin's whole turns (checked against turnS on the page)
  for (const c of clips.slice(1)) if (c.repeat > 1 && c.from !== h.spin.from) throw new Error(`timeline: ${c.name} repeats but does not start with the spin`);
  const checks = (t.checks ?? []).map((c, i) => ({ at: int(c.at, `checks[${i}].at`), what: String(c.what ?? "") }));
  for (const c of checks) if (c.at >= cycle) throw new Error("timeline: a check frame is after the cycle");
  return { fps, cycleFrames: cycle, prerollCycles: preroll, page: t.page, cat: { home: { x: home.x, z: home.z }, leaveZ, breathFrames: breath, start, events }, hologram: h, clips, checks };
}

/** The page's settings: the script's, then `extra`'s on top (a key in both takes `extra`'s value). */
export function mergePage(base, extra) {
  const m = new Map();
  for (const s of [base, extra]) {
    if (!s) continue;
    for (const pair of s.split("&")) {
      const i = pair.indexOf("=");
      if (i <= 0) throw new Error(`bad page setting ${pair}`);
      m.set(pair.slice(0, i), pair.slice(i + 1));
    }
  }
  return [...m].map(([k, v]) => `${k}=${v}`).join("&");
}

/** The take: unfilmed whole cycles first, then the filmed cycle and one frame more (to measure how the cycle closes). */
export function takePlan(tl) {
  const first = tl.prerollCycles * tl.cycleFrames;
  return { first, last: first + tl.cycleFrames, frames: tl.cycleFrames + 1 };
}

/**
 * Tells the cat what to do, frame by frame (take frames). `fixed(k)`: the play due at take frame k
 * by the clock (the start list at frame 0, then the events at their frame of every cycle), or null.
 * An `afterIdle` event waits from its frame until the cat has reported `idle` for that many frames
 * in a row (`observe` is told what the page said after each step); `due(k)` then gives it.
 */
export function catDirector(tl) {
  let waiting = null; // { play, need, since }
  let idleRun = 0;
  const fired = [];
  return {
    plays(k) {
      const out = [];
      if (k === 0) out.push(...tl.cat.start);
      const c = k % tl.cycleFrames;
      for (const e of tl.cat.events) {
        if (e.at !== c) continue;
        if (e.afterIdle === null) out.push(e.play);
        else {
          if (waiting) throw new Error(`timeline: ${waiting.play} was still waiting for the cat at frame ${k}`);
          waiting = { play: e.play, need: e.afterIdle, since: k };
          idleRun = 0;
        }
      }
      if (waiting && idleRun >= waiting.need) {
        out.push(waiting.play);
        fired.push({ play: waiting.play, frame: k, cycleFrame: c, waited: k - waiting.since });
        waiting = null;
      }
      return out;
    },
    observe(action) {
      idleRun = action === "idle" ? idleRun + 1 : 0;
    },
    /** The waiting event, if any (a cycle must not end with one). */
    get waiting() {
      return waiting;
    },
    fired,
  };
}

/**
 * The joins to measure, in the order the Go plays them (frames of the filmed cycle, 0-based):
 * each clip into itself when it repeats, then into the next; the last clip into the first. `last`
 * is the clip's last frame, `first` the frame shown after it, and `next` the frame that follows
 * `last` in the take (equal to `first` for a straight join; for a loop it is the frame that `first`
 * stands in for, so `next` against `first` is how well the loop closes).
 */
export function joinList(tl) {
  const out = [];
  const n = tl.clips.length;
  tl.clips.forEach((c, i) => {
    const next = tl.clips[(i + 1) % n];
    if (c.repeat > 1) out.push({ name: `${c.name.slice(0, 2)}>${c.name.slice(0, 2)}`, from: c.name, to: c.name, last: c.to - 1, first: c.from, next: c.to, loop: true });
    out.push({ name: `${c.name.slice(0, 2)}>${next.name.slice(0, 2)}`, from: c.name, to: next.name, last: c.to - 1, first: next.from, next: c.to, loop: i === n - 1 });
  });
  return out;
}

/** Every filmed frame a join needs kept (its last, first and next frames). */
export function framesToKeep(tl) {
  const s = new Set();
  for (const j of joinList(tl)) for (const f of [j.last, j.first, j.next]) s.add(f);
  return [...s].sort((a, b) => a - b);
}

/**
 * The sidecar beside a finished clip: our Go player plays it `repeat` times and prepares nothing.
 * A double-wide clip (--wide) also carries `"wide": 2` (go-player patch 0003).
 */
export function finishedSidecar(clip, { wide = false } = {}) {
  return wide ? { finished: true, repeat: clip.repeat, wide: 2 } : { finished: true, repeat: clip.repeat };
}
