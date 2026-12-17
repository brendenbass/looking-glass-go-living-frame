// The programme's steps on the Go (MODE "programme", PLAN-morning-programme.md part B), as bash
// scripts sent over one ssh call each, built like go.mjs's (whose quoting, preamble and transports
// they use), so tests run the very same scripts against a folder on the Mac.
//
// The cat show's scripts in go.mjs are left exactly as they were. These differ in what they treat as
// the show: any two-digit name from 01 to 99 (`SHOW_NAME`), which covers the cat show's 01 to 06 and
// a programme's 01 to about 20, so a swap replaces either kind with the other. Never 00-look* (a
// quick look) nor 00a-… (a hand-made file).
//
// The village by day and by night (stage 2): both versions wait in held/village/day/ and
// held/village/night/ under the programme's names; one of them is also in media/. At sunrise and
// sunset a transient systemd user timer (armed each morning by the job as the user lkg; nothing
// installed, gone at a restart of the Go) runs <run>/switch.sh, which copies the other version's
// files in place of media/'s and restarts the menu once. <run> is in the Go's memory
// (/run/user/1000/lf-village), and the switch works from `/`, so nothing holds the data partition.
// The job's swap and the toolbox's aside and back take the same lock (<run>/lock.d) and the swap
// cancels the armed switches, so they never run at the same time.
//
// The rules of LESSONS.md hold: copies under hidden `.part` names, md5 checked on the Go, each
// sidecar named before its clip, files moved out of media/ only right before the menu restart, the
// only sudo is the menu restart, every script one `{ … }` group with HUP and PIPE ignored.

import { q, preamble, clearLookLines, GoError, parseState, LOOK_GLOB } from "./go.mjs";
import { calendarUtc, unitName } from "./sun.mjs";

/** A show file in media/: 01 to 99, then a plain lower-case name. */
export const SHOW_NAME = /^(0[1-9]|[1-9][0-9])-[a-z0-9][a-z0-9-]*\.mp4$/;
/** A file staged in held/show-next/ for the push: a show file or its sidecar, or a village version's (village/day/… or village/night/…). */
const STAGED = /^(village\/(day|night)\/)?(0[1-9]|[1-9][0-9])-[a-z0-9][a-z0-9-]*\.mp4(\.json)?$/;
const MD5 = /^[0-9a-f]{32}$/;
const STAMP = /^[0-9]{8}-[0-9]{6}$/;
const PATH = /^\/[A-Za-z0-9._/-]+$/;
export const VERSIONS = Object.freeze(["day", "night"]);

/** The show's names in a folder, for bash (`dir` is a bash expression such as "$M"). */
export const showGlob = (dir) => `${dir}/0[1-9]-* ${dir}/[1-9][0-9]-*`;
/** The village's files in a held folder ($H or $P), for bash. */
const villageGlob = (dir) => `${dir}/village/day/0[1-9]-* ${dir}/village/day/[1-9][0-9]-* ${dir}/village/night/0[1-9]-* ${dir}/village/night/[1-9][0-9]-*`;

export function checkShowName(name) {
  if (!SHOW_NAME.test(name)) throw new Error(`unexpected show file name ${name}`);
  return name;
}
export function checkStaged(rel) {
  if (!STAGED.test(rel)) throw new Error(`unexpected file name ${rel}`);
  return rel;
}
/** A staged file's hidden .part name, relative to held/show-next/: ".09-x.mp4.part" or "village/day/.09-x.mp4.part". */
export function partRel(rel) {
  checkStaged(rel);
  const i = rel.lastIndexOf("/");
  return i < 0 ? `.${rel}.part` : `${rel.slice(0, i + 1)}.${rel.slice(i + 1)}.part`;
}
/** Where a staged file is copied to before its md5 check: its hidden .part name in held/show-next/. */
export function stagedPart(data, rel) {
  return `${data}/held/show-next/${partRel(rel)}`;
}
function checkRun(run) {
  if (!PATH.test(run ?? "")) throw new Error(`bad run folder ${run}`);
  return run;
}

const tail = (text, n = 400) => {
  const s = String(text ?? "").trim();
  return s.length > n ? `…${s.slice(-n)}` : s || "(no output)";
};

// ---- the switch's lock and the armed timers (shared with tools/lib/goTools.mjs) ----

/**
 * bash functions for <run>: lf_lock <seconds> <who> (waits for a running switch; a lock whose
 * holder has gone is taken over), lf_unlock, lf_cancel (stops every armed lf-village-* timer and
 * forgets the day's plan). Sets R. Needs nothing installed; systemctl --user only if it is there.
 */
