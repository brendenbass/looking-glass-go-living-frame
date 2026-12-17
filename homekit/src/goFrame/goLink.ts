// How the Mac reads and switches the Go's screen: one ssh call per action, each sending a fixed
// bash script on stdin (`bash -s`), as the daily weather job does (weather-show/daily/lib/go.mjs).
//
// The contract with the Go's player (PLAN-screen-switch.md):
// - The state file /run/user/1000/lkg-screen: first word `off` means screen off; anything else,
//   empty or missing, means on. Writers replace it whole: a hidden temp file, then `mv`.
// - The real state is /sys/class/drm/card0-HDMI-A-1/dpms (`On` or `Off`). Home shows that.
//
// Rules the scripts follow:
// - Each is one `{ … }` group with `trap '' HUP PIPE` (LESSONS.md): bash parses all of it before
//   running any, and a dropped connection cannot cut it short.
// - Nothing from Home is pasted into a script. A switch is one of two fixed scripts, `off` or `on`.
//   Only tests change the paths and the number of checks (to run the same scripts on the Mac).
// - A switch is confirmed only when `dpms` matches within 4 s (checked every 0.2 s on the Go).
//   Otherwise the file is put back to `on`, so file and screen never disagree.

import { spawn } from "node:child_process";
import type { GoTarget } from "./settings.ts";

