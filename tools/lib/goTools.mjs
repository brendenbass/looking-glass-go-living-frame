// The tools' work on the Go, as bash scripts sent over one ssh call each: built on the daily job's
// Go code (weather-show/daily/lib/go.mjs: its quoting, preamble, transports and look clearing), so
// tests run the very same scripts against a folder on the Mac.
//
// Rules (LESSONS.md): copy under hidden `.part` names, check md5 on the Go, name each sidecar
// before its clip; move clips into or out of media/ only right before the menu restart; the only
// sudo is `systemctl restart lkg-menu.service`; nothing permanent. Every script is one `{ … }` group
// with `trap '' HUP PIPE`, so a dropped connection cannot cut it short.

import { q, preamble, clearLookLines, LOOK_GLOB } from "../../weather-show/daily/lib/go.mjs";
import { villageLockLines } from "../../weather-show/daily/lib/programme-go.mjs";

/** The players we know by their sha256 (go-player/README.md, HANDOFF.md). */
export const PLAYERS = Object.freeze({
  f3fdfabd04658f53427596873975a9058e5b6c58973df6601873eae45fb0fea3: "stock (Looking Glass's own)",
  "06bc62d2": "0001 (repeat)",
  ec0486b9: "0003 (double-wide)",
  edb7f2b5: "0004 (screen off)",
  "6235bd95": "0005 (H.265, the permanent build since 3 Dec)",
  "3a4ccce2": "0006 (choosing and holding a clip; a trial in the memory layer since 15 Dec)",
});

/** A known build's name for a sha256, or null. */
export function playerName(sha) {
  if (!sha) return null;
  for (const [k, v] of Object.entries(PLAYERS)) if (sha.startsWith(k)) return v;
  return null;
}

/** A file the Go's gallery shows (a clip or a picture), or its sidecar. Plain names only. */
export const MEDIA_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]*\.(mp4|png|jpg|jpeg)(\.json)?$/i;
/**
 * The daily job's show files (two-digit names: the cat show's 01 to 06, a programme's 01 to 99) and
 * the look tool's: `put` never writes over them, `aside` takes them by default.
 */
export const SHOW_FILE = /^(0[1-9]|[1-9][0-9])-/;
/** The cat show's own files, as the cat job checks them. */
const CAT_FILE = /^0[1-6]-/;
export const LOOK_FILE = /^00-look/;
const LABEL = /^[a-z0-9][a-z0-9-]{0,39}$/;
const MD5 = /^[0-9a-f]{32}$/;
/** Folders the tools may stage files in, under held/. */
const STAGE = /^held\/[a-z0-9][a-z0-9-]{0,39}$/;
const GLOB = /^[A-Za-z0-9._*-]+$/;

/** A plain file name (staged files: clips, sidecars, the frame check's .mac lists). */
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;
export function checkFileName(name) {
  if (!FILE_NAME.test(name) || name.includes("..")) throw new Error(`not a plain file name: ${name}`);
  return name;
}
export function checkMediaName(name) {
  if (!MEDIA_FILE.test(name)) throw new Error(`not a media file name: ${name} (a plain .mp4, .png or .jpg name, or its .json)`);
  return name;
}
export function checkLabel(label) {
  if (!LABEL.test(label)) throw new Error(`bad label ${label} (lower-case letters, digits and -)`);
  return label;
}
export function checkStage(stage) {
  if (!STAGE.test(stage)) throw new Error(`bad folder ${stage} (held/<name>: lower-case letters, digits and -)`);
  return stage;
}

const isSidecar = (n) => n.endsWith(".json");
/** Sidecars first, then the rest: the order files go INTO a folder the gallery reads. */
export const sidecarsFirst = (names) => [...names.filter(isSidecar), ...names.filter((n) => !isSidecar(n))];

// ---- titles for Apple Home's list (held/names.json; PLAN-home-player.md) ----

/** The menu's media extensions (lkg-menu media_scan.c); names.json's key is a file name without one. */
const MEDIA_EXT = /\.(png|jpe?g|heic|heif|bmp|gif|webp|mp4|mov|mkv|webm|avi|m4v)$/i;
/** names.json's key for a media file: its name without the media extension (00-look.mp4: 00-look). */
export const titleKey = (name) => name.replace(MEDIA_EXT, "");
/** A title as the tools take it: 1 to 100 characters, no control characters (the helper makes it safe for Home). */
export function checkTitle(title) {
  const t = String(title ?? "").trim();
  if (!t || [...t].length > 100 || /[\u0000-\u001f\u007f]/.test(t)) throw new Error(`bad title ${JSON.stringify(String(title ?? "").slice(0, 40))} (1 to 100 characters, no control characters)`);
  return t;
}

/**
 * The work on held/names.json, in python3 (standard library only; the Go has 3.13): read it (a
 * damaged file counts as empty), change it, keep only titles whose file is in media/, write it
 * whole (a hidden temp file, then a rename) or remove it when empty.
 *   update DIR=-  { set: {key: title}, unset: [key] }
 *   aside  DIR    { keys: [key] }: those titles go to DIR/.names.json (the set-aside folder)
 *   back   DIR    {}: DIR/.names.json's titles come back and the file goes
 */
