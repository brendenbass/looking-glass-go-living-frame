/**
 * Fixed camera placement from the protocol: a 30° perspective camera orbiting the framing box at
 * the preset's azimuth and elevation, at the distance that fits the box in the given aspect. The
 * box is the contract's (`FRAMING` for contract 2 cats, `FRAMING_V3` for the walking cat's stage).
 */
import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { CAMERA_FOV_DEG, FRAMING, VIEW_DEFS, type Framing, type ViewId } from "../protocol";

export function makeCamera(): PerspectiveCamera {
  return new PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.5, 400);
}

export function cameraDistance(aspect: number, framing: Framing = FRAMING): number {
  const t = Math.tan(MathUtils.degToRad(CAMERA_FOV_DEG / 2));
  return Math.max(framing.halfHeight / t, framing.halfWidth / (t * aspect));
}

/** Places the camera for a preset; `extraAzimuthDeg` is the turntable offset. */
export function placeCamera(camera: PerspectiveCamera, view: ViewId, aspect: number, extraAzimuthDeg = 0, framing: Framing = FRAMING): void {
  const def = VIEW_DEFS[view];
  const d = cameraDistance(aspect, framing);
  const az = MathUtils.degToRad(def.azimuthDeg + extraAzimuthDeg);
  const el = MathUtils.degToRad(def.elevationDeg);
  const c = framingCenter(framing);
  camera.fov = CAMERA_FOV_DEG;
  camera.aspect = aspect;
  camera.position.set(c.x + d * Math.sin(az) * Math.cos(el), c.y + d * Math.sin(el), c.z + d * Math.cos(az) * Math.cos(el));
  camera.up.set(0, 1, 0);
  camera.lookAt(c);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

/** Centre of the framing box (what the camera looks at). */
export function framingCenter(framing: Framing = FRAMING): Vector3 {
  return new Vector3(...framing.center);
}
