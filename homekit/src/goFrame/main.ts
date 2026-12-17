// The "Go Frame" helper: the Looking Glass Go's screen, and its playlist, as a TV in Apple Home.
//
//   Home app <--HomeKit, home network, port 51827--> this helper --ssh, one call per action--> the Go
//
// Started by the LaunchAgent com.livingframe.go-frame-home (homekit/go-frame/install.sh, run by
// the owner), which keeps it running and writes its stderr to
// ~/Library/Logs/living-frame/go-frame-home.log. Its pairing folder is outside the repository:
// ~/Library/Application Support/living-frame/go-frame-home/ (0700, files 0600).
// Settings: src/goFrame/settings.ts. Never run by builders: it advertises on the home network.

import fs from "node:fs";
import path from "node:path";
import { format } from "node:util";
import { HAPLibraryVersion, HAPStorage } from "hap-nodejs";
import type { CharacteristicWarning } from "hap-nodejs";
import { SettingsError } from "../config.ts";
import { HAP_DIR, applyResetIfRequested, loadOrCreateIdentity, securePersistDir } from "../identity.ts";
import type { Identity } from "../identity.ts";
import { createLogger, describeError } from "../log.ts";
import { GoFrameAccessory } from "./accessory.ts";
import { describeLink, makeGoLink, makeShowFiles } from "./localLink.ts";
import { buildGoFrameState, writeGoFrameState } from "./pairing.ts";
import { PlayerMonitor } from "./player.ts";
import { ScreenMonitor } from "./screen.ts";
import { GO_FRAME_TIMING, loadGoFrameRunSettings, loadGoFrameSettings, viewsFileFor } from "./settings.ts";
import { ViewRegistry } from "./viewIds.ts";

/**
 * What the log must never show: the setup code (with dashes, without, and with spaces, the way a
 * name made safe for Home would write it) and the accessory id (with and without colons).
 */
export function logSecrets(identity: Identity | null): string[] {
  if (!identity) return [];
  return [identity.setupCode, identity.setupCode.replace(/-/g, ""), identity.setupCode.replace(/-/g, " "), identity.accessoryId, identity.accessoryId.replace(/:/g, "")];
}

export async function run(): Promise<void> {
  // Every file this process creates (the library's pairing data included) is readable only by
  // this user; the folder and the existing files are fixed below as well.
  process.umask(0o077);

  let identity: Identity | null = null;
  const logger = createLogger({ secrets: () => logSecrets(identity) });

  // The library and its helpers print with console.*: route that through the redacting logger.
  console.log = (...a: unknown[]) => logger.info(format(...a));
  console.info = (...a: unknown[]) => logger.info(format(...a));
  console.warn = (...a: unknown[]) => logger.warn(format(...a));
  console.error = (...a: unknown[]) => logger.error(format(...a));
  console.debug = () => {};

  let settings;
  let runSettings;
  let viewsFile;
  try {
    settings = loadGoFrameSettings();
    runSettings = loadGoFrameRunSettings();
    viewsFile = viewsFileFor(runSettings, settings.persistDir);
  } catch (err) {
    logger.error(err instanceof SettingsError ? `settings: ${err.message}` : describeError(err));
    process.exit(2);
  }
  const dir = settings.persistDir;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (applyResetIfRequested(dir)) logger.warn("every pairing was forgotten, as asked by the reset marker: this is a new accessory with a new setup code");
  const made = loadOrCreateIdentity(dir);
  identity = made.identity;
  fs.mkdirSync(path.join(dir, HAP_DIR), { recursive: true, mode: 0o700 });
  securePersistDir(dir);
  HAPStorage.setCustomStoragePath(path.join(dir, HAP_DIR));
  logger.info(`Go Frame helper starting: "${settings.name}", HomeKit port ${settings.hapPort}, hap-nodejs ${HAPLibraryVersion()}, node ${process.version}, pid ${process.pid}`);
  logger.info(made.created ? "a new accessory identity was made (first start, or after a reset)" : "accessory identity loaded");
  logger.info(`${describeLink(runSettings, settings.go)}; pairing folder ${dir}`);
  logger.info(`the playlist: ${runSettings.link === "local" ? `${runSettings.show.media}, titles ${runSettings.show.names}, player files in ${runSettings.local.runDir}` : "over ssh, at the Go's own paths"}; views file ${viewsFile}`);
  if (runSettings.link !== "ssh" || runSettings.advertiser !== "ciao") logger.info(`link ${runSettings.link}, announcer ${runSettings.advertiser}`);
  if (runSettings.link === "ssh" && !fs.existsSync(settings.go.key)) logger.warn(`the ssh key ${settings.go.key} is missing: every read will fail and Home will show "No Response"`);

  const startedAt = Date.now();
  let published = false;
  let advertised = false;
  let running = true;
  let frame: GoFrameAccessory | null = null;

  const link = makeGoLink(runSettings, settings.go);
  const monitor = new ScreenMonitor({
    link,
    pollMs: GO_FRAME_TIMING.pollMs,
    logger,
    onChange: (view) => {
      frame?.apply(view);
      saveState();
    },
  });

  const registry = ViewRegistry.load(viewsFile, logger);
  const player = new PlayerMonitor({ files: makeShowFiles(runSettings, settings.go), logger, onChange: (view, what) => frame?.syncPlayer(view, what) });

  const saveState = () => {
    if (!frame) return;
    try {
      writeGoFrameState(
        dir,
        buildGoFrameState({ name: settings.name, hapPort: settings.hapPort, startedAt, running, published, advertised, paired: frame.paired(), view: monitor.view(), values: frame.values() }),
      );
    } catch (err) {
      logger.warn(`could not write the state file: ${describeError(err)}`);
    }
  };

  frame = new GoFrameAccessory({ name: settings.name, identity: made.identity, screen: monitor, player, registry, logger });
  const acc = frame.accessory;

  acc.on("listening", (port: number) => logger.info(`HomeKit port ${port} is open on the home network (HomeKit needs it)`));
  acc.on("advertised", () => {
    advertised = true;
    const showCode = runSettings.link === "local" ? "bash homekit/go-frame/on-go/show-code.sh on the Mac" : "bash homekit/go-frame/show-code.sh";
    logger.info(`advertised on the home network as "${acc.displayName}" (${frame?.paired() ? "paired" : `not paired yet: ${showCode} shows the setup code`})`);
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
    await acc.publish(frame.publishInfo(settings.hapPort, runSettings.advertiser));
    published = true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    logger.error(code === "EADDRINUSE" ? `HomeKit port ${settings.hapPort} is already in use by another program` : `could not publish the accessory: ${describeError(err)}`);
    process.exit(1);
  }
  securePersistDir(dir);
  monitor.start();
  player.start();
  saveState();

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
    monitor.stop();
    player.stop();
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
  logger.info(`up: the TV follows the Go's screen (read every ${GO_FRAME_TIMING.pollMs / 1000} s and after every switch) and its playlist (${runSettings.link === "local" ? "what plays read every second, media/ every 10 s" : "read every 30 s"})`);
}

if (import.meta.main) void run();
