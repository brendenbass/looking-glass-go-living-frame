// Scratch: where the cat reaches at the side spots (sit, lie, tap), for choosing the show's layout.
import { describe, it } from "vitest";
import type { EntryModule } from "/Users/you/holographic-frame/character-lab/src/api";
import { createStubCanvas } from "/Users/you/holographic-frame/character-lab/checks/canvas-stub";
import { makeEntryContext } from "/Users/you/holographic-frame/character-lab/src/context";
import { SEED, SIM_DT } from "/Users/you/holographic-frame/character-lab/src/protocol";



describe("scratch", () => {
  it("bounds", async () => {
    const mod = (await import("/Users/you/holographic-frame/character-lab/entries/ember/index.ts")) as unknown as EntryModule;
    const cat = mod.createCat(makeEntryContext(SEED, createStubCanvas, undefined, { targetHeight: 7, stage: { width: 7.45, height: 13.24, depth: 8 } })) as any;
    let t = 0;
    const run = (s: number, each?: () => void) => {
      for (let i = 0, n = Math.round(s / SIM_DT); i < n; i++) {
        t += SIM_DT;
        cat.update(t, SIM_DT);
        each?.();
      }
    };
    const meshes: any[] = [];
    cat.root.traverse((o: any) => { if (o.isSkinnedMesh) meshes.push(o); });
    const body = meshes[0];
    const v = cat.root.position.clone();
    const bands = () => {
      cat.root.updateMatrixWorld(true);
      body.skeleton.update();
      const pos = body.geometry.getAttribute("position");
      const B: Record<string, number[]> = {};
      for (let i = 0; i < pos.count; i++) {
        body.getVertexPosition(i, v);
        v.applyMatrix4(body.matrixWorld);
        const band = Math.min(7, Math.max(0, Math.floor(v.y)));
        const b = (B[band] ??= [Infinity, -Infinity, Infinity, -Infinity]);
        b[0] = Math.min(b[0], v.x); b[1] = Math.max(b[1], v.x); b[2] = Math.min(b[2], v.z); b[3] = Math.max(b[3], v.z);
      }
      return Object.entries(B).map(([k, b]) => `y${k}: x ${b[0].toFixed(2)}..${b[1].toFixed(2)} z ${b[2].toFixed(2)}..${b[3].toFixed(2)}`).join("\n");
    };
    const grid = (label: string) => {
      cat.root.updateMatrixWorld(true);
      body.skeleton.update();
      const pos = body.geometry.getAttribute("position");
      const lo = new Set<string>(), hi = new Set<string>();
      for (let i = 0; i < pos.count; i++) {
        body.getVertexPosition(i, v);
        v.applyMatrix4(body.matrixWorld);
        const key = `${Math.floor(v.x / 0.25)},${Math.floor(-v.z / 0.25)}`;
        (v.y < 2.5 ? lo : hi).add(key);
      }
      const rows: string[] = [label + "  (cols x -3.75..3.75 step .25; rows z 0..-8; # low<2.5, o high, @ both)"];
      for (let r = 0; r < 32; r++) {
        let line = "";
        for (let c = -15; c < 15; c++) { const k = `${c},${r}`; const a = lo.has(k), b = hi.has(k); line += a && b ? "@" : a ? "#" : b ? "o" : "."; }
        rows.push(`z-${(r * 0.25).toFixed(2).padStart(5)} ${line}`);
      }
      return rows.join("\n");
    };
    const paws = () => {
      cat.root.updateMatrixWorld(true);
      return cat.skeleton.bones.filter((b: any) => /paw/.test(b.name)).map((b: any) => { b.getWorldPosition(v); return `${b.name} ${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`; }).join(" | ");
    };
    const side = process.env.SIDE ?? "right";
    console.log("RESET home\n" + bands());
    cat.play(side === "right" ? "go_right" : "go_left");
    run(9);
    console.log(`SIT ${side} ${cat.currentAction()}\n` + bands() + "\n" + paws());
    console.log("button", JSON.stringify(cat.tapButton()));
    console.log(grid("GRID SIT"));
    cat.play("curl_sleep");
    run(8);
    console.log(`LIE ${cat.currentAction()}\n` + bands() + "\n" + paws());
    console.log(grid("GRID LIE"));
    cat.play("wake");
    run(4);
    console.log(`WOKE ${cat.currentAction()}\n` + bands() + "\n" + paws());
    console.log("button", JSON.stringify(cat.tapButton()));
  });
});
