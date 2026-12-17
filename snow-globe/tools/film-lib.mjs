// The pure part of film-view.mjs (tested in snow-globe/tools/test/film-lib.test.mjs): which page
// settings film a scene view as one take, and where the page reports what it built.

/**
 * Each scene view the tool can film: the page settings it adds for the take (arriving, the
 * staying loop, leaving) and the field of the page's `info.scene` that describes it. The snow
 * globe's village is the default and is filmed exactly as before the nativity was added.
 */
export const SCENES = {
  globe: { arrive: "globeArriveS", leave: "globeLeaveS", loop: "globeLoopS", info: "globe" },
  nativity: { arrive: "nativityArriveS", leave: "nativityLeaveS", loop: "nativityLoopS", info: "nativity" },
};

/** The page settings of a take: `page` alone for the cost take, else with the view's three parts. */
export function takeSettings({ scene = "globe", page, arrive, loop, leave, cost = false }) {
  const s = SCENES[scene];
  if (!s) throw new Error(`unknown --scene ${scene} (use ${Object.keys(SCENES).join(" or ")})`);
  return cost ? page : `${page}&${s.arrive}=${arrive}&${s.leave}=${leave}&${s.loop}=${loop}`;
}

/** What the page says it built for this scene (null if it built nothing). */
export function builtScene(info, scene = "globe") {
  return info?.scene?.[SCENES[scene].info] ?? null;
}

/**
 * The Go's bit-rate limits for a view's clips (Mbit/s): any clip at most 110 since 17 Dec 2026 (the
 * Go drew a 190 Mbit/s H.265 clip at 29.7 frames a second on 15 Dec; the hologram-scene skill, V1).
 * Until then staying 50, arriving and leaving 65. The cost take is a piece of staying.
 */
export const CLIP_LIMITS = { staying: 110, moving: 110 };

/** The limit a clip is held to, by its name (`02-<name>-stay.mp4`, `<name>-2s.mp4` the cost take). */
export function clipLimit(name) {
  return /-stay\.mp4$|-2s\.mp4$/.test(name) ? CLIP_LIMITS.staying : CLIP_LIMITS.moving;
}

/** What the tool says of a clip over its limit (null when it is within it). */
export function overLimit({ name, mbits }) {
  const limit = clipLimit(name);
  return mbits > limit ? `${name} is OVER its limit: ${mbits} Mbit/s, at most ${limit}` : null;
}
