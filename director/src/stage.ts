import { ENERGY_LEVELS, MAX_LABEL_CHARS, MOODS } from "./protocol.ts";
import type { EnergyLevel, MoodId, Stage } from "./protocol.ts";

/**
 * Stage: how awake the cat is and its baseline mood, decided by rules from the local time.
 * Each rule starts at its time of day and lasts until the next one (wrapping past midnight).
 */
export interface StageRule {
  startMin: number;
  energy: EnergyLevel;
  mood: MoodId;
  reason: string;
}

/**
 * Default schedule. Format: entries separated by ";", each "HH:MM energy mood reason words".
 * Override with STAGE_SCHEDULE in .env.local.
 */
export const DEFAULT_STAGE_SCHEDULE =
  "06:00 drowsy calm early morning; 08:00 awake calm daytime; 17:00 lively playful early evening; " +
  "19:00 awake curious evening; 21:30 drowsy sleepy late evening; 23:00 asleep sleepy late night";

const REASON_RE = /^[\p{L}\p{N} _\-'.,]+$/u;

/** Parses a schedule string; throws an Error with a readable message when it is malformed. */
export function parseStageSchedule(raw: string): StageRule[] {
  const entries = raw.split(";").map((s) => s.trim()).filter(Boolean);
  if (entries.length === 0) throw new Error("STAGE_SCHEDULE has no entries");
  const rules: StageRule[] = [];
  for (const entry of entries) {
    const m = /^(\d{1,2}):(\d{2})\s+(\S+)\s+(\S+)\s+(.+)$/.exec(entry);
    if (!m) throw new Error(`STAGE_SCHEDULE entry "${entry}" must look like "23:00 asleep sleepy late night"`);
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h > 23 || min > 59) throw new Error(`STAGE_SCHEDULE entry "${entry}" has an invalid time`);
    const energy = m[3]!;
    const mood = m[4]!;
    const reason = m[5]!.trim();
    if (!(ENERGY_LEVELS as readonly string[]).includes(energy)) throw new Error(`STAGE_SCHEDULE energy "${energy}" must be one of ${ENERGY_LEVELS.join(", ")}`);
    if (!(MOODS as readonly string[]).includes(mood)) throw new Error(`STAGE_SCHEDULE mood "${mood}" must be one of ${MOODS.join(", ")}`);
    if (reason.length > MAX_LABEL_CHARS || !REASON_RE.test(reason)) throw new Error(`STAGE_SCHEDULE reason "${reason}" must be 1-${MAX_LABEL_CHARS} plain characters`);
    rules.push({ startMin: h * 60 + min, energy: energy as EnergyLevel, mood: mood as MoodId, reason });
  }
  rules.sort((a, b) => a.startMin - b.startMin);
  for (let i = 1; i < rules.length; i++) {
    if (rules[i]!.startMin === rules[i - 1]!.startMin) throw new Error("STAGE_SCHEDULE has two entries at the same time");
  }
  return rules;
}

/** The rule in force at a moment (local time). */
export function stageRuleAt(rules: readonly StageRule[], ms: number): StageRule {
  const d = new Date(ms);
  const m = d.getHours() * 60 + d.getMinutes();
  let current = rules[rules.length - 1]!; // before the first entry, the last one (from yesterday) applies
  for (const r of rules) if (r.startMin <= m) current = r;
  return current;
}

/**
 * Keeps the current Stage. `ts` is when the stage took effect (it stays the same until the
 * energy, mood or reason changes), so re-sending it on connect does not look like a change.
 */
export class StageClock {
  private readonly rules: readonly StageRule[];
  private readonly now: () => number;
  private stage: Stage | null = null;

  constructor(rules: readonly StageRule[], now: () => number = Date.now) {
    this.rules = rules;
    this.now = now;
  }

  /** Recomputes from the clock; returns the current stage and whether it just changed. */
  update(): { stage: Stage; changed: boolean } {
    const r = stageRuleAt(this.rules, this.now());
    const s = this.stage;
    if (s && s.energy === r.energy && s.mood === r.mood && s.reason === r.reason) return { stage: s, changed: false };
    this.stage = { ts: this.now(), energy: r.energy, mood: r.mood, reason: r.reason, source: "rules" };
    return { stage: this.stage, changed: true };
  }

  current(): Stage {
    return this.update().stage;
  }
}

/*
 * ============================================================================================
 *  STAGE MODEL / WEATHER HOOK — DELIBERATELY NOT IMPLEMENTED
 * ============================================================================================
 *  Placeholder for choosing the stage with a model, or colouring it with the weather (for
 *  example "rainy afternoon: calm, a little sleepy"). Nothing calls this. It must not call any
 *  network service until the owner asks for it, and if it ever uses the paid model it has to go
 *  through the same UsageLedger limits as beats. Until then the stage is rules only.
 * ============================================================================================
 */
export async function chooseStageWithModel(_context: { localTime: Date; weather?: string }): Promise<Stage> {
  throw new Error("model or weather-aware stage is not implemented; the stage is rule-based");
}