const NAMES_PY = [
  "import json, os, sys",
  "op, names, media, folder, arg = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], json.loads(sys.argv[5])",
  "EXT = ('.png', '.jpg', '.jpeg', '.heic', '.heif', '.bmp', '.gif', '.webp', '.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v')",
  "def key(n):",
  "    i = n.rfind('.')",
  "    return n[:i] if i > 0 and n[i:].lower() in EXT else None",
  "def load(p):",
  "    try:",
  "        with open(p, encoding='utf-8') as f:",
  "            d = json.load(f)",
  "    except Exception:",
  "        return {}",
  "    t = d.get('titles') if isinstance(d, dict) and d.get('version') == 1 else None",
  "    return dict((k, v) for k, v in t.items() if isinstance(v, str)) if isinstance(t, dict) else {}",
  "def save(p, t):",
  "    if not t:",
  "        if os.path.exists(p):",
  "            os.remove(p)",
  "        return",
  "    tmp = os.path.join(os.path.dirname(p), '.' + os.path.basename(p) + '.' + str(os.getpid()))",
  "    with open(tmp, 'w', encoding='utf-8') as f:",
  "        json.dump({'version': 1, 'titles': t}, f, ensure_ascii=False, indent=1, sort_keys=True)",
  "        f.write(chr(10))",
  "    os.replace(tmp, p)",
  "t = load(names)",
  "if op == 'update':",
  "    for k in arg.get('unset', []):",
  "        t.pop(k, None)",
  "    t.update(arg.get('set', {}))",
  "elif op == 'aside':",
  "    moved = dict((k, t[k]) for k in arg.get('keys', []) if k in t)",
  "    save(os.path.join(folder, '.names.json'), moved)",
  "elif op == 'back':",
  "    p = os.path.join(folder, '.names.json')",
  "    t.update(load(p))",
  "    if os.path.exists(p):",
  "        os.remove(p)",
  "if os.path.isdir(media):",
  "    here = set(key(n) for n in os.listdir(media) if not n.startswith('.') and os.path.isfile(os.path.join(media, n)))",
  "    t = dict((k, v) for k, v in t.items() if k in here)",
  "save(names, t)",
  "print('NAMES-OK %d' % len(t))",
].join("\n");

/** What the names lines said: "ok" with the count of titles kept, "skipped" with why, or null. */
export function parseNames(stdout) {
  const m = /^NAMES-(OK (\d+)|SKIPPED (.+))$/m.exec(String(stdout));
  if (!m) return null;
  return m[2] !== undefined ? { ok: true, titles: Number(m[2]) } : { ok: false, why: m[3] };
}

/**
 * Bash lines that change held/names.json (see NAMES_PY). Titles are optional for the Go's list, so
 * these never fail a script: without python3, or if it fails, they say NAMES-SKIPPED and go on.
 * `folder` is a bash word (such as "$A"), or "-".
 */
export function namesLines(op, arg, folder = "-") {
  if (!["update", "aside", "back"].includes(op)) throw new Error(`bad names op ${op}`);
  return `# titles for Apple Home's list (held/names.json)
if command -v python3 >/dev/null 2>&1; then python3 -c ${q(NAMES_PY)} ${op} "$H/names.json" "$M" ${folder === "-" ? "-" : folder} ${q(JSON.stringify(arg))} || echo "NAMES-SKIPPED python3 failed"; else echo "NAMES-SKIPPED no python3"; fi`;
}

/**
 * The lines after a menu restart: wait (up to `wait` s) until a player runs, and with `open` until
 * it has a file matching that pattern open; prints RESTART-OK, then PLAYER-UP <ms> <pid> <sha256>
 * and OPEN <ms> <file>, or NO-PLAYER-YET. Times are the Go's own, from just before the restart.
 */
export function restartLines({ restart, wait = 20, open = null }) {
  if (!(Number.isInteger(wait) && wait >= 1 && wait <= 120)) throw new Error(`bad wait ${wait}`);
  if (open !== null && !GLOB.test(open)) throw new Error(`bad pattern ${open}`);
  // one find a round (a readlink per open file took about 0.5 s a round on the Go)
  const openCheck = open
    ? `fd=$(find /proc/$P/fd -lname '*/${open}' 2>/dev/null | head -1); [ -n "$fd" ] && f=$(readlink "$fd") && f=\${f##*/} && break`
    : "break";
  return `ms() { date +%s%3N; }
t0=$(ms)
if ${restart}; then echo "RESTART-OK"; else echo "RESTART-FAIL"; exit 5; fi
P=""; f=""; deadline=$(( $(date +%s) + ${wait} ))
while [ "$(date +%s)" -lt "$deadline" ]; do
  P=$(pgrep -x lkg-player 2>/dev/null | head -1)
  if [ -n "$P" ]; then ${openCheck}; fi
  sleep 0.1
done
if [ -n "$P" ]; then echo "PLAYER-UP $(( $(ms) - t0 )) $P $(sha "/proc/$P/exe")"; else echo "NO-PLAYER-YET"; fi
if [ -n "$f" ]; then echo "OPEN $(( $(ms) - t0 )) $f"; fi`;
}

/** The tools' preamble: the daily job's, plus sha256 and a failure helper. */
function head(data) {
  return `${preamble(data)}
sha() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -c1-64; else shasum -a 256 "$1" | cut -c1-64; fi; }
fail() { echo "FAIL $*"; exit 1; }`;
}

