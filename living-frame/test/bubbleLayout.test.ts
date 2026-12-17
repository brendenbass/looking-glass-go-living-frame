import { describe, expect, it } from "vitest";
import { DEFAULT_FIT, fitText, layoutBubble, overlapArea, placeBubble, tailFor, wrapWords, type PlacementInput, type Rect } from "../src/scene/bubbleLayout";
import { LONGEST_LINE } from "../src/director/samples";

/** Monospace stand-in: every character is 0.55 wide at font size 1 (close to condensed bold caps). */
const mono = (s: string): number => s.length * 0.55;

describe("wrapWords", () => {
  it("wraps greedily at word boundaries", () => {
    expect(wrapWords("the quick brown fox", 10 * 0.55, mono)).toEqual(["the quick", "brown fox"]);
    expect(wrapWords("  lots   of\nspace ", 100, mono)).toEqual(["lots of space"]);
    expect(wrapWords("", 10, mono)).toEqual([]);
  });

  it("breaks a word longer than a line", () => {
    expect(wrapWords("abcdefghij xy", 4 * 0.55, mono)).toEqual(["abcd", "efgh", "ij", "xy"]);
  });

  it("never returns a line wider than the limit (unless a single character is)", () => {
    const lines = wrapWords(LONGEST_LINE, 12 * 0.55, mono);
    for (const l of lines) expect(mono(l)).toBeLessThanOrEqual(12 * 0.55 + 1e-9);
    expect(lines.join(" ").replace(/\s+/g, " ")).toBe(LONGEST_LINE.replace(/\s+/g, " "));
  });
});

describe("fitText", () => {
  const opts = { ...DEFAULT_FIT, maxWidth: 7.0 };

  it("sets short lines large and in capitals", () => {
    const f = fitText("Hi!", opts, mono);
    expect(f.lines).toEqual(["HI!"]);
    expect(f.fontSize).toBe(DEFAULT_FIT.maxFont);
  });

  it("fits the longest allowed line (80 characters) within the window width in a few lines", () => {
    expect(LONGEST_LINE.length).toBe(80);
    const f = fitText(LONGEST_LINE, opts, mono);
    expect(f.lines.length).toBeLessThanOrEqual(DEFAULT_FIT.maxLines);
    expect(f.width).toBeLessThanOrEqual(7.0 + 1e-9);
    expect(f.fontSize).toBeGreaterThanOrEqual(DEFAULT_FIT.minFont);
    for (const l of f.lines) expect(mono(l) * f.fontSize).toBeLessThanOrEqual(7.0 - 2 * DEFAULT_FIT.padX + 1e-6);
  });

  it("balances lines instead of leaving a stub", () => {
    const f = fitText("one two three four five six seven", { ...opts, maxFont: 0.6, minFont: 0.6 }, mono);
    const lengths = f.lines.map((l) => l.length);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThanOrEqual(8);
  });
});

// The real layout: the Go window with the child's face lower left and the cat's face upper right.
const WINDOW: Rect = { x0: -3.72, x1: 3.72, y0: 0, y1: 13.24 };
const KID_FACE: Rect = { x0: -3.3, x1: -0.2, y0: 2.6, y1: 5.9 };
const CAT_FACE: Rect = { x0: 0.05, x1: 3.35, y0: 5.8, y1: 9.5 };
const input = (speaker: "kid" | "cat"): PlacementInput => ({
  window: WINDOW,
  margin: 0.22,
  mouth: speaker === "kid" ? { x: -1.75, y: 3.4 } : { x: 1.7, y: 6.6 },
  speakerFace: speaker === "kid" ? KID_FACE : CAT_FACE,
  partnerFace: speaker === "kid" ? CAT_FACE : KID_FACE,
  soft: [],
  others: [],
  step: 0.1,
});

describe("placement", () => {
  for (const speaker of ["kid", "cat"] as const) {
    for (const text of ["Hi!", "Psst. I think they can see us.", LONGEST_LINE]) {
      it(`keeps ${speaker}'s ${text.length}-character bubble inside the window and off both faces`, () => {
        const l = layoutBubble(text, mono, input(speaker));
        expect(l).not.toBeNull();
        const r = l!.rect;
        expect(r.x0).toBeGreaterThanOrEqual(WINDOW.x0 + 0.22 - 1e-9);
        expect(r.x1).toBeLessThanOrEqual(WINDOW.x1 - 0.22 + 1e-9);
        expect(r.y0).toBeGreaterThanOrEqual(WINDOW.y0 + 0.22 - 1e-9);
        expect(r.y1).toBeLessThanOrEqual(WINDOW.y1 - 0.22 + 1e-9);
        expect(overlapArea(r, KID_FACE)).toBe(0);
        expect(overlapArea(r, CAT_FACE)).toBe(0);
      });
    }
  }

  it("returns null when the bubble cannot fit the window at all", () => {
    expect(placeBubble(9, 2, input("kid"))).toBeNull();
  });
});

describe("tailFor", () => {
  it("points from the bubble toward the mouth and stops outside the speaker's face", () => {
    const rect: Rect = { x0: -3.4, x1: -0.3, y0: 6.6, y1: 9.6 };
    const t = tailFor(rect, { x: -1.75, y: 3.4 }, KID_FACE, { baseHalf: 0.3, gap: 0.12, inset: 0.14, cornerRadius: 0.55 });
    expect(t.ok).toBe(true);
    expect(t.tip.y).toBeGreaterThanOrEqual(KID_FACE.y1 + 0.12 - 1e-6);
    expect(t.tip.y).toBeLessThan(rect.y0);
    expect(t.dir.y).toBeLessThan(0);
    // Base corners sit just inside the bubble's bottom edge.
    for (const p of [t.a, t.b]) {
      expect(p.y).toBeGreaterThan(rect.y0);
      expect(p.y).toBeLessThan(rect.y0 + 0.2);
    }
  });

  it("gives up when the mouth is inside the bubble", () => {
    const rect: Rect = { x0: -3, x1: 0, y0: 2, y1: 6 };
    expect(tailFor(rect, { x: -1.5, y: 3 }, KID_FACE, { baseHalf: 0.3, gap: 0.12, inset: 0.14, cornerRadius: 0.5 }).ok).toBe(false);
  });
});
