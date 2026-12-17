// The nativity's tests (nativity.test.ts) again, with the Mary from Meshy (`mary=meshy`).
import { useFigures } from "../src/scene/figures/modelled";

await useFigures({ mary: "meshy" });
await import("./nativity.test");
