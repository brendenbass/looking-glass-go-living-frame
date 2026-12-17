import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SCENES, clipsOf, filmArgs } from "../film-scenes.mjs";
import { versionPart } from "../programme/lib.mjs";

const programme = JSON.parse(readFileSync(new URL("../programme.json", import.meta.url), "utf8"));
const view = (id) => programme.views.find((v) => v.id === id);

test("the scenes are filmed into the folders the programme reads, under names it understands", () => {
  assert.equal(SCENES["village-night"].out, view("mountain").versions.night);
  assert.equal(SCENES["village-day"].out, view("mountain").versions.day);
  assert.equal(SCENES.nativity.out, view("nativity").folder);
  for (const t of ["night", "day"]) assert.deepEqual(clipsOf(SCENES[`village-${t}`]).map((c) => versionPart(c, "mountain", t)), ["arrive", "stay", "leave"]);
});

test("each scene is filmed with the settings of its finished look", () => {
  assert.ok(filmArgs(SCENES["village-day"]).join(" ").includes("time=day&lively=1"));
  assert.ok(filmArgs(SCENES.nativity).join(" ").includes("--scene nativity"));
  assert.ok(filmArgs(SCENES.nativity).join(" ").includes("nativityDepth=full"));
});
