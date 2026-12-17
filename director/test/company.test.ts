/**
 * Company behaviour and the activity level (PLAN-activity.md parts 1 and 2), replayed on a fake
 * clock and counted. PRINT_COMPANY_COUNTS=1 prints the tables the orchestrator asked for.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIVITY, TAPER, companyWindows, isEngagement, taperFactor } from "../src/activity.ts";
import { DEFAULT_GATING } from "../src/config.ts";
import { expectedPlaybackMs } from "../src/playback.ts";
import { ACTIVITY_LEVELS } from "../src/protocol.ts";
import type { ActivityLevel, PerceptionEvent } from "../src/protocol.ts";
import { COMPANY_AWAY_S, DEFAULT_ROAM, ROAM_GAP_MOOD, ROAM_GAP_S, Roamer, companyGapS } from "../src/roam.ts";
import { checkBeat } from "../src/validateBeat.ts";
import { cleanupTmp, makeTmpDir, stageOf } from "./helpers.ts";
import { buildReplay, runReplay, seeded } from "./replay.ts";
import type { Replay, ScheduledEvent, SentBeat } from "./replay.ts";

const PRINT = process.env.PRINT_COMPANY_COUNTS === "1";
const S = 1000;
const MIN = 60_000;
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

let dir: string;
beforeEach(() => {
  dir = makeTmpDir();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
  cleanupTmp(dir);
});

const advance = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
};

// ---- events ----
const PERSON = 1;
const person = (facing: boolean) => ({ id: PERSON, angleDeg: 4, distanceM: 1.8, facing });
const entered = (ts: number): PerceptionEvent => ({ type: "person_entered", ts, count: 1, person: person(true) });
const lingering = (facing: boolean, seconds: number) => (ts: number): PerceptionEvent => ({ type: "person_lingering", ts, seconds, person: person(facing) });
const waveEv = (ts: number): PerceptionEvent => ({ type: "gesture", ts, gesture: "wave", person: person(true) });
const speech = (ts: number): PerceptionEvent => ({ type: "sound", ts, label: "speech", confidence: 0.9 });
const left = (ts: number): PerceptionEvent => ({ type: "person_left", ts, count: 0, personId: PERSON, visitSeconds: 600 });

/** The page's lingering events: 8 s after someone appears, then every 60 s. */
function lingerings(facing: boolean, untilMs: number): ScheduledEvent[] {
  const ev: ScheduledEvent[] = [];
  for (let t = 8 * S; t < untilMs; t += 60 * S) ev.push({ atMs: t, make: lingering(facing, t / 1000) });
  return ev;
}

/** One engaged person for 10 minutes: arrives, lingers facing the frame, waves at 3:00 and 7:00, leaves at 10:00. */
function engagedVisit(): ScheduledEvent[] {
  return [{ atMs: 1 * S, make: entered }, ...lingerings(true, 10 * MIN).map((e) => ({ ...e, atMs: e.atMs + S })), { atMs: 3 * MIN, make: waveEv }, { atMs: 7 * MIN, make: waveEv }, { atMs: 10 * MIN, make: left }];
}

/** Someone who arrives and then never engages for two hours: lingering not facing, a television talking every 15 s. */
function tvStay(hours: number): ScheduledEvent[] {
  const ev: ScheduledEvent[] = [{ atMs: 1 * S, make: entered }, ...lingerings(false, hours * 3600_000).map((e) => ({ ...e, atMs: e.atMs + S }))];
  for (let t = 6 * S; t < hours * 3600_000; t += 15 * S) ev.push({ atMs: t, make: speech });
  return ev;
}

// ---- counting ----
type Kind = "gesture" | "walk" | "home" | "float" | "hop" | "return" | "other";
function kindOf(note: string): Kind {
  if (note.startsWith("company: a small gesture")) return "gesture";
  if (note.startsWith("company: a walk")) return "walk";
  if (note.startsWith("company: home")) return "home";
  if (note.startsWith("company: a float")) return "float";
  if (note.startsWith("company: a hop")) return "hop";
  if (note.startsWith("back from away")) return "return";
  return "other";
}
const unprompted = (b: SentBeat) => b.beat.inReplyTo === undefined;
const endOf = (b: SentBeat) => b.atMs + expectedPlaybackMs(b.beat);