export function villageLockLines(run) {
  checkRun(run);
  return `R=${q(run)}
lf_user_env() { export XDG_RUNTIME_DIR="\${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"; [ -n "\${DBUS_SESSION_BUS_ADDRESS:-}" ] || export DBUS_SESSION_BUS_ADDRESS="unix:path=$XDG_RUNTIME_DIR/bus"; }
LF_LOCKED=""
lf_lock() {
  mkdir -p "$R" 2>/dev/null && chmod 700 "$R" 2>/dev/null
  li=0
  while ! mkdir "$R/lock.d" 2>/dev/null; do
    lp=$(awk 'NR==1 {print $1}' "$R/lock.d/pid" 2>/dev/null)
    if { [ -n "$lp" ] && ! kill -0 "$lp" 2>/dev/null; } || { [ -z "$lp" ] && [ "$li" -ge 30 ]; }; then
      rm -f "$R/lock.d/pid"; rmdir "$R/lock.d" 2>/dev/null && echo "LOCK-STALE taken over from \${lp:-a holder without a pid}"
    fi
    [ "$li" -ge "$1" ] && return 1
    li=$((li + 1)); sleep 1
  done
  echo "$$ $2" > "$R/lock.d/pid"
  LF_LOCKED=1
}
lf_unlock() { [ -n "$LF_LOCKED" ] || return 0; rm -f "$R/lock.d/pid"; rmdir "$R/lock.d" 2>/dev/null; LF_LOCKED=""; }
lf_cancel() {
  lf_user_env
  if command -v systemctl >/dev/null 2>&1; then
    for u in $(systemctl --user list-units --all --no-legend --plain 'lf-village-*.timer' 2>/dev/null | awk '{for (i = 1; i <= NF; i++) if ($i ~ /^lf-village-.*[.]timer$/) print $i}'); do
      systemctl --user stop "$u" 2>/dev/null && echo "CANCELLED $u"
    done
  fi
  rm -f "$R/armed" "$R/plan"
}`;
}

/**
 * Lists the show in media/ (every two-digit file, with sizes), the md5 of `probe` if given (a clip
 * that carries the day's numbers), with `looks` the quick look's files, and the village versions
 * waiting in held/village/ (HELD-V <version> <bytes> <name>). Changes nothing.
 */
export function stateScript({ data, probe = null, looks = false }) {
  if (probe !== null) checkShowName(probe);
  const lookLines = looks ? `\nfor f in "$M"/${LOOK_GLOB}; do [ -f "$f" ] || continue; echo "LOOK $(size "$f") $(basename "$f")"; done\necho "LOOKS-LISTED"` : "";
  return `{
${preamble(data)}
[ -d "$M" ] || { echo "NO-MEDIA $M"; exit 3; }
for f in ${showGlob(`"$M"`)}; do [ -f "$f" ] || continue; echo "FILE $(size "$f") $(basename "$f")"; done
${probe ? `if [ -f "$M/${probe}" ]; then echo "MD5 ${probe} $(md5of "$M/${probe}")"; fi` : "# no probe clip"}${lookLines}
for v in ${VERSIONS.join(" ")}; do for f in ${showGlob(`"$H/village/$v"`)}; do [ -f "$f" ] || continue; echo "HELD-V $v $(size "$f") $(basename "$f")"; done; done
echo "STATE-OK"
}
`;
}

/** The state script's answer: go.mjs parseState's, plus village: { day: Map(name, bytes), night: … }. */
export function parseProgrammeState(stdout) {
  const s = parseState(stdout);
  const village = { day: new Map(), night: new Map() };
  for (const line of String(stdout).split("\n")) {
    const m = /^HELD-V (day|night) (\d+) (\S+)$/.exec(line);
    if (m) village[m[1]].set(m[3], Number(m[2]));
  }
  return { ...s, village };
}

/** Clears held/show-next/ of the job's own leftovers (either kind of show, the village's) and checks the free space. */
export function prepareScript({ data, needBytes, village = false }) {
  const needKb = Math.ceil(needBytes / 1024);
  return `{
${preamble(data)}
mkdir -p "$N" || { echo "PREPARE-FAIL could not make $N"; exit 1; }
rm -f "$N"/.0[1-9]-*.part "$N"/.[1-9][0-9]-*.part ${showGlob(`"$N"`)}
for v in ${VERSIONS.join(" ")}; do [ -d "$N/village/$v" ] && rm -f "$N/village/$v"/.0[1-9]-*.part "$N/village/$v"/.[1-9][0-9]-*.part ${showGlob(`"$N/village/$v"`)}; done
${village ? `mkdir -p "$N/village/day" "$N/village/night" || { echo "PREPARE-FAIL could not make $N/village"; exit 1; }` : "# no village versions to stage"}
FREE_KB=$(df -Pk "$D" | awk 'NR==2 {print $4}')
echo "FREE_KB $FREE_KB"
case "$FREE_KB" in ''|*[!0-9]*) echo "PREPARE-FAIL could not read the free space"; exit 1;; esac
[ "$FREE_KB" -ge ${needKb} ] || { echo "NO-SPACE need ${needKb} KB, free $FREE_KB KB"; exit 4; }
echo "PREPARE-OK"
}
`;
}

