/**
 * The seeded fuzz sequence used by the motion checks. The same seed is used for every entry, so
 * every entry is driven through exactly the same sequence (look points scale with the target
 * height). Intervals mix very short gaps (interruptions in the middle of an action), medium gaps
 * and long gaps (actions that run to completion).
 *
 * Contract 2 entries get exactly the old sequence (the twelve old actions, 90 s). Contract 3 entries
 * get the same generator over all 22 actions for 120 s (`FUZZ3_DURATION_S`): travels take several
 * seconds, so the longer run lets more of them finish.
 */
import { ACTIONS, MOODS, type Action, type Mood } from "../src/api";
import { createRandom } from "../src/random";

export const FUZZ_SEED = 424242;
export const FUZZ_DURATION_S = 90;
export const FUZZ3_DURATION_S = 120;

export type FuzzEvent =
  | { t: number; kind: "play"; action: Action }
  | { t: number; kind: "mood"; mood: Mood }
  | { t: number; kind: "look"; point: [number, number, number] | null };

/** Look points are in units of the target height. */
export function makeFuzzSequence(seed = FUZZ_SEED, duration = FUZZ_DURATION_S, actions: readonly Action[] = ACTIONS): FuzzEvent[] {
  const random = createRandom(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length) % list.length] as T;
  const events: FuzzEvent[] = [];
  let t = 0.5;
  while (t < duration) {
    const r = random();
    if (r < 0.65) events.push({ t, kind: "play", action: pick(actions) });
    else if (r < 0.85) events.push({ t, kind: "mood", mood: pick(MOODS) });
    else {
      const k = random();
      let point: [number, number, number] | null;
      if (k < 0.5) point = [(random() - 0.5) * 4, random() * 2, 2 + random() * 3];
      else if (k < 0.7) point = [(random() - 0.5) * 2, 0.5 + random(), -3];
      else if (k < 0.8) point = [0.01, 4, 0.01];
      else point = null;
      events.push({ t, kind: "look", point });
    }
    const gap = random();
    if (gap < 0.4) t += 0.03 + random() * 0.37;
    else if (gap < 0.75) t += 0.4 + random() * 1.1;
    else t += 1.5 + random() * 2.5;
  }
  return events;
}

export function describeEvent(e: FuzzEvent): string {
  if (e.kind === "play") return `play(${e.action}) @ ${e.t.toFixed(2)} s`;
  if (e.kind === "mood") return `setMood(${e.mood}) @ ${e.t.toFixed(2)} s`;
  return `setLookTarget(${e.point ? e.point.map((v) => v.toFixed(2)).join(", ") + " ×H" : "null"}) @ ${e.t.toFixed(2)} s`;
}
