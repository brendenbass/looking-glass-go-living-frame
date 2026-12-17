# A modelled figure (Blender or Meshy)

Written 15 Dec 2026 by the builder of the two test Marys (`PLAN-scene-tools.md`, step 3). The five decisions below are the orchestrator's (15 Dec); the rest is how they were carried out the first time. Motion stays in code: a modelled figure is a still shape.

## The five decisions

1. **Into the page as a data file, never a GLB at run time.** A generated module in `living-frame/src/scene/figures/` holds positions, normals, linear colours and an index, quantised, at most 300 KB a figure, plus any anchors. It is imported only when the address asks for it (`mary=blender|meshy`, `figures=meshy`, ...). With the default, `code`, nothing is loaded and today's picture is drawn byte for byte. The page already waits for the scene's `ready`, so loading it first is safe. `living-frame/figures/glb-to-figure.mjs` makes the module from the GLB, and a test checks that its colours are linear and are not converted a second time.
2. **Sources in git, in `living-frame/figures/<figure>/`:** the reference picture and its prompt, the Blender script that builds the figure (the .blend is made from the script, so it is not kept), and Meshy's original GLB if it is under 5 MB (otherwise it stays in `loops/out/` and the handoff says so).
3. **Colours: the figure's part colours from `FIGURES`, on every model,** so that shape is what gets compared. For Meshy, its texture is read at each face in Blender and the face gets the nearest of the part colours. Stray islands are cleaned up; a hairline and a blush go to skin or veil.
4. **Shading in the folds is allowed, 0.7 to 1.0,** with the same function for every model (`figure_tools.shade_folds`). The scene's bake adds the light; it casts no shadow inside a figure (one shadow box per item).
5. **0.25 mm (S1) holds for colour bands as well as for geometry. No drawn faces on crib figures.**

## How it is done (the Marys, 15 Dec)

- **The figure's frame** is the one `nativity.ts` builds figures in: feet on y = 0, facing +z, its left toward +x, in cm, at its planned height. In Blender that is facing -Y with Z up. The glTF exporter turns Blender (x, y, z) into (x, z, -y) (`.claude/skills/BLENDER-SKILLS.md`). **Where it stands:** `FIGURES`' x and z are "the feet, or the middle of the body on the ground", so `figure_tools.finish` puts the middle of the plan box of everything within 0.1 cm of the ground at the origin. A kneeling figure's mantle trailing behind moves its body forward by that much (the Blender Mary 0.12 cm, Meshy's 0.21).
- **Shared steps:** `living-frame/figures/figure_tools.py`. Each figure's script uses them: `mary/build_blender_mary.py` (shapes from code) and `mary/prepare_meshy_mary.py` (Meshy's GLB). Run them through the runner: `python3 .claude/skills/blender-core/scripts/run_in_blender.py --empty <script> -- <args>`. The runner leaves `__pycache__/` in the skills; delete it.
- **Colours on the face corners** of one `FLOAT_COLOR` attribute, with a material whose Base Color is that attribute. The GLB's COLOR_0 is then linear float RGB, the same form as the nativity's own. A material that ignores the colours exports them all white.
- **Meshy's texture does not keep the parts apart by colour alone.** Its robe came out peach, close to its skin, so the plain nearest of the four colours put most of the robe in skin. The fix was: blue is the mantle; light and nearly colourless is the veil; the warm rest is split into robe and skin by hue, where the two groups are most distinct (Otsu). Look at every model's colours before trusting a rule.
- **Thin bands:** after the islands are cleaned, a band narrower than 0.25 mm is removed by an opening over the faces, and the remaining faces are counted. On a mesh of about 0.026 cm triangles, a few single-triangle teeth along colour edges remain; say how many.
- **Then:** `export_asset --preset gltf --no-anim`, `qa_check --profile render --no-uv` (a vertex-coloured figure has no UV map), `check_export --source-objects <name> --require materials --max-tris 10000`, then `glb-to-figure.mjs`. In the page the figure goes through one branch in the scene's code (`addModelled`) and so joins the merged mesh. Its shadow boxes come from its real bounds, as for every figure.

## The rest of the crib set (17 Dec)

