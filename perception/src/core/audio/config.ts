/**
 * Configuration of the pure audio core: level meter, noise floor, voice activity, silence
 * gate, sound labels, loud-noise detection and the optional on-device transcript gate.
 * Times are milliseconds; levels are dB relative to full scale (dBFS) unless stated.
 */

import type { SoundLabel } from "../../protocol";
import type { DeepPartial } from "../config";
import { mergeConfig } from "../config";

export interface LevelConfig {
  /** Level smoothing on dB: fast rise, slower fall. */
  attackMs: number;
  releaseMs: number;
  /**
   * Noise floor by minimum statistics: the quietest moment of the last `floorWindowMs`, in
   * buckets of `floorBucketMs`. Speech has gaps between words, so talking does not lift the
   * floor; a fan switched on does, after about `floorWindowMs`.
   */
  floorWindowMs: number;
  floorBucketMs: number;
  /** The floor then moves toward that minimum with these time constants. */
  floorTauDownMs: number;
  floorTauUpMs: number;
  /** Smoothing of the input to the floor tracker. */
  floorInputTauMs: number;
  floorMinDb: number;
  floorMaxDb: number;
  /** level = (dB - floor - offset) / range, clamped to 0..1: relative to the room, not absolute. */
  levelOffsetDb: number;
  levelRangeDb: number;
  /** The room counts as silent when the level stays within `gateDb` of the floor for `gateHoldMs`. */
  gateDb: number;
  gateHoldMs: number;
  /** Voice activity on the 250 Hz to 3.5 kHz band: on above floor+onDb for onHoldMs, off below floor+offDb for offHangMs. */
  voiceOnDb: number;
  voiceOffDb: number;
  voiceOnHoldMs: number;
  voiceOffHangMs: number;
  voiceSmoothMs: number;
  /** A sudden sound: one hop at least jumpDb above the floor, riseDb above ~170 ms earlier, and louder than minDbfs. */
  onsetJumpDb: number;
  onsetRiseDb: number;
  onsetMinDbfs: number;
  onsetRefractoryMs: number;
}

export interface LabelRule {
  /** YAMNet display names that count as this label (matched case- and punctuation-insensitively). */
  sources: readonly string[];
  /** Score (YAMNet's per-class sigmoid, max over the sources) needed to count. */
  threshold: number;
  /** The label must stay present this long (consecutive classifications) before it fires. */
  minDurationMs: number;
  /** It must then be absent this long before a new occurrence can fire (one laugh, one song). */
  rearmMs: number;
  /** Minimum time between two events of this label. */
  cooldownMs: number;
  /** Short, sharp sounds; a recognised impulsive sound cancels a pending loud_noise. */
  impulsive: boolean;
}

export type ClassLabel = Exclude<SoundLabel, "loud_noise">;

export interface HeardConfig {
  /** Only utterances no longer than this are transcribed... */
  maxUtteranceMs: number;
  /** ...that follow at least this much quiet... */
  minPauseMs: number;
  /** ...and the text is emitted this long after the utterance ends (late results are merged). */
  settleMs: number;
  /** Mean YAMNet speech score during the utterance needed (when the classifier runs). */
  minSpeechScore: number;
  /** Recogniser confidence needed, when the engine reports a real one (Chrome's on-device engine reports 1). */
  minConfidence: number;
  /** Text needs at least this many letters. */
  minLetters: number;
  /** Keep the recogniser running until the room has been silent this long. */
  listenHoldMs: number;
}

export interface AudioCoreConfig {
  level: LevelConfig;
  labels: Record<ClassLabel, LabelRule>;
  /** Once present, a label stays present while its score is above threshold x releaseRatio. */
  releaseRatio: number;
  /** Classifications further apart than this break an occurrence's duration count. */
  continueGapMs: number;
  loudNoise: {
    /** Wait this long for the classifier to name the sound before calling it loud_noise. */
    recognizeWindowMs: number;
    cooldownMs: number;
  };
  /** Classify at most this often, and never while the room is silent. */
  classifyEveryMs: number;
  /** speaking is vetoed when a classification this recent gave speech a score below `speechBelow`. */
  speakingVeto: { freshMs: number; speechBelow: number };
  heard: HeardConfig;
  /** No audio for this long means the microphone side has stalled. */
  stallMs: number;
}

