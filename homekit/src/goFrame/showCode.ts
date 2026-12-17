// Run by homekit/go-frame/show-code.sh only, in the owner's own Terminal window: says whether the
// Go Frame helper runs and is paired, and while nothing is paired, prints its setup code. The code
// is printed only to a terminal (never to a pipe or a file), and never logged.

import os from "node:os";
import path from "node:path";
import { SettingsError } from "../config.ts";
import { readPairingInfo, readSetupCode, showCodeLines } from "./pairing.ts";
import { GO_FRAME_DEFAULTS, loadGoFrameRunSettings, loadGoFrameSettings } from "./settings.ts";

export function showCode(env: Record<string, string | undefined>, tty: boolean, home: string = os.homedir()): { lines: string[]; code: number } {
  let settings;
  let run;
  try {
    settings = loadGoFrameSettings(env, home);
    run = loadGoFrameRunSettings(env);
  } catch (err) {
    return { lines: [`settings: ${err instanceof SettingsError ? err.message : String(err)}`], code: 2 };
  }
  const info = readPairingInfo(settings.persistDir);
  const mayShow = tty && info.hasIdentity && info.paired !== null && info.paired === 0 && !info.resetPending;
  const lines = showCodeLines({
    info,
    name: settings.name,
    dir: settings.persistDir,
    logFile: run.logFile ?? path.join(home, GO_FRAME_DEFAULTS.logFile),
    code: mayShow ? readSetupCode(settings.persistDir) : null,
    tty,
    place: run.link === "local" ? "go" : "mac",
  });
  return { lines, code: info.hasIdentity ? 0 : 1 };
}

if (import.meta.main) {
  const { lines, code } = showCode(process.env, Boolean(process.stdout.isTTY));
  process.stdout.write(lines.join("\n") + "\n");
  process.exitCode = code;
}
