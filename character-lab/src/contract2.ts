/**
 * Contract 2 (the ghost cat that sits or hovers on one spot), kept for entries that do not declare
 * `contractVersion = 3` (`entries/entry-a`, `entries/entry-b`). The bench shows them on the old
 * stage with the twelve old actions and checks them by exactly the old rules, so their reports and
 * sheets stay comparable with what was measured before contract 3.
 *
 * Contract 2 in short (the full text is in the git-less history: `character-lab/src/api.ts` before
 * the move to contract 3): centimetres, y up, floor y = 0, the cat centred on the y axis facing +z;
 * 7 cm from the lowest point of the body to the ear tips in the bind pose; the lowest point 0–2 cm
 * above the floor at rest and in idle; `body_1` within 10 % of the height of the y axis at rest,
 * within 50 % in motion, back within 10 % after 5 s of idle; required bones as in contract 3 minus
 * the hind paws; the twelve actions in `CONTRACT2_ACTIONS`. Structure, glow, motion continuity and
 * robustness rules are the same as in contract 3.
 */
import { CONTRACT2_ACTIONS, LAB_RULES, type Contract2Action } from "./api";

export { CONTRACT2_ACTIONS, type Contract2Action };

/** Contract 2 hover band at rest and at idle: lowest point of the body, centimetres above the floor. */
export const HOVER_BAND_CM = { min: 0, max: 2 } as const;

/** The window a contract 2 cat lives in, centred on the y axis. */
export const WINDOW_CM_V2 = { width: 7.45, height: 13.24 } as const;

/** Contract 2 required bones (no hind paws). */
export const REQUIRED_BONES_V2 = [
  "root",
  "body_1",
  "body_2",
  "head",
  "ear_l",
  "ear_r",
  "tail_1",
  "tail_2",
  "tail_3",
  "tail_4",
  "paw_l",
  "paw_r",
] as const;

/** Contract 2 limits (the shared ones are the same objects as in `LAB_RULES`). */
export const RULES_V2 = {
  ...LAB_RULES,
  bodyMaxWander: 0.5,
  bodyReturn: 0.1,
} as const;
