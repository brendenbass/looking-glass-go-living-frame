import { describe, expect, it } from "vitest";
import temps from "../../weather-show/programme-temps.json";
import tempsSway from "../../weather-show/programme-temps-sway.json";
import rain from "../../weather-show/programme-rain.json";
import projector from "../../weather-show/programme-projector.json";
import countdown from "../../weather-show/programme-countdown.json";
import showScript from "../../weather-show/show-timeline.json";
import { isProgramme, motionYawDeg, parseProgramme, programmeStateAt, PROGRAMME_SWAY_DEG, type ProgrammeTimeline } from "../src/scene/showTimeline";
import {
  arrowOutline, DROPS, dropFade, twinkle, TWINKLE, dropFall, FULL_BEAM, MAX_TEXT_WIDTH, PAIR, pairSlotsY, parseWeatherParams, rainDrops, rainText, shortBeamTop, slotFontSize, TREE_IN_BEAM, TWO_DIGIT_WIDTH, WEATHER_DEFAULTS, WINDOW_WIDTH_CM,
} from "../src/scene/weatherLayout";
import { GO_WINDOW } from "../src/config";

const TURN_S = 14;
const params = (q: string) => {
  const p = new URLSearchParams(q);
  return parseWeatherParams((k) => p.get(k));
};
const SCRIPTS = { temps, tempsSway, rain, projector, countdown } as const;
const parsed = Object.fromEntries(Object.entries(SCRIPTS).map(([k, s]) => [k, parseProgramme(s, TURN_S)])) as Record<keyof typeof SCRIPTS, ProgrammeTimeline>;
/** The state at cycle frame f of the filmed cycle (after the script's unfilmed cycles, as the loop maker takes it). */
const at = (tl: ProgrammeTimeline, f: number, preroll = 1) => programmeStateAt(tl, (preroll * tl.cycleFrames + f) / tl.fps);
const HOME2 = { rise: 1, light: 1, reach: 1, spread: 1, digits: 0, weather: 0, ring: 0, glide: 1, button: 1 };
const isHome2 = (s: ReturnType<typeof at>) => Object.entries(HOME2).every(([k, v]) => s.state[k as keyof typeof HOME2] === v);
const isHome1 = (s: ReturnType<typeof at>) => s.state.rise === 0 && s.state.light === 0 && s.state.ring === 0 && s.state.digits === 0 && s.state.weather === 0;

describe("hologram v2: the page settings", () => {
  it("adds nothing when none of the new settings is given", () => {
    const r = params("weather=1&hi=81&lo=69");
    expect(r.warnings).toEqual([]);
    expect(r.weather).toEqual({ ...WEATHER_DEFAULTS, hi: 81, lo: 69 });
  });

  it("reads the pair, its mark, the rain chance, the fixed beam and the countdown", () => {
    expect(params("weather=1&hi=81&lo=69&pair=C&mark=tint&beam=fixed").weather).toMatchObject({ pair: "C", mark: "tint", beam: "fixed" });
    expect(params("weather=1&rain=40&part=rain").weather).toMatchObject({ rain: 40, part: "rain" });
    expect(params("weather=1&rain=40&part=rain&drops=0").weather).toMatchObject({ noDrops: true });
    expect(params("weather=1&drops=0").warnings).toEqual(["ignored drops=0 (only with part=rain)"]);
    expect(params("weather=1&count=21&tree=below").weather).toMatchObject({ count: 21, tree: "below" });
  });

  it("refuses what does not fit, with a reason, keeping the rest", () => {
    expect(params("weather=1&hi=81&pair=A").warnings).toEqual(["ignored pair=A (needs lo)"]);
    expect(params("weather=1&hi=81&lo=69&pair=D").warnings[0]).toMatch(/ignored pair=D/);
    expect(params("weather=1&mark=arrows").warnings).toEqual(["ignored mark=arrows (only with pair)"]);
    expect(params("weather=1&rain=101").warnings[0]).toMatch(/ignored rain=101/);
    expect(params("weather=1&rain=4.5").warnings[0]).toMatch(/ignored rain=4.5/);
    expect(params("weather=1&part=rain").warnings).toEqual(["ignored part=rain (needs rain)"]);
    expect(params("weather=1&beam=wide").warnings[0]).toMatch(/ignored beam=wide/);
    expect(params("weather=1&tree=side").warnings).toEqual(["ignored tree=side (only with count)"]);
    expect(params("weather=1&count=-1").warnings[0]).toMatch(/ignored count=-1/);
    expect(params("weather=1&hi=81&lo=69&pair=A&rain=40&part=rain").warnings[0]).toMatch(/give only one/);
  });

  it("reports the new settings as ignored without weather=1", () => {
    expect(params("pair=A&rain=40").warnings).toEqual(["ignored pair=A (needs weather=1)", "ignored rain=40 (needs weather=1)"]);
  });
});

