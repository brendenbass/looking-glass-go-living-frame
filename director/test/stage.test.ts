import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config.ts";
import { DEFAULT_STAGE_SCHEDULE, StageClock, chooseStageWithModel, parseStageSchedule, stageRuleAt } from "../src/stage.ts";
import { clock } from "./helpers.ts";

const at = (h: number, m = 0) => new Date(2026, 10, 26, h, m).getTime();

describe("stage rules", () => {
  const rules = parseStageSchedule(DEFAULT_STAGE_SCHEDULE);

  it("default schedule: asleep late at night, drowsy at the edges, awake by day, lively in the early evening", () => {
    const energy = (h: number, m = 0) => stageRuleAt(rules, at(h, m)).energy;
    expect(energy(2)).toBe("asleep");
    expect(energy(23, 30)).toBe("asleep");
    expect(energy(5, 59)).toBe("asleep");
    expect(energy(6, 30)).toBe("drowsy");
    expect(energy(12)).toBe("awake");
    expect(energy(18)).toBe("lively");
    expect(energy(20)).toBe("awake");
    expect(energy(22)).toBe("drowsy");
    expect(stageRuleAt(rules, at(18))).toMatchObject({ mood: "playful", reason: "early evening" });
    expect(stageRuleAt(rules, at(1))).toMatchObject({ mood: "sleepy", reason: "late night" });
  });

  it("is configurable, including the lively time", () => {
    const custom = parseStageSchedule("07:00 awake calm day; 20:00 lively playful party; 22:00 asleep sleepy night");
    expect(stageRuleAt(custom, at(20, 30)).energy).toBe("lively");
    expect(stageRuleAt(custom, at(3)).energy).toBe("asleep");
    expect(loadConfig({ STAGE_SCHEDULE: "07:00 awake calm day; 20:00 lively playful party" }).stageRules).toHaveLength(2);
  });

  it("rejects malformed schedules with a readable message", () => {
    expect(() => parseStageSchedule("")).toThrow(/no entries/);
    expect(() => parseStageSchedule("25:00 awake calm x")).toThrow(/invalid time/);
    expect(() => parseStageSchedule("07:00 hyper calm x")).toThrow(/energy/);
    expect(() => parseStageSchedule("07:00 awake grumpy x")).toThrow(/mood/);
    expect(() => parseStageSchedule("07:00 awake calm " + "x".repeat(41))).toThrow(/reason/);
    expect(() => parseStageSchedule("07:00 awake calm a; 07:00 asleep sleepy b")).toThrow(/same time/);
    expect(() => loadConfig({ STAGE_SCHEDULE: "nonsense" })).toThrow(ConfigError);
  });

  it("StageClock: keeps ts until the stage really changes, then reports the change", () => {
    const c = clock(at(16, 50));
    const sc = new StageClock(rules, c.now);
    const first = sc.update();
    expect(first.changed).toBe(true);
    expect(first.stage).toMatchObject({ energy: "awake", source: "rules", ts: at(16, 50) });
    c.advance(5 * 60_000);
    const same = sc.update();
    expect(same.changed).toBe(false);
    expect(same.stage.ts).toBe(at(16, 50));
    c.set(at(17, 1));
    const lively = sc.update();
    expect(lively.changed).toBe(true);
    expect(lively.stage).toMatchObject({ energy: "lively", mood: "playful", ts: at(17, 1) });
  });

  it("the model or weather stage hook is not implemented and does not reach the network", async () => {
    await expect(chooseStageWithModel({ localTime: new Date() })).rejects.toThrow(/not implemented/);
  });
});
