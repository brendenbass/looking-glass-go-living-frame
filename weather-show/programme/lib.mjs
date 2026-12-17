// The programme's pure parts (unit-tested in test/lib.test.mjs): which views apply on a day, the page
// settings each is filmed with, which of a take's clips play, the names in playing order, and the
// check that every join meets on the same home picture. The tool is assemble.mjs.

/** Where each countdown prop is drawn (the page's `tree` placement; the owner chose T3, in front of the beam). */
export const PROPS = { tree: "tree=beam" };
const KINDS = new Set(["hologram", "scene"]);
const WX = ["clear", "partly", "cloudy", "rain", "snow", "storm"];

/** Reads and checks programme.json. Throws with a reason. */
export function readProgramme(raw) {
  const p = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!p || typeof p !== "object" || !Array.isArray(p.views)) throw new Error("programme: no views");
  if (!p.projector?.script) throw new Error("programme: projector.script is missing");
  const ids = new Set();
  for (const [i, v] of p.views.entries()) {
    if (!v || typeof v.id !== "string" || !/^[a-z][a-z0-9-]*$/.test(v.id)) throw new Error(`programme: views[${i}] needs an id like temps`);
    if (ids.has(v.id)) throw new Error(`programme: view ${v.id} twice`);
    ids.add(v.id);
    if (!KINDS.has(v.kind)) throw new Error(`programme: view ${v.id}: kind must be hologram or scene`);
    if (v.kind === "hologram" && typeof v.script !== "string") throw new Error(`programme: view ${v.id}: a hologram needs its script`);
    if (v.kind === "scene") {
      const vs = v.versions;
      const okVersions = vs && typeof vs === "object" && !Array.isArray(vs) && Object.keys(vs).length >= 1 && Object.entries(vs).every(([k, f]) => /^[a-z][a-z0-9]*$/.test(k) && typeof f === "string");
      if (typeof v.folder !== "string" && !okVersions) throw new Error(`programme: view ${v.id}: a scene needs its folder of clips, or "versions": { "<name>": "<folder>", … }`);
      if (typeof v.folder === "string" && vs !== undefined) throw new Error(`programme: view ${v.id}: a folder or versions, not both`);
    }
    if (v.stay !== undefined && !(Number.isInteger(v.stay) && v.stay >= 1)) throw new Error(`programme: view ${v.id}: stay must be a whole number of plays, 1 or more`);
    const w = v.when ?? "always";
    if (!(w === "always" || w === "countdown" || (typeof w === "object" && Number.isFinite(w.rainAtLeast)))) throw new Error(`programme: view ${v.id}: when must be "always", "countdown" or { "rainAtLeast": % }`);
  }
  return p;
}

/** Days from `today` (YYYY-MM-DD) to the next `mmdd` (MM-DD), 0 on the day itself. */
export function daysUntil(today, mmdd) {
  const [y, m, d] = today.split("-").map(Number);
  const [mm, dd] = mmdd.split("-").map(Number);
  if (![y, m, d, mm, dd].every(Number.isInteger)) throw new Error(`bad date ${today} or ${mmdd}`);
  const t = Date.UTC(y, m - 1, d);
  let next = Date.UTC(y, mm - 1, dd);
  if (next < t) next = Date.UTC(y + 1, mm - 1, dd);
  return Math.round((next - t) / 86_400_000);
}

/**
 * The nearest countdown date within `withinDays` (and after today: nothing is made for the day itself
 * yet), or null. Ties go to the first listed.
 */
export function nearestCountdown(dates, today, withinDays) {
  let best = null;
  for (const e of dates) {
    const days = daysUntil(today, e.date);
    if (days < 1 || days > withinDays) continue;
    if (!best || days < best.days) best = { ...e, days };
  }
  return best;
}

/** Checks the day's values: hi, lo (whole degrees F), wx (a weather kind), rain (%), today (YYYY-MM-DD). */
export function readDay(d) {
  const out = { hi: Number(d.hi), lo: Number(d.lo), wx: d.wx ?? "clear", rain: Number(d.rain ?? 0), today: d.today };
  if (!Number.isInteger(out.hi) || !Number.isInteger(out.lo)) throw new Error("day: hi and lo must be whole degrees F");
  if (!WX.includes(out.wx)) throw new Error(`day: wx must be one of ${WX.join(", ")}`);
  if (!(Number.isInteger(out.rain) && out.rain >= 0 && out.rain <= 100)) throw new Error("day: rain must be a whole percentage, 0 to 100");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(out.today ?? "")) throw new Error("day: today must be YYYY-MM-DD");
  return out;
}

