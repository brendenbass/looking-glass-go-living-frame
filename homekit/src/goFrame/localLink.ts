// The local link: the helper runs on the Go itself (homekit/go-frame/on-go/) and reads and
// switches the screen there, with no network call.
//
// It runs the very same two scripts as the ssh link (goLink.ts: statusScript, writeScript), by
// bash on the Go instead of bash at the far end of ssh. So the contract with the player is the same:
// - reads: the display's real state from the DPMS file, the state file's first word, and whether
//   lkg-player runs;
// - a switch writes `off` or `on` to <runDir>/lkg-screen (a hidden temp file, then mv), waits up to
//   4 s for DPMS to follow, and puts `on` back if it does not.
//
// Chosen with GO_FRAME_LINK=local (settings.ts). The paths are settable (GO_FRAME_RUN_DIR,
// GO_FRAME_DPMS) so tests can use stand-in files; the defaults are the Go's own.

import { GO_PATHS, GoLink, spawnCollect, sshTransport } from "./goLink.ts";
import type { ScriptPaths, Transport } from "./goLink.ts";
import { localShowFiles, scriptShowFiles } from "./showFiles.ts";
import type { ShowFiles, ShowPaths } from "./showFiles.ts";
import { GO_FRAME_TIMING } from "./settings.ts";
import type { GoFrameRunSettings, GoTarget } from "./settings.ts";

/** bash on this machine (on the Go, /bin is /usr/bin). */
export const LOCAL_BASH = "/bin/bash";

/** Runs each script with bash on this machine (the Go), script on stdin. */
export function localTransport(bash: string = LOCAL_BASH): Transport {
  return {
    describe: "this Go (local)",
    run: (script, { timeoutMs }) => spawnCollect(bash, ["-s"], { input: script, timeoutMs }),
  };
}

/** The script paths for the local link: the Go's defaults unless the settings move them. */
export function localPaths(run: Pick<GoFrameRunSettings, "local">): ScriptPaths {
  return { ...GO_PATHS, runDir: run.local.runDir, dpms: run.local.dpms };
}

/**
 * The link the settings ask for. "ssh" is exactly what the Mac's helper has always used (the
 * Go's fixed paths at the far end); "local" runs the same scripts here, with the settings' paths.
 */
export function makeGoLink(run: Pick<GoFrameRunSettings, "link" | "local">, go: GoTarget, opts: { transport?: Transport } = {}): GoLink {
  if (run.link === "local") return new GoLink({ transport: opts.transport ?? localTransport(), timing: GO_FRAME_TIMING, paths: localPaths(run) });
  return new GoLink({ transport: opts.transport ?? sshTransport(go), timing: GO_FRAME_TIMING });
}

/** One line for the log: how the helper reaches the screen. */
export function describeLink(run: Pick<GoFrameRunSettings, "link" | "local">, go: GoTarget): string {
  if (run.link === "local") return `the Go: this machine (local), state file ${localPaths(run).runDir}/lkg-screen, display ${run.local.dpms}`;
  return `the Go: ssh ${go.user}@${go.host} with key ${go.key}`;
}

/** Where the local link finds the player's files: the settings' paths (the Go's own by default). */
export function localShowPaths(run: Pick<GoFrameRunSettings, "local" | "show">): ShowPaths {
  return { runDir: run.local.runDir, media: run.show.media, names: run.show.names };
}

/**
 * The player's files (the playlist, the titles, lkg-playing and lkg-play) the way the settings ask:
 * "local" reads and writes them here with plain file calls; "ssh" runs fixed scripts on the Go,
 * always at the Go's own paths, as the screen link does.
 */
export function makeShowFiles(run: Pick<GoFrameRunSettings, "link" | "local" | "show">, go: GoTarget, opts: { transport?: Transport; viewsFile?: string } = {}): ShowFiles {
  if (run.link === "local") return localShowFiles({ ...localShowPaths(run), ...(opts.viewsFile ? { views: opts.viewsFile } : {}) });
  return scriptShowFiles({ transport: opts.transport ?? sshTransport(go), listingTimeoutMs: GO_FRAME_TIMING.showTimeoutMs });
}