// ---- status and playing (read only) ----

/**
 * The village by day and night (the daily job's stage 2), read only: both versions' sizes in
 * held/village/, what the 05:00 job armed (<run>/armed, <run>/plan), the switches still pending
 * (systemd user timers lf-village-*), the switch's lock, a restart it owes, its log's last lines.
 */
function villageStatusLines(run) {
  if (!run) return "";
  return `${villageLockLines(run)}
for v in day night; do for f in "$H/village/$v"/*; do [ -f "$f" ] && echo "VFILE $v $(size "$f") $(basename "$f")"; done; done
[ -f "$R/switch.sh" ] && echo "SWITCH-SH yes"
[ -f "$R/armed" ] && while read -r l; do echo "ARMED $l"; done < "$R/armed"
[ -f "$R/plan" ] && while read -r l; do echo "PLAN $l"; done < "$R/plan"
[ -f "$R/lock.d/pid" ] && echo "VLOCK $(head -c 200 "$R/lock.d/pid" | tr -d '\\n')"
[ -f "$R/restart-owed" ] && echo "OWED $(head -c 200 "$R/restart-owed" | tr -d '\\n')"
if command -v systemctl >/dev/null 2>&1; then
  lf_user_env
  systemctl --user list-timers --all --no-legend --plain 'lf-village-*.timer' 2>/dev/null | awk '{for (i = 1; i <= NF; i++) if ($i ~ /^lf-village-.*[.]timer$/) print "TIMER " $i}'
fi
[ -f "$R/switch.log" ] && tail -n 4 "$R/switch.log" | while IFS= read -r l; do echo "SWLOG $l"; done`;
}

/** What is on the Go: player, screen, media/ with sidecars, held/, free space, video memory, the menu's settings, the village's switches (with `run`). Changes nothing. */
export function statusScript({ data, run = null }) {
  return `{
${head(data)}
${villageStatusLines(run)}
P=$(pgrep -x lkg-player 2>/dev/null | head -1)
if [ -n "$P" ]; then echo "PLAYER $P $(sha "/proc/$P/exe") $(ps -o etimes= -p "$P" | tr -d ' ')"; else echo "PLAYER none"; fi
echo "DPMS $(cat /sys/class/drm/card0-HDMI-A-1/dpms 2>/dev/null || echo unknown)"
echo "SCREENFILE $(cat /run/user/1000/lkg-screen 2>/dev/null || echo none)"
for f in "$M"/* "$M"/.*; do
  [ -f "$f" ] || continue; b=$(basename "$f")
  case "$b" in *.json) echo "SIDECAR $b $(head -c 200 "$f" | tr -d '\\n')"; echo "SIDESIZE $(size "$f") $b";; *) echo "MEDIA $(size "$f") $b";; esac
done
for f in "$H"/*; do
  [ -e "$f" ] || continue
  if [ -d "$f" ]; then echo "HELD-DIR $(du -sk "$f" | cut -f1) $(ls -A "$f" | wc -l | tr -d ' ') $(basename "$f")"; else echo "HELD-FILE $(size "$f") $(basename "$f")"; fi
done
echo "FREE_KB $(df -Pk "$D" | awk 'NR==2 {print $4}')"
echo "CMA_FREE_KB $(awk '/^CmaFree:/ {print $2}' /proc/meminfo 2>/dev/null)"
echo "MENU $(grep -E '^[a-z_]+=' /var/lib/lkg/config/menu/lkg-menu.conf 2>/dev/null | tr '\\n' ' ')"
echo "STATUS-OK"
}
`;
}

