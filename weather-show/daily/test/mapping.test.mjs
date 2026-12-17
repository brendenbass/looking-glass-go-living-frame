import { test } from "node:test";
import assert from "node:assert/strict";
import { kindForCode, decideShow, roundTemp, pageFor, STAND_INS } from "../lib/mapping.mjs";
import { ENABLED_WX, NUMBER_RANGE, RAIN_CHANCE_MIN } from "../lib/config.mjs";

const ALL = ["clear", "partly", "cloudy", "rain", "snow", "storm"];
const base = { enabled: ALL, rainChanceMin: RAIN_CHANCE_MIN, numberRange: NUMBER_RANGE };
const fc = (o) => ({ hiF: 75.4, loF: 51.6, code: 0, chance: 0, ...o });

test("WMO codes map to the plan's kinds", () => {
  const want = { 0: "clear", 1: "partly", 2: "partly", 3: "cloudy", 45: "cloudy", 48: "cloudy", 95: "storm", 96: "storm", 99: "storm" };
  for (const c of [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82]) want[c] = "rain";
  for (const c of [71, 73, 75, 77, 85, 86]) want[c] = "snow";
  for (const [code, kind] of Object.entries(want)) assert.equal(kindForCode(Number(code)), kind, `code ${code}`);
  for (const code of [4, 10, 44, 50, 68, 70, 78, 83, 84, 87, 94, 100, -1, 2.5, NaN]) assert.equal(kindForCode(code), null, `code ${code}`);
});

test("rain or storm under 40 % is partly; 40 % and over stays; an unknown chance keeps the kind", () => {
  assert.equal(decideShow(fc({ code: 63, chance: 39 }), base).wx, "partly");
  assert.equal(decideShow(fc({ code: 95, chance: 20 }), base).wx, "partly");
  assert.equal(decideShow(fc({ code: 63, chance: 40 }), base).wx, "rain");
  assert.equal(decideShow(fc({ code: 95, chance: 80 }), base).wx, "storm");
  const unknown = decideShow(fc({ code: 95, chance: null }), base);
  assert.equal(unknown.wx, "storm");
  assert.match(unknown.notes.join(), /no rain chance/);
  // snow is not downgraded by the rain chance
  assert.equal(decideShow(fc({ code: 73, chance: 10 }), base).wx, "snow");
});

test("a kind that is not enabled shows its nearest enabled stand-in, and says so", () => {
  const today = { ...base, enabled: ENABLED_WX.filter((k) => k !== "snow") }; // as if snow were not enabled
  assert.deepEqual([...ENABLED_WX].sort(), [...ALL].sort());
  assert.equal(decideShow(fc({ code: 63, chance: 90 }), today).wx, "rain");
  const cases = { 71: "cloudy" };
  for (const [code, wx] of Object.entries(cases)) {
    const d = decideShow(fc({ code: Number(code), chance: 90 }), today);
    assert.equal(d.ok, true);
    assert.equal(d.wx, wx, `code ${code}`);
    assert.notEqual(d.wanted, d.wx);
    assert.match(d.notes.join(), /not enabled yet/);
  }
  // once partly is enabled, cloudy prefers it to clear
  assert.equal(decideShow(fc({ code: 3 }), { ...base, enabled: ["clear", "partly", "rain", "snow"] }).wx, "partly");
  // a storm at 20 % becomes partly; with partly not enabled it shows clear
  const s = decideShow(fc({ code: 95, chance: 20 }), { ...base, enabled: ["clear", "storm"] });
  assert.equal(s.wanted, "partly");
  assert.equal(s.wx, "clear");
  assert.equal(decideShow(fc({ code: 95, chance: 20 }), today).wx, "partly");
  // no enabled stand-in: refused
  const none = decideShow(fc({ code: 3 }), { ...base, enabled: ["snow"] });
  assert.equal(none.ok, false);
  assert.match(none.reason, /no enabled stand-in/);
  for (const k of ALL) assert.ok(Array.isArray(STAND_INS[k]), k);
});

test("hi and lo are rounded; numbers the hologram cannot show are refused", () => {
  const d = decideShow(fc({ hiF: 75.5, loF: 51.49 }), base);
  assert.deepEqual([d.hi, d.lo], [76, 51]);
  assert.equal(roundTemp(-0.4), 0);
  assert.ok(Object.is(roundTemp(-0.4), 0));
  for (const [hiF, loF] of [[200.2, 70], [35, -99.6]]) {
    const r = decideShow(fc({ hiF, loF }), base);
    assert.equal(r.ok, false, `${hiF}/${loF}`);
    assert.match(r.reason, /outside what the number can show/);
  }
  for (const [hiF, loF] of [[99.4, 9.5], [104.2, 81], [5, -3.2], [35, -18]]) assert.equal(decideShow(fc({ hiF, loF }), base).ok, true, `${hiF}/${loF}`);
  const swapped = decideShow(fc({ hiF: 50, loF: 60 }), base);
  assert.equal(swapped.ok, false);
  assert.match(swapped.reason, /above the high/);
  const unknown = decideShow(fc({ code: 5 }), base);
  assert.equal(unknown.ok, false);
  assert.match(unknown.reason, /not in the mapping/);
});

test("the page setting the loop maker gets", () => {
  assert.equal(pageFor({ hi: 76, lo: 52, wx: "clear" }), "hi=76&lo=52&wx=clear");
});
