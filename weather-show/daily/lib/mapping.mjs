// From the forecast to the page's settings: hi, lo and wx (PLAN-weather-show.md, step 5, part B).

/** WMO weather codes (as Open-Meteo returns them) to the show's weather kinds. */
export function kindForCode(code) {
  if (!Number.isInteger(code)) return null;
  if (code === 0) return "clear";
  if (code === 1 || code === 2) return "partly";
  if (code === 3 || code === 45 || code === 48) return "cloudy";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95 && code <= 99) return "storm";
  return null;
}

/** Words for the log only. */
export const CODE_WORDS = {
  0: "clear sky", 1: "mainly clear", 2: "partly cloudy", 3: "overcast", 45: "fog", 48: "rime fog",
  51: "light drizzle", 53: "drizzle", 55: "dense drizzle", 56: "freezing drizzle", 57: "dense freezing drizzle",
  61: "slight rain", 63: "rain", 65: "heavy rain", 66: "freezing rain", 67: "heavy freezing rain",
  71: "slight snow", 73: "snow", 75: "heavy snow", 77: "snow grains",
  80: "slight showers", 81: "showers", 82: "violent showers", 85: "snow showers", 86: "heavy snow showers",
  95: "thunderstorm", 96: "thunderstorm with hail", 99: "thunderstorm with heavy hail",
};

/**
 * What a kind shows while it is not enabled: the first enabled kind in its list. Ordered from the
 * most to the least alike, ending in "clear", which is always the nearest calm picture.
 */
export const STAND_INS = Object.freeze({
  clear: ["partly", "cloudy"],
  partly: ["clear", "cloudy"],
  cloudy: ["partly", "clear"],
  rain: ["storm", "cloudy", "partly", "clear"],
  storm: ["rain", "cloudy", "partly", "clear"],
  snow: ["cloudy", "partly", "clear"],
});

/** Whole degrees, never "-0". */
export function roundTemp(x) {
  const r = Math.round(x);
  return r === 0 ? 0 : r;
}

/**
 * The day's show from a parsed forecast. Returns
 *   { ok: true, hi, lo, wx, wanted, notes }   (wx: what the show uses; wanted: what the forecast asked for)
 * or { ok: false, reason, notes }             (the show on the Go stays as it is).
 */
export function decideShow(forecast, { enabled, rainChanceMin, numberRange }) {
  const notes = [];
  const { code, chance, hiF, loF } = forecast;
  const fromCode = kindForCode(code);
  if (!fromCode) return { ok: false, reason: `WMO weather code ${code} is not in the mapping`, notes };
  let wanted = fromCode;
  if ((fromCode === "rain" || fromCode === "storm") && chance !== null && chance < rainChanceMin) {
    wanted = "partly";
    notes.push(`${fromCode} with a ${chance} % chance (under ${rainChanceMin} %) is shown as partly`);
  } else if ((fromCode === "rain" || fromCode === "storm") && chance === null) {
    notes.push(`no rain chance in the forecast: ${fromCode} kept`);
  }
  let wx = wanted;
  if (!enabled.includes(wanted)) {
    wx = (STAND_INS[wanted] ?? []).find((k) => enabled.includes(k));
    if (!wx) return { ok: false, reason: `${wanted} is not enabled and has no enabled stand-in (enabled: ${enabled.join(", ")})`, notes };
    notes.push(`${wanted} is not enabled yet (enabled: ${enabled.join(", ")}): shown as ${wx}`);
  }
  const hi = roundTemp(hiF);
  const lo = roundTemp(loF);
  for (const [k, v] of [["high", hi], ["low", lo]]) {
    if (!(v >= numberRange.min && v <= numberRange.max)) return { ok: false, reason: `the ${k} ${v}° is outside what the number can show (${numberRange.min} to ${numberRange.max})`, notes };
  }
  if (lo > hi) return { ok: false, reason: `the low ${lo} is above the high ${hi}`, notes };
  return { ok: true, hi, lo, wx, wanted, notes };
}

/** The loop maker's --page value for the day. */
export function pageFor({ hi, lo, wx }) {
  return `hi=${hi}&lo=${lo}&wx=${wx}`;
}
