import { it } from "vitest";
import { createCat } from "/Users/you/holographic-frame/character-lab/entries/ember/index";
import { build } from "/Users/you/holographic-frame/character-lab/checks/common";
import { Probe } from "/Users/you/holographic-frame/character-lab/checks/run3";
import { STAGE_CM } from "/Users/you/holographic-frame/character-lab/src/api";
import { SIM_DT } from "/Users/you/holographic-frame/character-lab/src/protocol";

const ACTION = (process.env.ACT ?? "paw_wave") as any;
const DUR = Number(process.env.DUR ?? 3);

it("diag", () => {
  const b = build(createCat);
  const inst: any = b.instance;
  const probe = new Probe(b.instance, b.holder, 7, STAGE_CM);
  const sm: any = probe.bodySampler;
  const g = probe.body.geometry;
  const idx = g.getIndex()!.array as ArrayLike<number>;
  const nTri = idx.length / 6; // first copy only
  const nor = g.getAttribute("normal");
  const nv = sm.vertexCount;
  const bindArea = new Float64Array(nTri);
  const base: Float32Array = sm.base;
  const tri = (P: ArrayLike<number>, t: number, out: number[]) => {
    const a = idx[t * 3]!, bb = idx[t * 3 + 1]!, c = idx[t * 3 + 2]!;
    const ux = P[bb * 3]! - P[a * 3]!, uy = P[bb * 3 + 1]! - P[a * 3 + 1]!, uz = P[bb * 3 + 2]! - P[a * 3 + 2]!;
    const vx = P[c * 3]! - P[a * 3]!, vy = P[c * 3 + 1]! - P[a * 3 + 1]!, vz = P[c * 3 + 2]! - P[a * 3 + 2]!;
    out[0] = uy * vz - uz * vy; out[1] = uz * vx - ux * vz; out[2] = ux * vy - uy * vx;
    return Math.hypot(out[0]!, out[1]!, out[2]!);
  };
  const tmp = [0, 0, 0];
  for (let t = 0; t < nTri; t++) bindArea[t] = tri(base, t, tmp);
  const sn = new Float32Array(nv * 3);
  const bones = b.instance.skeleton.bones;
  const domName = (v: number) => bones[sm.index[v * 4]]!.name + ":" + sm.weight[v * 4].toFixed(2) + (sm.weight[v * 4 + 1] > 0 ? "," + bones[sm.index[v * 4 + 1]]!.name + ":" + sm.weight[v * 4 + 1].toFixed(2) : "");
  const measure = (detail: boolean) => {
    probe.sync();
    probe.skin();
    const m: Float32Array = sm.boneMats;
    for (let v = 0; v < nv; v++) {
      const x = nor.getX(v), y = nor.getY(v), z = nor.getZ(v);
      let ox = 0, oy = 0, oz = 0;
      for (let k = 0; k < 4; k++) {
        const w = sm.weight[v * 4 + k];
        if (!w) continue;
        const o = sm.index[v * 4 + k] * 16;
        ox += w * (m[o]! * x + m[o + 4]! * y + m[o + 8]! * z);
        oy += w * (m[o + 1]! * x + m[o + 5]! * y + m[o + 9]! * z);
        oz += w * (m[o + 2]! * x + m[o + 6]! * y + m[o + 10]! * z);
      }
      sn[v * 3] = ox; sn[v * 3 + 1] = oy; sn[v * 3 + 2] = oz;
    }
    const P = sm.out as Float32Array;
    let flips = 0, flipArea = 0, squash = 0;
    const where: Record<string, number> = {};
    const list: string[] = [];
    for (let t = 0; t < nTri; t++) {
      const A = tri(P, t, tmp);
      let d = 0;
      for (let j = 0; j < 3; j++) {
        const v = idx[t * 3 + j]!;
        d += tmp[0]! * sn[v * 3]! + tmp[1]! * sn[v * 3 + 1]! + tmp[2]! * sn[v * 3 + 2]!;
      }
      if (A < 0.05 * bindArea[t]!) squash++;
      if (d < 0) {
        flips++;
        flipArea += A;
        const v = idx[t * 3]!;
        const key = bones[sm.index[v * 4]]!.name;
        where[key] = (where[key] ?? 0) + 1;
        if (detail && list.length < 400) list.push(`${(base[v * 3]! ).toFixed(2)},${base[v * 3 + 1]!.toFixed(2)},${base[v * 3 + 2]!.toFixed(2)} ${domName(v)}`);
      }
    }
    return { flips, flipArea, squash, where, list };
  };
  let t = 0;
  const step = (sec: number) => {
    const n = Math.round(sec / SIM_DT);
    for (let i = 0; i < n; i++) { t += SIM_DT; b.instance.update(t, SIM_DT); }
    b.holder.updateMatrixWorld(true);
  };
  step(3);
  const r0 = measure(false);
  console.log("rest", r0.flips, r0.flipArea.toFixed(4), r0.squash, JSON.stringify(r0.where));
  b.instance.play(ACTION);
  let worst = { f: -1, flips: -1 };
  for (let f = 0; f < DUR * 30; f++) {
    step(1 / 30);
    const r = measure(false);
    if (f % 6 === 0 || r.flips > worst.flips) console.log("t", (f / 30 + 1 / 30).toFixed(2), "flips", r.flips, "area", r.flipArea.toFixed(4), "squash", r.squash, JSON.stringify(r.where));
    if (r.flips > worst.flips) worst = { f, flips: r.flips };
  }
  console.log("worst at", ((worst.f + 1) / 30).toFixed(2), worst.flips);
  if (process.env.DETAIL) {
    // replay to the worst frame and list
    const b2 = build(createCat);
    void b2;
  }
  console.log("gestureSide", inst.brain.gestureSide, "k", inst.k);
});
