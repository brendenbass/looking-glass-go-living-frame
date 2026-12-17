// The modelled skier (or climber) bent through its joints' full range, beside today's coded figure in
// the same poses, by day and by night: the poses are the lively village's own (the village builder's
// skierRound.ts `standing` and `seated`, ported here), plus the arms raised.
//   node living-frame/figures/village-person-stills.mjs <skier|climber> <data module .ts> <out dir>
import { mkdirSync } from "node:fs";
import { writeSheet } from "../../snow-globe/tools/sheet-lib.mjs";
import { V, readModule, decode, shapes, lin, skierShade, villageShade, boneFrame, upFrame, place, boxShape, ballShape, draw, enlarge } from "./village-look.mjs";

const [who, modFile, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const UP = [0, 1, 0];

// skierRound.ts SKIER and livelyLayout.ts BODY (17 Dec)
const SKIER = { ankle: 0.04, shin: 0.13, thigh: 0.13, torso: 0.22, neck: 0.03, head: 0.055, upper: 0.11, fore: 0.1, shoulder: 0.1, hip: 0.045, skiGap: 0.05 };
const BODY = { thigh: 0.19, shin: 0.19, torso: 0.24, upper: 0.17, fore: 0.16, head: 0.1, neck: 0.035, shoulder: 0.085, hip: 0.05 };
const S = who === "skier" ? { ...SKIER, shY: SKIER.torso - 0.035 } : { ...BODY, ankle: 0.03, skiGap: 0.06, shY: BODY.torso };

function reach2(a, b, l1, l2, hint) {
  const d0 = V.sub(b, a);
  const dist = Math.min(Math.max(Math.hypot(...d0), Math.abs(l1 - l2) + 1e-4), l1 + l2 - 1e-4);
  const u = V.unit(d0);
  const x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const hh = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const v = V.unit(V.sub(hint, V.scale(u, V.dot(hint, u))));
  return V.add(V.add(a, V.scale(u, x)), V.scale(v, hh));
}
function turn(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return V.add(V.add(V.scale(v, c), V.scale(V.cross(k, v), s)), V.scale(k, V.dot(k, v) * (1 - c)));
}

/** skierRound.ts standing(): feet at F facing f, crouch c, lean, arms 0 down .. 1 out; `up` raises the hands over the head. */
function standing(F, f, c, lean, arms, up = 0) {
  const r = V.unit(V.cross(f, UP));
  const R = (v) => turn(v, f, lean);
  const hipH = S.thigh + S.shin + S.ankle - 0.06 * c;
  const hip = V.add(F, R(V.add(V.scale(UP, hipH), V.scale(f, -0.035 * c))));
  const bend = 0.08 + 0.26 * c;
  const torsoUp = R(V.unit(V.add(V.scale(UP, Math.cos(bend)), V.scale(f, Math.sin(bend)))));
  const neck = V.add(hip, V.scale(torsoUp, S.torso));
  const ankles = [0, 1].map((j) => V.add(V.add(F, V.scale(r, (j ? -1 : 1) * S.skiGap)), [0, S.ankle, 0]));
  const hips = [0, 1].map((j) => V.add(hip, V.scale(R(r), (j ? -1 : 1) * S.hip)));
  const knees = [0, 1].map((j) => reach2(hips[j], ankles[j], S.thigh, S.shin, V.add(f, V.scale(UP, 0.2))));
  const shoulders = [0, 1].map((j) => V.add(V.add(hip, V.scale(torsoUp, S.shY)), V.scale(R(r), (j ? -1 : 1) * S.shoulder)));
  const hands = [0, 1].map((j) => {
    const side = (j ? -1 : 1) * (0.035 + 0.12 * arms);
    const down = V.add(V.add(V.add(shoulders[j], V.scale(R(r), side)), V.scale(f, 0.05 + 0.08 * arms)), V.scale(UP, -0.19 + 0.09 * arms));
    const high = V.add(V.add(shoulders[j], V.scale(R(r), (j ? -1 : 1) * 0.06)), V.scale(UP, (S.upper + S.fore) * 0.95));
    return V.mix(down, high, up);
  });
  const elbows = [0, 1].map((j) => reach2(shoulders[j], hands[j], S.upper, S.fore, V.add(V.add(V.scale(UP, up ? 0 : -1), V.scale(R(r), (j ? -1 : 1) * (up ? 1 : 0.6))), V.scale(f, -0.4))));
  return { hip, torsoUp, face: f, hips, knees, ankles, shoulders, elbows, hands, skiDir: [f, f], skiUp: [UP, UP] };
}
/** skierRound.ts seated(): on a chair, thighs along the heading (knees at 90 degrees), shins hanging. */
function seated(g, h) {
  const r = V.unit(V.cross(h, UP));
  const hip = g;
  const torsoUp = V.unit(V.add(V.scale(UP, Math.cos(0.12)), V.scale(h, -Math.sin(0.12))));
  const hips = [0, 1].map((j) => V.add(hip, V.scale(r, (j ? -1 : 1) * S.hip)));
  const knees = hips.map((q) => V.add(q, V.scale(h, S.thigh)));
  const ankles = knees.map((q) => V.add(q, V.scale(UP, -S.shin)));
  const shoulders = [0, 1].map((j) => V.add(V.add(hip, V.scale(torsoUp, S.shY)), V.scale(r, (j ? -1 : 1) * S.shoulder)));
  const hands = [0, 1].map((j) => V.add(V.add(V.mix(hips[j], knees[j], 0.7), V.scale(UP, 0.05)), V.scale(r, (j ? -1 : 1) * 0.02)));
  const elbows = [0, 1].map((j) => reach2(shoulders[j], hands[j], S.upper, S.fore, V.add(V.scale(r, (j ? -1 : 1)), V.scale(h, -0.5))));
  const skiDir = [0, 1].map(() => V.unit(turn(h, r, -0.15)));
  return { hip, torsoUp, face: h, hips, knees, ankles, shoulders, elbows, hands, skiDir, skiUp: skiDir.map((d) => V.unit(V.cross(r, d))).map((v) => (v[1] < 0 ? V.scale(v, -1) : v)) };
}

/** A pose drawn with parts named as rig.ts (torso, head, upper, fore, thigh, shin) plus a boot or ski at the ankle; R/L parts if given. */
function pose(p, parts, shade) {
  const out = [];
  const put = (shape, fr) => out.push(...place(shape, fr, shade));
  const side = (name, j) => parts[name + (j ? "L" : "R")] ?? parts[name];
  put(parts.torso, upFrame(p.hip, p.torsoUp, p.face));
  const neck = V.add(p.hip, V.scale(p.torsoUp, S.torso));
  put(parts.head, upFrame(neck, p.torsoUp, p.face));
  for (const j of [0, 1]) {
    put(side("upper", j), boneFrame(p.shoulders[j], p.elbows[j], p.face));
    put(side("fore", j), boneFrame(p.elbows[j], V.add(p.elbows[j], V.scale(V.unit(V.sub(p.hands[j], p.elbows[j])), S.fore)), p.face));
    put(side("thigh", j), boneFrame(p.hips[j], p.knees[j], p.face));
    put(side("shin", j), boneFrame(p.knees[j], V.add(p.knees[j], V.scale(V.unit(V.sub(p.ankles[j], p.knees[j])), S.shin)), p.face));
    // the skier's boot rides its ski; the climber's boot has its toe at -z (lively.ts climber())
    const fr = who === "skier" ? upFrame(p.ankles[j], p.skiUp[j], p.skiDir[j]) : upFrame(p.ankles[j], UP, V.scale(p.face, -1));
    if (side("boot", j)) put(side("boot", j), fr);
    if (parts.ski) put(parts.ski, fr);
  }
  return out;
}

// today's coded skier (lively.ts skierParts, the first jacket) and its ski without its boot box
const jacket = lin("#ff3b30"), trousers = lin("#26304a"), skin = lin("#f0c8a0"), dark = lin("#2b2b33");
const coded = {
  torso: [...boxShape(-0.095, 0.095, 0.05, SKIER.torso + 0.005, -0.065, 0.065, jacket), ...boxShape(-0.085, 0.085, -0.035, 0.06, -0.055, 0.055, trousers)],
  head: ballShape([0, SKIER.neck + SKIER.head * 0.9, 0.005], SKIER.head, (lat) => (lat > 0.15 ? jacket : skin), 8, 6),
  upper: boxShape(-0.026, 0.026, 0, SKIER.upper, -0.026, 0.026, jacket),
  fore: [...boxShape(-0.023, 0.023, 0, SKIER.fore, -0.023, 0.023, jacket), ...boxShape(-0.025, 0.025, SKIER.fore - 0.02, SKIER.fore + 0.025, -0.025, 0.025, skin)],
  thigh: boxShape(-0.036, 0.036, 0, SKIER.thigh, -0.038, 0.038, trousers),
  shin: boxShape(-0.032, 0.032, 0, SKIER.shin, -0.034, 0.034, trousers),
  boot: boxShape(-0.037, 0.037, -SKIER.ankle + 0.015, 0.035, -0.06, 0.075, lin("#3a3d46")),
};
const ski = [...boxShape(-0.032, 0.032, -SKIER.ankle, -SKIER.ankle + 0.022, -0.25, 0.3, dark), ...boxShape(-0.032, 0.032, -SKIER.ankle + 0.005, -SKIER.ankle + 0.03, 0.3, 0.34, dark)];
if (who === "climber") {
  // lively.ts climberParts (BODY_BASE), one of TEAMS
  const B = BODY, cj = lin("#2fb6ff"), ct = lin("#56627f"), ch = lin("#ffd21f");
  Object.assign(coded, {
    torso: [...boxShape(-0.085, 0.085, 0, B.torso + 0.01, -0.06, 0.06, cj), ...boxShape(-0.072, 0.072, -0.06, 0.04, -0.058, 0.058, ct), ...boxShape(-0.07, 0.07, 0.045, 0.235, -0.15, -0.06, lin("#e8402a"))],
    head: ballShape([0, B.neck + B.head * 0.95, 0.01], B.head, (lat) => (lat > -0.25 ? ch : skin), 8, 6),
    upper: boxShape(-0.028, 0.028, 0, B.upper, -0.028, 0.028, cj),
    fore: [...boxShape(-0.025, 0.025, 0, B.fore, -0.025, 0.025, cj), ...boxShape(-0.03, 0.03, B.fore - 0.03, B.fore + 0.03, -0.03, 0.03, lin("#26262c"))],
    thigh: boxShape(-0.034, 0.034, 0, B.thigh, -0.034, 0.034, ct),
    shin: boxShape(-0.03, 0.03, 0, B.shin, -0.03, 0.03, ct),
    boot: boxShape(-0.036, 0.036, -0.03, 0.03, -0.055, 0.035, lin("#3b2a1f")),
  });
  delete coded.ski;
}
const model = shapes(decode(readModule(modFile)));
const modelled = { ...model, ...(who === "skier" ? { ski } : {}) };
if (who === "skier") coded.ski = ski;

const f = [0, 0, 1];
const POSES = [
  ["STANDING", () => standing([0, 0, 0], f, 0, 0, 0.1)],
  ["SKIING CROUCH", () => standing([0, 0, 0], f, 1, 0.3, 1)],
  ["SITTING", () => seated([0, 0.32, 0], f)],
  ["ARMS UP", () => standing([0, 0, 0], f, 0, 0, 0.2, 1)],
];
const lamp = { pos: [0.6, 1.2, 0.9], r0: 1.0, color: [1.0, 0.75, 0.45] };
const items = [];
for (const night of [false, true]) {
  const shade = who === "skier" ? skierShade(night, lamp) : villageShade(night);
  const bg = night ? [0.012, 0.014, 0.03] : [0.55, 0.58, 0.64];
  for (const [name, make] of POSES) for (const yaw of [0, 1.1]) {
    const p = make();
    for (const [label, parts] of [["TODAY", coded], ["MODEL", modelled]]) {
      const big = draw(pose(p, parts, shade), { w: 240, h: 300, ppc: 260, centre: [0, 0.42, 0], yaw, bg });
      items.push({ label: `${label} ${name}${yaw ? " TURNED" : ""}${night ? " NIGHT" : ""}`.slice(0, 40), ...big });
    }
  }
}
const sheet = `${outDir}/${who}-joints.png`;
console.log(sheet, writeSheet(items, 8, sheet));
// at its own size (about 50 pixels a cm in a view) and enlarged 3 times, standing and crouched, day and night
const small = [];
for (const night of [false, true]) {
  const shade = who === "skier" ? skierShade(night, lamp) : villageShade(night);
  const bg = night ? [0.012, 0.014, 0.03] : [0.55, 0.58, 0.64];
  for (const [name, make] of POSES.slice(0, 3)) for (const [label, parts] of [["TODAY", coded], ["MODEL", modelled]]) {
    const pic = draw(pose(make(), parts, shade), { w: 40, h: 50, ppc: 50, centre: [0, 0.42, 0], yaw: 0.35, bg });
    small.push({ label: `${label[0]} ${name.split(" ")[0]}${night ? " N" : ""}`, ...enlarge(pic, 3) });
  }
}
const own = `${outDir}/${who}-own-size-x3.png`;
console.log(own, writeSheet(small, 6, own));
