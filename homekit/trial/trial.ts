// Step 0 throwaway trial: does hap-nodejs 0.14.3 run on this Mac's Node 26?
//
// Publishes one accessory, "Living Frame Trial", with a Switch and an
// OccupancySensor, on a fixed port. The identity (accessory id) and the setup
// code are generated at random on every run, held only in memory and in the
// pairing directory passed with --persist, and are never printed.
//
// Run (from homekit/):
//   node trial/trial.ts --persist <dir outside the project> [--port 51830]
//        [--advertiser bonjour-hap|ciao] [--max-seconds 240] [--toggle-seconds 10]
//
// Stops on SIGTERM or SIGINT, or by itself after --max-seconds.
// Not part of the real service; delete once Step 2 exists.

import { randomBytes, randomInt } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { Accessory, Characteristic, HAPLibraryVersion, HAPStorage, Service, uuid } from "hap-nodejs";
import type { Categories, CharacteristicChange, CharacteristicValue, CharacteristicWarning, MDNSAdvertiser } from "hap-nodejs";

// hap-nodejs declares its enums as ambient `const enum`s. They exist at runtime,
// but TypeScript with verbatimModuleSyntax / isolatedModules (the director's
// settings) refuses value access to them (TS2748). So: string literals for event
// names (the typings accept them) and a typed literal for the category.
const CATEGORY_SWITCH = 8 as Categories; // Categories.SWITCH

const PROJECT_ROOT = path.resolve(import.meta.dirname, "..", "..");

function log(msg: string): void {
  process.stdout.write(`${new Date().toISOString()} [trial] ${msg}\n`);
}

const { values: args } = parseArgs({
  options: {
    persist: { type: "string" },
    port: { type: "string", default: "51830" },
    advertiser: { type: "string", default: "bonjour-hap" },
    "max-seconds": { type: "string", default: "240" },
    "toggle-seconds": { type: "string", default: "10" },
  },
});

if (!args.persist) {
  log("refusing to start: --persist <dir> is required (a temporary directory outside the project)");
  process.exit(64);
}
const persistDir = path.resolve(args.persist);
if (persistDir === PROJECT_ROOT || persistDir.startsWith(PROJECT_ROOT + path.sep)) {
  log("refusing to start: --persist must be outside the project");
  process.exit(64);
}
const port = Number(args.port);
const maxSeconds = Number(args["max-seconds"]);
const toggleSeconds = Number(args["toggle-seconds"]);
const advertiser = args.advertiser as MDNSAdvertiser;

// Throwaway identity and setup code, in memory only. Never logged.
function randomAccessoryId(): string {
  return [...randomBytes(6)].map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join(":");
}
function randomSetupCode(): string {
  const forbidden = new Set(["12345678", "87654321", ...Array.from({ length: 10 }, (_, d) => String(d).repeat(8))]);
  for (;;) {
    const digits = String(randomInt(0, 100_000_000)).padStart(8, "0");
    if (!forbidden.has(digits)) return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
  }
}
const accessoryId = randomAccessoryId();
const setupCode = randomSetupCode();

if (!existsSync(persistDir)) mkdirSync(persistDir, { recursive: true, mode: 0o700 });
HAPStorage.setCustomStoragePath(persistDir);

log(`node ${process.version}, hap-nodejs ${HAPLibraryVersion()}, pid ${process.pid}, port ${port}, advertiser ${advertiser}`);
log(`type stripping: ${String(process.features.typescript)}; persist dir is outside the project: yes`);

const NAME = "Living Frame Trial";
const accessory = new Accessory(NAME, uuid.generate(`living-frame-trial:${accessoryId}`));

accessory
  .getService(Service.AccessoryInformation)!
  .setCharacteristic(Characteristic.Manufacturer, "Living Frame")
  .setCharacteristic(Characteristic.Model, "Step 0 trial")
  .setCharacteristic(Characteristic.FirmwareRevision, "0.0.1");

// --- Switch (stands in for AI Mode) ---
let switchOn = false;
const switchService = accessory.addService(Service.Switch, "Trial Switch", "trial-switch");
const switchChar = switchService.getCharacteristic(Characteristic.On);
switchChar
  .onGet(async () => {
    log(`GET  Switch.On -> ${switchOn}`);
    return switchOn;
  })
  .onSet(async (value: CharacteristicValue) => {
    log(`SET  Switch.On <- ${String(value)} (was ${switchOn})`);
    switchOn = value === true || value === 1;
  });
