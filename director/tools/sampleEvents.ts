import { EVENT_TYPES, SOUND_LABELS } from "../src/protocol.ts";
import type { PerceptionEvent, PerceptionEventType, PersonObservation } from "../src/protocol.ts";

export { EVENT_TYPES };

function person(rng: () => number): PersonObservation {
  return {
    id: 1000 + Math.floor(rng() * 9000),
    angleDeg: Math.round((rng() * 50 - 25) * 10) / 10,
    distanceM: Math.round((1 + rng() * 2.5) * 10) / 10,
    facing: rng() > 0.25,
    approachSpeedMps: Math.round((rng() * 0.6 - 0.1) * 100) / 100,
  };
}

const pick = <T>(items: readonly T[], rng: () => number): T => items[Math.floor(rng() * items.length) % items.length]!;

/** Made-up phrases for testing `heard`; real phrases come from the page and are never logged. */
export const SAMPLE_PHRASES = ["hello little ghost", "are you sleeping", "look, it moved", "hi kitty", "good night"] as const;

/**
 * A plausible event of the given type, stamped now. Person ids are random so cooldowns do not
 * collide. `sound` picks any label from the contract unless one is given.
 */
export function sampleEvent(type: PerceptionEventType, ts: number = Date.now(), rng: () => number = Math.random, soundLabel?: (typeof SOUND_LABELS)[number]): PerceptionEvent {
  switch (type) {
    case "person_entered":
      return { type, ts, count: 1, person: person(rng) };
    case "person_left":
      return { type, ts, count: 0, personId: 1000 + Math.floor(rng() * 9000), visitSeconds: Math.round(10 + rng() * 600) };
    case "person_lingering":
      return { type, ts, seconds: 8 + Math.floor(rng() * 20), person: { ...person(rng), approachSpeedMps: 0 } };
    case "person_approaching":
      return { type, ts, person: { ...person(rng), approachSpeedMps: 0.6 } };
    case "gesture":
      return { type, ts, gesture: pick(["wave", "thumbs_up", "victory", "point", "open_palm"] as const, rng), person: person(rng) };
    case "sound":
      return { type, ts, label: soundLabel ?? pick(SOUND_LABELS, rng), confidence: 0.85 };
    case "heard":
      return { type, ts, text: pick(SAMPLE_PHRASES, rng) };
    case "object_seen":
      return { type, ts, label: pick(["coffee mug", "umbrella", "book", "teddy bear"] as const, rng), confidence: 0.8 };
    case "ambient":
      return rng() > 0.5
        ? { type, ts, kind: "weather", value: pick(["rain", "sunny", "snow"] as const, rng) }
        : { type, ts, kind: "time_of_day", value: pick(["morning", "evening", "night"] as const, rng) };
  }
}

export function isEventType(s: string): s is PerceptionEventType {
  return (EVENT_TYPES as readonly string[]).includes(s);
}

export function isSoundLabel(s: string): s is (typeof SOUND_LABELS)[number] {
  return (SOUND_LABELS as readonly string[]).includes(s);
}
