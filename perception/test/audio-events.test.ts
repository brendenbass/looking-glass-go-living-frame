import { describe, expect, it } from "vitest";
import { SOUND_LABELS } from "../src/protocol";
import { DEFAULT_AUDIO_CORE_CONFIG } from "../src/core/audio/config";
import { CLASS_LABELS, LabelMapper, LabelTracker, normalizeClassName } from "../src/core/audio/labels";
import { runAudio, soundEvents, talking } from "./audio-harness";

const ROOM = -62;
type Classes = Array<{ categoryName: string; score: number }>;
const none: Classes = [{ categoryName: "Silence", score: 0.6 }];

describe("label mapping", () => {
  const mapper = new LabelMapper(DEFAULT_AUDIO_CORE_CONFIG.labels);

  it("maps several YAMNet classes onto one contract label, ignoring case and punctuation", () => {
    const out = new Float32Array(CLASS_LABELS.length);
    mapper.map(
      [
        { categoryName: "Giggle", score: 0.3 },
        { categoryName: "Belly laugh", score: 0.7 },
        { categoryName: "chuckle chortle", score: 0.5 },
        { categoryName: "Applause", score: 0.4 },
        { categoryName: "Vehicle", score: 0.9 },
      ],
      out,
    );
    expect(out[CLASS_LABELS.indexOf("laughter")]).toBeCloseTo(0.7);
    expect(out[CLASS_LABELS.indexOf("clap")]).toBeCloseTo(0.4);
    expect(out.reduce((a, b) => a + b, 0)).toBeCloseTo(1.1);
    expect(mapper.slotOf("Jingle (music)")).toBe(CLASS_LABELS.indexOf("music"));
    expect(normalizeClassName("Chuckle, chortle")).toBe("chucklechortle");
  });

  it("covers every contract label except kiss (no YAMNet class) and loud_noise (from the level meter)", () => {
    expect(CLASS_LABELS).toEqual(SOUND_LABELS.filter((l) => l !== "loud_noise"));
    for (const l of CLASS_LABELS) {
      const n = DEFAULT_AUDIO_CORE_CONFIG.labels[l].sources.length;
      if (l === "kiss") expect(n).toBe(0);
      else expect(n).toBeGreaterThan(0);
    }
  });

  it("refuses a class mapped to two labels", () => {
    const labels = structuredClone(DEFAULT_AUDIO_CORE_CONFIG.labels);
    labels.singing = { ...labels.singing, sources: [...labels.singing.sources, "Music"] };
    expect(() => new LabelMapper(labels)).toThrow(/both/);
  });
});

describe("LabelTracker debouncing", () => {
  const rule = { sources: ["X"], threshold: 0.5, minDurationMs: 400, rearmMs: 3000, cooldownMs: 6000, impulsive: false };
  const feed = (seq: Array<[number, number]>) => {
    const tr = new LabelTracker("laughter", rule, 0.6, 1200);
    return seq.filter(([t, s]) => tr.update(t, s)).map(([t]) => t);
  };

  it("needs the minimum duration", () => {
    expect(feed([[0, 0.9]])).toEqual([]);
    expect(feed([[0, 0.9], [500, 0.9]])).toEqual([500]);
  });

  it("fires once per occurrence, holding through dips above the release level", () => {
    const seq: Array<[number, number]> = [];
    for (let t = 0; t < 20000; t += 500) seq.push([t, t % 2000 === 1000 ? 0.35 : 0.8]);
    expect(feed(seq)).toEqual([500]);
  });

  it("re-arms only after being absent for rearmMs", () => {
    // Bursts 2 s apart are one occurrence; after 4.5 s of absence a new one fires.
    const seq: Array<[number, number]> = [
      [0, 0.9], [500, 0.9], [1000, 0.9],
      [3000, 0.9], [3500, 0.9],
      [8000, 0.9], [8500, 0.9],
    ];
    expect(feed(seq)).toEqual([500, 8500]);
  });

  it("holds a new occurrence back until the cooldown has passed", () => {
    // New occurrence from 4.5 s (absent 3.5 s >= rearm 3 s), but the 6 s cooldown since the
    // event at 0.5 s only ends at 6.5 s.
    const seq: Array<[number, number]> = [[0, 0.9], [500, 0.9]];
    for (let t = 4500; t <= 8000; t += 500) seq.push([t, 0.9]);
    expect(feed(seq)).toEqual([500, 6500]);
  });
});

