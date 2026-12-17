// Scratch: the show's cat timeline in Node: timings, clearance to the projector and its beam, closure.
import { it } from "vitest";
import type { EntryModule } from "/Users/you/holographic-frame/character-lab/src/api";
import { createStubCanvas } from "/Users/you/holographic-frame/character-lab/checks/canvas-stub";
import { makeEntryContext } from "/Users/you/holographic-frame/character-lab/src/context";
import { SEED, SIM_DT } from "/Users/you/holographic-frame/character-lab/src/protocol";

const E = process.env;
const HOME = { x: Number(E.HX ?? 1.485), z: Number(E.HZ ?? -2.1) };
const PUCK = { x: Number(E.PX ?? -0.4), z: Number(E.PZ ?? -1.35), r: Number(E.PR ?? 1.3), top: 0.5 };
const CYCLE = Number(E.CYCLE ?? 2000);
const LEAVE = Number(E.LEAVE ?? 468);
const ENTER = Number(E.ENTER ?? 1395);
const SLEEP = Number(E.SLEEPAT ?? 0); // 0: curl_sleep when arrived (+10 frames)
const SIDE = E.SIDE ?? "right";
const OTHER = SIDE === "right" ? "left" : "right";

it("sim", async () => {
  const mod = (await import("/Users/you/holographic-frame/character-lab/entries/ember/index.ts")) as unknown as EntryModule;
  const cat = mod.createCat(makeEntryContext(SEED, createStubCanvas, undefined, { targetHeight: 7, stage: { width: 7.45, height: 13.24, depth: 8 } })) as any;
  console.log("setShow", cat.setShow({ home: HOME, periodS: 400 / 60, leaveZ: Number(E.LZ ?? -4.6) }));
  const meshes: any[] = [];
  cat.root.traverse((o: any) => { if (o.isSkinnedMesh) meshes.push(o); });
  const body = meshes[0];
  const v = cat.root.position.clone();
  let step = 0;
  const frame = () => { for (let i = 0; i < 2; i++) { step++; cat.update(step * SIM_DT, SIM_DT); } };
  // beam: lens (PUCK.x, 0.48, PUCK.z) to top (0, 8.08, -0.3); narrow radius r0 + (rTop - r0) h s
  const beamR = (h: number) => 0.14 + (2.2 - 0.14) * h * 0.18 + 0.1;
  const clearance = () => {
    cat.root.updateMatrixWorld(true);
    body.skeleton.update();
    const pos = body.geometry.getAttribute("position");
    let near = ""; let puck = Infinity, beam = Infinity, wallL = Infinity, wallR = Infinity, back = Infinity;
    for (let i = 0; i < pos.count; i += 2) {
      body.getVertexPosition(i, v);
      v.applyMatrix4(body.matrixWorld);
      // puck: a cylinder
      const dr = Math.hypot(v.x - PUCK.x, v.z - PUCK.z) - PUCK.r;
      const dy = v.y - PUCK.top;
      const dp = dr > 0 && dy > 0 ? Math.hypot(dr, dy) : Math.max(dr, dy);
      if (dp < puck) { puck = dp; near = `${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`; }
      const h = (v.y - 0.48) / 7.6;
      if (h > 0 && h < 1) {
        const ax = PUCK.x + (0 - PUCK.x) * h, az = PUCK.z + (-0.3 - PUCK.z) * h;
        beam = Math.min(beam, Math.hypot(v.x - ax, v.z - az) - beamR(h));
      }
      wallL = Math.min(wallL, v.x + 3.725); wallR = Math.min(wallR, 3.725 - v.x); back = Math.min(back, v.z + 8);
    }
    return { puck, beam, wallL, wallR, back, near };
  };
  const paws = () => {
    cat.root.updateMatrixWorld(true);
    return cat.skeleton.bones.filter((b: any) => /^paw_/.test(b.name)).map((b: any) => { b.getWorldPosition(v); return `${b.name} ${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`; }).join(" | ");
  };
  const snapshot = () => { cat.root.updateMatrixWorld(true); const a: number[] = []; for (const b of cat.skeleton.bones) a.push(...b.matrixWorld.elements); return a; };
  const diff = (a: number[], b: number[]) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]! - b[i]!)); return m; };

  let button: any = null;
  const starts: number[][] = [];
  for (let cyc = 0; cyc < 3; cyc++) {
    let arrived = -1, awayAt = -1, glowGone = -1, sleepAt = -1, minPuck = Infinity, minBeam = Infinity, minPuckF = -1, minBeamF = -1, minWall = Infinity, minBack = Infinity;
    let nearLeave = ""; let tapNearest = Infinity, minLeave = Infinity, minLeaveF = -1, glowOff = -1;
    for (let f = 0; f < CYCLE; f++) {
      if (f === 0) {
        starts.push(snapshot());
        { const b = cat.brain; console.log(`start ${cyc}: body ${b.body.x.toFixed(5)},${b.body.z.toFixed(5)} h ${b.body.heading.toFixed(5)} sit ${b.sit.x.toFixed(4)} lie ${b.lie.x.toFixed(4)} tailSide ${b.tailSide} resting ${b.resting} busy ${b.busy()} stance ${b.gait.stance} anchor ${JSON.stringify(b.gait.anchor)} planted ${b.gait.feet.map((f: any) => f.planted.x.toFixed(4) + "," + f.planted.z.toFixed(4)).join(" ")} untidy ${JSON.stringify(b.gait.untidiness(b.body))} carry ${b.gait.carry} ideal1 ${b.gait.idealAt(1, b.gait.anchor ? b.gait.anchor.x : b.body.x, b.gait.anchor ? b.gait.anchor.z : b.body.z, b.body.heading, v.clone()).toArray().map((x: number) => x.toFixed(4))}`); }
        if (cyc > 0) { const a = starts[cyc - 1]!, c = starts[cyc]!; let worst = 0, wi = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i]! - c[i]!); if (d > worst) { worst = d; wi = i; } } console.log(`  worst bone ${cat.skeleton.bones[Math.floor(wi / 16)].name} el ${wi % 16} diff ${worst.toExponential(2)}`); }
        if (cyc === 0) cat.play("curl_sleep");
        if (cyc === 1) { button = cat.tapButton(); console.log("cycle", cyc, "button", JSON.stringify(button), paws()); }
      }
      if (f === 216) cat.play("wake");
      if (f === Number(E.TAP ?? 294)) cat.playExtra("tap");
      if (f === LEAVE) cat.play(`leave_${SIDE}`);
      if (f === ENTER) cat.play(`enter_${OTHER}`);
      if (SLEEP > 0 && f === SLEEP) { cat.play("curl_sleep"); sleepAt = f; }
      frame();
      const act = cat.currentAction();
      if (f > LEAVE && awayAt < 0 && act === "away") awayAt = f;
      const cr = cat.crossing?.();
      if (awayAt > 0 && glowGone < 0 && !cr) glowGone = f;
      if (f > ENTER + 30 && arrived < 0 && act === "idle") { arrived = f; }
      if (SLEEP === 0 && arrived > 0 && sleepAt < 0 && f === arrived + 15) { cat.play("curl_sleep"); sleepAt = f; }
      if (f >= Number(E.RISE ?? 390) && f < 1370 && (act !== "away")) {
        const c = clearance();
        if (f < 0) { if (c.puck < minPuck) { minPuck = c.puck; minPuckF = f; } }
        else if (c.puck < minLeave) { minLeave = c.puck; minLeaveF = f; nearLeave = `${c.near} body ${cat.brain.body.x.toFixed(2)},${cat.brain.body.z.toFixed(2)} h ${(cat.brain.body.heading*57.3).toFixed(0)}`; }
        if (f >= 414 && c.beam < minBeam) { minBeam = c.beam; minBeamF = f; }
      }
      if (f > LEAVE && glowOff < 0 && awayAt > 0 && cat.brain.glow <= 1e-4) glowOff = f;
      if (f % 3 === 0 && act !== "away") { const c = clearance(); minWall = Math.min(minWall, c.wallL, c.wallR); minBack = Math.min(minBack, c.back); }
      if (cyc >= 1 && f > Number(E.TAP ?? 294) && f < Number(E.TAP ?? 294) + 108 && button) {
        cat.root.updateMatrixWorld(true);
        const b = cat.skeleton.bones.find((x: any) => x.name === button.paw);
        b.getWorldPosition(v);
        tapNearest = Math.min(tapNearest, Math.hypot(v.x - button.x, v.z - button.z));
      }
    }
    console.log(`cycle ${cyc}: away at ${awayAt}, wall glow gone at ${glowGone}, arrived ${arrived}, curl_sleep ${sleepAt}; glow 0 at ${glowOff}; min clearance (body, no halo) puck tap ${minPuck.toFixed(3)} @${minPuckF}, leave ${minLeave.toFixed(3)} @${minLeaveF} [${nearLeave}], beam ${minBeam.toFixed(3)} @${minBeamF}; walls ${minWall.toFixed(3)} back ${minBack.toFixed(3)}; tap nearest ${tapNearest.toFixed(4)}`);
  }
  starts.push(snapshot());
  console.log("closure: start of cycle 1 vs 2:", diff(starts[1]!, starts[2]!).toExponential(3), " 2 vs 3:", diff(starts[2]!, starts[3]!).toExponential(3), " 0 vs 1:", diff(starts[0]!, starts[1]!).toExponential(3));
  // periodic doze: one period later
  const a = snapshot();
  for (let i = 0; i < 200; i++) frame();
  console.log("doze one period later:", diff(a, snapshot()).toExponential(3), paws());
});
