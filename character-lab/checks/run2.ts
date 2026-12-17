/**
 * The contract 2 checks, kept exactly as they were before contract 3 (only the helpers moved to
 * `common.ts` and the contract 2 constants to `src/contract2.ts`), so a contract 2 entry
 * (`entry-a`, `entry-b`) gets the same report as before. Used when an entry module does not
 * declare `contractVersion = 3`.
 */
import { Object3D, Quaternion, Skeleton, Vector3, type Bone, type BufferGeometry, type Material, type PointLight, type SkinnedMesh, type Texture } from "three";
import { ACTIONS, LIGHT_CAPS, MOODS, type Action, type CharacterFactory } from "../src/api";
import { CONTRACT2_ACTIONS, HOVER_BAND_CM, REQUIRED_BONES_V2 as REQUIRED_BONES, RULES_V2, WINDOW_CM_V2 as WINDOW_CM } from "../src/contract2";
import { characterStats, collectResources, describeMaterials, listLights, listRenderables } from "../src/inspect";
import { createRandom } from "../src/random";
import {
  attributesFinite,
  bodyOf,
  boneByName,
  build,
  chainLength,
  Driver,
  f2,
  isDescendant,
  pct,
  resourceCounters,
  resourcesOverlap,
  restMatrices,
  restPosition,
  Results,
  type Built,
} from "./common";
import { angleBetween, MotionTracker, maxAbsDiff, readLocal, snapshotMatrices } from "./metrics";
import type { CharacterReport } from "./report";
import { describeEvent, FUZZ_DURATION_S, FUZZ_SEED, makeFuzzSequence, type FuzzEvent } from "./sequence";
import { SkinSampler } from "./skin";

const R = RULES_V2;
const H = 7;
const DEG = Math.PI / 180;
const FLOOR_TOL = R.floorTolerance * H;

const MOTION_IDS = [
  "motion.continuity", "motion.translation", "motion.scale", "motion.finite", "motion.root", "motion.floor",
  "motion.idleAlive", "motion.idleHover", "robust.dropped", "robust.zeroDt", "robust.longRun", "robust.determinism", "robust.dispose",
];

