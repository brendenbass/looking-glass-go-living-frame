import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkJoins, chooseViews, clipRoles, daysUntil, nearestCountdown, playOrder, PROPS, readDay, readProgramme, roundSeconds, sceneVersions, versionPart } from "../lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const programme = readProgramme(readFileSync(join(HERE, "../../programme.json"), "utf8"));
const dates = JSON.parse(readFileSync(join(HERE, "../../countdown-dates.json"), "utf8")).dates;
const day = (o = {}) => readDay({ hi: 81, lo: 69, wx: "clear", rain: 40, today: "2026-12-04", ...o });
const ids = (r) => r.views.map((v) => v.id);

test("the programme file and the dates file read, with Christmas first", () => {
  assert.equal(programme.views[0].id, "temps");
  assert.deepEqual(dates[0], { name: "Christmas", date: "12-25", prop: "tree" });
  assert.ok(PROPS.tree);
});

test("refuses a programme or a day that does not make sense, with a reason", () => {
  assert.throws(() => readProgramme({ projector: { script: "p.json" }, views: [{ id: "a", kind: "hologram", script: "x" }, { id: "a", kind: "hologram", script: "x" }] }), /twice/);
  assert.throws(() => readProgramme({ projector: { script: "p.json" }, views: [{ id: "a", kind: "film" }] }), /kind/);
  assert.throws(() => readProgramme({ projector: { script: "p.json" }, views: [{ id: "a", kind: "hologram", script: "x", when: "sometimes" }] }), /when/);
  assert.throws(() => readDay({ hi: 81.5, lo: 69, today: "2026-12-04" }), /whole degrees/);
  assert.throws(() => readDay({ hi: 81, lo: 69, rain: 140, today: "2026-12-04" }), /percentage/);
  assert.throws(() => readDay({ hi: 81, lo: 69, wx: "fog", today: "2026-12-04" }), /wx/);
  assert.throws(() => readDay({ hi: 81, lo: 69 }), /today/);
});

test("counts the days to a date, into next year when it has passed", () => {
  assert.equal(daysUntil("2026-12-04", "12-25"), 21);
  assert.equal(daysUntil("2026-12-25", "12-25"), 0);
  assert.equal(daysUntil("2026-12-26", "12-25"), 364);
  assert.equal(daysUntil("2027-12-26", "01-02"), 7);
});

test("the countdown: the nearest date within the limit, never on the day itself (nothing for it yet)", () => {
  const list = [{ name: "Christmas", date: "12-25", prop: "tree" }, { name: "Trip", date: "12-10", prop: "plane" }];
  assert.deepEqual(nearestCountdown(list, "2026-12-04", 30), { name: "Trip", date: "12-10", prop: "plane", days: 6 });
  assert.equal(nearestCountdown(list.slice(0, 1), "2026-11-24", 30), null); // 31 days
  assert.equal(nearestCountdown(list.slice(0, 1), "2026-11-25", 30).days, 30);
  assert.equal(nearestCountdown(list.slice(0, 1), "2026-12-25", 30), null);
});

test("chooses the views of a day: the temperatures always, the rain chance at 30 % or more, the countdown within 30 days", () => {
  const r = chooseViews(programme, day(), dates);
  assert.deepEqual(ids(r), ["temps", "rain", "countdown", "mountain", "nativity"]);
  assert.equal(r.views[0].page, "hi=81&lo=69&wx=clear");
  assert.equal(r.views[1].page, "rain=40");
  assert.equal(r.views[2].page, "count=21&tree=beam");
  assert.ok(r.notes.some((n) => n.startsWith("temps-sway: switched off")));
  assert.deepEqual(ids(chooseViews(programme, day({ rain: 29 }), dates)), ["temps", "countdown", "mountain", "nativity"]);
  assert.deepEqual(ids(chooseViews(programme, day({ rain: 30 }), dates)), ["temps", "rain", "countdown", "mountain", "nativity"]);
  assert.deepEqual(ids(chooseViews(programme, day({ today: "2026-11-01" }), dates)), ["temps", "rain", "mountain", "nativity"]);
});

test("views switch on and off for a run", () => {
  assert.deepEqual(ids(chooseViews(programme, day(), dates, { on: ["temps-sway"], off: ["mountain"] })), ["temps", "temps-sway", "rain", "countdown", "nativity"]);
  assert.deepEqual(ids(chooseViews(programme, day(), dates, { off: ["countdown", "rain"] })), ["temps", "mountain", "nativity"]);
});

test("a countdown date whose prop is not built yet is left out, with a note", () => {
  const r = chooseViews(programme, day(), [{ name: "Trip", date: "12-10", prop: "plane" }]);
  assert.ok(!ids(r).includes("countdown"));
  assert.ok(r.notes.some((n) => /plane/.test(n)));
});

const clip = (name, from, to, repeat = 1) => ({ name, from, to, repeat });
const temps = [clip("01-home2", 0, 420), clip("02-temps-in", 420, 630), clip("03-temps", 630, 1050, 2), clip("04-temps-out", 1050, 1260)];
const proj = [clip("01-home1", 0, 30), clip("02-up", 30, 240), clip("03-home2", 240, 660), clip("04-down", 660, 870)];