/**
 * Copy only what changed: for each file of the new programme, a file the Go already holds with the
 * same size and md5 (in media/ or held/show-prev/, two-digit names, or a village version in
 * held/village/ or held/show-prev/village/) is copied on the Go into held/show-next/ under the hidden
 * .part name a copy over Wi-Fi would use. Each candidate is read for its md5 at most once, and only
 * if its size is one of the sizes wanted. Nothing else changes.
 * files: [{ rel, bytes, md5 }]. Prints REUSED <rel> <where> or NOT-ON-GO <rel> for each.
 */
export function reuseScript({ data, files }) {
  const sizes = new Set();
  const asks = files.map((f) => {
    const part = partRel(f.rel);
    if (!Number.isInteger(f.bytes) || f.bytes < 0) throw new Error(`bad size for ${f.rel}`);
    if (!MD5.test(f.md5)) throw new Error(`bad md5 for ${f.rel}`);
    sizes.add(f.bytes);
    return `reuse ${q(f.rel)} ${q(part)} ${f.bytes} ${f.md5}`;
  });
  return `{
${preamble(data)}
mkdir -p "$N" || { echo "REUSE-FAIL could not make $N"; exit 1; }
SIZES=" ${[...sizes].join(" ")} "
CANDS=""
for f in ${showGlob(`"$M"`)} ${showGlob(`"$P"`)} ${villageGlob(`"$H"`)} ${villageGlob(`"$P"`)}; do
  [ -f "$f" ] || continue
  s=$(size "$f")
  case "$SIZES" in *" $s "*) CANDS="$CANDS
$s $(md5of "$f") $f";; esac
done
reuse() {
  f=$(printf '%s\\n' "$CANDS" | awk -v s="$3" -v m="$4" '$1 == s && $2 == m { print $3; exit }')
  if [ -z "$f" ]; then echo "NOT-ON-GO $1"; return 0; fi
  mkdir -p "$(dirname "$N/$2")"
  if cp "$f" "$N/$2"; then echo "REUSED $1 \${f#"$D"/}"; else rm -f "$N/$2"; echo "REUSE-COPY-FAIL $1"; fi
}
${asks.join("\n")}
echo "REUSE-OK"
}
`;
}

/** The reuse script's answer: [{ rel, from }] for the files now in held/show-next/ as .part. */
export function parseReuse(stdout) {
  const lines = String(stdout).split("\n");
  if (!lines.includes("REUSE-OK")) throw new Error(`the reuse on the Go did not finish: ${tail(stdout)}`);
  const out = [];
  for (const line of lines) {
    const m = /^REUSED (\S+) (\S+)$/.exec(line);
    if (m) out.push({ rel: m[1], from: m[2] });
  }
  return out;
}

/**
 * Files with the same bytes as one already staged this run (the same md5) are copied on the Go from
 * that one's .part, not sent again. dups: [{ from: rel, to: rel }]. The md5 check that follows
 * covers them like any copy.
 */
export function dupScript({ data, dups }) {
  const lines = dups.map((d) => `dup ${q(partRel(d.from))} ${q(partRel(d.to))} ${q(d.to)}`);
  return `{
${preamble(data)}
dup() {
  [ -f "$N/$1" ] || { echo "DUP-FAIL $3: no $1 to copy from"; exit 1; }
  cp "$N/$1" "$N/$2" || { rm -f "$N/$2"; echo "DUP-FAIL $3"; exit 1; }
  echo "DUP $3"
}
${lines.join("\n")}
echo "DUP-OK"
}
`;
}

/**
 * Checks every staged .part file's md5 against the Mac's; only if all match, names them, every
 * sidecar before the clips. files: [{ rel, md5 }].
 */
export function finishScript({ data, files }) {
  const checks = [];
  for (const f of files) {
    if (!MD5.test(f.md5)) throw new Error(`bad md5 for ${f.rel}`);
    checks.push(`check ${q(partRel(f.rel))} ${q(f.rel)} ${f.md5}`);
  }
  const order = [...files.filter((f) => f.rel.endsWith(".json")), ...files.filter((f) => !f.rel.endsWith(".json"))];
  const renames = order.map((f) => `mv "$N/${partRel(f.rel)}" "$N/${f.rel}" || { echo "FINISH-FAIL could not name ${f.rel}"; exit 1; }`);
  return `{
${preamble(data)}
BAD=0
check() { got=$(md5of "$N/$1" 2>/dev/null); if [ "$got" = "$3" ]; then echo "MD5-OK $2"; else echo "BAD-MD5 $2 got \${got:-nothing} want $3"; BAD=1; fi; }
${checks.join("\n")}
[ "$BAD" = 0 ] || exit 6
# every sidecar before the clips
${renames.join("\n")}
echo "FINISH-OK"
}
`;
}

