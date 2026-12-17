import { randomUUID } from "node:crypto";
import { DEFAULT_ACTIVITY, companyWindows, isEngagement, readActivityLevel, taperFactor, writeActivityLevel } from "./activity.ts";
import { MODEL_ID, requestCostUsd } from "./config.ts";
import type { DirectorConfig } from "./config.ts";
import { Gatekeeper, aloneWindows } from "./gating.ts";
import type { RepeatWindows } from "./gating.ts";
import type { UsageLedger } from "./ledger.ts";
import { silentLogger } from "./log.ts";
import type { Logger } from "./log.ts";
import type { MemoryLog } from "./memory.ts";
import type { CerebrasClient, ModelCallResult } from "./modelClient.ts";
import { beatDoneTimeoutMs, expectedPlaybackMs } from "./playback.ts";
import { buildMessages, buildRequestBody, worstCaseInputTokens } from "./prompt.ts";
import type { ChatRequestBody } from "./prompt.ts";
import type { ActivityLevel, Beat, BeatStep, DirectorStatus, PerceptionEvent, PerceptionStatus, Stage } from "./protocol.ts";
import { Roamer, eventClass, isArrival } from "./roam.ts";
import type { RoamInput, RoamPlan } from "./roam.ts";
import { RuleEngine, withTiming } from "./rules.ts";
import { StageClock } from "./stage.ts";
import { checkBeat, parseModelContent } from "./validateBeat.ts";

/** After this many failed or unusable model answers in a row, stop calling for a while. */
const FAILURES_BEFORE_PAUSE = 3;
const FAILURE_PAUSE_MS = 5 * 60_000;
const RATE_LIMIT_PAUSE_MS = 60_000;
/** How often status and stage are recomputed, so changes (pause ending, new day, new stage) are announced. */
const STATUS_TICK_MS = 5_000;
const IDLE_TICK_MS = 30_000;

interface Produced {
  steps: BeatStep[];
  source: Beat["source"];
  /** Why the model was not used for this beat, if it was meant to be (logged with the beat). */
  note?: string;
  /** Unprompted (roam.ts) or summon beats: they do not restart the global cooldown. */
  unprompted?: boolean;
}

export type BeatDoneResult = "accepted" | "unknown_beat" | "too_late";

/** The answer to a request to switch AI mode. */
export type AiModeResult = { ok: true; changed: boolean } | { ok: false; reason: string };

/** The answer to a request to set the activity level. `saved`: false when the level could not be written (it holds until restart). */
export type ActivityResult = { ok: true; changed: boolean; saved: boolean };

const clockTime = (ms: number) => new Date(ms).toTimeString().slice(0, 8);

/** For logs: an event's type, and for a heard phrase only its length (never the words). */
function eventSummary(e: PerceptionEvent): Record<string, unknown> {
  return e.type === "heard" ? { type: "heard", chars: e.text.length } : { type: e.type };
}

/**
 * The director's brain, independent of the transport: gate an event, make a beat (rules by
 * default; the model in live mode, or in the frame start while AI mode is on, for the configured
 * events, with rules as the fallback), validate it, log it, announce it. Also keeps the stage
 * (how awake the cat is).
 */
export class Director {
  private readonly cfg: DirectorConfig;
  private readonly ledger: UsageLedger;
  private readonly memory: MemoryLog;
  /** Used only through callModel(), which asks aiActive() first. */
  private readonly client: CerebrasClient | null;
  /**
   * The owner's AI mode setting (frame start only). Off at every start (it is not read from or
   * written to disk), switched only by a local tool through setAiMode().
   */
  private aiModeOn = false;
  /** The model request in flight, if any, so switching AI mode off can drop it. */
  private modelCall: AbortController | null = null;
  private readonly characterSheet: string;
  private readonly logger: Logger;
  private readonly now: () => number;
  private readonly gate: Gatekeeper;
  private readonly rules: RuleEngine;
  private readonly stageClock: StageClock;
  /** Where the cat is believed to be, and its unprompted moves (walking, leaving, coming back). */
  readonly roamer: Roamer;
  /** People in view after the last person event (from its `count`). */
  private people = 0;
  /**
   * The owner's activity level (activity.ts): how lively the cat is with company. Kept in
   * `activityFile` (the data folder's activity.json) when there is one, so it survives restarts.
   */
  private activityLevel: ActivityLevel;
  private readonly activityFile: string | null;
  /** When someone last engaged with the cat (activity.ts isEngagement), whether or not it was answered. */
  private lastEngagedAt: number | null = null;

