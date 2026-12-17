// The live preview's pure parts (src/previewTimeline.ts): its settings, the weather show's script
// as the loop maker reads it, the cat's plays frame by frame, and the slider's frames.
import { describe, expect, it } from "vitest";
import showScriptRaw from "../../weather-show/show-timeline.json?raw";
import { applyUrlOverrides, defaultConfig } from "../src/config";
import { catDirector, frameAt, missingSettings, parsePreviewParams, parseShowScript, showArgs } from "../src/previewTimeline";

function parse(search: string) {
  const cfg = defaultConfig();
  const warnings = applyUrlOverrides(cfg, search);
  return { cfg, warnings };
}

describe("the preview's settings", () => {
  it("are read in offline mode only", () => {
    expect(parse("?offline=1&preview=1").cfg.preview).toEqual({ show: null, seconds: null });
    const a = parse("?offline=1&preview=1&show=weather&previewS=20");
    expect(a.warnings).toEqual([]);
    expect(a.cfg.preview).toEqual({ show: "weather", seconds: 20 });
    const live = parse("?preview=1");
    expect(live.cfg.preview).toBeNull();
    expect(live.warnings).toEqual(["ignored preview=1 (offline mode only)"]);
  });

  it("refuses bad values", () => {
    const a = parse("?offline=1&preview=1&show=rain&previewS=0");
    expect(a.cfg.preview).toEqual({ show: null, seconds: null });
    expect(a.warnings).toHaveLength(2);
    expect(parse("?offline=1&preview=yes").cfg.preview).toBeNull();
    expect(parse("?offline=1&show=weather").warnings).toEqual(["ignored show=weather (needs preview=1)"]);
    expect(parsePreviewParams(() => null)).toEqual({ preview: null, warnings: [] });
  });
});

describe("the weather show's script in the preview", () => {
  const script = parseShowScript(JSON.parse(showScriptRaw));

  it("reads the script the loop maker films", () => {
    expect(script.fps).toBe(30);
    expect(script.cycleFrames).toBe(2000);
    expect(script.prerollCycles).toBe(1);
    expect(script.page).toContain("weather=1");
    expect(showArgs(script).cat.periodS).toBeCloseTo(script.cat.breathFrames / 30, 12);
    expect(showArgs(script).timeline.cycleFrames).toBe(2000);
  });

  it("gives the cat its plays at the script's frames, in every cycle", () => {
    const d = catDirector(script);
    expect(d.plays(0)).toEqual(script.cat.start);
    for (const e of script.cat.events.filter((x) => x.afterIdle === null)) {
      const d2 = catDirector(script);
      expect(d2.plays(e.at)).toEqual([e.play]);
      expect(d2.plays(e.at + script.cycleFrames)).toEqual([e.play]);
    }
  });

  it("waits for an idle cat before an afterIdle play", () => {
    const e = script.cat.events.find((x) => x.afterIdle !== null)!;
    const d = catDirector(script);
    expect(d.plays(e.at)).toEqual([]);
    for (let i = 0; i < e.afterIdle! - 1; i++) {
      d.observe("idle");
      expect(d.plays(e.at + 1 + i)).toEqual([]);
    }
    d.observe("walk");
    d.observe("idle");
    expect(d.plays(e.at + 100)).toEqual([]);
    for (let i = 0; i < e.afterIdle!; i++) d.observe("idle");
    expect(d.plays(e.at + 200)).toEqual([e.play]);
    expect(d.plays(e.at + 201)).toEqual([]);
  });

  it("refuses a broken script", () => {
    expect(() => parseShowScript({})).toThrow();
    expect(() => parseShowScript({ ...JSON.parse(showScriptRaw), cycleFrames: 0 })).toThrow();
  });
});

describe("the preview's address and slider", () => {
  it("adds only the script's missing page settings", () => {
    expect(missingSettings("?offline=1&preview=1&show=weather", "weather=1&hi=72")).toBe("weather=1&hi=72");
    expect(missingSettings("?offline=1&hi=80", "weather=1&hi=72")).toBe("weather=1");
    expect(missingSettings("?weather=1&hi=80", "weather=1&hi=72")).toBe("");
  });

  it("shows whole frames inside the slider", () => {
    expect(frameAt(0, 30, 14)).toBe(0);
    expect(frameAt(1, 30, 14)).toBe(30);
    expect(frameAt(1 / 30, 30, 14)).toBe(1);
    expect(frameAt(14, 30, 14)).toBe(419);
    expect(frameAt(-1, 30, 14)).toBe(0);
  });
});
