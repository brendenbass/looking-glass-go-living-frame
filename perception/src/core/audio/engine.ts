/**
 * AudioCore: the pure, browser-free heart of the microphone pipeline. It takes per-hop level
 * statistics from the AudioWorklet and classifier results (category names and scores), and
 * produces:
 *  - a continuous `sound` state { level, speaking } for ViewerState (reflexes), and
 *  - discrete `sound` events (and, only if enabled, `heard` events).
 * It owns no timers and never sees raw audio, so it is fully testable with synthetic input.
 *
 * Rules:
 *  - The classifier is asked to run at most every classifyEveryMs, never while the room is
 *    silent (wantsClassification).
 *  - Each label is debounced by LabelTracker (minimum duration, re-arm after absence,
 *    per-label cooldown). Speech re-arms only after a quiet spell, so talking produces one
 *    `sound: speech` per conversation start.
 *  - `loud_noise` is a sudden jump far above the noise floor that the classifier does not
 *    name within recognizeWindowMs (any contract label above its threshold counts as named).
 *    Onsets while voice activity is already on (the next syllable) are ignored.
 *  - `speaking` is the voice-band activity flag, vetoed when a fresh classification says the
 *    sound is clearly not speech (music, a clap...).
 */

import type { PerceptionEvent, SoundLabel } from "../../protocol";
import type { DeepPartial } from "../config";
import { roundTo } from "../geometry";
import { resolveAudioCoreConfig, type AudioCoreConfig } from "./config";
import { HeardGate } from "./heard";
import { CLASS_LABELS, LabelMapper, LabelTracker, type CategoryScore } from "./labels";
import { LevelMeter } from "./level";

export interface AudioSinks {
  onEvent?: (event: PerceptionEvent) => void;
}

/** The ViewerState.sound shape. */
export interface SoundState {
  level: number;
  speaking: boolean;
}

const SPEECH_SLOT = CLASS_LABELS.indexOf("speech");

export class AudioCore {
  readonly cfg: AudioCoreConfig;
  readonly meter: LevelMeter;
  /** Reused output object for ViewerState.sound. */
  readonly sound: SoundState = { level: 0, speaking: false };
  /** Latest score per CLASS_LABELS slot (0 when not classified recently). */
  readonly labelScores: Float32Array;
  /** Top raw classifier classes of the latest classification (for the demo). */
  topClasses: ReadonlyArray<CategoryScore> = [];
  readonly trackers: LabelTracker[];
  readonly heard: HeardGate;
  /** Set by the browser layer: whether a classifier is loaded and running. */
  classifierReady = false;
  /** Whether `heard` events may be produced (the recogniser is enabled and local). */
  heardEnabled = false;
  lastHopTs = -Infinity;
  lastClassifyTs = -Infinity;
  /** Classifications that were due but skipped because the room was silent. */
  skippedSilent = 0;

  private readonly sinks: AudioSinks;
  private readonly mapper: LabelMapper;
  private nextClassifyTs = 0;
  private wasDueWhileSilent = false;
  private pendingLoudTs = Number.NaN;
  private pendingLoudJump = 0;
  private pendingLoudRecognised = false;
  private lastLoudTs = -Infinity;
  private lastSpeechScore = 1;
  private lastClassResultTs = -Infinity;
  private lastSoundTs = -Infinity;

  constructor(config?: DeepPartial<AudioCoreConfig> | AudioCoreConfig, sinks: AudioSinks = {}) {
    this.cfg = resolveAudioCoreConfig(config as DeepPartial<AudioCoreConfig>);
    this.sinks = sinks;
    this.meter = new LevelMeter(this.cfg.level);
    this.mapper = new LabelMapper(this.cfg.labels);
    this.labelScores = new Float32Array(CLASS_LABELS.length);
    this.trackers = CLASS_LABELS.map((l) => new LabelTracker(l, this.cfg.labels[l], this.cfg.releaseRatio, this.cfg.continueGapMs));
    this.heard = new HeardGate(this.cfg.heard);
  }

  reset(): void {
    this.meter.reset();
    this.sound.level = 0;
    this.sound.speaking = false;
    this.labelScores.fill(0);
    this.topClasses = [];
    for (const t of this.trackers) t.reset();
    this.heard.reset();
    this.lastHopTs = -Infinity;
    this.lastClassifyTs = -Infinity;
    this.nextClassifyTs = 0;
    this.pendingLoudTs = Number.NaN;
    this.lastLoudTs = -Infinity;
    this.lastSpeechScore = 1;
    this.lastClassResultTs = -Infinity;
    this.lastSoundTs = -Infinity;
    this.skippedSilent = 0;
  }

  /** True when no audio has arrived for stallMs. */
  stalledAt(now: number): boolean {
    return now - this.lastHopTs > this.cfg.stallMs;
  }

  /** Whether the heard recogniser should be running (someone made a sound recently). */
  shouldListen(now: number): boolean {
    return this.heardEnabled && now - this.lastSoundTs <= this.cfg.heard.listenHoldMs;
  }

