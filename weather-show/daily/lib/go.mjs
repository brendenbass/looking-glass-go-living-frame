// Everything the daily job does on the Go, as small bash scripts sent over one ssh call each.
// The scripts are plain text built here, so tests can run the very same scripts against a folder
// on the Mac (`localTransport`) instead of the Go.
//
// Rules they follow (LESSONS.md): copy under hidden `.part` names, check md5 on the Go, rename each
// sidecar before its clip; move old clips out of media/ only right before the menu restart; the
// only sudo step is `systemctl restart lkg-menu.service`. They never touch anything but media/0[1-6]-*,
// held/show-next/, held/show-prev/ and (once) held/show-kept-<stamp>/; and, with `clearLook`
// (config.mjs CLEAR_LOOK), media/00-look* (a quick look left on the Go: tools/look.mjs).

import { spawn } from "node:child_process";
import { closeSync, openSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Clip names the scripts accept (the show's six: 01-sleep.mp4 … 06-return.mp4). */
const CLIP_NAME = /^0[1-6]-[a-z0-9-]+\.mp4$/;
const MD5 = /^[0-9a-f]{32}$/;
const STAMP = /^[0-9]{8}-[0-9]{6}$/;
/** A quick look's files in media/ (tools/look.mjs puts them there, in front of the day's show). */
export const LOOK_GLOB = "00-look*";

/** Single-quoted for bash. */
export function q(s) {
  return `'${String(s).replace(/'/g, `'\\''`)}'`;
}

function checkClipName(name) {
  if (!CLIP_NAME.test(name)) throw new Error(`unexpected clip name ${name}`);
  return name;
}

// Every script is one `{ … }` group: bash reads and parses all of it before running any of it, so a
// connection that drops halfway cannot cut the script short (`bash -s` otherwise reads as it goes).
export function preamble(data) {
  return [
    "set -u",
    // ...and it keeps running if the connection drops (a half-done swap is worse than a finished one).
    "trap '' HUP PIPE",
    `D=${q(data)}; M="$D/media"; H="$D/held"; N="$H/show-next"; P="$H/show-prev"`,
    `size() { wc -c < "$1" | tr -d ' '; }`,
    `md5of() { if command -v md5sum >/dev/null 2>&1; then md5sum "$1" | cut -d' ' -f1; else md5 -q "$1"; fi; }`,
  ].join("\n");
}

/**
 * Lists media/0[1-6]-* with sizes, and the md5 of the probe clip (cheap: one ssh call, one 17 MB read).
 * `looks`: also lists a quick look's files, media/00-look* (only with clearLook; without it the script
 * is the one of 3 Dec).
 */
export function stateScript({ data, probe, looks = false }) {
  checkClipName(probe);
  const lookLines = looks ? `\nfor f in "$M"/${LOOK_GLOB}; do [ -f "$f" ] || continue; echo "LOOK $(size "$f") $(basename "$f")"; done\necho "LOOKS-LISTED"` : "";
  return `{
${preamble(data)}
[ -d "$M" ] || { echo "NO-MEDIA $M"; exit 3; }
for f in "$M"/0[1-6]-*; do [ -f "$f" ] || continue; echo "FILE $(size "$f") $(basename "$f")"; done
if [ -f "$M/${probe}" ]; then echo "MD5 ${probe} $(md5of "$M/${probe}")"; fi${lookLines}
echo "STATE-OK"
}
`;
}

export function parseState(stdout) {
  const lines = String(stdout).split("\n");
  if (!lines.includes("STATE-OK")) throw new Error(`the Go's state could not be read: ${tail(stdout)}`);
  const files = [];
  const looks = [];
  let probe = null;
  for (const line of lines) {
    let m = /^FILE (\d+) (\S+)$/.exec(line);
    if (m) files.push({ name: m[2], bytes: Number(m[1]) });
    m = /^MD5 (\S+) ([0-9a-f]{32})$/.exec(line);
    if (m) probe = { name: m[1], md5: m[2] };
    m = /^LOOK (\d+) (\S+)$/.exec(line);
    if (m) looks.push({ name: m[2], bytes: Number(m[1]) });
  }
  // `looks` only when the script was asked to list them (clearLook), so the answer is otherwise as before
  return lines.includes("LOOKS-LISTED") ? { files, probe, looks } : { files, probe };
}

/** Does the Go's media/ hold exactly the show the record says was pushed? */
export function matchesRecord(state, record) {
  if (!state || !record?.files?.length) return false;
  const onGo = new Map(state.files.map((f) => [f.name, f.bytes]));
  if (onGo.size !== record.files.length) return false;
  for (const f of record.files) if (onGo.get(f.name) !== f.bytes) return false;
  if (record.probe && (!state.probe || state.probe.name !== record.probe.name || state.probe.md5 !== record.probe.md5)) return false;
  return true;
}

/** Clears held/show-next/ of the job's own leftovers and checks the free space. */
export function prepareScript({ data, needBytes }) {
  const needKb = Math.ceil(needBytes / 1024);
  return `{
${preamble(data)}
mkdir -p "$N" || { echo "PREPARE-FAIL could not make $N"; exit 1; }
rm -f "$N"/.0[1-6]-*.part "$N"/0[1-6]-*
FREE_KB=$(df -Pk "$D" | awk 'NR==2 {print $4}')
echo "FREE_KB $FREE_KB"
case "$FREE_KB" in ''|*[!0-9]*) echo "PREPARE-FAIL could not read the free space"; exit 1;; esac
[ "$FREE_KB" -ge ${needKb} ] || { echo "NO-SPACE need ${needKb} KB, free $FREE_KB KB"; exit 4; }
echo "PREPARE-OK"
}
`;
}

/** Where a file is copied to before its md5 check: a hidden .part name in held/show-next/. */
export function partPath(data, fileName) {
  return `${data}/held/show-next/.${fileName}.part`;
}

/** A show file's name: a clip (01-sleep.mp4 … 06-return.mp4) or its sidecar (….mp4.json). */
function checkShowFile(name) {
  checkClipName(name.endsWith(".json") ? name.slice(0, -5) : name);
  return name;
}

/**
 * Copy only what changed (speed.reuseOnGo, 3 Dec 2026): for each file of the new show, a file the
 * Go already holds with the same size and md5, in media/0[1-6]-* or held/show-prev/0[1-6]-*, is
 * copied on the Go into held/show-next/ under the same hidden .part name a copy over Wi-Fi would
 * use; the md5 check of every .part file and the swap follow as before. Only files of the same size
 * are read for their md5. Nothing in media/ or held/show-prev/ is moved or changed.
 * files: [{ name, bytes, md5 }]. Prints REUSED <name> <where> or NOT-ON-GO <name> for each.
 */
export function reuseScript({ data, files }) {
  const asks = files.map((f) => {
    checkShowFile(f.name);
    if (!Number.isInteger(f.bytes) || f.bytes < 0) throw new Error(`bad size for ${f.name}`);
    if (!MD5.test(f.md5)) throw new Error(`bad md5 for ${f.name}`);
    return `reuse ${q(f.name)} ${f.bytes} ${f.md5}`;
  });
  return `{
${preamble(data)}
mkdir -p "$N" || { echo "REUSE-FAIL could not make $N"; exit 1; }
reuse() {
  for f in "$M"/0[1-6]-* "$P"/0[1-6]-*; do
    [ -f "$f" ] || continue
    [ "$(size "$f")" = "$2" ] || continue
    [ "$(md5of "$f")" = "$3" ] || continue
    if cp "$f" "$N/.$1.part"; then echo "REUSED $1 \${f#"$D"/}"; else rm -f "$N/.$1.part"; echo "REUSE-COPY-FAIL $1"; fi
    return 0
  done
  echo "NOT-ON-GO $1"
}
${asks.join("\n")}
echo "REUSE-OK"
}
`;
}

/** The reuse script's answer: [{ name, from }] for the files now in held/show-next/ as .part. */
export function parseReuse(stdout) {
  const lines = String(stdout).split("\n");
  if (!lines.includes("REUSE-OK")) throw new Error(`the reuse on the Go did not finish: ${tail(stdout)}`);
  const out = [];
  for (const line of lines) {
    const m = /^REUSED (\S+) (\S+)$/.exec(line);
    if (m) out.push({ name: m[1], from: m[2] });
  }
  return out;
}

/**
 * Checks every .part file's md5 against the Mac's; only if all match, renames them, each sidecar
 * before its clip. clips: [{ name, md5, sidecarMd5 }].
 */
export function finishScript({ data, clips }) {
  const checks = [];
  const renames = [];
  for (const c of clips) {
    checkClipName(c.name);
    if (!MD5.test(c.md5) || !MD5.test(c.sidecarMd5)) throw new Error(`bad md5 for ${c.name}`);
    checks.push(`check ${q(`${c.name}.json`)} ${c.sidecarMd5}`, `check ${q(c.name)} ${c.md5}`);
    renames.push(`mv "$N/.${c.name}.json.part" "$N/${c.name}.json" && mv "$N/.${c.name}.part" "$N/${c.name}" || { echo "FINISH-FAIL could not rename ${c.name}"; exit 1; }`);
  }
  return `{
${preamble(data)}
BAD=0
check() { got=$(md5of "$N/.$1.part" 2>/dev/null); if [ "$got" = "$2" ]; then echo "MD5-OK $1"; else echo "BAD-MD5 $1 got \${got:-nothing} want $2"; BAD=1; fi; }
${checks.join("\n")}
[ "$BAD" = 0 ] || exit 6
# each sidecar before its clip
${renames.join("\n")}
echo "FINISH-OK"
}
`;
}

/**
 * The swap, in one call, right before the menu restart:
 * 1. every new file is in held/show-next/ at its size;
 * 2. held/show-prev/ is emptied: the show there is deleted if the daily job made it (marker file),
 *    otherwise set aside once as held/show-kept-<stamp>/ (never deleted);
 * 3. media/0[1-6]-* moves to held/show-prev/ (marked if the daily job made it);
 * 4. the new sidecars, then the new clips, move into media/ (anything failing puts it all back);
 * 5. with `clearLook`, a quick look left in media/ (00-look*) is deleted (the Mac keeps its own copy);
 * 6. the menu restarts (exit 5 if only this fails: the new show is in media/ then).
 * clips: [{ name, bytes, sidecarBytes }].
 */
export function swapScript({ data, clips, prevIsDaily, stamp, restart, clearLook = false }) {
  if (!STAMP.test(stamp)) throw new Error(`bad stamp ${stamp}`);
  const needs = [];
  for (const c of clips) {
    checkClipName(c.name);
    if (!Number.isInteger(c.bytes) || !Number.isInteger(c.sidecarBytes)) throw new Error(`bad sizes for ${c.name}`);
    needs.push(`need ${q(`${c.name}.json`)} ${c.sidecarBytes}`, `need ${q(c.name)} ${c.bytes}`);
  }
  const sidecars = clips.map((c) => `${c.name}.json`).join(" ");
  const videos = clips.map((c) => c.name).join(" ");
  return `{
${preamble(data)}
fail() { echo "SWAP-FAIL $*"; exit 1; }
need() { [ -f "$N/$1" ] && [ "$(size "$N/$1")" = "$2" ] || fail "held/show-next/$1 is missing or not $2 bytes"; }
${needs.join("\n")}
mkdir -p "$P" || fail "could not make $P"
if ls "$P"/0[1-6]-* >/dev/null 2>&1; then
  if [ -f "$P/.made-by-daily" ]; then
    rm -f "$P"/0[1-6]-* "$P/.made-by-daily" || fail "could not clear the show before the previous one"
    echo "CLEARED held/show-prev (the daily job's own show before the previous one)"
  else
    K="$H/show-kept-${stamp}"
    [ -e "$K" ] && fail "$K already exists"
    mv "$P" "$K" && mkdir -p "$P" || fail "could not set aside $P"
    echo "KEPT $K (not made by the daily job, so not deleted)"
  fi
fi
rm -f "$P/.made-by-daily"
OLD=""; NEW=""
undo() {
  for f in $NEW; do mv "$M/$f" "$N/$f"; done
  for f in $OLD; do mv "$P/$f" "$M/$f"; done
  echo "UNDONE: media/ holds the show it had"
}
for f in "$M"/0[1-6]-*; do
  [ -f "$f" ] || continue
  b=$(basename "$f")
  mv "$f" "$P/$b" || { undo; fail "could not move $b out of media"; }
  OLD="$OLD $b"
done
${prevIsDaily ? `[ -n "$OLD" ] && echo ${q(stamp)} > "$P/.made-by-daily"` : "# the show moved to held/show-prev was not made by the daily job: no marker"}
# each sidecar before its clip
for c in ${sidecars}; do mv "$N/$c" "$M/$c" || { undo; fail "could not move $c into media"; }; NEW="$NEW $c"; done
for c in ${videos}; do mv "$N/$c" "$M/$c" || { undo; fail "could not move $c into media"; }; NEW="$NEW $c"; done
echo "SWAPPED old:\${OLD:- none}"${clearLook ? `\n${clearLookLines()}` : ""}
if ${restart}; then echo "RESTART-OK"; else echo "RESTART-FAIL"; exit 5; fi
echo "SWAP-OK"
}
`;
}

/** Deletes media/00-look* (a quick look), one line each; sets FOUND if there was one. */
export function clearLookLines() {
  return `# a quick look left in front of the show (tools/look.mjs): deleted right before the restart
FOUND=""
for f in "$M"/${LOOK_GLOB}; do [ -e "$f" ] || continue; FOUND=1; rm -f "$f" && echo "LOOK-CLEARED $(basename "$f")" || echo "LOOK-CLEAR-FAIL $(basename "$f")"; done`;
}

/**
 * Takes a quick look off the Go: deletes media/00-look* and restarts the menu, only if there was one
 * (NO-LOOK and no restart otherwise). Touches nothing else. Exit 5: deleted, but the restart failed.
 */
export function clearLookScript({ data, restart }) {
  return `{
${preamble(data)}
[ -d "$M" ] || { echo "NO-MEDIA $M"; exit 3; }
${clearLookLines()}
[ -n "$FOUND" ] || { echo "NO-LOOK"; exit 0; }
if ${restart}; then echo "RESTART-OK"; else echo "RESTART-FAIL"; exit 5; fi
}
`;
}

export function restartScript({ data, restart }) {
  return `{
${preamble(data)}
if ${restart}; then echo "RESTART-OK"; else echo "RESTART-FAIL"; exit 5; fi
}
`;
}

function tail(text, n = 400) {
  const s = String(text ?? "").trim();
  return s.length > n ? `…${s.slice(-n)}` : s || "(no output)";
}

/** Runs a command; resolves { code, stdout, stderr, timedOut }. `inputFile` becomes its stdin. */
export function spawnCollect(cmd, args, { input, inputFile, timeoutMs = 120_000 } = {}) {
  return new Promise((resolve) => {
    let fd = null;
    if (inputFile) fd = openSync(inputFile, "r");
    const child = spawn(cmd, args, { stdio: [fd ?? "pipe", "pipe", "pipe"] });
    if (fd !== null) closeSync(fd);
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 5000).unref();
    }, timeoutMs);
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: `${stderr}${err.message}`, timedOut });
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ code: code ?? (signal ? 128 : -1), stdout, stderr, timedOut });
    });
    if (fd === null) {
      child.stdin.on("error", () => {});
      child.stdin.end(input ?? "");
    }
  });
}

