// Bench test fixture, not an entry: source that breaks the static rules (a Node import, a
// post-processing import, DOM access, Math.random, a timer, a screen-space shader and a second
// light type). Only scanned as text by the bench's tests, never run.
import { readFileSync } from "node:fs";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { AmbientLight } from "three";
import type { CharacterInstance, EntryContext } from "../../../src/api";

const fragment = "void main() { gl_FragColor = vec4(gl_FragCoord.xy, 0.0, 1.0); }";

export function createCat(ctx: EntryContext): CharacterInstance {
  const canvas = document.createElement("canvas"); // should use ctx.createCanvas
  setTimeout(() => readFileSync("x"), Math.random());
  void [canvas, ctx, fragment, EffectComposer, AmbientLight];
  throw new Error("fixture only");
}
