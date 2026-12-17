// Reading KEY=VALUE files such as kiosk/camera.local.env.
// Warnings name line numbers only, never values, because values can be passwords.

import fs from "node:fs";
import { displayUrl, normalizeStreamUrl, secretsOfUrl, splitStreamUrl } from "./redact.mjs";

const KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function parseEnvText(text) {
  const values = {};
  const warnings = [];
  const lines = String(text).replace(/^\uFEFF/, "").split(/\r?\n/);
  lines.forEach((rawLine, i) => {
    const lineNo = i + 1;
    let line = rawLine.trim();
    if (line === "" || line.startsWith("#")) return;
    if (line.startsWith("export ")) line = line.slice(7).trim();
    const eq = line.indexOf("=");
    if (eq <= 0) {
      warnings.push(`line ${lineNo} is not of the form NAME=value, so it was skipped`);
      return;
    }
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (!KEY.test(key)) {
      warnings.push(`line ${lineNo} has a name with characters that are not allowed, so it was skipped`);
      return;
    }
    const q = value[0];
    if ((q === '"' || q === "'") && value.length >= 2) {
      const end = value.lastIndexOf(q);
      if (end > 0) {
        let inner = value.slice(1, end);
        if (q === '"') inner = inner.replace(/\\(["\\])/g, "$1");
        value = inner;
      } else {
        warnings.push(`line ${lineNo} has an opening quote without a closing one`);
        value = value.slice(1);
      }
    } else {
      // An inline comment needs a space before the "#", so passwords may contain "#".
      const hash = value.search(/\s#/);
      if (hash >= 0) value = value.slice(0, hash).trim();
    }
    if (Object.hasOwn(values, key)) warnings.push(`${key} is set more than once; the last one is used`);
    values[key] = value;
  });
  return { values, warnings };
}

const CAMERA_KEYS = new Set(["CAMERA_RTSP_URL", "CAMERA_RTSP_URL_FALLBACK", "CAMERA_FOV_DEG"]);

function checkStreamUrl(name, raw, problems) {
  const p = splitStreamUrl(raw);
  if (!p) {
    problems.push(`${name} does not look like a stream address (it should start with rtsp://)`);
    return null;
  }
  if (p.scheme !== "rtsp" && p.scheme !== "rtsps") {
    problems.push(`${name} should start with rtsp:// (it starts with ${p.scheme}://)`);
    return null;
  }
  if (!p.authority || p.authority.startsWith(":")) {
    problems.push(`${name} has no camera address after the "@"`);
    return null;
  }
  const url = normalizeStreamUrl(raw);
  return { url, display: displayUrl(raw), secrets: secretsOfUrl(raw), hasPassword: p.pass !== "" };
}

/**
 * Turns the parsed camera file into the relay's settings. Never returns raw values in
 * problems or warnings. `configured` is true only when the main address is usable.
 */
export function cameraConfigFromValues(values, warnings = []) {
  const problems = [];
  const notes = [...warnings];
  for (const k of Object.keys(values)) {
    if (!CAMERA_KEYS.has(k)) notes.push(`${k} is not a setting the frame knows; it was ignored`);
  }
  const mainRaw = (values.CAMERA_RTSP_URL ?? "").trim();
  const fallbackRaw = (values.CAMERA_RTSP_URL_FALLBACK ?? "").trim();
  let main = null;
  let fallback = null;
  if (!mainRaw) problems.push("CAMERA_RTSP_URL is empty or missing");
  else main = checkStreamUrl("CAMERA_RTSP_URL", mainRaw, problems);
  if (fallbackRaw) fallback = checkStreamUrl("CAMERA_RTSP_URL_FALLBACK", fallbackRaw, problems);
  let fovDeg = null;
  const fovRaw = (values.CAMERA_FOV_DEG ?? "").trim();
  if (fovRaw) {
    const n = Number(fovRaw);
    if (Number.isFinite(n) && n > 10 && n < 200) fovDeg = n;
    else problems.push("CAMERA_FOV_DEG should be a number of degrees between 10 and 200");
  }
  if (main && !main.hasPassword) notes.push("CAMERA_RTSP_URL has no password in it; the G100 normally needs one");
  const secrets = [...(main?.secrets ?? []), ...(fallback?.secrets ?? [])];
  return { configured: Boolean(main), main, fallback, fovDeg, problems, notes, secrets };
}

/**
 * The camera settings for a run that leaves the camera out (--no-camera, or a test instance).
 * The file is not opened: only whether it exists is noted, so status never claims it is missing.
 * why: the plain reason shown in status, for example "--no-camera".
 */
export function cameraSwitchedOff(why, file) {
  let exists = false;
  try {
    exists = fs.existsSync(file);
  } catch {
    // unknown: say it does not exist
  }
  return { present: exists, configured: false, switchedOff: why || "--no-camera", main: null, fallback: null, fovDeg: null, problems: [], notes: [], secrets: [] };
}

/** Reads the owner's camera file. A missing file is not an error: there is just no camera. */
export function readCameraConfig(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") {
      return { present: false, configured: false, main: null, fallback: null, fovDeg: null, problems: [], notes: [], secrets: [] };
    }
    return {
      present: true,
      configured: false,
      main: null,
      fallback: null,
      fovDeg: null,
      problems: [`the camera file could not be read (${err.code})`],
      notes: [],
      secrets: [],
    };
  }
  const { values, warnings } = parseEnvText(text);
  return { present: true, ...cameraConfigFromValues(values, warnings) };
}