  private busy = false;
  private pending: { event: PerceptionEvent; receivedAt: number } | null = null;
  private pendingTimer: ReturnType<typeof setTimeout> | null = null;
  private statusTimer: ReturnType<typeof setInterval> | null = null;
  private idleTimer: ReturnType<typeof setInterval> | null = null;
  /** Why the last event produced no beat (contract meaning); cleared by every beat. */
  private lastSkipReason: string | undefined;
  /** Why the model was not used for the last beat, if it was meant to be. Logged, not in status. */
  private lastBeatNoteValue: string | undefined;
  private perception: PerceptionStatus | undefined;
  /**
   * The last beat sent, until the page reports it done or its beat_done timeout passes. A done
   * unprompted beat does not restart the global cooldown (a person arriving right after the cat
   * walked somewhere still gets a reaction).
   */
  private awaitingDone: { beatId: string; deadline: number; unprompted: boolean } | null = null;
  private lastStatusJson = "";
  private lastActivityAt: number;
  private consecutiveFailures = 0;
  private modelPausedUntil = 0;
  private modelPauseReason = "";
  private modelDisabledReason: string | undefined;
  private stopped = false;
  private readonly beatListeners: ((beat: Beat) => void)[] = [];
  private readonly statusListeners: ((status: DirectorStatus) => void)[] = [];
  private readonly stageListeners: ((stage: Stage) => void)[] = [];

  constructor(opts: {
    config: DirectorConfig;
    ledger: UsageLedger;
    memory: MemoryLog;
    client: CerebrasClient | null;
    characterSheet: string;
    logger?: Logger;
    now?: () => number;
    rng?: () => number;
    /** Where the activity level is kept (createApp: data/activity.json). Absent: not kept (tests). */
    activityFile?: string;
    /** The level to start with when there is no `activityFile` (tests). */
    activity?: ActivityLevel;
  }) {
    if (opts.config.mode === "live" && !opts.client) throw new Error("live mode needs a model client");
    this.cfg = opts.config;
    this.ledger = opts.ledger;
    this.memory = opts.memory;
    // Mock mode never holds a client. The frame start holds one only when a key was present, and
    // even then never calls it while AI mode is off (aiActive()).
    this.client = opts.config.mode === "mock" ? null : opts.client;
    this.characterSheet = opts.characterSheet;
    this.logger = opts.logger ?? silentLogger;
    this.now = opts.now ?? Date.now;
    this.gate = new Gatekeeper(opts.config.gating, this.now);
    const ruleOpts: ConstructorParameters<typeof RuleEngine>[0] = { now: this.now };
    if (opts.rng) ruleOpts.rng = opts.rng;
    this.rules = new RuleEngine(ruleOpts);
    this.roamer = new Roamer(opts.config.roam, this.now, opts.rng ?? Math.random);
    this.stageClock = new StageClock(opts.config.stageRules, this.now);
    this.activityFile = opts.activityFile ?? null;
    if (this.activityFile) {
      const kept = readActivityLevel(this.activityFile);
      if (kept.note) this.logger.warn(kept.note);
      this.activityLevel = kept.level;
    } else {
      this.activityLevel = opts.activity ?? DEFAULT_ACTIVITY;
    }
    this.logger.info("activity level", { level: this.activityLevel });
    this.lastActivityAt = this.now();
    const first = this.stageClock.update().stage;
    this.memory.append({ ts: this.now(), kind: "stage", stage: first });
  }

  onBeat(fn: (beat: Beat) => void): void {
    this.beatListeners.push(fn);
  }

  onStatus(fn: (status: DirectorStatus) => void): void {
    this.statusListeners.push(fn);
  }

  onStage(fn: (stage: Stage) => void): void {
    this.stageListeners.push(fn);
  }

  /** Starts the background ticks (status and stage refresh, optional unprompted beats). */
  start(): void {
    this.statusTimer = setInterval(() => this.tick(), STATUS_TICK_MS);
    this.statusTimer.unref();
    if (this.cfg.idleBanterMinutes > 0) {
      this.idleTimer = setInterval(() => void this.idleTick(), IDLE_TICK_MS);
      this.idleTimer.unref();
    }
  }

