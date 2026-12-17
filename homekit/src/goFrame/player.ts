// What the Go's player is doing, kept fresh, and the commands sent to it (PLAN-home-player.md).
//
// - The tick: lkg-playing is read every second on the Go (a file in memory), every 30 s over ssh.
// - The list: media/'s names and names.json are read every 10 s on the Go (each read opens and
//   closes at once), and at once when the player names a file the list does not know.
// - An older player writes no lkg-playing: then the list is Play all only, and nothing is sent.
//   A player that stops writing it is still taken as the new one for oldAfterMs (a restart of the
//   menu), and a player that leaves a command unread is taken as an older one until lkg-playing
//   changes again (a stale file left by a player tried in the Go's memory and replaced).
// - Commands: one line in lkg-play; the newest replaces any not yet read. Each waits until the
//   player has done it (lkg-play removed, lkg-playing showing it) or its time is up.

import { describeError, silentLogger } from "../log.ts";
import type { Logger } from "../log.ts";
import { ShowProtocolError, ShowUnreachableError } from "./showFiles.ts";
import type { SendOutcome, ShowFiles } from "./showFiles.ts";
import { buildList, commandLine, expectationOf, parsePlaying, parseTitles, stepView, viewOfFile } from "./views.ts";
import type { Command, Playing, ShowList, View } from "./views.ts";

/** "new": the player writes lkg-playing; "old": it does not (or does not answer); "unknown": not read yet. */
export type PlayerKind = "new" | "old" | "unknown";

export interface PlayerView {
  list: ShowList;
  /** media/ has been read at least once. */
  listed: boolean;
  playing: Playing | null;
  kind: PlayerKind;
}

export interface CommandResult {
  outcome: SendOutcome | "unreachable" | "old-player";
  /** One line for a log or the command line. */
  words: string;
  playing: Playing | null;
}

export interface PlayerTiming {
  /** How often lkg-playing is read (on the Go). */
  tickMs: number;
  /** How often media/ and names.json are read. */
  listMs: number;
  /** How long a vanished lkg-playing still counts as the new player. */
  oldAfterMs: number;
}

export const LOCAL_PLAYER_TIMING: PlayerTiming = { tickMs: 1_000, listMs: 10_000, oldAfterMs: 20_000 };
/** Over ssh each read is a connection: the list and the tick together, every 30 s. */
export const SSH_PLAYER_TIMING: PlayerTiming = { tickMs: 30_000, listMs: 30_000, oldAfterMs: 65_000 };

/** A file the list does not know makes the list be read again, at most this often. */
const RELIST_MIN_MS = 3_000;

/** How a command reads in a log. */
export function describeCommand(c: Command, name?: string): string {
  if (c.kind === "play") return `view "${name ?? c.view.name}"`;
  if (c.kind === "all") return "Play all";
  return c.kind;
}

export function describePlaying(p: Playing | null): string {
  return p ? `${p.file} ${p.state} ${p.mode}` : "nothing known";
}

export class PlayerMonitor {
  private readonly files: ShowFiles;
  private readonly logger: Logger;
  private readonly timing: PlayerTiming;
  private readonly onChange: (view: PlayerView, what: { list: boolean; kind: boolean; playing: boolean }) => void;
  private readonly now: () => number;

  private list: ShowList = { playlist: [], views: [], skipped: [] };
  private listed = false;
  private namesKey = "";
  private titlesText: string | null = null;
  private playingText: string | null = null;
  private playing: Playing | null = null;
  private kind: PlayerKind = "unknown";
  private lastSeenPlaying = 0;
  /** lkg-playing's text when a command went unread: the player counts as old until it changes. */
  private silentSince: string | null | undefined = undefined;
  private lastListAt = 0;
  private lastRelistAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy = false;
  /** The last read's failure, logged once until it changes. */
  private readProblem = "";
  private mediaMissing = false;
  private pending: { line: string; target: View | null; until: number } | null = null;

  constructor(opts: { files: ShowFiles; logger?: Logger; timing?: PlayerTiming; onChange?: PlayerMonitor["onChange"]; now?: () => number }) {
    this.files = opts.files;
    this.logger = opts.logger ?? silentLogger;
    this.timing = opts.timing ?? (opts.files.local ? LOCAL_PLAYER_TIMING : SSH_PLAYER_TIMING);
    this.onChange = opts.onChange ?? (() => {});
    this.now = opts.now ?? Date.now;
  }

