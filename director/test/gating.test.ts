import { describe, expect, it } from "vitest";
import { DEFAULT_GATING } from "../src/config.ts";
import type { GatingConfig } from "../src/config.ts";
import { Gatekeeper, dedupKey, inQuietHours } from "../src/gating.ts";
import { clock, doorbell, personEntered, wave } from "./helpers.ts";

const S = 1000;
const MIN = 60 * S;

function setup(over: Partial<GatingConfig> = {}) {
  const c = clock();
  const gate = new Gatekeeper({ ...DEFAULT_GATING, ...over }, c.now);
  return { c, gate };
}

describe("gating", () => {
  it("lets the first event through", () => {
    const { c, gate } = setup();
    expect(gate.check(personEntered(c.now()), { busy: false })).toEqual({ action: "go" });
  });

  it("global cooldown: skips early events, holds late ones as pending", () => {
    const { c, gate } = setup();
    gate.recordBeat(personEntered(c.now()));
    c.advance(5 * S);
    const early = gate.check(doorbell(c.now()), { busy: false });
    expect(early.action).toBe("skip");
    if (early.action === "skip") expect(early.reason).toMatch(/^cooldown \(sound, 20s left\)/);
    c.advance(12 * S); // 8 s left, within the 10 s pending window
    const late = gate.check(doorbell(c.now()), { busy: false });
    expect(late).toEqual({ action: "hold", waitMs: 8 * S });
    c.advance(8 * S);
    expect(gate.check(doorbell(c.now()), { busy: false })).toEqual({ action: "go" });
  });

  it("per-person cooldown applies to the same tracked person only", () => {
    const { c, gate } = setup({ globalCooldownMs: 0 });
    gate.recordBeat(personEntered(c.now(), 7));
    c.advance(30 * S);
    const same = gate.check(wave(c.now(), 7), { busy: false });
    expect(same.action === "skip" && same.reason).toMatch(/^person cooldown/);
    expect(gate.check(wave(c.now(), 8), { busy: false })).toEqual({ action: "go" });
    c.advance(2 * MIN);
    expect(gate.check(wave(c.now(), 7), { busy: false })).toEqual({ action: "go" });
  });

  it("de-duplicates the same kind of event for 12 minutes", () => {
    const { c, gate } = setup({ globalCooldownMs: 0 });
    gate.recordBeat(doorbell(c.now()));
    c.advance(11 * MIN);
    const dup = gate.check(doorbell(c.now()), { busy: false });
    expect(dup.action === "skip" && dup.reason).toMatch(/^duplicate \(sound:doorbell/);
    expect(gate.check({ type: "sound", ts: c.now(), label: "knock", confidence: 0.9 }, { busy: false })).toEqual({ action: "go" });
    c.advance(1 * MIN);
    expect(gate.check(doorbell(c.now()), { busy: false })).toEqual({ action: "go" });
  });

  it("dedup kinds use coarse attributes", () => {
    expect(dedupKey(personEntered(1))).toBe("person_entered:1");
    expect(dedupKey({ type: "person_entered", ts: 1, count: 5, person: { id: 1, angleDeg: 0, facing: true } })).toBe("person_entered:3+");
    expect(dedupKey(wave(1))).toBe("gesture:wave");
    expect(dedupKey({ type: "ambient", ts: 1, kind: "weather", value: "Rain" })).toBe("ambient:weather:rain");
    // A heard phrase's words never become part of a key (keys appear in skip reasons).
    expect(dedupKey({ type: "heard", ts: 1, text: "my private words" })).toBe("heard");
  });

  it("quiet hours, including a window that wraps past midnight", () => {
    const quiet = { startMin: 22 * 60, endMin: 7 * 60 };
    expect(inQuietHours(quiet, new Date(2026, 10, 26, 23, 30).getTime())).toBe(true);
    expect(inQuietHours(quiet, new Date(2026, 10, 26, 6, 59).getTime())).toBe(true);
    expect(inQuietHours(quiet, new Date(2026, 10, 26, 7, 0).getTime())).toBe(false);
    expect(inQuietHours(quiet, new Date(2026, 10, 26, 14, 0).getTime())).toBe(false);
    expect(inQuietHours(null, new Date(2026, 10, 26, 23, 30).getTime())).toBe(false);
    const { c, gate } = setup({ quietHours: quiet });
    c.set(new Date(2026, 10, 26, 23, 30).getTime());
    const r = gate.check(personEntered(c.now()), { busy: false });
    expect(r.action === "skip" && r.reason).toMatch(/^quiet hours/);
  });

  it("skips low-confidence detections, stale events and events while busy", () => {
    const { c, gate } = setup();
    const low = gate.check({ type: "sound", ts: c.now(), label: "knock", confidence: 0.3 }, { busy: false });
    expect(low.action === "skip" && low.reason).toMatch(/^low confidence/);
    const stale = gate.check(personEntered(c.now() - 60 * S), { busy: false });
    expect(stale.action === "skip" && stale.reason).toMatch(/^stale event/);
    const busy = gate.check(personEntered(c.now()), { busy: true });
    expect(busy.action === "skip" && busy.reason).toMatch(/^busy/);
  });

  it("person_left is ignored while perception is not ok; nothing else changes", () => {
    const { c, gate } = setup();
    const left = { type: "person_left" as const, ts: c.now(), count: 0, personId: 3 };
    for (const state of ["starting", "stalled", "off"] as const) {
      const r = gate.check(left, { busy: false, perception: { state } });
      expect(r.action === "skip" && r.reason).toBe(`perception ${state} (person_left ignored)`);
    }
    expect(gate.check(left, { busy: false, perception: { state: "ok" } })).toEqual({ action: "go" });
    expect(gate.check(left, { busy: false })).toEqual({ action: "go" });
    expect(gate.check(personEntered(c.now()), { busy: false, perception: { state: "stalled" } })).toEqual({ action: "go" });
    expect(gate.check(doorbell(c.now()), { busy: false, perception: { state: "off" } })).toEqual({ action: "go" });
  });

  it("recordBeatDone restarts the global cooldown but never moves it earlier", () => {
    const { c, gate } = setup();
    gate.recordBeat(personEntered(c.now()));
    c.advance(8 * S);
    gate.recordBeatDone();
    expect(gate.cooldownRemainingMs()).toBe(25 * S);
    c.advance(5 * S);
    expect(gate.cooldownRemainingMs()).toBe(20 * S);
  });

  it("idle banter respects quiet hours and the global cooldown", () => {
    const { c, gate } = setup({ quietHours: { startMin: 22 * 60, endMin: 7 * 60 } });
    expect(gate.idleAllowed()).toEqual({ action: "go" });
    gate.recordBeat(undefined);
    expect(gate.idleAllowed().action).toBe("skip");
    c.set(new Date(2026, 10, 26, 23, 0).getTime());
    const r = gate.idleAllowed();
    expect(r.action === "skip" && r.reason).toMatch(/quiet hours/);
  });
});
