/**
 * The helper on the Go itself: the local link (the same scripts, run by bash here against stand-in
 * files), its settings, the announcer choice, and show-code's words for the Go. Nothing here reaches the Go or the network; the Mac's defaults are checked to
 * be exactly what they were.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SettingsError } from "../../src/config.ts";
import { GoFrameAccessory } from "../../src/goFrame/accessory.ts";
import { runCli } from "../../src/goFrame/cli.ts";
import { GO_PATHS, GoLink, STATE_FILE_NAME } from "../../src/goFrame/goLink.ts";
import { LOCAL_BASH, describeLink, localPaths, localTransport, makeGoLink } from "../../src/goFrame/localLink.ts";
import { showCodeLines } from "../../src/goFrame/pairing.ts";
import type { PairingInfo } from "../../src/goFrame/pairing.ts";
import { ScreenMonitor } from "../../src/goFrame/screen.ts";
import { GO_FRAME_LOCAL_DEFAULTS, GO_FRAME_TIMING, loadGoFrameRunSettings, loadGoFrameSettings, viewsFileFor } from "../../src/goFrame/settings.ts";
import { TEST_IDENTITY, cleanupTmp, makeTmpDir } from "../helpers.ts";

const GO = { host: "lkg.local", user: "lkg", key: "/Users/someone/.ssh/living_frame_go" };

describe("run settings", () => {
  it("defaults are the Mac's: ssh, ciao, strict file modes, the Go's own paths, the Mac's log", () => {
    expect(loadGoFrameRunSettings({})).toEqual({
      link: "ssh",
      local: { runDir: "/run/user/1000", dpms: "/sys/class/drm/card0-HDMI-A-1/dpms" },
      show: { media: "/home/lkg/data/media", names: "/home/lkg/data/held/names.json" },
      advertiser: "ciao",
      logFile: null,
      viewsFile: null,
    });
    expect(GO_FRAME_LOCAL_DEFAULTS).toEqual({ runDir: GO_PATHS.runDir, dpms: GO_PATHS.dpms });
    // Blank values are the defaults too.
    expect(loadGoFrameRunSettings({ GO_FRAME_LINK: " ", GO_FRAME_ADVERTISER: "", GO_FRAME_RUN_DIR: "", GO_FRAME_DPMS: " ", GO_FRAME_MEDIA_DIR: "", GO_FRAME_NAMES_FILE: " ", GO_FRAME_VIEWS_FILE: "" })).toEqual(loadGoFrameRunSettings({}));
  });

  it("the Go's settings: local link, avahi or ciao, best-effort modes, its own paths and log", () => {
    const s = loadGoFrameRunSettings({
      GO_FRAME_LINK: "local",
      GO_FRAME_ADVERTISER: "avahi",
      GO_FRAME_RUN_DIR: "/tmp/stand-in/run",
      GO_FRAME_DPMS: "/tmp/stand-in/dpms",
      GO_FRAME_LOG_FILE: "/home/lkg/data/go-frame-home/helper.log",
      GO_FRAME_MEDIA_DIR: "/tmp/stand-in/media",
      GO_FRAME_NAMES_FILE: "/tmp/stand-in/names.json",
      GO_FRAME_VIEWS_FILE: "/tmp/stand-in/views.json",
    });
    expect(s).toEqual({
      link: "local",
      local: { runDir: "/tmp/stand-in/run", dpms: "/tmp/stand-in/dpms" },
      show: { media: "/tmp/stand-in/media", names: "/tmp/stand-in/names.json" },
      advertiser: "avahi",
      logFile: "/home/lkg/data/go-frame-home/helper.log",
      viewsFile: "/tmp/stand-in/views.json",
    });
  });

  it("the views file: beside the pairing folder (the helper's own home), never inside it", () => {
    const installed = "/var/lib/lkg/config/go-frame-home/pairing";
    expect(viewsFileFor(loadGoFrameRunSettings({}), installed)).toBe("/var/lib/lkg/config/go-frame-home/go-frame-views.json");
    expect(viewsFileFor(loadGoFrameRunSettings({}), "/Users/someone/Library/Application Support/living-frame/go-frame-home")).toBe("/Users/someone/Library/Application Support/living-frame/go-frame-views.json");
    expect(() => viewsFileFor(loadGoFrameRunSettings({ GO_FRAME_VIEWS_FILE: `${installed}/views.json` }), installed)).toThrow(SettingsError);
    for (const bad of [{ GO_FRAME_VIEWS_FILE: "views.json" }, { GO_FRAME_MEDIA_DIR: "/home/lkg/data/media dir" }, { GO_FRAME_NAMES_FILE: "/x;y" }]) expect(() => loadGoFrameRunSettings(bad), JSON.stringify(bad)).toThrow(SettingsError);
  });

  it("the Go's name and pairing folder go through the existing settings", () => {
    const s = loadGoFrameSettings({ GO_FRAME_NAME: "Go Frame Direct", GO_FRAME_PERSIST_DIR: "/home/lkg/data/go-frame-home/pairing" }, "/home/lkg");
    expect(s).toMatchObject({ name: "Go Frame Direct", persistDir: "/home/lkg/data/go-frame-home/pairing", hapPort: 51827 });
  });

  it("refuses anything else", () => {
    const bad: Record<string, string>[] = [
      { GO_FRAME_LINK: "telnet" },
      { GO_FRAME_LINK: "LOCAL" },
      { GO_FRAME_ADVERTISER: "bonjour-hap" },
      { GO_FRAME_ADVERTISER: "resolved" },
      { GO_FRAME_RUN_DIR: "run/user/1000" },
      { GO_FRAME_RUN_DIR: "/run/user/$(id -u)" },
      { GO_FRAME_DPMS: "/sys/class/drm/card 0/dpms" },
      { GO_FRAME_DPMS: "/sys/x;rm -rf ~" },
      { GO_FRAME_LOG_FILE: "helper.log" },
      { GO_FRAME_LOG_FILE: "/tmp/a\nb" },
    ];
    for (const env of bad) expect(() => loadGoFrameRunSettings(env), JSON.stringify(env)).toThrow(SettingsError);
  });
});

describe("choosing the link", () => {
  it("ssh by default: the same link the Mac's helper has always made", () => {
    const run = loadGoFrameRunSettings({});
    const link = makeGoLink(run, GO);
    expect(link).toBeInstanceOf(GoLink);
    expect(link.describe).toBe("ssh lkg@lkg.local");
    expect(describeLink(run, GO)).toBe("the Go: ssh lkg@lkg.local with key /Users/someone/.ssh/living_frame_go");
  });

  it("local: bash here, the Go's paths unless moved", () => {
    const run = loadGoFrameRunSettings({ GO_FRAME_LINK: "local" });
    expect(makeGoLink(run, GO).describe).toBe("this Go (local)");
    expect(localPaths(run)).toEqual(GO_PATHS);
    expect(describeLink(run, GO)).toBe("the Go: this machine (local), state file /run/user/1000/lkg-screen, display /sys/class/drm/card0-HDMI-A-1/dpms");
    expect(LOCAL_BASH).toBe("/bin/bash");
    const moved = loadGoFrameRunSettings({ GO_FRAME_LINK: "local", GO_FRAME_RUN_DIR: "/tmp/r", GO_FRAME_DPMS: "/tmp/d" });
    expect(localPaths(moved)).toEqual({ runDir: "/tmp/r", dpms: "/tmp/d", tries: GO_PATHS.tries });
  });
});

describe("the local link against stand-in files", () => {
  let tmp: string;
  let runDir: string;
  let dpms: string;
  let player: ReturnType<typeof setInterval> | null = null;
  let env: Record<string, string>;
  beforeEach(() => {
    tmp = makeTmpDir();
    runDir = path.join(tmp, "run");
    dpms = path.join(tmp, "dpms");
    fs.mkdirSync(runDir);
    env = { GO_FRAME_LINK: "local", GO_FRAME_RUN_DIR: runDir, GO_FRAME_DPMS: dpms };
  });
  afterEach(() => {
    if (player) clearInterval(player);
    player = null;
    cleanupTmp(tmp);
  });
  const stateFile = () => path.join(runDir, STATE_FILE_NAME);
  /** A stand-in for the player: dpms follows the file's first word after a short delay. */
  const startPlayer = () => {
    player = setInterval(() => {
      let word = "";
      try {
        word = fs.readFileSync(stateFile(), "utf8").trim().split(/\s+/)[0] ?? "";
      } catch {
        // missing: on
      }
      const want = word === "off" ? "Off" : "On";
      setTimeout(() => fs.writeFileSync(dpms, `${want}\n`), 100);
    }, 50);
  };

  it("reads the display's real state, the file and the player", async () => {
    const link = makeGoLink(loadGoFrameRunSettings(env), GO);
    fs.writeFileSync(dpms, "On\n");
    expect(await link.status()).toEqual({ file: "missing", dpms: "On", player: "stopped" });
    fs.writeFileSync(dpms, "Off\n");
    fs.writeFileSync(stateFile(), "off\n");
    expect(await link.status()).toEqual({ file: "off", dpms: "Off", player: "stopped" });
    fs.rmSync(dpms);
    expect((await link.status()).dpms).toBe("unknown");
  });

  it("switches off and on safely, through the same monitor Home uses", async () => {
    fs.writeFileSync(dpms, "On\n");
    startPlayer();
    const monitor = new ScreenMonitor({ link: makeGoLink(loadGoFrameRunSettings(env), GO), pollMs: GO_FRAME_TIMING.pollMs });
    await monitor.setScreen(false, "test");
    expect(fs.readFileSync(stateFile(), "utf8")).toBe("off\n");
    await monitor.setScreen(true, "test");
    expect(fs.readFileSync(stateFile(), "utf8")).toBe("on\n");
    // No temp file is left beside the state file.
    expect(fs.readdirSync(runDir)).toEqual([STATE_FILE_NAME]);
  });

  it("a switch the display does not follow puts on back and is not confirmed", async () => {
    fs.writeFileSync(dpms, "On\n");
    const link = new GoLink({ transport: localTransport(), timing: GO_FRAME_TIMING, paths: { runDir, dpms, tries: 2 } });
    expect(await link.write("off")).toEqual({ kind: "not-confirmed", target: "off", dpms: "On", reverted: true });
    expect(fs.readFileSync(stateFile(), "utf8")).toBe("on\n");
  });

  it("the command line reads the same way on the Go", async () => {
    fs.writeFileSync(dpms, "On\n");
    fs.writeFileSync(stateFile(), "on\n");
    const out: string[] = [];
    expect(await runCli(["status"], { env, print: (l) => out.push(l) })).toBe(0);
    expect(out).toEqual(["screen on; state file says on; player not running"]);
  });

  it("a missing runtime folder is refused, nothing written", async () => {
    const out: string[] = [];
    const missing = { ...env, GO_FRAME_RUN_DIR: path.join(tmp, "nowhere") };
    fs.writeFileSync(dpms, "On\n");
    expect(await runCli(["off"], { env: missing, print: (l) => out.push(l) })).toBe(1);
    expect(out[0]).toMatch(/refused \(no-runtime-dir\)/);
    expect(fs.existsSync(path.join(tmp, "nowhere"))).toBe(false);
  });
});

