/**
 * The player monitor: the tick, the list following media/, which player it is (new, older, one that
 * does not answer), and commands with their outcomes, on stand-in folders and a stand-in player.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PlayerMonitor } from "../../src/goFrame/player.ts";
import type { PlayerTiming, PlayerView } from "../../src/goFrame/player.ts";
import { localShowFiles } from "../../src/goFrame/showFiles.ts";
import { captureLogger, cleanupTmp, makeTmpDir, waitFor } from "../helpers.ts";
import { HAND_PUT, PROGRAMME, standInGo, standInPlayer } from "./standInPlayer.ts";

const FAST: PlayerTiming = { tickMs: 20, listMs: 200, oldAfterMs: 300 };

let dir = "";
let stops: (() => void)[] = [];
beforeEach(() => {
  dir = makeTmpDir();
  stops = [];
});
afterEach(() => {
  for (const s of stops) s();
  cleanupTmp(dir);
});

function setup(files: string[], opts: { player?: boolean; titles?: Record<string, string>; timing?: PlayerTiming } = {}) {
  const go = standInGo(dir, files, opts.titles);
  const { logger, lines } = captureLogger();
  const changes: { view: PlayerView; what: { list: boolean; kind: boolean; playing: boolean } }[] = [];
  const monitor = new PlayerMonitor({ files: localShowFiles(go.paths), logger, timing: opts.timing ?? FAST, onChange: (view, what) => changes.push({ view, what }) });
  const playlist = files.filter((f) => !f.startsWith(".")).sort();
  const player = standInPlayer({ runDir: go.runDir, playlist });
  if (opts.player !== false) player.start();
  stops.push(() => player.stop(), () => monitor.stop());
  return { go, monitor, player, lines, changes };
}

describe("what the monitor knows", () => {
  it("reads the list and the player; the tick follows the show from view to view", async () => {
    const { monitor, player, changes } = setup([...PROGRAMME]);
    await monitor.refresh();
    expect(monitor.view().kind).toBe("new");
    expect(monitor.view().list.views.map((v) => v.name)).toEqual(["Temperatures", "Rain chance", "Countdown", "Village", "Nativity"]);
    // The projector rising counts as the temperatures, the view after it.
    expect(monitor.current()?.name).toBe("Temperatures");
    monitor.start();
    for (let i = 0; i < 4; i++) player.advance();
    await waitFor(() => monitor.current()?.name === "Rain chance");
    expect(changes.some((c) => c.what.playing)).toBe(true);
  });

  it("an older player (no lkg-playing): kind old; when lkg-playing comes, new", async () => {
    const { monitor, player, lines } = setup([...PROGRAMME], { player: false });
    await monitor.refresh();
    expect(monitor.view().kind).toBe("old");
    expect(monitor.current()).toBeNull();
    expect(lines.join("\n")).toMatch(/no lkg-playing .*Play all only/);
    monitor.start();
    player.start();
    await waitFor(() => monitor.view().kind === "new");
  });

  it("lkg-playing gone for a moment (a restart of the menu) is still the new player; gone for good, old", async () => {
    const { go, monitor } = setup([...PROGRAMME]);
    monitor.start();
    await waitFor(() => monitor.view().kind === "new");
    fs.rmSync(path.join(go.runDir, "lkg-playing"));
    await new Promise((r) => setTimeout(r, 120));
    expect(monitor.view().kind).toBe("new");
    // (the stand-in player does not write it again on its own)
    await waitFor(() => monitor.view().kind === "old", 2000);
  });

  it("media/ changes: the list follows within the list time; a file the list does not know is looked for at once", async () => {
    const { go, monitor, player } = setup([...PROGRAMME], { timing: { tickMs: 20, listMs: 60_000, oldAfterMs: 300 } });
    monitor.start();
    await waitFor(() => monitor.view().listed);
    fs.writeFileSync(path.join(go.media, "00-look.mp4"), "x");
    await new Promise((r) => setTimeout(r, 100));
    expect(monitor.view().list.views.map((v) => v.key)).not.toContain("file:00-look");
    // The menu restarts with the look in front: the player names a file the list does not know.
    player.restart(["00-look.mp4", ...PROGRAMME]);
    await waitFor(() => monitor.view().list.views[0]?.key === "file:00-look");
    expect(monitor.current()?.key).toBe("file:00-look");
  });

  it("names.json read when it changes; media/ away: the list stays as it was", async () => {
    const { go, monitor, lines } = setup([...PROGRAMME, "00a-mary-today.mp4"]);
    await monitor.refresh();
    expect(monitor.view().list.views[0]!.name).toBe("Mary today");
    fs.writeFileSync(go.names, JSON.stringify({ version: 1, titles: { "00a-mary-today": "Mary, today" } }));
    await monitor.refresh();
    expect(monitor.view().list.views[0]!.name).toBe("Mary today");
    fs.writeFileSync(go.names, JSON.stringify({ version: 1, titles: { "00a-mary-today": "Mary as she is" } }));
    await monitor.refresh();
    expect(monitor.view().list.views[0]!.name).toBe("Mary as she is");
    fs.renameSync(go.media, `${go.media}.away`);
    await monitor.refresh();
    expect(monitor.view().list.views).toHaveLength(6);
    expect(lines.join("\n")).toMatch(/media\/ cannot be read/);
    fs.renameSync(`${go.media}.away`, go.media);
    await monitor.refresh();
    expect(lines.join("\n")).toMatch(/media\/ can be read again/);
  });
});

describe("commands", () => {
  it("a view: played and held; then next and previous from it; Play all; pause and resume", async () => {
    const { monitor, player, lines } = setup([...PROGRAMME, ...HAND_PUT]);
    await monitor.refresh();
    const village = monitor.view().list.views.find((v) => v.name === "Village")!;
    const r = await monitor.command({ kind: "play", view: village }, { waitMs: 2500, from: "a test" });
    expect(r.outcome).toBe("done");
    expect(player.state).toMatchObject({ file: "12-mountain-arrive.mp4", mode: "held" });
    expect(monitor.current()?.name).toBe("Village");
    expect(monitor.step(1)?.name).toBe("Nativity");
    expect(monitor.step(-1)?.name).toBe("Countdown");
    expect((await monitor.command({ kind: "all" }, { waitMs: 2500, from: "a test" })).outcome).toBe("done");
    expect(player.state.mode).toBe("all");
    expect(monitor.paused()).toBe(false);
    expect((await monitor.command({ kind: "pause" }, { waitMs: 2500, from: "a test" })).outcome).toBe("done");
    expect(monitor.paused()).toBe(true);
    expect((await monitor.command({ kind: "resume" }, { waitMs: 2500, from: "a test" })).outcome).toBe("done");
    expect(lines.join("\n")).toMatch(/view "Village" from a test: done \(12-mountain-arrive\.mp4 playing held\)/);
  });

  it("while a command waits, current() is its view, so quick presses step on from it", async () => {
    const { monitor, player } = setup([...PROGRAMME]);
    await monitor.refresh();
    player.reading(false);
    const temps = monitor.view().list.views[0]!;
    const pending = monitor.command({ kind: "play", view: monitor.step(1)! }, { waitMs: 400, from: "a test" });
    expect(monitor.current()?.name).toBe("Rain chance");
    expect(monitor.step(1)?.name).toBe("Countdown");
    expect(temps.name).toBe("Temperatures");
    expect((await pending).outcome).toBe("not-read");
  });

  it("a command left unread: the player counts as old until lkg-playing changes; nothing is sent meanwhile", async () => {
    const { monitor, player, lines } = setup([...PROGRAMME]);
    await monitor.refresh();
    player.reading(false);
    const r = await monitor.command({ kind: "all" }, { waitMs: 300, from: "a test" });
    expect(r.outcome).toBe("not-read");
    expect(monitor.view().kind).toBe("old");
    expect(lines.join("\n")).toMatch(/did not read a command/);
    const again = await monitor.command({ kind: "pause" }, { waitMs: 300, from: "a test" });
    expect(again.outcome).toBe("old-player");
    player.reading(true);
    player.advance();
    await monitor.refresh();
    expect(monitor.view().kind).toBe("new");
  });

  it("an older player: nothing is written", async () => {
    const { go, monitor } = setup([...PROGRAMME], { player: false });
    await monitor.refresh();
    const r = await monitor.command({ kind: "all" }, { waitMs: 300, from: "a test" });
    expect(r.outcome).toBe("old-player");
    expect(fs.existsSync(path.join(go.runDir, "lkg-play"))).toBe(false);
  });
});
