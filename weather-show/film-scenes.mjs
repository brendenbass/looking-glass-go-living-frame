#!/usr/bin/env node
/**
 * Films the scenes the daily show takes ready-made: the village by night and by day, and the
 * nativity. Once per Go, and again after a change to a scene. The holograms (temperatures, rain,
 * countdown) are filmed by the daily job itself.
 *
 *   node weather-show/film-scenes.mjs                 films what is missing
 *   node weather-show/film-scenes.mjs --again          films all of them again
 *   node weather-show/film-scenes.mjs --only nativity   one: village-night, village-day or nativity
 *   node weather-show/film-scenes.mjs --list            says what is there and films nothing
 * Keep the Mac on mains power. Fetch your calibration first: node tools/get-calibration.mjs
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const village = (time) => ({ name: `mountain-${time}`, out: `loops/out/snow-globe/mountain-lively-view/${time}`, page: `scene=globe&framing=mountain&slope=near&time=${time}&lively=1`, arrive: 10.5, leave: 9.5 });
/** The clips' folders are the ones weather-show/programme.json names. */
export const SCENES = {
  "village-night": village("night"),
  "village-day": village("day"),
  nativity: { name: "nativity", out: "loops/out/nativity/close-view", scene: "nativity", page: "scene=nativity&nativityDepth=full", arrive: 8, leave: 7 },
};
export const clipsOf = (s) => ["01-%-arrive", "02-%-stay", "03-%-leave"].map((n) => `${n.replace("%", s.name)}.mp4`);
export function filmArgs(s) {
  return ["snow-globe/tools/film-view.mjs", ...(s.scene ? ["--scene", s.scene] : []), "--name", s.name, "--page", s.page, "--arrive", String(s.arrive), "--loop", "16", "--leave", String(s.leave), "--repeat", "4", "--out", s.out];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
  if (only && !SCENES[only]) {
    console.error(`--only takes ${Object.keys(SCENES).join(", ")}`);
    process.exit(2);
  }
  for (const [id, s] of Object.entries(SCENES)) {
    if (only && id !== only) continue;
    const there = clipsOf(s).every((c) => existsSync(join(ROOT, s.out, c)) && existsSync(join(ROOT, s.out, `${c}.json`)));
    if (args.includes("--list") || (there && !args.includes("--again"))) {
      console.log(`${id}: ${there ? "filmed" : "not filmed yet"} (${s.out})`);
      continue;
    }
    console.log(`${id}: filming into ${s.out}`);
    const r = spawnSync(process.execPath, filmArgs(s), { cwd: ROOT, stdio: "inherit" });
    if (r.status !== 0) {
      console.error(`${id}: not filmed (see above)`);
      process.exit(r.status ?? 1);
    }
  }
}
