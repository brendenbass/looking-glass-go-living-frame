// Living Frame: the Dock app. Choose the camera and microphone, and see how startup is going.
//
// JavaScript for Automation, compiled into an applet by `./frame dock-app install`
// (kiosk/lib/dockapp.mjs writes the project folder in below, compiles it with osacompile, adds
// the icon and signs it ad hoc). It is a thin shell: every judgement comes from
// `./frame ready --json` (kiosk/lib/ready.mjs), and the words it shows are that command's own.
// Source choices and switches use ./frame source; stopping uses ./frame stop.
//
// For tests (never needed by the owner), environment variables:
//   LIVING_FRAME_CMD       the frame command to call instead of <project>/frame (a stub)
//   LIVING_FRAME_LOG       the log file instead of <project>/kiosk/logs/dock-app.log
//   LIVING_FRAME_DRY_RUN=1 write what would be shown to the log instead of showing it
//   LIVING_FRAME_DRY_RUN_BUTTON  the button a dry run "presses" (else every dialog gives up)
//   LIVING_FRAME_GIVE_UP_S, LIVING_FRAME_POLL_S, LIVING_FRAME_MAX_WAIT_S  timings (20, 1, 120)
//   LIVING_FRAME_NO_NOTIFY=1 leave the notification out

const PROJECT_DIR = "__LIVING_FRAME_PROJECT__"; // written in when the app is built
const SAFE_PATH = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"; // a Dock app gets no terminal PATH
const TITLE = "Living Frame";
const STOP_BUTTON = "Stop the Frame";
const LAPTOP = { id: "laptop", label: "MacBook camera and microphone", start: "Start with Laptop", swap: "Switch to Laptop" };
const AQARA = { id: "aqara", label: "Aqara G100", start: "Start with Aqara", swap: "Switch to Aqara" };

const app = Application.currentApplication();
app.includeStandardAdditions = true;

function env(name) {
  try {
    return String(app.systemAttribute(name) || "");
  } catch (e) {
    return "";
  }
}

function seconds(name, dflt, min) {
  const raw = env(name);
  const v = Number(raw);
  return raw !== "" && isFinite(v) && v >= min ? v : dflt;
}

const CFG = {
  frame: env("LIVING_FRAME_CMD") || PROJECT_DIR + "/frame",
  log: env("LIVING_FRAME_LOG") || PROJECT_DIR + "/kiosk/logs/dock-app.log",
  dryRun: env("LIVING_FRAME_DRY_RUN") === "1",
  dryRunButton: env("LIVING_FRAME_DRY_RUN_BUTTON"),
  giveUpS: seconds("LIVING_FRAME_GIVE_UP_S", 20, 1),
  pollS: seconds("LIVING_FRAME_POLL_S", 1, 0.05),
  maxWaitS: seconds("LIVING_FRAME_MAX_WAIT_S", 120, 0),
  notify: env("LIVING_FRAME_NO_NOTIFY") !== "1",
};

let clickedAt = Date.now();
let logOk = null;