  /** Stops timers, drops any pending event and waits briefly for an in-flight beat to finish. */
  async stop(): Promise<void> {
    this.stopped = true;
    if (this.statusTimer) clearInterval(this.statusTimer);
    if (this.idleTimer) clearInterval(this.idleTimer);
    if (this.pendingTimer) clearTimeout(this.pendingTimer);
    this.pending = null;
    const deadline = this.now() + this.cfg.limits.requestTimeoutMs * 2 + 500;
    while (this.busy && this.now() < deadline) await new Promise((r) => setTimeout(r, 25));
  }

  /** Recomputes the stage (announcing a change) and the status, and makes any unprompted move that is due. */
  tick(): void {
    this.refreshStage();
    this.emitStatusIfChanged();
    void this.roamTick().catch((err) => this.logger.error("unprompted move failed", err));
  }

  /**
   * Someone is in view: the last person event said so and the camera side is not switched off.
   * (A stalled camera keeps the last count: nobody is taken to have left while it cannot see.)
   */
  someoneAround(): boolean {
    if (this.people <= 0) return false;
    return this.perception?.state !== "off";
  }

  /**
   * The asleep stage wants the cat (home and) asleep: woken earlier and quiet for the re-sleep time
   * (the director's "asleep again after ten quiet minutes"), or not woken but sitting away from home
   * (bedtime came while it was at the back or a side).
   */
  private settleNeeded(stage: Stage): boolean {
    if (stage.energy !== "asleep" || this.roamer.place === "away") return false;
    if (this.rules.resleepDue(stage)) return true;
    return !this.rules.isAwake(stage) && this.roamer.place !== "home";
  }

  /**
   * Unprompted behaviour from roam.ts, checked on every status tick (5 s): coming back from away,
   * going back to sleep, the occasional walk, exit or float while nobody is around, and the company
   * rhythm of the activity level while someone is. Rules only (never the paid model). Nothing
   * starts while a beat is still playing on the page or being made, or while an event waits for the
   * cooldown; the one exception is an away cat coming back to someone (never away long with company).
   */
  async roamTick(): Promise<void> {
    if (this.stopped || this.busy) return;
    const around = this.someoneAround();
    if (this.pending && !(around && this.roamer.place === "away")) return;
    const stage = this.refreshStage();
    const beatPlaying = this.awaitingDone !== null && this.now() <= this.awaitingDone.deadline;
    const input: RoamInput = {
      stage,
      someoneAround: around,
      lastActivityAt: this.lastActivityAt,
      beatPlaying,
      cooldownRemainingMs: this.gate.cooldownRemainingMs(this.repeatWindows().globalCooldownMs),
      settle: this.settleNeeded(stage),
    };
    if (around) input.company = { level: this.activityLevel, engagedAgoMs: this.engagedAgoMs() };
    const plan = this.roamer.due(input);
    if (!plan) return;
    await this.makeBeat(undefined, plan);
  }

  /** How long ago someone last engaged with the cat (null: nobody has since the director started). */
  engagedAgoMs(): number | null {
    return this.lastEngagedAt === null ? null : this.now() - this.lastEngagedAt;
  }

  /**
   * The repeat gates' lengths now: alone, the configured ones (as before); with someone around,
   * the activity level's, stretched by the taper (activity.ts) and never longer than alone.
   */
  repeatWindows(): RepeatWindows {
    if (!this.someoneAround()) return aloneWindows(this.cfg.gating);
    return companyWindows(this.activityLevel, taperFactor(this.engagedAgoMs()), this.cfg.gating);
  }

  /** The owner's activity level. */
  activity(): ActivityLevel {
    return this.activityLevel;
  }

  /**
   * Sets the activity level (a local tool's `command`). Takes effect at once (the next company gap
   * is drawn for it), is written to the data folder so it survives restarts, and is followed by a
   * status broadcast. If it cannot be written it still holds until the director restarts.
   */
  setActivity(level: ActivityLevel): ActivityResult {
    const changed = this.activityLevel !== level;
    this.activityLevel = level;
    let saved = true;
    if (this.activityFile) {
      try {
        writeActivityLevel(this.activityFile, level);
      } catch (err) {
        saved = false;
        this.logger.error("could not keep the activity level; it holds until the director restarts", err);
      }
    }
    if (changed) this.logger.info("activity level set", { level });
    this.emitStatusIfChanged();
    return { ok: true, changed, saved };
  }

