/**
 * The mountain's moving parts (`framing=mountain`, mountainLayout.ts): the skiers and the lift's
 * chairs, all in one mesh (one draw call). Their places are worked out once a frame on the CPU from
 * the scene time (skierAt, routePhase), so every view of a frame shows the same moment and the
 * motion repeats exactly over the loop. Each object is a few boxes, a little larger than life (a
 * skier is 0.71 cm tall) and one strong colour; a hidden one collapses to a point. At night each is
 * lit by the piste lamps it passes (the same pools as the snow under it).
 */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial } from "three";
import { itemRise, type V3 } from "./globeLayout";
import { JACKETS, LIFT, MOTION, SEATS, routePhase, skierAt, type Lift, type Path } from "./mountainLayout";

interface Part { verts: number[]; cols: number[] }

function lin(hex: string): V3 {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
}

/** A box's 12 triangles (local cm), its faces shaded by which way they look (a soft top light). */
function box(part: Part, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, hex: string): void {
  const c = lin(hex);
  const faces: [V3[], number][] = [
    [[[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], 1.0],
    [[[x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y0, z0]], 0.45],
    [[[x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1]], 0.85],
    [[[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], 0.75],
    [[[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], 0.9],
    [[[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], 0.7],
  ];
  for (const [q, k] of faces) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      part.verts.push(...q[i]!);
      part.cols.push(c[0] * k, c[1] * k, c[2] * k);
    }
  }
}

/** A standing skier, feet at the origin, facing +z: 0.71 cm tall. */
function standing(jacket: string): Part {
  const p: Part = { verts: [], cols: [] };
  box(p, -0.1, -0.012, 0, 0.025, -0.26, 0.3, "#2b2b33");
  box(p, 0.012, 0.1, 0, 0.025, -0.26, 0.3, "#2b2b33");
  box(p, -0.08, 0.08, 0.025, 0.3, -0.05, 0.05, "#26304a");
  box(p, -0.1, 0.1, 0.3, 0.55, -0.065, 0.065, jacket);
  box(p, -0.15, -0.1, 0.33, 0.52, -0.04, 0.04, jacket);
  box(p, 0.1, 0.15, 0.33, 0.52, -0.04, 0.04, jacket);
  box(p, -0.055, 0.055, 0.55, 0.65, -0.055, 0.055, "#f0c8a0");
  box(p, -0.062, 0.062, 0.64, 0.71, -0.062, 0.062, jacket);
  return p;
}

/** A chair hanging from the cable point (the origin), facing +z, with a seated skier if `rider`. */
function chair(seat: string): Part {
  const p: Part = { verts: [], cols: [] };
  const h = LIFT.hang;
  box(p, -0.018, 0.018, -h, 0.02, -0.018, 0.018, "#4a4f57");
  box(p, -0.23, 0.23, -h - 0.045, -h, -0.06, 0.19, seat);
  box(p, -0.23, 0.23, -h, -h + 0.26, -0.095, -0.06, seat);
  box(p, -0.23, 0.23, -h + 0.24, -h + 0.27, -0.06, 0.2, "#4a4f57");
  return p;
}

function seated(jacket: string): Part {
  const p: Part = { verts: [], cols: [] };
  const y = -LIFT.hang;
  box(p, -0.08, 0.08, y, y + 0.08, -0.02, 0.2, "#26304a");
  box(p, -0.08, 0.08, y - 0.24, y, 0.15, 0.23, "#26304a");
  box(p, -0.1, -0.012, y - 0.27, y - 0.245, -0.05, 0.5, "#2b2b33");
  box(p, 0.012, 0.1, y - 0.27, y - 0.245, -0.05, 0.5, "#2b2b33");
  box(p, -0.1, 0.1, y + 0.04, y + 0.3, -0.07, 0.06, jacket);
  box(p, -0.055, 0.055, y + 0.3, y + 0.4, -0.05, 0.06, "#f0c8a0");
  box(p, -0.062, 0.062, y + 0.39, y + 0.46, -0.056, 0.066, jacket);
  return p;
}

export interface LampLight { pos: V3; color: V3; r0: number; range: number }

export class MountainMotion {
  readonly mesh: Mesh;
  private readonly parts: { part: Part; offset: number }[] = [];
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly geom: BufferGeometry;
  private readonly mat: MeshBasicMaterial;
  /** One round of the route and the lift: two loops. */
  readonly periodS: number;

  constructor(private readonly lift: Lift, private readonly route: Path, loopS: number, private readonly night: boolean, private readonly lamps: LampLight[]) {
    this.periodS = loopS / MOTION.roundsPerLoop;
    let n = 0;
    const add = (part: Part) => {
      this.parts.push({ part, offset: n });
      n += part.verts.length / 3;
    };
    for (let i = 0; i < MOTION.skiers; i++) add(standing(JACKETS[i % JACKETS.length]!));
    for (let j = 0; j < MOTION.chairs; j++) add(chair(SEATS[j % SEATS.length]!));
    // a rider for every chair that carries one: skier i rides chair riderChair(i) (the same phase)
    for (let i = 0; i < MOTION.skiers; i++) add(seated(JACKETS[i % JACKETS.length]!));
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.geom = new BufferGeometry();
    this.geom.setAttribute("position", new BufferAttribute(this.pos, 3));
    this.geom.setAttribute("color", new BufferAttribute(this.col, 3));
    this.mat = new MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: DoubleSide });
    this.mesh = new Mesh(this.geom, this.mat);
    this.mesh.name = "snow-globe-skiers-and-lift";
    this.mesh.frustumCulled = false;
    this.update(0);
  }

  /** Light reaching a point: the day's full light, or at night the lamps' pools (as far as they are on) on a dim blue fill. */
  private light(p: V3, lampsOn: number): V3 {
    if (!this.night) return [1, 1, 1];
    const out: V3 = [0.2, 0.22, 0.34];
    if (lampsOn <= 0) return out;
    for (const l of this.lamps) {
      const d = Math.hypot(l.pos[0] - p[0], l.pos[1] - p[1], l.pos[2] - p[2]);
      if (d >= l.range) continue;
      const k = (1 / (1 + (d / l.r0) ** 2)) * (1 - Math.min(1, Math.max(0, (d - 0.6 * l.range) / (0.4 * l.range))));
      out[0] += l.color[0] * k * lampsOn;
      out[1] += l.color[1] * k * lampsOn;
      out[2] += l.color[2] * k * lampsOn;
    }
    return out;
  }

  /**
   * Puts object `k` at `p` facing `dir` (its heading in plan), leaning `lean` rad to its right and
   * grown to `size` (0..1, from its anchor), or hides it.
   */
  private place(k: number, p: V3 | null, dir: V3 | null, lean = 0, size = 1, lampsOn = 1): void {
    const { part, offset } = this.parts[k]!;
    const count = part.verts.length / 3;
    if (!p || !dir || size <= 0) {
      for (let i = 0; i < count; i++) this.pos.set([0, -50, 0], (offset + i) * 3);
      return;
    }
    const l = Math.hypot(dir[0], dir[2]) || 1;
    const fx = dir[0] / l, fz = dir[2] / l;
    const light = this.light(p, lampsOn);
    const cl = Math.cos(lean), sl = Math.sin(lean);
    for (let i = 0; i < count; i++) {
      const x0 = part.verts[i * 3]! * size, y0 = part.verts[i * 3 + 1]! * size, z = part.verts[i * 3 + 2]! * size;
      // the lean: a roll about the heading, the top towards the skier's right for a positive lean
      const x = x0 * cl + y0 * sl, y = -x0 * sl + y0 * cl;
      const o = (offset + i) * 3;
      // local +z is the heading, local +x its right
      this.pos[o] = p[0] + x * fz + z * fx;
      this.pos[o + 1] = p[1] + y;
      this.pos[o + 2] = p[2] - x * fx + z * fz;
      this.col[o] = Math.min(1, part.cols[i * 3]! * light[0]);
      this.col[o + 1] = Math.min(1, part.cols[i * 3 + 1]! * light[1]);
      this.col[o + 2] = Math.min(1, part.cols[i * 3 + 2]! * light[2]);
    }
  }

  /**
   * Everything at loop time `timeS`; exactly the same after every loop (each skier and chair in the
   * place of one ahead). `grow` (arriving and leaving, globeLayout.ts GROW): the lift and its people
   * come last; `lampsOn`: how far the piste lamps are on (they light the skiers at night).
   */
  update(timeS: number, grow = 1, lampsOn = 1): void {
    const K = MOTION.skiers;
    const size = itemRise(1, grow);
    for (let i = 0; i < K; i++) {
      const s = skierAt(timeS, this.periodS, i, this.lift, this.route);
      this.place(i, s.riding ? null : s.p, s.riding ? null : s.dir, s.lean, size, lampsOn);
      const rider = K + MOTION.chairs + i;
      if (s.riding) this.place(rider, s.p, s.dir, 0, size, lampsOn);
      else this.place(rider, null, null);
    }
    for (let j = 0; j < MOTION.chairs; j++) {
      const c = this.lift.loop.at(routePhase(timeS, this.periodS, j, MOTION.chairs));
      this.place(K + j, c.p, c.dir, 0, size, lampsOn);
    }
    (this.geom.getAttribute("position") as BufferAttribute).needsUpdate = true;
    (this.geom.getAttribute("color") as BufferAttribute).needsUpdate = true;
  }

  get triangles(): number {
    return this.pos.length / 9;
  }

  dispose(): void {
    this.geom.dispose();
    this.mat.dispose();
  }
}
