// The Go's screen and player by hand, without Home: the same code path as the Home helper (the same
// scripts, the same confirmation and the same "put back to on" when the screen does not follow; the
// same playlist, names and player commands).
//
//   node homekit/src/goFrame/cli.ts status        reads the screen, the state file and the player
//   node homekit/src/goFrame/cli.ts off           switches the screen off; exit 0 only once the Go confirms
//   node homekit/src/goFrame/cli.ts on            switches it on again
//   node homekit/src/goFrame/cli.ts list          the playlist as Home lists it, what plays, and each
//                                                 view's place: "yes" if the phone is known to show it
//   node homekit/src/goFrame/cli.ts play <name>   plays that view and holds it (a name from list, or a file name)
//   node homekit/src/goFrame/cli.ts all           back to the round, from what plays now
//   node homekit/src/goFrame/cli.ts next          the next view, held (previous: the one before)
//   node homekit/src/goFrame/cli.ts pause         holds the picture (resume: plays on)
//
// Exit codes: 0 done, 1 the Go or its player did not do it, 2 wrong use or settings.
// It talks only to the Go (ssh; or, run on the Go with GO_FRAME_LINK=local, the same files there);
// it does not touch the pairing folder or the views file and publishes nothing. Unlike a choice in
// Home, it never switches the screen on.

import { SettingsError } from "../config.ts";
import type { Logger } from "../log.ts";
import { GoLink } from "./goLink.ts";
import type { Transport } from "./goLink.ts";
import { makeGoLink, makeShowFiles } from "./localLink.ts";
import { PlayerMonitor, describePlaying } from "./player.ts";
import type { PlayerView } from "./player.ts";
import { ScreenError, ScreenMonitor, describeStatus } from "./screen.ts";
import { GO_FRAME_TIMING, loadGoFrameRunSettings, loadGoFrameSettings, viewsFileFor } from "./settings.ts";
import type { ShowFiles } from "./showFiles.ts";
import { checkDoc, displayNames, known, markFirstDay } from "./viewIds.ts";
import type { ViewsDoc } from "./viewIds.ts";
import { PLAY_ALL_NAME, stemOf, viewOfFile } from "./views.ts";
import type { Command, View } from "./views.ts";

const USAGE = "Use: node homekit/src/goFrame/cli.ts status | off | on | list | play <name> | all | next | previous | pause | resume";
const SCREEN = new Set(["status", "off", "on"]);
const PLAYER = new Set(["list", "play", "all", "next", "previous", "pause", "resume"]);
/** A command from here waits this long for the player (no Home deadline). */
export const CLI_WAIT_MS = 4_000;

export async function runCli(
  args: readonly string[],
  deps: { env?: Record<string, string | undefined>; transport?: Transport; showFiles?: ShowFiles; print?: (line: string) => void; waitMs?: number } = {},
): Promise<number> {
  const print = deps.print ?? ((line: string) => process.stdout.write(line + "\n"));
  const cmd = args[0] ?? "";
  const ok = (SCREEN.has(cmd) && args.length === 1) || (PLAYER.has(cmd) && (cmd === "play" ? args.length >= 2 && args.slice(1).join(" ").trim() !== "" : args.length === 1));
  if (!ok) {
    print(USAGE);
    return 2;
  }
  const env = deps.env ?? process.env;
  if (PLAYER.has(cmd)) return runPlayer(cmd, args.slice(1).join(" ").trim(), { env, deps, print });

  // On the Mac: ssh to the Go. On the Go itself (GO_FRAME_LINK=local): the same scripts, run here.
  let link: GoLink;
  try {
    const run = loadGoFrameRunSettings(env);
    link = deps.transport && run.link === "ssh" ? new GoLink({ transport: deps.transport, timing: GO_FRAME_TIMING }) : makeGoLink(run, loadGoFrameSettings(env).go, { transport: deps.transport });
  } catch (err) {
    print(`settings: ${err instanceof SettingsError ? err.message : String(err)}`);
    return 2;
  }
  // The switch's own result line prints as the Home helper would log it; the reads are printed
  // below in full, so the monitor's change lines are left out.
  const onlySwitches = (m: string) => {
    if (m.startsWith("screen ")) print(m);
  };
  const logger: Logger = { info: onlySwitches, warn: onlySwitches, error: (m) => print(m) };
  const monitor = new ScreenMonitor({ link, pollMs: GO_FRAME_TIMING.pollMs, logger });

  if (cmd !== "status") {
    try {
      await monitor.setScreen(cmd === "on", "the command line");
    } catch (err) {
      const after = await monitor.refresh();
      print(after.reachable ? `now: ${describeStatus(after.status)}` : `now: ${after.why}`);
      if (err instanceof ScreenError) return 1;
      throw err;
    }
  }
  const view = await monitor.refresh();
  if (!view.reachable) {
    print(`${link.describe}: ${view.why}`);
    return 1;
  }
  print(`${cmd === "status" ? "" : "now: "}${describeStatus(view.status)}`);
  return 0;
}