  /** The current stage (rule-based, from the local time). */
  stage(): Stage {
    return this.refreshStage();
  }

  private refreshStage(): Stage {
    const { stage, changed } = this.stageClock.update();
    if (changed) {
      this.memory.append({ ts: this.now(), kind: "stage", stage });
      this.logger.info("stage", { energy: stage.energy, mood: stage.mood, reason: stage.reason });
      for (const fn of this.stageListeners) fn(stage);
    }
    return stage;
  }

  status(): DirectorStatus {
    const today = this.ledger.today();
    const model = this.modelAvailability();
    const ai = this.aiActive();
    const s: DirectorStatus = {
      // The frame start reports "live" only while AI mode is on, so a reader that does not know
      // aiMode still reads "mock" (no paid model, no network) while it is off.
      mode: this.cfg.mode === "frame" ? (ai ? "live" : "mock") : this.cfg.mode,
      modelState: model.state,
      requestsToday: today.requests,
      requestsCap: this.cfg.limits.maxRequestsPerDay,
      estimatedCostTodayUsd: Math.round(today.estimatedCostUsd * 1e6) / 1e6,
      costCapUsd: this.cfg.limits.dailyBudgetUsd,
    };
    if (ai) s.model = MODEL_ID;
    if (model.note) s.modelNote = model.note;
    if (this.lastSkipReason) s.lastSkipReason = this.lastSkipReason;
    if (this.cfg.mode === "frame") {
      s.aiMode = this.aiModeOn;
      s.aiAvailable = this.aiAvailable();
    } else if (this.cfg.mode === "live") {
      // Started live: the paid model is on and cannot be switched off without a restart.
      s.aiMode = true;
      s.aiAvailable = false;
    }
    // Mock: both absent, which means false.
    s.activity = this.activityLevel;
    return s;
  }

  /**
   * THE guard for every model request: may the paid model be used at all right now?
   * - mock: never (no client is even held);
   * - live: yes, as before (the spending limits still apply);
   * - frame: only while the owner's AI mode is on, and only if a key was present at start.
   * produce() asks it (through modelEligible()) before building a request, callModel() asks it
   * again before calling the client, and the client asks it once more before every attempt.
   */
  aiActive(): boolean {
    if (!this.client) return false;
    if (this.cfg.mode === "live") return true;
    if (this.cfg.mode === "frame") return this.aiModeOn;
    return false;
  }

  /** Whether AI mode can be switched on at all: the frame start, with a key present at start. */
  aiAvailable(): boolean {
    return this.cfg.mode === "frame" && this.client !== null;
  }

  /**
   * Switches AI mode (a local tool's `command`). Off takes effect at once: no new model request
   * starts, and one in flight is dropped (its answer is not used and it is not retried). A request
   * that matches the current state succeeds without change. Every change is followed by a status
   * broadcast. Refused, with a plain reason and nothing changed, when AI mode cannot be switched.
   */
  setAiMode(on: boolean): AiModeResult {
    if (this.cfg.mode === "mock") {
      if (!on) return { ok: true, changed: false };
      return { ok: false, reason: "AI mode cannot be switched on: this director was started in mock mode (npm start), which never uses the model. Start it with npm run start:frame." };
    }
    if (this.cfg.mode === "live") {
      if (on) return { ok: true, changed: false };
      return { ok: false, reason: "AI mode cannot be switched off: this director was started in live mode (npm run start:live) and uses the model until it is restarted." };
    }
    if (on && !this.client) {
      return { ok: false, reason: "AI mode cannot be switched on: no CEREBRAS_API_KEY was found in the director's settings file when it started." };
    }
    const changed = this.aiModeOn !== on;
    this.aiModeOn = on;
    if (!on) this.dropModelCall();
    if (changed) this.logger.info(on ? "AI mode switched on: the paid model may be used for MODEL_EVENTS, within the limits" : "AI mode switched off: rule-based beats, no network");
    this.emitStatusIfChanged();
    return { ok: true, changed };
  }

  /** Aborts the model request in flight, if any (AI mode was switched off). */
  private dropModelCall(): void {
    const call = this.modelCall;
    this.modelCall = null;
    if (call && !call.signal.aborted) {
      call.abort();
      this.logger.info("model request in flight dropped: AI mode was switched off");
    }
  }

