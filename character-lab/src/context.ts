/**
 * Builds the `EntryContext` handed to the factory. Shared by the viewer (real canvases) and the
 * checks (stub canvases), so both give entries exactly the same thing. The scene page builds it the
 * same way: `makeEntryContext(SEED, canvasFactory)` gives the bench's stage and target height.
 */
import { LAB_RULES, STAGE_CM, TARGET_HEIGHT_CM, type EntryContext, type StageInfo } from "./api";
import { createRandom } from "./random";

export interface ContextLog {
  canvases: number;
  canvasPixels: number;
}

export interface ContextOptions {
  /** Sitting height in centimetres (default `TARGET_HEIGHT_CM`, 7). */
  targetHeight?: number;
  /** The stage (default `STAGE_CM`: the Go's window, 8 cm deep). */
  stage?: StageInfo;
}

export function makeEntryContext(
  seed: number,
  canvasFactory: (width: number, height: number) => HTMLCanvasElement,
  log?: ContextLog,
  options: ContextOptions = {},
): EntryContext {
  const random = createRandom(seed);
  const s = options.stage ?? STAGE_CM;
  const stage: StageInfo = Object.freeze({ width: s.width, height: s.height, depth: s.depth });
  return Object.freeze({
    targetHeight: options.targetHeight ?? TARGET_HEIGHT_CM,
    stage,
    random: () => random(),
    createCanvas(width: number, height: number): HTMLCanvasElement {
      const w = Math.floor(width);
      const h = Math.floor(height);
      if (!(w >= 1 && h >= 1 && w <= LAB_RULES.maxCanvasSide && h <= LAB_RULES.maxCanvasSide)) {
        throw new Error(`createCanvas(${width}, ${height}): each side must be 1..${LAB_RULES.maxCanvasSide} px`);
      }
      if (log) {
        log.canvases += 1;
        log.canvasPixels += w * h;
      }
      return canvasFactory(w, h);
    },
  });
}