test("takes each take's arriving, staying and leaving clips (or the projector's up and down)", () => {
  assert.deepEqual(clipRoles(temps, "hologram"), { in: temps[1], stay: temps[2], out: temps[3] });
  assert.deepEqual(clipRoles(proj, "projector"), { up: proj[1], down: proj[3] });
  assert.throws(() => clipRoles(proj, "hologram"), /repeating/);
});

test("names the clips in playing order, the projector round the holograms and the scenes after it", () => {
  const roles = clipRoles(temps, "hologram");
  const items = playOrder({
    projector: clipRoles(proj, "projector"),
    holograms: [{ id: "temps", roles, stay: 3 }, { id: "rain", roles, stay: 2 }],
    scenes: [{ id: "mountain", clips: [{ name: "01-arrive.mp4" }, { name: "02-stay.mp4", repeat: 4 }, { name: "03-leave.mp4" }] }],
  });
  assert.deepEqual(items.map((i) => i.name), [
    "01-projector-up.mp4", "02-temps-in.mp4", "03-temps-stay.mp4", "04-temps-out.mp4", "05-rain-in.mp4", "06-rain-stay.mp4", "07-rain-out.mp4", "08-projector-down.mp4",
    "09-mountain-arrive.mp4", "10-mountain-stay.mp4", "11-mountain-leave.mp4",
  ]);
  assert.deepEqual(items.map((i) => i.repeat), [1, 1, 3, 1, 1, 2, 1, 1, 1, 4, 1]);
  // names sort in playing order
  assert.deepEqual([...items.map((i) => i.name)].sort(), items.map((i) => i.name));
  // no projector without a hologram
  assert.deepEqual(playOrder({ projector: clipRoles(proj, "projector"), holograms: [], scenes: [{ id: "m", clips: [{ name: "01-a.mp4" }] }] }).map((i) => i.name), ["01-m-a.mp4"]);
});

test("refuses a join whose two sides are not the same home picture", () => {
  const items = playOrder({ projector: clipRoles(proj, "projector"), holograms: [{ id: "temps", roles: clipRoles(temps, "hologram") }], scenes: [] });
  const homes = { projector: { 30: "H1", 240: "H2", 660: "H2", 870: "H1" }, temps: { 420: "H2", 1260: "H2" } };
  const md5 = (bad) => (it, side) => {
    const f = side === "start" ? it.clip.from : it.clip.to;
    const h = homes[it.view]?.[f] ?? null;
    return bad && it.view === "temps" && side === "end" ? "other" : h;
  };
  const ok = checkJoins(items, md5(false));
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.joins.filter((j) => j.same === true).length, 3); // up > in, out > down, down > up (Home 1)
  const bad = checkJoins(items, md5(true));
  assert.equal(bad.problems.length, 1);
  assert.match(bad.problems[0], /04-temps-out.mp4's last picture is not 05-projector-down.mp4's first/);
  // a hologram (Home 2) straight after a scene (Home 1) is refused
  const wrong = [{ name: "01-m-a.mp4", home: { start: 1, end: 1 } }, { name: "02-t-in.mp4", home: { start: 2 } }];
  assert.match(checkJoins(wrong, () => null).problems[0], /ends on Home 1 but 02-t-in.mp4 starts on Home 2/);
});

test("a round's length is each clip's length times its repeats", () => {
  assert.equal(roundSeconds([{ repeat: 1, s: 7 }, { repeat: 2, s: 14 }], (r) => r.s), 35);
});

test("the village by day and night: a scene's versions read and checked; both versions play under the same names", () => {
  const m = programme.views.find((v) => v.id === "mountain");
  assert.deepEqual(sceneVersions(m), [{ version: "night", folder: "loops/out/snow-globe/mountain-lively-view/night" }, { version: "day", folder: "loops/out/snow-globe/mountain-lively-view/day" }]);
  assert.deepEqual(sceneVersions({ folder: "a/b" }), [{ version: null, folder: "a/b" }]);
  const scene = (o) => readProgramme({ projector: { script: "p.json" }, views: [{ id: "m", kind: "scene", ...o }] });
  assert.throws(() => scene({ folder: "a", versions: { day: "b" } }), /a folder or versions, not both/);
  assert.throws(() => scene({ versions: {} }), /needs its folder of clips, or "versions"/);
  assert.throws(() => scene({ versions: { "Day!": "b" } }), /needs its folder/);
  assert.throws(() => scene({ versions: { day: 3 } }), /needs its folder/);
  assert.equal(scene({ versions: { night: "a", day: "b" } }).views[0].versions.day, "b");
  assert.equal(versionPart("01-mountain-night-arrive.mp4", "mountain", "night"), "arrive");
  assert.equal(versionPart("02-mountain-day-stay.mp4", "mountain", "day"), "stay");
  assert.equal(versionPart("03-leave.mp4", "mountain", "day"), "leave");
  assert.equal(versionPart("01-night.mp4", "mountain", "night"), "night"); // nothing else left: the name as it is
  const items = playOrder({ projector: null, holograms: [], scenes: [{ id: "mountain", clips: [{ name: "01-mountain-night-arrive.mp4", part: "arrive" }, { name: "02-mountain-night-stay.mp4", part: "stay", repeat: 4 }] }] });
  assert.deepEqual(items.map((i) => i.name), ["01-mountain-arrive.mp4", "02-mountain-stay.mp4"]);
});
