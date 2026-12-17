/**
 * The Go link: the scripts' format and strict parsing, the ssh command line, and the very same
 * scripts run by bash on the Mac against a scratch folder standing in for the Go (a fake state
 * folder and a fake dpms file; a test "player" that follows the file, or none).
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GO_PATHS, GoLink, GoProtocolError, GoUnreachableError, STATE_FILE_NAME, localBashTransport, parseStatus, parseWrite, sshArgs, sshTransport, statusScript, writeScript } from "../../src/goFrame/goLink.ts";
import type { ScreenTarget, ScriptPaths } from "../../src/goFrame/goLink.ts";
import { GO_FRAME_TIMING } from "../../src/goFrame/settings.ts";
import { cleanupTmp, makeTmpDir } from "../helpers.ts";
import { fakeGo } from "./fakeGo.ts";

const STATUS_OK = "GOFRAME-STATUS v1\nFILE off\nDPMS Off\nPLAYER running\nGOFRAME-END\n";

describe("status parsing is strict", () => {
  it("reads the three fields", () => {
    expect(parseStatus(STATUS_OK)).toEqual({ file: "off", dpms: "Off", player: "running" });
    expect(parseStatus("GOFRAME-STATUS v1\nFILE missing\nDPMS On\nPLAYER stopped\nGOFRAME-END\n")).toEqual({ file: "missing", dpms: "On", player: "stopped" });
    expect(parseStatus("GOFRAME-STATUS v1\nFILE other\nDPMS unknown\nPLAYER unknown\nGOFRAME-END")).toEqual({ file: "other", dpms: "unknown", player: "unknown" });
  });

  it("ignores lines outside the block (a login message), tolerates CRLF", () => {
    expect(parseStatus(`Welcome to the Go\n${STATUS_OK}`)).toEqual({ file: "off", dpms: "Off", player: "running" });
    expect(parseStatus(STATUS_OK.replace(/\n/g, "\r\n"))).toEqual({ file: "off", dpms: "Off", player: "running" });
  });

  it.each([
    ["nothing", ""],
    ["no end", "GOFRAME-STATUS v1\nFILE off\nDPMS Off\nPLAYER running\n"],
    ["two blocks", STATUS_OK + STATUS_OK],
    ["wrong order", "GOFRAME-STATUS v1\nDPMS Off\nFILE off\nPLAYER running\nGOFRAME-END\n"],
    ["an extra line", "GOFRAME-STATUS v1\nFILE off\nDPMS Off\nX y\nPLAYER running\nGOFRAME-END\n"],
    ["an unknown dpms", "GOFRAME-STATUS v1\nFILE off\nDPMS off\nPLAYER running\nGOFRAME-END\n"],
    ["an unknown file word", "GOFRAME-STATUS v1\nFILE OFF\nDPMS Off\nPLAYER running\nGOFRAME-END\n"],
    ["trailing text", "GOFRAME-STATUS v1\nFILE off \nDPMS Off\nPLAYER running\nGOFRAME-END\n"],
    ["another version", "GOFRAME-STATUS v2\nFILE off\nDPMS Off\nPLAYER running\nGOFRAME-END\n"],
  ])("refuses %s", (_what, text) => {
    expect(() => parseStatus(text)).toThrow(GoProtocolError);
  });
});

describe("switch answers are parsed strictly", () => {
  it("confirmed, not confirmed, refused", () => {
    expect(parseWrite("off", { code: 0, stdout: "WRITE-OK off Off 3\n" })).toEqual({ kind: "confirmed", target: "off", dpms: "Off", checks: 3 });
    expect(parseWrite("on", { code: 0, stdout: "WRITE-OK on On 0\n" })).toEqual({ kind: "confirmed", target: "on", dpms: "On", checks: 0 });
    expect(parseWrite("off", { code: 5, stdout: "WRITE-NOMATCH off On reverted\n" })).toEqual({ kind: "not-confirmed", target: "off", dpms: "On", reverted: true });
    expect(parseWrite("off", { code: 5, stdout: "WRITE-NOMATCH off unknown revert-failed\n" })).toEqual({ kind: "not-confirmed", target: "off", dpms: "unknown", reverted: false });
    expect(parseWrite("off", { code: 3, stdout: "WRITE-FAIL no-runtime-dir\n" })).toEqual({ kind: "refused", target: "off", why: "no-runtime-dir" });
  });

  it.each([
    ["the other target", "off", 0, "WRITE-OK on On 1\n"],
    ["a dpms that does not match", "off", 0, "WRITE-OK off On 1\n"],
    ["an exit code that does not match", "off", 5, "WRITE-OK off Off 1\n"],
    ["a mismatch with exit 0", "off", 0, "WRITE-NOMATCH off On reverted\n"],
    ["two result lines", "off", 0, "WRITE-OK off Off 1\nWRITE-OK off Off 2\n"],
    ["no result line", "off", 0, "done\n"],
    ["a garbled line", "off", 0, "WRITE-OK off Off soon\n"],
  ] as const)("refuses %s", (_what, target, code, stdout) => {
    expect(() => parseWrite(target, { code, stdout })).toThrow(GoProtocolError);
  });
});

describe("the scripts", () => {
  it("are fixed: a switch is only off or on, and nothing else can reach a script", () => {
    expect(writeScript("off")).toMatch(/^WANT=off$/m);
    expect(writeScript("on")).toMatch(/^WANT=on$/m);
    expect(() => writeScript("off; reboot" as ScreenTarget)).toThrow(/only ever off or on/);
    expect(() => writeScript("constructor" as ScreenTarget)).toThrow(/only ever off or on/);
    // Same input, same script: nothing variable goes in.
    expect(writeScript("off")).toBe(writeScript("off"));
    expect(statusScript()).toBe(statusScript());
  });

  it("each is one { … } group that ignores a dropped connection (LESSONS.md)", () => {
    for (const s of [statusScript(), writeScript("off"), writeScript("on")]) {
      expect(s.startsWith("{\n")).toBe(true);
      expect(s.trimEnd().endsWith("}")).toBe(true);
      expect(s).toContain("trap '' HUP PIPE");
    }
  });

  it("use the Go's paths, a hidden temp file then mv, and wait 20 x 0.2 s", () => {
    const w = writeScript("off");
    expect(w).toContain("R='/run/user/1000'");
    expect(w).toContain(`F="$R/${STATE_FILE_NAME}"`);
    expect(w).toContain("D='/sys/class/drm/card0-HDMI-A-1/dpms'");
    expect(w).toContain(`T="$R/.${STATE_FILE_NAME}.$$"`);
    expect(w).toContain(`mv -f "$T" "$F"`);
    expect(w).toMatch(/^TRIES=20$/m);
    expect(w).toContain("sleep 0.2");
    expect(statusScript()).toContain("pgrep -x lkg-player");
    expect(GO_PATHS).toEqual({ runDir: "/run/user/1000", dpms: "/sys/class/drm/card0-HDMI-A-1/dpms", tries: 20 });
  });

  it("refuse odd test paths", () => {
    expect(() => statusScript({ runDir: "/tmp/x'; rm -rf ~", dpms: "/tmp/d", tries: 1 })).toThrow();
    expect(() => statusScript({ runDir: "relative", dpms: "/tmp/d", tries: 1 })).toThrow();
    expect(() => writeScript("off", { runDir: "/tmp/x", dpms: "/tmp/d", tries: 1000 })).toThrow();
  });
});

describe("the ssh command", () => {
  it("is key login only, 5 s to connect, the script on stdin", () => {
    expect(sshArgs({ host: "lkg.local", user: "lkg", key: "/Users/someone/.ssh/living_frame_go" })).toEqual([
      "-i",
      "/Users/someone/.ssh/living_frame_go",
      "-o",
      "BatchMode=yes",
      "-o",
      "ConnectTimeout=5",
      "lkg@lkg.local",
      "bash -s",
    ]);
    expect(sshArgs({ host: "lkg.local", user: "lkg", key: "/k" }).join(" ")).not.toMatch(/ControlMaster|ControlPath/);
    expect(sshTransport({ host: "lkg.local", user: "lkg", key: "/k" }).describe).toBe("ssh lkg@lkg.local");
  });
});

describe("the link over a fake transport", () => {
  it("every call has a time-out: status 10 s, a switch 8 s (under hap-nodejs' 9 s)", async () => {
    const go = fakeGo();
    const link = new GoLink({ transport: go.transport, timing: GO_FRAME_TIMING });
    await link.status();
    await link.write("off");
    expect(go.calls.map((c) => [c.kind, c.timeoutMs])).toEqual([
      ["status", 10_000],
      ["write-off", 8_000],
    ]);
  });

  it("ssh failing, or no answer in time, is 'unreachable'; a strange answer is a protocol error", async () => {
    const go = fakeGo({ reachable: false });
    const link = new GoLink({ transport: go.transport, timing: GO_FRAME_TIMING });
    await expect(link.status()).rejects.toThrow(GoUnreachableError);
    await expect(link.write("off")).rejects.toThrow(GoUnreachableError);
    go.set({ reachable: true });
    go.once(() => ({ code: -1, stdout: "", stderr: "", timedOut: true }));
    await expect(link.status()).rejects.toThrow(/no answer in time/);
    go.once(() => ({ code: 0, stdout: "", stderr: "", timedOut: true }));
    await expect(link.write("on")).rejects.toThrow(GoUnreachableError);
    go.once(() => ({ code: 0, stdout: "hello\n", stderr: "", timedOut: false }));
    await expect(link.status()).rejects.toThrow(GoProtocolError);
  });

  it("switches run one at a time, in order", async () => {
    const go = fakeGo();
    const link = new GoLink({ transport: go.transport, timing: GO_FRAME_TIMING });
    const release = go.hold();
    const a = link.write("off");
    const b = link.write("on");
    await new Promise((r) => setTimeout(r, 20));
    expect(go.calls.map((c) => c.kind)).toEqual(["write-off"]);
    release();
    await expect(a).resolves.toMatchObject({ kind: "confirmed", target: "off" });
    await expect(b).resolves.toMatchObject({ kind: "confirmed", target: "on" });
    expect(go.calls.map((c) => c.kind)).toEqual(["write-off", "write-on"]);
  });
});

describe("the real scripts, run by bash against a scratch folder", () => {
  let tmp: string;
  let paths: ScriptPaths;
  let player: ReturnType<typeof setInterval> | null = null;
  beforeEach(() => {
    tmp = makeTmpDir();
    fs.mkdirSync(path.join(tmp, "run"));
    paths = { runDir: path.join(tmp, "run"), dpms: path.join(tmp, "dpms"), tries: 3 };
  });
  afterEach(() => {
    if (player) clearInterval(player);
    player = null;
    cleanupTmp(tmp);
  });
  const stateFile = () => path.join(paths.runDir, STATE_FILE_NAME);
  const link = (p: ScriptPaths = paths) => new GoLink({ transport: localBashTransport(), timing: { statusTimeoutMs: 10_000, writeTimeoutMs: 10_000 }, paths: p });
  /** A stand-in for the player: after a short delay, dpms follows the file's first word. */
  const startPlayer = (delayMs = 150) => {
    player = setInterval(() => {
      let word = "";
      try {
        word = fs.readFileSync(stateFile(), "utf8").trim().split(/\s+/)[0] ?? "";
      } catch {
        // missing: on
      }
      const want = word === "off" ? "Off" : "On";
      setTimeout(() => fs.writeFileSync(paths.dpms, `${want}\n`), delayMs);
    }, 50);
  };

  it("status: the file's first word, or why there is none; dpms; the player", async () => {
    fs.writeFileSync(paths.dpms, "On\n");
    expect(await link().status()).toEqual({ file: "missing", dpms: "On", player: "stopped" });
    for (const [content, word] of [
      ["off\n", "off"],
      ["  off now\n", "off"],
      ["\n\noff", "off"],
      ["on\n", "on"],
      ["", "empty"],
      ["   \n", "empty"],
      ["OFF\n", "other"],
      ["*\n", "other"],
      ["$(touch pwned)\n", "other"],
    ] as const) {
      fs.writeFileSync(stateFile(), content);
      expect((await link().status()).file, JSON.stringify(content)).toBe(word);
    }
    expect(fs.existsSync(path.join(tmp, "pwned"))).toBe(false);
    fs.writeFileSync(paths.dpms, "Off");
    expect((await link().status()).dpms).toBe("Off");
    fs.writeFileSync(paths.dpms, "Blinking\n");
    expect((await link().status()).dpms).toBe("unknown");
    fs.rmSync(paths.dpms);
    expect((await link().status()).dpms).toBe("unknown");
  });

  it("a confirmed switch: the file is replaced whole, the screen follows, no temp file is left", async () => {
    fs.writeFileSync(paths.dpms, "On\n");
    startPlayer();
    const off = await link().write("off");
    expect(off).toMatchObject({ kind: "confirmed", target: "off", dpms: "Off" });
    expect(fs.readFileSync(stateFile(), "utf8")).toBe("off\n");
    const on = await link().write("on");
    expect(on).toMatchObject({ kind: "confirmed", target: "on", dpms: "On" });
    expect(fs.readFileSync(stateFile(), "utf8")).toBe("on\n");
    expect(fs.readdirSync(paths.runDir)).toEqual([STATE_FILE_NAME]);
  });

  it("not confirmed: the screen never follows, so the file is put back to on and the switch fails", async () => {
    fs.writeFileSync(paths.dpms, "On\n");
    const out = await link().write("off");
    expect(out).toEqual({ kind: "not-confirmed", target: "off", dpms: "On", reverted: true });
    expect(fs.readFileSync(stateFile(), "utf8")).toBe("on\n");
    expect(fs.readdirSync(paths.runDir)).toEqual([STATE_FILE_NAME]);
  });

  it("the Go's own wait is about 4 s (20 checks, 0.2 s apart)", async () => {
    fs.writeFileSync(paths.dpms, "On\n");
    const started = Date.now();
    const out = await link({ ...paths, tries: GO_PATHS.tries }).write("off");
    const took = Date.now() - started;
    expect(out).toMatchObject({ kind: "not-confirmed", reverted: true });
    expect(took).toBeGreaterThanOrEqual(3800);
    expect(took).toBeLessThan(7000);
    expect(fs.readFileSync(stateFile(), "utf8")).toBe("on\n");
  });

  it("no run folder (the player's user session is not there): refused, nothing written", async () => {
    const gone = { ...paths, runDir: path.join(tmp, "no-such-dir") };
    expect(await link(gone).write("off")).toEqual({ kind: "refused", target: "off", why: "no-runtime-dir" });
    expect(fs.existsSync(gone.runDir)).toBe(false);
  });

  it("a script cut short by a dropped connection does nothing at all", async () => {
    fs.writeFileSync(paths.dpms, "On\n");
    fs.writeFileSync(stateFile(), "on\n");
    const full = writeScript("off", paths);
    const cut = full.slice(0, full.indexOf("i=0"));
    const r = await localBashTransport().run(cut, { timeoutMs: 5000 });
    expect(r.code).not.toBe(0);
    expect(fs.readFileSync(stateFile(), "utf8")).toBe("on\n");
  });
});