/** All checks for the cat of one entry. */
export function checkCat2(factory: CharacterFactory): CharacterReport {
  const res = new Results();
  const records: Record<string, number | string> = {};
  const report = (): CharacterReport => ({ provided: true, checks: res.checks, records });

  // ── Factory and interface ────────────────────────────────────────────────────────────
  let built: Built;
  try {
    built = build(factory);
  } catch (error) {
    res.add("char.create", "cat", "factory + interface", "fail", `factory threw: ${String(error)}`);
    return report();
  }
  const inst = built.instance;
  const problems: string[] = [];
  if (!inst || typeof inst !== "object") problems.push("factory returned nothing");
  else {
    if (!(inst.root instanceof Object3D)) problems.push("root is not an Object3D");
    if (!(inst.skeleton instanceof Skeleton)) problems.push("skeleton is not a Skeleton");
    for (const fn of ["update", "setLookTarget", "play", "setMood", "currentAction", "dispose"] as const) {
      if (typeof (inst as unknown as Record<string, unknown>)[fn] !== "function") problems.push(`${fn} missing`);
    }
    if (problems.length === 0 && !(ACTIONS as readonly string[]).includes(inst.currentAction())) problems.push("currentAction() is not an Action");
  }
  res.bool("char.create", "cat", "factory + interface", problems.length === 0, problems.join("; ") || `built in ${built.ms.toFixed(1)} ms`);
  if (problems.length > 0) return report();
  const skeleton = inst.skeleton;
  const root = inst.root;

  // ── Structure ────────────────────────────────────────────────────────────────────────
  const renderables = listRenderables(root);
  const bodies = renderables.filter((r) => !r.shell);
  const shells = renderables.filter((r) => r.shell);
  const body = bodyOf(root);
  const structProblems: string[] = [];
  if (bodies.length !== 1) structProblems.push(`${bodies.length} unmarked renderables (shells need userData.shell = true)`);
  if (bodies[0] && bodies[0].kind !== "skinned") structProblems.push(`body is a ${bodies[0].kind}`);
  if (body && body.skeleton !== skeleton) structProblems.push("body is not bound to instance.skeleton");
  for (const s of shells) {
    if (s.kind === "line" || s.kind === "other") structProblems.push(`shell "${s.object.name}" is a ${s.kind}`);
    if (s.kind === "skinned" && (s.object as SkinnedMesh).skeleton !== skeleton) structProblems.push(`shell "${s.object.name}" is skinned to another skeleton`);
  }
  root.traverse((o) => {
    if ((o as Object3D & { isCamera?: boolean }).isCamera) structProblems.push(`camera "${o.name}"`);
  });
  res.bool(
    "structure.renderables",
    "structure",
    "one body SkinnedMesh + marked shells",
    structProblems.length === 0,
    structProblems.join("; ") || `body + ${shells.length} shell${shells.length === 1 ? "" : "s"}`,
    renderables.map((r) => ({ name: r.object.name, kind: r.kind, shell: r.shell, draws: r.draws, triangles: r.triangles })),
  );

  const stats = characterStats(root, skeleton);
  res.bool("structure.drawCalls", "structure", `draw calls ≤ ${R.maxDrawCalls} (eyes, face, shells included)`, stats.drawCalls <= R.maxDrawCalls && stats.drawCalls >= 1, `${stats.drawCalls}`);
  res.bool(
    "structure.triangles",
    "structure",
    `triangles ≤ ${R.maxTriangles.toLocaleString("en-US")} (every draw)`,
    stats.triangles <= R.maxTriangles && stats.triangles > 0,
    stats.triangles.toLocaleString("en-US"),
  );

  const lights = listLights(root);
  const lightProblems: string[] = [];
  if (lights.length > R.maxLights) lightProblems.push(`${lights.length} lights`);
  for (const l of lights) if (!(l as PointLight).isPointLight) lightProblems.push(`${l.type} is not a PointLight`);
  const point = lights.find((l) => (l as PointLight).isPointLight) as PointLight | undefined;
  const requested = point ? { intensity: point.intensity, distance: point.distance, decay: point.decay, castShadow: point.castShadow } : null;
  const overCap =
    point && (point.intensity > LIGHT_CAPS.maxIntensity || point.distance === 0 || point.distance > LIGHT_CAPS.maxDistance || point.decay !== LIGHT_CAPS.decay || point.castShadow);
  res.add(
    "structure.lights",
    "structure",
    `≤ ${R.maxLights} PointLight (clamped to caps)`,
    lightProblems.length ? "fail" : overCap ? "warn" : "pass",
    lightProblems.join("; ") ||
      (point
        ? `intensity ${f2(point.intensity)}, range ${point.distance || "∞"}, decay ${point.decay}${overCap ? " (over the caps: the bench clamps it)" : ""}`
        : "no light"),
  );
  records.lightRequested = requested ? `I ${f2(requested.intensity)} cd, range ${requested.distance || "∞"} cm, decay ${requested.decay}${requested.castShadow ? ", shadows" : ""}` : "none";
  records.materials = describeMaterials(root).join(" | ");

  const geoms = [...new Set(renderables.map((r) => (r.object as SkinnedMesh).geometry).filter(Boolean))];
  const skinnedGeoms = [...new Set(renderables.filter((r) => r.kind === "skinned").map((r) => (r.object as SkinnedMesh).geometry))];
  const unindexed = skinnedGeoms.filter((g) => !g.index).length;
  res.bool("structure.indexed", "structure", "indexed skinned geometry", skinnedGeoms.length > 0 && unindexed === 0, unindexed ? `${unindexed} unindexed` : "ok");
  const nanAt = geoms.map(attributesFinite).find((x) => x !== null) ?? null;
  res.bool("structure.finite", "structure", "no NaN/Infinity in geometry", nanAt === null, nanAt ? `non-finite ${nanAt}` : "ok");

  let weightBad = 0;
  let unbound = 0;
  let missingSkin = 0;
  let worstSum = 0;
  for (const r of renderables) {
    if (r.kind !== "skinned") continue;
    const g = (r.object as SkinnedMesh).geometry;
    const si = g.getAttribute("skinIndex");
    const sw = g.getAttribute("skinWeight");
    if (!si || !sw) {
      missingSkin++;
      continue;
    }
    const nb = (r.object as SkinnedMesh).skeleton?.bones.length ?? 0;
    for (let i = 0; i < sw.count; i++) {
      let sum = 0;
      let bound = false;
      let invalid = false;
      let negative = false;
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(i, k);
        const idx = si.getComponent(i, k);
        if (w < 0) negative = true;
        sum += w;
        if (w > 0 && Number.isInteger(idx) && idx >= 0 && idx < nb) bound = true;
        if (w > 0 && !(idx >= 0 && idx < nb)) invalid = true;
      }
      const err = Math.abs(sum - 1);
      if (err > worstSum) worstSum = err;
      if (err > R.skinWeightSumTolerance || negative) weightBad++;
      if (!bound || invalid) unbound++;
    }
  }
  res.bool(
    "structure.weights",
    "structure",
    "skin weights normalised",
    weightBad === 0 && missingSkin === 0,
    missingSkin ? "skinIndex/skinWeight missing" : weightBad ? `${weightBad} vertices off (worst |Σw−1| ${worstSum.toExponential(1)})` : `worst |Σw−1| ${worstSum.toExponential(1)}`,
  );
  res.bool("structure.bound", "structure", "every vertex bound to a bone", unbound === 0 && missingSkin === 0, unbound ? `${unbound} unbound` : "ok");

  // ── Skeleton ─────────────────────────────────────────────────────────────────────────
  const names = skeleton.bones.map((b) => b.name);
  const missing = REQUIRED_BONES.filter((n) => !names.includes(n));
  const dupes = names.filter((n, i) => names.indexOf(n) !== i);
  const outside = skeleton.bones.filter((b) => !isDescendant(b, root)).map((b) => b.name);
  const bodyChain = chainLength(skeleton, "body_");
  const tailChain = chainLength(skeleton, "tail_");
  res.bool(
    "skeleton.names",
    "skeleton",
    "required bones (root, body×2, head, ears, tail×4, paws)",
    missing.length === 0 && dupes.length === 0 && outside.length === 0,
    [
      missing.length ? `missing ${missing.join(", ")}` : "",
      dupes.length ? `duplicate ${[...new Set(dupes)].join(", ")}` : "",
      outside.length ? `outside root: ${outside.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("; ") || `${names.length} bones (body ${bodyChain}, tail ${tailChain})`,
  );

  const rootBone = boneByName(skeleton, "root");
  const rel: Array<[string, string, boolean]> = [
    ["head", "body_1", false], ["ear_l", "head", false], ["ear_r", "head", false],
    ["paw_l", "body_1", false], ["paw_r", "body_1", false], ["tail_1", "root", false], ["body_1", "root", false],
  ];
  for (let n = 2; n <= bodyChain; n++) rel.push([`body_${n}`, `body_${n - 1}`, true]);
  for (let n = 2; n <= tailChain; n++) rel.push([`tail_${n}`, `tail_${n - 1}`, true]);
  const hierBad: string[] = [];
  for (const [child, parent, direct] of rel) {
    const c = boneByName(skeleton, child);
    const p = boneByName(skeleton, parent);
    if (!c || !p) continue;
    if (direct ? c.parent !== p : !isDescendant(c, p)) hierBad.push(`${child} ${direct ? "not a child of" : "not under"} ${parent}`);
  }
  if (rootBone) for (const n of REQUIRED_BONES) {
    const b = boneByName(skeleton, n);
    if (b && b !== rootBone && !isDescendant(b, rootBone)) hierBad.push(`${n} not under root`);
  }
  res.bool("skeleton.hierarchy", "skeleton", "bone hierarchy (chains direct)", hierBad.length === 0 && missing.length === 0, hierBad.join("; ") || (missing.length ? "missing bones" : "ok"));

  const rest = restMatrices(skeleton);
  const boneIndex = new Map(skeleton.bones.map((b, i) => [b, i]));
  let worstRest = 0;
  let worstRestBone = "";
  const _q = new Quaternion();
  const _p = new Vector3();
  const _s = new Vector3();
  skeleton.bones.forEach((bone, i) => {
    let parent: Object3D | null = bone.parent;
    while (parent && !boneIndex.has(parent as Bone)) parent = parent.parent;
    const local = parent ? rest[boneIndex.get(parent as Bone)!]!.clone().invert().multiply(rest[i]!) : rest[i]!.clone();
    local.decompose(_p, _q, _s);
    const a = angleBetween(_q.normalize(), new Quaternion());
    if (a > worstRest) {
      worstRest = a;
      worstRestBone = bone.name;
    }
  });
  res.bool(
    "skeleton.restRotation",
    "skeleton",
    `rest rotations identity (≤ ${R.restRotationToleranceDeg}°)`,
    worstRest <= R.restRotationToleranceDeg * DEG,
    `worst ${(worstRest / DEG).toFixed(2)}°${worstRestBone ? ` (${worstRestBone})` : ""}`,
  );
  const pos = (n: string) => restPosition(skeleton, boneByName(skeleton, n));

  // ── Size, placement, facing (rest pose = bindMatrix * position, body mesh) ───────────
  if (!body) {
    for (const [id, label] of [["size.height", "height"], ["size.hover", "rest hover band"], ["size.window", "fits the window"], ["size.facing", "faces +z"], ["size.centred", "centred"]]) {
      res.skip(id!, "size", label!, "no body SkinnedMesh");
    }
    for (const id of MOTION_IDS) res.skip(id, id.split(".")[0]!, id, "no body SkinnedMesh");
    return report();
  }
  const p = body.geometry.getAttribute("position");
  const v = new Vector3();
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(body.bindMatrix);
    minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
    minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
    minZ = Math.min(minZ, v.z); maxZ = Math.max(maxZ, v.z);
  }
  const height = maxY - minY;
  records.restHeightCm = +height.toFixed(3);
  records.restLowestCm = +minY.toFixed(3);
  records.restWidthCm = +(maxX - minX).toFixed(3);
  records.restDepthCm = +(maxZ - minZ).toFixed(3);
  res.bool("size.height", "size", `height ${H} cm ±${R.heightTolerance * 100}% (lowest point to ears)`, Math.abs(height - H) <= R.heightTolerance * H, `${f2(height)} cm (${height >= H ? "+" : ""}${pct((height - H) / H)})`);
  res.bool(
    "size.hover",
    "size",
    `rest lowest point ${HOVER_BAND_CM.min}–${HOVER_BAND_CM.max} cm above floor`,
    minY >= HOVER_BAND_CM.min - FLOOR_TOL && minY <= HOVER_BAND_CM.max,
    `${minY.toFixed(3)} cm`,
  );
  const halfW = Math.max(Math.abs(minX), Math.abs(maxX));
  res.bool(
    "size.window",
    "size",
    `fits the ${WINDOW_CM.width} × ${WINDOW_CM.height} cm window at rest`,
    halfW <= WINDOW_CM.width / 2 && maxY <= WINDOW_CM.height,
    `x ±${f2(halfW)} cm, top ${f2(maxY)} cm`,
  );

  const faceBad: string[] = [];
  for (const [l, r] of [["ear_l", "ear_r"], ["paw_l", "paw_r"]] as const) {
    const pl = pos(l);
    const pr = pos(r);
    if (pl && !(pl.x > 0)) faceBad.push(`${l} at x ${pl.x.toFixed(2)}`);
    if (pr && !(pr.x < 0)) faceBad.push(`${r} at x ${pr.x.toFixed(2)}`);
  }
  const tip = pos(`tail_${tailChain}`);
  const b1 = pos("body_1");
  if (tip && b1 && !(tip.z < b1.z)) faceBad.push(`tail_${tailChain} not behind body_1 (z ${tip.z.toFixed(2)})`);
  res.bool(
    "size.facing",
    "size",
    "faces +z (left at +x, tail behind)",
    faceBad.length === 0 && missing.length === 0,
    faceBad.join("; ") || (tip && b1 ? `tail tip ${f2(b1.z - tip.z)} cm behind body_1` : "missing bones"),
  );
  const cx = (minX + maxX) / 2;
  const centreBad: string[] = [];
  if (!b1) centreBad.push("no body_1");
  else {
    if (Math.abs(b1.x) > R.centreTolerance * H) centreBad.push(`body_1 x ${b1.x.toFixed(2)}`);
    if (Math.abs(b1.z) > R.centreTolerance * H) centreBad.push(`body_1 z ${b1.z.toFixed(2)}`);
  }
  if (Math.abs(cx) > R.centreTolerance * H) centreBad.push(`bbox centre x ${cx.toFixed(2)}`);
  res.bool("size.centred", "size", "centred on the y axis", centreBad.length === 0, centreBad.join("; ") || `bbox centre x ${cx.toFixed(2)} cm`);

  records.bones = stats.bones;
  records.triangles = stats.triangles;
  records.vertices = stats.vertices;
  records.drawCalls = stats.drawCalls;
  records.textures = stats.textures;
  records.texturePixels = stats.texturePixels;
  records.ctxCanvases = built.log.canvases;
  records.factoryMs = +built.ms.toFixed(2);

  try {
    motionChecks(factory, res, records);
  } catch (error) {
    res.add("motion.error", "motion", "motion checks ran", "fail", `threw: ${String(error)}`);
  }
  try {
    robustnessChecks(factory, res, records, built);
  } catch (error) {
    res.add("robust.error", "robustness", "robustness checks ran", "fail", `threw: ${String(error)}`);
  }
  return report();
}

function motionChecks(factory: CharacterFactory, res: Results, records: Record<string, number | string>): void {
  const dt = R.continuityDt;
  const { instance, holder } = build(factory);
  const skeleton = instance.skeleton;
  const sampler = new SkinSampler(bodyOf(instance.root)!);
  const tracker = new MotionTracker(skeleton.bones, R.warnAngularVelocityJump);
  const driver = new Driver(instance, holder, H);
  const events = makeFuzzSequence(FUZZ_SEED, FUZZ_DURATION_S, CONTRACT2_ACTIONS);
  const body1 = boneByName(skeleton, "body_1");
  const body1Rest = restPosition(skeleton, body1) ?? new Vector3();
  const rootMatrix = instance.root.matrix.clone();
  const tmp = new Vector3();
  const lights = listLights(instance.root) as PointLight[];

  let rootMoved = false;
  let maxWander = 0;
  let lowest = Infinity;
  let lowestAt = 0;
  let maxHalfWidth = 0;
  let maxTop = -Infinity;
  let maxLightIntensity = 0;
  let ev = 0;
  const lastEventBefore = (time: number) => {
    let last: FuzzEvent | undefined;
    for (const e of events) if (e.t <= time) last = e;
    return last ? describeEvent(last) : "none";
  };

  const idleSnap = skeleton.bones.map(() => new Quaternion());
  const idleSnapPos = skeleton.bones.map(() => new Vector3());
  let idleStart = -1;
  let idleMaxRot = 0;
  let idleMaxPos = 0;
  let idleStillWindows = 0;
  let idleWindows = 0;
  const q = new Quaternion();
  const pp = new Vector3();
  const s = new Vector3();
  const snapIdle = () => {
    skeleton.bones.forEach((b, i) => readLocal(b, idleSnap[i]!, idleSnapPos[i]!, s));
    idleMaxRot = 0;
    idleMaxPos = 0;
  };

  const steps = Math.round(90 / dt);
  for (let k = 0; k < steps; k++) {
    while (ev < events.length && events[ev]!.t <= driver.t + 1e-9) driver.apply(events[ev++]!);
    driver.step(dt);
    tracker.step(dt, driver.t);
    if (!rootMoved) {
      const a = instance.root.matrix.elements;
      const b = rootMatrix.elements;
      for (let i = 0; i < 16; i++) if (Math.abs(a[i]! - b[i]!) > 1e-6) rootMoved = true;
    }
    if (body1) {
      body1.getWorldPosition(tmp);
      maxWander = Math.max(maxWander, Math.hypot(tmp.x, tmp.z));
    }
    for (const l of lights) maxLightIntensity = Math.max(maxLightIntensity, l.intensity ?? 0);
    if (k % 4 === 0) {
      const bb = sampler.bounds();
      if (bb.minY < lowest || Number.isNaN(bb.minY)) {
        lowest = bb.minY;
        lowestAt = driver.t;
      }
      maxHalfWidth = Math.max(maxHalfWidth, Math.abs(bb.minX), Math.abs(bb.maxX));
      maxTop = Math.max(maxTop, bb.maxY);
    }
    if (instance.currentAction() === "idle") {
      if (idleStart < 0) {
        idleStart = driver.t;
        snapIdle();
      }
      skeleton.bones.forEach((b, i) => {
        readLocal(b, q, pp, s);
        idleMaxRot = Math.max(idleMaxRot, angleBetween(q, idleSnap[i]!));
        idleMaxPos = Math.max(idleMaxPos, pp.distanceTo(idleSnapPos[i]!));
      });
      if (driver.t - idleStart >= 1) {
        idleWindows++;
        if (idleMaxRot < R.idleMinRotationDeg * DEG && idleMaxPos < R.idleMinTranslation * H) idleStillWindows++;
        idleStart = driver.t;
        snapIdle();
      }
    } else idleStart = -1;
  }
  records.updateMicros = +((driver.updateMs / driver.updates) * 1000).toFixed(1);
  records.fuzzEvents = events.length;
  records.motionMaxHalfWidthCm = +maxHalfWidth.toFixed(3);
  records.motionMaxTopCm = +maxTop.toFixed(3);
  records.lightMaxRequestedIntensity = lights.length ? +maxLightIntensity.toFixed(3) : "none";

  const wa = tracker.worstAngular;
  res.add(
    "motion.continuity",
    "motion",
    `no pops: Δω ≤ ${R.maxAngularVelocityJump} rad/s per 1/240 s`,
    wa.value > R.maxAngularVelocityJump ? "fail" : wa.value > R.warnAngularVelocityJump ? "warn" : "pass",
    `worst ${f2(wa.value)} (${wa.bone || "-"} @ ${wa.time.toFixed(2)} s)`,
    { worst: wa, lastEventBefore: lastEventBefore(wa.time), overWarn: tracker.overWarn.slice(0, 20) },
  );
  const wl = tracker.worstLinear;
  res.bool(
    "motion.translation",
    "motion",
    `no pops: Δv ≤ ${R.maxLinearVelocityJump}·H/s per step`,
    wl.value <= R.maxLinearVelocityJump * H,
    `worst ${f2(wl.value / H)}·H/s (${wl.bone || "-"} @ ${wl.time.toFixed(2)} s)`,
    { worst: wl, lastEventBefore: lastEventBefore(wl.time) },
  );
  const ws = tracker.worstScale;
  res.bool("motion.scale", "motion", `no pops: Δ(scale rate) ≤ ${R.maxScaleRateJump}/s per step`, ws.value <= R.maxScaleRateJump, `worst ${f2(ws.value)} (${ws.bone || "-"})`);
  res.bool(
    "motion.finite",
    "motion",
    "no NaN during motion",
    tracker.nonFinite === null && Number.isFinite(lowest),
    tracker.nonFinite ? `${tracker.nonFinite.bone} @ ${tracker.nonFinite.time.toFixed(2)} s` : `${tracker.steps.toLocaleString("en-US")} steps`,
  );

  instance.play("idle");
  instance.setLookTarget(null);
  for (let k = 0; k < 300; k++) driver.step(1 / 60);
  body1?.getWorldPosition(tmp);
  const home = Math.hypot(tmp.x - body1Rest.x, tmp.z - body1Rest.z);
  const rootProblems: string[] = [];
  if (rootMoved) rootProblems.push("root transform changed");
  if (!body1) rootProblems.push("no body_1");
  if (maxWander > R.bodyMaxWander * H) rootProblems.push(`body_1 wandered ${pct(maxWander / H)}`);
  if (!(home <= R.bodyReturn * H)) rootProblems.push(`body_1 ${pct(home / H)} from home after idle`);
  res.bool("motion.root", "motion", "root fixed, body stays and returns", rootProblems.length === 0, rootProblems.join("; ") || `wander ≤ ${pct(maxWander / H)}, home ${pct(home / H)}`);
  res.bool(
    "motion.floor",
    "motion",
    "body never below the floor (any action)",
    lowest >= -FLOOR_TOL,
    `lowest ${lowest.toFixed(3)} cm @ ${lowestAt.toFixed(2)} s`,
    { lastEventBefore: lastEventBefore(lowestAt), toleranceCm: FLOOR_TOL },
  );

  // Long idle
  {
    const b = build(factory);
    const d = new Driver(b.instance, b.holder, H);
    const bones = b.instance.skeleton.bones;
    const smp = new SkinSampler(bodyOf(b.instance.root)!);
    b.instance.setMood("calm");
    b.instance.play("idle");
    const snapQ = bones.map(() => new Quaternion());
    const snapP = bones.map(() => new Vector3());
    let still = 0;
    let windows = 0;
    let minWindowRot = Infinity;
    let hoverMin = Infinity;
    let hoverMax = -Infinity;
    let maxRot = 0;
    let maxPos = 0;
    let speedSum = 0;
    let speedSteps = 0;
    const prevQ = bones.map(() => new Quaternion());
    const total = Math.round(R.idleSeconds * 60) + 60;
    for (let k = 1; k <= total; k++) {
      d.step(1 / 60);
      // stillness: the fastest bone's angular speed, averaged over the idle (after the first second)
      let fastest = 0;
      bones.forEach((bone, i) => {
        readLocal(bone, q, pp, s);
        if (k > 60) fastest = Math.max(fastest, angleBetween(q, prevQ[i]!) * 60);
        prevQ[i]!.copy(q);
      });
      if (k > 60) {
        speedSum += fastest;
        speedSteps++;
      }
      if (k >= 60 && k % 60 === 0) {
        if (k > 60) {
          windows++;
          minWindowRot = Math.min(minWindowRot, maxRot);
          if (maxRot < R.idleMinRotationDeg * DEG && maxPos < R.idleMinTranslation * H) still++;
        }
        bones.forEach((bone, i) => readLocal(bone, snapQ[i]!, snapP[i]!, s));
        maxRot = 0;
        maxPos = 0;
      } else if (k > 60) {
        bones.forEach((bone, i) => {
          readLocal(bone, q, pp, s);
          maxRot = Math.max(maxRot, angleBetween(q, snapQ[i]!));
          maxPos = Math.max(maxPos, pp.distanceTo(snapP[i]!));
        });
      }
      if (k > 60 && k % 2 === 0) {
        const y = smp.lowestY();
        hoverMin = Math.min(hoverMin, y);
        hoverMax = Math.max(hoverMax, y);
      }
    }
    const bounds = smp.bounds();
    records.idleHeightCm = +(bounds.maxY - bounds.minY).toFixed(3);
    records.idleFastestBoneDegPerS = +((speedSum / Math.max(1, speedSteps)) / DEG).toFixed(2);
    res.bool(
      "motion.idleAlive",
      "motion",
      `idle never still (≥ ${R.idleMinRotationDeg}° per 1 s, ${R.idleSeconds} s)`,
      still === 0 && idleStillWindows === 0 && b.instance.currentAction() === "idle",
      still || idleStillWindows
        ? `${still}/${windows} still windows in long idle, ${idleStillWindows}/${idleWindows} in sequence`
        : `least motion in a 1 s window ${(minWindowRot / DEG).toFixed(2)}°; currentAction ${b.instance.currentAction()}`,
    );
    res.bool(
      "motion.idleHover",
      "motion",
      `idle stays in the ${HOVER_BAND_CM.min}–${HOVER_BAND_CM.max} cm hover band`,
      hoverMin >= HOVER_BAND_CM.min - FLOOR_TOL && hoverMax <= HOVER_BAND_CM.max,
      `lowest point ${hoverMin.toFixed(3)} … ${hoverMax.toFixed(3)} cm`,
    );
    b.instance.dispose();
  }
  instance.dispose();
}

function robustnessChecks(factory: CharacterFactory, res: Results, records: Record<string, number | string>, first: Built): void {
  const s = new Vector3();

  // Dropped frames: 0.5 s steps mid-action and a run of them.
  {
    const b = build(factory);
    const d = new Driver(b.instance, b.holder, H);
    const bones = b.instance.skeleton.bones;
    const restLocal = bones.map((bone) => bone.position.clone());
    const smp = new SkinSampler(bodyOf(b.instance.root)!);
    const random = createRandom(9001);
    const problems: string[] = [];
    const checkBounded = (label: string) => {
      for (let i = 0; i < bones.length; i++) {
        const e = bones[i]!.matrix.elements;
        if (!e.every(Number.isFinite)) {
          problems.push(`${label}: ${bones[i]!.name} not finite`);
          return;
        }
        bones[i]!.matrix.decompose(s, new Quaternion(), new Vector3());
        if (s.distanceTo(restLocal[i]!) > R.boundedRange * H) {
          problems.push(`${label}: ${bones[i]!.name} moved ${f2(s.distanceTo(restLocal[i]!) / H)}·H`);
          return;
        }
      }
      const bb = smp.bounds();
      const lim = 3 * H;
      if (!(Math.abs(bb.minX) < lim && Math.abs(bb.maxX) < lim && Math.abs(bb.minZ) < lim && Math.abs(bb.maxZ) < lim && bb.minY > -H && bb.maxY < lim)) {
        problems.push(`${label}: body outside a 3·H box`);
      }
    };
    const schedule: Array<number | Action> = [
      ...Array<number>(60).fill(1 / 60), "paw_wave", ...Array<number>(12).fill(1 / 60), 0.5,
      "curl_sleep", ...Array<number>(6).fill(1 / 60), 0.5, "hide", 0.5, 0.5, "peek", 0.5, 0.5, "wake", 0.5, 0.5,
      "stretch", 0.5, "startle", 0.25, "look_around", ...Array<number>(120).fill(1 / 60),
    ];
    for (const item of schedule) {
      if (typeof item === "string") b.instance.play(item);
      else {
        d.step(item);
        if (item >= 0.25) checkBounded(`after ${item} s step @ ${d.t.toFixed(2)} s`);
      }
      if (problems.length) break;
    }
    for (let k = 0; k < 20 && problems.length === 0; k++) {
      const r = random();
      if (r < 0.6) b.instance.play(CONTRACT2_ACTIONS[Math.floor(random() * CONTRACT2_ACTIONS.length)]!);
      else if (r < 0.8) b.instance.setMood(MOODS[Math.floor(random() * MOODS.length)]!);
      d.step(R.maxDt);
      checkBounded(`throttled run step ${k + 1}`);
    }
    for (let k = 0; k < 120 && problems.length === 0; k++) d.step(1 / 60);
    if (problems.length === 0) checkBounded("after recovery");
    res.bool("robust.dropped", "robustness", "0.5 s steps stay finite and bounded", problems.length === 0, problems[0] ?? "ok");
    b.instance.dispose();
  }

  // Zero dt: nothing moves, even right after play/setMood/setLookTarget.
  {
    const b = build(factory);
    const d = new Driver(b.instance, b.holder, H);
    for (let k = 0; k < 60; k++) d.step(1 / 60);
    const bones = b.instance.skeleton.bones;
    const before = bones.map((bone) => {
      const q = new Quaternion();
      const p = new Vector3();
      readLocal(bone, q, p, s);
      return { q, p };
    });
    b.instance.play("startle");
    b.instance.setMood("playful");
    b.instance.setLookTarget(new Vector3(3 * H, 2 * H, -4 * H));
    for (let k = 0; k < 10; k++) {
      b.instance.update(d.t, 0);
      b.holder.updateMatrixWorld(true);
    }
    let worstRot = 0;
    let worstPos = 0;
    let finite = true;
    const q = new Quaternion();
    const p = new Vector3();
    bones.forEach((bone, i) => {
      if (!bone.matrix.elements.every(Number.isFinite)) finite = false;
      readLocal(bone, q, p, s);
      worstRot = Math.max(worstRot, angleBetween(q, before[i]!.q));
      worstPos = Math.max(worstPos, p.distanceTo(before[i]!.p));
    });
    res.bool(
      "robust.zeroDt",
      "robustness",
      "zero dt changes nothing",
      finite && worstRot <= R.zeroDtRotationTolerance && worstPos <= 1e-5 * H,
      finite ? `moved ${worstRot.toExponential(1)} rad, ${(worstPos / H).toExponential(1)}·H` : "NaN after zero dt",
    );
    b.instance.dispose();
  }

  // Long run: 10,000 steps, no growth, no drift.
  {
    const b = build(factory);
    const d = new Driver(b.instance, b.holder, H);
    const random = createRandom(31337);
    const gc = (globalThis as { gc?: () => void }).gc;
    const body1 = boneByName(b.instance.skeleton, "body_1");
    const hp = new Vector3();
    for (let k = 0; k < 120; k++) d.step(1 / 60);
    body1?.getWorldPosition(hp);
    const bodyIdle = hp.clone();
    let objectsBefore = 0;
    b.instance.root.traverse(() => objectsBefore++);
    const resBefore = collectResources(b.instance.root);
    gc?.();
    gc?.();
    const heapBefore = process.memoryUsage().heapUsed;
    const counters0 = resourceCounters();
    let next = 0;
    let finite = true;
    for (let k = 0; k < R.longRunSteps; k++) {
      if (d.t >= next) {
        const r = random();
        if (r < 0.8) b.instance.play(CONTRACT2_ACTIONS[Math.floor(random() * CONTRACT2_ACTIONS.length)]!);
        else b.instance.setMood(MOODS[Math.floor(random() * MOODS.length)]!);
        next = d.t + 0.5 + random() * 2.5;
      }
      d.step(1 / 60);
      if (k % 50 === 0 && !b.instance.skeleton.bones.every((bone) => bone.matrix.elements.every(Number.isFinite))) finite = false;
    }
    const counters1 = resourceCounters();
    b.instance.play("idle");
    for (let k = 0; k < 300; k++) d.step(1 / 60);
    gc?.();
    gc?.();
    const heapAfter = process.memoryUsage().heapUsed;
    let objectsAfter = 0;
    b.instance.root.traverse(() => objectsAfter++);
    const resAfter = collectResources(b.instance.root);
    body1?.getWorldPosition(hp);
    const drift = Math.hypot(hp.x - bodyIdle.x, hp.z - bodyIdle.z);
    const created = {
      geometry: counters1.geometry - counters0.geometry - 1,
      material: counters1.material - counters0.material - 1,
      texture: counters1.texture - counters0.texture - 1,
      object: counters1.object - counters0.object - 1,
    };
    const sameRes =
      resBefore.geometries.size === resAfter.geometries.size &&
      resBefore.materials.size === resAfter.materials.size &&
      resBefore.textures.size === resAfter.textures.size &&
      [...resAfter.geometries].every((g) => resBefore.geometries.has(g)) &&
      [...resAfter.materials].every((m) => resBefore.materials.has(m)) &&
      [...resAfter.textures].every((t) => resBefore.textures.has(t));
    const growth = heapAfter - heapBefore;
    const problems: string[] = [];
    if (!finite) problems.push("NaN");
    if (objectsAfter !== objectsBefore) problems.push(`objects ${objectsBefore}→${objectsAfter}`);
    if (!sameRes) problems.push("geometry/material/texture set changed");
    if (created.geometry > 0 || created.material > 0 || created.texture > 0) {
      problems.push(`created during updates: ${created.geometry} geometries, ${created.material} materials, ${created.texture} textures`);
    }
    if (gc && growth > R.maxHeapGrowthBytes) problems.push(`heap +${(growth / 1048576).toFixed(1)} MB`);
    if (drift > R.bodyReturn * H) problems.push(`body_1 drifted ${pct(drift / H)}`);
    records.longRunHeapGrowthKB = gc ? Math.round(growth / 1024) : "gc unavailable";
    records.longRunObject3DsCreated = created.object;
    res.bool(
      "robust.longRun",
      "robustness",
      `${R.longRunSteps.toLocaleString("en-US")} steps: no growth, no drift`,
      problems.length === 0,
      problems.join("; ") || `heap ${gc ? `${(growth / 1048576).toFixed(2)} MB` : "n/a"}, drift ${pct(drift / H)}`,
    );
    b.instance.dispose();
  }

  // Determinism and isolation: two instances, same seed, same inputs, interleaved.
  {
    const a = build(factory);
    const c = build(factory);
    const da = new Driver(a.instance, a.holder, H);
    const dc = new Driver(c.instance, c.holder, H);
    const events = makeFuzzSequence(FUZZ_SEED, FUZZ_DURATION_S, CONTRACT2_ACTIONS).filter((e) => e.t < 20);
    let ev = 0;
    let worst = 0;
    let actionMismatch = false;
    for (let k = 0; k < 20 * 60; k++) {
      while (ev < events.length && events[ev]!.t <= da.t + 1e-9) {
        da.apply(events[ev]!);
        dc.apply(events[ev]!);
        ev++;
      }
      da.step(1 / 60);
      dc.step(1 / 60);
      worst = Math.max(worst, maxAbsDiff(snapshotMatrices(a.instance.skeleton.bones), snapshotMatrices(c.instance.skeleton.bones)));
      if (a.instance.currentAction() !== c.instance.currentAction()) actionMismatch = true;
    }
    const overlap = resourcesOverlap(collectResources(a.instance.root), collectResources(c.instance.root));
    const shared = a.instance.skeleton === c.instance.skeleton || a.instance.root === c.instance.root;
    const problems: string[] = [];
    if (worst > 0) problems.push(`poses differ by ${worst.toExponential(2)}`);
    if (actionMismatch) problems.push("currentAction differs");
    if (overlap > 0) problems.push(`${overlap} shared geometries/materials/textures`);
    if (shared) problems.push("instances share root or skeleton");
    res.bool("robust.determinism", "robustness", "deterministic + independent instances", problems.length === 0, problems.join("; ") || "identical");
    a.instance.dispose();
    c.instance.dispose();
  }

  // dispose(): every reachable geometry, material and texture fires 'dispose'.
  {
    const b = build(factory);
    const resources = collectResources(b.instance.root);
    const pending = new Set<unknown>();
    const all: Array<BufferGeometry | Material | Texture> = [...resources.geometries, ...resources.materials, ...resources.textures];
    for (const r of all) {
      pending.add(r);
      r.addEventListener("dispose", () => pending.delete(r));
    }
    let threw = "";
    try {
      b.instance.dispose();
    } catch (error) {
      threw = String(error);
    }
    const left = [...pending].map((r) => {
      const x = r as { isTexture?: boolean; isMaterial?: boolean; type?: string; name?: string };
      return `${x.isTexture ? "texture" : x.isMaterial ? "material" : "geometry"} ${x.name || x.type || ""}`.trim();
    });
    const unreachable = Math.max(0, b.created.texture - resources.textures.size);
    res.add(
      "robust.dispose",
      "robustness",
      "dispose() releases geometry/materials/textures",
      threw || left.length ? "fail" : unreachable > 0 ? "warn" : "pass",
      threw
        ? `dispose threw: ${threw}`
        : left.length
          ? `not disposed: ${left.join(", ")}`
          : `${resources.geometries.size} geometries, ${resources.materials.size} materials, ${resources.textures.size} textures` +
            (unreachable ? `; ${unreachable} texture(s) not reachable from materials, unverified` : ""),
    );
    records.createdGeometries = b.created.geometry;
    records.createdMaterials = b.created.material;
    records.createdTextures = b.created.texture;
  }
  first.instance.dispose();
}

