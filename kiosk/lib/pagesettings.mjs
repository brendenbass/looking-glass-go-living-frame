// Owner-chosen settings for the kiosk page: added to the address Chrome opens, after kiosk=1.
//
// Two places, the second winning for a name both give:
//   1. kiosk/frame.config.json:  { "page": { "poseHz": 6, "senseDelegate": "cpu" } }
//   2. ./frame start --page "poseHz=6&faceHz=0"
//
// Names and values may hold only letters, digits, dots and dashes, so nothing else can be slipped
// into the address. kiosk=1 is always first and cannot be set here. The page itself decides what
// each setting means and ignores ones it does not know (living-frame/README.md lists them).

import { sourcePageSettings } from "./source.mjs";

/** The page Chrome opens on the Go when no settings are given. */
export const PAGE_BASE_PATH = "/?kiosk=1";

const NAME = /^[A-Za-z0-9.-]{1,40}$/;
const VALUE = /^[A-Za-z0-9.-]{1,80}$/;
const MAX_SETTINGS = 30;
const CHARS = "letters, digits, dots and dashes";

function shown(text) {
  const s = String(text);
  return JSON.stringify(s.length > 40 ? `${s.slice(0, 40)}...` : s);
}

/** Checks one name and value; returns a plain sentence for the problem, or null. */
function checkSetting(name, value, where) {
  if (name === "kiosk") return `${where}: kiosk cannot be set; the frame always opens the page with kiosk=1`;
  if (!NAME.test(name)) return `${where}: the name ${shown(name)} may hold only ${CHARS} (1 to 40 of them)`;
  if (!VALUE.test(value)) return `${where}: the value of ${name} (${shown(value)}) may hold only ${CHARS} (1 to 80 of them)`;
  return null;
}

/**
 * The `page` object of frame.config.json. Returns { entries: [{ name, value }], problems }.
 * Numbers and strings are accepted; anything else, and any name or value with other characters,
 * is refused with a plain sentence and left out (the other settings still apply, as with the
 * file's services).
 */
export function parsePageObject(page) {
  const entries = [];
  const problems = [];
  if (page === undefined || page === null) return { entries, problems };
  if (typeof page !== "object" || Array.isArray(page)) {
    problems.push('"page" should be an object of settings, for example { "poseHz": 6 }; none of it is used');
    return { entries, problems };
  }
  for (const [name, raw] of Object.entries(page)) {
    const where = `page setting ${shown(name)}`;
    let value;
    if (typeof raw === "string") value = raw;
    else if (typeof raw === "number" && Number.isFinite(raw)) value = String(raw);
    else {
      problems.push(`${where}: the value must be a number or a short text (for a switch use 1 or 0); it is not used`);
      continue;
    }
    const why = checkSetting(name, value, where);
    if (why) {
      problems.push(`${why}; it is not used`);
      continue;
    }
    if (entries.length >= MAX_SETTINGS) {
      problems.push(`${where}: more than ${MAX_SETTINGS} page settings; the rest are not used`);
      break;
    }
    entries.push({ name, value });
  }
  return { entries, problems };
}

/**
 * The --page option, "name=value&name=value". Returns { entries, problems }. Any problem refuses
 * the whole option (the owner is at the keyboard and can fix it), so callers stop the start.
 */
export function parsePageQuery(text) {
  const entries = [];
  const problems = [];
  if (text === undefined || text === null) return { entries, problems };
  const parts = String(text).split("&").filter((p) => p !== "");
  if (parts.length === 0) problems.push('--page needs settings such as "poseHz=6&faceHz=0"');
  const seen = new Set();
  for (const part of parts) {
    const i = part.indexOf("=");
    if (i <= 0) {
      problems.push(`--page: ${shown(part)} is not name=value (for example poseHz=6)`);
      continue;
    }
    const name = part.slice(0, i);
    const value = part.slice(i + 1);
    const why = checkSetting(name, value, "--page");
    if (why) {
      problems.push(why);
      continue;
    }
    if (seen.has(name)) {
      problems.push(`--page gives ${name} more than once`);
      continue;
    }
    seen.add(name);
    entries.push({ name, value });
  }
  if (entries.length > MAX_SETTINGS) problems.push(`--page has more than ${MAX_SETTINGS} settings`);
  return { entries, problems };
}

/**
 * The settings in use: the file's, then --page's, a name from --page replacing the file's value in
 * place (so each name appears once). Each entry says where it came from.
 */
export function mergePageSettings(fileEntries, cliEntries, preferenceEntries = []) {
  const merged = new Map();
  for (const e of fileEntries) merged.set(e.name, { name: e.name, value: e.value, from: "frame.config.json" });
  for (const e of preferenceEntries) merged.set(e.name, { name: e.name, value: e.value, from: "sensor choice" });
  for (const e of cliEntries) merged.set(e.name, { name: e.name, value: e.value, from: "--page" });
  return [...merged.values()];
}

/** The page's address on the launcher's own site: always /?kiosk=1 first, then the settings. */
export function pagePathFor(settings) {
  let p = PAGE_BASE_PATH;
  for (const s of settings) p += `&${encodeURIComponent(s.name)}=${encodeURIComponent(s.value)}`;
  return p;
}

/**
 * Everything the launcher needs, from the parsed frame.config.json (or undefined) and the --page
 * text (or undefined). `fileProblems` are reported and the frame starts without those settings;
 * `cliProblems` should stop the start.
 */
export function resolvePageSettings({ config, cli, source }) {
  const fromFile = parsePageObject(config && typeof config === "object" && !Array.isArray(config) ? config.page : undefined);
  const fromCli = parsePageQuery(cli);
  const settings = mergePageSettings(fromFile.entries, fromCli.problems.length ? [] : fromCli.entries, sourcePageSettings(source));
  return { path: pagePathFor(settings), settings, fileProblems: fromFile.problems, cliProblems: fromCli.problems };
}