/** The player's commands: one read of the playlist, then (but for list) one command. */
async function runPlayer(cmd: string, arg: string, ctx: { env: Record<string, string | undefined>; deps: { transport?: Transport; showFiles?: ShowFiles; waitMs?: number }; print: (line: string) => void }): Promise<number> {
  const { print } = ctx;
  let files: ShowFiles;
  try {
    const run = loadGoFrameRunSettings(ctx.env);
    const settings = loadGoFrameSettings(ctx.env);
    files = ctx.deps.showFiles ?? makeShowFiles(run, settings.go, { transport: ctx.deps.transport, viewsFile: run.link === "local" ? viewsFileFor(run, settings.persistDir) : undefined });
  } catch (err) {
    print(`settings: ${err instanceof SettingsError ? err.message : String(err)}`);
    return 2;
  }
  // Only the command's own result line is printed from the log.
  const quiet: Logger = { info: () => {}, warn: () => {}, error: (m) => print(m) };
  const player = new PlayerMonitor({ files, logger: quiet });
  const view = await player.refresh();
  if (player.problem()) {
    print(`${files.describe}: ${player.problem()}`);
    return 1;
  }
  const names = displayNames(view.list.views);
  if (cmd === "list") {
    let doc: ViewsDoc | null = null;
    try {
      const text = await files.viewsText();
      doc = text === null ? null : checkDoc(JSON.parse(text));
    } catch {
      doc = null;
    }
    for (const l of listLines(view, names, doc ? markFirstDay(doc).doc : null)) print(l);
    return 0;
  }
  if (view.kind !== "new") {
    print("the player does not take commands: there is no lkg-playing (an older player, or none running). Home lists Play all only.");
    return 1;
  }
  let c: Command;
  if (cmd === "all") c = { kind: "all" };
  else if (cmd === "pause" || cmd === "resume") c = { kind: cmd };
  else if (cmd === "next" || cmd === "previous") {
    const v = player.step(cmd === "next" ? 1 : -1);
    if (!v) {
      print("the playlist has no views");
      return 1;
    }
    c = { kind: "play", view: v };
  } else {
    const v = findView(view.list.views, names, arg);
    if (!v) {
      print(`no view "${arg}". The views: ${view.list.views.map((x) => `"${names.get(x.key)}"`).join(", ") || "none"}`);
      return 2;
    }
    c = { kind: "play", view: v };
  }
  const name = c.kind === "play" ? names.get(c.view.key) : undefined;
  const r = await player.command(c, { waitMs: ctx.deps.waitMs ?? CLI_WAIT_MS, from: "the command line", name });
  const label = c.kind === "play" ? `"${name}"` : c.kind === "all" ? PLAY_ALL_NAME : c.kind;
  print(`${label}: ${r.words}`);
  return r.outcome === "done" || r.outcome === "superseded" ? 0 : 1;
}

/** A view by its name in the list (any case), its key, or one of its file names. */
function findView(views: readonly View[], names: Map<string, string>, arg: string): View | null {
  const a = arg.toLocaleLowerCase("en");
  return (
    views.find((v) => names.get(v.key)?.toLocaleLowerCase("en") === a) ??
    views.find((v) => v.key.slice(v.key.indexOf(":") + 1).toLocaleLowerCase("en") === a) ??
    views.find((v) => v.files.some((f) => f.toLocaleLowerCase("en") === a || stemOf(f).toLocaleLowerCase("en") === a)) ??
    null
  );
}

/**
 * The list as Home shows it, and for each view its place (identifier) from the helper's views file
 * with "yes" when the phone is known to show that place (Home has chosen it, or it was made on
 * 15 Dec) and "NOT SEEN" otherwise: the owner's phone may not show it (17 Dec 2026).
 */
export function listLines(view: PlayerView, names: Map<string, string>, doc: ViewsDoc | null = null): string[] {
  const out: string[] = [];
  const p = view.playing;
  out.push(
    view.kind === "new"
      ? `player: ${describePlaying(p)}${p?.mode === "held" ? " (held on one view)" : p ? " (the whole round)" : ""}`
      : "player: no lkg-playing (an older player, or none running): Home lists Play all only",
  );
  const cur = p ? viewOfFile(view.list, p.file) : null;
  const width = Math.max(PLAY_ALL_NAME.length, ...view.list.views.map((v) => names.get(v.key)!.length));
  const cols = (id: string, phone: string) => `${id.padEnd(6)}${phone.padEnd(11)}`;
  const place = (key: string | null) => {
    if (!doc) return "";
    if (key === null) return cols("#1", "yes");
    const r = doc.views[key];
    if (!r) return cols("--", "not placed");
    return cols(`#${r.id}`, known(r) ? "yes" : "NOT SEEN");
  };
  if (doc) out.push(`  ${cols("place", "phone")}${"name".padEnd(width)}  files`);
  out.push(`  ${place(null)}${PLAY_ALL_NAME}`);
  for (const v of view.list.views) out.push(`${view.kind === "new" && cur?.key === v.key ? "*" : " "} ${place(v.key)}${names.get(v.key)!.padEnd(width)}  ${v.files.join(" ")}`);
  if (view.kind !== "new" && view.list.views.length) out.push("  (the views above are hidden in Home until the player writes lkg-playing)");
  if (view.list.skipped.length) out.push(`not views: ${view.list.skipped.map((s) => `${s.file} (${s.why})`).join(", ")}`);
  if (!doc) out.push("places: the helper's views file could not be read, so it is not known which entries the phone shows");
  else if (view.list.views.some((v) => !known(doc.views[v.key]))) out.push(`NOT SEEN: Home has never chosen this place and it was not made on 15 Dec; the owner's phone may not show it. Do not ask them to look for it (set a test view aside to free a place the phone shows).`);
  return out;
}

if (import.meta.main) {
  runCli(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      process.stderr.write(`unexpected error: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = 1;
    },
  );
}