  /**
   * The only place the model client is called. Asks aiActive() first and hands the client a
   * check it repeats before every attempt (so the one retry cannot happen after AI mode went
   * off) and a signal that switching AI mode off aborts.
   */
  private async callModel(body: ChatRequestBody, personal: boolean): Promise<ModelCallResult> {
    if (!this.client || !this.aiActive()) {
      return { ok: false, kind: "cancelled", message: "AI mode is off", latencyMs: 0, attempts: 0 };
    }
    const call = new AbortController();
    this.modelCall = call;
    try {
      return await this.client.complete(body, { containsPersonalText: personal, signal: call.signal, mayStart: () => !call.signal.aborted && this.aiActive() });
    } finally {
      if (this.modelCall === call) this.modelCall = null;
    }
  }

  /**
   * Whether the paid model would be called for the next eligible event: "off" (mock, AI mode off,
   * or turned off until restart after a 4xx), "paused" (429 or repeated-failure back-off),
   * "limited" (a daily, budget or per-minute limit is in force) or "ok".
   */
  private modelAvailability(): { state: DirectorStatus["modelState"]; note?: string } {
    if (this.cfg.mode === "frame" && !this.aiModeOn) {
      return { state: "off", note: this.client ? "AI mode is off: rule-based beats, no network" : "AI mode is off and cannot be switched on (no API key): rule-based beats, no network" };
    }
    if (this.cfg.mode === "mock" || !this.client) return { state: "off", note: "mock mode: rule-based beats, no network" };
    if (this.cfg.modelEvents.size === 0) return { state: "off", note: "MODEL_EVENTS is none: rule-based beats only" };
    if (this.modelDisabledReason) return { state: "off", note: this.modelDisabledReason };
    if (this.now() < this.modelPausedUntil) return { state: "paused", note: `${this.modelPauseReason}; until ${clockTime(this.modelPausedUntil)}` };
    const verdict = this.ledger.check(this.typicalWorstCaseUsd());
    if (!verdict.ok) return { state: "limited", note: verdict.scope === "day" ? `${verdict.reason}; rule-based beats until tomorrow` : verdict.reason };
    return { state: "ok" };
  }

  /** Worst-case cost of a request built from the current prompt (unprompted form), for the status check. */
  private typicalWorstCaseUsd(): number {
    const body = buildRequestBody(
      buildMessages({
        event: undefined,
        now: new Date(this.now()),
        stage: this.stageClock.current(),
        recentBeats: this.memory.recentBeats(this.cfg.recentBeatsInPrompt),
        characterSheet: this.characterSheet,
      }),
      { maxOutputTokens: this.cfg.limits.maxOutputTokens, reasoningFormat: this.cfg.reasoningFormat },
    );
    return requestCostUsd(this.cfg.limits, worstCaseInputTokens(body), body.max_completion_tokens);
  }

  get isBusy(): boolean {
    return this.busy;
  }

  get pendingEvent(): PerceptionEvent | undefined {
    return this.pending?.event;
  }

  /** Why the model was not used for the last beat, if it was meant to be (for logs and tests). */
  get lastBeatNote(): string | undefined {
    return this.lastBeatNoteValue;
  }

  get perceptionStatus(): PerceptionStatus | undefined {
    return this.perception;
  }

  /**
   * Latest perception health from the page. `undefined` means none known (never sent, or the
   * sender disconnected), which is treated like "ok".
   */
  setPerceptionStatus(status: PerceptionStatus | undefined): void {
    if (JSON.stringify(status) === JSON.stringify(this.perception)) return;
    this.perception = status;
    this.logger.info("perception status", status ?? { state: "unknown" });
  }

  /**
   * The page finished playing a beat. For the last beat sent, and within its timeout, the
   * global cooldown restarts now. Anything else is ignored, which leaves the cooldown timed
   * from when the beat was sent (the behaviour for pages that never send beat_done).
   */
  beatDone(beatId: string): BeatDoneResult {
    const waiting = this.awaitingDone;
    if (!waiting || waiting.beatId !== beatId) return "unknown_beat";
    this.awaitingDone = null;
    if (this.now() > waiting.deadline) return "too_late";
    if (waiting.unprompted) return "accepted";
    this.gate.recordBeatDone();
    this.logger.info("beat done; cooldown restarted", { beatId });
    return "accepted";
  }

  /** Remaining global cooldown, for tests and diagnostics. */
  cooldownRemainingMs(): number {
    return this.gate.cooldownRemainingMs();
  }

