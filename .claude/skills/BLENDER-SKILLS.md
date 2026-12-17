# The Blender skills: where they came from

Nine skills in this folder are copied, unchanged, from the skill pack **`EL4CTEO/blender-skills`**:

- repository: https://github.com/EL4CTEO/blender-skills
- tag `v2.0.0`, commit `4f39969074a7f2dd922f90c2b055eba7bbc80e61` (released 12 Dec 2026)
- licence: MIT (full text below)
- copied on 15 Dec 2026, 09:39 EST, by the figure builder (Opus 5.5), from the clone the orchestrator (Fable 5.2) had read, after checking it was at that commit with a clean tree; each folder compared with `diff -r` afterwards, no difference. The plan and what the code read found: `PLAN-scene-tools.md`, step 2.

The nine, and nothing else of the pack:

- `blender-core` (it holds the runner, `blender-core/scripts/run_in_blender.py`, and `env_report`)
- `blender-sculpting`
- `blender-clothing`
- `blender-retopology-uv`
- `blender-game-optimization`
- `blender-export-pipelines`
- `blender-asset-qa`
- `blender-interchange-qa`
- `blender-texture-baking`

The pack's other 23 skills, its installer, its plugin form and its tests were left out on purpose. `blender-core`'s routing table names skills that are not here; the runner's `--list` shows only the ones that are.

**Do not edit these folders.** They stay byte for byte as published, so a later diff against the pack shows only the pack's changes. Anything of ours goes in our own skills or scripts.

**An update needs its code read first.** Before a newer tag replaces these copies, someone reads what changed in it (every script, and anything that starts a program, opens the network, or reads files outside its arguments), writes what was found in the plan's log, and only then copies the new folders in, naming the new tag and commit here. Never install the pack as a plugin or with its installer: either could later update itself to code nobody here has read.

Blender itself: 5.3.1 from Homebrew's cask (`brew install --cask blender`, 15 Dec 2026), at `/opt/homebrew/bin/blender`. Nothing of Blender or these skills goes into the page or the daily job.

## Checked here on 15 Dec 2026 (Blender 5.3.1, glTF exporter 5.3.43, three.js 0.184.0)

- Runner: `python3 .claude/skills/blender-core/scripts/run_in_blender.py --which | --list | --empty --tool env_report`. Each call starts Blender headless with factory settings and exits. Runs leave `scripts/__pycache__/` folders inside these skills, which git does not ignore: delete them, never commit them.
- **Axes and scale of a GLB from the `gltf` preset:** Blender (x, y, z) arrives as glTF / three.js (x, z, -y). Blender's up (+Z) is three's +Y; Blender's front (-Y) is three's +Z. One Blender unit is one unit in three, with no node transform.
- **COLOR_0, the vertex colours** (a `FLOAT_COLOR` or `BYTE_COLOR` attribute, read back with a raw parser and with `GLTFLoader`) always holds **linear** values (an sRGB 0.5 arrives as 0.214), but its form depends on the material:
  - no material: `UNSIGNED_SHORT`, normalised, VEC4 (RGBA, 16-bit); three gives a `Uint16Array`, itemSize 4, `normalized: true`;
  - a material whose Base Color is fed by a Color Attribute node: `FLOAT`, VEC3, no alpha; three gives a `Float32Array`, itemSize 3;
  - **a material that does not use the colours: COLOR_0 is all white** (8-bit) and the real colours move to COLOR_1. Avoid this.
- `qa_check` fails a vertex-coloured shape with no material or no UV map. With a material wired to the colours, `--profile render --no-uv` passed.

## Licence of the copied skills (the pack's `LICENSE`, in full)

```
MIT License

Copyright (c) 2026 EL4CTEO

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
