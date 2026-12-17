/**
 * The by-hand tool (cli.ts) over a fake transport: the same code path as Home, printed. And the
 * three entry files load under plain node without starting anything (no publishing, no ssh).
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli } from "../../src/goFrame/cli.ts";
import { localBashTransport } from "../../src/goFrame/goLink.ts";
import type { Transport } from "../../src/goFrame/goLink.ts";
import { localShowFiles, scriptShowFiles } from "../../src/goFrame/showFiles.ts";
import { cleanupTmp, makeTmpDir } from "../helpers.ts";
import { fakeGo } from "./fakeGo.ts";
import { HAND_PUT, PROGRAMME, standInGo, standInPlayer } from "./standInPlayer.ts";

async function cli(args: string[], go = fakeGo({ file: "on", dpms: "On" })) {
  const out: string[] = [];
  const code = await runCli(args, { transport: go.transport, print: (l) => out.push(l) });
  return { code, out, go };
}

describe("cli.ts", () => {
  it("status: one line, exit 0", async () => {
    const { code, out, go } = await cli(["status"]);
    expect(code).toBe(0);
    expect(out).toEqual(["screen on; state file says on; player running"]);
    expect(go.calls.map((c) => c.kind)).toEqual(["status"]);
  });

  it("off, confirmed: the switch's line, then the state read right after; exit 0", async () => {
    const { code, out, go } = await cli(["off"]);
    expect(code).toBe(0);
    expect(out[0]).toMatch(/^screen off from the command line: confirmed \(dpms Off after about 0\.6 s\)$/);
    expect(out[1]).toBe("now: screen off (dpms Off); state file says off; player running");
    expect(out).toHaveLength(2);
    expect(go.calls.map((c) => c.kind)).toEqual(["write-off", "status"]);
  });

  it("off, not confirmed: says so, the file is back to on; exit 1", async () => {
    const { code, out, go } = await cli(["off"], fakeGo({ file: "on", dpms: "On", player: "stopped", follows: false }));
    expect(code).toBe(1);
    expect(out[0]).toMatch(/not confirmed \(dpms stayed On; the file was put back to on\)/);
    expect(out[1]).toBe("now: screen on; state file says on; player not running");
    expect(go.model.file).toBe("on");
  });

  it("the Go unreachable: exit 1", async () => {
    const status = await cli(["status"], fakeGo({ reachable: false }));
    expect(status.code).toBe(1);
    expect(status.out).toEqual([expect.stringMatching(/^fake Go: the Go did not answer \(exit 255: ssh: connect to host/)]);
    const on = await cli(["on"], fakeGo({ reachable: false }));
    expect(on.code).toBe(1);
    expect(on.out[0]).toMatch(/^screen on from the command line: the Go did not answer/);
  });

  it("wrong use: exit 2, nothing sent", async () => {
    for (const args of [[], ["reboot"], ["off", "on"], ["OFF"], ["status", "--now"], ["play"], ["play", " "], ["list", "all"], ["next", "2"]]) {
      const { code, out, go } = await cli(args);
      expect(code, args.join(" ")).toBe(2);
      expect(out).toEqual(["Use: node homekit/src/goFrame/cli.ts status | off | on | list | play <name> | all | next | previous | pause | resume"]);
      expect(go.calls).toEqual([]);
    }
  });

  it("bad settings: exit 2, before any ssh", async () => {
    const out: string[] = [];
    const code = await runCli(["status"], { env: { GO_FRAME_HOST: "-oProxyCommand=x" }, print: (l) => out.push(l) });
    expect(code).toBe(2);
    expect(out[0]).toMatch(/^settings: GO_FRAME_HOST/);
  });
});

describe("the entry files", () => {
  it("load under plain node without starting anything", () => {
    const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src/goFrame");
    const urls = ["main.ts", "cli.ts", "showCode.ts"].map((f) => pathToFileURL(path.join(dir, f)).href);
    const code = `const urls = ${JSON.stringify(urls)};
const out = [];
for (const u of urls) { const m = await import(u); out.push(Object.keys(m).sort().join(",")); }
process.stdout.write(JSON.stringify(out));`;
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8", timeout: 20_000, env: { ...process.env, GO_FRAME_HOST: "invalid..host" } });
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual(["logSecrets,run", "CLI_WAIT_MS,listLines,runCli", "showCode"]);
  });
});

describe("cli.ts, the player's commands (the scripts by bash against stand-in folders, as over ssh; and the Go's local files)", () => {
  let dir = "";
  let stop: () => void = () => {};
  beforeEach(() => {
    dir = makeTmpDir();
  });
  afterEach(() => {
    stop();
    cleanupTmp(dir);
  });

  function world(opts: { player?: boolean; way?: "scripts" | "local"; views?: unknown } = {}) {
    const files = [...PROGRAMME, ...HAND_PUT];
    const go = standInGo(dir, files, { "00c-mary-meshy": "Mary, Meshy" });
    const paths = { ...go.paths, views: path.join(dir, "go-frame-views.json") };
    if (opts.views !== undefined) fs.writeFileSync(paths.views, JSON.stringify(opts.views));
    const player = standInPlayer({ runDir: go.runDir, playlist: [...files].sort() });
    if (opts.player !== false) player.start();
    stop = () => player.stop();
    const calls: string[] = [];
    const bash = localBashTransport();
    const transport: Transport = { describe: "the stand-in Go", run: (script, o) => (calls.push(script.includes("GOFRAME-SHOW v1") ? "listing" : script.includes("VIEWS") ? "views" : "send"), bash.run(script, o)) };
    const showFiles = opts.way === "local" ? localShowFiles(paths) : scriptShowFiles({ transport, paths });
    const run = async (args: string[]) => {
      const out: string[] = [];
      const code = await runCli(args, { showFiles, print: (l) => out.push(l), waitMs: 2500 });
      return { code, out };
    };
    return { go, player, run, calls };
  }

  it("list: what plays, then the list as Home shows it, the view playing marked; one read", async () => {
    const { run, calls } = world();
    const { code, out } = await run(["list"]);
    expect(code).toBe(0);
    expect(out[0]).toBe("player: 00-look.mp4 playing all (the whole round)");
    expect(out[1]).toBe("  Play all");
    expect(out[2]).toMatch(/^\* Look +00-look\.mp4$/);
    expect(out).toContainEqual(expect.stringMatching(/^ {2}Mary Meshy +00c-mary-meshy\.mp4$/));
    expect(out).toContainEqual(expect.stringMatching(/^ {2}Temperatures +02-temps-in\.mp4 03-temps-stay\.mp4 04-temps-out\.mp4$/));
    expect(out).toHaveLength(14);
    expect(out.at(-2)).toMatch(/^not views: 01-projector-up\.mp4 \(the projector, not a view\), 11-projector-down\.mp4/);
    expect(out.at(-1)).toMatch(/^places: the helper's views file could not be read/);
    expect(calls).toEqual(["listing", "views"]);
  });

  it("list with the helper's views file: each view's place, and whether the phone is known to show it (both ways)", async () => {
    const seen = new Date().toISOString();
    const r = (id: number, name: string, phone?: string) => ({ id, listed: true, seen, name, ...(phone ? { phone } : {}) });
    // The Go's file before the first-day marks (they are made on reading, as the helper does), and
    // one place Home has chosen since; Look sits in a place made later (#12), never chosen.
    const views = {
      version: 1,
      next: 16,
      views: {
        "file:00-look": r(12, "Look"),
        "file:00a-mary-today": r(3, "Mary today"),
        "file:00b-mary-blender": r(4, "Mary blender"),
        "file:00c-mary-meshy": r(5, "Mary Meshy"),
        "file:00d-nativity-deep": r(6, "Nativity deep"),
        "programme:temps": r(7, "Temperatures"),
        "programme:rain": r(8, "Rain chance"),
        "programme:countdown": r(9, "Countdown"),
        "programme:mountain": r(10, "Village"),
        "programme:nativity": r(11, "Nativity"),
        "file:00x-old": r(2, "Old"),
        "spare:15": r(15, "Spare 15", "2026-12-17T14:00:00.000Z"),
      },
    };
    for (const way of ["scripts", "local"] as const) {
      const { run } = world({ views, way });
      const { code, out } = await run(["list"]);
      stop();
      expect(code, way).toBe(0);
      expect(out[1], way).toMatch(/^ {2}place +phone +name +files$/);
      expect(out[2], way).toMatch(/^ {2}#1 +yes +Play all$/);
      expect(out[3], way).toMatch(/^\* #12 +NOT SEEN +Look +00-look\.mp4$/);
      expect(out, way).toContainEqual(expect.stringMatching(/^ {2}#3 +yes +Mary today +00a-mary-today\.mp4$/));
      expect(out, way).toContainEqual(expect.stringMatching(/^ {2}#7 +yes +Temperatures /));
      expect(out.at(-1), way).toMatch(/^NOT SEEN: Home has never chosen this place and it was not made on 15 Dec; the owner's phone may not show it/);
    }
  });

  it("play <name>: by its name (any case), a file name or its stem; held; exit 0", async () => {
    const { run, player, calls } = world();
    expect(await run(["play", "village"])).toEqual({ code: 0, out: ['"Village": done (12-mountain-arrive.mp4 playing held)'] });
    expect(player.state).toMatchObject({ file: "12-mountain-arrive.mp4", mode: "held" });
    expect((await run(["play", "Rain", "chance"])).code).toBe(0);
    expect(player.state.file).toBe("05-rain-in.mp4");
    expect((await run(["play", "16-nativity-nativity-stay.mp4"])).code).toBe(0);
    expect(player.state.file).toBe("15-nativity-nativity-arrive.mp4");
    expect((await run(["play", "00c-mary-meshy"])).out).toEqual(['"Mary Meshy": done (00c-mary-meshy.mp4 playing held)']);
    expect(calls).toEqual(["listing", "send", "listing", "send", "listing", "send", "listing", "send"]);
  });

  it("next, previous, all, pause, resume", async () => {
    const { run, player } = world({ way: "local" });
    await run(["play", "Countdown"]);
    expect((await run(["next"])).out).toEqual(['"Village": done (12-mountain-arrive.mp4 playing held)']);
    expect((await run(["previous"])).code).toBe(0);
    expect(player.state.file).toBe("08-countdown-in.mp4");
    expect((await run(["all"])).out[0]).toMatch(/^Play all: done/);
    expect(player.state.mode).toBe("all");
    expect((await run(["pause"])).out[0]).toMatch(/^pause: done \(08-countdown-in\.mp4 paused all\)/);
    expect((await run(["resume"])).code).toBe(0);
    expect(player.state.state).toBe("playing");
  });

  it("an unknown name: exit 2 with the names; nothing sent", async () => {
    const { run, calls } = world();
    const r = await run(["play", "Snow globe"]);
    expect(r.code).toBe(2);
    expect(r.out[0]).toMatch(/^no view "Snow globe"\. The views: "Look", "Mary today", .*"Nativity"$/);
    expect(calls).toEqual(["listing"]);
  });

  it("an older player (no lkg-playing): list says so; commands are refused, nothing written; exit 1", async () => {
    const { run, go } = world({ player: false });
    const l = await run(["list"]);
    expect(l.code).toBe(0);
    expect(l.out[0]).toBe("player: no lkg-playing (an older player, or none running): Home lists Play all only");
    expect(l.out).toContain("  (the views above are hidden in Home until the player writes lkg-playing)");
    const r = await run(["play", "Village"]);
    expect(r.code).toBe(1);
    expect(r.out[0]).toMatch(/does not take commands/);
    expect(fs.existsSync(`${go.runDir}/lkg-play`)).toBe(false);
  });

  it("the player does not read it: said, taken back; exit 1", async () => {
    const { run, player, go } = world();
    player.reading(false);
    const r = await run(["all"]);
    expect(r).toEqual({ code: 1, out: ["Play all: the player did not read it within 2.5 s; taken back"] });
    expect(fs.existsSync(`${go.runDir}/lkg-play`)).toBe(false);
  });

  it("the Go unreachable: exit 1, said plainly", async () => {
    const out: string[] = [];
    const down: Transport = { describe: "ssh lkg@lkg.local", run: async () => ({ code: 255, stdout: "", stderr: "ssh: connect to host lkg.local port 22: Operation timed out\n", timedOut: false }) };
    const code = await runCli(["list"], { showFiles: scriptShowFiles({ transport: down }), print: (l) => out.push(l) });
    expect(code).toBe(1);
    expect(out).toEqual(["ssh lkg@lkg.local: the Go did not answer (exit 255: ssh: connect to host lkg.local port 22: Operation timed out)"]);
  });
});
