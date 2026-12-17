/**
 * Camera geometry. Pinhole model, principal point at the image centre, square pixels,
 * lens distortion ignored (a degree or two of error near the edges of a normal webcam).
 *
 * Sign convention (from shared/protocol.ts): angleDeg is positive when the person stands to
 * THEIR OWN RIGHT of the display's centre line while facing the display.
 *
 * Derivation for an unmirrored camera sitting at the display and facing the viewer:
 *  - An unmirrored frame shows the scene as the camera sees it, so the camera's left is the
 *    image's left (small x).
 *  - A viewer facing the camera has their right on the camera's left.
 *  - So a viewer at their own right appears at small x, and angleDeg = -atan(offset from
 *    centre / focal length). A mirrored (selfie) frame flips the sign.
 */

const DEG = 180 / Math.PI;
const RAD = Math.PI / 180;

/** Focal length in pixels from the horizontal field of view. */
export function focalLengthPx(imageWidthPx: number, horizontalFovDeg: number): number {
  return imageWidthPx / 2 / Math.tan((horizontalFovDeg * RAD) / 2);
}

/**
 * Horizontal angle in the contract's convention from a normalised image x (0 = left edge of
 * the delivered frame, 1 = right edge).
 */
export function angleFromNormalizedX(
  xNorm: number,
  horizontalFovDeg: number,
  mirrored: boolean,
  yawOffsetDeg = 0,
): number {
  // Offset from centre in units of the focal length; independent of the pixel width.
  const t = (xNorm - 0.5) * 2 * Math.tan((horizontalFovDeg * RAD) / 2);
  const cameraRight = Math.atan(t) * DEG; // positive = toward the image's right edge
  return (mirrored ? cameraRight : -cameraRight) + yawOffsetDeg;
}

/** Inverse of angleFromNormalizedX (used by tests and the synthetic generator). */
export function normalizedXFromAngle(
  angleDeg: number,
  horizontalFovDeg: number,
  mirrored: boolean,
  yawOffsetDeg = 0,
): number {
  const cameraRight = mirrored ? angleDeg - yawOffsetDeg : -(angleDeg - yawOffsetDeg);
  return 0.5 + Math.tan(cameraRight * RAD) / (2 * Math.tan((horizontalFovDeg * RAD) / 2));
}

/**
 * Vertical field of view implied by the horizontal one and the frame's aspect ratio
 * (square pixels, same pinhole).
 */
export function verticalFovDeg(horizontalFovDeg: number, imageWidth: number, imageHeight: number): number {
  return 2 * Math.atan(Math.tan((horizontalFovDeg * RAD) / 2) * (imageHeight / imageWidth)) * DEG;
}

/**
 * Elevation of an image point above the camera's centre line, in degrees (positive = above),
 * plus the camera's tilt. Pinhole with square pixels, so the vertical focal length equals the
 * horizontal one. It is a yaw-then-pitch elevation: the angle above the horizontal plane
 * measured along the direction to the point, which is what a head that first turns by
 * angleDeg and then tilts needs. Off to the side this is slightly smaller than the raw
 * vertical image angle (by the cosine of the horizontal angle). An estimate: no lens
 * distortion, and the tilt is simply added.
 */
export function elevationFromNormalized(
  xNorm: number,
  yNorm: number,
  imageWidth: number,
  imageHeight: number,
  horizontalFovDeg: number,
  pitchOffsetDeg = 0,
): number {
  const f = focalLengthPx(imageWidth, horizontalFovDeg);
  const X = (xNorm - 0.5) * imageWidth;
  const Y = (0.5 - yNorm) * imageHeight; // image y grows downward
  return Math.atan2(Y, Math.hypot(X, f)) * DEG + pitchOffsetDeg;
}

/** Distance in metres of an object of known real size that spans `sizePx` pixels. */
export function distanceFromSize(sizePx: number, realSizeM: number, focalPx: number): number {
  return (realSizeM * focalPx) / sizePx;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Round to a fixed number of decimals (for wire-friendly numbers); never returns -0. */
export function roundTo(v: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f || 0;
}