export function parseStatus(stdout) {
  const lines = String(stdout).split("\n");
  if (!lines.includes("STATUS-OK")) throw new Error(`the Go's status could not be read: ${String(stdout).slice(-300)}`);
  const s = { player: null, dpms: null, screenFile: null, media: [], held: [], freeBytes: null, cmaFreeKb: null, menu: null, sidecarBytes: new Map() };
  s.village = { day: new Map(), night: new Map(), switchScript: false, armed: [], plan: [], timers: [], lock: null, owed: null, log: [] };
  const sidecars = new Map();
  for (const l of lines) {
    let m;
    if ((m = /^VFILE (day|night) (\d+) (\S+)$/.exec(l))) s.village[m[1]].set(m[3], Number(m[2]));
    else if (l === "SWITCH-SH yes") s.village.switchScript = true;
    else if ((m = /^ARMED (\S+) (day|night) (.+)$/.exec(l))) s.village.armed.push({ unit: m[1], target: m[2], calendar: m[3] });
    else if ((m = /^PLAN (\d+) (day|night)$/.exec(l))) s.village.plan.push({ at: new Date(Number(m[1]) * 1000), target: m[2] });
    else if ((m = /^TIMER (\S+)$/.exec(l))) s.village.timers.push(m[1]);
    else if ((m = /^VLOCK (.*)$/.exec(l))) s.village.lock = m[1];
    else if ((m = /^OWED (.*)$/.exec(l))) s.village.owed = m[1];
    else if ((m = /^SWLOG (.*)$/.exec(l))) s.village.log.push(m[1]);
    else if ((m = /^PLAYER (\d+) ([0-9a-f]{64}) (\d+)$/.exec(l))) s.player = { pid: Number(m[1]), sha: m[2], build: playerName(m[2]), seconds: Number(m[3]) };
    else if ((m = /^DPMS (.*)$/.exec(l))) s.dpms = m[1];
    else if ((m = /^SCREENFILE (.*)$/.exec(l))) s.screenFile = m[1];
    else if ((m = /^MEDIA (\d+) (.+)$/.exec(l))) s.media.push({ name: m[2], bytes: Number(m[1]) });
    else if ((m = /^SIDESIZE (\d+) (\S+)$/.exec(l))) s.sidecarBytes.set(m[2], Number(m[1]));
    else if ((m = /^SIDECAR (\S+) ?(.*)$/.exec(l))) sidecars.set(m[1], m[2]);
    else if ((m = /^HELD-DIR (\d+) (\d+) (.+)$/.exec(l))) s.held.push({ name: m[3], dir: true, bytes: Number(m[1]) * 1024, entries: Number(m[2]) });
    else if ((m = /^HELD-FILE (\d+) (.+)$/.exec(l))) s.held.push({ name: m[2], dir: false, bytes: Number(m[1]) });
    else if ((m = /^FREE_KB (\d+)$/.exec(l))) s.freeBytes = Number(m[1]) * 1024;
    else if ((m = /^CMA_FREE_KB (\d+)$/.exec(l))) s.cmaFreeKb = Number(m[1]);
    else if ((m = /^MENU (.*)$/.exec(l))) s.menu = m[1].trim() || null;
  }
  for (const f of s.media) f.sidecar = sidecars.get(`${f.name}.json`) ?? null;
  s.orphanSidecars = [...sidecars.keys()].filter((k) => !s.media.some((f) => `${f.name}.json` === k));
  return s;
}

/**
 * Does media/ hold what the daily job last pushed (state/last-pushed.json)? The job's own check:
 * the cat show's 0[1-6]-* files, or a programme's two-digit files; clips and sidecars by name and
 * size (a file may also have one of its `alt` sizes: the village's other version). null if there is
 * no record.
 */
export function asPushed(s, record) {
  if (!record?.files?.length) return null;
  const re = record.kind === "programme" ? SHOW_FILE : CAT_FILE;
  const onGo = new Map();
  for (const f of s.media) if (re.test(f.name)) onGo.set(f.name, f.bytes);
  for (const [n, b] of s.sidecarBytes ?? []) if (re.test(n)) onGo.set(n, b);
  if (onGo.size !== record.files.length) return false;
  return record.files.every((f) => [f.bytes, ...(f.alt ?? [])].includes(onGo.get(f.name)));
}

/** One line on what the daily job last pushed. */
export function pushedWords(record) {
  if (record.kind === "programme") {
    const d = record.day ?? {};
    return `the programme of ${d.today} (hi ${d.hi} lo ${d.lo} ${d.wx}, rain ${d.rain} %; ${record.files.filter((f) => !f.name.endsWith(".json")).length} clips${record.leftOut?.length ? `; left out: ${record.leftOut.join("; ")}` : ""}), pushed ${record.pushedAt}`;
  }
  return `the cat show (hi ${record.hi} lo ${record.lo} ${record.wx}), pushed ${record.pushedAt}`;
}

/**
 * Which village version media/ holds, from the status: "day" or "night" (every one of its names
 * has that version's size), "both sizes" (the versions are the same size: cannot tell), "mixed",
 * "not in media/" (set aside, or the cat show), or null when held/village/ holds no versions.
 */
export function villageInMedia(s) {
  const v = s.village;
  if (!v?.day.size || !v.night.size) return null;
  const onGo = new Map(s.media.map((f) => [f.name, f.bytes]));
  for (const [n, b] of s.sidecarBytes ?? []) onGo.set(n, b);
  const names = [...v.day.keys()];
  if (!names.every((n) => onGo.has(n))) return "not in media/";
  const is = (ver) => names.every((n) => onGo.get(n) === v[ver].get(n));
  if (is("day") && is("night")) return "both sizes";
  if (is("day")) return "day";
  if (is("night")) return "night";
  return "mixed";
}

/** Lines on the village's switches for `status`: the version in, what was armed, what is pending, the last switch. */
export function villageLines(s) {
  const v = s.village;
  if (!v) return [];
  const inMedia = villageInMedia(s);
  if (inMedia === null && !v.switchScript && !v.armed.length && !v.timers.length) return [];
  const out = [];
  const clips = (m) => [...m.keys()].filter((n) => !n.endsWith(".json"));
  out.push(`village: ${inMedia === null ? "no versions in held/village/" : `${inMedia === "day" || inMedia === "night" ? `the ${inMedia} version in media/` : inMedia === "both sizes" ? "in media/ (its two versions have the same sizes: cannot tell which)" : inMedia}; held/village/: day ${clips(v.day).length} clips, night ${clips(v.night).length} clips`}`);
  const pending = new Set(v.timers);
  if (v.armed.length) out.push(`  armed by the 05:00 job: ${v.armed.map((a) => `${a.target} at ${a.calendar} (${pending.has(`${a.unit}.timer`) ? "pending" : "done or cancelled"})`).join(", ")}`);
  else out.push(`  armed: nothing${v.switchScript ? "" : " (no switch script: none since the Go started, or the cat show)"}`);
  const other = v.timers.filter((t) => !v.armed.some((a) => `${a.unit}.timer` === t));
  if (other.length) out.push(`  other pending switches: ${other.join(", ")}`);
  if (v.lock) out.push(`  the switch's lock is held: ${v.lock}`);
  if (v.owed) out.push(`  a menu restart is owed by an interrupted switch (${v.owed}): the next switch does it`);
  for (const l of v.log.slice(-2)) out.push(`  switch log: ${l}`);
  return out;
}

