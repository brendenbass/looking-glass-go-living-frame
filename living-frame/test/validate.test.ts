import { describe, expect, it } from "vitest";
import { directorModeLabel, validateBeat, validateError, validateHello, validateStage, validateStatus } from "../src/director/validate";
import { ACTIONS, ENERGY_LEVELS, MAX_BEAT_STEPS, MAX_LABEL_CHARS, MAX_STEP_DELAY_MS, MOODS, PROTOCOL_VERSION, type Beat, type Stage } from "../src/contract";
import { ACTIONS as BENCH_ACTIONS } from "../../character-lab/src/api";

const good = (): Record<string, unknown> => ({
  id: "b-1",
  ts: 1764000000000,
  inReplyTo: "person_entered",
  source: "mock",
  steps: [
    { action: "acknowledge", mood: "curious", lookAt: "viewer" },
    { action: "head_tilt", mood: "playful", lookAt: "away", delayMs: 400 },
  ],
});

function withStep(patch: Record<string, unknown>): Record<string, unknown> {
  const b = good();
  (b.steps as Record<string, unknown>[])[0] = { ...(b.steps as Record<string, unknown>[])[0], ...patch };
  return b;
}

const reason = (raw: unknown): string => {
  const r = validateBeat(raw);
  return r.ok ? "ok" : r.reason;
};

describe("validateBeat (version 4)", () => {
  it("accepts a contract beat and returns only known fields", () => {
    const raw: Record<string, unknown> = { ...good(), extra: "x" };
    (raw.steps as Record<string, unknown>[])[0]!.junk = 1;
    const r = validateBeat(raw);
    expect(r.ok).toBe(true);
    const beat = (r as { beat: Beat }).beat;
    expect(beat).not.toHaveProperty("extra");
    expect(beat.steps[0]).toEqual({ action: "acknowledge", mood: "curious", lookAt: "viewer" });
    expect(beat.steps[1]).toEqual({ action: "head_tilt", mood: "playful", lookAt: "away", delayMs: 400 });
    expect(beat.inReplyTo).toBe("person_entered");
  });

  it("accepts every action, mood, source and the heard event as inReplyTo", () => {
    for (const action of ACTIONS) expect(reason(withStep({ action }))).toBe("ok");
    for (const mood of MOODS) expect(reason(withStep({ mood }))).toBe("ok");
    for (const source of ["model", "rules", "mock"]) expect(reason({ ...good(), source })).toBe("ok");
    expect(reason({ ...good(), inReplyTo: "heard" })).toBe("ok");
    const noReply = good();
    delete noReply.inReplyTo;
    expect(reason(noReply)).toBe("ok");
  });

  it("rejects version 2 beats and anything outside the contract, without repairing", () => {
    expect(reason(withStep({ action: "wave" }))).toMatch(/action "wave"/);
    expect(reason(withStep({ action: "nap" }))).toMatch(/action/);
    expect(reason(withStep({ mood: "happy" }))).toMatch(/mood "happy"/);
    expect(reason(withStep({ lookAt: "partner" }))).toMatch(/lookAt "partner"/);
    expect(reason({ ...good(), source: "canned" })).toMatch(/source/);
    expect(reason({ ...good(), inReplyTo: "person_waved" })).toMatch(/inReplyTo/);
    expect(reason({ ...good(), id: "" })).toMatch(/id/);
    expect(reason({ ...good(), id: 7 })).toMatch(/id/);
    expect(reason({ ...good(), ts: Number.NaN })).toMatch(/ts/);
    expect(reason({ ...good(), steps: [] })).toMatch(/1 to 3/);
    const four = good();
    four.steps = Array.from({ length: MAX_BEAT_STEPS + 1 }, () => ({ action: "idle", mood: "calm", lookAt: "away" }));
    expect(reason(four)).toMatch(/1 to 3/);
    expect(reason(withStep({ delayMs: -1 }))).toMatch(/delayMs/);
    expect(reason(withStep({ delayMs: MAX_STEP_DELAY_MS + 1 }))).toMatch(/delayMs/);
    expect(reason(withStep({ delayMs: "300" }))).toMatch(/delayMs/);
    expect(reason(withStep({ delayMs: MAX_STEP_DELAY_MS }))).toBe("ok");
    expect(reason("beat")).toMatch(/not an object/);
    expect(reason({ ...good(), steps: [null] })).toMatch(/step 1 is not an object/);
  });

  it("knows the walking cat's ten actions, in the bench's order, and nothing more", () => {
    expect(PROTOCOL_VERSION).toBe(4);
    expect([...ACTIONS]).toEqual([...BENCH_ACTIONS]);
    expect(ACTIONS).toHaveLength(22);
    for (const action of ["go_home", "go_left", "go_right", "go_back", "leave_left", "leave_right", "enter_left", "enter_right", "away", "float"]) {
      expect(reason(withStep({ action })), action).toBe("ok");
    }
    const walk = good();
    walk.steps = [
      { action: "enter_left", mood: "curious", lookAt: "viewer" },
      { action: "go_back", mood: "calm", lookAt: "away", delayMs: 400 },
      { action: "leave_right", mood: "playful", lookAt: "away", delayMs: 300 },
    ];
    expect(reason(walk)).toBe("ok");
    for (const action of ["walk", "go_up", "leave", "enter", "jump_wall", "hover"]) expect(reason(withStep({ action })), action).toMatch(/action/);
  });
});