export const DEFAULT_AUDIO_CORE_CONFIG: AudioCoreConfig = {
  level: {
    attackMs: 30,
    releaseMs: 300,
    floorWindowMs: 8000,
    floorBucketMs: 250,
    floorTauDownMs: 500,
    floorTauUpMs: 3000,
    floorInputTauMs: 40,
    floorMinDb: -90,
    floorMaxDb: -15,
    levelOffsetDb: 3,
    levelRangeDb: 40,
    gateDb: 6,
    gateHoldMs: 1500,
    voiceOnDb: 10,
    voiceOffDb: 6,
    voiceOnHoldMs: 120,
    voiceOffHangMs: 500,
    voiceSmoothMs: 50,
    onsetJumpDb: 20,
    onsetRiseDb: 12,
    onsetMinDbfs: -45,
    onsetRefractoryMs: 800,
  },
  // Starting points; tune with the live scores on the demo page. YAMNet's scores are
  // independent sigmoids: clear speech or music scores 0.6 to 0.9, short transients less.
  labels: {
    speech: {
      sources: ["Speech", "Child speech, kid speaking", "Conversation", "Narration, monologue", "Babbling", "Whispering"],
      threshold: 0.5,
      minDurationMs: 400,
      rearmMs: 4000, // the "quiet spell" before talking counts as new
      cooldownMs: 8000,
      impulsive: false,
    },
    laughter: {
      sources: ["Laughter", "Baby laughter", "Giggle", "Snicker", "Belly laugh", "Chuckle, chortle"],
      threshold: 0.35,
      minDurationMs: 400,
      rearmMs: 4000,
      cooldownMs: 10000,
      impulsive: false,
    },
    singing: {
      sources: ["Singing", "Choir", "Yodeling", "Chant", "Mantra", "Child singing", "Synthetic singing", "Rapping", "Humming"],
      threshold: 0.35,
      minDurationMs: 900,
      rearmMs: 8000,
      cooldownMs: 30000,
      impulsive: false,
    },
    music: {
      sources: ["Music", "Musical instrument", "Song", "Background music", "Theme music", "Jingle (music)", "Lullaby"],
      threshold: 0.4,
      minDurationMs: 1400,
      rearmMs: 15000, // one song is one event
      cooldownMs: 60000,
      impulsive: false,
    },
    clap: { sources: ["Clapping", "Applause", "Hands"], threshold: 0.3, minDurationMs: 0, rearmMs: 2000, cooldownMs: 4000, impulsive: true },
    finger_snap: { sources: ["Finger snapping"], threshold: 0.25, minDurationMs: 0, rearmMs: 2000, cooldownMs: 4000, impulsive: true },
    whistle: { sources: ["Whistling", "Whistle"], threshold: 0.3, minDurationMs: 400, rearmMs: 3000, cooldownMs: 6000, impulsive: false },
    // YAMNet (AudioSet) has no kiss class, so this label is never produced by the classifier.
    kiss: { sources: [], threshold: 1, minDurationMs: 0, rearmMs: 3000, cooldownMs: 5000, impulsive: true },
    meow: { sources: ["Meow", "Cat", "Caterwaul", "Purr"], threshold: 0.3, minDurationMs: 0, rearmMs: 3000, cooldownMs: 5000, impulsive: true },
    dog_bark: {
      sources: ["Bark", "Dog", "Yip", "Bow-wow", "Howl", "Canidae, dogs, wolves"],
      threshold: 0.35,
      minDurationMs: 0,
      rearmMs: 3000,
      cooldownMs: 5000,
      impulsive: true,
    },
    doorbell: { sources: ["Doorbell", "Ding-dong"], threshold: 0.3, minDurationMs: 0, rearmMs: 5000, cooldownMs: 10000, impulsive: true },
    knock: { sources: ["Knock"], threshold: 0.25, minDurationMs: 0, rearmMs: 3000, cooldownMs: 5000, impulsive: true },
  },
  releaseRatio: 0.6,
  continueGapMs: 1200,
  loudNoise: { recognizeWindowMs: 1500, cooldownMs: 4000 },
  classifyEveryMs: 500,
  speakingVeto: { freshMs: 1500, speechBelow: 0.15 },
  heard: {
    maxUtteranceMs: 8000,
    minPauseMs: 1000,
    settleMs: 1200,
    minSpeechScore: 0.4,
    minConfidence: 0.6,
    minLetters: 2,
    listenHoldMs: 10000,
  },
  stallMs: 1500,
};

export function resolveAudioCoreConfig(override?: DeepPartial<AudioCoreConfig>): AudioCoreConfig {
  return mergeConfig(DEFAULT_AUDIO_CORE_CONFIG, override);
}