  async handleEvent(event: PerceptionEvent): Promise<void> {
    if (this.stopped) return;
    this.lastActivityAt = this.now();
    this.roamer.noteActivity();
    this.notePeople(event);
    // Engagement counts when it arrives, whether or not it gets an answer.
    if (isEngagement(event)) this.lastEngagedAt = this.now();
    // An away cat only comes back for someone; other events leave it away.
    const awayReason = this.roamer.skipWhileAway(event);
    if (awayReason) {
      this.skip(event, awayReason);
      return;
    }
    const windows = this.repeatWindows();
    let decision = this.gate.check(event, { busy: this.busy, perception: this.perception, windows });
    // Someone arriving always reaches a sleeping, away or far-off cat, even when the repeat gates
    // would skip or hold the reaction. Held or skipped only by the global cooldown: the full
    // reaction now. Skipped because this kind of event or this person was answered recently: the
    // short summon beat (wake, come back in, come home, looking at them) instead of a second greeting.
    let summonOnly = false;
    if (isArrival(event) && (decision.action === "hold" || (decision.action === "skip" && decision.repeat)) && this.summonNeeded(event)) {
      const bypass = this.gate.check(event, { busy: this.busy, perception: this.perception, bypassRepeat: true, windows });
      if (bypass.action === "go") {
        summonOnly = decision.action === "skip" && decision.repeat !== "cooldown";
        decision = bypass;
      }
    }
    if (decision.action === "skip") {
      this.skip(event, decision.reason);
      return;
    }
    if (decision.action === "hold") {
      if (this.pending) this.skip(this.pending.event, `superseded (${this.pending.event.type} replaced by newer ${event.type})`);
      if (this.pendingTimer) clearTimeout(this.pendingTimer);
      this.pending = { event, receivedAt: this.now() };
      this.memory.append({ ts: this.now(), kind: "event", event, decision: `pending (${Math.ceil(decision.waitMs / 1000)}s cooldown left)` });
      this.pendingTimer = setTimeout(() => this.releasePending(), decision.waitMs + 10);
      return;
    }
    if (this.pending) {
      this.skip(this.pending.event, `superseded (${this.pending.event.type} replaced by newer ${event.type})`);
      this.clearPending();
    }
    if (summonOnly) {
      if (this.pending) {
        this.skip(this.pending.event, `superseded (${this.pending.event.type} replaced by newer ${event.type})`);
        this.clearPending();
      }
      const stage = this.refreshStage();
      this.memory.append({ ts: this.now(), kind: "event", event, decision: "summon (inside the repeat gates)" });
      await this.makeBeat(event, { kind: "return", steps: this.rules.summon(stage, event, this.roamer), note: `summon: ${this.summonWhy(event, stage)}` }, true);
      return;
    }
    this.memory.append({ ts: this.now(), kind: "event", event, decision: "beat" });
    await this.makeBeat(event);
  }

  /** The cat is asleep (not woken), away, or not at home: an arrival must reach it. */
  private summonNeeded(event: PerceptionEvent): boolean {
    const stage = this.refreshStage();
    return this.rules.needsWake(stage, event) || this.roamer.place !== "home";
  }

  private summonWhy(event: PerceptionEvent, stage: Stage): string {
    const parts: string[] = [];
    if (this.rules.needsWake(stage, event)) parts.push("asleep");
    if (this.roamer.place !== "home") parts.push(this.roamer.place === "away" ? "away" : `at ${this.roamer.place}`);
    return parts.join(", ");
  }

  /** People count from person events (a departure reported while perception is not "ok" is ignored, as in gating). */
  private notePeople(event: PerceptionEvent): void {
    switch (event.type) {
      case "person_entered":
        this.people = event.count;
        break;
      case "person_left":
        if (!this.perception || this.perception.state === "ok") this.people = event.count;
        break;
      case "person_lingering":
      case "person_approaching":
      case "gesture":
        this.people = Math.max(1, this.people);
        break;
      default:
        break;
    }
  }

  /** Unprompted behaviour after a quiet spell (only when IDLE_BANTER_MIN > 0). */
  async idleTick(): Promise<void> {
    if (this.stopped || this.busy || this.pending || this.cfg.idleBanterMinutes <= 0) return;
    const quietFor = this.now() - Math.max(this.lastActivityAt, this.gate.lastBeatTime);
    if (quietFor < this.cfg.idleBanterMinutes * 60_000) return;
    const d = this.gate.idleAllowed();
    if (d.action !== "go") return;
    this.lastActivityAt = this.now();
    await this.makeBeat(undefined);
  }