/**
 * The views that apply on a day, in the programme's order, each with the page settings of the day
 * it is filmed with, and a note for each view left out. `on` / `off`: view ids switched on or off
 * for this run, over the file's own "on".
 */
export function chooseViews(programme, day, dates, { on = [], off = [] } = {}) {
  const chosen = [];
  const notes = [];
  const countdown = nearestCountdown(dates, day.today, programme.countdown?.withinDays ?? 30);
  for (const v of programme.views) {
    const enabled = off.includes(v.id) ? false : on.includes(v.id) ? true : v.on !== false;
    if (!enabled) {
      notes.push(`${v.id}: switched off`);
      continue;
    }
    const w = v.when ?? "always";
    const page = [];
    if (w !== "always" && w !== "countdown" && day.rain < w.rainAtLeast) {
      notes.push(`${v.id}: rain chance ${day.rain} % is under ${w.rainAtLeast} %`);
      continue;
    }
    if (w === "countdown") {
      if (!countdown) {
        notes.push(`${v.id}: no date within ${programme.countdown?.withinDays ?? 30} days`);
        continue;
      }
      if (!PROPS[countdown.prop]) {
        notes.push(`${v.id}: ${countdown.name} wants the prop "${countdown.prop}", which is not built yet`);
        continue;
      }
    }
    for (const k of v.day ?? []) {
      if (k === "count") page.push(`count=${countdown.days}`, PROPS[countdown.prop]);
      else page.push(`${k}=${day[k]}`);
    }
    chosen.push({ ...v, page: page.join("&"), ...(w === "countdown" ? { countdown } : {}) });
  }
  return { views: chosen, notes };
}

/**
 * Which of a take's clips play: a hologram's arriving clip (the second), staying clip (the one that
 * repeats) and leaving clip (the last); the projector's up (the second) and down (the last). The
 * first clip of each take is a home picture held, which the programme does not need.
 */
export function clipRoles(clips, kind) {
  if (clips.length < 3) throw new Error("a programme take has at least three clips");
  if (kind === "projector") return { up: clips[1], down: clips[clips.length - 1] };
  const stay = clips.find((c) => c.repeat > 1);
  if (!stay) throw new Error("a hologram take needs one repeating (staying) clip");
  return { in: clips[1], stay, out: clips[clips.length - 1] };
}

/**
 * The files in playing order: the projector's up, each hologram's in, stay and out, the projector's
 * down, then each scene's clips. Names: `NN-<view>-<part>.mp4`, two digits from 01, so the Go's
 * name order is the playing order. `holograms`: [{ id, roles: {in, stay, out}, stay }];
 * `scenes`: [{ id, clips: [{ name, file, repeat }] }]; the projector only when a hologram plays.
 */
export function playOrder({ projector, holograms, scenes }) {
  const items = [];
  if (holograms.length) items.push({ view: "projector", part: "up", clip: projector.up, repeat: 1, home: { start: 1, end: 2 } });
  for (const h of holograms) {
    items.push({ view: h.id, part: "in", clip: h.roles.in, repeat: 1, home: { start: 2 } });
    items.push({ view: h.id, part: "stay", clip: h.roles.stay, repeat: h.stay ?? h.roles.stay.repeat });
    items.push({ view: h.id, part: "out", clip: h.roles.out, repeat: 1, home: { end: 2 } });
  }
  if (holograms.length) items.push({ view: "projector", part: "down", clip: projector.down, repeat: 1, home: { start: 2, end: 1 } });
  for (const s of scenes) s.clips.forEach((c, i) => items.push({ view: s.id, part: c.part ?? c.name.replace(/^\d+-/, "").replace(/\.mp4$/, ""), clip: c, repeat: c.repeat ?? 1, home: { ...(i === 0 ? { start: 1 } : {}), ...(i === s.clips.length - 1 ? { end: 1 } : {}) } }));
  if (items.length > 99) throw new Error("more than 99 clips");
  return items.map((it, i) => ({ ...it, name: `${String(i + 1).padStart(2, "0")}-${it.view}-${it.part}.mp4` }));
}

/**
 * The joins: each clip's end against the next one's start, the round's last against its first.
 * Where both sides name a home picture with a known md5 (from the takes' lossless masters), they
 * must be the same picture. Returns every join and the mismatches (the tool refuses those).
 */
