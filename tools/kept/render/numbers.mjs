// Number-range check: the font's ink widths and the size weather.ts would give each text (same maths as buildFace).
import { readFileSync } from "node:fs";
import { Font } from "/Users/you/holographic-frame/living-frame/node_modules/three/examples/jsm/loaders/FontLoader.js";
const L = await import("/Users/you/holographic-frame/living-frame/src/scene/weatherLayout.ts");
const font = new Font(JSON.parse(readFileSync("/Users/you/holographic-frame/living-frame/src/scene/fonts/droid_sans_bold.typeface.json", "utf8")));
const ink = (t, s = 1) => { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const sh of font.generateShapes(t, s)) for (const p of sh.getPoints(6)) { a = Math.min(a, p.x); b = Math.max(b, p.x); c = Math.min(c, p.y); d = Math.max(d, p.y); } return { minX: a, maxX: b, minY: c, maxY: d }; };
const ref = ink("88"); const refInk = ref.maxX - ref.minX;
const g = ink("°", 0.55);
const W = L.WINDOW_WIDTH_CM;
console.log("hasGlyph '-':", !!font.data.glyphs["-"], " U+2212:", !!font.data.glyphs["−"]);
for (const t of [5, 0, -5, 72, 99, -12, -99, 100, 101, 108, 115, 199]) {
  const text = L.temperatureText(t);
  const d = ink(text);
  const textInk = d.maxX - d.minX + 0.06 + (g.maxX - g.minX);
  const size = L.numberFontSize(refInk, textInk);
  const full = textInk * size;
  console.log(`${String(t).padStart(4)}: "${text}°" font ${size.toFixed(3)} cm (${(100 * size / L.numberFontSize(refInk, refInk)).toFixed(0)} % of the two-digit size), digits ${(100 * (d.maxX - d.minX) * size / W).toFixed(0)} % of the width, whole text ${(100 * full / W).toFixed(0)} %, height ${((d.maxY - d.minY) * size).toFixed(2)} cm`);
}
const minus = ink("-"); console.log("minus ink", (minus.maxX - minus.minX).toFixed(3), "x", (minus.maxY - minus.minY).toFixed(3), "of an em; digit 8 height", (ref.maxY - ref.minY).toFixed(3));