const goodStage = (): Record<string, unknown> => ({ ts: 1764000000000, energy: "asleep", mood: "sleepy", reason: "late night", source: "rules" });

describe("validateStage", () => {
  it("accepts a contract stage, every energy and mood, with or without a reason", () => {
    const r = validateStage({ ...goodStage(), extra: 1 });
    expect(r.ok).toBe(true);
    expect((r as { value: Stage }).value).toEqual({ ts: 1764000000000, energy: "asleep", mood: "sleepy", reason: "late night", source: "rules" });
    for (const energy of ENERGY_LEVELS) expect(validateStage({ ...goodStage(), energy }).ok).toBe(true);
    for (const mood of MOODS) expect(validateStage({ ...goodStage(), mood }).ok).toBe(true);
    const noReason = goodStage();
    delete noReason.reason;
    expect(validateStage(noReason).ok).toBe(true);
    expect(validateStage({ ...goodStage(), source: "model" }).ok).toBe(true);
  });

  it("rejects anything outside the contract", () => {
    const bad = (patch: Record<string, unknown>): string => {
      const r = validateStage({ ...goodStage(), ...patch });
      return r.ok ? "ok" : r.reason;
    };
    expect(bad({ energy: "sleeping" })).toMatch(/energy/);
    expect(bad({ mood: "happy" })).toMatch(/mood/);
    expect(bad({ source: "mock" })).toMatch(/source/);
    expect(bad({ ts: "now" })).toMatch(/ts/);
    expect(bad({ reason: "x".repeat(MAX_LABEL_CHARS + 1) })).toMatch(/reason/);
    expect(bad({ reason: "" })).toMatch(/reason/);
    expect(bad({ reason: "late\nnight" })).toMatch(/reason/);
    expect(bad({ reason: "<b>night</b>" })).toMatch(/reason/);
    expect(bad({ reason: "late night, quiet - Ok's" })).toBe("ok");
    expect(validateStage(null).ok).toBe(false);
  });
});

describe("validateStatus, validateError, validateHello", () => {
  const status = { mode: "mock", modelState: "off", modelNote: "mock mode", requestsToday: 0, requestsCap: 300, estimatedCostTodayUsd: 0, costCapUsd: 0.25 };

  it("accepts the director's status and keeps only known fields", () => {
    const r = validateStatus({ ...status, lastSkipReason: "cooldown", extra: true });
    expect(r.ok).toBe(true);
    expect(r.ok && r.value).toEqual({ ...status, lastSkipReason: "cooldown" });
  });

  it("keeps the optional AI mode fields (2026-11-27) and labels the director AI on / AI off from them", () => {
    const off = validateStatus({ ...status, aiMode: false, aiAvailable: true });
    expect(off.ok && off.value).toEqual({ ...status, aiMode: false, aiAvailable: true });
    expect(off.ok && directorModeLabel(off.value)).toBe("AI off");
    const on = validateStatus({ ...status, mode: "live", modelState: "ok", aiMode: true, aiAvailable: true });
    expect(on.ok && directorModeLabel(on.value)).toBe("AI on");
    // Without the field (an older director): the mode, as before.
    const old = validateStatus(status);
    expect(old.ok && directorModeLabel(old.value)).toBe("mock");
    expect(validateStatus({ ...status, aiMode: "yes" }).ok).toBe(false);
    expect(validateStatus({ ...status, aiAvailable: 1 }).ok).toBe(false);
  });

  it("rejects a malformed status", () => {
    expect(validateStatus({ ...status, mode: "paid" }).ok).toBe(false);
    expect(validateStatus({ ...status, modelState: "on" }).ok).toBe(false);
    expect(validateStatus({ ...status, requestsToday: -1 }).ok).toBe(false);
    expect(validateStatus({ ...status, costCapUsd: "0.25" }).ok).toBe(false);
    expect(validateStatus({ ...status, modelNote: 5 }).ok).toBe(false);
    expect(validateStatus({ ...status, model: "x".repeat(500) }).ok).toBe(false);
  });

  it("checks errors and hellos", () => {
    expect(validateError({ message: "bad", code: "bad_json" })).toEqual({ ok: true, value: { message: "bad", code: "bad_json" } });
    expect(validateError({ message: 3 }).ok).toBe(false);
    expect(validateError({ message: "x".repeat(501) }).ok).toBe(false);
    expect(validateHello({ protocol: 4, role: "director" })).toEqual({ ok: true, value: { protocol: 4, role: "director" } });
    // Another number is a well-formed hello; the client flags the mismatch (director/client.ts).
    expect(validateHello({ protocol: 3, role: "director" }).ok).toBe(true);
    expect(validateHello({ protocol: "4", role: "director" }).ok).toBe(false);
    expect(validateHello({ protocol: 4, role: "boss" }).ok).toBe(false);
  });
});
