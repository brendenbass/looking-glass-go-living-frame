import { it } from "vitest";
import { buildRaw } from "/Users/you/holographic-frame/character-lab/entries/ember/build";

it("weights", () => {
  const raw = buildRaw();
  const b = raw.body;
  const n = b.position.length / 3;
  const names = raw.boneNames;
  const front = (nm: string) => /^(arm|forearm|paw)_r$/.test(nm);
  const hind = (nm: string) => /^(thigh|shin|foot|hind_paw)_r$/.test(nm);
  let mixed = 0, frontAny = 0;
  const rows: string[] = [];
  for (let v = 0; v < n; v++) {
    let f = 0, h = 0, c = 0;
    for (let k = 0; k < 4; k++) {
      const w = b.skinWeight[v * 4 + k]!;
      const nm = names[b.skinIndex[v * 4 + k]!]!;
      if (front(nm)) f += w; else if (hind(nm)) h += w; else c += w;
    }
    if (f > 0.02) frontAny++;
    if (f > 0.05 && h > 0.05) {
      mixed++;
      if (rows.length < 60) rows.push(`(${[0, 1, 2].map((a) => b.position[v * 3 + a]!.toFixed(2)).join(",")}) f=${f.toFixed(2)} h=${h.toFixed(2)} c=${c.toFixed(2)}`);
    }
  }
  console.log("vertices", n, "with right-front weight", frontAny, "mixed right front+hind", mixed);
  console.log(rows.join("\n"));
  // front-leg weight on the core: vertices whose position is inside the belly band (y 1.4..2.0, |x|<0.45)
  let belly = 0;
  for (let v = 0; v < n; v++) {
    const x = b.position[v * 3]!, y = b.position[v * 3 + 1]!;
    if (Math.abs(x) > 0.45 || y < 1.3) continue;
    let f = 0;
    for (let k = 0; k < 4; k++) if (/^(arm|forearm|paw)_[lr]$/.test(names[b.skinIndex[v * 4 + k]!]!)) f += b.skinWeight[v * 4 + k]!;
    if (f > 0.1) belly++;
  }
  console.log("midline vertices (|x|<0.45, y>1.3) with >0.1 front-leg weight", belly);
});

it("bridges", () => {
  const raw = buildRaw();
  const b = raw.body;
  const n = b.position.length / 3;
  const names = raw.boneNames;
  const limb = (v: number) => {
    const acc: Record<string, number> = {};
    for (let k = 0; k < 4; k++) {
      const nm = names[b.skinIndex[v * 4 + k]!]!;
      const g = /^(arm|forearm|paw)_l$/.test(nm) ? "FL" : /^(arm|forearm|paw)_r$/.test(nm) ? "FR" : /^(thigh|shin|foot|hind_paw)_l$/.test(nm) ? "HL" : /^(thigh|shin|foot|hind_paw)_r$/.test(nm) ? "HR" : "C";
      acc[g] = (acc[g] ?? 0) + b.skinWeight[v * 4 + k]!;
    }
    return acc;
  };
  const L = Array.from({ length: n }, (_, v) => limb(v));
  const pairs: Record<string, number> = {};
  for (let t = 0; t < b.index.length / 3; t++) {
    const vs = [b.index[t * 3]!, b.index[t * 3 + 1]!, b.index[t * 3 + 2]!];
    for (const [A, B] of [["FR", "HR"], ["FL", "HL"], ["FL", "FR"]] as const) {
      const hasA = vs.some((v) => (L[v]![A] ?? 0) > 0.4), hasB = vs.some((v) => (L[v]![B] ?? 0) > 0.4);
      if (hasA && hasB) pairs[A + "-" + B] = (pairs[A + "-" + B] ?? 0) + 1;
    }
  }
  console.log("triangles", b.index.length / 3, "vertices", n, "bridge triangles (a vertex >0.4 on each limb):", JSON.stringify(pairs));
});