describe("hologram v2: the layouts", () => {
  it("stacks the high above the low, the same place every day, with C's line between", () => {
    for (const layout of ["A", "B", "C"] as const) {
      const P = PAIR[layout];
      const s = pairSlotsY(layout, 3 * P.hi, 3 * P.lo);
      expect(s.hiY).toBeGreaterThan(s.lineY);
      expect(s.lineY).toBeGreaterThan(s.loY);
      // the gap between the two numbers' ink, and the stack centred on its middle
      expect(s.hiY - (3 * P.hi) / 2 - (s.loY + (3 * P.lo) / 2)).toBeCloseTo(P.gap, 9);
      expect((s.top + s.bottom) / 2).toBeCloseTo(PAIR.middleY, 9);
      // inside the window (13.24 cm tall), with room under it for the beam
      expect(s.top).toBeLessThan(12.6);
      expect(s.bottom).toBeGreaterThan(4.5);
    }
    expect(PAIR.A.lo).toBeLessThan(PAIR.A.hi);
    expect(PAIR.B.lo).toBe(PAIR.B.hi);
    expect(PAIR.C.line).toBe(true);
  });

  it("sizes a slot as its share of today's two-digit size, shrinking only to stay inside MAX_TEXT_WIDTH", () => {
    const W = WINDOW_WIDTH_CM;
    expect(slotFontSize(1, 1, 1)).toBeCloseTo(TWO_DIGIT_WIDTH * W, 9);
    expect(slotFontSize(0.68, 1, 1)).toBeCloseTo(0.68 * TWO_DIGIT_WIDTH * W, 9);
    // a wide text (three digits and an arrow): its whole ink is exactly MAX_TEXT_WIDTH of the window
    const s = slotFontSize(1, 1, 2);
    expect(s * 2).toBeCloseTo(MAX_TEXT_WIDTH * W, 9);
    // the stacked numbers keep further from the window's edges
    expect(PAIR.maxWidth).toBeLessThan(MAX_TEXT_WIDTH);
    expect(slotFontSize(1, 1, 2, PAIR.maxWidth) * 2).toBeCloseTo(PAIR.maxWidth * W, 9);
    expect(() => slotFontSize(0, 1, 1)).toThrow(RangeError);
  });

  it("draws the arrows pointing up and down, as tall and as wide as asked", () => {
    const up = arrowOutline(true, 2, 1);
    const down = arrowOutline(false, 2, 1);
    const box = (p: [number, number][]) => ({ minX: Math.min(...p.map((q) => q[0])), maxX: Math.max(...p.map((q) => q[0])), minY: Math.min(...p.map((q) => q[1])), maxY: Math.max(...p.map((q) => q[1])) });
    expect(box(up)).toEqual({ minX: -0.5, maxX: 0.5, minY: -1, maxY: 1 });
    expect(box(down)).toEqual({ minX: -0.5, maxX: 0.5, minY: -1, maxY: 1 });
    // the tip: the one point at the very top (up) or bottom (down)
    expect(up.filter((p) => p[1] === 1)).toEqual([[0, 1]]);
    expect(down.filter((p) => p[1] === -1)).toEqual([[0, -1]]);
  });

  it("writes the rain chance with a percent sign", () => {
    expect(rainText(40)).toBe("40%");
    expect(rainText(100)).toBe("100%");
  });
});