describe("sound events through the audio core", () => {
  it("names a clap, and does not also call it a loud noise", () => {
    const r = runAudio({
      durationMs: 14000,
      level: (t) => ({ db: t > 10000 && t < 10040 ? ROOM + 35 : ROOM }),
      classes: (t) => (t > 10000 && t < 11200 ? [{ categoryName: "Clapping", score: 0.6 }] : none),
    });
    expect(soundEvents(r).map((e) => e.label)).toEqual(["clap"]);
  });

  it("calls an unrecognised bang a loud_noise, after giving the classifier its chance", () => {
    const r = runAudio({
      durationMs: 14000,
      level: (t) => ({ db: t > 10000 && t < 10040 ? ROOM + 35 : ROOM }),
      classes: (t) => (t > 10000 && t < 11200 ? [{ categoryName: "Thump, thud", score: 0.5 }] : none),
    });
    const ev = soundEvents(r);
    expect(ev.map((e) => e.label)).toEqual(["loud_noise"]);
    expect(ev[0]!.t).toBeGreaterThan(11400); // waited ~1.5 s for a name
    expect(ev[0]!.confidence).toBeGreaterThan(0.5);
  });

  it("reports loud_noise at once when there is no classifier, and only once per cooldown", () => {
    const r = runAudio({
      durationMs: 16000,
      level: (t) => ({ db: (t > 10000 && t < 10040) || (t > 11000 && t < 11040) || (t > 15000 && t < 15040) ? ROOM + 35 : ROOM }),
    });
    expect(soundEvents(r).map((e) => [e.label, Math.round(e.t / 1000)])).toEqual([
      ["loud_noise", 10],
      ["loud_noise", 15],
    ]);
  });

  it("makes one event of a long laugh and one of a whole song", () => {
    const laugh = runAudio({
      durationMs: 20000,
      level: (t) => ({ db: t > 9000 && t < 15000 ? talking(t, ROOM + 25, ROOM + 5) : ROOM }),
      classes: (t) => (t > 9000 && t < 15000 ? [{ categoryName: "Laughter", score: 0.7 }] : none),
    });
    expect(soundEvents(laugh).map((e) => e.label)).toEqual(["laughter"]);

    const song = runAudio({
      durationMs: 100000,
      level: (t) => ({ db: t > 9000 && t < 90000 ? ROOM + 20 : ROOM }),
      classes: (t) => (t > 9000 && t < 90000 ? [{ categoryName: "Music", score: 0.8 }, { categoryName: "Singing", score: 0.5 }] : none),
    });
    expect(soundEvents(song).map((e) => e.label).sort()).toEqual(["music", "singing"]);
  });

  it("produces one speech event per conversation start, not a stream", () => {
    // Talk 3 s, pause 1.5 s, talk 3 s (one conversation), quiet 8 s, then talk again.
    const speaking = (t: number) => (t > 9000 && t < 12000) || (t > 13500 && t < 16500) || (t > 24500 && t < 27000);
    const r = runAudio({
      durationMs: 30000,
      level: (t) => ({ db: speaking(t) ? talking(t, ROOM + 25, ROOM + 3) : ROOM }),
      classes: (t) => (speaking(t) ? [{ categoryName: "Speech", score: 0.85 }] : none),
    });
    const speech = soundEvents(r).filter((e) => e.label === "speech");
    expect(speech).toHaveLength(2);
    expect(speech[0]!.t).toBeLessThan(10500);
    expect(speech[1]!.t).toBeGreaterThan(24500);
  });

  it("never runs the classifier while the room is silent", () => {
    // A sound that swells in over a second (so it is not a sudden "loud_noise").
    const swell = (t: number) => (t < 20000 || t > 22000 ? 0 : Math.min(1, (t - 20000) / 1000) * 20);
    const r = runAudio({
      durationMs: 40000,
      level: (t) => ({ db: ROOM + swell(t) }),
      classes: () => none,
      jitterDb: 1,
    });
    expect(r.classifyTimes.length).toBeGreaterThan(0);
    expect(r.classifyTimes.every((t) => t > 20000 && t < 24200)).toBe(true); // sound plus release and the 1.5 s hold
    expect(r.classifyTimes.length).toBeLessThanOrEqual(Math.ceil(4200 / 500) + 1);
    expect(r.core.skippedSilent).toBeGreaterThan(0);
    expect(soundEvents(r)).toHaveLength(0);
  });

  it("classifies at most every classifyEveryMs while there is sound", () => {
    const r = runAudio({ durationMs: 20000, level: () => ({ db: talking(0, ROOM + 20, ROOM + 20) }), classes: () => none });
    for (let i = 1; i < r.classifyTimes.length; i++) expect(r.classifyTimes[i]! - r.classifyTimes[i - 1]!).toBeGreaterThanOrEqual(499);
  });
});

describe("speaking flag", () => {
  it("is set by voice activity and vetoed when the classifier says it is not speech", () => {
    const talk = runAudio({
      durationMs: 14000,
      level: (t) => ({ db: t > 9000 ? talking(t, ROOM + 25, ROOM + 3) : ROOM }),
      classes: (t) => (t > 9000 ? [{ categoryName: "Speech", score: 0.85 }] : none),
    });
    expect(talk.trace.filter((x) => x.t > 10000 && x.t < 11900).every((x) => x.speaking)).toBe(true);
    expect(talk.trace.filter((x) => x.t < 8900).every((x) => !x.speaking)).toBe(true);

    const music = runAudio({
      durationMs: 14000,
      level: (t) => ({ db: t > 9000 ? ROOM + 25 : ROOM }),
      classes: (t) => (t > 9000 ? [{ categoryName: "Music", score: 0.9 }, { categoryName: "Speech", score: 0.03 }] : none),
    });
    expect(music.trace.filter((x) => x.t > 10500).every((x) => !x.speaking)).toBe(true);
    expect(music.trace.some((x) => x.t > 10500 && x.voice)).toBe(true); // the energy detector alone would say yes
  });

  it("falls back to energy-only voice activity without a classifier", () => {
    const r = runAudio({ durationMs: 12000, level: (t) => ({ db: t > 9000 ? talking(t, ROOM + 25, ROOM + 3) : ROOM }) });
    expect(r.trace.filter((x) => x.t > 9500 && x.t < 11000).every((x) => x.speaking)).toBe(true);
  });
});
