#!/usr/bin/env node
// Turns a modelled figure's GLB into a data module the page imports (no GLB is fetched at run time).
//
//   node living-frame/figures/glb-to-figure.mjs <figure.glb> <out.ts> <EXPORT_NAME> [source note] [--anchors <file.json>]
//
// The GLB comes from Blender's glTF exporter with the plain `gltf` preset: one mesh, in the figure's
// own frame (feet on y = 0, facing +z, cm), with POSITION, NORMAL and COLOR_0. COLOR_0 is linear
// RGB (the glTF rule, and what Blender writes; `.claude/skills/BLENDER-SKILLS.md`): it is copied as
// it is, never converted, so the page must not convert it either (`modelled.ts`; tested in
// `test/modelledFigures.test.ts`). Quantised: positions to 16 bits over the figure's box, normals to
// 8 bits a component, colours to 16 bits linear, indices 16 bits (32 above 65,535 vertices); each
// array little-endian, base64. `--anchors` adds named points in the figure's frame (a hand that holds
// a staff drawn in code), as the prepare script found them; its file may also name marked parts
// ({ "anchors": {...}, "marks": ["muzzle", ...] }): the GLB's `_MARK` attribute (0 none, 1 the
// first name, ...) then orders the vertices so each part is one run, written as `marks`
// ({ name: [first, end) }), for the scene's checks (a muzzle) and its motion (a head that grazes).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";

const argv = process.argv.slice(2);
const ai = argv.indexOf("--anchors");
const anchorsPath = ai >= 0 ? argv[ai + 1] : null;
if (ai >= 0) argv.splice(ai, 2);
const [glbPath, outPath, exportName, note = ""] = argv;
if (!glbPath || !outPath || !exportName) {
  console.error("usage: glb-to-figure.mjs <figure.glb> <out.ts> <EXPORT_NAME> [source note] [--anchors <file.json>]");
  process.exit(2);
}
const anchorFile = anchorsPath ? JSON.parse(readFileSync(anchorsPath, "utf8")) : null;
const anchors = anchorFile && anchorFile.anchors ? anchorFile.anchors : anchorFile;
const markNames = anchorFile && Array.isArray(anchorFile.marks) ? anchorFile.marks : [];
for (const [k, v] of Object.entries(anchors ?? {})) {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite)) throw new Error(`anchor ${k}: expected [x, y, z]`);
}
const MAX_BYTES = 300 * 1024;

const buf = readFileSync(glbPath);
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
const dv = new DataView(ab);
if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) throw new Error(`${glbPath}: not a GLB 2.0`);
const jsonLen = dv.getUint32(12, true);
const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 20, jsonLen)));
const binStart = 20 + jsonLen + 8;
if ((doc.meshes ?? []).length !== 1 || doc.meshes[0].primitives.length !== 1) throw new Error("expected one mesh with one primitive");
for (const n of doc.nodes ?? []) {
  if (n.translation || n.rotation || n.scale || n.matrix) throw new Error(`node ${n.name}: a transform on the node (expected the figure's own frame in the vertices)`);
}
const prim = doc.meshes[0].primitives[0];
if ((prim.mode ?? 4) !== 4) throw new Error("expected triangles");

const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const ARR = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const MAXV = { 5121: 255, 5123: 65535 };
function read(name, accIndex) {
  if (accIndex === undefined) throw new Error(`no ${name}`);
  const a = doc.accessors[accIndex];
  const bv = doc.bufferViews[a.bufferView];
  const n = SIZE[a.type];
  const T = ARR[a.componentType];
  if (!T) throw new Error(`${name}: component type ${a.componentType}`);
  const stride = bv.byteStride || n * T.BYTES_PER_ELEMENT;
  const out = new Float64Array(a.count * n);
  for (let i = 0; i < a.count; i++) {
    const off = binStart + (bv.byteOffset || 0) + (a.byteOffset || 0) + i * stride;
    for (let k = 0; k < n; k++) {
      const v = T === Float32Array ? dv.getFloat32(off + k * 4, true) : T === Uint16Array ? dv.getUint16(off + k * 2, true) : T === Uint32Array ? dv.getUint32(off + k * 4, true) : dv.getUint8(off + k);
      out[i * n + k] = a.normalized ? v / MAXV[a.componentType] : v;
    }
  }
  return { values: out, n, count: a.count, accessor: a };
}

