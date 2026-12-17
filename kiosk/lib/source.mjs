import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { PATHS } from "./config.mjs";

const preferenceFile = path.join(PATHS.run, "sensor-source");
const labels = { laptop: "Laptop camera and microphone", aqara: "Aqara G100 camera and microphone" };

export function validSource(source) {
  return source === "laptop" || source === "aqara";
}

export function readSavedSource(file = preferenceFile) {
  try {
    const source = fs.readFileSync(file, "utf8").trim();
    return validSource(source) ? source : null;
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
}

export function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temp, text, { flag: "wx", mode: 0o600 });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

export function saveSource(source, file = preferenceFile) {
  if (!validSource(source)) throw new Error("Choose laptop or aqara.");
  atomicWrite(file, `${source}\n`);
}

export function sourcePageSettings(source) {
  if (!validSource(source)) return [];
  const value = source === "laptop" ? "device" : "network";
  return [
    { name: "cameraSource", value },
    { name: "micSource", value },
    { name: "builtIn", value: source === "laptop" ? "1" : "0" },
  ];
}

/** The source parameters are the only CLI page overrides an explicit switch replaces. */
export function pageOverridesForSwitch(cli) {
  return cli?.split("&").filter((entry) => !/^(cameraSource|micSource|builtIn)=/.test(entry)).join("&") || undefined;
}

export function describeSource(settings, { fake = false } = {}) {
  const setting = Object.fromEntries(settings.map(({ name, value }) => [name, value]));
  // An omitted or invalid source leaves the kiosk page's network default in use.
  const camera = setting.cameraSource === "device" ? "device" : "network";
  const mic = setting.micSource === "device" ? "device" : "network";
  const builtIn = setting.builtIn === "1";
  const cameraEnabled = setting.camera !== "0";
  const micEnabled = setting.mic !== "0";
  const testFeed = Boolean(fake);
  let active = "custom";
  let label;
  if (camera === "device" && mic === "device" && builtIn) {
    active = "laptop";
    label = labels.laptop;
  } else if (camera === "network" && mic === "network" && !testFeed) {
    active = "aqara";
    label = labels.aqara;
  } else {
    const name = (source) => source === "device" ? (builtIn ? "laptop" : "local device") : testFeed ? "test feed" : "Aqara G100";
    label = `Camera: ${name(camera)}. Microphone: ${name(mic)}.`;
  }
  const disabled = [!cameraEnabled && "camera", !micEnabled && "microphone"].filter(Boolean);
  if (disabled.length) label += ` (${disabled.join(" and ")} switched off)`;
  return {
    active, label, camera, mic, builtIn, cameraEnabled, micEnabled, testFeed,
    requiresOpenLid: active === "laptop" || (camera === "device" && cameraEnabled) || (mic === "device" && micEnabled),
  };
}

export function requireBuiltInPage(site) {
  try {
    const html = fs.readFileSync(path.join(site, "index.html"), "utf8");
    if (html.includes('name="living-frame-built-in-inputs" content="1"')) return;
  } catch {
    // A missing or unreadable page cannot confirm built-in support.
  }
  throw new Error(`The page in ${site} does not support built-in inputs. Rebuild that site with the current Living Frame page before choosing Laptop.`);
}