describe("hologram v2: the rain chance's drops", () => {
  const drops = rainDrops(TURN_S);
  it("are few and slow, and the same in every run", () => {
    expect(drops.length).toBe(DROPS.count);
    expect(DROPS.count).toBeLessThanOrEqual(8);
    expect(rainDrops(TURN_S)).toEqual(drops);
    for (const d of drops) {
      expect(Number.isInteger(d.falls)).toBe(true);
      // a fall takes about DROPS.fallS (3.5 s): slow
      expect(TURN_S / d.falls).toBeGreaterThan(3);
      expect(Math.abs(d.across)).toBeLessThanOrEqual(0.55);
    }
  });

  it("repeat exactly once per turn, so a clip of one turn loops", () => {
    for (const d of drops) for (const t of [0, 1.3, 6.9, 13.97]) expect(dropFall(d, t + TURN_S, TURN_S)).toBeCloseTo(dropFall(d, t, TURN_S), 9);
  });

  it("the countdown tree's lights twinkle slowly, each its own way, and come back exactly every turn", () => {
    for (let i = 0; i < 8; i++) {
      for (const t of [0, 2.5, 9.1]) {
        const v = twinkle(i, t, TURN_S);
        expect(v).toBeGreaterThanOrEqual(TWINKLE.low);
        expect(v).toBeLessThanOrEqual(1);
        expect(twinkle(i, t + TURN_S, TURN_S)).toBeCloseTo(v, 9);
      }
      // slow: within a frame it changes by little
      expect(Math.abs(twinkle(i, 1 / 30, TURN_S) - twinkle(i, 0, TURN_S))).toBeLessThan(0.03);
    }
    expect(new Set([0, 1, 2, 3].map((i) => twinkle(i, 0, TURN_S).toFixed(3))).size).toBeGreaterThan(1);
  });

  it("fade in under the number and out above the puck", () => {
    expect(dropFade(0)).toBe(0);
    expect(dropFade(1)).toBe(0);
    expect(dropFade(0.5)).toBe(1);
  });
});

