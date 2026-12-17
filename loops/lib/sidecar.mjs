// The sidecar the Go's OpenGlass player reads beside a quilt file: `<full media file name>.json`.
//
// Form confirmed by the code read of OpenGlass's lkg-player (`lkg-player/src/config.c` L244-356,
// notes: research_notes/OpenGlass code read 2026-11-30.md, section 2.3):
//   top level:            "movie": true for a quilt video (without it a video is taken for a
//                          still and fails); optional zoom, position_x, position_y, focus,
//                          invertViews, viewOrderReversed (not written: their defaults are right)
//   "quilt_settings":      viewX (columns, required), viewY (rows, required),
//                          viewTotal (optional, default viewX * viewY), aspect (optional, default 0.5625)
// View 0 is at the bottom left, rows counted from the bottom (renderer.c L339-348), which is how
// the loop maker lays out its quilts. A flat (non-quilt) file must have NO sidecar.
//
// Everything about the schema is in `quiltSidecar` below, so a correction is one place.

import { writeFileSync, existsSync, rmSync } from "node:fs";

/**
 * @param {{columns: number, rows: number, views?: number, aspect: number, movie: boolean, repeat?: number}} q
 */
export function quiltSidecar({ columns, rows, views = columns * rows, aspect, movie, repeat }) {
  if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns < 1 || rows < 1 || columns > 1024 || rows > 1024) throw new RangeError(`bad quilt ${columns}x${rows}`);
  if (!Number.isInteger(views) || views < 1 || views > columns * rows) throw new RangeError(`bad view count ${views} for ${columns}x${rows}`);
  if (!(aspect > 0)) throw new RangeError(`bad aspect ${aspect}`);
  // "repeat": our Go player plays a video clip that many times in a row (go-player/README.md).
  if (repeat !== undefined && (!movie || !Number.isInteger(repeat) || repeat < 1 || repeat > 10000)) throw new RangeError(`bad repeat ${repeat} (a whole number from 1, videos only)`);
  return {
    ...(movie ? { movie: true } : {}),
    quilt_settings: { viewX: columns, viewY: rows, viewTotal: views, aspect },
    ...(repeat !== undefined ? { repeat } : {}),
  };
}

export function sidecarPath(mediaPath) {
  return `${mediaPath}.json`;
}

/** Writes `<mediaPath>.json` and returns its path. */
export function writeSidecar(mediaPath, quilt) {
  const path = sidecarPath(mediaPath);
  writeFileSync(path, JSON.stringify(quiltSidecar(quilt), null, 2) + "\n");
  return path;
}

/** A flat file is shown as it is only without a sidecar: removes a stale one. Returns true if one was removed. */
export function removeSidecar(mediaPath) {
  const path = sidecarPath(mediaPath);
  if (!existsSync(path)) return false;
  rmSync(path);
  return true;
}
