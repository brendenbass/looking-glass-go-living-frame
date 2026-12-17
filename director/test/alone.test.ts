/**
 * The empty room is exactly as before the company behaviour and the activity level (28 Nov 2026).
 *
 * `fixtures/alone-baseline.json` was recorded from the code before those changes (git a6aee67) by
 * running this file with RECORD_ALONE_BASELINE=1. Each scenario replays the same seeded hours on a
 * fake clock and must send exactly the same beats, at the same moments, with the same steps,
 * timing, notes and places, at every activity level.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIVITY_LEVELS } from "../src/protocol.ts";
import type { PerceptionEvent } from "../src/protocol.ts";
import { DEFAULT_STAGE_SCHEDULE } from "../src/stage.ts";
import { cleanupTmp, makeTmpDir } from "./helpers.ts";
import { buildReplay, record, runReplay } from "./replay.ts";
import type { Replay, ScheduledEvent } from "./replay.ts";

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "alone-baseline.json");
const RECORD = process.env.RECORD_ALONE_BASELINE === "1";

const MIN = 60_000;
const sound = (label: Extract<PerceptionEvent, { type: "sound" }>["label"]) => (ts: number): PerceptionEvent => ({ type: "sound", ts, label, confidence: 0.9 });

/** An hour of sounds in an empty room: talk every 90 s, a doorbell, music, a bang, a heard phrase, a stray departure. */
function soundsHour(): ScheduledEvent[] {
  const ev: ScheduledEvent[] = [];
  for (let t = 30_000; t < 60 * MIN; t += 90_000) ev.push({ atMs: t, make: sound("speech") });
  ev.push({ atMs: 10 * MIN, make: sound("doorbell") });
  ev.push({ atMs: 20 * MIN + 7000, make: sound("music") });
  ev.push({ atMs: 25 * MIN, make: sound("doorbell") });
  ev.push({ atMs: 30 * MIN + 3000, make: (ts) => ({ type: "person_left", ts, count: 0, personId: 3 }) });
  ev.push({ atMs: 40 * MIN + 1000, make: sound("loud_noise") });
  ev.push({ atMs: 50 * MIN + 2000, make: (ts) => ({ type: "heard", ts, text: "is anyone home" }) });
  return ev;
}

interface Scenario {
  name: string;
  schedule?: string;
  start?: number;
  seed: number;
  hours: number;
  events?: () => ScheduledEvent[];
}

const SCENARIOS: Scenario[] = [
  ...[1, 2, 3, 4, 5].map((seed) => ({ name: `awake hour, seed ${seed}`, seed, hours: 1 })),
  { name: "day, 14:00 to 20:00 (awake, lively, awake curious)", schedule: DEFAULT_STAGE_SCHEDULE, start: new Date(2026, 10, 26, 14, 0, 0).getTime(), seed: 11, hours: 6 },
  { name: "evening into night, 21:00 to 00:00 (drowsy, asleep)", schedule: DEFAULT_STAGE_SCHEDULE, start: new Date(2026, 10, 26, 21, 0, 0).getTime(), seed: 3, hours: 3 },
  { name: "lively hour", schedule: "00:00 lively playful test", seed: 9, hours: 1 },
  { name: "an hour of sounds in an empty room", seed: 5, hours: 1, events: soundsHour },
];

let dir: string;
beforeEach(() => {
  dir = makeTmpDir();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
  cleanupTmp(dir);
});

type ReplayOpts = NonNullable<Parameters<typeof buildReplay>[1]>;

async function replay(s: Scenario, director?: ReplayOpts["director"]): Promise<Replay> {
  const opts: ReplayOpts = { seed: s.seed };
  if (s.schedule) opts.schedule = s.schedule;
  if (s.start) opts.start = s.start;
  if (director) opts.director = director;
  const r = buildReplay(dir, opts);
  await runReplay(r, s.hours * 3600_000, s.events?.() ?? [], async (ms) => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  return r;
}

describe("the empty room is exactly as before", () => {
  if (RECORD) {
    it("records the baseline (RECORD_ALONE_BASELINE=1)", async () => {
      const out: Record<string, unknown> = { recorded: process.env.RECORD_NOTE ?? "", scenarios: {} };
      for (const s of SCENARIOS) (out.scenarios as Record<string, unknown>)[s.name] = record(await replay(s));
      fs.mkdirSync(path.dirname(FIXTURE), { recursive: true });
      fs.writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + "\n");
    }, 120_000);
    return;
  }

  const baseline = JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as { scenarios: Record<string, ReturnType<typeof record>> };
  for (const s of SCENARIOS) {
    it(`${s.name}: the same beats, moments, steps and places at every activity level`, async () => {
      const expected = baseline.scenarios[s.name];
      expect(expected, "scenario missing from the fixture").toBeDefined();
      expect(expected!.length).toBeGreaterThan(0);
      for (const activity of ACTIVITY_LEVELS) {
        const r = await replay(s, { activity });
        expect(r.sent.every((b) => !b.around), "nobody was around").toBe(true);
        expect(record(r), activity).toEqual(expected);
      }
    }, 60_000);
  }
});