/**
 * The swap, in one call, right before the menu restart:
 * 0. with `run`: the village switch's lock is taken (a running switch finishes first) and the armed
 *    switches are cancelled (the job arms the day's again after the swap);
 * 1. every new file is in held/show-next/ at its size;
 * 2. held/show-prev/ is emptied: a show there is deleted if the daily job made it (marker file),
 *    otherwise set aside once as held/show-kept-<stamp>/ (never deleted);
 * 3. the show in media/ (any two-digit name: the cat show or a programme) moves to held/show-prev/,
 *    marked if the daily job made it, and held/village/ (the versions waiting) with it;
 * 4. the new sidecars, then the new clips, move into media/, and the new village versions into
 *    held/village/ (anything failing puts it all back);
 * 5. with `clearLook`, a quick look left in media/ (00-look*) is deleted;
 * 6. the menu restarts (exit 5 if only this fails: the new show is in media/ then).
 * files: [{ rel, bytes }] (clips and sidecars, as staged: plain names go into media/, village/… into held/village/).
 */
export function swapScript({ data, files, prevIsDaily, stamp, restart, clearLook = false, run = null, lockWait = 600 }) {
  if (!STAMP.test(stamp)) throw new Error(`bad stamp ${stamp}`);
  if (!(Number.isInteger(lockWait) && lockWait >= 0)) throw new Error(`bad lock wait ${lockWait}`);
  const needs = [];
  for (const f of files) {
    checkStaged(f.rel);
    if (!Number.isInteger(f.bytes)) throw new Error(`bad size for ${f.rel}`);
    needs.push(`need ${q(f.rel)} ${f.bytes}`);
  }
  const toMedia = files.filter((f) => !f.rel.includes("/"));
  const sidecars = toMedia.filter((f) => f.rel.endsWith(".json")).map((f) => f.rel);
  const clips = toMedia.filter((f) => !f.rel.endsWith(".json")).map((f) => f.rel);
  const village = files.some((f) => f.rel.startsWith("village/"));
  const lock = run
    ? `${villageLockLines(run)}
trap 'lf_unlock' EXIT
lf_lock ${lockWait} swap || fail "the village switch's lock is held (${run}/lock.d)"
lf_cancel`
    : "# no village switch on this Go (no run folder)";
  return `{
${preamble(data)}
RC=0
fail() { echo "SWAP-FAIL $*"; exit 1; }
${lock}
need() { [ -f "$N/$1" ] && [ "$(size "$N/$1")" = "$2" ] || fail "held/show-next/$1 is missing or not $2 bytes"; }
${needs.join("\n")}
any() { for f in "$@"; do [ -e "$f" ] && return 0; done; return 1; }
mkdir -p "$P" || fail "could not make $P"
if any ${showGlob(`"$P"`)} "$P/village"; then
  if [ -f "$P/.made-by-daily" ]; then
    rm -f ${showGlob(`"$P"`)} "$P/.made-by-daily" || fail "could not clear the show before the previous one"
    for v in ${VERSIONS.join(" ")}; do [ -d "$P/village/$v" ] && rm -f ${showGlob(`"$P/village/$v"`)}; rmdir "$P/village/$v" 2>/dev/null; done
    rmdir "$P/village" 2>/dev/null
    [ -e "$P/village" ] && { mv "$P/village" "$H/village-kept-${stamp}" && echo "KEPT $H/village-kept-${stamp} (other files in held/show-prev/village)" || fail "could not clear held/show-prev/village"; }
    echo "CLEARED held/show-prev (the daily job's own show before the previous one)"
  else
    K="$H/show-kept-${stamp}"
    [ -e "$K" ] && fail "$K already exists"
    mv "$P" "$K" && mkdir -p "$P" || fail "could not set aside $P"
    echo "KEPT $K (not made by the daily job, so not deleted)"
  fi
fi
rm -f "$P/.made-by-daily"
OLD=""; NEW=""; VOLD=""; VNEW=""
undo() {
  [ -n "$VNEW" ] && mv "$H/village" "$N/village"
  for f in $NEW; do mv "$M/$f" "$N/$f"; done
  [ -n "$VOLD" ] && mv "$P/village" "$H/village"
  for f in $OLD; do mv "$P/$f" "$M/$f"; done
  echo "UNDONE: media/ holds the show it had"
}
for f in ${showGlob(`"$M"`)}; do
  [ -f "$f" ] || continue
  b=$(basename "$f")
  mv "$f" "$P/$b" || { undo; fail "could not move $b out of media"; }
  OLD="$OLD $b"
done
if [ -d "$H/village" ]; then mv "$H/village" "$P/village" || { undo; fail "could not move held/village to held/show-prev"; }; VOLD=1; fi
${prevIsDaily ? `[ -n "$OLD" ] && echo ${q(stamp)} > "$P/.made-by-daily"` : "# the show moved to held/show-prev was not made by the daily job: no marker"}
# every sidecar before the clips
for c in ${sidecars.join(" ")}; do mv "$N/$c" "$M/$c" || { undo; fail "could not move $c into media"; }; NEW="$NEW $c"; done
for c in ${clips.join(" ")}; do mv "$N/$c" "$M/$c" || { undo; fail "could not move $c into media"; }; NEW="$NEW $c"; done
${village ? `mv "$N/village" "$H/village" || { undo; fail "could not move the village versions into held/village"; }; VNEW=1` : "# no village versions in this push"}
echo "SWAPPED old:\${OLD:- none}"${clearLook ? `\n${clearLookLines()}` : ""}
if ${restart}; then echo "RESTART-OK"; else echo "RESTART-FAIL"; RC=5; fi
[ "$RC" = 0 ] && echo "SWAP-OK"
exit $RC
}
`;
}