describe("the programme's scripts (PLAN-show-structure.md)", () => {
  it("are programmes, and the weather show's script is not", () => {
    for (const s of Object.values(SCRIPTS)) expect(isProgramme(s)).toBe(true);
    expect(isProgramme(showScript)).toBe(false);
  });

  it("each clip starts and ends on a home picture or loops (the repeating clips), and Home 2 is always at the same point of the clock", () => {
    for (const [name, tl] of Object.entries(parsed)) {
      const clips = SCRIPTS[name as keyof typeof SCRIPTS].clips;
      // each join between two clips, the cycle's end included; a join beside a repeating clip is that clip's own start or end
      clips.forEach((c, i) => {
        const next = clips[(i + 1) % clips.length]!;
        if (c.repeat > 1 || next.repeat > 1) return;
        const s = at(tl, c.to);
        expect(isHome1(s) || isHome2(s), `${name}: ${c.name} into ${next.name} at ${c.to}`).toBe(true);
        if (isHome2(s)) expect(s.shaderS, `${name} at ${c.to}: the clock at Home 2`).toBe(0);
      });
    }
  });

  it("the staying clips loop exactly: every frame's state and clock come back a turn later", () => {
    for (const [name, tl] of Object.entries(parsed)) {
      for (const c of SCRIPTS[name as keyof typeof SCRIPTS].clips.filter((x) => x.repeat > 1 || x.name.endsWith("home2"))) {
        expect(c.to - c.from).toBe(TURN_S * tl.fps);
        for (let f = c.from; f <= c.to; f += 7) {
          const a = at(tl, f);
          const b = at(tl, f + (c.to - c.from));
          if (f + (c.to - c.from) > c.to) break;
          expect(b.shaderS, `${name} ${c.name} ${f}`).toBe(a.shaderS);
          expect(((b.state.yawDeg - a.state.yawDeg) % 360 + 360) % 360).toBeCloseTo(0, 6);
          expect({ ...b.state, yawDeg: 0 }).toEqual({ ...a.state, yawDeg: 0 });
        }
        // the frame after the last stands in for the first
        const first = at(tl, c.from);
        const after = at(tl, c.to);
        expect(after.shaderS).toBe(first.shaderS);
        expect({ ...after.state, yawDeg: 0 }).toEqual({ ...first.state, yawDeg: 0 });
      }
    }
  });

  it("the hologram scripts' Home 2 is exactly the projector script's Home 2", () => {
    const p = parsed.projector;
    const ref = at(p, 240);
    expect(isHome2(ref)).toBe(true);
    for (const f of [240, 300, 659, 660]) {
      const s = at(p, f);
      expect(s.state).toEqual(ref.state);
    }
    expect(at(p, 660).shaderS).toBe(0);
    // (the turn of the hidden number does not matter: nothing is shown at Home 2)
    const drawn = (s: ReturnType<typeof at>) => ({ ...s.state, yawDeg: null });
    for (const tl of [parsed.temps, parsed.tempsSway, parsed.rain, parsed.countdown]) {
      expect(drawn(at(tl, 0))).toEqual(drawn(ref));
      expect(at(tl, 0).shaderS).toBe(ref.shaderS);
      expect(drawn(at(tl, 420))).toEqual(drawn(ref));
      expect(at(tl, 420).shaderS).toBe(0);
    }
  });

  it("the projector script starts and ends on Home 1 and goes up and down in between", () => {
    const p = parsed.projector;
    for (const f of [0, 29, 30, 44, 785, 869, 870]) expect(isHome1(at(p, f)), `frame ${f}`).toBe(true);
    expect(at(p, 75).state.rise).toBeGreaterThan(0.1);
    expect(at(p, 75).state.ring).toBeGreaterThan(0);
    expect(at(p, 130).state.light).toBeGreaterThan(0.3);
    expect(at(p, 130).state.spread).toBeLessThan(0.5);
    expect(at(p, 760).state.rise).toBeGreaterThan(0);
    expect(at(p, 760).state.light).toBe(0);
  });

  it("shows the hologram only between Home 2s, and it is facing front or easing when it scans", () => {
    const t = parsed.temps;
    expect(at(t, 460).state.digits).toBeGreaterThan(0);
    expect(at(t, 460).state.digits).toBeLessThan(1);
    expect(at(t, 630).state.yawDeg).toBe(0);
    expect(at(t, 1050).state.yawDeg).toBe(360);
    // (the morning programme: it fades away late in the leaving clip)
    expect(at(t, 1200).state.digits).toBe(1);
    expect(at(t, 1240).state.digits).toBe(0);
    const r = parsed.rain;
    for (let f = 420; f < 1260; f += 30) expect(at(r, f).state.yawDeg).toBe(0);
    expect(at(r, 700).state.weather).toBe(1);
  });

  it("the sway eases in and out smoothly and swings PROGRAMME_SWAY_DEG either side", () => {
    const sp = parsed.tempsSway.programme.spin;
    const yaw = (f: number) => motionYawDeg(sp, 30, TURN_S, f);
    expect(yaw(sp.from)).toBe(0);
    expect(yaw(sp.from + 105)).toBeCloseTo(PROGRAMME_SWAY_DEG, 9);
    expect(yaw(sp.from + 315)).toBeCloseTo(-PROGRAMME_SWAY_DEG, 9);
    // the speed has no jump where the ease meets the sway, either side
    for (const f of [sp.from, sp.from + 420]) {
      const before = yaw(f) - yaw(f - 1);
      const after = yaw(f + 1) - yaw(f);
      expect(Math.abs(after - before)).toBeLessThan(0.01);
    }
    // at rest before and after
    expect(yaw(sp.from - 80) - yaw(sp.from - 81)).toBeCloseTo(0, 9);
    expect(yaw(sp.from + 420 + 81) - yaw(sp.from + 420 + 80)).toBeCloseTo(0, 9);
    expect(motionYawDeg({ from: 10, turns: 1, ease: 0, mode: "hold" }, 30, TURN_S, 99)).toBe(0);
  });

  it("refuses a script out of order, with a reason", () => {
    const copy = () => JSON.parse(JSON.stringify(temps)) as { hologram: Record<string, unknown> };
    let s = copy();
    s.hologram.digitsOn = [560, 600];
    expect(() => parseProgramme(s, TURN_S)).toThrow(/digitsOn ends .* after the motion's ease-in starts/);
    s = copy();
    delete s.hologram.digitsOff;
    expect(() => parseProgramme(s, TURN_S)).toThrow(/go together/);
    s = copy();
    s.hologram.spin = { from: 630, turns: 1, ease: 80, mode: "wobble" };
    expect(() => parseProgramme(s, TURN_S)).toThrow(/mode/);
    s = copy();
    s.hologram.projector = "down";
    expect(() => parseProgramme(s, TURN_S)).toThrow(/projector/);
    const p = JSON.parse(JSON.stringify(projector)) as typeof projector;
    p.hologram.projector.close = [600, 650];
    p.hologram.spin.from = 240;
    expect(() => parseProgramme({ ...p, hologram: { ...p.hologram, digitsOn: [236, 250], digitsOff: [655, 700] } }, TURN_S)).toThrow(/digitsOff ends .* after close starts/);
    expect(() => parseProgramme({ ...temps, hologram: { ...temps.hologram, phaseFrame: 1260 } }, TURN_S)).toThrow(/phaseFrame/);
  });
});

describe("the morning programme: the full beam, the fades, the tree in the beam (PLAN-morning-programme.md)", () => {
  /** The puck's lens (weather.ts: the puck is 0.5 cm tall, the light leaves 0.02 cm under its top). */
  const LENS_Y = 0.48;
  const W = WINDOW_WIDTH_CM;
  /** A two-digit number's ink height at today's size (cm; Droid Sans Bold "88" at TWO_DIGIT_WIDTH of the window, measured). */
  const TWO_DIGIT_H = 3.175;

  it("reads beam=full and tree=beam, and still refuses the rest", () => {
    expect(params("weather=1&beam=full").weather).toMatchObject({ beam: "full" });
    expect(params("weather=1&beam=full&count=21&tree=beam").weather).toMatchObject({ beam: "full", count: 21, tree: "beam" });
    expect(params("weather=1&tree=beam").warnings).toEqual(["ignored tree=beam (only with count)"]);
    expect(params("weather=1&beam=wide").warnings).toEqual(["ignored beam=wide (fixed, full)"]);
  });

  /** This morning's beam: Home 2's with beam=fixed, a two-digit number (the take report, main before 4 Dec evening). */
  const OLD = { y: 8.053, r: 2.319 };
  const top = shortBeamTop(OLD, LENS_Y);

  it("is this morning's Home 2 beam cut short: its lens, its opening, its radius at the cut the old cone's", () => {
    expect(top.y).toBe(FULL_BEAM.topY);
    expect(FULL_BEAM.lensR).toBe(0.14);
    expect(top.r).toBeCloseTo(1.605, 2);
    // the same opening: the radius grows as much per cm as the old cone's did
    expect((top.r - FULL_BEAM.lensR) / (top.y - LENS_Y)).toBeCloseTo((OLD.r - FULL_BEAM.lensR) / (OLD.y - LENS_Y), 9);
    expect(top.y).toBeLessThan(OLD.y);
  });

  it("stays inside the window and the walls", () => {
    expect(FULL_BEAM.topY).toBeLessThan(GO_WINDOW.height);
    expect(top.r).toBeLessThan(W / 2);
    // the rain's drops, a column over the beam's top, not deep enough to reach the glass or the back
    expect(top.r * FULL_BEAM.dropsDepthK).toBeLessThan(2.1);
  });

  it("ends at the lowest point of what is shown: the low temperature's bottom", () => {
    // the pair (A, high over low): its bottom at the beam's top, within 0.02 cm
    const a = pairSlotsY("A", PAIR.A.hi * TWO_DIGIT_H, PAIR.A.lo * TWO_DIGIT_H);
    expect(Math.abs(a.bottom - FULL_BEAM.topY)).toBeLessThan(0.02);
    // the rain chance's number, its top level with the pair's (weather.ts buildStack), clear above it:
    // the drops fall about 2.8 cm from under it (at its tallest, two digits at today's size) to the beam's top
    expect(a.top - TWO_DIGIT_H - FULL_BEAM.topY).toBeGreaterThan(2.7);
  });

  it("stands the countdown's tree on the beam's top, the number over it no higher than the big temperature", () => {
    const k = TREE_IN_BEAM.treeH / 3.2;
    // (the tree's foot is the beam's top: weather.ts buildStack); the star's tip 3.33 above the foot at k = 1
    const starTip = FULL_BEAM.topY + 3.33 * k;
    const pairTop = pairSlotsY("A", PAIR.A.hi * TWO_DIGIT_H, PAIR.A.lo * TWO_DIGIT_H).top;
    const numberBottom = pairTop - TREE_IN_BEAM.numberShare * TWO_DIGIT_H;
    expect(numberBottom - starTip).toBeGreaterThan(0.2);
    // the tree, star included, not much under 2.8 cm; the number not much smaller than today's
    expect(3.33 * k).toBeGreaterThan(2.7);
    expect(TREE_IN_BEAM.numberShare).toBeGreaterThan(0.9);
    // its widest part, the lowest tier (radius 0.95 at k = 1), within the beam's top width
    expect(0.95 * k).toBeLessThan(top.r);
  });

  it("every programme script uses the full beam, and the countdown's tree is in it", () => {
    for (const s of Object.values(SCRIPTS)) expect(s.page).toMatch(/(^|&)beam=full(&|$)/);
    expect(countdown.page).toMatch(/(^|&)tree=beam(&|$)/);
  });

  it("each hologram fades up in about 1.2 s early in its arriving clip and away in about 1 s late in its leaving clip", () => {
    let emptyBetween = 0;
    for (const [name, s] of [["temps", temps], ["tempsSway", tempsSway], ["rain", rain], ["countdown", countdown]] as const) {
      const h = s.hologram as { digitsOn: number[]; digitsOff: number[]; weatherOn?: number[]; weatherOff?: number[] };
      const inClip = s.clips[1]!;
      const outClip = s.clips[s.clips.length - 1]!;
      expect((h.digitsOn[1]! - h.digitsOn[0]!) / s.fps, name).toBeCloseTo(1.2, 1);
      expect((h.digitsOff[1]! - h.digitsOff[0]!) / s.fps, name).toBeCloseTo(1.0, 1);
      // the weather round it (the drops) fades with it
      if (h.weatherOn) {
        expect(h.weatherOn, name).toEqual(h.digitsOn);
        expect(h.weatherOff, name).toEqual(h.digitsOff);
      }
      // from the end of one hologram's fade to the start of the next one's: about a second of empty beam
      const empty = (h.digitsOn[0]! - inClip.from + outClip.to - h.digitsOff[1]!) / s.fps;
      expect(empty, name).toBeGreaterThan(0.6);
      expect(empty, name).toBeLessThanOrEqual(1.1);
      emptyBetween = empty;
      // shown in full while it stays
      const tl = parsed[name];
      for (let f = s.clips.find((c) => c.repeat > 1)!.from; f < outClip.from; f += 30) expect(at(tl, f).state.digits).toBe(1);
    }
    expect(emptyBetween).toBeCloseTo(1, 1);
  });
});
