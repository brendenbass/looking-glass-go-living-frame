#!/usr/bin/env node
/**
 * Fetches YOUR Looking Glass Go's calibration and saves it where the page and the film tools look
 * for it (living-frame/src/calibration/saved-calibration.json, which git ignores). Every unit is
 * different: with another unit's numbers the picture has no depth.
 *
 *   node tools/get-calibration.mjs                      from a Go running OpenGlass, over SSH
 *   node tools/get-calibration.mjs --from <visual.json>  from a file (LKG_calibration/visual.json on
 *                                                        the Go's USB drive)
 * GO_HOST (lkg@lkg.local) and GO_KEY (~/.ssh/living_frame_go) name another Go or key.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "living-frame", "src", "calibration", "saved-calibration.json");
const NUMBERS = ["pitch", "slope", "center", "viewCone", "invView", "verticalAngle", "DPI", "screenW", "screenH", "flipImageX", "flipImageY", "flipSubp"];

/** Checks a visual.json and returns it as the page wants it; throws with what is missing. */
export function toSaved(text, source) {
  let cal;
  try {
    cal = JSON.parse(text);
  } catch {
    throw new Error("the calibration is not JSON");
  }
  const bad = NUMBERS.filter((k) => !Number.isFinite(cal?.[k]?.value));
  if (bad.length) throw new Error(`the calibration has no usable ${bad.join(", ")}`);
  if (typeof cal.serial !== "string" || !cal.serial) throw new Error("the calibration has no serial");
  if (cal.screenW.value !== 1440 || cal.screenH.value !== 2560) throw new Error(`this is a ${cal.screenW.value} x ${cal.screenH.value} display; the scenes are made for the Go (1440 x 2560)`);
  return { source, calibration: cal };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--from");
  try {
    let text, source;
    if (i >= 0) {
      const file = process.argv[i + 1];
      if (!file || !existsSync(file)) throw new Error("--from needs the path of a visual.json");
      [text, source] = [readFileSync(file, "utf8"), "a visual.json file"];
    } else {
      const host = process.env.GO_HOST ?? "lkg@lkg.local";
      const key = process.env.GO_KEY ?? join(homedir(), ".ssh", "living_frame_go");
      text = execFileSync("/usr/bin/ssh", ["-i", key, "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", host, "cat /run/lkg/visual.json"], { encoding: "utf8" });
      source = "the Go's /run/lkg/visual.json";
    }
    writeFileSync(OUT, `${JSON.stringify(toSaved(text, source), null, 2)}\n`);
    console.log("Saved your Go's calibration. git ignores the file: it stays on this computer.");
  } catch (err) {
    console.error(`No calibration saved: ${err.message.split("\n")[0]}`);
    process.exit(1);
  }
}