  private releasePending(): void {
    const p = this.pending;
    this.clearPending();
    if (!p || this.stopped) return;
    void this.handleEvent(p.event).catch((err) => this.logger.error("pending event failed", err));
  }

  private clearPending(): void {
    if (this.pendingTimer) clearTimeout(this.pendingTimer);
    this.pendingTimer = null;
    this.pending = null;
  }

  private skip(event: PerceptionEvent, reason: string): void {
    this.lastSkipReason = reason;
    this.memory.append({ ts: this.now(), kind: "event", event, decision: `skip: ${reason}` });
    this.logger.info("event skipped", { ...eventSummary(event), reason });
    this.emitStatusIfChanged();
  }

  /**
   * Makes, checks, records and sends a beat: for an event (rules or model), for an unprompted
   * move (`preset`, from roam.ts), or a summon (`preset` with an event). Unprompted and summon
   * beats are rule-made and do not restart the global cooldown.
   */
  private async makeBeat(event: PerceptionEvent | undefined, preset?: RoamPlan, summon = false): Promise<void> {
    this.busy = true;
    const stage = this.refreshStage();
    try {
      let produced: Produced;
      if (preset) {
        const steps = preset.steps.some((st) => st.delayMs !== undefined) || summon ? preset.steps : withTiming(preset.steps, stage);
        produced = { steps, source: this.cfg.mode === "mock" ? "mock" : "rules", note: preset.note, unprompted: true };
      } else {
        try {
          produced = await this.produce(event, stage);
        } catch (err) {
          this.logger.error("beat production failed; using a rule-based beat", err);
          produced = this.ruleBeat(event, stage, "internal error");
        }
      }
      let beat: Beat = { id: randomUUID(), ts: this.now(), source: produced.source, steps: produced.steps };
      if (event) beat.inReplyTo = event.type;
      const problem = checkBeat(beat);
      if (problem) {
        // Should not happen: model output was already validated. Never forward it anyway.
        this.logger.error("beat failed the final check; using a rule-based beat", { problem });
        produced = this.ruleBeat(event, stage, `beat rejected (${problem})`);
        beat = { ...beat, source: produced.source, steps: produced.steps };
      }
      const unprompted = produced.unprompted === true;
      // Summon beats answer an event: its repeat times are refreshed, the global cooldown is not.
      if (!unprompted) this.gate.recordBeat(event);
      else if (event) this.gate.recordRepeat(event);
      this.rules.recordBeat(beat.steps, stage);
      this.roamer.recordBeat(beat.steps, {
        expectedMs: expectedPlaybackMs(beat),
        reason: event && eventClass(event) === "fright" ? "fright" : !event && preset?.kind === "hop" ? "hop" : "roam",
        stage,
        unprompted: unprompted && !event,
        company: preset?.company === true,
      });
      // This event did produce a beat, so there is no skip to report.
      this.lastSkipReason = undefined;
      this.lastBeatNoteValue = produced.note;
      this.awaitingDone = { beatId: beat.id, deadline: this.now() + beatDoneTimeoutMs(beat), unprompted };
      this.memory.append(produced.note ? { ts: beat.ts, kind: "beat", beat, note: produced.note } : { ts: beat.ts, kind: "beat", beat });
      this.logger.info("beat", { source: beat.source, inReplyTo: beat.inReplyTo ?? "unprompted", actions: beat.steps.map((st) => st.action), note: produced.note, place: this.roamer.place });
      for (const fn of this.beatListeners) fn(beat);
    } finally {
      this.busy = false;
    }
    this.emitStatusIfChanged();
  }

  private ruleBeat(event: PerceptionEvent | undefined, stage: Stage, note?: string): Produced {
    const p: Produced = { steps: this.rules.pick(event, stage, this.roamer), source: this.cfg.mode === "mock" ? "mock" : "rules" };
    if (note) p.note = note;
    return p;
  }

  /** Whether this event may use the paid model at all (AI active, MODEL_EVENTS, the heard-text rule). */
  modelEligible(event: PerceptionEvent | undefined): boolean {
    if (!this.aiActive()) return false;
    const key = event ? event.type : "idle";
    if (!this.cfg.modelEvents.has(key)) return false;
    // Without permission to send the words, a heard phrase is handled by the rules like speech.
    if (event?.type === "heard" && !this.cfg.sendHeardTextToModel) return false;
    return true;
  }

