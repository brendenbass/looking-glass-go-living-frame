import { it } from "vitest";
import { createCat } from "/Users/you/holographic-frame/character-lab/entries/ember/index";
import { build } from "/Users/you/holographic-frame/character-lab/checks/common";
import { Probe } from "/Users/you/holographic-frame/character-lab/checks/run3";
import { STAGE_CM } from "/Users/you/holographic-frame/character-lab/src/api";
import { SIM_DT } from "/Users/you/holographic-frame/character-lab/src/protocol";
import { render } from "./raster";

const OUT = "/tmp/scratchpad/cat-tap/snap";
const ACTION = (process.env.ACT ?? "paw_wave") as any;
const TIMES = (process.env.TIMES ?? "1.2").split(",").map(Number);
const YAWS = (process.env.YAWS ?? "0,-25,25").split(",").map(Number);
const PITCH = Number(process.env.PITCH ?? 0);
const LABEL = process.env.LABEL ?? "x";

it("snap", () => {
  const b = build(createCat);
  const probe = new Probe(b.instance, b.holder, 7, STAGE_CM);
  const sm: any = probe.bodySampler;
  const g = probe.body.geometry;
  const idx = g.getIndex()!.array as ArrayLike<number>;
  const nTri = idx.length / 6;
  const nor = g.getAttribute("normal");
  const nv = sm.vertexCount;
  const bones = b.instance.skeleton.bones;
  const tag = new Uint8Array(nv);
  for (let v = 0; v < nv; v++) {
    const n = bones[sm.index[v * 4]]!.name;
    tag[v] = /^(arm|forearm)_r/.test(n) ? 2 : /^paw_r/.test(n) ? 3 : /^(arm|forearm|paw)_l/.test(n) ? 5 : /thigh|shin|foot|hind/.test(n) ? 4 : /body_3/.test(n) ? 1 : 0;
  }
  const sn = new Float32Array(nv * 3);
  const skin = () => {
    b.holder.updateMatrixWorld(true);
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
    return { P: sm.out as Float32Array, N: sn, idx, nTri, tag };
  };
  let t = 0;
  const step = (sec: number) => {
    const n = Math.round(sec / SIM_DT);
    for (let i = 0; i < n; i++) { t += SIM_DT; b.instance.update(t, SIM_DT); }
  };
  step(3);
  const inst: any = b.instance;
  const btn = ACTION === "tap" ? inst.tapButton() : null;
  if (btn) console.log("button", JSON.stringify(btn, (k, v) => typeof v === "number" ? +v.toFixed(3) : v));
  if (ACTION === "tap") inst.playExtra("tap"); else b.instance.play(ACTION);
  let at = 0;
  for (const T of TIMES) {
    step(T - at);
    at = T;
    const s = skin();
    if (btn) {
      const paw = b.instance.skeleton.bones.find((x) => x.name === btn.paw)!;
      b.holder.updateMatrixWorld(true);
      const w = paw.getWorldPosition(new (paw.position.constructor as any)());
      const loc = inst.root.worldToLocal(w.clone());
      console.log("t", T.toFixed(2), "paw", [loc.x, loc.y, loc.z].map((v: number) => v.toFixed(3)).join(","), "d to button", Math.hypot(loc.x - btn.x, loc.z - btn.z).toFixed(3), "reach", inst.solver.reach.map((r: number) => r.toFixed(2)).join(","), "action", b.instance.currentAction());
    }
    for (const yaw of YAWS) {
      const r = process.env.ZOOM ? render(s, `${OUT}/${LABEL}-${ACTION}-${T.toFixed(2)}-y${yaw}-p${PITCH}-zoom.png`, yaw, PITCH, 200, (() => { const z = (process.env.ZOOMBOX ?? "-1.0,2.6,2.8,3.2").split(",").map(Number); return { cx: z[0]!, cy: z[1]!, w: z[2]!, h: z[3]! }; })()) : render(s, `${OUT}/${LABEL}-${ACTION}-${T.toFixed(2)}-y${yaw}-p${PITCH}.png`, yaw, PITCH, 60);
      if (process.env.BAD) {
        const seen = new Set<number>();
        for (const [tri, px] of [...r.bad.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)) {
          const parts: string[] = [];
          for (let j = 0; j < 3; j++) {
            const v = idx[tri * 3 + j]!;
            if (seen.has(v)) continue;
            seen.add(v);
            const w: string[] = [];
            for (let k = 0; k < 4; k++) if (sm.weight[v * 4 + k] > 0) w.push(bones[sm.index[v * 4 + k]]!.name + "=" + sm.weight[v * 4 + k].toFixed(2));
            parts.push(`v${v} bind(${[0, 1, 2].map((a) => sm.base[v * 3 + a].toFixed(2)).join(",")}) n(${[0, 1, 2].map((a) => nor.getComponent(v, a).toFixed(2)).join(",")}) ${w.join(" ")}`);
          }
          console.log("tri", tri, "px", px, "\n   " + parts.join("\n   "));
        }
      }
      console.log(LABEL, ACTION, T.toFixed(2), "yaw", yaw, "folds", r.folds, "holes", r.holes, "invertedShade", r.inv, JSON.stringify(r.box));
    }
  }
});