The owner chose Meshy's Mary on the Go (17 Dec), so the Child, Joseph and the two shepherds were made the same way. Use `living-frame/figures/prepare_meshy_figure.py`; its `SPECS` hold each figure's colours, size and exceptions, and the steps it shares with Mary are in `meshy_tools.py`.
- **Keep the set together:** make each reference picture with `meshy_image_to_image`, using Mary's picture as the style reference, nano-banana-2, 6 credits. All four matched the set on the first try. Then image to 3D as for Mary (meshy-t2.5, meshy-n1, 15 credits), with fewer triangles for a small figure (the Child: 3,000).
- **Look at every model from below and from the side before using it.** Meshy stood Joseph on a round base that his picture did not have. `cut` removes the bottom share of the height and closes the cut.
- **A texture's colours drift from the picture's.** Starting the parts from `FIGURES`' colours lost the Child's wrap altogether (painted beige), and swapped the standing shepherd's head cloth and tunic (both brown). `seeds` start each part from the texture's own colour for it, read from its clusters. Look at the colours from the front each time.
- **A staff or crook stays in code,** through the figure's closed hand: an anchor in the data file (`anchors`), found as the farthest reach of the skin in a box. In the page: `anchorOf(model, name, scale)`.
- **The layout was designed around the coded figures, so run the scene's tests with the modelled ones** (`test/nativityFiguresMeshy.test.ts`; on the depth branch, `nativityDepth.test.ts` the same way). Meshy's figures are bulkier:
  - the Child's raised head brought the ox's muzzle to 0.04 cm (N1 asks 0.15), so he is fitted to the coded Child's width and to a thickness of 0.21 cm, keeping his length;
  - the standing shepherd's elbow came 0.045 cm too near the book wall, so both shepherds take the layout's `slim` on width and depth, as the code does;
  - the standing shepherd's crook hook reached in front of the glass, so it is turned back.
- **Settings:** each figure has its own (`mary`, `child`, `joseph`, `shepherdStanding`, `shepherdKneeling`, `kingGold`, `kingFrankincense`, `kingMyrrh`, `angel`, `ox`, `donkey`, `camel`, `sheep`, `lamb`). `figures=meshy` sets all of them except the ox and the donkey (see below), a figure's own setting wins over it, and the default is code.

## The third batch: the wise men, the angel in parts, the animals (17 Dec)

- **Pictures first, all of them side by side with the ones already made, before any model is bought.** Image to image with Mary's and Joseph's pictures as the style reference held the whole cast together on the first try.
- **A figure that moves is built in parts.**
  - The angel's body is one model and one wing is another. The wing is mirrored for her right side (`wingFrame`, `flip`) and fixed at a joint found on her back (`wingRoot`).
  - A part that moves within one model, or that a check needs, is marked in Blender: an integer `_MARK` attribute on the vertices, exported with `export_asset --set export_attributes=true`. `glb-to-figure.mjs` orders each mark's vertices into one run and writes `marks`. In the page, `addModelled`'s `parts` hooks set the motion before a run and clear it after it, and the scene names the run (`b.mark`).
  - The marked parts so far: the sheep's grazing head (pivot `neck`), the donkey's flicking ear (`earRoot`), the muzzles (N1), and the camel's head, hump and hooves.
- **One model can serve several figures:** `recolourByPart` gives each of the three sheep its own wool.
- **Check a model's proportions against the coded figure before buying it.** Meshy's ox and donkey come in natural proportions, long and with their heads forward. The coded animals hold their heads high over the manger. At the layout's height and place, the Meshy ox reached from beyond the stable's post to over the Child, and the donkey's muzzle came over the Child too (N1 asks 0.15 cm; they were 0.0002 and 0.0006 away). Two more pictures asking for the ox's head held high changed little. `figures=meshy` leaves the ox and the donkey in code. The depth branch's tests have no N1 check.
- **Today's layout still tests by its first rules,** which are stricter than the skill's: nothing in front of the glass in the window's outer fifth, and every person whole in views 8 to 57. W5 and W8 replaced them on 15 Dec. Meshy's gold king breaks the old rules by 0.04 cm and 6 % while meeting W5 and W8, so he is tested against those.
- **Triangles: the scene's bound is 80,000.** With 16 modelled figures that leaves about 2,600 for each of the later ones; Mary's 8,424 is more than her 60 pixels need.

## Checks

- `living-frame/test/modelledFigures.test.ts`: the setting; each data file's triangles (at most 10,000), size (300 KB), height, colours (each vertex is one part colour times 0.7 to 1, in linear values, taken into the mesh as stored); each Mary in her place, at her height, with no new draw call and every other item unchanged; at least 0.15 cm from the ox.
- `nativityMaryBlender.test.ts` and `nativityMaryMeshy.test.ts` run all of the nativity's tests again with each modelled Mary.
- `mary=code` must build the same scene as before the change. On 15 Dec this was checked by hashing every buffer, shader and uniform of the built scene against a copy of `main`.
- Stills: `node snow-globe/tools/nativity-stills.mjs --out <dir> --name <name> --page "mary=<source>" --port <yours>` (it takes the render lock itself). It writes the large centre view, views 0, 33 and 65 at their own size and x3, and crops of the stable.