/**
 * Which clip plays and how many frames a second the player draws, for `seconds`, changing nothing:
 * the player's playlist and current index, the clip it has open, and the GPU's job interrupts (two
 * a drawn frame) and the video decoder's (one a decoded frame) from /proc/interrupts at each change
 * of clip (go-player/HANDOFF.md, "Playback measured on the Go").
 */
export function playingScript({ seconds }) {
  if (!(Number.isInteger(seconds) && seconds >= 1 && seconds <= 600)) throw new Error(`bad --seconds ${seconds} (1 to 600)`);
  return `{
set -u
trap '' HUP PIPE
P=$(pgrep -x lkg-player 2>/dev/null | head -1)
[ -n "$P" ] || { echo "NO-PLAYER"; exit 4; }
echo "PLAYER $P $(sha256sum /proc/$P/exe | cut -c1-64)"
PL=$(tr '\\0' '\\n' < /proc/$P/cmdline | sed -n '/^--playlist$/{n;p}')
i=0; while IFS= read -r line; do echo "ITEM $i \${line##*/}"; i=$((i + 1)); done < "$PL"
irq() { awk '/panfrost-job|video-codec/ { s = 0; for (i = 2; i <= NF && $i ~ /^[0-9]+$/; i++) s += $i; if ($NF ~ /panfrost-job/) g = s; else d = s } END { print g + 0, d + 0 }' /proc/interrupts; }
open_clip() { fd=$(find /proc/$P/fd -lname '*.mp4' 2>/dev/null | head -1); if [ -n "$fd" ]; then t=$(readlink "$fd"); echo "\${t##*/}"; else echo "-"; fi; }
end=$(( $(date +%s) + ${seconds} )); last=""
while [ "$(date +%s)" -lt "$end" ]; do
  kill -0 "$P" 2>/dev/null || { echo "ENDED $(date +%s%3N)"; break; }
  idx=$(cat "$PL.current" 2>/dev/null); f=$(open_clip)
  if [ "\${idx:--} $f" != "$last" ]; then echo "AT $(date +%s%3N) \${idx:--} $f $(irq)"; last="\${idx:--} $f"; fi
  sleep 0.1
done
echo "END $(date +%s%3N) $(irq)"
echo "PLAYING-OK"
}
`;
}

/** The playing script's answer: { player, items, segments: [{ index, file, seconds, drawn, decoded, whole }] }. */
export function parsePlaying(stdout) {
  const lines = String(stdout).split("\n");
  if (lines.includes("NO-PLAYER")) return { player: null, items: [], segments: [] };
  if (!lines.includes("PLAYING-OK")) throw new Error(`could not watch the player: ${String(stdout).slice(-300)}`);
  const out = { player: null, items: [], segments: [] };
  const marks = [];
  let end = null;
  for (const l of lines) {
    let m;
    if ((m = /^PLAYER (\d+) ([0-9a-f]{64})$/.exec(l))) out.player = { pid: Number(m[1]), sha: m[2], build: playerName(m[2]) };
    else if ((m = /^ITEM (\d+) (.+)$/.exec(l))) out.items.push({ index: Number(m[1]), name: m[2] });
    else if ((m = /^AT (\d+) (\S+) (\S+) (\d+) (\d+)$/.exec(l))) marks.push({ ms: Number(m[1]), index: m[2], file: m[3], gpu: Number(m[4]), dec: Number(m[5]) });
    else if ((m = /^END (\d+) (\d+) (\d+)$/.exec(l))) end = { ms: Number(m[1]), gpu: Number(m[2]), dec: Number(m[3]) };
    else if (/^ENDED /.test(l)) out.ended = true;
  }
  if (end) marks.push({ ...end, index: null, file: null });
  for (let i = 0; i + 1 < marks.length; i++) {
    const a = marks[i];
    const b = marks[i + 1];
    const s = (b.ms - a.ms) / 1000;
    const item = out.items.find((x) => String(x.index) === a.index)?.name.replace(/\.json$/, "");
    out.segments.push({ index: a.index, name: item ?? a.file, file: a.file, seconds: Math.round(s * 100) / 100, drawn: s > 0 ? Math.round(((b.gpu - a.gpu) / 2 / s) * 10) / 10 : null, decoded: s > 0 ? Math.round(((b.dec - a.dec) / s) * 10) / 10 : null, whole: i > 0 && i + 2 < marks.length });
  }
  return out;
}

// ---- putting files on the Go ----