/**
 * <run>/switch.sh: puts one village version in media/ (`day`, `night`, or `now`: the version for
 * the time, from <run>/plan). Run by the armed timers, by the job right after arming, and by the
 * toolbox's `back`. Safe to run twice; media/ always holds every name; it changes nothing unless
 * media/ holds the village in one of its two versions (a programme set aside, or the cat show, is
 * left alone). Copies the version's files beside media/ (low priority), renames them over media/'s
 * (sidecars first), then restarts the menu once if a player runs (a restart owed by an interrupted
 * switch is done by the next run). The screen's on or off state is checked after the restart.
 * Exit 0: switched, already in, or nothing to do; 3: the lock was held; 5: the restart failed; 1: a failure (media/ whole).
 */
export function switchScript({ data, run, restart, screenFile = "/run/user/1000/lkg-screen", dpms = "/sys/class/drm/card0-HDMI-A-1/dpms", settle = 6 }) {
  checkRun(run);
  if (!PATH.test(screenFile) || !PATH.test(dpms)) throw new Error("bad screen paths");
  if (!(Number.isInteger(settle) && settle >= 0 && settle <= 60)) throw new Error(`bad settle ${settle}`);
  return `#!/bin/bash
# The village by day and by night (weather-show/daily/lib/programme-go.mjs; PLAN-morning-programme.md
# part B). Written here each morning by the daily job; gone at a restart of the Go.
#   bash switch.sh day|night|now [tag] [--no-restart]
{
set -u
trap '' HUP PIPE INT TERM QUIT
cd / || exit 1
WANT="\${1:-}"; TAG="\${2:-by-hand}"; NORESTART=""; [ "\${3:-}" = "--no-restart" ] && NORESTART=1
D=${q(data)}; M="$D/media"; V="$D/held/village"
SF=${q(screenFile)}; DP=${q(dpms)}
${villageLockLines(run)}
size() { wc -c < "$1" | tr -d ' '; }
[ -f "$R/switch.log" ] && [ "$(size "$R/switch.log")" -gt 65536 ] && tail -n 200 "$R/switch.log" > "$R/.switch.log.new" && mv -f "$R/.switch.log.new" "$R/switch.log"
say() { echo "$(date -u '+%Y-%m-%dT%H:%M:%SZ') [$TAG] $*" >> "$R/switch.log"; echo "$*"; }
LOW=""; command -v ionice >/dev/null 2>&1 && LOW="ionice -c2 -n7"; LOW="$LOW nice -n 19"
word() { w=$(awk 'NR==1 {print $1}' "$SF" 2>/dev/null); [ "$w" = off ] && echo off || echo on; }
screen() { d=$(cat "$DP" 2>/dev/null); case "$d" in On|Off) echo "$d";; *) echo unknown;; esac; }
player() { pgrep -x lkg-player >/dev/null 2>&1; }
restart_menu() {
  if [ -n "$NORESTART" ]; then rm -f "$R/restart-owed"; say "NO-RESTART (the caller restarts the menu)"; return 0; fi
  if ! player; then rm -f "$R/restart-owed"; say "NO-PLAYER: no restart (the show plays the new version when it next starts)"; return 0; fi
  W0=$(word); S0=$(screen)
  if ${restart}; then rm -f "$R/restart-owed"; say "RESTART-OK"; else say "RESTART-FAIL (owed: the next switch restarts)"; return 5; fi
  # the new player applies the state file itself (lit about 2.6 s, then as before: LESSONS.md)
  i=0; while [ "$i" -lt 40 ] && ! player; do sleep 0.5; i=$((i + 1)); done
  sleep ${settle}
  S1=$(screen)
  if [ "$S0" = unknown ] || [ "$S1" = "$S0" ]; then say "SCREEN $S1 (before: $S0)"; return 0; fi
  W1=$(word)
  if [ "$W1" = "$W0" ] && { { [ "$W1" = off ] && [ "$S0" = Off ]; } || { [ "$W1" = on ] && [ "$S0" = On ]; }; }; then
    T="$(dirname "$SF")/.lkg-screen.lf$$"
    printf '%s\\n' "$W1" > "$T" && mv -f "$T" "$SF"
    i=0; while [ "$i" -lt 20 ] && [ "$(screen)" != "$S0" ]; do sleep 0.2; i=$((i + 1)); done
    say "SCREEN-REPUT the same word ($W1): now $(screen), before $S0"
  else
    say "SCREEN-DIFFERS before $S0 (file $W0), now $S1 (file $W1): left alone"
  fi
}
if [ "$WANT" = now ]; then
  [ -f "$R/plan" ] || { echo "NO-PLAN: nothing armed today, nothing done"; exit 0; }
  t=$(date +%s); WANT=""; FIRST=""
  while read -r e v; do [ -z "$FIRST" ] && FIRST="$v"; [ "$e" -le "$t" ] && WANT="$v"; done < "$R/plan"
  [ -n "$WANT" ] || { [ "$FIRST" = day ] && WANT=night || WANT=day; }
fi
case "$WANT" in day) OTHER=night;; night) OTHER=day;; *) echo "usage: switch.sh day|night|now [tag] [--no-restart]"; exit 2;; esac
if [ -z "\${LF_LOCK_HELD:-}" ]; then
  lf_lock "\${LF_LOCK_WAIT:-900}" "switch $WANT" || { say "LOCK-BUSY: the lock stayed held; nothing done"; exit 3; }
  trap 'lf_unlock' EXIT
fi
[ -d "$V/$WANT" ] && [ -d "$V/$OTHER" ] || { say "SKIP: no held/village/$WANT and $OTHER (no programme with the village was pushed)"; exit 0; }
NAMES=""; for f in "$V/$WANT"/*; do [ -f "$f" ] && NAMES="$NAMES $(basename "$f")"; done
[ -n "$NAMES" ] || { say "SKIP: held/village/$WANT is empty"; exit 0; }
# which version each of media/'s files is: by size when the versions differ, else by content
version_of() {
  [ -f "$M/$1" ] && [ -f "$V/$OTHER/$1" ] || { echo missing; return; }
  s=$(size "$M/$1"); sw=$(size "$V/$WANT/$1"); so=$(size "$V/$OTHER/$1")
  if [ "$sw" != "$so" ]; then if [ "$s" = "$sw" ]; then echo want; elif [ "$s" = "$so" ]; then echo other; else echo foreign; fi; return; fi
  if cmp -s "$M/$1" "$V/$WANT/$1"; then echo want; elif cmp -s "$M/$1" "$V/$OTHER/$1"; then echo other; else echo foreign; fi
}
CHANGE=""
for f in $NAMES; do
  case "$(version_of "$f")" in
    want) ;;
    other) CHANGE="$CHANGE $f";;
    missing) say "SKIP: media/$f or held/village/$OTHER/$f is not there (the programme is not in media/); nothing changed"; exit 0;;
    *) say "SKIP: media/$f is neither village version; nothing changed"; exit 0;;
  esac
done
if [ -z "$CHANGE" ]; then
  say "ALREADY $WANT"
  if [ -f "$R/restart-owed" ]; then say "a menu restart is owed by an interrupted switch"; restart_menu; exit $?; fi
  exit 0
fi
I="$V/.in"
mkdir -p "$I" || { say "FAIL could not make $I; media/ unchanged"; exit 1; }
for f in $CHANGE; do rm -f "$I/$f"; done
for f in $CHANGE; do
  if ! $LOW cp "$V/$WANT/$f" "$I/$f" || [ "$(size "$I/$f")" != "$(size "$V/$WANT/$f")" ]; then
    for g in $CHANGE; do rm -f "$I/$g"; done; rmdir "$I" 2>/dev/null
    say "FAIL could not copy $f; media/ unchanged"; exit 1
  fi
done
echo "$WANT $TAG" > "$R/restart-owed"
# every sidecar before the clips; each rename leaves media/ with every name
for f in $CHANGE; do case "$f" in *.json) mv -f "$I/$f" "$M/$f" || { say "FAIL could not put $f in media/"; exit 1; };; esac; done
for f in $CHANGE; do case "$f" in *.json) ;; *) mv -f "$I/$f" "$M/$f" || { say "FAIL could not put $f in media/"; exit 1; };; esac; done
rmdir "$I" 2>/dev/null
say "SWITCHED to $WANT:$CHANGE"
restart_menu
exit $?
}
`;
}