/** The longest stretch with nothing playing, between `from` and `to` (ms after the start). */
function longestQuiet(sent: SentBeat[], from: number, to: number): number {
  let last = from;
  let longest = 0;
  for (const b of sent) {
    if (b.atMs < from || b.atMs > to) continue;
    longest = Math.max(longest, b.atMs - last);
    last = Math.max(last, endOf(b));
  }
  return Math.max(longest, to - last);
}

interface Spell {
  /** From the exit having played to the beat that brought the cat back (negative: an answer turned it round before it was out). */
  goneMs: number;
  /** From the exit being sent to the return being sent (the director's belief "away"). */
  beliefMs: number;
  why: string;
  /** Came back on its own (true) or to answer someone (false). */
  onItsOwn: boolean;
}

/** Every time the cat went away with someone around, and how it came back. */
function awaySpells(r: Replay): Spell[] {
  const out: Spell[] = [];
  r.sent.forEach((b, i) => {
    const before = i === 0 ? "home" : r.sent[i - 1]!.place;
    if (b.place !== "away" || before === "away") return;
    const back = r.sent.slice(i + 1).find((x) => x.place !== "away");
    if (!back || !(b.around || back.around)) return;
    out.push({ goneMs: back.atMs - endOf(b), beliefMs: back.atMs - b.atMs, why: b.note || b.beat.inReplyTo || "", onItsOwn: back.beat.inReplyTo === undefined });
  });
  return out;
}

