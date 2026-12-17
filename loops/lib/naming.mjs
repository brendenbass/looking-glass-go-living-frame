// File names for one loop. Pure functions (unit-tested).
//
// Quilt files end in Looking Glass's own quilt suffix `_qs<columns>x<rows>a<aspect>` (the
// library's screenshot uses the same form: `hologram_qs11x6a0.5625.png`). The Go's OpenGlass
// player ignores the suffix and reads the sidecar instead, but Looking Glass's own tools read it,
// so it is kept. The codec goes before the suffix (two files cannot share one name), and nothing
// that is not a quilt carries the suffix.

/** A loop name: letters, digits, dash and underscore, starting with a letter or digit. */
export const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export function checkName(name) {
  if (typeof name !== "string" || !NAME_PATTERN.test(name)) {
    throw new Error(`bad --name "${name}": use letters, digits, - and _ (up to 64), starting with a letter or digit`);
  }
  return name;
}

/** The aspect of one view as the quilt suffix writes it: up to four decimals, no trailing zeros (0.5625). */
export function formatAspect(aspect) {
  if (!(aspect > 0) || !Number.isFinite(aspect)) throw new RangeError(`bad aspect ${aspect}`);
  return String(Math.round(aspect * 10_000) / 10_000);
}

/** `_qs11x6a0.5625` */
export function quiltSuffix(columns, rows, aspect) {
  if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns < 1 || rows < 1) throw new RangeError(`bad quilt ${columns}x${rows}`);
  return `_qs${columns}x${rows}a${formatAspect(aspect)}`;
}

/** Every output file name of one run (no folders). */
export function outputNames({ name, columns, rows, aspect, screenW = 1440, screenH = 2560 }) {
  checkName(name);
  const qs = quiltSuffix(columns, rows, aspect);
  const views = columns * rows;
  const flat = `${name}-interlaced-${views}v-${screenW}x${screenH}`;
  return {
    h264: `${name}-h264${qs}.mp4`,
    h265: `${name}-h265${qs}.mp4`,
    still: `${name}-frame0${qs}.png`,
    contactSheet: `${name}-${views}v-contact-sheet.png`,
    report: `${name}-${views}v-report.json`,
    log: `${name}-${views}v-run.log`,
    // The interlaced picture for this Go: shown as it is by the player (no sidecar).
    interlaced: `${flat}.mp4`,
    interlacedHq: `${flat}-hq.mp4`,
    interlaced444: `${flat}-444-reference.mp4`,
    // The same, padded on the right to a multiple of 64 pixels wide: what the Go plays without a
    // black flash between clips (see interlacedEncodeArgs "go").
    interlacedGo: `${name}-interlaced-${views}v-go-${Math.ceil(screenW / 64) * 64}x${screenH}.mp4`,
    // Double-wide (--wide): twice the screen's width, each column twice, colour at full width;
    // needs the go-player 0003 build and its {"finished": true, "repeat": N, "wide": 2} sidecar.
    interlacedGoWide: `${name}-interlaced-${views}v-go-wide-${2 * screenW}x${screenH}.mp4`,
    // The same double-wide picture in H.265 (--hevc), for the go-player 0005 build.
    interlacedGoWideHevc: `${name}-interlaced-${views}v-go-wide-hevc-${2 * screenW}x${screenH}.mp4`,
    interlacedStill: `${flat}-frame0.png`,
    // Lossless working files.
    masterQuilt: `${name}-${views}v-quilt-master.mkv`,
    rawInterlaced: `${name}-${views}v-interlaced-${screenW}x${screenH}-rgba-bottom-up.raw`,
    loopQuilt: `${name}-${views}v-quilt-loop.mkv`,
    loopInterlaced: `${name}-${views}v-interlaced-loop.mkv`,
  };
}
