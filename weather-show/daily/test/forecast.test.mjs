import { test } from "node:test";
import assert from "node:assert/strict";
import { forecastUrl, parseForecast, fetchForecast, ForecastRefused, dateIn } from "../lib/forecast.mjs";
import { LOCATION, USER_AGENT } from "../lib/config.mjs";
import { forecastBody, forecastBodySun, fakeFetch } from "./helpers.mjs";

const today = "2026-12-02";

test("the request: New York's city coordinates, today only, °F, the four fields, nothing else", () => {
  const u = new URL(forecastUrl(LOCATION));
  assert.equal(u.origin, "https://api.open-meteo.com");
  assert.equal(u.pathname, "/v1/forecast");
  assert.deepEqual(Object.fromEntries(u.searchParams), {
    latitude: "40.71",
    longitude: "-74.01",
    daily: "temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max",
    temperature_unit: "fahrenheit",
    timezone: "America/New_York",
    forecast_days: "1",
  });
});

test("the client name is generic", async () => {
  const f = fakeFetch(() => forecastBody({ date: today }));
  await fetchForecast({ fetch: f, location: LOCATION, userAgent: USER_AGENT, today, sleep: async () => {} });
  assert.equal(f.calls.length, 1);
  assert.deepEqual(Object.keys(f.calls[0].init.headers).sort(), ["Accept", "User-Agent"]);
  assert.equal(f.calls[0].init.headers["User-Agent"], "weather-show-daily/1.0");
});

test("a good answer is parsed; a missing chance is null", () => {
  const p = parseForecast(forecastBody({ date: today, hi: 80.1, lo: 61.3, code: 61, chance: 70 }), { today });
  assert.deepEqual(p, { date: today, hiF: 80.1, loF: 61.3, code: 61, chance: 70, units: "°F" });
  const b = forecastBody({ date: today });
  b.daily.precipitation_probability_max = [null];
  assert.equal(parseForecast(b, { today }).chance, null);
});

test("bad answers are refused", () => {
  assert.throws(() => parseForecast(forecastBody({ date: "2026-12-01" }), { today }), /forecast is for 2026-12-01, but today is 2026-12-02/);
  assert.throws(() => parseForecast(forecastBody({ date: today, unit: "°C" }), { today }), /not °F/);
  assert.throws(() => parseForecast({}, { today }), ForecastRefused);
  const b = forecastBody({ date: today });
  b.daily.temperature_2m_max = [null];
  assert.throws(() => parseForecast(b, { today }), /no usable high and low/);
  const c = forecastBody({ date: today });
  c.daily.weather_code = [2.5];
  assert.throws(() => parseForecast(c, { today }), /no usable weather code/);
});

test("network faults are tried again after a wait; a refused answer is not", async () => {
  const waits = [];
  const sleep = async (ms) => waits.push(ms);
  const f = fakeFetch(() => forecastBody({ date: today }), { fail: 2 });
  const r = await fetchForecast({ fetch: f, location: LOCATION, userAgent: USER_AGENT, today, sleep, tries: 3, waitMs: [30_000, 60_000] });
  assert.equal(r.hiF, 76.4);
  assert.equal(f.calls.length, 3);
  assert.deepEqual(waits, [30_000, 60_000]);

  const down = fakeFetch(() => forecastBody({ date: today }), { status: 503 });
  await assert.rejects(fetchForecast({ fetch: down, location: LOCATION, userAgent: USER_AGENT, today, sleep, tries: 3 }), /no forecast after 3 tries \(last: Open-Meteo answered HTTP 503\)/);
  assert.equal(down.calls.length, 3);

  const stale = fakeFetch(() => forecastBody({ date: "2026-11-30" }));
  await assert.rejects(fetchForecast({ fetch: stale, location: LOCATION, userAgent: USER_AGENT, today, sleep, tries: 3 }), ForecastRefused);
  assert.equal(stale.calls.length, 1);
});

test("today is the date in New York's time zone", () => {
  assert.equal(dateIn("America/New_York", new Date("2026-12-02T04:30:00Z")), "2026-12-01");
  assert.equal(dateIn("America/New_York", new Date("2026-12-02T05:30:00Z")), "2026-12-02");
});

test("the programme also asks for the day's sunrise and sunset, in the same call; without them the day still goes on", async () => {
  const today = "2026-12-04";
  const u = new URL(forecastUrl(LOCATION, { sun: true }));
  assert.equal(u.searchParams.get("daily"), "temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,sunrise,sunset");
  const p = parseForecast(forecastBodySun({ date: today }), { today, sun: true });
  assert.equal(p.sunrise, "2026-12-04T07:05");
  assert.equal(p.sunset, "2026-12-04T17:31");
  // the cat show's answer is unchanged by the extra fields
  assert.deepEqual(Object.keys(parseForecast(forecastBodySun({ date: today }), { today })), ["date", "hiF", "loF", "code", "chance", "units"]);
  for (const [o, why] of [[{ sunrise: null }, /no usable sunrise/], [{ sunrise: "7:05" }, /no usable sunrise/], [{ sunrise: "18:00" }, /not on 2026-12-04 in that order/]]) {
    const q = parseForecast(forecastBodySun({ date: today, ...o }), { today, sun: true });
    assert.equal(q.sunrise, null);
    assert.equal(q.sunset, null);
    assert.match(q.sunNote, why);
  }
  const f = fakeFetch(() => forecastBodySun({ date: today }));
  const r = await fetchForecast({ fetch: f, location: LOCATION, userAgent: USER_AGENT, today, sleep: async () => {}, sun: true });
  assert.equal(r.sunset, "2026-12-04T17:31");
  assert.equal(f.calls.length, 1);
});

test("a place in celsius asks for and accepts celsius, and refuses fahrenheit", () => {
  const place = { ...LOCATION, units: "celsius" };
  assert.equal(new URL(forecastUrl(place)).searchParams.get("temperature_unit"), "celsius");
  const c = forecastBody({ date: today, unit: "°C" });
  assert.equal(parseForecast(c, { today, units: "celsius" }).units, "°C");
  assert.throws(() => parseForecast(c, { today }), /not °F/);
  assert.throws(() => parseForecast(forecastBody({ date: today, unit: "°F" }), { today, units: "celsius" }), /not °C/);
});