/**
 * How much a copy may have in flight to the Go, in bytes (0: macOS's own self-sizing buffer, as before).
 * Measured 3 Dec 2026 (reports/speed-review/go-transfer.md): with macOS's buffer, up to 4 MB, about
 * 2 s of data waits on the way to the Go's 2.4 GHz radio and copies run at about 2 MB/s; capped at
 * 256 KB they run at about 5.7 MB/s, at 384 KB 3.3 MB/s, at 512 KB 2.5 MB/s.
 */
export const COPY_SEND_BUFFER = 262_144;

/** The Go's settings for sshTransport from the job's config: the capped copy only with `speed.cappedCopy`. */
export function sshSettings(cfg) {
  return { ...cfg.go, copySendBuffer: cfg.speed?.cappedCopy ? COPY_SEND_BUFFER : 0 };
}
const CAPPED_SOCKET = fileURLToPath(new URL("./capped-socket.py", import.meta.url));
/** A capped copy that fails this soon failed to connect (not halfway), so plain ssh may try instead. */
const CONNECT_FAIL_MS = 20_000;

/**
 * The real Go: each script through one ssh call (key login only, never a password prompt).
 * `go.copySendBuffer`: bytes a copy may have in flight (COPY_SEND_BUFFER when not given; 0 = plain
 * ssh, as before 3 Dec; the daily job sets it from `speed.cappedCopy` in config.mjs). `spawn` and
 * `clock` are for tests.
 */
