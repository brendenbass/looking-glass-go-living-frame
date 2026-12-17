// The nativity's tests (nativity.test.ts) again, with the Mary made in Blender (`mary=blender`).
import { useFigures } from "../src/scene/figures/modelled";

await useFigures({ mary: "blender" });
await import("./nativity.test");
