import { afterEach, describe, expect, it } from "vitest";
import { LauncherPoll, readingsFromStatus } from "../src/launcherPoll.ts";
import type { SensorReadings } from "../src/launcherPoll.ts";
import { captureLogger, fakeLauncher, launcherStatus } from "./helpers.ts";

describe("readings from the launcher's status", () => {
  it("fresh heartbeat with hologram active and pixel exact, camera and microphone running: all true", () => {
    expect(readingsFromStatus(launcherStatus())).toEqual({ ok: true, values: { hologram: true, camera: true, microphone: true }, why: "ok" });
  });

  it("the hologram needs both active and pixel exact", () => {
    expect(readingsFromStatus(launcherStatus({ pixelExact: false })).values.hologram).toBe(false);
    expect(readingsFromStatus(launcherStatus({ hologram: "starting" })).values.hologram).toBe(false);
    expect(readingsFromStatus(launcherStatus({ hologram: "idle" })).values.hologram).toBe(false);
  });

  it("camera and microphone only when running", () => {
    for (const camera of ["off", "connecting", "retrying", "stalled", "failed"]) expect(readingsFromStatus(launcherStatus({ camera })).values.camera).toBe(false);
    for (const mic of ["off", "stalled", "starting", "denied"]) expect(readingsFromStatus(launcherStatus({ mic })).values.microphone).toBe(false);
  });

  it("stale, missing or nonsense: all false and not ok (statuses off, a sensor's fault flag)", () => {
    const cases = [
      launcherStatus({ ageMs: 21_000 }),
      launcherStatus({ noHeartbeat: true }),
      launcherStatus({ running: false }),
      { running: true, heartbeat: { receivedAgoMs: "soon", body: {} } },
      { running: true, heartbeat: { receivedAgoMs: 100 } },
      null,
      "nope",
      [],
    ];
    for (const c of cases) {
      const r = readingsFromStatus(c);
      expect(r.ok, JSON.stringify(c)).toBe(false);
      expect(r.values).toEqual({ hologram: false, camera: false, microphone: false });
    }
    expect(readingsFromStatus(launcherStatus({ ageMs: 21_000 })).why).toMatch(/21 s old/);
  });
});

describe("polling the launcher", () => {
  let launcher: Awaited<ReturnType<typeof fakeLauncher>> | null = null;
  afterEach(async () => {
    await launcher?.close();
    launcher = null;
  });

  it("only ever reads 127.0.0.1", () => {
    expect(() => new LauncherPoll({ url: "http://192.168.1.5:5180/kiosk/status" })).toThrow(/127\.0\.0\.1/);
  });

  it("follows a real (fake) launcher over HTTP, and reports changes", async () => {
    launcher = await fakeLauncher(launcherStatus({ camera: "off" }));
    const seen: SensorReadings[] = [];
    const { logger, lines } = captureLogger();
    const poll = new LauncherPoll({ url: launcher.url, logger, onChange: (r) => seen.push(r) });
    expect((await poll.pollOnce()).values).toEqual({ hologram: true, camera: false, microphone: true });
    launcher.set(launcherStatus());
    expect((await poll.pollOnce()).values.camera).toBe(true);
    expect(seen).toHaveLength(2);
    await poll.pollOnce();
    expect(seen).toHaveLength(2); // no change, no event
    launcher.set(launcherStatus({ ageMs: 60_000 }));
    expect((await poll.pollOnce()).ok).toBe(false);
    launcher.set({}, 500);
    expect((await poll.pollOnce()).why).toMatch(/HTTP 500/);
    expect(lines.join("\n")).toMatch(/statuses unknown \(.*\): all three read off in Home/);
  });

  it("a launcher that cannot be reached: not ok, nothing thrown", async () => {
    launcher = await fakeLauncher(launcherStatus());
    const url = launcher.url;
    await launcher.close();
    launcher = null;
    const poll = new LauncherPoll({ url, timeoutMs: 500 });
    const r = await poll.pollOnce();
    expect(r.ok).toBe(false);
    expect(r.why).toMatch(/cannot be read/);
  });
});