const P = read("POSITION", prim.attributes.POSITION);
const N = read("NORMAL", prim.attributes.NORMAL);
const C = read("COLOR_0", prim.attributes.COLOR_0);
const I = read("indices", prim.indices);
const count = P.count;
// marked parts: the vertices reordered so each part is one run (the unmarked first)
let order = Array.from({ length: count }, (_, i) => i);
const marks = {};
if (markNames.length) {
  const M = read("_MARK", prim.attributes._MARK);
  const markOf = (i) => Math.round(M.values[i]);
  order.sort((a, b) => markOf(a) - markOf(b) || a - b);
  markNames.forEach((name, k) => {
    const first = order.findIndex((i) => markOf(i) === k + 1);
    if (first < 0) throw new Error(`no vertex marked ${name}`);
    let end = first;
    while (end < count && markOf(order[end]) === k + 1) end++;
    marks[name] = [first, end];
  });
}
const newIndex = new Int32Array(count);
order.forEach((old, i) => { newIndex[old] = i; });
const take = (A) => {
  const out = new Float64Array(A.values.length);
  order.forEach((old, i) => { for (let k = 0; k < A.n; k++) out[i * A.n + k] = A.values[old * A.n + k]; });
  return { ...A, values: out };
};
if (markNames.length) {
  Object.assign(P, take(P));
  Object.assign(N, take(N));
  Object.assign(C, take(C));
  for (let i = 0; i < I.values.length; i++) I.values[i] = newIndex[I.values[i]];
}

// positions: 16 bits over the box
const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) {
  min[k] = Math.min(min[k], P.values[i * 3 + k]);
  max[k] = Math.max(max[k], P.values[i * 3 + k]);
}
const pos = new Uint16Array(count * 3);
for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) {
  const span = max[k] - min[k] || 1;
  pos[i * 3 + k] = Math.round(((P.values[i * 3 + k] - min[k]) / span) * 65535);
}
// normals: 8 bits a component
const nrm = new Int8Array(count * 3);
for (let i = 0; i < count; i++) {
  const x = N.values[i * 3], y = N.values[i * 3 + 1], z = N.values[i * 3 + 2];
  const l = Math.hypot(x, y, z) || 1;
  nrm[i * 3] = Math.round((x / l) * 127);
  nrm[i * 3 + 1] = Math.round((y / l) * 127);
  nrm[i * 3 + 2] = Math.round((z / l) * 127);
}
// colours: linear, 16 bits, RGB (an alpha, if any, is dropped)
const col = new Uint16Array(count * 3);
for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) {
  const v = C.values[i * C.n + k];
  if (!(v >= 0 && v <= 1)) throw new Error(`COLOR_0 out of 0..1 at vertex ${i}`);
  col[i * 3 + k] = Math.round(v * 65535);
}
const wide = count > 65535;
const idx = wide ? new Uint32Array(I.count) : new Uint16Array(I.count);
for (let i = 0; i < I.count; i++) idx[i] = I.values[i];

const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");
const sha = createHash("sha256").update(buf).digest("hex").slice(0, 16);
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const body = `// Generated by living-frame/figures/glb-to-figure.mjs from ${basename(glbPath)} (sha256 ${sha}). Do not edit:
// make the figure again and run the script.${note ? `\n// ${note}` : ""}
import type { FigureData } from "./modelled";

export const ${exportName}: FigureData = {
  vertices: ${count},
  triangles: ${I.count / 3},
  min: [${min.map(r6).join(", ")}],
  max: [${max.map(r6).join(", ")}],
  index32: ${wide},${anchors && Object.keys(anchors).length ? `\n  anchors: { ${Object.entries(anchors).map(([k, v]) => `${k}: [${v.map(r6).join(", ")}]`).join(", ")} },` : ""}${Object.keys(marks).length ? `\n  marks: { ${Object.entries(marks).map(([k, v]) => `${k}: [${v.join(", ")}]`).join(", ")} },` : ""}
  pos: "${b64(pos)}",
  nrm: "${b64(nrm)}",
  col: "${b64(col)}",
  idx: "${b64(idx)}",
};
`;
const bytes = Buffer.byteLength(body);
if (bytes > MAX_BYTES) throw new Error(`${outPath}: ${bytes} bytes, over the ${MAX_BYTES} allowed a figure`);
writeFileSync(outPath, body);
console.log(JSON.stringify({ out: outPath, bytes, vertices: count, triangles: I.count / 3, colour: { componentType: C.accessor.componentType, type: C.accessor.type }, min: min.map(r6), max: max.map(r6) }));
