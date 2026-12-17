import type { PersonObservation, ViewerState } from "../contract";

/**
 * Where a tracked person's head is, in scene coordinates (cm; +x the viewer's right, +y up,
 * +z out of the glass toward the room).
 *
 * The contract's angleDeg is positive when the person stands to their own right of the
 * display's centre line while facing it. Facing the display means facing -z, and the scene's
 * +x is the right-hand side of anyone facing the glass, so positive angleDeg is +x. elevationDeg
 * is positive above the centre line. Angles are measured from the display centre (the camera
 * is assumed to sit on the display; its yaw and pitch offsets are applied inside perception).
 *
 *   d = distance (cm), a = angleDeg, e = elevationDeg
 *   x = cx + d cos(e) sin(a),  y = cy + d sin(e),  z = cz + d cos(e) cos(a)
 */
export interface ViewerPointOptions {
  /** Display centre: the middle of the window on the glass, scene cm. */
  centre: { x: number; y: number; z: number };
  /** Used when the person's distance is unknown, metres. */
  defaultDistanceM: number;
  minDistanceM: number;
  maxDistanceM: number;
  /** Clamp on |angleDeg| and |elevationDeg| (a camera cannot see beyond its field anyway). */
  maxAngleDeg: number;
  maxElevationDeg: number;
}

export const DEFAULT_VIEWER_POINT_OPTIONS: ViewerPointOptions = {
  centre: { x: 0, y: 6.622, z: 0 },
  defaultDistanceM: 1.5,
  minDistanceM: 0.3,
  maxDistanceM: 6,
  maxAngleDeg: 80,
  maxElevationDeg: 60,
};

const RAD = Math.PI / 180;

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export function viewerWorldPoint(
  person: Pick<PersonObservation, "angleDeg" | "elevationDeg" | "distanceM">,
  opts: ViewerPointOptions,
  out: Point3,
): Point3 {
  const a = clamp(finiteOr(person.angleDeg, 0), -opts.maxAngleDeg, opts.maxAngleDeg) * RAD;
  const e = clamp(finiteOr(person.elevationDeg, 0), -opts.maxElevationDeg, opts.maxElevationDeg) * RAD;
  const dM = clamp(finiteOr(person.distanceM, opts.defaultDistanceM), opts.minDistanceM, opts.maxDistanceM);
  const d = dM * 100;
  const h = d * Math.cos(e);
  out.x = opts.centre.x + h * Math.sin(a);
  out.y = opts.centre.y + d * Math.sin(e);
  out.z = opts.centre.z + h * Math.cos(a);
  return out;
}

/**
 * The person the characters attend to: the contract's focusId when it names someone present,
 * else the first person facing the display, else the first person. Undefined when nobody is there.
 */
export function focusedPerson(state: Readonly<ViewerState>): PersonObservation | undefined {
  const people = state.people;
  if (people.length === 0) return undefined;
  if (state.focusId !== undefined) {
    for (let i = 0; i < people.length; i++) if (people[i]!.id === state.focusId) return people[i];
  }
  for (let i = 0; i < people.length; i++) if (people[i]!.facing) return people[i];
  return people[0];
}

function finiteOr(v: number | undefined, fallback: number): number {
  return v !== undefined && Number.isFinite(v) ? v : fallback;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
