/**
 * The playlist as views: grouping, the lkg-play names, names Home can show, and the contract's lines.
 * Pure functions; the names are today's programme and the hand-put files of 15 Dec 2026.
 */
import { describe, expect, it } from "vitest";
import {
  buildList,
  commandLine,
  expectationOf,
  homeName,
  isHomeName,
  meets,
  parsePlaying,
  parseTitles,
  playlistOf,
  stepView,
  tidyName,
  uniqueNames,
  viewOfFile,
} from "../../src/goFrame/views.ts";
import { HAND_PUT, PROGRAMME } from "./standInPlayer.ts";

const sidecars = (names: string[]) => names.flatMap((n) => [n, `${n}.json`]);

describe("the playlist", () => {
  it("is media/'s media files in the menu's order (strcasecmp): no sidecars, no hidden files, pictures included", () => {
    const names = ["b.mp4", "A.mp4", ".part.mp4", "c.MP4", "notes.txt", "a.mp4.json", "00-pic.PNG", "x.mov", "y"];
    expect(playlistOf(names)).toEqual(["00-pic.PNG", "A.mp4", "b.mp4", "c.MP4", "x.mov"]);
  });

  it("today's programme with the hand-put looks: one view per view, the projector left out", () => {
    const list = buildList(sidecars([...PROGRAMME, ...HAND_PUT]).reverse());
    expect(list.views.map((v) => [v.key, v.name])).toEqual([
      ["file:00-look", "Look"],
      ["file:00a-mary-today", "Mary today"],
      ["file:00b-mary-blender", "Mary blender"],
      ["file:00c-mary-meshy", "Mary meshy"],
      ["file:00d-nativity-deep", "Nativity deep"],
      ["programme:temps", "Temperatures"],
      ["programme:rain", "Rain chance"],
      ["programme:countdown", "Countdown"],
      ["programme:mountain", "Village"],
      ["programme:nativity", "Nativity"],
    ]);
    expect(list.skipped).toEqual([
      { file: "01-projector-up.mp4", why: "the projector, not a view" },
      { file: "11-projector-down.mp4", why: "the projector, not a view" },
    ]);
    expect(list.playlist).toHaveLength(22);
  });

  it("each view's lkg-play names: arriving first, then its staying clip; a still is all three", () => {
    const list = buildList([...PROGRAMME, ...HAND_PUT]);
    const by = (k: string) => list.views.find((v) => v.key === k)!;
    expect(by("programme:temps")).toMatchObject({ files: ["02-temps-in.mp4", "03-temps-stay.mp4", "04-temps-out.mp4"], first: "02-temps-in.mp4", from: "03-temps-stay.mp4", to: "03-temps-stay.mp4" });
    expect(by("programme:mountain")).toMatchObject({ first: "12-mountain-arrive.mp4", from: "13-mountain-stay.mp4", to: "13-mountain-stay.mp4" });
    expect(by("programme:nativity")).toMatchObject({ first: "15-nativity-nativity-arrive.mp4", from: "16-nativity-nativity-stay.mp4", to: "16-nativity-nativity-stay.mp4" });
    expect(by("file:00a-mary-today")).toMatchObject({ files: ["00a-mary-today.mp4"], first: "00a-mary-today.mp4", from: "00a-mary-today.mp4", to: "00a-mary-today.mp4" });
  });

  it("the same view on another day keeps its key whatever its number (no rain: the countdown moves up)", () => {
    const noRain = ["01-projector-up.mp4", "02-temps-in.mp4", "03-temps-stay.mp4", "04-temps-out.mp4", "05-countdown-in.mp4", "06-countdown-stay.mp4", "07-countdown-out.mp4", "08-projector-down.mp4", "09-mountain-arrive.mp4", "10-mountain-stay.mp4", "11-mountain-leave.mp4"];
    expect(buildList(noRain).views.map((v) => v.key)).toEqual(["programme:temps", "programme:countdown", "programme:mountain"]);
  });

  it("titles from names.json for hand-put files; the programme keeps its fixed names; names made safe", () => {
    const titles = { "00c-mary-meshy": "Mary, Meshy", "00d-nativity-deep": "Nativity, deeper", "03-temps-stay": "Not this", "00-look": "  🎄  " };
    const list = buildList([...PROGRAMME, ...HAND_PUT], titles);
    const name = (k: string) => list.views.find((v) => v.key === k)!.name;
    expect(name("file:00c-mary-meshy")).toBe("Mary Meshy");
    expect(name("file:00d-nativity-deep")).toBe("Nativity deeper");
    expect(name("programme:temps")).toBe("Temperatures");
    // A title Home could not show at all: the tidied file name instead.
    expect(name("file:00-look")).toBe("Look");
  });

  it("a hand-made view of several clips is one view; other names are tidied; odd names are not listed", () => {
    const list = buildList(["00e-snow_globe-arrive.mp4", "00e-snow_globe-stay.mp4", "00e-snow_globe-leave.mp4", "07-wx72-today.mp4", "two words.mp4", "00f-it's.mp4"]);
    expect(list.views.map((v) => [v.key, v.name, v.first, v.from])).toEqual([
      ["file:00e-snow_globe", "Snow globe", "00e-snow_globe-arrive.mp4", "00e-snow_globe-stay.mp4"],
      ["programme:wx72-today", "Wx72 today", "07-wx72-today.mp4", "07-wx72-today.mp4"],
    ]);
    expect(list.skipped.map((s) => s.file)).toEqual(["00f-it's.mp4", "two words.mp4"]);
    expect(tidyName("00-look")).toBe("Look");
    expect(tidyName("00")).toBe("00");
  });

  it("names.json read leniently", () => {
    expect(parseTitles(null)).toEqual({ titles: {}, problem: null });
    expect(parseTitles('{"version":1,"titles":{"a":"A","b":3,"c":"  "}}')).toEqual({ titles: { a: "A" }, problem: null });
    expect(parseTitles("{").problem).toMatch(/not JSON/);
    expect(parseTitles('{"version":2,"titles":{}}').problem).toMatch(/version 1/);
    expect(parseTitles('{"version":1}').problem).toMatch(/no titles/);
  });
});

