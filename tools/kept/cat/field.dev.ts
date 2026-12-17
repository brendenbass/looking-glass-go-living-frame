import { it } from "vitest";
import { Field } from "/Users/you/holographic-frame/character-lab/entries/ember/sdf";
import { PRIMS, CARVES } from "/Users/you/holographic-frame/character-lab/entries/ember/design";
it("field", () => {
  const f = new Field(PRIMS, CARVES);
  for (const y of [1.2, 1.3, 1.4, 1.5]) {
    const row: string[] = [];
    for (let z = -0.4; z <= 0.41; z += 0.1) row.push(f.value(-0.62, y, z).toFixed(2));
    console.log("x=-0.62 y", y, "z -0.4..0.4:", row.join(" "));
  }
  for (const y of [1.2, 1.3, 1.4, 1.5, 1.6]) {
    const row: string[] = [];
    for (let x = -0.4; x <= 0.41; x += 0.1) row.push(f.value(x, y, 0.55).toFixed(2));
    console.log("z=0.55 y", y, "x -0.4..0.4:", row.join(" "));
  }
});
