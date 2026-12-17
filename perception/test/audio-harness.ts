/** Drive an AudioCore with synthetic hop levels and scripted classifier output on fake time. */

import type { PerceptionEvent } from "../src/protocol";
import type { AudioCoreConfig } from "../src/core/audio/config";
import type { DeepPartial } from "../src/core/config";
import { AudioCore } from "../src/core/audio/engine";
import { Rng } from "./synth";

export const HOP_MS = (1024 / 48000) * 1000; // 21.33 ms
export const A0 = 1_750_000_000_000;

export interface AudioFrame {
  /** Full-band level of this hop, dBFS. */
  db: number;
  /** Voice-band level, dBFS (defaults to db - 3). */
  voiceDb?: number;
}

export interface AudioScene {
  durationMs: number;
  /** Level at time t (ms since start). */
  level: (t: number) => AudioFrame;
  /** Classifier output for a window ending at t; undefined = no classifier. */
  classes?: (t: number) => Array<{ categoryName: string; score: number }>;
  /** Classifier latency, ms. */
  latencyMs?: number;
  /** Random level jitter, dB (uniform +-). */
  jitterDb?: number;
  seed?: number;
  core?: DeepPartial<AudioCoreConfig>;
  heard?: boolean;
  /** Final transcripts delivered at given times. */
  transcripts?: Array<{ t: number; text: string; confidence?: number }>;
}

export interface AudioResult {
  core: AudioCore;
  events: Array<PerceptionEvent & { t: number }>;
  classifyTimes: number[];
  /** Per-hop samples of the observable state. */
  trace: Array<{ t: number; level: number; speaking: boolean; silent: boolean; floor: number; voice: boolean }>;
}

const lin = (db: number) => 10 ** (db / 20);

export function runAudio(s: AudioScene): AudioResult {
  const events: Array<PerceptionEvent & { t: number }> = [];
  const core = new AudioCore(s.core, { onEvent: (e) => events.push({ ...e, t: Math.round(e.ts - A0) }) });
  core.classifierReady = !!s.classes;
  core.heardEnabled = !!s.heard;
  const rng = new Rng(s.seed ?? 1);
  const classifyTimes: number[] = [];
  const trace: AudioResult["trace"] = [];
  const pending: Array<{ due: number; at: number }> = [];
  const transcripts = [...(s.transcripts ?? [])];
  const latency = s.latencyMs ?? 30;

  for (let t = 0; t <= s.durationMs; t += HOP_MS) {
    const ts = A0 + t;
    const f = s.level(t);
    const j = s.jitterDb ? (rng.next() * 2 - 1) * s.jitterDb : 0;
    const db = f.db + j;
    const vdb = (f.voiceDb ?? f.db - 3) + j;
    core.ingestHop(ts, lin(db) , lin(db + 3), lin(vdb));
    if (s.classes && core.wantsClassification(ts)) {
      core.markClassified(ts);
      classifyTimes.push(Math.round(t));
      pending.push({ due: t + latency, at: t });
    }
    while (pending.length && pending[0]!.due <= t) {
      const p = pending.shift()!;
      core.ingestClassification(A0 + p.at, s.classes!(p.at));
    }
    while (transcripts.length && transcripts[0]!.t <= t) {
      const tr = transcripts.shift()!;
      core.ingestTranscript(ts, tr.text, tr.confidence ?? 1);
    }
    const m = core.meter;
    trace.push({ t, level: core.sound.level, speaking: core.sound.speaking, silent: m.silent, floor: m.floorDb, voice: m.voiceActive });
  }
  return { core, events, classifyTimes, trace };
}

export const soundEvents = (r: AudioResult) =>
  r.events.filter((e): e is Extract<PerceptionEvent, { type: "sound" }> & { t: number } => e.type === "sound");

/**
 * Speech-like level: phrases of 2 s made of syllables (on for 70% of each 250 ms), with a
 * 400 ms pause between phrases. `db` while voiced, `quiet` otherwise.
 */
export function talking(t: number, db: number, quiet: number): number {
  if (t % 2400 >= 2000) return quiet;
  return t % 250 < 175 ? db : quiet;
}
