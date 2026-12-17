import type { LookingGlassCalibration } from "@lookingglass/webxr";

/**
 * The Go's calibration as Bridge reported it, saved in
 * src/calibration/saved-calibration.json. Bridge reads calibration from the
 * Go's USB volume; when that volume stops responding Bridge reports no device,
 * so the page falls back to this file instead of approximate values.
 */
export interface SavedCalibration {
  source: string;
  serial: string;
  /** Every field the installed library's calibration type (0.6.0) expects. */
  calibration: LookingGlassCalibration;
}

type Value = { value: number };
interface SavedFile {
  source?: string;
  calibration?: Record<string, unknown>;
}

// A glob, not a plain import, so a missing file leaves an empty map (and the
// page falls back to simulated values) instead of failing the build.
const files = import.meta.glob<SavedFile>("./calibration/saved-calibration.json", { eager: true, import: "default" });

function num(cal: Record<string, unknown>, key: string): Value {
  const field = cal[key] as { value?: unknown } | undefined;
  if (!field || typeof field.value !== "number" || !Number.isFinite(field.value)) {
    throw new Error(`saved calibration: ${key} missing or not a number`);
  }
  return { value: field.value };
}

/** The saved calibration, or null if the file is missing or malformed. */
export function loadSavedCalibration(): SavedCalibration | null {
  const file = Object.values(files)[0];
  const cal = file?.calibration;
  if (!cal || typeof cal["serial"] !== "string") return null;
  try {
    return {
      source: file.source ?? "saved-calibration.json",
      serial: cal["serial"],
      calibration: {
        configVersion: typeof cal["configVersion"] === "string" ? cal["configVersion"] : "1.0",
        serial: cal["serial"],
        pitch: num(cal, "pitch"),
        slope: num(cal, "slope"),
        center: num(cal, "center"),
        viewCone: num(cal, "viewCone"),
        invView: num(cal, "invView"),
        verticalAngle: num(cal, "verticalAngle"),
        DPI: num(cal, "DPI"),
        screenW: num(cal, "screenW"),
        screenH: num(cal, "screenH"),
        flipImageX: num(cal, "flipImageX"),
        flipImageY: num(cal, "flipImageY"),
        flipSubp: num(cal, "flipSubp"),
        // Bridge sent neither for the Go; these are the library's own defaults
        // (no sub-pixel cells means its shader uses the plain `subp` path).
        subpixelCells: [],
        CellPatternMode: { value: 0 },
        // "fringe" is in the file but not in 0.6.0's calibration type or shader.
      },
    };
  } catch (err) {
    console.warn(err);
    return null;
  }
}
