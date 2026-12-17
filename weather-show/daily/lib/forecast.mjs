// Today's forecast from Open-Meteo: free, no key, no account. Only the city's coordinates and a
// generic client name are sent.

const DAILY_FIELDS = ["temperature_2m_max", "temperature_2m_min", "weather_code", "precipitation_probability_max"];
/** Asked for only by the programme (`sun`): the day's sunrise and sunset, local time in the location's zone ("2026-12-04T07:05"). */
const SUN_FIELDS = ["sunrise", "sunset"];
const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export function forecastUrl(location, { sun = false } = {}) {
  const q = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    daily: (sun ? [...DAILY_FIELDS, ...SUN_FIELDS] : DAILY_FIELDS).join(","),
    temperature_unit: location.units ?? "fahrenheit",
    timezone: location.timezone,
    forecast_days: "1",
  });
  return `https://api.open-meteo.com/v1/forecast?${q}`;
}

/** A bad answer (not a network fault): retrying does not help. */
export class ForecastRefused extends Error {}

/** "2026-12-01" for `date` in the given time zone. */
export function dateIn(timezone, date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/**
 * Checks Open-Meteo's answer and returns { date, hiF, loF, code, chance, units }; with `sun` also
 * { sunrise, sunset } (local time strings, both null with a `sunNote` if missing, malformed or not
 * in that order).
 */
export function parseForecast(body, { today, sun = false, units = "fahrenheit" }) {
  const degrees = units === "celsius" ? "°C" : "°F";
  const d = body?.daily;
  if (!d || typeof d !== "object") throw new ForecastRefused("the answer has no daily forecast");
  for (const k of ["time", ...DAILY_FIELDS]) if (!Array.isArray(d[k]) || d[k].length < 1) throw new ForecastRefused(`the answer has no daily ${k}`);
  const date = d.time[0];
  if (date !== today) throw new ForecastRefused(`the forecast is for ${date}, but today is ${today}`);
  const unit = body.daily_units?.temperature_2m_max;
  if (unit !== undefined && unit !== degrees) throw new ForecastRefused(`temperatures came in ${unit}, not ${degrees}`);
  const hiF = d.temperature_2m_max[0];
  const loF = d.temperature_2m_min[0];
  const code = d.weather_code[0];
  const rawChance = d.precipitation_probability_max[0];
  if (!Number.isFinite(hiF) || !Number.isFinite(loF)) throw new ForecastRefused(`no usable high and low (${hiF}, ${loF})`);
  if (!Number.isInteger(code)) throw new ForecastRefused(`no usable weather code (${code})`);
  const chance = Number.isFinite(rawChance) ? rawChance : null;
  const out = { date, hiF, loF, code, chance, units: unit ?? degrees };
  if (sun) {
    // Not a reason to refuse the day: without them the holograms still play (sunNote says why they are null).
    const sunrise = d.sunrise?.[0];
    const sunset = d.sunset?.[0];
    if (!LOCAL_TIME.test(sunrise ?? "") || !LOCAL_TIME.test(sunset ?? "")) Object.assign(out, { sunrise: null, sunset: null, sunNote: `no usable sunrise and sunset in the answer (${sunrise}, ${sunset})` });
    else if (!sunrise.startsWith(date) || !sunset.startsWith(date) || !(sunrise < sunset)) Object.assign(out, { sunrise: null, sunset: null, sunNote: `sunrise ${sunrise} and sunset ${sunset} are not on ${date} in that order` });
    else Object.assign(out, { sunrise, sunset });
  }
  return out;
}

/** Fetches and checks today's forecast; network faults and server errors are tried again after a wait. */
export async function fetchForecast({ fetch, location, userAgent, today, sleep, tries = 3, waitMs = [30_000, 60_000], timeoutMs = 20_000, log = () => {}, sun = false }) {
  const url = forecastUrl(location, { sun });
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": userAgent, Accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`Open-Meteo answered HTTP ${res.status}`);
      let body;
      try {
        body = await res.json();
      } catch {
        throw new ForecastRefused("the answer is not JSON");
      }
      return { url, ...parseForecast(body, { today, sun, units: location.units }) };
    } catch (err) {
      if (err instanceof ForecastRefused) throw err;
      last = err;
      log(`forecast try ${i + 1} of ${tries} failed: ${err.message}`);
      if (i < tries - 1) await sleep(waitMs[Math.min(i, waitMs.length - 1)]);
    }
  }
  throw new Error(`no forecast after ${tries} tries (last: ${last?.message})`);
}
