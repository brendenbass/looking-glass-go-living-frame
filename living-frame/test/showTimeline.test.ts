import { describe, expect, it } from "vitest";
import script from "../../weather-show/show-timeline.json";
import { BEAM_NARROW, LOAD_PULSE_LOW, LOAD_REACH, hologramStateAt, lightOnLevel, parseShowTimeline, spinYawDeg, type ShowTimeline } from "../src/scene/showTimeline";
import { faceWeights, parseWeatherParams } from "../src/scene/weatherLayout";

const TURN_S = 14;
const tl: ShowTimeline = parseShowTimeline(script, TURN_S);
const H = tl.hologram;
const at = (f: number, cycle = 1) => hologramStateAt(tl, (cycle * tl.cycleFrames + f) / tl.fps);
const copy = () => JSON.parse(JSON.stringify(script)) as typeof script;

describe("the weather show's hologram timeline (step 3)", () => {
  it("reads the show's script", () => {
    expect(tl.fps).toBe(30);
    expect(tl.cycleFrames).toBe(2000);
    expect(H.spin).toEqual({ from: 885, turns: 1, ease: 80 });
    expect(H.park).toEqual({ x: -1.9, z: -1.3 });
  });

  it("refuses a script out of order, with a reason", () => {
    let s = copy();
    s.hologram.loading = [500, 560];
    expect(() => parseShowTimeline(s, TURN_S)).toThrow(/rise ends .* after loading starts/);
    s = copy();
    s.hologram.glide = [560, 600];
    expect(() => parseShowTimeline(s, TURN_S)).toThrow(/loading ends .* after glide starts/);
    s = copy();
    s.hologram.buttonDown = [470, 700];
    expect(() => parseShowTimeline(s, TURN_S)).toThrow(/buttonDown ends .* after glide starts/);
    s = copy();
    s.hologram.sink = [1390, 1440];
    expect(() => parseShowTimeline(s, TURN_S)).toThrow(/lightOff ends .* after sink starts/);
    s = copy();
    s.hologram.spin.from = 30;
    expect(() => parseShowTimeline(s, TURN_S)).toThrow(/fit in the cycle/);
    expect(() => parseShowTimeline(script, 14.01)).toThrow(/whole number of frames/);
    s = copy();
    (s.hologram as { rise: unknown }).rise = [372];
    expect(() => parseShowTimeline(s, TURN_S)).toThrow(/hologram.rise/);
  });

  it("is an empty shelf while the cat sleeps, wakes and comes home: nothing of it drawn", () => {
    for (const f of [0, 100, 199, 200, 479, 1480, 1600, 1999]) {
      const s = at(f);
      expect(s.rise).toBe(0);
      expect(s.light).toBe(0);
      expect(s.digits).toBe(0);
      expect(s.weather).toBe(0);
      expect(s.ring).toBe(0);
    }
  });

  it("the button rises for the tap and sinks before the projector comes up", () => {
    for (const f of [0, 199, 235, 1999]) expect(at(f).button).toBe(0);
    for (const f of [270, 300, 404]) expect(at(f).button).toBe(1);
    expect(at(435).button).toBe(0);
    expect(H.buttonDown![1]).toBeLessThanOrEqual(H.rise[0]);
  });

  it("raises the projector, then shows only the small pulsing loading light; the number waits for the cat to go", () => {
    expect(at(510).rise).toBeGreaterThan(0.3);
    expect(at(510).rise).toBeLessThan(0.7);
    expect(at(510).ring).toBeGreaterThan(0.5);
    expect(at(540).rise).toBe(1);
    expect(at(540).light).toBe(0);
    // switched on: a short ray at the lens, never the beam, pulsing gently until the cat has gone
    for (let f = H.loading[1]; f < H.expand[0]; f++) {
      const s = at(f);
      expect(s).toMatchObject({ rise: 1, reach: LOAD_REACH, spread: BEAM_NARROW, digits: 0, weather: 0, glide: f < H.glide![0] ? 0 : s.glide });
      expect(s.light).toBeGreaterThanOrEqual(LOAD_PULSE_LOW - 1e-9);
      expect(s.light).toBeLessThanOrEqual(1);
    }
    const levels = Array.from({ length: 96 }, (_, i) => at(H.loading[1] + i).light);
    expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(0.4);
  });

  it("once the cat has gone the projector glides to its place, then the light expands into the full cone, and 02-wake ends calm", () => {
    for (const f of [480, 585, 694]) expect(at(f).glide).toBe(0);
    expect(at(715).glide).toBeGreaterThan(0.3);
    expect(at(715).glide).toBeLessThan(0.7);
    expect(at(735).glide).toBe(1);
    expect(at(729).reach).toBe(LOAD_REACH);
    expect(at(735).spread).toBeLessThan(0.3);
    const wakeEnd = script.clips.find((c) => c.name === "02-wake")!.to;
    for (let f = H.expand[1]; f <= wakeEnd; f++) expect(at(f)).toMatchObject({ rise: 1, light: 1, reach: 1, spread: 1, digits: 0, weather: 0, glide: 1, button: 0 });
    expect(at(H.spin.from).glide).toBe(1);
    const s = copy();
    delete (s.hologram as { glide?: unknown }).glide;
    expect(() => parseShowTimeline(s, TURN_S)).toThrow(/park and hologram.glide go together/);
  });

  it("no cut falls while the loading light is on or the light is expanding", () => {
    for (const c of script.clips) expect(c.to <= H.loading[0] || c.to >= H.expand[1]).toBe(true);
  });

  it("the switch-on flickers before it steadies", () => {
    const levels = Array.from({ length: 41 }, (_, i) => lightOnLevel(i / 40));
    let dips = 0;
    for (let i = 1; i < levels.length - 1; i++) if (levels[i]! < levels[i - 1]! && levels[i]! <= levels[i + 1]!) dips++;
    expect(dips).toBeGreaterThanOrEqual(2);
    expect(lightOnLevel(0)).toBe(0);
    expect(lightOnLevel(1)).toBe(1);
    expect(Math.max(...levels)).toBeLessThanOrEqual(1);
  });

  it("the number faces the viewer, scanned in and at full speed, where the weather clip starts; one exact turn later the same", () => {
    const w = 360 / (TURN_S * tl.fps);
    const start = at(H.spin.from);
    expect(start.digits).toBe(1);
    expect(start.weather).toBe(1);
    expect(start.spread).toBe(1);
    expect(start.yawDeg).toBeCloseTo(0, 9);
    expect(at(H.spin.from + 1).yawDeg - start.yawDeg).toBeCloseTo(w, 9);
    expect(start.yawDeg - at(H.spin.from - 1).yawDeg).toBeCloseTo(w, 3);
    const end = at(H.spin.from + TURN_S * tl.fps);
    expect(end.yawDeg).toBeCloseTo(360, 9);
    for (const k of ["rise", "light", "reach", "spread", "digits", "weather", "ring"] as const) expect(end[k]).toBe(start[k]);
    expect(faceWeights(end.yawDeg).front).toBeCloseTo(faceWeights(start.yawDeg).front, 9);
  });

  it("the turn's speed has no corners: it eases in from still and out to still", () => {
    const yaw = (f: number) => spinYawDeg(H.spin, tl.fps, TURN_S, f);
    const w = 360 / (TURN_S * tl.fps);
    let worst = 0;
    for (let f = H.spin.from - H.spin.ease - 5; f < H.spin.from + 420 + H.spin.ease + 5; f++) {
      const a = yaw(f + 1) - yaw(f);
      const b = yaw(f + 2) - yaw(f + 1);
      worst = Math.max(worst, Math.abs(b - a));
      expect(a).toBeGreaterThanOrEqual(-1e-9);
      expect(a).toBeLessThanOrEqual(w + 1e-9);
    }
    expect(worst).toBeLessThan(0.04 * w);
    expect(yaw(H.spin.from - H.spin.ease - 10)).toBeCloseTo(-w * H.spin.ease / 2, 9);
    expect(yaw(H.spin.from + 420 + H.spin.ease + 10)).toBeCloseTo(360 + (w * H.spin.ease) / 2, 9);
  });

  it("then scans the number off, closes the beam, puts the light out and sinks the projector: an empty shelf again", () => {
    expect(at(1340).digits).toBeGreaterThan(0.3);
    expect(at(1340).digits).toBeLessThan(0.7);
    expect(at(1370).digits).toBe(0);
    expect(at(1390).weather).toBe(0);
    expect(at(1400).spread).toBeCloseTo(BEAM_NARROW, 9);
    expect(at(1425).light).toBe(0);
    expect(at(1455).rise).toBeGreaterThan(0.2);
    expect(at(1480).rise).toBe(0);
  });

  it("every cycle is the same, and the cycle's frame is found exactly on whole frames", () => {
    for (const f of [0, 431, 885, 1304, 1999]) expect(at(f, 3)).toEqual(at(f, 1));
    expect(hologramStateAt(tl, 2000 / 30)).toEqual(at(0, 1));
  });
});

describe("the projector's place (weather show)", () => {
  const read = (q: string) => parseWeatherParams((k) => new URLSearchParams(q).get(k));

  it("puckX and puckZ move the puck; absent, it stays where step 1 put it", () => {
    expect(read("weather=1").weather).not.toHaveProperty("puckX");
    const r = read("weather=1&puckX=-0.8&puckZ=-1.3");
    expect(r.warnings).toEqual([]);
    expect(r.weather).toMatchObject({ puckX: -0.8, puckZ: -1.3 });
  });

  it("a place off the board is refused", () => {
    const r = read("weather=1&puckX=-3&puckZ=0");
    expect(r.warnings).toEqual(["ignored puckX=-3 (cm from -2.3 to 2.3)", "ignored puckZ=0 (cm from -6.5 to -1.2)"]);
    expect(r.weather).not.toHaveProperty("puckX");
  });

  it("without weather=1 they are ignored", () => {
    expect(read("puckX=1").warnings).toEqual(["ignored puckX=1 (needs weather=1)"]);
  });
});