export function sshTransport(go, { spawn: run = spawnCollect, clock = Date.now } = {}) {
  const base = ["-i", go.key, "-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=4", go.host];
  const sendBuffer = go.copySendBuffer ?? COPY_SEND_BUFFER;
  // ssh itself has no setting for this, so a helper opens the connection and hands the socket to ssh.
  const capped = sendBuffer > 0 ? ["-o", "ProxyUseFdpass=yes", "-o", `ProxyCommand=/usr/bin/python3 ${q(CAPPED_SOCKET)} %h %p ${sendBuffer}`] : null;
  const plainCopy = (localPath, cmd, timeoutMs) => run("/usr/bin/ssh", [...base, cmd], { inputFile: localPath, timeoutMs });
  return {
    describe: `ssh ${go.host}`,
    run: (script, { timeoutMs } = {}) => run("/usr/bin/ssh", [...base, "bash -s"], { input: script, timeoutMs }),
    async copy(localPath, remotePath, { timeoutMs } = {}) {
      const cmd = `cat > ${q(remotePath)}`;
      if (!capped) return { ...(await plainCopy(localPath, cmd, timeoutMs)), via: "plain" };
      const started = clock();
      const r = await run("/usr/bin/ssh", [...capped, ...base, cmd], { inputFile: localPath, timeoutMs });
      if (r.code === 0) return { ...r, via: "capped" };
      // A copy cut halfway fails as before; only a failure to connect tries plain ssh (`cat >` starts the .part again).
      if (r.timedOut || clock() - started > CONNECT_FAIL_MS) return { ...r, via: "capped" };
      const p = await plainCopy(localPath, cmd, timeoutMs);
      return { ...p, via: "plain", note: `the capped connection failed (${tail(r.stderr, 160).replace(/\s+/g, " ")}), so plain ssh copied it` };
    },
  };
}

