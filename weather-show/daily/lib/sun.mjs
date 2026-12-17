// The village by day and by night (PLAN-morning-programme.md part B, stage 2): from the day's
// sunrise and sunset (Open-Meteo's local times in the location's zone) to which version plays now
// and the two moments the Go switches by itself. The Go's clock is UTC, so its timers get UTC times.

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Minutes the zone is ahead of UTC at the instant `ms` (New York in winter: -300). */
function offsetMinutes(timeZone, ms) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(ms))
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, Number(p.value)]),
  );
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour % 24, parts.minute, parts.second);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60_000);
}

/** "2026-12-04T07:07" in `timeZone` as a Date (the instant). */
export function zonedToUtc(local, timeZone) {
  const m = LOCAL.exec(local ?? "");
  if (!m) throw new Error(`not a local time: ${local}`);
  const guess = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  let ms = guess - offsetMinutes(timeZone, guess) * 60_000;
  ms = guess - offsetMinutes(timeZone, ms) * 60_000; // right across a change of the clocks
  return new Date(ms);
}

/**
 * The day's sun times for the village: the forecast's, else the last push's times on today's date
 * (a minute or two off), else null (no switching). Resolves { sunrise, sunset, from } (local times).
 */
export function sunFor(fc, record, today) {
  if (fc?.sunrise && fc?.sunset) return { sunrise: fc.sunrise, sunset: fc.sunset, from: "the forecast" };
  const r = record?.sun;
  if (r?.sunrise && r?.sunset && LOCAL.test(r.sunrise) && LOCAL.test(r.sunset)) return { sunrise: `${today}T${r.sunrise.slice(11)}`, sunset: `${today}T${r.sunset.slice(11)}`, from: `the last push's times (${r.sunrise.slice(0, 10)})` };
  return null;
}

/** The day's two switches: [{ at: Date, target: "day" }, { at: Date, target: "night" }] (sunrise, sunset). */
export function sunEvents(sun, timeZone) {
  if (!sun) return [];
  return [
    { at: zonedToUtc(sun.sunrise, timeZone), target: "day", local: sun.sunrise.slice(11) },
    { at: zonedToUtc(sun.sunset, timeZone), target: "night", local: sun.sunset.slice(11) },
  ];
}

/** Which village plays at `now`: day between sunrise and sunset, night otherwise ("day if it's not night"). */
export function villageFor(now, events) {
  const rise = events.find((e) => e.target === "day");
  const set = events.find((e) => e.target === "night");
  if (!rise || !set) return null;
  return now >= rise.at && now < set.at ? "day" : "night";
}

/** systemd's calendar for an instant, in UTC: "2026-12-04 12:07:00 UTC". */
export function calendarUtc(date) {
  return `${date.toISOString().slice(0, 19).replace("T", " ")} UTC`;
}

/** The transient unit's name for a switch: lf-village-20261204T1207Z-day. */
export function unitName(date, target) {
  const s = date.toISOString();
  return `lf-village-${s.slice(0, 4)}${s.slice(5, 7)}${s.slice(8, 10)}T${s.slice(11, 13)}${s.slice(14, 16)}Z-${target}`;
}