async function replay(level: ActivityLevel, seed: number, ms: number, events: ScheduledEvent[], schedule?: string): Promise<Replay> {
  const opts: NonNullable<Parameters<typeof buildReplay>[1]> = { seed, director: { activity: level } };
  if (schedule) opts.schedule = schedule;
  const r = buildReplay(dir, opts);
  await runReplay(r, ms, events, advance);
  return r;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const fmt = (xs: number[], digits = 1) => `${mean(xs).toFixed(digits)} (${Math.min(...xs).toFixed(digits === 0 ? 0 : 1)}-${Math.max(...xs).toFixed(digits === 0 ? 0 : 1)})`;

describe("engagement and the taper (review point 1)", () => {
  it("engaged at arrivals, approaches, gestures, heard phrases and lingering while facing; never at sounds", () => {
    const p = person(true);
    expect(isEngagement({ type: "person_entered", ts: 1, count: 1, person: p })).toBe(true);
    expect(isEngagement({ type: "person_approaching", ts: 1, person: p })).toBe(true);
    expect(isEngagement({ type: "gesture", ts: 1, gesture: "thumbs_up", person: p })).toBe(true);
    expect(isEngagement({ type: "heard", ts: 1, text: "hi" })).toBe(true);
    expect(isEngagement(lingering(true, 8)(1))).toBe(true);
    expect(isEngagement(lingering(false, 8)(1))).toBe(false);
    for (const label of ["speech", "laughter", "music", "clap", "meow"] as const) expect(isEngagement({ type: "sound", ts: 1, label, confidence: 0.9 }), label).toBe(false);
    expect(isEngagement({ type: "person_left", ts: 1, count: 0, personId: 1 })).toBe(false);
    expect(isEngagement({ type: "object_seen", ts: 1, label: "mug", confidence: 0.9 })).toBe(false);
  });

  it("full rhythm for 5 minutes, times 2.5 to 15 minutes, times 5 after (and before anyone engaged)", () => {
    expect(taperFactor(0)).toBe(1);
    expect(taperFactor(5 * MIN)).toBe(1);
    expect(taperFactor(5 * MIN + 1)).toBe(2.5);
    expect(taperFactor(15 * MIN)).toBe(2.5);
    expect(taperFactor(15 * MIN + 1)).toBe(5);
    expect(taperFactor(null)).toBe(5);
  });

  it("an engagement counts when it arrives, even when the repeat rules skip it; a sound does not", async () => {
    const r = await replay("moderate", 1, 0, []);
    const d = r.director;
    await d.handleEvent(entered(r.c.now()));
    r.c.advance(4 * MIN);
    await d.handleEvent(speech(r.c.now()));
    expect(d.engagedAgoMs()).toBe(4 * MIN);
    // Lingering while facing, 10 s after a lingering answer: skipped as a repeat, still engagement.
    await d.handleEvent(lingering(true, 240)(r.c.now()));
    r.c.advance(10 * S);
    await d.handleEvent(lingering(true, 250)(r.c.now()));
    expect(d.status().lastSkipReason).toMatch(/duplicate|person cooldown|cooldown/);
    expect(d.engagedAgoMs()).toBe(0);
  });
});

describe("the repeat windows (review point 2): shorter only with company", () => {
  it("alone, the configured windows exactly; with company the level's, tapered, never longer than alone", () => {
    const g = DEFAULT_GATING;
    for (const level of ACTIVITY_LEVELS) {
      const p = ACTIVITY[level];
      expect(companyWindows(level, 1, g)).toEqual({ repeatMs: p.repeatMs, waveRepeatMs: p.waveRepeatMs, personCooldownMs: p.personCooldownMs, globalCooldownMs: p.globalCooldownMs });
      const late = companyWindows(level, TAPER.late, g);
      expect(late.repeatMs).toBe(Math.min(p.repeatMs * 5, g.dedupWindowMs));
      expect(late.repeatMs).toBeLessThanOrEqual(g.dedupWindowMs);
      // The per-person cooldown never swallows a second wave, and the global one never blocks it.
      expect(p.personCooldownMs).toBeLessThanOrEqual(p.waveRepeatMs);
      expect(p.globalCooldownMs).toBeLessThan(p.waveRepeatMs + 15 * S);
    }
    // Settings of 0 (tests, or an owner who turned a gate off) stay 0 with company.
    expect(companyWindows("high", 1, { ...g, dedupWindowMs: 0, perPersonCooldownMs: 0, globalCooldownMs: 0 })).toEqual({ repeatMs: 0, waveRepeatMs: 0, personCooldownMs: 0, globalCooldownMs: 0 });
  });

  it("talk in an empty room: answered once per 12 minutes at every level, as before", async () => {
    for (const level of ACTIVITY_LEVELS) {
      const ev: ScheduledEvent[] = [];
      for (let t = 30 * S; t < 30 * MIN; t += 30 * S) ev.push({ atMs: t, make: speech });
      const r = await replay(level, 2, 30 * MIN, ev);
      const answers = r.sent.filter((b) => b.beat.inReplyTo === "sound").map((b) => b.atMs);
      expect(answers, level).toEqual([30 * S, 30 * S + 12 * MIN, 30 * S + 24 * MIN]);
    }
  });

  it("with an engaged person: a wave is answered again after 60 / 30 / 15 s, the same kind after 6 / 3 / 1.5 minutes", async () => {
    for (const level of ACTIVITY_LEVELS) {
      const p = ACTIVITY[level];
      const r = await replay(level, 3, 0, [], undefined);
      const d = r.director;
      const answered = () => r.sent.filter((b) => b.beat.inReplyTo === "gesture").length;
      await d.handleEvent(entered(r.c.now()));
      r.c.advance(Math.max(p.personCooldownMs, p.globalCooldownMs) + 10 * S);
      await d.handleEvent(waveEv(r.c.now()));
      expect(answered(), level).toBe(1);
      r.c.advance(p.waveRepeatMs - 2 * S);
      await d.handleEvent(waveEv(r.c.now()));
      expect(answered(), `${level}: too soon`).toBe(1);
      expect(d.status().lastSkipReason).toMatch(/^duplicate \(gesture:wave/);
      r.c.advance(2 * S);
      await d.handleEvent(waveEv(r.c.now()));
      expect(answered(), `${level}: after the wave window`).toBe(2);
      // The same kind (lingering while facing): again only after the level's repeat window.
      const lingerAnswers = () => r.sent.filter((b) => b.beat.inReplyTo === "person_lingering").length;
      r.c.advance(Math.max(p.personCooldownMs, p.globalCooldownMs) + 10 * S);
      await d.handleEvent(lingering(true, 100)(r.c.now()));
      expect(lingerAnswers(), level).toBe(1);
      r.c.advance(p.repeatMs - 5 * S);
      await d.handleEvent(lingering(true, 200)(r.c.now()));
      expect(lingerAnswers(), `${level}: too soon`).toBe(1);
      r.c.advance(5 * S);
      await d.handleEvent(lingering(true, 300)(r.c.now()));
      expect(lingerAnswers(), `${level}: after the repeat window`).toBe(2);
    }
  });
});

describe("the company rhythm", () => {
  it("a 10-minute visit by one engaged person: unprompted things, answers, the longest stretch with nothing", async () => {
    const rows: string[] = [];
    for (const level of ACTIVITY_LEVELS) {
      const things: number[] = [];
      const answers: number[] = [];
      const quiet: number[] = [];
      const kinds: Record<Kind, number> = { gesture: 0, walk: 0, home: 0, float: 0, hop: 0, return: 0, other: 0 };
      for (const seed of SEEDS) {
        const r = await replay(level, seed, 10 * MIN + 5 * S, engagedVisit());
        const inVisit = r.sent.filter((b) => b.atMs >= 1 * S && b.atMs < 10 * MIN);
        const u = inVisit.filter(unprompted);
        for (const b of u) kinds[kindOf(b.note)]++;
        things.push(u.length);
        answers.push(inVisit.length - u.length);
        quiet.push(longestQuiet(inVisit, 1 * S, 10 * MIN) / 1000);
        for (const b of r.sent) expect(checkBeat(b.beat)).toBeNull();
        for (const b of u) expect(b.beat.source).toBe("mock");
        expect(kinds.other, "every unprompted thing with company is a company move or a return").toBe(0);
      }
      const n = SEEDS.length;
      const k = Object.entries(kinds).filter(([key, v]) => v > 0 && key !== "other").map(([key, v]) => `${key} ${(v / n).toFixed(1)}`).join(", ");
      rows.push(`${level.padEnd(8)} | unprompted ${fmt(things)} [${k}] | answers ${fmt(answers)} | longest with nothing ${fmt(quiet, 0)} s`);
      if (level === "low") {
        expect(kinds.walk + kinds.float + kinds.hop + kinds.return).toBe(0);
        expect(mean(things)).toBeGreaterThanOrEqual(1.5);
        expect(mean(things)).toBeLessThanOrEqual(5);
      }
      if (level === "moderate") {
        expect(mean(things)).toBeGreaterThanOrEqual(5);
        expect(mean(things)).toBeLessThanOrEqual(12);
      }
      if (level === "high") {
        expect(mean(things)).toBeGreaterThanOrEqual(9);
        expect(kinds.hop).toBeGreaterThan(0);
      }
      // Every level answers both waves and the arrival.
      expect(Math.min(...answers), level).toBeGreaterThanOrEqual(3);
    }
    if (PRINT) console.log(`\n10-minute engaged visit, ${SEEDS.length} seeds, mean (min-max):\n${rows.join("\n")}`);
  }, 120_000);

  it("two hours with someone who never engages (a television talking): it settles to about the alone rhythm", async () => {
    const rows: string[] = [];
    const per10 = (sent: SentBeat[], from: number, to: number, pick: (b: SentBeat) => boolean) => (sent.filter((b) => b.atMs >= from && b.atMs < to && pick(b)).length * 10 * MIN) / (to - from);
    const means: Record<string, number[]> = {};
    for (const level of ACTIVITY_LEVELS) {
      const a: number[] = [];
      const b: number[] = [];
      const c: number[] = [];
      const ans: number[] = [];
      const ansLate: number[] = [];
      const talkLate: number[] = [];
      for (const seed of SEEDS.slice(0, 10)) {
        const r = await replay(level, seed, 2 * 3600_000, tvStay(2));
        a.push(per10(r.sent, 1 * S, 5 * MIN + S, unprompted));
        b.push(per10(r.sent, 5 * MIN + S, 15 * MIN + S, unprompted));
        c.push(per10(r.sent, 15 * MIN + S, 120 * MIN, unprompted));
        ans.push(per10(r.sent, 1 * S, 15 * MIN + S, (x) => !unprompted(x)));
        ansLate.push(per10(r.sent, 15 * MIN + S, 120 * MIN, (x) => !unprompted(x)));
        talkLate.push(per10(r.sent, 15 * MIN + S, 120 * MIN, (x) => x.beat.inReplyTo === "sound"));
      }
      means[level] = [mean(a), mean(b), mean(c)];
      rows.push(`${level.padEnd(8)} | unprompted per 10 min: first 5 min ${fmt(a)}, 5-15 min ${fmt(b)}, after ${fmt(c)} | answers per 10 min: first 15 min ${fmt(ans)}, after ${fmt(ansLate)} (talk ${fmt(talkLate)})`);
      // It settles (moderate and high: the first five minutes are the busiest, the rest the
      // stillest), but never below the empty-room rhythm: at low the cap makes the settled rate the
      // alone one (awake calm, gestures only: about 2 per 10 minutes).
      if (level !== "low") expect(mean(a), level).toBeGreaterThan(mean(c) * 1.5);
      expect(mean(b), level).toBeGreaterThan(mean(c) * 0.9);
      expect(mean(c), level).toBeGreaterThanOrEqual(1.8);
      // After a quarter of an hour the television's talk, and the not-facing lingering, are each
      // answered once per repeat window times 5, at most the alone 12 minutes (low and moderate:
      // 12 minutes, as alone; high: 7.5 minutes).
      const lateWindowMin = Math.min(ACTIVITY[level].repeatMs * TAPER.late, DEFAULT_GATING.dedupWindowMs) / MIN;
      expect(mean(talkLate), level).toBeLessThanOrEqual(10 / lateWindowMin + 0.05);
      expect(mean(ansLate), level).toBeLessThanOrEqual((2 * 10) / lateWindowMin + 0.1);
    }
    // Moderate settles to about the alone rhythm (awake calm alone: about 2.8 per 10 minutes, walks home and returns included, in the recorded runs).
    expect(means.moderate![2]).toBeGreaterThan(1);
    expect(means.moderate![2]).toBeLessThan(3.5);
    if (PRINT) console.log(`\nTwo hours, someone who never engages (lingering not facing, TV talk every 15 s), 10 seeds, mean (min-max):\n${rows.join("\n")}`);
  }, 300_000);

  it("stage energy: asleep nothing, drowsy slower, lively quicker", async () => {
    const count = async (schedule: string) => {
      let n = 0;
      for (const seed of SEEDS.slice(0, 8)) {
        const ev: ScheduledEvent[] = [{ atMs: 1 * S, make: entered }, ...lingerings(true, 30 * MIN).map((e) => ({ ...e, atMs: e.atMs + S }))];
        const r = await replay("moderate", seed, 30 * MIN, ev, schedule);
        n += r.sent.filter((b) => unprompted(b) && kindOf(b.note) !== "other").length;
      }
      return n;
    };
    const lively = await count("00:00 lively playful test");
    const awake = await count("00:00 awake calm test");
    const drowsy = await count("00:00 drowsy calm test");
    const asleep = await count("00:00 asleep sleepy test");
    if (PRINT) console.log(`\nEngaged half hour at moderate, unprompted company things over 8 seeds: lively ${lively}, awake ${awake}, drowsy ${drowsy}, asleep ${asleep}`);
    expect(lively).toBeGreaterThan(awake);
    expect(awake).toBeGreaterThan(drowsy);
    expect(asleep).toBe(0);
  }, 120_000);

  it("with someone around it is never quieter than alone: the company gap is capped at the alone gap for the stage", () => {
    const awake = stageOf("awake");
    // Low after the taper: the alone rhythm (awake calm 180-360 s), not 10-20 minutes.
    expect(companyGapS("low", TAPER.late, awake)).toEqual([180, 360]);
    expect(companyGapS("low", TAPER.mid, awake)).toEqual([180, 360]);
    expect(companyGapS("low", 1, awake)).toEqual([120, 240]);
    expect(companyGapS("moderate", TAPER.late, awake)).toEqual([180, 360]);
    expect(companyGapS("high", TAPER.late, awake)).toEqual([100, 225]);
    // The cap follows the stage's energy and mood (lively playful alone: 67.5-135 s) and ROAM_GAP_SCALE.
    expect(companyGapS("low", 1, stageOf("lively", 0, "playful"))).toEqual([67.5, 135]);
    expect(companyGapS("low", TAPER.late, awake, 0.5)).toEqual([90, 180]);
    expect(companyGapS("high", 1, stageOf("drowsy"))).toEqual([30, 67.5]);
    expect(companyGapS("high", 1, stageOf("asleep"))).toBeNull();
    for (const level of ACTIVITY_LEVELS) {
      for (const taper of [1, TAPER.mid, TAPER.late]) {
        for (const energy of ["drowsy", "awake", "lively"] as const) {
          for (const mood of ["calm", "curious", "playful", "sleepy", "wary"] as const) {
            const [lo, hi] = companyGapS(level, taper, stageOf(energy, 0, mood))!;
            const alone = ROAM_GAP_S[energy]!;
            expect(lo).toBeLessThanOrEqual(alone[0] * ROAM_GAP_MOOD[mood]);
            expect(hi).toBeLessThanOrEqual(alone[1] * ROAM_GAP_MOOD[mood]);
            expect(lo).toBeLessThanOrEqual(hi);
          }
        }
      }
    }
  });

  it("away from home with company it mostly comes home first", () => {
    const counts: Record<string, number> = {};
    for (let i = 0; i < 400; i++) {
      let t = 0;
      const r = new Roamer(DEFAULT_ROAM, () => t, seeded(i + 1));
      r.place = "back";
      const input = { stage: stageOf("awake"), someoneAround: true, company: { level: "high" as const, engagedAgoMs: 0 }, lastActivityAt: 0, beatPlaying: false, cooldownRemainingMs: 0, settle: false };
      expect(r.due(input)).toBeNull();
      t = 10 * MIN;
      const plan = r.due(input);
      counts[plan!.kind] = (counts[plan!.kind] ?? 0) + 1;
    }
    expect(counts.go_home!).toBeGreaterThan(280);
    expect(counts.go_home! + (counts.small ?? 0)).toBe(400);
  });

  it("never starts while a beat is playing, being answered or waiting for the cooldown", async () => {
    const r = await replay("high", 4, 0, []);
    const d = r.director;
    await d.handleEvent(entered(r.c.now()));
    const n = r.sent.length;
    // The greeting is still playing (no beat_done): nothing unprompted, however long the gap.
    r.c.advance(2 * S);
    await d.roamTick();
    expect(r.sent.length).toBe(n);
    d.beatDone(r.sent[0]!.beat.id);
    // The global cooldown after the answer is running: nothing.
    expect(d.cooldownRemainingMs()).toBeGreaterThan(0);
    await d.roamTick();
    expect(r.sent.length).toBe(n);
    // An event waiting for the cooldown: nothing either.
    r.c.advance(ACTIVITY.high.globalCooldownMs - 5 * S);
    await d.handleEvent(speech(r.c.now()));
    expect(d.pendingEvent?.type).toBe("sound");
    r.c.advance(60 * S);
    await d.roamTick();
    expect(r.sent.length).toBe(n);
  });
});

describe("the wall hop is out and back: never away long while someone is around", () => {
  it(`a hop with someone present is back within ${COMPANY_AWAY_S[1] + 5} s of being gone, and never away longer than that`, async () => {
    const spells: Spell[] = [];
    for (const level of ACTIVITY_LEVELS) {
      for (const seed of SEEDS) {
        const ev: ScheduledEvent[] = [{ atMs: 1 * S, make: entered }, ...lingerings(true, 60 * MIN).map((e) => ({ ...e, atMs: e.atMs + S }))];
        for (const r of [await replay(level, seed, 60 * MIN, ev, "00:00 lively playful test"), await replay(level, seed, 20 * MIN, tvStay(1 / 3))]) spells.push(...awaySpells(r));
      }
    }
    const hops = spells.filter((s) => s.why.startsWith("company: a hop"));
    const ownHops = hops.filter((s) => s.onItsOwn);
    if (PRINT) {
      const g = ownHops.map((s) => s.goneMs / 1000);
      const cut = hops.filter((s) => !s.onItsOwn);
      console.log(
        `\nAway with someone around: ${spells.length} spells, ${hops.length} of them hops. ${ownHops.length} hops came back on their own, gone ${Math.min(...g)}-${Math.max(...g)} s (mean ${mean(g).toFixed(1)}); ` +
          `${cut.length} were brought back sooner to answer someone (gone ${Math.min(...cut.map((s) => s.goneMs / 1000))} to ${Math.max(...cut.map((s) => s.goneMs / 1000))} s; below 0 the answer turned the cat round before it was out). ` +
          `Longest gone of any spell: ${Math.max(...spells.map((s) => s.goneMs / 1000))} s; the director's belief "away" (exit sent to return sent) at most ${Math.max(...spells.map((s) => s.beliefMs / 1000))} s.`,
      );
    }
    expect(ownHops.length).toBeGreaterThan(20);
    for (const s of spells) expect(s.goneMs, s.why).toBeLessThanOrEqual(15 * S);
    for (const s of ownHops) expect(s.goneMs).toBeGreaterThanOrEqual(COMPANY_AWAY_S[0] * S);
  }, 300_000);

  it("a fright with someone around: back within 15 s, even while a wave waits for the cooldown", async () => {
    // rng 0.9 and a wary stage: the bang sends the cat out through the right wall (as in roam.test.ts).
    const r = buildReplay(dir, { schedule: "00:00 awake wary test", director: { rng: () => 0.9, activity: "moderate" } });
    const ev: ScheduledEvent[] = [
      { atMs: 1 * S, make: entered },
      { atMs: 40 * S, make: (ts) => ({ type: "sound", ts, label: "loud_noise", confidence: 0.9 }) },
    ];
    await runReplay(r, 50 * S, ev, advance);
    const exit = r.sent.find((b) => b.place === "away")!;
    expect(exit.beat.steps.map((s) => s.action)).toEqual(["startle", "leave_right"]);
    expect(r.director.roamer.away?.reason).toBe("fright");
    // The page reports the exit done at the first whole second after it played; the cooldown runs from then.
    const goneAt = endOf(exit);
    const cooldownEnds = Math.ceil(goneAt / S) * S + ACTIVITY.moderate.globalCooldownMs;
    // The first 5 s tick after the cap (gone + 10 s), and a wave one second before it, held for the cooldown.
    const tickAt = Math.ceil((goneAt + COMPANY_AWAY_S[1] * S) / (5 * S)) * 5 * S;
    const waveAt = tickAt - S;
    expect(cooldownEnds - waveAt).toBeGreaterThan(0);
    expect(cooldownEnds - waveAt).toBeLessThanOrEqual(DEFAULT_GATING.pendingMaxWaitMs);
    await runReplay(r, waveAt - r.elapsed, [{ atMs: waveAt, make: waveEv }], advance);
    expect(r.director.pendingEvent?.type).toBe("gesture");
    // The cat still comes back on time (without the wave), then answers the wave when the cooldown ends.
    await runReplay(r, 20 * S, [], advance);
    const back = r.sent.find((b) => b.atMs > exit.atMs && b.place !== "away")!;
    expect(back.beat.inReplyTo).toBeUndefined();
    expect(back.atMs).toBe(tickAt);
    expect(back.atMs - goneAt).toBeLessThanOrEqual(15 * S);
    expect(r.sent.some((b) => b.beat.inReplyTo === "gesture" && b.atMs > back.atMs)).toBe(true);
  });

  it("alone, a cat that wandered off stays away its usual minutes", async () => {
    const r = new Roamer(DEFAULT_ROAM, () => 0, () => 0.5);
    r.recordBeat([{ action: "leave_left", mood: "calm", lookAt: "away" }], { expectedMs: 6000, reason: "roam", stage: stageOf("awake"), unprompted: true });
    expect(r.away!.returnAt).toBe(6000 + 180_000);
    r.recordBeat([{ action: "enter_left", mood: "calm", lookAt: "away" }], { expectedMs: 8000, reason: "roam", stage: stageOf("awake"), unprompted: true });
    r.recordBeat([{ action: "leave_left", mood: "calm", lookAt: "away" }], { expectedMs: 6000, reason: "hop", stage: stageOf("awake"), unprompted: true, company: true });
    expect(r.away!.returnAt).toBe(6000 + 8000);
  });
});
