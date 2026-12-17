> **Note from the orchestrator, 2026-11-26 about 23:40:** this work was reviewed and accepted, and this folder is now `character-lab/` (it replaced the contract 2 bench, which is kept in `backups/character-lab-contract-2/` and as a tarball beside it). The port is back to 5175 (`lab` in `.claude/launch.json`); the `lab-next` entry is gone. The old sheets for `entry-a`, `entry-b` and their comparison were copied into `captures/`. Read "character-lab-next" and port 5176 below as history.

# character-lab-next: handoff (contract 3, "the cat walks")

Working copy of `character-lab/` moved to contract version 3. The orchestrator swaps the folders
after review. Nothing outside this folder was edited (checked by SHA-256 of every file in
`character-lab/`, `living-frame/`, `perception/`, `shared/`; `director/` checked by modification
time, env files excluded: only `director/data/memory.jsonl` changed, written by the running mock
director).

Status: **finished**, last updated 2026-11-26 about 23:40.

## Verified
- `npm run typecheck` passes (entry-a and entry-b compile against the new `api.ts` unchanged).
- `npm test`: 16 of 16 (example passes with no warning; contract 2 fixture passes contract 2;
  unknown contract version fails; broken / no-ghost / slide / floaty / lowhop faults caught;
  static rules; light caps; stage helpers).
- `npm run check -- _example`: 57 pass, 0 warn, 0 fail (about 5 s).
- `npm run check -- entry-a` / `entry-b`: 36 pass each, reported "contract 2 entry, checked by the
  contract 2 rules"; every check value identical to the old reports apart from the new info row.
- Viewer on http://localhost:5176 (server `lab-next` left running): `_example` walks, leaves and
  enters; `entry-a`, `entry-b` on the old recess with the 12 old actions; compare mode mixing a
  contract 3 and a contract 2 entry. No console errors.
- Sheets for `_example` in `captures/_example/` (turnaround, pose, onion-paw_wave, silhouette,
  walk, path, crossing); repeat captures byte-identical (SHA-256).

## When swapping
- Change the port back from 5176 to 5175 in `package.json` (dev script) and `vite.config.ts`
  (server; preview was moved to 5177).
- `captures/` was not copied (per the brief): copy `character-lab/captures/` across if the old
  entry-a / entry-b / compare sheets should be kept.
- The scene page will not type-check against contract 3 until it is updated (four errors, all from
  the widened `Action` type; see the final report's list).

## Owner change received mid-task: hop through walls
Implemented as: `crossing()` on the instance; wall effect = shells marked
`userData.wallEffect = true`; hop check when the root bone passes a wall plane while drawn;
no paw planted near a wall plane; effect present during each crossing and gone 2 s after;
bind pose must be standing. The example walks to a launch point keeping its heading, turns,
crouches, hops on an arc with a sprite glow on the wall plane; enters with a lead glow, appears in
the air, lands with a crouch; peek from away: head and shoulders through the wall, a look, a hop in.

## Decisions
All decisions and their reasons are in the contract comment (`src/api.ts`), the README ("What
each check means") and the final report.