describe("the announcer", () => {
  const screen = { view: () => ({ reachable: false as const, why: "test", since: 0 }), setScreen: async () => {} };
  it("ciao by default, avahi when asked", () => {
    const frame = new GoFrameAccessory({ name: "Go Frame Direct", identity: TEST_IDENTITY, screen });
    expect(frame.publishInfo(51827).advertiser).toBe("ciao");
    expect(frame.publishInfo(51827, "ciao").advertiser).toBe("ciao");
    expect(frame.publishInfo(51827, "avahi").advertiser).toBe("avahi");
  });
});

describe("show-code's words for the Go", () => {
  const info: PairingInfo = { exists: true, hasIdentity: true, paired: 0, running: true, resetPending: false, state: null };
  it("says the Go, not this Mac, and points at the Go's own scripts and log", () => {
    const text = showCodeLines({ info, name: "Go Frame Direct", dir: "/x", logFile: "/home/lkg/data/go-frame-home/helper.log", code: "111-22-333", tty: true, place: "go" }).join("\n");
    expect(text).toContain("same Wi-Fi as the Go");
    expect(text).not.toContain("this Mac");
    const none = showCodeLines({ info: { ...info, hasIdentity: false }, name: "Go Frame Direct", dir: "/x", logFile: "/home/lkg/data/go-frame-home/helper.log", code: null, tty: true, place: "go" }).join("\n");
    expect(none).toContain("homekit/go-frame/on-go/show-code.sh");
    expect(none).toContain("/home/lkg/data/go-frame-home/helper.log");
    expect(none).not.toContain("launchctl");
  });
  it("the Mac's words are unchanged when no place is given", () => {
    const text = showCodeLines({ info, name: "Go Frame", dir: "/x", logFile: "/l", code: "111-22-333", tty: true }).join("\n");
    expect(text).toContain("same Wi-Fi as this Mac");
  });
});
