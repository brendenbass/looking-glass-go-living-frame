/**
 * Gate for the optional `heard` event: decides which recogniser output may leave the module.
 * Only short utterances that follow a pause are passed on, only when the classifier agreed it
 * was speech, trimmed to MAX_HEARD_CHARS; anything doubtful produces nothing.
 *
 * Utterances are delimited by the voice-activity flag; final recogniser results are attached
 * to the utterance they belong to and released `settleMs` after it ends.
 */

import { MAX_HEARD_CHARS } from "../../protocol";
import type { HeardConfig } from "./config";

/** Trim to at most `max` characters at a word boundary; collapse whitespace. */
export function trimHeard(text: string, max: number = MAX_HEARD_CHARS): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1);
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.5 ? cut.slice(0, space) : t.slice(0, max)).trim();
}

function letterCount(text: string): number {
  const m = text.match(/\p{L}/gu);
  return m ? m.length : 0;
}

export class HeardGate {
  /** Why the last utterance was not passed on (for the demo). */
  lastRejection = "";
  private speaking = false;
  private segStart = Number.NaN;
  private segEnd = Number.NaN;
  private prevEnd = -Infinity;
  private pauseBefore = Infinity;
  private speechSum = 0;
  private speechCount = 0;
  private text = "";
  private minConfidence = 1;
  private pending = false;

  constructor(private readonly cfg: HeardConfig) {}

  reset(): void {
    this.speaking = false;
    this.segStart = Number.NaN;
    this.segEnd = Number.NaN;
    this.prevEnd = -Infinity;
    this.clearUtterance();
  }

  private clearUtterance(): void {
    this.speechSum = 0;
    this.speechCount = 0;
    this.text = "";
    this.minConfidence = 1;
    this.pending = false;
  }

  /** Feed the voice-activity flag (call on every change, or every hop). */
  setSpeaking(ts: number, speaking: boolean): void {
    if (speaking === this.speaking) return;
    this.speaking = speaking;
    if (speaking) {
      // A new utterance. Anything still pending from the previous one is dropped.
      this.clearUtterance();
      this.segStart = ts;
      this.segEnd = Number.NaN;
      this.pauseBefore = ts - this.prevEnd;
    } else {
      this.segEnd = ts;
      this.prevEnd = ts;
      this.pending = true;
    }
  }

  /**
   * YAMNet speech score of a classification taken at ts. Counts toward the utterance if taken
   * while it lasts (or within 300 ms of its end, as the window still covers it).
   */
  addSpeechScore(ts: number, score: number): void {
    if (Number.isNaN(this.segStart) || ts < this.segStart) return;
    if (!this.speaking && ts > this.segEnd + 300) return;
    this.speechSum += score;
    this.speechCount++;
  }

  /** A final recogniser result arriving at ts. */
  addFinal(ts: number, text: string, confidence: number): void {
    const inUtterance = this.speaking || (Number.isFinite(this.segEnd) && ts - this.segEnd <= this.cfg.settleMs);
    if (!inUtterance || Number.isNaN(this.segStart)) {
      this.lastRejection = "speech recognised outside a detected utterance";
      return;
    }
    this.text = this.text ? `${this.text} ${text}` : text;
    if (confidence < this.minConfidence) this.minConfidence = confidence;
  }

  /**
   * Call periodically. Returns the text to emit (once per utterance) or undefined.
   * `classifierRunning` says whether speech scores were available to check against.
   */
  poll(ts: number, classifierRunning: boolean): string | undefined {
    if (!this.pending || ts - this.segEnd < this.cfg.settleMs) return undefined;
    this.pending = false;
    const c = this.cfg;
    const duration = this.segEnd - this.segStart;
    const text = trimHeard(this.text);
    const reject = (why: string): undefined => {
      this.lastRejection = why;
      return undefined;
    };
    if (!text) return reject("nothing recognised");
    if (duration > c.maxUtteranceMs) return reject(`utterance too long (${Math.round(duration / 100) / 10} s)`);
    if (this.pauseBefore < c.minPauseMs) return reject("no pause before the utterance");
    if (letterCount(text) < c.minLetters) return reject("too short");
    if (this.minConfidence < 1 && this.minConfidence < c.minConfidence) return reject("low recogniser confidence");
    if (classifierRunning) {
      if (this.speechCount === 0) return reject("classifier did not hear speech");
      if (this.speechSum / this.speechCount < c.minSpeechScore) return reject("classifier was not sure it was speech");
    }
    this.lastRejection = "";
    return text;
  }
}
