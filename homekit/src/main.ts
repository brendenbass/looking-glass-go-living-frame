// The HomeKit service: the living frame as one accessory in Apple Home.
//
//   Home app <--HomeKit, home network--> this service --WebSocket, 127.0.0.1--> director (AI Mode, Lively)
//                                                     --HTTP, 127.0.0.1-------> launcher (statuses)
//
// Only the HomeKit port (and mDNS, which advertising needs) faces the home network. The launcher
// starts and supervises this process; run by hand only for tests, with a scratch pairing folder:
//   HOMEKIT_PERSIST_DIR=<scratch> HOMEKIT_NAME="Living Frame Test" HOMEKIT_PORT=<n> node src/main.ts

import fs from "node:fs";
import path from "node:path";
import { format } from "node:util";
import { HAPLibraryVersion, HAPStorage } from "hap-nodejs";
import type { CharacteristicWarning } from "hap-nodejs";
import { FrameAccessory } from "./accessory.ts";
import { SettingsError, TIMING, loadSettings } from "./config.ts";
import { DirectorLink } from "./directorLink.ts";
import { HAP_DIR, applyResetIfRequested, loadOrCreateIdentity, securePersistDir } from "./identity.ts";
import type { Identity } from "./identity.ts";
import { LauncherPoll, faulted } from "./launcherPoll.ts";
import { createLogger, describeError } from "./log.ts";
import { ROWS } from "./rows.ts";
import { buildState, writeState } from "./state.ts";

// Every file this process creates (the library's pairing data included) is readable only by
// this user; the folder and the existing files are fixed below as well.
process.umask(0o077);

let identity: Identity | null = null;
const logger = createLogger({ secrets: () => (identity ? [identity.setupCode, identity.setupCode.replace(/-/g, ""), identity.accessoryId, identity.accessoryId.replace(/:/g, "")] : []) });

// The library and its helpers print with console.*: route that through the redacting logger.
console.log = (...a: unknown[]) => logger.info(format(...a));
console.info = (...a: unknown[]) => logger.info(format(...a));
console.warn = (...a: unknown[]) => logger.warn(format(...a));
console.error = (...a: unknown[]) => logger.error(format(...a));
console.debug = () => {};

async function main(): Promise<void> {
  let settings;
  try {
    settings = loadSettings();
  } catch (err) {
    logger.error(err instanceof SettingsError ? `settings: ${err.message}` : describeError(err));
    process.exit(2);
  }
  const dir = settings.persistDir;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (applyResetIfRequested(dir)) logger.warn("every pairing was forgotten, as asked by ./frame homekit reset: this is a new accessory with a new setup code");
  const made = loadOrCreateIdentity(dir);
  identity = made.identity;
  fs.mkdirSync(path.join(dir, HAP_DIR), { recursive: true, mode: 0o700 });
  securePersistDir(dir);
  HAPStorage.setCustomStoragePath(path.join(dir, HAP_DIR));
  logger.info(`HomeKit service starting: "${settings.name}", HomeKit port ${settings.hapPort}, hap-nodejs ${HAPLibraryVersion()}, node ${process.version}, pid ${process.pid}`);
  logger.info(made.created ? "a new accessory identity was made (first start, or after a reset)" : "accessory identity loaded");
  logger.info(`director ${settings.directorUrl}, launcher ${settings.launcherStatusUrl}, pairing folder ${dir}`);

  const startedAt = Date.now();
  let published = false;
  let advertised = false;
  let running = true;
  let frame: FrameAccessory | null = null;

  const saveState = () => {
    if (!frame) return;
    try {
      writeState(
        dir,
        buildState({
          name: settings.name,
          hapPort: settings.hapPort,
          startedAt,
          running,
          published,
          advertised,
          paired: frame.paired(),
          director: link.view(),
          readings: poll.readings(),
          values: frame.values(),
        }),
      );
    } catch (err) {
      logger.warn(`could not write the state file: ${describeError(err)}`);
    }
  };

  const link = new DirectorLink({
    url: settings.directorUrl,
    logger,
    onChange: (view) => {
      frame?.applyDirector(view);
      saveState();
    },
  });
  const poll = new LauncherPoll({
    url: settings.launcherStatusUrl,
    logger,
    onChange: (r) => {
      frame?.applySensors(r);
      saveState();
    },
  });
  frame = new FrameAccessory({ name: settings.name, identity: made.identity, rows: ROWS, ai: link, readings: faulted("not read yet"), logger });
  const acc = frame.accessory;

  acc.on("listening", (port: number) => logger.info(`HomeKit port ${port} is open on the home network (HomeKit needs it; nothing else of the frame is)`));
  acc.on("advertised", () => {
    advertised = true;
    logger.info(`advertised on the home network as "${acc.displayName}" (${frame?.paired() ? "paired" : "not paired yet: ./frame homekit shows the setup code"})`);
    saveState();
  });
  acc.on("paired", () => {
    logger.info("paired with a Home app");
    securePersistDir(dir);
    saveState();
  });
  acc.on("unpaired", () => {
    logger.info("the last pairing was removed (the accessory was removed from Home)");
    securePersistDir(dir);
    saveState();
  });
  acc.on("identify", (_paired: boolean, callback: () => void) => {
    logger.info("Home asked the accessory to identify itself");
    callback();
  });
  acc.on("characteristic-warning", (w: CharacteristicWarning) => logger.warn(`library warning: ${w.type}: ${w.message}`));

  try {
    await acc.publish(frame.publishInfo(settings.hapPort));
    published = true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    logger.error(code === "EADDRINUSE" ? `HomeKit port ${settings.hapPort} is already in use by another program` : `could not publish the accessory: ${describeError(err)}`);
    process.exit(1);
  }
  securePersistDir(dir);
  link.start();
  poll.start();
  saveState();
  const stateTimer = setInterval(saveState, 10_000);

  let stopping = false;
  const shutdown = async (why: string) => {
    if (stopping) return;
    stopping = true;
    logger.info(`stopping (${why})`);
    const watchdog = setTimeout(() => {
      logger.error("stopping took too long; exiting now");
      process.exit(1);
    }, 5000);
    watchdog.unref();
    clearInterval(stateTimer);
    poll.stop();
    link.stop();
    try {
      // Never destroy(): that deletes the pairing data.
      await acc.unpublish();
    } catch (err) {
      logger.error(`unpublish failed: ${describeError(err)}`);
    }
    running = false;
    published = false;
    advertised = false;
    saveState();
    try {
      securePersistDir(dir);
    } catch {
      // nothing more to do
    }
    logger.info("stopped (no longer advertised)");
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGHUP", () => void shutdown("SIGHUP"));
  process.on("uncaughtException", (err) => {
    logger.error(`unexpected error: ${describeError(err)}`);
    void shutdown("unexpected error");
  });
  process.on("unhandledRejection", (err) => logger.error(`unexpected rejected promise: ${describeError(err)}`));
  logger.info(`up: AI Mode and Lively follow the director, statuses follow the launcher (checked every ${TIMING.pollMs / 1000} s)`);
}

void main();
