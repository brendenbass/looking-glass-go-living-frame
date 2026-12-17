/**
 * Replays a stretch of time on a fake clock: events at given moments, the page's beat_done after
 * each beat's expected playback, and the director's 5 s tick. Used to record and compare the
 * empty-room behaviour (alone.test.ts) and to count what the cat does with company
 * (company.test.ts). Steps are one second of fake time.
 */
import path from "node:path";
import { DEFAULT_GATING } from "../src/config.ts";
import type { DirectorConfig } from "../src/config.ts";
import { Director } from "../src/director.ts";
import { UsageLedger } from "../src/ledger.ts";
import { MemoryLog } from "../src/memory.ts";
import { expectedPlaybackMs } from "../src/playback.ts";
import type { Beat, PerceptionEvent } from "../src/protocol.ts";
import { DEFAULT_ROAM } from "../src/roam.ts";
import { parseStageSchedule } from "../src/stage.ts";
import { clock, testConfig } from "./helpers.ts";

/** mulberry32: a seeded random sequence, so long runs repeat exactly. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ScheduledEvent {
  /** Milliseconds after the replay started (whole seconds). */
  atMs: number;
  make: (ts: number) => PerceptionEvent;
}

export interface SentBeat {
  beat: Beat;
  /** Milliseconds after the replay started. */
  atMs: number;
  note: string;
  /** Where the director believes the cat is once the beat has played. */
  place: string;
  /** Whether someone was around when it was sent. */
  around: boolean;
}

export interface Replay {
  director: Director;
  c: ReturnType<typeof clock>;
  start: number;
  sent: SentBeat[];
  /** Fake time run so far, ms. */
  elapsed: number;
}

export function buildReplay(
  dir: string,
  opts: { schedule?: string; seed?: number; start?: number; config?: Partial<DirectorConfig>; director?: Partial<ConstructorParameters<typeof Director>[0]> } = {},
): Replay {
  const c = clock(opts.start);
  const config = testConfig(dir, {
    stageRules: parseStageSchedule(opts.schedule ?? "00:00 awake calm test"),
    roam: { ...DEFAULT_ROAM },
    gating: { ...DEFAULT_GATING },
    ...opts.config,
  });
  const ledger = new UsageLedger({ filePath: path.join(dir, "usage.json"), limits: config.limits, now: c.now });
  const memory = new MemoryLog({ dir, retentionDays: 14, now: c.now });
  memory.init();
  const director = new Director({ config, ledger, memory, client: null, characterSheet: "A shy ghost cat.", now: c.now, rng: seeded(opts.seed ?? 7), ...opts.director });
  const r: Replay = { director, c, start: c.now(), sent: [], elapsed: 0 };
  director.onBeat((beat) => {
    r.sent.push({ beat, atMs: c.now() - r.start, note: director.lastBeatNote ?? "", place: director.roamer.place, around: director.someoneAround() });
  });
  return r;
}

/**
 * Runs `durationMs` more of fake time in one-second steps. Each step: the page reports done every
 * beat whose expected playback has passed (in order), events due by now are delivered, and every
 * 5 s the director's tick runs. `advanceTimers` moves vitest's fake timers along with the clock
 * (the director holds an event in a real setTimeout during the last seconds of a cooldown).
 */
export async function runReplay(r: Replay, durationMs: number, events: readonly ScheduledEvent[] = [], advanceTimers?: (ms: number) => Promise<void>): Promise<void> {
  const STEP = 1000;
  const TICK = 5000;
  const queue = [...events].filter((e) => e.atMs > r.elapsed && e.atMs <= r.elapsed + durationMs).sort((a, b) => a.atMs - b.atMs);
  let next = 0;
  let answered = r.sent.findIndex((s) => r.c.now() < s.beat.ts + expectedPlaybackMs(s.beat));
  if (answered < 0) answered = r.sent.length;
  const end = r.elapsed + durationMs;
  while (r.elapsed < end) {
    r.elapsed += STEP;
    r.c.advance(STEP);
    if (advanceTimers) await advanceTimers(STEP);
    for (; answered < r.sent.length; answered++) {
      const b = r.sent[answered]!.beat;
      if (r.c.now() >= b.ts + expectedPlaybackMs(b)) r.director.beatDone(b.id);
      else break;
    }
    while (next < queue.length && queue[next]!.atMs <= r.elapsed) {
      await r.director.handleEvent(queue[next]!.make(r.c.now()));
      next++;
    }
    if (r.elapsed % TICK === 0) await r.director.roamTick();
  }
}

/** A compact, comparable record of what was sent (for the recorded baseline). */
export function record(r: Replay): { atMs: number; inReplyTo: string | null; steps: string[]; note: string; place: string }[] {
  return r.sent.map((s) => ({
    atMs: s.atMs,
    inReplyTo: s.beat.inReplyTo ?? null,
    steps: s.beat.steps.map((st) => `${st.action}/${st.mood}/${st.lookAt}${st.delayMs !== undefined ? `+${st.delayMs}` : ""}`),
    note: s.note,
    place: s.place,
  }));
}
