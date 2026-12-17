// The nativity's tests (nativity.test.ts) again, with the figures from Meshy (`figures=meshy`: all but
// the ox and the donkey), except two wise men. Meshy's gold king holds his casket 0.04 cm in front of
// the glass in the window's outer fifth, and he hides 6 % of the frankincense king in view 8: both
// rules of today's first layout (nativity.test.ts: the outer fifth; every person whole in views 8 to
// 57) that the skill's W5 and W8 replaced on 15 Dec. modelledFigures.test.ts checks the three wise
// men from Meshy against W5 and W8 instead.
import { parseFigureParams } from "../src/scene/figures/figureParams";
import { useFigures } from "../src/scene/figures/modelled";

await useFigures({ ...parseFigureParams((k) => (k === "figures" ? "meshy" : null), true).figures, kingGold: "code", kingFrankincense: "code" });
await import("./nativity.test");