/** Makes `stage` (a folder under held/), clears our leftover .part files there, checks the free space. */
export function stageScript({ data, stage, needBytes }) {
  checkStage(stage);
  const needKb = Math.ceil(needBytes / 1024);
  return `{
${head(data)}
S="$D/${stage}"
mkdir -p "$S" || fail "could not make ${stage}"
rm -f "$S"/.*.part
FREE_KB=$(df -Pk "$D" | awk 'NR==2 {print $4}')
echo "FREE_KB $FREE_KB"
case "$FREE_KB" in ''|*[!0-9]*) fail "could not read the free space";; esac
[ "$FREE_KB" -ge ${needKb} ] || { echo "NO-SPACE need ${needKb} KB, free $FREE_KB KB"; exit 4; }
echo "STAGE-OK"
}
`;
}

/** Where a file goes while it is copied: a hidden .part name in the stage folder. */
export function stagePart(data, stage, name) {
  return `${data}/${checkStage(stage)}/.${checkFileName(name)}.part`;
}

/**
 * Checks every staged .part file's md5 and names it (sidecars first). With `toMedia`, then moves them
 * into media/, sidecars first, right before one menu restart, and removes the empty stage folder;
 * refuses before changing anything if a name is already in media/ (or in the stage, without
 * `toMedia`). `clearLook`: media/00-look* is deleted first (a new look replaces the old). `inline`:
 * small files ([{ name, text }]) written here into their .part first, instead of a copy.
 * files: [{ name, md5 }]. `open`: after the restart, wait until the player has this pattern open.
 */
export function putScript({ data, stage, files, toMedia, restart, clearLook = false, inline = [], wait = 20, open = null, titles = null }) {
  checkStage(stage);
  if (!files.length) throw new Error("nothing to put");
  const names = files.map((f) => (toMedia ? checkMediaName(f.name) : checkFileName(f.name)));
  if (titles && !toMedia) throw new Error("titles are for files put into media/");
  for (const f of files) if (!MD5.test(f.md5)) throw new Error(`bad md5 for ${f.name}`);
  for (const i of inline) if (!names.includes(i.name)) throw new Error(`inline ${i.name} is not one of the files`);
  const where = toMedia ? "$M" : "$S";
  const lines = [];
  // a new look replaces the old one (clearLook), so only other names must be free
  lines.push(...names.filter((n) => !(clearLook && LOOK_FILE.test(n))).map((n) => `[ -e "${where}/${n}" ] && fail ${q(`${toMedia ? "media" : stage}/${n} is already there`)}`));
  lines.push(...inline.map((i) => `printf '%s' ${q(i.text)} > "$S/.${i.name}.part" || fail "could not write ${i.name}"`));
  lines.push("BAD=0");
  lines.push(`check() { got=$(md5of "$S/.$1.part" 2>/dev/null); if [ "$got" = "$2" ]; then echo "MD5-OK $1"; else echo "BAD-MD5 $1 got \${got:-nothing} want $2"; BAD=1; fi; }`);
  lines.push(...files.map((f) => `check ${q(f.name)} ${f.md5}`));
  lines.push(`[ "$BAD" = 0 ] || exit 6`);
  lines.push("# each sidecar before its clip");
  lines.push(...sidecarsFirst(names).map((n) => `mv "$S/.${n}.part" "$S/${n}" || fail "could not name ${n}"`));
  if (toMedia) {
    if (clearLook) lines.push(clearLookLines());
    lines.push(...sidecarsFirst(names).map((n) => `mv "$S/${n}" "$M/${n}" && echo "PUT ${n}" || fail "could not move ${n} into media"`));
    lines.push(`rmdir "$S" 2>/dev/null || true`);
    // Each file put gets its title, or loses an old one (a new look must not keep the last look's).
    const keys = names.filter((n) => !isSidecar(n)).map(titleKey);
    const set = {};
    for (const [k, t] of Object.entries(titles ?? {})) {
      if (!keys.includes(k)) throw new Error(`a title for ${k}, which is not put`);
      set[k] = checkTitle(t);
    }
    lines.push(namesLines("update", { set, unset: keys.filter((k) => !(k in set)) }));
    lines.push(restartLines({ restart, wait, open }));
  } else lines.push(`echo "STAGED ${stage}"`);
  return `{
${head(data)}
S="$D/${stage}"
${lines.join("\n")}
echo "PUT-OK"
}
`;
}

/** Takes a quick look off (the daily job's own clearing lines) and, if there was one, restarts and waits for the player. */
export function lookClearScript({ data, restart, wait = 20 }) {
  return `{
${head(data)}
[ -d "$M" ] || { echo "NO-MEDIA $M"; exit 3; }
${clearLookLines()}
${namesLines("update", {})}
[ -n "$FOUND" ] || { echo "NO-LOOK"; exit 0; }
${restartLines({ restart, wait })}
}
`;
}

export { LOOK_GLOB };

// ---- setting files aside and bringing them back ----

/**
 * Moves `names` out of media/ into held/aside-<label>/ (clips first, then sidecars: the reverse of
 * putting them on), right before one menu restart. Refuses before moving anything if the folder
 * exists or a name is missing; puts back what moved if a move fails.
 */
