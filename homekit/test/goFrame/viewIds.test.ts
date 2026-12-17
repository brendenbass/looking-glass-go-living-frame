/**
 * Each view's identifier for good, and which inputs the TV has: new views added, gone ones hidden
 * (not removed), the cap, an older player, the views file, DisplayOrder.
 */
import fs from "node:fs";
import path from "node:path";
import { decode } from "hap-nodejs";
import { afterEach, describe, expect, it } from "vitest";
import { MAX_REMEMBERED, SPARES, ViewRegistry, checkDoc, displayNames, displayOrder, emptyDoc, markFirstDay, planInputs, unknownShown } from "../../src/goFrame/viewIds.ts";
import type { ViewsDoc } from "../../src/goFrame/viewIds.ts";
import { buildList } from "../../src/goFrame/views.ts";
import { captureLogger, cleanupTmp, makeTmpDir } from "../helpers.ts";
import { HAND_PUT, PROGRAMME } from "./standInPlayer.ts";

const T0 = new Date("2026-12-15T16:00:00Z");
const later = (h: number) => new Date(T0.getTime() + h * 3600_000);
const views = (names: string[], titles?: Record<string, string>) => buildList(names, titles).views;

/** Without spare places unless asked (they have their own tests below). */
function plan(names: string[], doc: ViewsDoc, opts: { playerKnown?: boolean; now?: Date; max?: number; titles?: Record<string, string>; spares?: number } = {}) {
  return planInputs({ views: views(names, opts.titles), playerKnown: opts.playerKnown ?? true, doc, now: opts.now ?? T0, max: opts.max, spares: opts.spares ?? 0 });
}
const summary = (p: ReturnType<typeof plan>) => p.entries.map((e) => `${e.id} ${e.name}${e.shown ? "" : " (hidden)"}`);

