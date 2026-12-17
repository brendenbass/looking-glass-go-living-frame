/**
 * The screen monitor: reads every 30 s and after each switch, logs changes and failures only,
 * and never lets a read that overlapped a switch overwrite what the switch found.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { GoLink } from "../../src/goFrame/goLink.ts";
import { ScreenError, ScreenMonitor, describeStatus, screenOn } from "../../src/goFrame/screen.ts";
import type { ScreenView } from "../../src/goFrame/screen.ts";
import { GO_FRAME_TIMING } from "../../src/goFrame/settings.ts";
import { captureLogger, waitFor } from "../helpers.ts";
import { fakeGo } from "./fakeGo.ts";

function build(go = fakeGo({ file: "on", dpms: "On" })) {
  const { logger, lines } = captureLogger();
  const changes: ScreenView[] = [];
  const link = new GoLink({ transport: go.transport, timing: GO_FRAME_TIMING });
  const monitor = new ScreenMonitor({ link, pollMs: GO_FRAME_TIMING.pollMs, logger, onChange: (v) => changes.push(v) });
  return { go, monitor, lines, changes };
}

const statusCalls = (go: ReturnType<typeof fakeGo>) => go.calls.filter((c) => c.kind === "status").length;

afterEach(() => {
  vi.useRealTimers();
});

describe("polling", () => {
  it("reads at start, then every 30 s; quiet while nothing changes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const { go, monitor, lines, changes } = build();
    monitor.start();
    await waitFor(() => monitor.view().reachable);
    expect(statusCalls(go)).toBe(1);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^info the Go answers: screen on; state file says on; player running$/);
    for (let i = 2; i <= 5; i++) {
      vi.advanceTimersByTime(GO_FRAME_TIMING.pollMs);
      await waitFor(() => statusCalls(go) === i);
      // Let that read finish (a read under way is shared, not repeated).
      await new Promise((r) => setTimeout(r, 10));
    }
    await new Promise((r) => setTimeout(r, 10));
    // Four more reads, no more lines, no more changes.
    expect(lines).toHaveLength(1);
    expect(changes).toHaveLength(1);
    go.set({ dpms: "Off", file: "off" });
    vi.advanceTimersByTime(GO_FRAME_TIMING.pollMs);
    await waitFor(() => changes.length === 2);
    expect(lines[1]).toMatch(/the Go's screen changed: screen off \(dpms Off\); state file says off; player running/);
    monitor.stop();
    vi.advanceTimersByTime(GO_FRAME_TIMING.pollMs * 3);
    await new Promise((r) => setTimeout(r, 10));
    expect(statusCalls(go)).toBe(6);
    expect(GO_FRAME_TIMING.pollMs).toBe(30_000);
  });

  it("an unreachable Go is logged once, not every 30 s, and its return once", async () => {
    const { go, monitor, lines } = build(fakeGo({ reachable: false }));
    for (let i = 0; i < 5; i++) await monitor.refresh();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^warn the Go did not answer .*Home shows "No Response" until it answers$/);
    expect(monitor.view().reachable).toBe(false);
    go.set({ reachable: true });
    await monitor.refresh();
    await monitor.refresh();
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatch(/^info the Go answers again \(after \d+ s without an answer\): screen on/);
  });

  it("an answer that is not understood counts as no answer", async () => {
    const { go, monitor, lines } = build();
    go.once(() => ({ code: 0, stdout: "GOFRAME-STATUS v1\nFILE off\n", stderr: "", timedOut: false }));
    const v = await monitor.refresh();
    expect(v.reachable).toBe(false);
    expect(lines[0]).toMatch(/the Go's answer was not understood/);
  });

  it("concurrent refreshes share one read", async () => {
    const { go, monitor } = build();
    await Promise.all([monitor.refresh(), monitor.refresh(), monitor.refresh()]);
    expect(statusCalls(go)).toBe(1);
  });
});

describe("switching", () => {
  it("a read that overlaps a switch does not overwrite what the switch found", async () => {
    const { go, monitor } = build();
    await monitor.refresh();
    // A poll starts and is held while the screen is still on...
    const release = go.hold();
    const stale = monitor.refresh();
    // ...then Home switches off; both wait for the Go.
    const sw = monitor.setScreen(false, "Home");
    await waitFor(() => go.calls.length === 3);
    release();
    await sw;
    await stale;
    // The stale read (begun before the switch) was dropped: the switch's result stands, then a fresh read.
    await waitFor(() => statusCalls(go) === 3);
    await new Promise((r) => setTimeout(r, 10));
    expect(screenOn(monitor.view())).toBe(false);
  });

  it("errors carry the reason: not confirmed, unreachable, refused", async () => {
    const { go, monitor } = build(fakeGo({ follows: false }));
    await expect(monitor.setScreen(false, "test")).rejects.toMatchObject({ reason: "not-confirmed" });
    go.set({ reachable: false });
    await expect(monitor.setScreen(false, "test")).rejects.toMatchObject({ reason: "unreachable" });
    go.set({ reachable: true, runDir: false });
    await expect(monitor.setScreen(false, "test")).rejects.toBeInstanceOf(ScreenError);
  });
});

describe("plain words", () => {
  it("describe a status for the log and the command line", () => {
    expect(describeStatus({ file: "missing", dpms: "On", player: "running" })).toBe("screen on; state file missing (on); player running");
    expect(describeStatus({ file: "other", dpms: "Suspend", player: "stopped" })).toBe("screen off (dpms Suspend); state file says something else (on); player not running");
    expect(describeStatus({ file: "empty", dpms: "unknown", player: "unknown" })).toBe("screen unknown (no DPMS reading); state file empty (on); player unknown");
  });
});