export function checkJoins(items, homeMd5) {
  const joins = [];
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    const b = items[(i + 1) % items.length];
    const ka = a.home?.end;
    const kb = b.home?.start;
    const ma = homeMd5(a, "end");
    const mb = homeMd5(b, "start");
    const j = { from: a.name, to: b.name, home: ka && kb && ka === kb ? ka : null, same: null };
    if (ka && kb && ka !== kb) j.problem = `${a.name} ends on Home ${ka} but ${b.name} starts on Home ${kb}`;
    else if (ma && mb) {
      j.same = ma === mb;
      if (!j.same) j.problem = `${a.name}'s last picture is not ${b.name}'s first (Home ${j.home}: ${ma} against ${mb})`;
    }
    joins.push(j);
  }
  return { joins, problems: joins.filter((j) => j.problem).map((j) => j.problem) };
}

/** Seconds a round takes: each clip's length times its repeats (the Go's short holds at each change not counted). */
export function roundSeconds(items, secondsOf) {
  return items.reduce((s, it) => s + secondsOf(it) * it.repeat, 0);
}

/** The clips the Go plays without preparing them: finished, double-wide, H.265 (LESSONS.md). */
export const CLIP_FORMAT = Object.freeze({ width: 2880, height: 2560, codec: "hevc", pixFmt: "yuv420p", wide: 2 });

/**
 * Why a scene's folder of clips cannot play today, or null if it can. clips: [{ name, bytes,
 * sidecar (parsed, or null if missing or not JSON), probe: { width, height, codec, pixFmt } or null }].
 * A scene that cannot play is left out of the day (with this note); the holograms still play.
 */
export function sceneProblem(clips, format = CLIP_FORMAT) {
  if (!clips.length) return "no finished clips (NN-*.mp4)";
  for (const c of clips) {
    if (!c.bytes) return `${c.name} is empty`;
    if (!c.sidecar || typeof c.sidecar !== "object") return `${c.name}: its sidecar (${c.name}.json) is missing or not JSON`;
    if (c.sidecar.finished !== true || c.sidecar.wide !== format.wide || !(Number.isInteger(c.sidecar.repeat) && c.sidecar.repeat >= 1)) return `${c.name}: its sidecar ${JSON.stringify(c.sidecar)} is not a finished double-wide clip's`;
    const p = c.probe;
    if (!p) return `${c.name}: ffprobe could not read it`;
    if (p.width !== format.width || p.height !== format.height || p.codec !== format.codec || p.pixFmt !== format.pixFmt) return `${c.name}: ${p.width}x${p.height} ${p.codec} ${p.pixFmt}, not ${format.width}x${format.height} ${format.codec} ${format.pixFmt}`;
  }
  return null;
}

/**
 * What a day's programme is made of, as one hash: the views in order with their page settings and
 * stays, each take's store key (which holds its script, its page settings, the loop maker's options
 * and the code's hash) and each scene clip's name, size, time and repeat. The same fingerprint means
 * the same clips; the daily job keeps it to tell whether the Go already shows the day's programme.
 */
export function fingerprintOf({ views, takes, scenes }, hash) {
  return hash(
    JSON.stringify({
      views: views.map((v) => ({ id: v.id, page: v.page ?? "", stay: v.stay ?? null })),
      takes: takes.map((t) => ({ id: t.id, key: t.key })),
      scenes: scenes.map((s) => ({ id: s.id, ...(s.version ? { version: s.version } : {}), clips: s.clips.map((c) => ({ name: c.name, bytes: c.bytes, mtimeMs: c.mtimeMs, repeat: c.repeat })) })),
    }),
  );
}

/**
 * A scene's folders: [{ version, folder }], in the file's order. A scene with one "folder" has one
 * version, null. A scene with "versions" (the village: { "night": …, "day": … }) has one per name;
 * the first is the one written in the programme's own folder, every one in versions/<name>/.
 */
export function sceneVersions(v) {
  if (typeof v.folder === "string") return [{ version: null, folder: v.folder }];
  return Object.entries(v.versions ?? {}).map(([version, folder]) => ({ version, folder }));
}

/**
 * A versioned scene clip's part: its name without the number, the scene's id and the version's name
 * ("01-mountain-night-arrive.mp4" in the night version of "mountain" is "arrive"), so both versions
 * play under the same names (NN-mountain-arrive.mp4) and can change places on the Go.
 */
export function versionPart(name, id, version) {
  const words = name.replace(/^\d+-/, "").replace(/\.mp4$/, "").split("-");
  for (const w of [id, version]) {
    const i = words.indexOf(w);
    if (i >= 0) words.splice(i, 1);
  }
  return words.join("-") || name.replace(/^\d+-/, "").replace(/\.mp4$/, "");
}