/** For tests: the same scripts run by bash on the Mac, against a folder standing in for /home/lkg/data. */
export function localTransport() {
  return {
    describe: "bash on the Mac (test)",
    run: (script, { timeoutMs } = {}) => spawnCollect("/bin/bash", ["-s"], { input: script, timeoutMs }),
    copy: (localPath, remotePath, { timeoutMs } = {}) => spawnCollect("/bin/sh", ["-c", `cat > ${q(remotePath)}`], { inputFile: localPath, timeoutMs }),
  };
}

export class GoError extends Error {}

/** The job's steps on the Go, over a transport. Each throws a GoError with the Go's own words on failure. */
export function goOps(transport, go) {
  const fail = (what, r) => new GoError(`${what} (exit ${r.code}${r.timedOut ? ", timed out" : ""}): ${tail(r.stdout + r.stderr)}`);
  return {
    describe: transport.describe,
    async state(probe, { looks = false } = {}) {
      const r = await transport.run(stateScript({ data: go.data, probe, looks }), { timeoutMs: 90_000 });
      if (r.code !== 0) throw fail("could not read the Go's media folder", r);
      return parseState(r.stdout);
    },
    async prepare(needBytes) {
      const r = await transport.run(prepareScript({ data: go.data, needBytes }), { timeoutMs: 90_000 });
      if (r.code === 4) throw new GoError(`not enough free space on the Go: ${r.stdout.split("\n").find((l) => l.startsWith("NO-SPACE")) ?? tail(r.stdout)}`);
      if (r.code !== 0) throw fail("could not prepare held/show-next on the Go", r);
      const m = /FREE_KB (\d+)/.exec(r.stdout);
      return { freeBytes: m ? Number(m[1]) * 1024 : null };
    },
    async copy(localPath, fileName, { timeoutMs }) {
      const r = await transport.copy(localPath, partPath(go.data, fileName), { timeoutMs });
      if (r.code !== 0) throw fail(`copy of ${fileName} failed`, r);
      return { via: r.via ?? null, note: r.note ?? null };
    },
    /** Files the Go already holds, copied on the Go into held/show-next/ (reuseScript). Resolves [{ name, from }]. */
    async reuse(files) {
      const r = await transport.run(reuseScript({ data: go.data, files }), { timeoutMs: 15 * 60_000 });
      if (r.code !== 0) throw fail("could not re-use files on the Go", r);
      return parseReuse(r.stdout);
    },
    async finish(clips) {
      const r = await transport.run(finishScript({ data: go.data, clips }), { timeoutMs: 15 * 60_000 });
      if (r.code === 6) throw new GoError(`md5 mismatch after the copy: ${tail(r.stdout.split("\n").filter((l) => l.startsWith("BAD-MD5")).join("; "))}`);
      if (r.code !== 0) throw fail("could not check and name the copied files", r);
      return r.stdout;
    },
    async swap({ clips, prevIsDaily, stamp, clearLook = false }) {
      const r = await transport.run(swapScript({ data: go.data, clips, prevIsDaily, stamp, restart: go.restart, clearLook }), { timeoutMs: 3 * 60_000 });
      if (r.code === 5) return { restarted: false, out: r.stdout + r.stderr };
      if (r.code !== 0) throw fail("the swap failed", r);
      return { restarted: true, out: r.stdout };
    },
    async restart() {
      const r = await transport.run(restartScript({ data: go.data, restart: go.restart }), { timeoutMs: 90_000 });
      if (r.code !== 0) throw fail("the menu restart failed", r);
    },
    /** Takes a quick look off (clearLookScript). Resolves { cleared: [names], restarted }. */
    async clearLook() {
      const r = await transport.run(clearLookScript({ data: go.data, restart: go.restart }), { timeoutMs: 90_000 });
      const cleared = r.stdout.split("\n").filter((l) => l.startsWith("LOOK-CLEARED ")).map((l) => l.slice(13));
      if (r.code === 5) return { cleared, restarted: false };
      if (r.code !== 0 || /LOOK-CLEAR-FAIL/.test(r.stdout)) throw fail("could not take the look off", r);
      return { cleared, restarted: cleared.length > 0 };
    },
  };
}