describe("identifiers and the list", () => {
  it("every view gets the next identifier from 2 (Play all is 1), in playlist order", () => {
    const p = plan([...PROGRAMME, ...HAND_PUT], emptyDoc());
    expect(summary(p)).toEqual(["2 Look", "3 Mary today", "4 Mary blender", "5 Mary meshy", "6 Nativity deep", "7 Temperatures", "8 Rain chance", "9 Countdown", "10 Village", "11 Nativity"]);
    expect(p.doc.next).toBe(12);
    expect(p.removed).toEqual([]);
  });

  it("a view keeps its identifier for good: gone, it is hidden; back, it is shown in its place with the same one", () => {
    const day1 = plan([...PROGRAMME, ...HAND_PUT], emptyDoc());
    // Day 2: no rain, the Mary stills set aside, a new look title.
    const day2Files = PROGRAMME.filter((f) => !f.includes("-rain-")).map((f) => f);
    const day2 = plan([...day2Files, "00-look.mp4"], day1.doc, { now: later(24), titles: { "00-look": "Countdown deeper" } });
    expect(summary(day2)).toEqual([
      "2 Countdown deeper",
      "7 Temperatures",
      "9 Countdown",
      "10 Village",
      "11 Nativity",
      "3 Mary today (hidden)",
      "4 Mary blender (hidden)",
      "5 Mary meshy (hidden)",
      "6 Nativity deep (hidden)",
      "8 Rain chance (hidden)",
    ]);
    expect(day2.doc.next).toBe(12);
    const day3 = plan([...PROGRAMME, ...HAND_PUT], day2.doc, { now: later(48) });
    expect(summary(day3)).toEqual(summary(day1));
    expect(day3.doc.next).toBe(12);
  });

  it("an older player (no lkg-playing): nothing is added, every view is hidden, identifiers kept", () => {
    const first = plan([...PROGRAMME], emptyDoc());
    const old = plan([...PROGRAMME, ...HAND_PUT], first.doc, { playerKnown: false });
    expect(old.entries.every((e) => !e.shown)).toBe(true);
    expect(old.entries.map((e) => e.id)).toEqual(first.entries.map((e) => e.id));
    expect(old.doc.next).toBe(first.doc.next);
    // Never seen a new player: no inputs at all but Play all.
    expect(plan([...PROGRAMME], emptyDoc(), { playerKnown: false }).entries).toEqual([]);
  });

  it("under the cap: the longest-gone hidden views are removed first; views beyond it are left out", () => {
    let doc = emptyDoc();
    // Six different looks on six days, each gone the next day.
    for (let d = 0; d < 6; d++) doc = plan([`00-look${d}.mp4`], doc, { now: later(d * 24), max: 5 }).doc;
    const p = plan(["00-look5.mp4", "00x-new.mp4"], doc, { now: later(6 * 24), max: 5 });
    // 4 places (5 inputs, Play all among them): look5 and new shown, the two most recent gone kept hidden.
    expect(summary(p)).toEqual(["7 Look5", "8 New", "5 Look3 (hidden)", "6 Look4 (hidden)"]);
    expect(p.removed.sort()).toEqual(["file:00-look0", "file:00-look1", "file:00-look2"].filter((k) => doc.views[k]?.listed));
    const full = plan(["a.mp4", "b.mp4", "c.mp4", "d.mp4", "e.mp4", "f.mp4"], emptyDoc(), { max: 5 });
    expect(full.entries.map((e) => e.name)).toEqual(["A", "B", "C", "D"]);
    expect(full.leftOut.map((v) => v.name)).toEqual(["E", "F"]);
  });

  it("names are unique across shown and hidden inputs; fixed names win over a look's title", () => {
    const p = plan([...PROGRAMME, "00-look.mp4"], emptyDoc(), { titles: { "00-look": "Countdown" } });
    expect(summary(p)).toContain("2 Countdown 2");
    expect(summary(p)).toContain("5 Countdown");
    const names = displayNames(views([...PROGRAMME, "00a-x.mp4", "00b-x.mp4"]));
    expect(names.get("file:00a-x")).toBe("X");
    expect(names.get("file:00b-x")).toBe("X 2");
  });

  it("a remembered identifier is never given to another view, even after it is forgotten", () => {
    let doc = emptyDoc();
    doc = plan(["a.mp4"], doc).doc;
    const a = doc.views["file:a"]!.id;
    // Many views later, a is long forgotten.
    for (let i = 0; i < MAX_REMEMBERED + 5; i++) doc.views[`file:v${i}`] = { id: doc.next++, listed: false, seen: later(i + 1).toISOString(), name: `V${i}` };
    // b comes; a, gone, loses its service (a cap of 2 inputs), then is forgotten with the oldest.
    doc = plan(["b.mp4"], doc, { now: later(MAX_REMEMBERED + 10), max: 2 }).doc;
    expect(Object.keys(doc.views).length).toBeLessThanOrEqual(MAX_REMEMBERED);
    expect(doc.views["file:a"]).toBeUndefined();
    doc = plan(["a.mp4"], doc, { now: later(MAX_REMEMBERED + 11) }).doc;
    expect(doc.views["file:a"]!.id).not.toBe(a);
    expect(doc.views["file:a"]!.id).toBe(doc.next - 1);
  });
});

