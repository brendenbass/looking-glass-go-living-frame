/**
 * Which way each modelled figure is made (PLAN-scene-tools.md, step 3), with `scene=nativity`:
 * `mary=code|blender|meshy`, and `child`, `joseph`, `shepherdStanding`, `shepherdKneeling`,
 * `kingGold`, `kingFrankincense`, `kingMyrrh`, `angel`, `ox`, `donkey`, `camel`, `sheep` (all three)
 * and `lamb` `=code|meshy`; `figures=code|meshy` sets them all at once, but for the ox and the donkey
 * (NOT_IN_MESHY_SET); a figure's own setting wins.
 * `code` (the default) is today's figure, built in code in nativity.ts, and draws today's picture
 * byte for byte; `blender` and `meshy` put the modelled figure in its place
 * (src/scene/figures/modelled.ts). Pure, so the page's settings can read it without the scene.
 */
export const FIGURE_IDS = ["mary", "child", "joseph", "shepherdStanding", "shepherdKneeling", "kingGold", "kingFrankincense", "kingMyrrh", "angel", "ox", "donkey", "camel", "sheep", "lamb"] as const;
export type FigureId = (typeof FIGURE_IDS)[number];

export const FIGURE_PARAMS = ["figures", ...FIGURE_IDS] as const;

export const FIGURE_SOURCES = ["code", "blender", "meshy"] as const;
export type FigureSource = (typeof FIGURE_SOURCES)[number];

/** The ways each figure can be made. */
export const SOURCES_OF: Readonly<Record<FigureId, readonly FigureSource[]>> = Object.fromEntries(
  FIGURE_IDS.map((id) => [id, id === "mary" ? ["code", "blender", "meshy"] : ["code", "meshy"]]),
) as unknown as Record<FigureId, readonly FigureSource[]>;

export type FigureChoice = Record<FigureId, FigureSource>;

/**
 * Left out of `figures=meshy`: Meshy's ox and donkey lie and stand long, their heads forward, and at
 * the layout's places and heights their muzzles come over the Child (N1 asks 0.15 cm; they are
 * 0.0002 and 0.0006 away in the centre view). `ox=meshy` and `donkey=meshy` still show them.
 */
export const NOT_IN_MESHY_SET: readonly FigureId[] = ["ox", "donkey"];

export const DEFAULT_FIGURES: Readonly<FigureChoice> = Object.fromEntries(FIGURE_IDS.map((id) => [id, "code"])) as unknown as FigureChoice;

/**
 * The figures' settings from the address (`get` reads one parameter). Without `scene=nativity`
 * (`nativity` false) a setting is refused with a warning; a bad value is refused, never guessed.
 */
export function parseFigureParams(get: (key: string) => string | null, nativity: boolean): { figures: FigureChoice; warnings: string[] } {
  const figures: FigureChoice = { ...DEFAULT_FIGURES };
  const warnings: string[] = [];
  const all = get("figures");
  if (all !== null) {
    if (!nativity) warnings.push(`ignored figures=${all} (needs scene=nativity)`);
    else if (all === "code" || all === "meshy") for (const id of FIGURE_IDS) figures[id] = all === "meshy" && NOT_IN_MESHY_SET.includes(id) ? "code" : all;
    else warnings.push(`ignored figures=${all} (use code, meshy)`);
  }
  for (const id of FIGURE_IDS) {
    const raw = get(id);
    if (raw === null) continue;
    if (!nativity) warnings.push(`ignored ${id}=${raw} (needs scene=nativity)`);
    else if ((SOURCES_OF[id] as readonly string[]).includes(raw)) figures[id] = raw as FigureSource;
    else warnings.push(`ignored ${id}=${raw} (use ${SOURCES_OF[id].join(", ")})`);
  }
  return { figures, warnings };
}
