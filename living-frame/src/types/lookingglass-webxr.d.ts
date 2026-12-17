// @lookingglass/webxr 0.6.0 ships .d.ts files but its package.json "exports"
// map has no "types" entry (upstream issue #54), so TypeScript cannot find
// them. This declares the subset this project uses, copied from
// node_modules/@lookingglass/webxr/dist/LookingGlassConfig.d.ts and
// LookingGlassWebXRPolyfill.d.ts. The module exports only these two values;
// the InlineView enum is internal (0 swizzled, 1 center, 2 quilt).

declare module "@lookingglass/webxr" {
  export interface CalibrationValue {
    value: number;
  }

  export interface LookingGlassCalibration {
    configVersion: string;
    pitch: CalibrationValue;
    slope: CalibrationValue;
    center: CalibrationValue;
    viewCone: CalibrationValue;
    invView: CalibrationValue;
    verticalAngle: CalibrationValue;
    DPI: CalibrationValue;
    screenW: CalibrationValue;
    screenH: CalibrationValue;
    flipImageX: CalibrationValue;
    flipImageY: CalibrationValue;
    flipSubp: CalibrationValue;
    serial: string;
    subpixelCells: unknown[];
    CellPatternMode: CalibrationValue;
  }

  export interface ViewControlArgs {
    trackballX: number;
    trackballY: number;
    targetX: number;
    targetY: number;
    targetZ: number;
    targetDiam: number;
    /** radians */
    fovy: number;
    depthiness: number;
    /** 0 swizzled, 1 center, 2 quilt */
    inlineView: number;
    quiltResolution: { width: number; height: number } | null;
    columns: number | null;
    rows: number | null;
    subpixelMode: number;
    filterMode: number;
    gaussianSigma: number;
  }

  export interface LookingGlassConfigInstance extends EventTarget, ViewControlArgs {
    get calibration(): LookingGlassCalibration;
    set calibration(value: Partial<LookingGlassCalibration>);
    updateViewControls(value: Partial<ViewControlArgs> | undefined): void;
    readonly numViews: number;
    readonly quiltWidth: number;
    readonly quiltHeight: number;
    readonly framebufferWidth: number;
    readonly framebufferHeight: number;
    readonly tileWidth: number;
    readonly tileHeight: number;
    /** screenW / screenH from calibration */
    readonly aspect: number;
    /** radians: calibration viewCone * depthiness */
    readonly viewCone: number;
    popup: Window | null;
    lkgCanvas: HTMLCanvasElement | null;
    appCanvas: HTMLCanvasElement | null;
  }

  export const LookingGlassConfig: LookingGlassConfigInstance;

  export class LookingGlassWebXRPolyfill {
    constructor(cfg?: Partial<ViewControlArgs>);
    isPresenting: boolean;
    update(cfg: Partial<ViewControlArgs>): void;
  }
}