describe("a new view takes a place Home already knows (17 Dec 2026)", () => {
  const MARYS = { "00a-mary-today": "Mary today", "00b-mary-blender": "Mary Blender", "00c-mary-meshy": "Mary Meshy", "00d-nativity-deep": "Nativity deeper" };
  const MEDIA_17 = [...PROGRAMME, "00a-mary-today.mp4", "00b-mary-blender.mp4", "00c-mary-meshy.mp4", "00d-nativity-deep.mp4"];

  it("the log's order: the titled look is cleared at 05:00, then put back under 00e-…: it takes the hidden look's place, nothing added", () => {
    // 15 Dec, 15:40: the list on the Go (plan log).
    const d15 = plan([...MEDIA_17, "00-look.mp4"], emptyDoc(), { titles: { ...MARYS, "00-look": "Countdown deeper" } });
    expect(summary(d15).slice(0, 6)).toEqual(["2 Countdown deeper", "3 Mary today", "4 Mary Blender", "5 Mary Meshy", "6 Nativity deeper", "7 Temperatures"]);
    // 16 Dec, 05:00: the daily run clears the look (its title stays in names.json until a tool writes it).
    const d16 = plan(MEDIA_17, d15.doc, { now: later(14), titles: { ...MARYS, "00-look": "Countdown deeper" } });
    expect(summary(d16)).toContain("2 Countdown deeper (hidden)");
    // Put back as 00e-countdown-deeper with the same title.
    const back = plan([...MEDIA_17, "00e-countdown-deeper.mp4"], d16.doc, { now: later(15), titles: { ...MARYS, "00e-countdown-deeper": "Countdown deeper" } });
    expect(back.moved).toEqual([{ from: "file:00-look", to: "file:00e-countdown-deeper", id: 2, why: "same name" }]);
    expect(back.doc.next).toBe(d16.doc.next);
    expect(back.doc.views["file:00-look"]).toBeUndefined();
    expect(back.doc.views["file:00e-countdown-deeper"]).toMatchObject({ id: 2, listed: true, name: "Countdown deeper" });
    expect(summary(back).filter((l) => /Countdown deeper/.test(l))).toEqual(["2 Countdown deeper"]);
    expect(back.removed).toEqual([]);
  });

  it("the views file of 17 Dec, 08:39 (ids to 12, the hidden look named \"Countdown deeper 2\"): one entry, in the old place the phone shows", () => {
    const seen = (h: number) => later(h).toISOString();
    const real: ViewsDoc = {
      version: 1,
      next: 13,
      views: {
        "file:00-look": { id: 2, listed: true, seen: seen(-24), name: "Countdown deeper 2" },
        "file:00a-mary-today": { id: 3, listed: true, seen: seen(0), name: "Mary today" },
        "file:00b-mary-blender": { id: 4, listed: true, seen: seen(0), name: "Mary Blender" },
        "file:00c-mary-meshy": { id: 5, listed: true, seen: seen(0), name: "Mary Meshy" },
        "file:00d-nativity-deep": { id: 6, listed: true, seen: seen(0), name: "Nativity deeper" },
        "programme:temps": { id: 7, listed: true, seen: seen(0), name: "Temperatures" },
        "programme:rain": { id: 8, listed: true, seen: seen(-24), name: "Rain chance" },
        "programme:countdown": { id: 9, listed: true, seen: seen(0), name: "Countdown" },
        "programme:mountain": { id: 10, listed: true, seen: seen(0), name: "Village" },
        "programme:nativity": { id: 11, listed: true, seen: seen(0), name: "Nativity" },
        "file:00e-countdown-deeper": { id: 12, listed: true, seen: seen(0), name: "Countdown deeper" },
      },
    };
    expect(checkDoc(JSON.parse(JSON.stringify(real)))).toEqual(real);
    const noRain = MEDIA_17.filter((f) => !f.includes("-rain-"));
    const p = planInputs({ views: views([...noRain, "00e-countdown-deeper.mp4"], { ...MARYS, "00e-countdown-deeper": "Countdown deeper" }), playerKnown: true, doc: real, now: later(1) });
    expect(p.moved).toEqual([{ from: "file:00-look", to: "file:00e-countdown-deeper", id: 2, why: "same name" }]);
    expect(p.entries.filter((e) => e.shown).map((e) => `${e.id} ${e.name}`)).toEqual(["3 Mary today", "4 Mary Blender", "5 Mary Meshy", "6 Nativity deeper", "2 Countdown deeper", "7 Temperatures", "9 Countdown", "10 Village", "11 Nativity"]);
    // Its own later place stays, hidden, as a spare (no new layout); no new spare is made.
    expect(p.entries.filter((e) => !e.shown).map((e) => `${e.id} ${e.name}`)).toEqual(["8 Rain chance", "12 Spare 12"]);
    expect(JSON.stringify(p.doc)).not.toContain("Countdown deeper 2");
    expect(p.doc.next).toBe(13);
    expect(unknownShown(p)).toEqual([]);
    const again = planInputs({ views: views([...noRain, "00e-countdown-deeper.mp4"], { ...MARYS, "00e-countdown-deeper": "Countdown deeper" }), playerKnown: true, doc: p.doc, now: later(2) });
    expect(again.moved).toEqual([]);
    expect(again.entries).toEqual(p.entries);
  });

  it("spare places, when asked for: a view never seen takes one; a new spare replaces it; an older player adds none. None by default", () => {
    expect(SPARES).toBe(0);
    expect(plan([...PROGRAMME], emptyDoc()).entries.some((e) => e.key.startsWith("spare:"))).toBe(false);
    const first = plan([...PROGRAMME], emptyDoc(), { spares: 3 });
    expect(summary(first).filter((l) => /Spare/.test(l))).toEqual(["7 Spare 7 (hidden)", "8 Spare 8 (hidden)", "9 Spare 9 (hidden)"]);
    const look = plan([...PROGRAMME, "00e-snow-globe.mp4"], first.doc, { spares: 3, now: later(1) });
    expect(look.moved).toEqual([{ from: "spare:7", to: "file:00e-snow-globe", id: 7, why: "spare" }]);
    expect(summary(look).filter((l) => /Spare/.test(l))).toEqual(["8 Spare 8 (hidden)", "9 Spare 9 (hidden)", "10 Spare 10 (hidden)"]);
    expect(plan([...PROGRAMME], emptyDoc(), { spares: 3, playerKnown: false }).entries).toEqual([]);
    const tight = plan(["a.mp4", "b.mp4", "c.mp4"], first.doc, { spares: 3, max: 5, now: later(4) });
    expect(Object.keys(tight.doc.views).filter((k) => k.startsWith("spare:"))).toEqual([]);
  });
});