/** Single quotes for the shell. */
function q(s) {
  return "'" + String(s).replace(/'/g, "'\\''") + "'";
}

function sh(cmd) {
  return app.doShellScript(cmd, { alteringLineEndings: false });
}

function pad(n) {
  return String(n).padStart(2, "0");
}

function stamp() {
  const d = new Date();
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
}

function elapsed() {
  return ((Date.now() - clickedAt) / 1000).toFixed(1) + " s";
}

function oneLine(text) {
  return String(text).replace(/\s*\n+\s*/g, " / ");
}

/** The log takes verdicts and headlines only. Its folder is made only inside an existing kiosk folder. */
function logLine(text) {
  try {
    if (logOk === null) {
      const dir = CFG.log.replace(/\/[^/]*$/, "");
      const parent = dir.replace(/\/[^/]*$/, "");
      logOk = sh("if [ -d " + q(dir) + " ] || { [ -d " + q(parent) + " ] && mkdir " + q(dir) + "; }; then echo yes; else echo no; fi").trim() === "yes";
    }
    if (logOk) sh("printf '%s\\n' " + q(text) + " >> " + q(CFG.log));
  } catch (e) {
    // a log that cannot be written never stops the app
  }
}

function logTarget() {
  return logOk ? CFG.log : "/dev/null";
}

/** Runs ./frame with the given arguments; its output goes to the log. Returns the exit code. */
function runFrame(args) {
  const out = sh("PATH=" + q(SAFE_PATH) + " " + q(CFG.frame) + " " + args + " >> " + q(logTarget()) + " 2>&1; echo $?");
  const code = Number(String(out).trim().split(/\s+/).pop());
  logLine("  " + elapsed() + " ./frame " + args + " ended with exit code " + code);
  return code;
}

/** One answer from ./frame ready --json, or null when it cannot be read. */
function readyNow() {
  let out = "";
  try {
    out = sh("PATH=" + q(SAFE_PATH) + " " + q(CFG.frame) + " ready --json 2>> " + q(logTarget()) + "; true");
    const r = JSON.parse(out);
    if (r && typeof r.verdict === "string" && typeof r.headline === "string") return r;
  } catch (e) {
    // falls through
  }
  logLine("  " + elapsed() + " could not read ./frame ready --json");
  return null;
}

function sourceNow() {
  try {
    const out = sh("PATH=" + q(SAFE_PATH) + " " + q(CFG.frame) + " source --json 2>> " + q(logTarget()));
    const source = JSON.parse(out);
    if (source && typeof source.running === "boolean") return source;
  } catch (e) {
    // Treat an unreadable source as unknown.
  }
  logLine("  " + elapsed() + " could not read ./frame source --json");
  return null;
}

function setSource(source) {
  const args = "source " + q(source.id);
  const out = sh("PATH=" + q(SAFE_PATH) + " " + q(CFG.frame) + " " + args + " 2>&1; printf '\\n%s\\n' \"$?\"");
  const lines = String(out).trim().split("\n");
  const code = Number(lines.pop());
  const detail = lines.join("\n").trim();
  if (detail) logLine("  " + oneLine(detail));
  logLine("  " + elapsed() + " ./frame source " + source.id + " ended with exit code " + code);
  return { code, detail };
}

function message(r) {
  return r.detail ? r.headline + "\n\n" + r.detail : r.headline;
}

/** The one progress line. */
function progress(line, canDismiss) {
  logLine("  " + elapsed() + (CFG.dryRun ? " DRY RUN progress: " : " progress: ") + line);
  if (CFG.dryRun) return;
  try {
    Progress.totalUnitCount = -1;
    Progress.completedUnitCount = 0;
    Progress.description = line;
    Progress.additionalDescription = canDismiss ? "To switch while startup continues, dismiss this window and reopen Living Frame." : "";
  } catch (e) {
    logLine("  the progress window could not be shown: " + e.message);
  }
}

/**
 * A dialog that never needs a click: it gives up by itself (20 s), so nothing is left on top of
 * the cat when the lid shuts and the Go becomes the only screen. Returns the button pressed, or "".
 */
function dialog(text, buttons, opts) {
  const options = opts || {};
  const dflt = options.defaultButton || buttons[buttons.length - 1];
  if (CFG.dryRun) {
    const pressed = buttons.indexOf(CFG.dryRunButton) >= 0 ? CFG.dryRunButton : "";
    logLine("  " + elapsed() + " DRY RUN dialog: " + oneLine(text) + " [buttons: " + buttons.join(", ") + "; default " + dflt + "; gives up after " + CFG.giveUpS + " s] -> " + (pressed ? "pressed " + pressed : "gave up"));
    return pressed;
  }
  try {
    app.activate();
  } catch (e) {
    // shown anyway
  }
  const dialogOptions = {
    withTitle: TITLE,
    buttons: buttons,
    defaultButton: dflt,
    givingUpAfter: CFG.giveUpS,
    withIcon: options.caution ? "caution" : "note",
  };
  if (options.cancelButton) dialogOptions.cancelButton = options.cancelButton;
  const res = app.displayDialog(text, dialogOptions);
  const pressed = res.gaveUp ? "" : res.buttonReturned;
  logLine("  " + elapsed() + " dialog: " + oneLine(text) + " -> " + (pressed ? "pressed " + pressed : "gave up after " + CFG.giveUpS + " s"));
  return pressed;
}

/** One notification with a sound, at the moment the lid can be closed. */
function notify(text) {
  if (CFG.dryRun) {
    logLine("  " + elapsed() + " DRY RUN notification: " + text + " (with a sound)");
    return;
  }
  if (!CFG.notify) {
    logLine("  " + elapsed() + " notification left out (LIVING_FRAME_NO_NOTIFY): " + text);
    return;
  }
  try {
    app.displayNotification(text, { withTitle: TITLE, soundName: "Glass" });
    logLine("  " + elapsed() + " notification: " + text);
  } catch (e) {
    logLine("  " + elapsed() + " the notification could not be posted: " + e.message);
  }
}

const CANNOT_READ = "Living Frame could not read how the frame is doing.\n\nIn Terminal, ./frame status shows it. Details are in kiosk/logs/dock-app.log.";

/** Poll until both sources have been checked, the frame stops, or the wait runs out. */
function waitAndTell(source) {
  const began = Date.now();
  let r = null;
  let shown = null;
  for (;;) {
    r = readyNow();
    if (!r) break;
    if (r.headline !== shown) {
      progress(r.headline, true);
      shown = r.headline;
    }
    if (r.verdict === "ready" || r.verdict === "ready_without_camera" || r.verdict === "stopped") break;
    if ((Date.now() - began) / 1000 >= CFG.maxWaitS) break;
    delay(CFG.pollS);
  }
  logLine("  " + elapsed() + " verdict: " + (r ? r.verdict : "unknown"));
  if (!r) return dialog(CANNOT_READ, ["OK"], { caution: true });
  const label = r.sourceLabel || source.label;
  const content = label + "\n\n" + message(r);
  if (r.verdict === "ready" || r.verdict === "ready_without_camera") {
    if (r.canCloseLid && !r.requiresOpenLid) notify(r.headline);
    return dialog(content, ["OK"], { caution: r.verdict === "ready_without_camera" && r.requiresOpenLid });
  }
  if (r.verdict === "stopped") {
    return dialog("The frame stopped again while it was starting.\n\nLook at kiosk/logs/frame.log, or run ./frame doctor in Terminal.", ["OK"], { caution: true });
  }
  if (r.verdict === "blocked") return dialog(content, ["OK"], { caution: true });
  return dialog(label + "\n\nThe frame is still starting. Keep the lid open.\n\n" + r.headline + "\n\nClick the icon again in a minute to see how it is doing.", ["OK"], { caution: true });
}

function changeSource(source, switching) {
  progress((switching ? "Switching to " : "Starting with ") + source.label + "…");
  const { code, detail } = setSource(source);
  if (code !== 0) {
    const fallback = "Look at kiosk/logs/dock-app.log, or run ./frame doctor in Terminal.";
    const headline = switching ? "The frame could not switch to " : "The frame could not start with ";
    return dialog(headline + source.label + ".\n\n" + (detail || fallback), ["OK"], { caution: true });
  }
  return waitAndTell(source);
}

function alreadyRunning(r, source) {
  const label = source?.activeLabel || r.sourceLabel || "Source unknown";
  const target = source?.canSwitch ? (source.active === "laptop" ? AQARA : LAPTOP) : null;
  const buttons = target ? [target.swap, STOP_BUTTON, "OK"] : [STOP_BUTTON, "OK"];
  let text = "The frame is already running.\n\nCamera and microphone: " + label + "\n\n" + message(r);
  if (target) text += "\n\nSwitching sources briefly restarts the frame.";
  else text += "\n\nTo choose a source, stop the frame and click the icon again.";
  const pressed = dialog(text, buttons, { defaultButton: "OK", caution: r.verdict === "blocked" });
  if (target && pressed === target.swap) return changeSource(target, true);
  if (pressed !== STOP_BUTTON) return;
  progress("Stopping the frame…");
  runFrame("stop");
  const after = readyNow();
  if (after && !after.running) dialog("The frame has stopped.", ["OK"], {});
  else dialog("The frame did not stop.\n\nIn Terminal, ./frame stop tries again (it can take up to half a minute).", ["OK"], { caution: true });
}

function main() {
  logLine("=== " + stamp() + " Living Frame was clicked" + (CFG.dryRun ? " (dry run)" : "") + "; frame command: " + CFG.frame);
  let found = false;
  try {
    found = sh("[ -x " + q(CFG.frame) + " ] && echo yes || echo no").trim() === "yes";
  } catch (e) {
    found = false;
  }
  if (!found) {
    dialog("Living Frame cannot find the frame launcher at " + CFG.frame + ".\n\nIf the project folder was moved or renamed, build this app again from its new place: in Terminal, in that folder, run ./frame dock-app install.", ["OK"], { caution: true });
    return;
  }
  const first = readyNow();
  if (!first) {
    dialog(CANNOT_READ, ["OK"], { caution: true });
    return;
  }
  logLine("  " + elapsed() + " the frame is " + (first.running ? "running (" + first.verdict + "): " + first.headline : "not running"));
  const source = sourceNow();
  if (source?.running ?? first.running) {
    return alreadyRunning(first.running ? first : (readyNow() || first), source);
  }
  if (!source) return dialog(CANNOT_READ, ["OK"], { caution: true });
  const pressed = dialog(
    "Choose the camera and microphone for Living Frame. Select Laptop for the MacBook’s built-in camera and microphone and keep its lid open.",
    ["Cancel", LAPTOP.start, AQARA.start],
    { defaultButton: source.saved === "laptop" ? LAPTOP.start : AQARA.start, cancelButton: "Cancel" },
  );
  if (pressed === LAPTOP.start) return changeSource(LAPTOP, false);
  if (pressed === AQARA.start) return changeSource(AQARA, false);
}

function run() {
  clickedAt = Date.now();
  try {
    main();
  } catch (e) {
    if (e && e.errorNumber === -128) {
      logLine("  " + elapsed() + " Living Frame was dismissed.");
    } else {
      logLine("  " + elapsed() + " unexpected error: " + String((e && e.message) || e));
      try {
        dialog("Living Frame ran into a problem: " + String((e && e.message) || e) + "\n\nThe frame itself is left as it is. Details are in kiosk/logs/dock-app.log.", ["OK"], { caution: true });
      } catch (e2) {
        // nothing more to do
      }
    }
  }
  logLine("=== " + stamp() + " done");
}