export function asideScript({ data, label, names, restart, wait = 20, run = null, lockWait = 120 }) {
  checkLabel(label);
  if (!names.length) throw new Error("nothing to set aside");
  names.forEach(checkMediaName);
  const order = [...names.filter((n) => !isSidecar(n)), ...names.filter(isSidecar)];
  return `{
${head(data)}
${switchLock(run, "aside", lockWait)}
A="$H/aside-${label}"
[ -e "$A" ] && fail "held/aside-${label} already exists"
${names.map((n) => `[ -f "$M/${n}" ] || fail ${q(`media/${n} is not there`)}`).join("\n")}
mkdir -p "$A" || fail "could not make held/aside-${label}"
MOVED=""
undo() { for f in $MOVED; do mv "$A/$f" "$M/$f"; done; rmdir "$A" 2>/dev/null; echo "UNDONE: media/ holds what it had"; }
for f in ${order.join(" ")}; do mv "$M/$f" "$A/$f" || { undo; fail "could not move $f"; }; MOVED="$MOVED $f"; echo "ASIDE $f"; done
${namesLines("aside", { keys: names.filter((n) => !isSidecar(n)).map(titleKey) }, '"$A"')}
${restartLines({ restart, wait })}
echo "ASIDE-OK"
}
`;
}

/**
 * With `run` (the daily job's village folder on the Go): waits for a village switch that is running
 * (up to `seconds`) and holds the switch's lock until the script ends, so a switch at sunrise or
 * sunset cannot move files while these scripts do. A switch that fires later finds what they left:
 * with the village set aside it changes nothing.
 */
function switchLock(run, who, seconds = 120) {
  if (!run) return "";
  if (!(Number.isInteger(seconds) && seconds >= 0 && seconds <= 900)) throw new Error(`bad lock wait ${seconds}`);
  return `${villageLockLines(run)}
lf_lock ${seconds} ${who} || fail "a village switch holds its lock (${run}/lock.d) after ${seconds} s; nothing was done"
trap 'lf_unlock' EXIT`;
}

/**
 * Brings held/aside-<label>/ back into media/ (sidecars first), right before one menu restart, and
 * removes the empty folder. Refuses before moving anything if a name is already in media/ (for
 * example the 05:00 job has pushed a new show since). With `run`: if the 05:00 job armed the
 * village's switches today, the village version for the time goes in before the restart (the files
 * set aside may hold the other one).
 */
export function backScript({ data, label, restart, wait = 20, run = null, lockWait = 120 }) {
  checkLabel(label);
  const village = run ? `[ -f "$R/switch.sh" ] && { LF_LOCK_HELD=1 bash "$R/switch.sh" now back --no-restart | sed 's/^/VILLAGE /'; }` : "";
  return `{
${head(data)}
${switchLock(run, "back", lockWait)}
A="$H/aside-${label}"
[ -d "$A" ] || fail "there is no held/aside-${label}"
N=0
for f in "$A"/*; do [ -f "$f" ] || continue; N=$((N + 1)); b=$(basename "$f"); [ -e "$M/$b" ] && fail "media/$b is already there (put that aside first)"; done
[ "$N" -gt 0 ] || fail "held/aside-${label} is empty"
for f in "$A"/*.json; do [ -f "$f" ] || continue; mv "$f" "$M/" && echo "BACK $(basename "$f")" || fail "could not move $(basename "$f")"; done
for f in "$A"/*; do [ -f "$f" ] || continue; mv "$f" "$M/" && echo "BACK $(basename "$f")" || fail "could not move $(basename "$f")"; done
${namesLines("back", {}, '"$A"')}
rm -f "$A/.names.json"
rmdir "$A" || fail "held/aside-${label} is not empty"
${village}
${restartLines({ restart, wait })}
echo "BACK-OK"
}
`;
}