/** What one script run gave back. */
export interface RunResult {
  /** The exit code (ssh's own failures are 255; -1 if it could not be started). */
  code: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

/** Runs one script somewhere: on the Go over ssh, or (in tests) a fake or bash on the Mac. */
export interface Transport {
  describe: string;
  run(script: string, opts: { timeoutMs: number }): Promise<RunResult>;
}

/** Where the scripts look on the Go. Tests point them at a scratch folder; nothing else does. */
export interface ScriptPaths {
  /** The folder of the state file (the player's XDG_RUNTIME_DIR). */
  runDir: string;
  /** The display connector's DPMS file. */
  dpms: string;
  /** How many 0.2 s waits a switch allows for `dpms` to follow (20: 4 s). */
  tries: number;
}

export const GO_PATHS: ScriptPaths = { runDir: "/run/user/1000", dpms: "/sys/class/drm/card0-HDMI-A-1/dpms", tries: 20 };

/** The state file's name inside runDir. */
export const STATE_FILE_NAME = "lkg-screen";

/** What the kernel's dpms file can say. */
export type Dpms = "On" | "Off" | "Standby" | "Suspend";
/** The state file, as the status script reports it (its first word, or why there is none). */
export type FileWord = "off" | "on" | "empty" | "missing" | "other";
export type PlayerState = "running" | "stopped" | "unknown";

export interface GoStatus {
  file: FileWord;
  dpms: Dpms | "unknown";
  player: PlayerState;
}

/** The two switches. Only these strings ever reach a script. */
export type ScreenTarget = "off" | "on";
const TARGETS: Readonly<Record<ScreenTarget, { word: string; dpms: Dpms }>> = {
  off: { word: "off", dpms: "Off" },
  on: { word: "on", dpms: "On" },
};

const DPMS_VALUES: readonly string[] = ["On", "Off", "Standby", "Suspend"];
const FILE_WORDS: readonly string[] = ["off", "on", "empty", "missing", "other"];
const PLAYER_STATES: readonly string[] = ["running", "stopped", "unknown"];
/** Paths a test may give: plain absolute paths only. */
const SAFE_PATH = /^\/[A-Za-z0-9._/-]+$/;

function checkPaths(p: ScriptPaths): ScriptPaths {
  if (!SAFE_PATH.test(p.runDir) || !SAFE_PATH.test(p.dpms)) throw new Error("script paths must be plain absolute paths");
  if (!Number.isInteger(p.tries) || p.tries < 0 || p.tries > 100) throw new Error("tries must be a whole number from 0 to 100");
  return p;
}

/** Single-quoted for bash. */
function q(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/** The start every script shares (see the rules at the top). */
function preamble(p: ScriptPaths): string {
  return [
    "set -u",
    "trap '' HUP PIPE",
    `R=${q(p.runDir)}`,
    `F="$R/${STATE_FILE_NAME}"`,
    `D=${q(p.dpms)}`,
    // dpms: the display's real state, or "unknown" if the file is missing or says something else.
    `readdpms() { d=unknown; v=""; if [ -r "$D" ]; then read -r v < "$D" || true; case "$v" in On|Off|Standby|Suspend) d=$v ;; esac; fi; }`,
  ].join("\n");
}

/**
 * Reads the state file's first word, the display's DPMS state and whether the player runs.
 * Prints exactly:
 *   GOFRAME-STATUS v1
 *   FILE off|on|empty|missing|other
 *   DPMS On|Off|Standby|Suspend|unknown
 *   PLAYER running|stopped|unknown
 *   GOFRAME-END
 */
export function statusScript(paths: ScriptPaths = GO_PATHS): string {
  const p = checkPaths(paths);
  return `{
${preamble(p)}
set -f
file=missing
if [ -e "$F" ]; then
  set -- $(head -c 256 "$F" 2>/dev/null)
  case "\${1:-}" in
    '') file=empty ;;
    off) file=off ;;
    on) file=on ;;
    *) file=other ;;
  esac
fi
readdpms
pgrep -x lkg-player >/dev/null 2>&1
rc=$?
case "$rc" in 0) player=running ;; 1) player=stopped ;; *) player=unknown ;; esac
printf 'GOFRAME-STATUS v1\\nFILE %s\\nDPMS %s\\nPLAYER %s\\nGOFRAME-END\\n' "$file" "$d" "$player"
}
`;
}

/**
 * Writes `off` or `on` to the state file (hidden temp file, then mv), then waits on the Go for
 * dpms to match, checking every 0.2 s. Prints one result line:
 *   WRITE-OK <off|on> <dpms> <checks>                     exit 0: matched
 *   WRITE-NOMATCH <off|on> <dpms> <reverted|revert-failed> exit 5: not matched; the file was put back to on
 *   WRITE-FAIL <no-runtime-dir|could-not-write>           exit 3 or 4: nothing was changed
 */
export function writeScript(target: ScreenTarget, paths: ScriptPaths = GO_PATHS): string {
  const t = TARGETS[target];
  if (!Object.hasOwn(TARGETS, target) || !t) throw new Error("a switch is only ever off or on");
  const p = checkPaths(paths);
  return `{
${preamble(p)}
WANT=${t.word}
EXPECT=${t.dpms}
TRIES=${p.tries}
[ -d "$R" ] || { echo "WRITE-FAIL no-runtime-dir"; exit 3; }
put() {
  T="$R/.${STATE_FILE_NAME}.$$"
  if printf '%s\\n' "$1" > "$T" && mv -f "$T" "$F"; then return 0; fi
  rm -f "$T"
  return 1
}
put "$WANT" || { echo "WRITE-FAIL could-not-write"; exit 4; }
i=0
while :; do
  readdpms
  if [ "$d" = "$EXPECT" ]; then echo "WRITE-OK $WANT $d $i"; exit 0; fi
  [ "$i" -ge "$TRIES" ] && break
  sleep 0.2
  i=$((i + 1))
done
if put on; then r=reverted; else r=revert-failed; fi
echo "WRITE-NOMATCH $WANT $d $r"
exit 5
}
`;
}

/** The Go answered with something that does not follow the format. */
export class GoProtocolError extends Error {
  override name = "GoProtocolError";
}

/** The Go could not be reached, or did not answer in time. */
export class GoUnreachableError extends Error {
  override name = "GoUnreachableError";
}

function lines(text: string): string[] {
  return text.split("\n").map((l) => l.replace(/\r$/, ""));
}

/**
 * Parses the status script's output strictly: exactly one block from `GOFRAME-STATUS v1` to
 * `GOFRAME-END`, with exactly the three lines in order and only the known values. Lines outside
 * the block (a login message, say) are ignored.
 */
export function parseStatus(stdout: string): GoStatus {
  const all = lines(stdout);
  const starts = all.flatMap((l, i) => (l === "GOFRAME-STATUS v1" ? [i] : []));
  if (starts.length !== 1) throw new GoProtocolError(starts.length === 0 ? "no status block in the Go's answer" : "more than one status block in the Go's answer");
  const s = starts[0]!;
  const block = all.slice(s + 1, s + 5);
  if (block.length !== 4 || block[3] !== "GOFRAME-END") throw new GoProtocolError("the status block is not exactly three lines");
  const [fileLine, dpmsLine, playerLine] = block as [string, string, string, string];
  const field = (line: string, key: string, allowed: readonly string[]): string => {
    const m = new RegExp(`^${key} ([A-Za-z]+)$`).exec(line);
    if (!m || !allowed.includes(m[1]!)) throw new GoProtocolError(`unexpected ${key} line in the Go's answer`);
    return m[1]!;
  };
  return {
    file: field(fileLine, "FILE", FILE_WORDS) as FileWord,
    dpms: field(dpmsLine, "DPMS", [...DPMS_VALUES, "unknown"]) as Dpms | "unknown",
    player: field(playerLine, "PLAYER", PLAYER_STATES) as PlayerState,
  };
}

export type WriteOutcome =
  | { kind: "confirmed"; target: ScreenTarget; dpms: Dpms; checks: number }
  | { kind: "not-confirmed"; target: ScreenTarget; dpms: Dpms | "unknown"; reverted: boolean }
  | { kind: "refused"; target: ScreenTarget; why: "no-runtime-dir" | "could-not-write" };

/** Parses the switch script's answer strictly: one result line, matching the exit code and the target. */
export function parseWrite(target: ScreenTarget, r: Pick<RunResult, "code" | "stdout">): WriteOutcome {
  const results = lines(r.stdout).filter((l) => /^WRITE-(OK|NOMATCH|FAIL) /.test(l));
  if (results.length !== 1) throw new GoProtocolError(results.length === 0 ? "no result line in the Go's answer" : "more than one result line in the Go's answer");
  const line = results[0]!;
  let m = /^WRITE-OK (off|on) (On|Off|Standby|Suspend) (\d{1,3})$/.exec(line);
  if (m) {
    if (r.code !== 0 || m[1] !== target || m[2] !== TARGETS[target].dpms) throw new GoProtocolError("the Go's confirmation does not match the switch");
    return { kind: "confirmed", target, dpms: m[2] as Dpms, checks: Number(m[3]) };
  }
  m = /^WRITE-NOMATCH (off|on) (On|Off|Standby|Suspend|unknown) (reverted|revert-failed)$/.exec(line);
  if (m) {
    if (r.code !== 5 || m[1] !== target) throw new GoProtocolError("the Go's answer does not match the switch");
    return { kind: "not-confirmed", target, dpms: m[2] as Dpms | "unknown", reverted: m[3] === "reverted" };
  }
  m = /^WRITE-FAIL (no-runtime-dir|could-not-write)$/.exec(line);
  if (m && (r.code === 3 || r.code === 4)) return { kind: "refused", target, why: m[1] as "no-runtime-dir" | "could-not-write" };
  throw new GoProtocolError("unexpected result line in the Go's answer");
}

/** The last line of what ssh said, short and on one line, for a log. */
export function shortReason(r: RunResult): string {
  if (r.timedOut) return "no answer in time";
  const text = (r.stderr.trim() || r.stdout.trim()).split("\n").filter(Boolean).pop() ?? "";
  const clean = text.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  const short = clean.length > 160 ? `${clean.slice(0, 160)}…` : clean;
  return short ? `exit ${r.code}: ${short}` : `exit ${r.code}`;
}

/**
 * The Go's two operations over a transport. A transport failure (ssh could not connect, a time
 * out) is a GoUnreachableError; an answer in the wrong shape is a GoProtocolError.
 */
export class GoLink {
  readonly describe: string;
  private readonly transport: Transport;
  private readonly paths: ScriptPaths;
  private readonly timing: { statusTimeoutMs: number; writeTimeoutMs: number };
  /** Switches run one at a time, in order. */
  private writes: Promise<unknown> = Promise.resolve();

  constructor(opts: { transport: Transport; timing: { statusTimeoutMs: number; writeTimeoutMs: number }; paths?: ScriptPaths }) {
    this.transport = opts.transport;
    this.timing = opts.timing;
    this.paths = opts.paths ?? GO_PATHS;
    this.describe = opts.transport.describe;
  }

  async status(): Promise<GoStatus> {
    const r = await this.transport.run(statusScript(this.paths), { timeoutMs: this.timing.statusTimeoutMs });
    if (r.timedOut || r.code !== 0) throw new GoUnreachableError(shortReason(r));
    return parseStatus(r.stdout);
  }

  /** Switches the screen; resolves with what the Go reported (confirmed or not). */
  write(target: ScreenTarget): Promise<WriteOutcome> {
    const run = async (): Promise<WriteOutcome> => {
      const r = await this.transport.run(writeScript(target, this.paths), { timeoutMs: this.timing.writeTimeoutMs });
      if (r.timedOut) throw new GoUnreachableError(shortReason(r));
      // ssh's own failures (cannot connect, key refused) are 255; the script's own codes are 0, 3, 4, 5.
      if (![0, 3, 4, 5].includes(r.code)) throw new GoUnreachableError(shortReason(r));
      return parseWrite(target, r);
    };
    const next = this.writes.then(run, run);
    this.writes = next.catch(() => {});
    return next;
  }
}

/** Runs a command with input on stdin; resolves { code, stdout, stderr, timedOut } and never rejects. */
export function spawnCollect(cmd: string, args: readonly string[], opts: { input: string; timeoutMs: number; maxBytes?: number }): Promise<RunResult> {
  const maxBytes = opts.maxBytes ?? 64 * 1024;
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let done = false;
    const finish = (r: RunResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    };
    const child = spawn(cmd, [...args], { stdio: ["pipe", "pipe", "pipe"] });
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d: string) => {
      if (stdout.length < maxBytes) stdout += d;
    });
    child.stderr.on("data", (d: string) => {
      if (stderr.length < maxBytes) stderr += d;
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 2000).unref();
    }, opts.timeoutMs);
    child.on("error", (err) => finish({ code: -1, stdout, stderr: `${stderr}${err.message}`, timedOut }));
    child.on("close", (code, signal) => finish({ code: code ?? (signal ? 128 : -1), stdout, stderr, timedOut }));
    child.stdin.on("error", () => {});
    child.stdin.end(opts.input);
  });
}

/** The ssh command line: key login only, never a password prompt, no shared connection. */
export function sshArgs(go: GoTarget): string[] {
  return ["-i", go.key, "-o", "BatchMode=yes", "-o", "ConnectTimeout=5", `${go.user}@${go.host}`, "bash -s"];
}

/** The real Go: each script through one ssh call. */
export function sshTransport(go: GoTarget): Transport {
  const args = sshArgs(go);
  return {
    describe: `ssh ${go.user}@${go.host}`,
    run: (script, { timeoutMs }) => spawnCollect("/usr/bin/ssh", args, { input: script, timeoutMs }),
  };
}

/** For tests: the same scripts run by bash on the Mac (against a scratch folder via ScriptPaths). */
export function localBashTransport(): Transport {
  return {
    describe: "bash on the Mac (test)",
    run: (script, { timeoutMs }) => spawnCollect("/bin/bash", ["-s"], { input: script, timeoutMs }),
  };
}