  // -----------------------------------------------------------------------------------------

  /** One hop of level statistics (about every 21 ms). */
  ingestHop(ts: number, rms: number, peak: number, rmsVoice: number): void {
    this.lastHopTs = ts;
    const m = this.meter;
    m.update(ts, rms, peak, rmsVoice);
    if (!m.silent) this.lastSoundTs = ts;

    // speaking: voice-band activity unless a fresh classification clearly says "not speech".
    const veto =
      this.classifierReady &&
      ts - this.lastClassResultTs <= this.cfg.speakingVeto.freshMs &&
      this.lastSpeechScore < this.cfg.speakingVeto.speechBelow;
    this.sound.level = roundTo(m.level, 3);
    this.sound.speaking = m.voiceActive && !veto;
    if (this.heardEnabled) this.heard.setSpeaking(ts, this.sound.speaking);

    // A sudden onset, unless it is just the next syllable of someone already talking.
    if (m.onset && !m.voiceActive && Number.isNaN(this.pendingLoudTs)) {
      this.pendingLoudTs = ts;
      this.pendingLoudJump = m.onsetJumpDb;
      this.pendingLoudRecognised = false;
    }
    this.tick(ts);
  }

  /**
   * Whether the classifier should run now. Counts a skipped run when it is due but the room
   * is silent. Call markClassified(ts) when a run is started.
   */
  wantsClassification(ts: number): boolean {
    if (!this.classifierReady || ts < this.nextClassifyTs) return false;
    if (this.meter.silent) {
      if (!this.wasDueWhileSilent) {
        this.wasDueWhileSilent = true;
        this.skippedSilent++;
      }
      return false;
    }
    return true;
  }

  markClassified(ts: number): void {
    this.lastClassifyTs = ts;
    this.nextClassifyTs = ts + this.cfg.classifyEveryMs;
    this.wasDueWhileSilent = false;
  }

  /** Classifier output for the window ending at ts. */
  ingestClassification(ts: number, categories: ReadonlyArray<CategoryScore>): void {
    this.mapper.map(categories, this.labelScores);
    this.topClasses = topN(categories, 3);
    this.lastClassResultTs = ts;
    this.lastSpeechScore = this.labelScores[SPEECH_SLOT]!;
    if (this.heardEnabled) this.heard.addSpeechScore(ts, this.lastSpeechScore);

    for (let i = 0; i < this.trackers.length; i++) {
      const tr = this.trackers[i]!;
      const score = this.labelScores[i]!;
      const fired = tr.update(ts, score);
      const rule = this.cfg.labels[tr.label as Exclude<SoundLabel, "loud_noise">];
      // A pending loud onset that the classifier can name (any label above its threshold in a
      // window that contains the onset) is not a "loud_noise".
      if (!Number.isNaN(this.pendingLoudTs) && ts >= this.pendingLoudTs && (fired || score >= rule.threshold)) {
        this.pendingLoudRecognised = true;
      }
      if (fired) this.emit({ type: "sound", ts, label: tr.label, confidence: roundTo(score, 2) });
    }
    this.tick(ts);
  }

  /** A final result from the on-device recogniser (only used when heardEnabled). */
  ingestTranscript(ts: number, text: string, confidence: number): void {
    if (this.heardEnabled) this.heard.addFinal(ts, text, confidence);
  }

  /** Time-based work: deciding pending loud noises and releasing heard text. */
  tick(ts: number): void {
    if (!Number.isNaN(this.pendingLoudTs)) {
      const wait = this.classifierReady ? this.cfg.loudNoise.recognizeWindowMs : 0;
      if (this.pendingLoudRecognised) {
        this.pendingLoudTs = Number.NaN;
      } else if (ts - this.pendingLoudTs >= wait) {
        const at = this.pendingLoudTs;
        this.pendingLoudTs = Number.NaN;
        if (at - this.lastLoudTs >= this.cfg.loudNoise.cooldownMs) {
          this.lastLoudTs = at;
          // 20 dB above the floor -> 0.5, 40 dB or more -> 1.
          const confidence = roundTo(Math.min(1, Math.max(0.5, 0.5 + (this.pendingLoudJump - 20) / 40)), 2);
          this.emit({ type: "sound", ts, label: "loud_noise", confidence });
        }
      }
    }
    if (this.heardEnabled) {
      const text = this.heard.poll(ts, this.classifierReady);
      if (text) this.emit({ type: "heard", ts, text });
    }
  }

  private emit(e: PerceptionEvent): void {
    this.sinks.onEvent?.(e);
  }
}

function topN(categories: ReadonlyArray<CategoryScore>, n: number): CategoryScore[] {
  const out: CategoryScore[] = [];
  for (const c of categories) {
    if (out.length < n) out.push({ categoryName: c.categoryName, score: c.score });
    else if (c.score > out[n - 1]!.score) out[n - 1] = { categoryName: c.categoryName, score: c.score };
    else continue;
    out.sort((a, b) => b.score - a.score);
  }
  return out;
}
