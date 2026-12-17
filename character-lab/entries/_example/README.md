# `_example`: the bench's plain contract 3 reference cat

**This is not a design reference.** It is a deliberately plain four-legged glowing cat made of
spheres, capsules and cones, with a face of a few canvas strokes and an additive halo. It exists to
prove that the bench works and to show the mechanics contract 3 asks for. Do not copy its look.

- `rig.ts`: the required skeleton, standing at the origin in the bind pose (identity rotations,
  paw origins at the soles, `root` bone as the locator), plus two IK segments per leg (`arm`,
  `forearm`; `thigh`, `shin`; elbows and hocks bend back). One merged, rigidly skinned body; one
  halo shell on the same skeleton.
- `index.ts`: measures its own sitting height and scales itself to `ctx.targetHeight` exactly;
  clipping planes at the side walls from `ctx.stage` and `root.matrixWorld`; the body, the halo
  and the wall-effect sprite (3 draw calls); a smoother on every expressive pose channel so that
  interrupted gestures, ear flicks and mood changes never pop; `crossing()`.
- `pose.ts`: postures (stand, sit, crouch, lie, stretch) as hips height and absolute pitches;
  the pose solver writes every bone each update, legs by two-bone IK to the paw targets.
- `gait.ts`: planted paws that never move, swings on fixed curves chosen at lift-off, a
  lateral-sequence walk clock, settle steps when still, "carried" paws in the air.
- `brain.ts`: every action becomes a plan of small steps (stand, walk, turn, settle, sit, hop out,
  fade, go off stage, hop in, peek); it owns the locator (position, velocity, heading) and the
  wall-effect strength. Walking 6 cm/s at 7 cm (scaled like sqrt(size)); hops 0.62 s in the air.
- `effect.ts`: the wall effect, a camera-facing glow-and-ripple sprite on the wall plane.
- `face.ts`: the face canvas, redrawn only when the expression changes.
- `math.ts`: exact critically damped springs and easing curves.
