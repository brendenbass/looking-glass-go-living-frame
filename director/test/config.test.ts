import { describe, expect, it } from "vitest";
import { ConfigError, DEFAULT_LIMITS, HARD_CEILINGS, isOriginAllowed, loadConfig, parseQuietHours } from "../src/config.ts";
import { resolveStartup } from "../src/startup.ts";

describe("config", () => {
  it("defaults match the owner's limits and mock mode", () => {
    const c = loadConfig({});
    expect(c.mode).toBe("mock");
    expect(c.port).toBe(8787);
    expect(c.limits).toEqual({
      maxRequestsPerDay: 300,
      maxRequestsPerMinute: 6,
      maxOutputTokens: 200,
      requestTimeoutMs: 3000,
      dailyBudgetUsd: 0.25,
      inputPricePerMTokUsd: 0.35,
      outputPricePerMTokUsd: 0.75,
    });
    expect(c.limits).toEqual(DEFAULT_LIMITS);
    expect(c.gating.globalCooldownMs).toBe(25_000);
    expect(c.gating.perPersonCooldownMs).toBe(120_000);
    expect(c.gating.dedupWindowMs).toBe(12 * 60_000);
    expect(c.gating.quietHours).toBeNull();
    expect(c.reasoningFormat).toBe("hidden");
  });

  it("reads overrides and treats empty values as defaults", () => {
    const c = loadConfig({ LIMIT_REQUESTS_PER_DAY: "50", LIMIT_DAILY_BUDGET_USD: "0.10", GATE_GLOBAL_COOLDOWN_S: "", DIRECTOR_PORT: "9001" });
    expect(c.limits.maxRequestsPerDay).toBe(50);
    expect(c.limits.dailyBudgetUsd).toBe(0.1);
    expect(c.gating.globalCooldownMs).toBe(25_000);
    expect(c.port).toBe(9001);
  });

  it("refuses values above the hard ceilings and nonsense", () => {
    expect(() => loadConfig({ LIMIT_DAILY_BUDGET_USD: "25" })).toThrow(ConfigError);
    expect(() => loadConfig({ LIMIT_REQUESTS_PER_DAY: String(HARD_CEILINGS.maxRequestsPerDay + 1) })).toThrow(ConfigError);
    expect(() => loadConfig({ LIMIT_MAX_OUTPUT_TOKENS: "5000" })).toThrow(ConfigError);
    expect(() => loadConfig({ LIMIT_REQUEST_TIMEOUT_MS: "60000" })).toThrow(ConfigError);
    expect(() => loadConfig({ LIMIT_REQUESTS_PER_MINUTE: "abc" })).toThrow(ConfigError);
    expect(() => loadConfig({ PRICE_OUTPUT_PER_MTOK_USD: "0" })).toThrow(ConfigError);
    expect(() => loadConfig({ DIRECTOR_MODE: "turbo" })).toThrow(ConfigError);
  });

  it("model events default to heard, person_lingering and gesture; heard text is off by default", () => {
    const c = loadConfig({});
    expect([...c.modelEvents].sort()).toEqual(["gesture", "heard", "person_lingering"]);
    expect(c.sendHeardTextToModel).toBe(false);
    expect([...loadConfig({ MODEL_EVENTS: "gesture, idle" }).modelEvents]).toEqual(["gesture", "idle"]);
    expect(loadConfig({ MODEL_EVENTS: "none" }).modelEvents.size).toBe(0);
    expect(() => loadConfig({ MODEL_EVENTS: "gesture,dance" })).toThrow(ConfigError);
    expect(loadConfig({ SEND_HEARD_TEXT_TO_MODEL: "true" }).sendHeardTextToModel).toBe(true);
    expect(loadConfig({ SEND_HEARD_TEXT_TO_MODEL: "0" }).sendHeardTextToModel).toBe(false);
    expect(() => loadConfig({ SEND_HEARD_TEXT_TO_MODEL: "maybe" })).toThrow(ConfigError);
    expect(c.stageRules.length).toBeGreaterThan(3);
  });

  it("parses quiet hours", () => {
    expect(parseQuietHours("22:00-07:00")).toEqual({ startMin: 1320, endMin: 420 });
    expect(parseQuietHours("")).toBeNull();
    expect(parseQuietHours("off")).toBeNull();
    expect(() => parseQuietHours("late")).toThrow(ConfigError);
  });

  it("allows Node tools and localhost pages, refuses other origins", () => {
    expect(isOriginAllowed(undefined, ["localhost"])).toBe(true);
    expect(isOriginAllowed("http://localhost:5173", ["localhost"])).toBe(true);
    expect(isOriginAllowed("http://127.0.0.1:8080", ["localhost"])).toBe(true);
    expect(isOriginAllowed("https://evil.example", ["localhost"])).toBe(false);
    expect(isOriginAllowed("null", ["localhost"])).toBe(false);
    expect(isOriginAllowed("http://localhost.evil.example", ["localhost"])).toBe(false);
    expect(isOriginAllowed("https://frame.test", ["https://frame.test"])).toBe(true);
  });
});

describe("startup", () => {
  it("refuses live mode without a key", () => {
    const r = resolveStartup({}, ["--live"]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/CEREBRAS_API_KEY/);
    expect(resolveStartup({ DIRECTOR_MODE: "live", CEREBRAS_API_KEY: "  " }, []).ok).toBe(false);
  });

  it("starts live with a key, and mock never receives the key", () => {
    const live = resolveStartup({ CEREBRAS_API_KEY: "csk-test-1234567890" }, ["--live"]);
    expect(live.ok && live.config.mode === "live" && live.apiKey).toBe("csk-test-1234567890");
    const mock = resolveStartup({ CEREBRAS_API_KEY: "csk-test-1234567890", DIRECTOR_MODE: "live" }, ["--mock"]);
    expect(mock.ok && mock.config.mode).toBe("mock");
    expect(mock.ok && mock.apiKey).toBe("");
  });

  it("reports configuration errors instead of throwing", () => {
    const r = resolveStartup({ LIMIT_DAILY_BUDGET_USD: "99" }, []);
    expect(r.ok).toBe(false);
  });
});