/**
 * Arms the day's village switches on the Go: writes <run>/switch.sh and <run>/plan (the day's two
 * moments), cancels what was armed, arms a transient systemd user timer for each moment still to
 * come (as lkg; nothing installed, gone at a restart of the Go), then puts the version for now in
 * at once (nothing to do when it is in). events: [{ at: Date, target }].
 */
export function armScript({ data, run, restart, events, now, screenFile, dpms, settle, lockWait = 300 }) {
  checkRun(run);
  if (!(Number.isInteger(lockWait) && lockWait >= 0 && lockWait <= 900)) throw new Error(`bad lock wait ${lockWait}`);
  const sw = switchScript({ data, run, restart, screenFile, dpms, settle });
  if (sw.includes("LF_SWITCH_EOF")) throw new Error("the switch script holds its own delimiter");
  for (const e of events) if (!VERSIONS.includes(e.target) || !(e.at instanceof Date) || Number.isNaN(e.at.getTime())) throw new Error(`bad event ${JSON.stringify(e)}`);
  const plan = events.map((e) => `${Math.floor(e.at.getTime() / 1000)} ${e.target}`).join("\n");
  const future = events.filter((e) => e.at.getTime() > now.getTime() + 30_000);
  const arms = future.map((e) => {
    const u = unitName(e.at, e.target);
    const cal = calendarUtc(e.at);
    return `arm ${q(u)} ${q(cal)} ${e.target}`;
  });
  return `{
${preamble(data)}
${villageLockLines(run)}
mkdir -p "$R" && chmod 700 "$R" || { echo "ARM-FAIL could not make $R"; exit 1; }
cat > "$R/.switch.sh.new" <<'LF_SWITCH_EOF'
${sw}LF_SWITCH_EOF
mv -f "$R/.switch.sh.new" "$R/switch.sh" || { echo "ARM-FAIL could not write $R/switch.sh"; exit 1; }
lf_cancel
${events.length ? `printf '%s\\n' ${plan.split("\n").map((l) => q(l)).join(" ")} > "$R/.plan.new" && mv -f "$R/.plan.new" "$R/plan" || { echo "ARM-FAIL could not write $R/plan"; exit 1; }` : "# no sunrise or sunset today: nothing to plan"}
lf_user_env
ST=$(systemctl --user is-system-running 2>/dev/null)
arm() {
  if systemd-run --user --quiet --collect --unit="$1" --on-calendar="$2" --timer-property=AccuracySec=1s --timer-property=RemainAfterElapse=no -p WorkingDirectory=/ /bin/bash "$R/switch.sh" "$3" "$1"; then
    echo "$1 $3 $2" >> "$R/armed"; echo "ARMED $1 $3 $2"
  else echo "ARM-FAIL $1"; fi
}
case "$ST" in
  running|degraded|starting)
${arms.map((a) => `    ${a}`).join("\n") || "    : # nothing still to come today"}
    ;;
  *) echo "NO-USER-MANAGER ($ST): nothing armed; the village stays as it is until the next run";;
esac
${events.length ? `# a switch that is running finishes first (it takes a minute or two); after ${lockWait} s this one gives up (LOCK-BUSY)\nLF_LOCK_WAIT=${lockWait} bash "$R/switch.sh" now arm` : "# no plan: the village stays as the push put it"}
echo "ARM-OK"
}
`;
}

/** The arm script's answer: { armed: [{ unit, target, calendar }], cancelled, failed, noManager, switched, out }. */
export function parseArm(stdout) {
  const lines = String(stdout).split("\n");
  const armed = [];
  for (const l of lines) {
    const m = /^ARMED (\S+) (day|night) (.+)$/.exec(l);
    if (m) armed.push({ unit: m[1], target: m[2], calendar: m[3] });
  }
  return {
    ok: lines.includes("ARM-OK"),
    armed,
    cancelled: lines.filter((l) => l.startsWith("CANCELLED ")).map((l) => l.slice(10)),
    failed: lines.filter((l) => l.startsWith("ARM-FAIL")),
    noManager: lines.find((l) => l.startsWith("NO-USER-MANAGER")) ?? null,
    switched: lines.find((l) => /^(SWITCHED|ALREADY|SKIP|NO-PLAN|LOCK-BUSY|FAIL)/.test(l)) ?? null,
    restart: lines.find((l) => /^(RESTART-OK|RESTART-FAIL|NO-PLAYER|NO-RESTART)/.test(l)) ?? null,
  };
}

/** Does the Go's media/ hold the programme the record says was pushed (names, sizes or a village version's, the probe's md5, the village versions waiting)? */
export function matchesProgramme(state, record) {
  if (!state || record?.kind !== "programme" || !record.files?.length) return false;
  const onGo = new Map(state.files.map((f) => [f.name, f.bytes]));
  if (onGo.size !== record.files.length) return false;
  for (const f of record.files) {
    const sizes = f.alt ? [f.bytes, ...f.alt] : [f.bytes];
    if (!sizes.includes(onGo.get(f.name))) return false;
  }
  if (record.probe && (!state.probe || state.probe.name !== record.probe.name || state.probe.md5 !== record.probe.md5)) return false;
  if (record.village) {
    for (const v of VERSIONS) {
      const held = state.village?.[v];
      const want = record.village.versions?.[v] ?? [];
      if (!held || held.size !== want.length || !want.every((f) => held.get(f.name) === f.bytes)) return false;
    }
  }
  return true;
}

/** The programme's steps on the Go, over a transport (as go.mjs goOps). Each throws a GoError with the Go's words. */
export function programmeOps(transport, go) {
  const fail = (what, r) => new GoError(`${what} (exit ${r.code}${r.timedOut ? ", timed out" : ""}): ${tail(r.stdout + r.stderr)}`);
  return {
    describe: transport.describe,
    async state({ probe = null, looks = false } = {}) {
      const r = await transport.run(stateScript({ data: go.data, probe, looks }), { timeoutMs: 90_000 });
      if (r.code !== 0) throw fail("could not read the Go's media folder", r);
      return parseProgrammeState(r.stdout);
    },
    async prepare(needBytes, { village = false } = {}) {
      const r = await transport.run(prepareScript({ data: go.data, needBytes, village }), { timeoutMs: 90_000 });
      if (r.code === 4) throw new GoError(`not enough free space on the Go: ${r.stdout.split("\n").find((l) => l.startsWith("NO-SPACE")) ?? tail(r.stdout)}`);
      if (r.code !== 0) throw fail("could not prepare held/show-next on the Go", r);
      const m = /FREE_KB (\d+)/.exec(r.stdout);
      return { freeBytes: m ? Number(m[1]) * 1024 : null };
    },
    async reuse(files) {
      const r = await transport.run(reuseScript({ data: go.data, files }), { timeoutMs: 20 * 60_000 });
      if (r.code !== 0) throw fail("could not re-use files on the Go", r);
      return parseReuse(r.stdout);
    },
    async copy(localPath, rel, { timeoutMs }) {
      const r = await transport.copy(localPath, stagedPart(go.data, rel), { timeoutMs });
      if (r.code !== 0) throw fail(`copy of ${rel} failed`, r);
      return { via: r.via ?? null, note: r.note ?? null };
    },
    async dup(dups) {
      if (!dups.length) return [];
      const r = await transport.run(dupScript({ data: go.data, dups }), { timeoutMs: 20 * 60_000 });
      if (r.code !== 0) throw fail("could not copy files on the Go", r);
      return r.stdout.split("\n").filter((l) => l.startsWith("DUP "));
    },
    async finish(files) {
      const r = await transport.run(finishScript({ data: go.data, files }), { timeoutMs: 20 * 60_000 });
      if (r.code === 6) throw new GoError(`md5 mismatch after the copy: ${tail(r.stdout.split("\n").filter((l) => l.startsWith("BAD-MD5")).join("; "))}`);
      if (r.code !== 0) throw fail("could not check and name the copied files", r);
      return r.stdout;
    },
    async swap(o) {
      const r = await transport.run(swapScript({ data: go.data, restart: go.restart, run: go.run ?? null, ...(go.lockWait !== undefined ? { lockWait: go.lockWait } : {}), ...o }), { timeoutMs: 15 * 60_000 });
      if (r.code === 5) return { restarted: false, out: r.stdout + r.stderr };
      if (r.code !== 0) throw fail("the swap failed", r);
      return { restarted: true, out: r.stdout };
    },
    /** Arms the day's village switches and puts the version for now in (armScript). */
    async arm({ events, now }) {
      const r = await transport.run(armScript({ data: go.data, run: go.run, restart: go.restart, events, now, screenFile: go.screenFile, dpms: go.dpms, settle: go.settle, ...(go.lockWait !== undefined ? { lockWait: go.lockWait } : {}) }), { timeoutMs: 15 * 60_000 });
      const a = parseArm(r.stdout);
      if (r.code !== 0 || !a.ok) throw fail("could not arm the village's switches", r);
      return { ...a, out: r.stdout };
    },
  };
}
