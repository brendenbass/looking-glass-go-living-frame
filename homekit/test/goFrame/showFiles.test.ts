/**
 * The player's files, both ways: plain file calls (the helper on the Go) and the fixed scripts
 * (ssh from the Mac), the scripts run here by bash against the same stand-in folders, with a
 * stand-in player that obeys the contract. Both must give the same answers.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localBashTransport } from "../../src/goFrame/goLink.ts";
import { checkLine, listingScript, localShowFiles, parseListing, parseSend, scriptShowFiles, sendScript } from "../../src/goFrame/showFiles.ts";
import type { ShowFiles } from "../../src/goFrame/showFiles.ts";
import { buildList, commandLine, expectationOf } from "../../src/goFrame/views.ts";
import { cleanupTmp, makeTmpDir } from "../helpers.ts";
import { HAND_PUT, PROGRAMME, standInGo, standInPlayer } from "./standInPlayer.ts";

const WAYS: [string, (paths: { runDir: string; media: string; names: string }) => ShowFiles][] = [
  ["local", (paths) => localShowFiles(paths)],
  ["scripts", (paths) => scriptShowFiles({ transport: localBashTransport(), paths })],
];

let dir = "";
beforeEach(() => {
  dir = makeTmpDir();
});
afterEach(() => cleanupTmp(dir));

describe.each(WAYS)("the player's files (%s)", (_way, make) => {
  it("the listing: media/'s visible files, names.json, lkg-playing", async () => {
    const go = standInGo(dir, [...PROGRAMME, ...HAND_PUT], { "00c-mary-meshy": "Mary, Meshy" });
    fs.writeFileSync(path.join(go.media, ".00z-hidden.mp4"), "x");
    fs.mkdirSync(path.join(go.media, "USB"));
    fs.writeFileSync(path.join(go.runDir, "lkg-playing"), "03-temps-stay.mp4 playing all\n");
    const files = make(go.paths);
    const l = await files.listing();
    expect(l.names!.sort()).toEqual([...PROGRAMME, ...HAND_PUT].flatMap((n) => [n, `${n}.json`]).sort());
    expect(JSON.parse(l.titles!)).toEqual({ version: 1, titles: { "00c-mary-meshy": "Mary, Meshy" } });
    expect(l.playing).toBe("03-temps-stay.mp4 playing all\n");
    expect(await files.playing()).toBe("03-temps-stay.mp4 playing all\n");
  });

  it("nothing there: no media/ (the data partition away), no titles, no lkg-playing", async () => {
    const go = standInGo(dir, []);
    fs.rmSync(go.media, { recursive: true });
    const l = await make(go.paths).listing();
    expect(l).toEqual({ names: null, titles: null, playing: null });
  });

  it("odd file names are listed as they are and never run", async () => {
    const go = standInGo(dir, []);
    for (const n of ["a b.mp4", "$(touch pwned).mp4", "x'y.mp4", "`id`.mp4"]) fs.writeFileSync(path.join(go.media, n), "x");
    const l = await make(go.paths).listing();
    expect(l.names!.sort()).toEqual(["$(touch pwned).mp4", "`id`.mp4", "a b.mp4", "x'y.mp4"]);
    expect(fs.existsSync(path.join(dir, "pwned"))).toBe(false);
    expect(buildList(l.names!).views).toEqual([]);
  });

  it("a command the player does: lkg-play written, read and removed; done once lkg-playing shows it", async () => {
    const go = standInGo(dir, [...PROGRAMME]);
    const list = buildList([...PROGRAMME]);
    const player = standInPlayer({ runDir: go.runDir, playlist: list.playlist });
    player.start();
    try {
      const files = make(go.paths);
      const village = list.views.find((v) => v.key === "programme:mountain")!;
      const c = { kind: "play" as const, view: village };
      const t = Date.now();
      const r = await files.send(commandLine(c), expectationOf(c, list.playlist), { waitMs: 2500 });
      expect(r.outcome).toBe("done");
      expect(Date.now() - t).toBeLessThan(2000);
      expect(r.playing).toBe("12-mountain-arrive.mp4 playing held\n");
      expect(player.seen).toEqual(["play 12-mountain-arrive.mp4 13-mountain-stay.mp4 13-mountain-stay.mp4"]);
      expect(fs.existsSync(path.join(go.runDir, "lkg-play"))).toBe(false);
      expect(fs.readdirSync(go.runDir).filter((n) => n.startsWith("."))).toEqual([]);
      // It stays on the view: arrive, then the staying clip again and again.
      player.advance();
      player.advance();
      expect(player.state.file).toBe("13-mountain-stay.mp4");
      const all = await files.send("all", expectationOf({ kind: "all" }, list.playlist), { waitMs: 2500 });
      expect(all.outcome).toBe("done");
      player.advance();
      expect(player.state.file).toBe("14-mountain-leave.mp4");
      expect((await files.send("pause", { state: "paused" }, { waitMs: 2500 })).outcome).toBe("done");
      expect((await files.send("resume", { state: "playing" }, { waitMs: 2500 })).outcome).toBe("done");
    } finally {
      player.stop();
    }
  });

  it("no player reads it: taken back at the end, so a player started later does not act on it", async () => {
    const go = standInGo(dir, [...PROGRAMME]);
    const r = await make(go.paths).send("all", { mode: "all" }, { waitMs: 300 });
    expect(r).toEqual({ outcome: "not-read", playing: null });
    expect(fs.existsSync(path.join(go.runDir, "lkg-play"))).toBe(false);
  });

  it("the player reads it but does not do it (a name it does not know): not-taken", async () => {
    const go = standInGo(dir, [...PROGRAMME]);
    const player = standInPlayer({ runDir: go.runDir, playlist: [...PROGRAMME] });
    player.start();
    try {
      const r = await make(go.paths).send("play 99-gone.mp4 99-gone.mp4 99-gone.mp4", { files: ["99-gone.mp4"], mode: "held" }, { waitMs: 400 });
      expect(r.outcome).toBe("not-taken");
      expect(r.playing).toBe("01-projector-up.mp4 playing all\n");
      expect(player.log).toEqual(["ignored: play 99-gone.mp4 99-gone.mp4 99-gone.mp4"]);
    } finally {
      player.stop();
    }
  });

  it("a newer command replaces one not yet read: superseded", async () => {
    const go = standInGo(dir, [...PROGRAMME]);
    const files = make(go.paths);
    const first = files.send("pause", { state: "paused" }, { waitMs: 1500 });
    await new Promise((r) => setTimeout(r, 250));
    fs.writeFileSync(path.join(go.runDir, "lkg-play"), "resume\n");
    expect((await first).outcome).toBe("superseded");
    expect(fs.readFileSync(path.join(go.runDir, "lkg-play"), "utf8")).toBe("resume\n");
  });

  it("no run folder (no user session): nothing written", async () => {
    const go = standInGo(dir, [...PROGRAMME]);
    fs.rmSync(go.runDir, { recursive: true });
    const r = await make(go.paths).send("all", { mode: "all" }, { waitMs: 200 });
    expect(r).toEqual({ outcome: "refused", playing: null, why: "no-runtime-dir" });
  });
});

describe("the scripts themselves", () => {
  it("valid bash, one { … } group, the HUP trap; only our own lines and plain names get in", () => {
    const scripts = [listingScript(), sendScript("play 02-temps-in.mp4 03-temps-stay.mp4 03-temps-stay.mp4", { files: ["02-temps-in.mp4", "03-temps-stay.mp4"], mode: "held" }, 25), sendScript("pause", { state: "paused" }, 25)];
    for (const s of scripts) {
      execFileSync("/bin/bash", ["-n"], { input: s });
      expect(s.trimStart().startsWith("{")).toBe(true);
      expect(s.trimEnd().endsWith("}")).toBe(true);
      expect(s).toMatch(/trap '' HUP PIPE/);
      expect(s).not.toMatch(/sudo|rm -rf/);
    }
    for (const bad of ["play a;b c d", "play $(x) a b", "reboot", "all a b", "play a b", "pause now"]) expect(() => checkLine(bad), bad).toThrow();
    expect(() => sendScript("all", { files: ["a'b.mp4"] }, 5)).toThrow();
    expect(() => listingScript({ runDir: "/run/x y", media: "/m", names: "/n" })).toThrow();
  });

  it("answers in any other shape are refused", () => {
    expect(() => parseListing("hello")).toThrow();
    expect(() => parseListing("GOFRAME-SHOW v1\nMEDIA ok\nFILE a\nGOFRAME-SHOW-END\n")).toThrow(/incomplete/);
    expect(() => parseListing("GOFRAME-SHOW v1\nMEDIA ok\nTITLES $(x)\nPLAYING -\nGOFRAME-SHOW-END\n")).toThrow();
    expect(parseListing("motd\nGOFRAME-SHOW v1\nMEDIA missing\nTITLES -\nPLAYING -\nGOFRAME-SHOW-END\n")).toEqual({ names: null, titles: null, playing: null });
    expect(() => parseSend({ code: 0, stdout: "SEND-RESULT maybe\nPLAYING -\n" })).toThrow();
    expect(() => parseSend({ code: 0, stdout: "SEND-RESULT done\n" })).toThrow();
    expect(parseSend({ code: 4, stdout: "SEND-FAIL could-not-write\n" })).toEqual({ outcome: "refused", playing: null, why: "could-not-write" });
  });
});