describe("places the phone shows (17 Dec 2026, 09:35: entries made after the first day never reached the phone)", () => {
  const LIVELY = { "00a-mary-today": "Village lively day", "00b-mary-blender": "Village lively night", "00c-mary-meshy": "Mary Meshy", "00d-nativity-deep": "Nativity deeper", "00e-countdown-deeper": "Countdown deeper" };
  const noRain = PROGRAMME.filter((f) => !f.includes("-rain-"));
  const MEDIA = [...noRain, "00a-mary-today.mp4", "00b-mary-blender.mp4", "00c-mary-meshy.mp4", "00d-nativity-deep.mp4", "00e-countdown-deeper.mp4"];
  /** The Go's file as the orchestrator found it at 09:35: places 2 to 11 from 15 Dec, 12 to 14 with stale " 2" names, 15 to 17 spares, no marks yet. */
  function goNow(): ViewsDoc {
    const seen = later(-2).toISOString();
    const r = (id: number, name: string) => ({ id, listed: true, seen, name });
    return {
      version: 1,
      next: 18,
      views: {
        "file:00e-countdown-deeper": r(2, "Countdown deeper"),
        "file:00a-mary-today": r(3, "Village lively day"),
        "file:00b-mary-blender": r(4, "Village lively night"),
        "file:00c-mary-meshy": r(5, "Mary Meshy"),
        "file:00d-nativity-deep": r(6, "Nativity deeper"),
        "programme:temps": r(7, "Temperatures"),
        "programme:rain": r(8, "Rain chance"),
        "programme:countdown": r(9, "Countdown"),
        "programme:mountain": r(10, "Village"),
        "programme:nativity": r(11, "Nativity"),
        "file:00-look": r(12, "Countdown deeper 2"),
        "file:00f-village-lively-day": r(13, "Village lively day 2"),
        "file:00g-village-lively-night": r(14, "Village lively night 2"),
        "spare:15": r(15, "Spare 15"),
        "spare:16": r(16, "Spare 16"),
        "spare:17": r(17, "Spare 17"),
      },
    };
  }
  const run = (names: string[], doc: ViewsDoc, titles: Record<string, string>, h: number) => planInputs({ views: views(names, titles), playerKnown: true, doc, now: later(h) });

  it("the Go's file now: places 2 to 11 marked once as the first day's; nothing moves; the stale \" 2\" names cleaned; nothing added", () => {
    const m = markFirstDay(goNow());
    expect(m.marked).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(m.doc.marks).toBe(1);
    expect(m.doc.views["file:00-look"]!.phone).toBeUndefined();
    expect(markFirstDay(m.doc).doc).toBe(m.doc);
    const p = run(MEDIA, goNow(), LIVELY, 0);
    expect(p.moved).toEqual([]);
    expect(p.entries.map((e) => `${e.id} ${e.name}${e.shown ? "" : " (hidden)"}`)).toEqual([
      "3 Village lively day",
      "4 Village lively night",
      "5 Mary Meshy",
      "6 Nativity deeper",
      "2 Countdown deeper",
      "7 Temperatures",
      "9 Countdown",
      "10 Village",
      "11 Nativity",
      "8 Rain chance (hidden)",
      "12 Look (hidden)",
      "13 Spare 13 (hidden)",
      "14 Spare 14 (hidden)",
      "15 Spare 15 (hidden)",
      "16 Spare 16 (hidden)",
      "17 Spare 17 (hidden)",
    ]);
    expect(JSON.stringify(p.doc)).not.toMatch(/ 2"/);
    expect(p.doc.next).toBe(18);
    expect(unknownShown(p)).toEqual([]);
  });

  it("a new test view takes a hidden test view's place the phone shows, oldest first, before any spare", () => {
    // Mary Meshy is set aside: her place (#5, from 15 Dec) is free. The countdown's fourth take comes.
    const p0 = run(MEDIA.filter((f) => !f.startsWith("00c")), goNow(), LIVELY, 0);
    const p = run([...MEDIA.filter((f) => !f.startsWith("00c")), "00h-countdown-4.mp4"], p0.doc, { ...LIVELY, "00h-countdown-4": "Countdown fourth" }, 1);
    expect(p.moved).toEqual([{ from: "file:00c-mary-meshy", to: "file:00h-countdown-4", id: 5, why: "known place" }]);
    expect(p.entries.find((e) => e.key === "file:00h-countdown-4")).toMatchObject({ id: 5, name: "Countdown fourth", shown: true });
    expect(unknownShown(p)).toEqual([]);
    expect(p.doc.next).toBe(18);
  });

  it("no place the phone shows is free: a spare, and a warning; when one frees, the view moves into it and its spare is left behind", () => {
    const p1 = run([...MEDIA, "00h-countdown-4.mp4"], goNow(), { ...LIVELY, "00h-countdown-4": "Countdown fourth" }, 0);
    expect(p1.moved).toEqual([{ from: "spare:15", to: "file:00h-countdown-4", id: 15, why: "spare" }]);
    expect(unknownShown(p1).map((e) => `${e.id} ${e.name}`)).toEqual(["15 Countdown fourth"]);
    // Nativity deeper is taken off: #6 (15 Dec) is free, the fourth take moves into it.
    const p2 = run([...MEDIA.filter((f) => !f.startsWith("00d")), "00h-countdown-4.mp4"], p1.doc, { ...LIVELY, "00h-countdown-4": "Countdown fourth" }, 1);
    expect(p2.moved).toEqual([{ from: "file:00d-nativity-deep", to: "file:00h-countdown-4", id: 6, why: "known place" }]);
    expect(p2.entries.find((e) => e.id === 15)).toMatchObject({ key: "spare:15", name: "Spare 15", shown: false });
    expect(unknownShown(p2)).toEqual([]);
  });

  it("programme views keep their places, shown or hidden; nobody takes them", () => {
    // Rain is hidden (#8, from 15 Dec); a new look comes while no test place is free.
    const p = run([...MEDIA, "00h-x.mp4"], goNow(), LIVELY, 0);
    expect(p.entries.find((e) => e.key === "programme:rain")).toMatchObject({ id: 8, shown: false });
    expect(p.entries.find((e) => e.key === "file:00h-x")!.id).toBe(15);
    // Rain comes back: its own place.
    const back = run([...PROGRAMME, "00a-mary-today.mp4", "00b-mary-blender.mp4", "00c-mary-meshy.mp4", "00d-nativity-deep.mp4", "00e-countdown-deeper.mp4"], p.doc, LIVELY, 24);
    expect(back.entries.find((e) => e.key === "programme:rain")).toMatchObject({ id: 8, shown: true });
  });

  it("a place Home has chosen is known from then on (the mark moves with the place)", () => {
    let doc = plan(["a.mp4", "b.mp4"], emptyDoc()).doc;
    const reg = new ViewRegistry({ file: null, doc });
    expect(reg.markChosen(3, later(1))).toBe(true);
    expect(reg.markChosen(3, later(2))).toBe(false);
    doc = reg.doc();
    expect(doc.views["file:b"]!.phone).toBe(later(1).toISOString());
    // a gone, c comes: c takes b's? no: b is shown; a's place (#2) is not known; c gets its own.
    const p = plan(["b.mp4", "c.mp4"], doc, { now: later(3) });
    expect(p.moved).toEqual([]);
    // b gone too: d takes b's known place (#3) before a's unknown one.
    const q = plan(["d.mp4"], p.doc, { now: later(4) });
    expect(q.moved).toEqual([{ from: "file:b", to: "file:d", id: 3, why: "known place" }]);
  });
});

describe("the views file", () => {
  let dir = "";
  afterEach(() => cleanupTmp(dir));

  it("written whole (temp file, then rename) only when it changes, mode 0600; read back the same", () => {
    dir = makeTmpDir();
    const file = path.join(dir, "go-frame-views.json");
    const r = ViewRegistry.load(file);
    expect(r.doc()).toEqual(emptyDoc());
    expect(fs.existsSync(file)).toBe(false);
    const p = plan([...PROGRAMME], r.doc());
    r.update(p.doc);
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    const mtime = fs.statSync(file).mtimeMs;
    r.update(p.doc);
    expect(fs.statSync(file).mtimeMs).toBe(mtime);
    expect(fs.readdirSync(dir)).toEqual(["go-frame-views.json"]);
    expect(ViewRegistry.load(file).doc()).toEqual(p.doc);
  });

  it("a damaged file: a new start, said in the log", () => {
    dir = makeTmpDir();
    const file = path.join(dir, "go-frame-views.json");
    const { logger, lines } = captureLogger();
    fs.writeFileSync(file, "{nope");
    expect(ViewRegistry.load(file, logger).doc()).toEqual(emptyDoc());
    expect(lines.join("\n")).toMatch(/could not be read/);
    fs.writeFileSync(file, JSON.stringify({ version: 1, next: 3, views: { a: { id: 5, listed: true, seen: "x", name: "A" } } }));
    expect(ViewRegistry.load(file, logger).doc()).toEqual(emptyDoc());
    expect(lines.join("\n")).toMatch(/not in its format/);
    expect(checkDoc({ version: 1, next: 4, views: { a: { id: 2, listed: true, seen: "x", name: "A" }, b: { id: 2, listed: false, seen: "x", name: "B" } } })).toBeNull();
  });
});

describe("DisplayOrder", () => {
  it("a TLV8 list of identifiers (type 1), separated by empty type 0 entries, as hap-nodejs decodes it", () => {
    const b = Buffer.from(displayOrder([1, 2, 300]), "base64");
    expect([...b]).toEqual([1, 1, 1, 0, 0, 1, 1, 2, 0, 0, 1, 2, 44, 1]);
    expect(decode(Buffer.from(displayOrder([1]), "base64"))[1]).toEqual(Buffer.from([1]));
  });
});
