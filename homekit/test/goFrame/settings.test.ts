/** The Go Frame helper's settings: defaults, overrides and what is refused. */
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SettingsError } from "../../src/config.ts";
import { GO_FRAME_DEFAULTS, GO_FRAME_TIMING, REPO_ROOT, loadGoFrameSettings } from "../../src/goFrame/settings.ts";

const HOME = "/Users/someone";

describe("settings", () => {
  it("defaults: Go Frame on port 51827, the pairing folder in Application Support, lkg@lkg.local with the frame's key", () => {
    expect(loadGoFrameSettings({}, HOME)).toEqual({
      name: "Go Frame",
      hapPort: 51827,
      persistDir: "/Users/someone/Library/Application Support/living-frame/go-frame-home",
      go: { host: "lkg.local", user: "lkg", key: "/Users/someone/.ssh/living_frame_go" },
    });
    expect(path.join(HOME, GO_FRAME_DEFAULTS.logFile)).toBe("/Users/someone/Library/Logs/living-frame/go-frame-home.log");
    // The real home folder is used when none is given (only computed, nothing is created).
    expect(loadGoFrameSettings({}).persistDir).toBe(path.join(os.homedir(), "Library", "Application Support", "living-frame", "go-frame-home"));
  });

  it("never the Living Frame service's port or pairing folder by default", () => {
    const s = loadGoFrameSettings({}, HOME);
    expect(s.hapPort).not.toBe(51826);
    expect(s.persistDir).not.toMatch(/\.persist/);
    // The Living Frame service's own variables are not read.
    expect(loadGoFrameSettings({ HOMEKIT_PORT: "51900", HOMEKIT_NAME: "Other", HOMEKIT_PERSIST_DIR: "/tmp/x" }, HOME)).toMatchObject({ hapPort: 51827, name: "Go Frame" });
  });

  it("every setting can be changed", () => {
    const s = loadGoFrameSettings(
      { GO_FRAME_NAME: "Go Frame Test", GO_FRAME_PORT: "51837", GO_FRAME_PERSIST_DIR: "/tmp/gf-test", GO_FRAME_HOST: "192.168.1.40", GO_FRAME_USER: "pi", GO_FRAME_KEY: "/tmp/keys/k" },
      HOME,
    );
    expect(s).toEqual({ name: "Go Frame Test", hapPort: 51837, persistDir: "/tmp/gf-test", go: { host: "192.168.1.40", user: "pi", key: "/tmp/keys/k" } });
    expect(loadGoFrameSettings({ GO_FRAME_HOST: "go-2.home.arpa" }, HOME).go.host).toBe("go-2.home.arpa");
  });

  it.each([
    ["a port below 1024", { GO_FRAME_PORT: "80" }, /GO_FRAME_PORT/],
    ["a port above 65535", { GO_FRAME_PORT: "70000" }, /GO_FRAME_PORT/],
    ["a port that is not a number", { GO_FRAME_PORT: "51827a" }, /GO_FRAME_PORT/],
    ["a relative pairing folder", { GO_FRAME_PERSIST_DIR: "relative/dir" }, /GO_FRAME_PERSIST_DIR must be an absolute path/],
    ["a pairing folder inside the repository", { GO_FRAME_PERSIST_DIR: path.join(REPO_ROOT, "homekit", "go-frame", "pairing") }, /outside the repository/],
    ["the repository itself", { GO_FRAME_PERSIST_DIR: REPO_ROOT }, /outside the repository/],
    ["a name Home cannot show", { GO_FRAME_NAME: "<script>" }, /GO_FRAME_NAME/],
    ["a host that would be an ssh option", { GO_FRAME_HOST: "-oProxyCommand=touch x" }, /GO_FRAME_HOST/],
    ["a host with a space", { GO_FRAME_HOST: "lkg.local x" }, /GO_FRAME_HOST/],
    ["a host with a user in it", { GO_FRAME_HOST: "root@lkg.local" }, /GO_FRAME_HOST/],
    ["a host with a shell character", { GO_FRAME_HOST: "lkg.local;reboot" }, /GO_FRAME_HOST/],
    ["a user that would be an option", { GO_FRAME_USER: "-l" }, /GO_FRAME_USER/],
    ["a user with an @", { GO_FRAME_USER: "lkg@evil" }, /GO_FRAME_USER/],
    ["a relative key", { GO_FRAME_KEY: ".ssh/living_frame_go" }, /GO_FRAME_KEY must be an absolute path/],
    ["a key path with a newline", { GO_FRAME_KEY: "/tmp/k\n-oProxyCommand=x" }, /GO_FRAME_KEY/],
  ] as const)("refuses %s", (_what, env, message) => {
    expect(() => loadGoFrameSettings(env, HOME)).toThrow(SettingsError);
    expect(() => loadGoFrameSettings(env, HOME)).toThrow(message);
  });

  it("the timing: a read every 30 s, 10 s per read, 8 s per switch, 10 s per playlist read over ssh", () => {
    expect(GO_FRAME_TIMING).toEqual({ pollMs: 30_000, statusTimeoutMs: 10_000, writeTimeoutMs: 8_000, showTimeoutMs: 10_000 });
  });
});