  view(): PlayerView {
    return { list: this.list, listed: this.listed, playing: this.playing, kind: this.kind };
  }

  get describe(): string {
    return this.files.describe;
  }

  /** Why the last read failed ("" if it did not). */
  problem(): string {
    return this.readProblem;
  }

  start(): void {
    if (this.timer) return;
    void this.poll(true);
    this.timer = setInterval(() => void this.poll(false), this.timing.tickMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** One full read: media/, names.json, lkg-playing. Never rejects. */
  async refresh(): Promise<PlayerView> {
    await this.read(true);
    return this.view();
  }

  private async poll(full: boolean): Promise<void> {
    if (this.busy) return;
    const due = full || !this.files.local || this.now() - this.lastListAt >= this.timing.listMs;
    await this.read(due);
  }

  private async read(full: boolean): Promise<void> {
    if (this.busy) {
      // A read is under way: wait for it rather than run two at once.
      while (this.busy) await new Promise((r) => setTimeout(r, 20));
      if (!full) return;
    }
    this.busy = true;
    try {
      if (full) {
        const l = await this.files.listing();
        this.lastListAt = this.now();
        this.take(l.names, l.titles, l.playing);
      } else {
        const p = await this.files.playing();
        this.take(undefined, undefined, p);
        // The player names a file the list does not know: media/ changed (a restart of the menu).
        if (this.playing && this.files.local && !this.list.playlist.includes(this.playing.file) && this.now() - this.lastRelistAt >= RELIST_MIN_MS) {
          this.lastRelistAt = this.now();
          const l = await this.files.listing();
          this.lastListAt = this.now();
          this.take(l.names, l.titles, l.playing);
        }
      }
    } catch (err) {
      const why = err instanceof ShowUnreachableError ? `the Go did not answer (${err.message})` : err instanceof ShowProtocolError ? `the Go's answer was not understood (${err.message})` : describeError(err);
      if (why !== this.readProblem) this.logger.warn(`reading the player's files: ${why}`);
      this.readProblem = why;
      return;
    } finally {
      this.busy = false;
    }
  }

  /** Takes what was read; reports changes. names/titles undefined: not read this time. */
  private take(names: string[] | null | undefined, titles: string | null | undefined, playingText: string | null): void {
    const what = { list: false, kind: false, playing: false };
    if (this.readProblem) {
      this.logger.info("the player's files can be read again");
      this.readProblem = "";
    }
    if (names !== undefined) {
      if (names === null) {
        if (!this.mediaMissing) this.logger.warn("media/ cannot be read (the data partition is away?): the list stays as it was");
        this.mediaMissing = true;
      } else {
        if (this.mediaMissing) this.logger.info("media/ can be read again");
        this.mediaMissing = false;
        const key = [...names].sort().join("\n");
        const titlesChanged = titles !== undefined && titles !== this.titlesText;
        if (key !== this.namesKey || titlesChanged || !this.listed) {
          if (titles !== undefined) this.titlesText = titles;
          const t = parseTitles(this.titlesText);
          if (t.problem && titlesChanged) this.logger.warn(`${t.problem}: names come from the file names`);
          const before = this.list.views.map((v) => `${v.key}=${v.name}:${v.files.join(",")}`).join("|");
          this.list = buildList(names, t.titles);
          this.namesKey = key;
          const after = this.list.views.map((v) => `${v.key}=${v.name}:${v.files.join(",")}`).join("|");
          if (before !== after || !this.listed) {
            what.list = true;
            this.logger.info(`the playlist has ${this.list.playlist.length} files in ${this.list.views.length} views: ${this.list.views.map((v) => v.name).join(", ") || "none"}`);
          }
          this.listed = true;
        }
      }
    }
    if (playingText !== this.playingText) {
      this.playingText = playingText;
      const p = parsePlaying(playingText);
      if (playingText !== null && !p) this.logger.warn(`lkg-playing does not follow the format: "${playingText.slice(0, 80).replace(/[\u0000-\u001f]/g, " ")}"`);
      if (JSON.stringify(p) !== JSON.stringify(this.playing)) what.playing = true;
      this.playing = p;
    }
    // Which player: the new one writes lkg-playing.
    const t = this.now();
    if (this.playing) this.lastSeenPlaying = t;
    if (this.silentSince !== undefined && this.playingText !== this.silentSince) this.silentSince = undefined;
    let kind: PlayerKind;
    if (this.silentSince !== undefined) kind = "old";
    else if (this.playing) kind = "new";
    else if (this.kind === "new" && t - this.lastSeenPlaying < this.timing.oldAfterMs) kind = "new";
    else kind = "old";
    if (kind !== this.kind) {
      this.logger.info(
        kind === "new"
          ? `the player writes lkg-playing (${describePlaying(this.playing)}): Home lists every view`
          : this.silentSince !== undefined
            ? "the player did not read a command: Home lists Play all only until lkg-playing changes"
            : "no lkg-playing (an older player, or none running): Home lists Play all only",
      );
      this.kind = kind;
      what.kind = true;
    }
    if (what.list || what.kind || what.playing) this.onChange(this.view(), what);
  }

  /** The view playing now, or the one a command just asked for. */
  current(): View | null {
    if (this.pending && this.pending.target && this.now() < this.pending.until) return this.pending.target;
    if (!this.playing) return null;
    return viewOfFile(this.list, this.playing.file);
  }

  /** The view after (+1) or before (-1) the current one. */
  step(direction: 1 | -1): View | null {
    return stepView(this.list, this.current(), direction);
  }

  /** The view with this key in the list now. */
  viewByKey(key: string): View | null {
    return this.list.views.find((v) => v.key === key) ?? null;
  }

  /** Is the player paused (or asked to pause just now)? */
  paused(): boolean {
    if (this.pending && this.now() < this.pending.until && (this.pending.line === "pause" || this.pending.line === "resume")) return this.pending.line === "pause";
    return this.playing?.state === "paused";
  }

  /** Sends a command and waits up to waitMs for the player to do it. Never rejects. */
  async command(c: Command, opts: { waitMs: number; from: string; name?: string }): Promise<CommandResult> {
    const what = `${describeCommand(c, opts.name)} from ${opts.from}`;
    if (this.kind !== "new") {
      const words = "the player does not take commands (no lkg-playing: an older player, or none running)";
      this.logger.info(`${what}: ${words}`);
      return { outcome: "old-player", words, playing: this.playing };
    }
    let line: string;
    try {
      line = commandLine(c);
    } catch (err) {
      return { outcome: "refused", words: describeError(err), playing: this.playing };
    }
    const expect = expectationOf(c, this.list.playlist);
    const mine = { line, target: c.kind === "play" ? c.view : null, until: this.now() + opts.waitMs + 1000 };
    this.pending = mine;
    let words: string;
    let outcome: CommandResult["outcome"];
    try {
      const r = await this.files.send(line, expect, { waitMs: opts.waitMs });
      outcome = r.outcome;
      this.take(undefined, undefined, r.playing);
      const now = describePlaying(this.playing);
      words =
        r.outcome === "done"
          ? `done (${now})`
          : r.outcome === "superseded"
            ? "replaced by a newer command before the player read it"
            : r.outcome === "not-read"
              ? `the player did not read it within ${(opts.waitMs / 1000).toFixed(1)} s; taken back`
              : r.outcome === "not-taken"
                ? `the player read it but did not do it (${now})`
                : `nothing was written (${r.why ?? "?"})`;
      if (r.outcome === "not-read") {
        this.silentSince = this.playingText;
        this.take(undefined, undefined, this.playingText);
      }
    } catch (err) {
      outcome = "unreachable";
      words = err instanceof ShowUnreachableError ? `the Go did not answer (${err.message})` : err instanceof ShowProtocolError ? `the Go's answer was not understood (${err.message})` : describeError(err);
    } finally {
      if (this.pending === mine) this.pending = null;
    }
    const log = outcome === "done" || outcome === "superseded" ? this.logger.info : this.logger.warn;
    log.call(this.logger, `${what}: ${words}`);
    return { outcome, words, playing: this.playing };
  }
}