switchService.setPrimaryService(true);

// --- OccupancySensor (stands in for Hologram / Camera / Microphone) ---
const { OCCUPANCY_DETECTED, OCCUPANCY_NOT_DETECTED } = Characteristic.OccupancyDetected;
let occupancy: number = OCCUPANCY_NOT_DETECTED;
const sensorService = accessory.addService(Service.OccupancySensor, "Trial Sensor", "trial-sensor");
const occChar = sensorService.getCharacteristic(Characteristic.OccupancyDetected);
occChar.onGet(async () => {
  log(`GET  OccupancyDetected -> ${occupancy}`);
  return occupancy;
});

function onChange(label: string) {
  return (change: CharacteristicChange) => {
    log(`CHANGE ${label}: ${String(change.oldValue)} -> ${String(change.newValue)} (reason ${change.reason})`);
  };
}
switchChar.on("change", onChange("Switch.On"));
occChar.on("change", onChange("OccupancyDetected"));

// --- Accessory-level events ---
accessory.on("listening", (p: number) => log(`event: listening on port ${p}`));
accessory.on("advertised", () => log(`event: advertised as "${accessory.displayName}"`));
accessory.on("paired", () => log("event: paired"));
accessory.on("unpaired", () => log("event: unpaired"));
accessory.on("identify", (paired: boolean, cb: () => void) => {
  log(`event: identify (paired=${paired})`);
  cb();
});
accessory.on("characteristic-warning", (w: CharacteristicWarning) => log(`event: characteristic warning ${JSON.stringify(w)}`));

process.on("uncaughtException", (err) => {
  log(`uncaughtException: ${err.stack ?? String(err)}`);
  process.exit(1);
});
process.on("unhandledRejection", (err) => {
  log(`unhandledRejection: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
  process.exit(1);
});

let toggleTimer: NodeJS.Timeout | undefined;
let maxTimer: NodeJS.Timeout | undefined;
let stopping = false;

async function shutdown(why: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  log(`shutdown requested (${why})`);
  clearInterval(toggleTimer);
  clearTimeout(maxTimer);
  const t0 = Date.now();
  await accessory.unpublish();
  log(`unpublished in ${Date.now() - t0} ms`);
  // If the library leaves handles open, the process will not exit by itself.
  setImmediate(() => log(`active resources after unpublish: ${JSON.stringify(process.getActiveResourcesInfo())}`));
  const watchdog = setTimeout(() => {
    log(`still alive 5 s after unpublish; active resources: ${JSON.stringify(process.getActiveResourcesInfo())}; forcing exit 2`);
    process.exit(2);
  }, 5000);
  watchdog.unref();
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("exit", (code) => log(`process exit, code ${code}`));

await accessory.publish({
  username: accessoryId,
  pincode: setupCode as `${string}-${string}-${string}`,
  port,
  category: CATEGORY_SWITCH,
  advertiser,
  addIdentifyingMaterial: false,
});
log("publish() resolved");

// Local self-test of the get/set paths (a paired controller would trigger the
// same handlers over the network; this run has none).
setTimeout(() => {
  log("self-test: setValue(true) on Switch.On (runs the onSet handler)");
  switchChar.setValue(true);
  switchChar
    .handleGetRequest()
    .then((v) => log(`self-test: handleGetRequest on Switch.On returned ${String(v)}`))
    .catch((e: unknown) => log(`self-test: handleGetRequest failed: ${String(e)}`));
}, 3000);

// Sensor value changed from the script, as the real service will on each launcher poll.
toggleTimer = setInterval(() => {
  occupancy = occupancy === OCCUPANCY_DETECTED ? OCCUPANCY_NOT_DETECTED : OCCUPANCY_DETECTED;
  log(`script: updateValue OccupancyDetected = ${occupancy}`);
  occChar.updateValue(occupancy);
}, toggleSeconds * 1000);

maxTimer = setTimeout(() => void shutdown(`max ${maxSeconds} s reached`), maxSeconds * 1000);
