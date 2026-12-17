// Reading (never changing) the Mac's power state with pmset.

import { BIN } from "./config.mjs";
import { run } from "./procs.mjs";

/**
 * Parses `pmset -g batt`. remainingMin: macOS's own estimate of the time left on battery, in
 * minutes ("2:20 remaining"); null on the adapter (the time shown there is until full) and for
 * "(no estimate)".
 */
export function parseBatt(text) {
  const t = String(text ?? "");
  const src = /Now drawing from '([^']+)'/.exec(t);
  const pct = /(\d+)%/.exec(t);
  let source = "unknown";
  if (src) source = /AC/i.test(src[1]) ? "ac" : /Battery/i.test(src[1]) ? "battery" : "unknown";
  const state = /\d+%;\s*([^;]+);/.exec(t);
  const left = /(\d+):(\d\d) remaining/.exec(t);
  return {
    source,
    percent: pct ? Number(pct[1]) : null,
    state: state ? state[1].trim() : null,
    hasBattery: /InternalBattery/.test(t),
    remainingMin: source === "battery" && left ? Number(left[1]) * 60 + Number(left[2]) : null,
  };
}

/** Minutes as the owner reads them: "2 h 20 min", "3 h", "25 min"; null when not known. */
export function timeLeft(min) {
  if (typeof min !== "number" || !Number.isFinite(min) || min < 0) return null;
  if (min < 1) return "less than a minute";
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}

/** The battery levels the launcher logs once each while on battery: the lowest one reached, or null. */
export function batteryMark(percent) {
  if (typeof percent !== "number" || !Number.isFinite(percent)) return null;
  return [20, 10, 5].filter((mark) => percent <= mark).pop() ?? null;
}

/** Parses `pmset -g` (current settings). */
export function parseSettings(text) {
  const t = String(text ?? "");
  const num = (name) => {
    const m = new RegExp(`^\\s*${name}\\s+(\\d+)`, "m").exec(t);
    return m ? Number(m[1]) : null;
  };
  return { displaysleep: num("displaysleep"), sleep: num("sleep"), sleepDisabled: num("SleepDisabled") === 1 };
}

export async function readPower() {
  const [b, s] = await Promise.all([run(BIN.pmset, ["-g", "batt"], { timeoutMs: 3000 }), run(BIN.pmset, ["-g"], { timeoutMs: 3000 })]);
  return { ...parseBatt(b.stdout), settings: parseSettings(s.stdout), ok: b.ok };
}