describe("names Home can show", () => {
  it("letters, digits, spaces and apostrophes; starting and ending with a letter or digit; at most 40", () => {
    expect(homeName("Countdown, deeper")).toBe("Countdown deeper");
    expect(homeName("Mary – Meshy (v2)!")).toBe("Mary Meshy v2");
    expect(homeName("Noël’s tree")).toBe("Noël's tree");
    expect(homeName("'quoted'")).toBe("quoted");
    expect(homeName("🎄")).toBeNull();
    expect(homeName("a".repeat(50))).toBe("a".repeat(40));
    expect(homeName("The nativity scene with the deeper stable and the hill")).toBe("The nativity scene with the deeper");
    expect(isHomeName("Rain chance")).toBe(true);
    expect(isHomeName("Rain-chance")).toBe(false);
  });

  it("no two alike (any case), never Play all, still Home names when cut", () => {
    expect(uniqueNames(["Mary", "mary", "MARY"], ["Play all"])).toEqual(["Mary", "mary 2", "MARY 3"]);
    expect(uniqueNames(["Play all"], ["Play all"])).toEqual(["Play all 2"]);
    const long = "b".repeat(40);
    const [a, b] = uniqueNames([long, long]);
    expect(a).toBe(long);
    expect(b).toBe(`${"b".repeat(38)} 2`);
    expect(isHomeName(b!)).toBe(true);
  });
});

describe("the contract's lines", () => {
  const list = buildList([...PROGRAMME, ...HAND_PUT]);
  const temps = list.views.find((v) => v.key === "programme:temps")!;

  it("lkg-playing: <file> playing|paused all|held; a path or a sidecar name gives the file", () => {
    expect(parsePlaying("03-temps-stay.mp4 playing all\n")).toEqual({ file: "03-temps-stay.mp4", state: "playing", mode: "all" });
    expect(parsePlaying("/home/lkg/data/media/03-temps-stay.mp4.json paused held")).toEqual({ file: "03-temps-stay.mp4", state: "paused", mode: "held" });
    for (const bad of [null, "", "x.mp4 playing", "x.mp4 stopped all", "x.mp4 playing both"]) expect(parsePlaying(bad)).toBeNull();
  });

  it("lkg-play: play <first> <from> <to>, all, pause, resume", () => {
    expect(commandLine({ kind: "play", view: temps })).toBe("play 02-temps-in.mp4 03-temps-stay.mp4 03-temps-stay.mp4");
    expect(commandLine({ kind: "all" })).toBe("all");
    expect(commandLine({ kind: "pause" })).toBe("pause");
    expect(() => commandLine({ kind: "play", view: { ...temps, first: "a b.mp4" } })).toThrow();
  });

  it("what lkg-playing must say afterwards", () => {
    const e = expectationOf({ kind: "play", view: temps }, list.playlist);
    expect(e).toEqual({ files: ["02-temps-in.mp4", "03-temps-stay.mp4"], mode: "held" });
    expect(meets({ file: "02-temps-in.mp4", state: "playing", mode: "held" }, e)).toBe(true);
    expect(meets({ file: "02-temps-in.mp4", state: "playing", mode: "all" }, e)).toBe(false);
    expect(meets({ file: "04-temps-out.mp4", state: "playing", mode: "held" }, e)).toBe(false);
    expect(meets({ file: "x", state: "playing", mode: "all" }, expectationOf({ kind: "all" }, list.playlist))).toBe(true);
    expect(meets({ file: "x", state: "paused", mode: "all" }, expectationOf({ kind: "pause" }, list.playlist))).toBe(true);
    expect(meets(null, {})).toBe(false);
  });
});

describe("where the show is", () => {
  const list = buildList([...PROGRAMME, ...HAND_PUT]);
  const key = (v: { key: string } | null) => v?.key ?? null;

  it("a file's view; the projector counts as the view after it; round the end", () => {
    expect(key(viewOfFile(list, "04-temps-out.mp4"))).toBe("programme:temps");
    expect(key(viewOfFile(list, "01-projector-up.mp4"))).toBe("programme:temps");
    expect(key(viewOfFile(list, "11-projector-down.mp4"))).toBe("programme:mountain");
    expect(viewOfFile(list, "99-gone.mp4")).toBeNull();
    const noLooks = buildList(["01-projector-up.mp4", "02-temps-in.mp4", "03-projector-down.mp4"]);
    expect(key(viewOfFile(noLooks, "03-projector-down.mp4"))).toBe("programme:temps");
  });

  it("next and previous view, round the end", () => {
    const nativity = list.views.at(-1)!;
    expect(key(stepView(list, nativity, 1))).toBe("file:00-look");
    expect(key(stepView(list, list.views[0]!, -1))).toBe("programme:nativity");
    expect(key(stepView(list, null, 1))).toBe("file:00-look");
    expect(stepView(buildList([]), null, 1)).toBeNull();
  });
});
