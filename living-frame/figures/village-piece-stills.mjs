// The village's still pieces from Meshy beside today's, by day and by night, at a view's own size and
// enlarged 3 times. Today's: cropped from the lively village's view 33 (the village builder's
// worktree, loops/out/snow-globe/mountain-lively/stills/{day,night}/*-f0-v33.png) where each piece
// stands (HANDOFF-lively.md, "Where the models go"). The model: drawn here at the same pixels a cm,
// lit as lively.ts lights the village (shadeFor), its windows' panes drawn at their anchors (dark by
// day, lit by night, as snowGlobe.ts draws today's), the lamp's panes lit by night.
//   node living-frame/figures/village-piece-stills.mjs <today's stills dir> <out dir>
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { writeSheet, FFMPEG } from "../../snow-globe/tools/sheet-lib.mjs";
import { V, readModule, decode, shapes, lin, villageShade, place, IDENTITY, draw, enlarge } from "./village-look.mjs";

const [todayDir, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const MOD = new URL("../src/scene/village/", import.meta.url).pathname;
// world place (base on the snow), the height it is drawn at (pines and lamps are made at height 1)
const PIECES = [
  { id: "houseRed", file: "houseRedMeshy", at: [-2.45, 0.33, -1.35], k: 1 },
  { id: "houseOchre", file: "houseOchreMeshy", at: [-0.85, 0.25, -1.24], k: 1 },
  { id: "houseBlue", file: "houseBlueMeshy", at: [-2.55, 1.48, -2.74], k: 1 },
  { id: "church", file: "churchMeshy", at: [-1.05, 0.85, -2.37], k: 1 },
  { id: "pineSlim", file: "pineSlimMeshy", at: [-3.0, 3.15, -3.81], k: 1.9 },
  { id: "pineBroad", file: "pineBroadMeshy", at: [-1.15, 6.91, -5.41], k: 1.9 },
  { id: "lamp", file: "lampMeshy", at: [0.05, 0.17, -0.92], k: 1.05 },
  { id: "liftStation", file: "liftStationMeshy", at: [2.55, 0.31, -1.13], k: 1 },
];
const EYE = [0, 13.243 / 2, 54], PPC = 372 / 7.449;
/** A world point to view 33's pixels (about the middle view). */
function toView(p) {
  const f = EYE[2] / (EYE[2] - p[2]);
  return [(p[0] * f + 7.449 / 2) * PPC, (13.243 - (EYE[1] + (p[1] - EYE[1]) * f)) * PPC, f];
}
function crop(png, x, y, w, h) {
  const rgb = execFileSync(FFMPEG, ["-v", "error", "-i", png, "-vf", `crop=${w}:${h}:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 26 });
  return { rgb, w, h };
}
/** villageModels.ts windowOutline: a rectangle, or a pointed arch (two arcs of radius w meeting at the top). */
function outline(w, h, shape, segs = 5) {
  const hw = w / 2, hh = h / 2;
  if (shape !== "arch") return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  const rise = Math.min(h * 0.6, (Math.sqrt(3) / 2) * w), spring = hh - rise, k = rise / ((Math.sqrt(3) / 2) * w);
  const out = [[-hw, -hh], [hw, -hh], [hw, spring]];
  for (let i = 1; i <= segs; i++) { const a = (i / segs) * (Math.PI / 3); out.push([-hw + w * Math.cos(a), spring + w * Math.sin(a) * k]); }
  for (let i = 1; i <= segs; i++) { const a = Math.PI * (2 / 3) + (i / segs) * (Math.PI / 3); out.push([hw + w * Math.cos(a), spring + w * Math.sin(a) * k]); }
  return out;
}
/** A window's pane (a fan), 0.012 out from the wall; a glow inside an opening drawn as a lit disc facing out. */
const pane = (c, n, w, h, shape, albedo, emissive) => {
  const r = V.unit(V.cross([0, 1, 0], n));
  const off = shape === "glow" ? 0 : 0.012;
  const at = ([x, y]) => V.add(V.add(V.add(c, V.scale(n, off)), V.scale(r, x)), [0, y, 0]);
  const col = emissive ?? albedo;
  const pts = (shape === "glow" ? outline(w * 0.8, h * 0.8, "arch") : outline(w, h, shape)).map(at);
  const mid = at([0, 0]);
  return pts.map((p, i) => ({ p: [mid, p, pts[(i + 1) % pts.length]], c: [col, col, col] }));
};

const rows = [];
for (const pc of PIECES) {
  const data = readModule(`${MOD}${pc.file}.ts`);
  const m = decode(data);
  const parts = shapes(m);
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const q of m.pos) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k] * pc.k); hi[k] = Math.max(hi[k], q[k] * pc.k); }
  const mid = [pc.at[0], pc.at[1] + (hi[1] - lo[1]) / 2, pc.at[2]];
  const [cx, cy, f] = toView(mid);
  const w = Math.ceil(((hi[0] - lo[0]) * f * PPC + 16) / 2) * 2, h = Math.ceil(((hi[1] - lo[1]) * f * PPC + 16) / 2) * 2;
  const x0 = Math.max(0, Math.round(cx - w / 2)), y0 = Math.max(0, Math.round(cy - h / 2));
  const items = [];
  for (const night of [false, true]) {
    const today = crop(`${todayDir}/${night ? "night" : "day"}/${night ? "night" : "day"}-f0-v33.png`, x0, y0, w, h);
    const bg = [0, 1, 2].map((ch) => { const v = today.rgb[ch] / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    const shade = villageShade(night);
    const sc = (shape) => shape.map((t) => ({ ...t, p: t.p.map((q) => V.scale(q, pc.k)) }));
    const tris = [];
    for (const [name, shape] of Object.entries(parts)) {
      if (night && name === "pane") {
        tris.push(...sc(shape).map((t) => ({ p: t.p, c: [lin("#ffb862"), lin("#ffb862"), lin("#ffb862")] })));
        continue;
      }
      tris.push(...place(sc(shape), IDENTITY, shade));
    }
    for (let k = 0; data.anchors?.[`win${k}`]; k++) {
      const s = data.anchors[`win${k}s`];
      const shape = ["square", "arch", "glow"][s[2]] ?? "square";
      if (shape === "glow" && !night) continue;
      tris.push(...pane(data.anchors[`win${k}`], data.anchors[`win${k}n`], s[0], s[1], shape, lin("#22303d"), night ? [1.0, 0.6, 0.26] : null));
    }
    const pitch = Math.atan2(EYE[1] - mid[1], EYE[2] - mid[2]);
    const model = draw(tris, { w, h, ppc: PPC * f, centre: [0, (hi[1] - lo[1]) / 2, 0], pitch, bg });
    items.push({ label: `TODAY${night ? " N" : ""}`, ...enlarge(today, 3) }, { label: `MODEL${night ? " N" : ""}`, ...enlarge(model, 3) });
  }
  const file = `${outDir}/piece-${pc.id}.png`;
  writeSheet(items, 4, file);
  rows.push(file);
  console.log(pc.id, { w, h, f: f.toFixed(3) });
}
// one sheet: the pieces one under another
execFileSync(FFMPEG, ["-v", "error", "-y", ...rows.flatMap((r) => ["-i", r]), "-filter_complex", `${rows.map((_, i) => `[${i}]pad=1600:ih:0:0:color=0x181818[p${i}]`).join(";")};${rows.map((_, i) => `[p${i}]`).join("")}vstack=${rows.length}`, `${outDir}/pieces-today-and-model.png`]);
console.log(`${outDir}/pieces-today-and-model.png`);