  private async produce(event: PerceptionEvent | undefined, stage: Stage): Promise<Produced> {
    if (!this.modelEligible(event)) return this.ruleBeat(event, stage);

    if (this.modelDisabledReason) return this.ruleBeat(event, stage, `model off: ${this.modelDisabledReason}`);
    if (this.now() < this.modelPausedUntil) return this.ruleBeat(event, stage, `model paused (${this.modelPauseReason})`);

    const personal = event?.type === "heard";
    const wakeFirst = this.rules.needsWake(stage, event);
    const messages = buildMessages({
      event,
      now: new Date(this.now()),
      stage,
      wakeFirst,
      place: this.roamer.place,
      side: this.roamer.side,
      recentBeats: this.memory.recentBeats(this.cfg.recentBeatsInPrompt),
      characterSheet: this.characterSheet,
      includeHeardText: personal && this.cfg.sendHeardTextToModel,
    });
    const body = buildRequestBody(messages, { maxOutputTokens: this.cfg.limits.maxOutputTokens, reasoningFormat: this.cfg.reasoningFormat });
    const result = await this.callModel(body, personal);
    // AI mode went off while the request was out: its answer is not used.
    if (!this.aiActive()) return this.ruleBeat(event, stage, "AI mode switched off during the request; answer not used");

    if (!result.ok) {
      this.noteFailure(result);
      if (result.kind === "limit") return this.ruleBeat(event, stage, `model skipped: ${result.message}`);
      if (result.kind === "cancelled") return this.ruleBeat(event, stage, `model skipped: ${result.message}`);
      return this.ruleBeat(event, stage, `model failed: ${result.kind} (${result.message})`);
    }
    const parsed = parseModelContent(result.content);
    if (!parsed.ok) {
      const why = result.finishReason === "length" ? `output cut off at ${this.cfg.limits.maxOutputTokens} tokens` : personal ? "invalid output" : parsed.reason;
      this.countFailure(`unusable output: ${why}`);
      return this.ruleBeat(event, stage, `model output rejected: ${why}`);
    }
    this.consecutiveFailures = 0;
    if (parsed.repairs.length > 0) this.logger.info("model output repaired", { repairs: personal ? parsed.repairs.length : parsed.repairs });
    this.logger.info("model beat", { latencyMs: result.latencyMs, usage: result.usage, attempts: result.attempts });
    // The stage and the place still apply: a sleeping cat opens with wake, an away one comes back
    // first, a far-off one comes home first, and timing follows the stage.
    return { steps: this.rules.shape(parsed.steps, stage, event, this.roamer), source: "model" };
  }

  private noteFailure(result: Extract<ModelCallResult, { ok: false }>): void {
    switch (result.kind) {
      case "limit":
      case "cancelled":
        return;
      case "rate_limited":
        this.modelPausedUntil = this.now() + RATE_LIMIT_PAUSE_MS;
        this.modelPauseReason = "HTTP 429 rate limited";
        return;
      case "http_4xx":
        // A 4xx other than 429 is a key, account or request-shape problem that will repeat on
        // every call: stop calling until the director is restarted.
        this.modelDisabledReason = `HTTP ${result.status} until restart (${result.message.slice(0, 120)})`;
        this.logger.error("model disabled until restart", { message: result.message });
        return;
      default:
        this.countFailure(result.kind);
    }
  }

  private countFailure(what: string): void {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= FAILURES_BEFORE_PAUSE) {
      this.modelPausedUntil = this.now() + FAILURE_PAUSE_MS;
      this.modelPauseReason = `${this.consecutiveFailures} failures in a row, last: ${what}`;
      this.consecutiveFailures = 0;
      this.logger.warn("model paused after repeated failures", { pauseMs: FAILURE_PAUSE_MS, last: what });
    }
  }

  private emitStatusIfChanged(): void {
    let status: DirectorStatus;
    try {
      status = this.status();
    } catch (err) {
      this.logger.error("could not compute status", err);
      return;
    }
    const json = JSON.stringify(status);
    if (json === this.lastStatusJson) return;
    this.lastStatusJson = json;
    for (const fn of this.statusListeners) fn(status);
  }
}