/** Glob patterns (* and ?) against media/'s names; each clip's sidecar comes along. */
export function pickNames(mediaNames, patterns) {
  const toRe = (p) => new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`);
  const res = patterns.map(toRe);
  const picked = new Set(mediaNames.filter((n) => res.some((r) => r.test(n))));
  for (const n of [...picked]) if (!isSidecar(n) && mediaNames.includes(`${n}.json`)) picked.add(`${n}.json`);
  return mediaNames.filter((n) => picked.has(n));
}

// ---- the player (memory layer only: a restart of the Go brings back the installed build) ----

/**
 * Installs a player build into /home/lkg/bin for a try: from `src` (a file on the Go) or from the
 * copied hidden .lkg-player.new (checked against `md5`). Refuses a file that is missing a library.
 * Then one menu restart, and the running player's sha256 is compared with the file's.
 */
export function playerScript({ data, bin = "/home/lkg/bin", src = null, md5 = null, restart, wait = 20 }) {
  if (src !== null && !/^\/[A-Za-z0-9._/-]+$/.test(src)) throw new Error(`bad source ${src}`);
  if (md5 !== null && !MD5.test(md5)) throw new Error(`bad md5 ${md5}`);
  if (!/^\/[A-Za-z0-9._/-]+$/.test(bin)) throw new Error(`bad bin ${bin}`);
  return `{
${head(data)}
B=${q(bin)}; N="$B/.lkg-player.new"
${src ? `[ -f ${q(src)} ] || fail "no ${src}"\ncp ${q(src)} "$N" || fail "could not copy ${src}"` : `[ -f "$N" ] || fail "nothing copied to $N"`}
${md5 ? `[ "$(md5of "$N")" = ${md5} ] || { rm -f "$N"; fail "md5 of the copy is not ${md5}"; }` : ""}
WANT=$(sha "$N")
chmod 755 "$N" || fail "chmod"
MISSING=$(ldd "$N" 2>/dev/null | grep "not found")
[ -z "$MISSING" ] || { rm -f "$N"; fail "a library is missing: $MISSING"; }
mv "$N" "$B/lkg-player" || fail "could not put it in place"
echo "INSTALLED $WANT"
${restartLines({ restart, wait })}
if [ -n "$P" ]; then GOT=$(sha "/proc/$P/exe"); if [ "$GOT" = "$WANT" ]; then echo "RUNNING-AS-WANTED"; else echo "RUNNING-OTHER $GOT"; fi; fi
echo "PLAYER-OK"
}
`;
}

// ---- the frame check (needs the show stopped) ----

/** GStreamer's parser and hardware decoder for a clip's codec (ffprobe's name). */
export function decoderFor(codec) {
  if (codec === "hevc") return { parse: "h265parse", dec: "v4l2slh265dec" };
  if (codec === "h264") return { parse: "h264parse", dec: "v4l2slh264dec" };
  throw new Error(`no hardware decoder on the Go for ${codec}`);
}

/**
 * The frame-exact check: each clip in `dir` decoded by the Go's video chip (NV12, one md5 a frame,
 * GStreamer's checksumsink) against `<clip>.mac`, the Mac's ffmpeg decode, beside it. Refuses while
 * a player runs: a second decoder beside the show fails for lack of video memory (LESSONS.md).
 * Writes only `<clip>.go` beside each clip. clips: [{ name, codec }].
 */
export function framecheckScript({ data, dir, clips }) {
  checkStage(dir);
  const checks = clips.map((c) => {
    checkMediaName(c.name);
    const d = decoderFor(c.codec);
    return `check ${q(c.name)} ${d.parse} ${d.dec}`;
  });
  const decoders = [...new Set(clips.map((c) => decoderFor(c.codec).dec))];
  return `{
${head(data)}
F="$D/${dir}"
if pgrep -x lkg-player >/dev/null 2>&1; then echo "SHOW-PLAYING"; exit 7; fi
command -v gst-launch-1.0 >/dev/null 2>&1 || { echo "NO-GSTREAMER"; exit 8; }
${decoders.map((d) => `gst-inspect-1.0 ${d} >/dev/null 2>&1 || { echo "NO-DECODER ${d}"; exit 8; }`).join("\n")}
check() {
  t0=$(date +%s)
  gst-launch-1.0 -q filesrc location="$F/$1" ! qtdemux ! $2 ! $3 ! video/x-raw,format=NV12 ! checksumsink hash=0 sync=false | awk '{print $NF}' > "$F/$1.go"
  t1=$(date +%s)
  nm=$(wc -l < "$F/$1.mac" | tr -d ' '); ng=$(wc -l < "$F/$1.go" | tr -d ' ')
  if [ "$nm" -gt 0 ] && cmp -s "$F/$1.mac" "$F/$1.go"; then r=IDENTICAL; else r=DIFFER; fi
  echo "CHECK $1 $nm $ng $r $((t1 - t0))"
}
${checks.join("\n")}
echo "FRAMECHECK-DONE"
}
`;
}

export function parseFramecheck(stdout) {
  return String(stdout).split("\n").map((l) => /^CHECK (\S+) (\d+) (\d+) (IDENTICAL|DIFFER) (\d+)$/.exec(l)).filter(Boolean).map((m) => ({ name: m[1], macFrames: Number(m[2]), goFrames: Number(m[3]), result: m[4], seconds: Number(m[5]) }));
}

/** Removes a stage folder the tools made (its files and our .part leftovers), nothing else. */
export function unstageScript({ data, stage }) {
  checkStage(stage);
  return `{
${head(data)}
S="$D/${stage}"
[ -d "$S" ] || { echo "UNSTAGE-OK (not there)"; exit 0; }
rm -f "$S"/* "$S"/.*.part
rmdir "$S" || fail "${stage} is not empty"
echo "UNSTAGE-OK"
}
`;
}

/** Is a player running? (polled while the owner stops the show for the frame check) */
export const playerRunningScript = `{
P=$(pgrep -x lkg-player 2>/dev/null | head -1)
echo "PLAYER \${P:-none}"
}
`;

/** Just a menu restart, then wait for the player. */
export function restartScript({ data, restart, wait = 20 }) {
  return `{
${head(data)}
${restartLines({ restart, wait })}
}
`;
}

/** The answer after a restart: { restarted, ms, pid, sha, build, open: { ms, file } | null }. */
export function parseRestart(stdout) {
  const s = String(stdout);
  const up = /^PLAYER-UP (\d+) (\d+) ([0-9a-f]{64})$/m.exec(s);
  const open = /^OPEN (\d+) (\S+)$/m.exec(s);
  return {
    restarted: /^RESTART-OK$/m.test(s),
    ms: up ? Number(up[1]) : null,
    pid: up ? Number(up[2]) : null,
    sha: up?.[3] ?? null,
    build: up ? playerName(up[3]) : null,
    open: open ? { ms: Number(open[1]), file: open[2] } : null,
  };
}
