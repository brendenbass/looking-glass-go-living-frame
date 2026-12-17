"""Builds Mary for the nativity in Blender, from code, after `reference.png` (the method "blender").

    python3 .claude/skills/blender-core/scripts/run_in_blender.py --empty \
        living-frame/figures/mary/build_blender_mary.py -- OUT.blend

Kneeling upright, hands together in prayer, head bowed 0.3 rad (as today's Mary in code), in her
own frame: knees on the ground at y = 0, facing +z, her left toward +x, 1.25 cm tall (FIGURES).
Separate closed shells, each one colour of FIGURES: the cream robe (body and sleeves), the head and
the joined hands (skin), one blue mantle over the head and shoulders (a hood open at the face,
falling to the ground in five large folds and spreading behind the knees), and a white veil edge
round the face. Nothing is thinner than 0.25 mm: the mantle is 0.03 cm thick, the veil edge 0.042
across (0.026 at its two ends, which run into the mantle), a sleeve 0.094. No drawn face.
Then `figure_tools`: scale to 1.25, triangulate, smooth normals, the shading in the folds, a material
that uses the colours. Prints the counts as JSON.
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import figure_tools as ft  # noqa: E402

OUT = sys.argv[sys.argv.index("--") + 1]

HEIGHT = 1.25          # cm, to the top of the hood (FIGURES: mary.height)
BOW = 0.3              # rad, the head and hood bowed forward about the neck (as in code)
NECK = (0.0, 0.955, 0.0)
T = 0.03               # the mantle's thickness, cm

# The robe: rings (y, half-width x, half-depth z, centre z). Knees on the ground at the front, the
# thighs leaning back a little up to the hips, the lower legs folded back along the ground (under
# the mantle), the body upright.
ROBE = [
    (0.000, 0.185, 0.285, 0.000),
    (0.050, 0.195, 0.290, 0.000),
    (0.110, 0.185, 0.265, 0.005),
    (0.170, 0.172, 0.185, 0.060),
    (0.300, 0.162, 0.140, 0.055),
    (0.450, 0.155, 0.118, 0.030),
    (0.580, 0.148, 0.105, 0.020),
    (0.720, 0.158, 0.108, 0.025),
    (0.840, 0.160, 0.098, 0.012),
    (0.890, 0.138, 0.085, 0.000),
    (0.930, 0.080, 0.065, 0.000),
    (0.960, 0.050, 0.050, 0.000),
    (1.000, 0.045, 0.045, 0.010),
]
# The mantle's outer surface below the shoulders, before its folds: (y, half-width, half-depth in
# front, half-depth behind), round the upright axis. Behind, it falls from the back to the ground
# and runs back over the folded lower legs (the kneeling outline); in front it lies on the robe
# along its edges (HUG).
MANTLE = [
    (0.00, 0.225, 0.290, 0.450),
    (0.06, 0.222, 0.290, 0.445),
    (0.12, 0.218, 0.270, 0.410),
    (0.17, 0.212, 0.235, 0.330),
    (0.22, 0.207, 0.210, 0.250),
    (0.30, 0.202, 0.190, 0.200),
    (0.45, 0.196, 0.160, 0.175),
    (0.60, 0.192, 0.150, 0.165),
    (0.76, 0.198, 0.150, 0.160),
    (0.84, 0.198, 0.145, 0.155),
]
HEAD_C, HEAD_R = (0.0, 1.075, 0.008), (0.078, 0.1, 0.088)
HOOD_C, HOOD_R = (0.0, 1.085, -0.012), (0.126, 0.168, 0.135)   # outer surface; y radius up to the top

# The mantle's opening at the front (half-angle, degrees from the front), by height: the robe shows
# down the front; at the face it opens round the face, closing over the forehead.
OPEN = [(0.00, 50), (0.30, 47), (0.60, 41), (0.80, 37), (0.90, 38), (0.96, 45), (1.01, 55), (1.07, 59),
        (1.13, 56), (1.18, 44), (1.21, 24), (1.225, 0), (1.30, 0)]
# Within this many degrees of its front edge the mantle lies on the robe (no dark slot under it).
HUG = 30.0
# Five large folds round the back and sides (degrees from the front toward her left, strength).
FOLDS = [(100, 0.8), (140, 0.9), (180, 1.0), (220, 0.9), (260, 0.8)]
FOLD_A, FOLD_W = 0.08, 12.0
MANTLE_ROWS = [0, 0.01, 0.025, 0.045, 0.07, 0.10, 0.14, 0.19, 0.25, 0.32, 0.40, 0.48, 0.56, 0.64, 0.72, 0.79,
               0.85, 0.89, 0.925, 0.955, 0.985, 1.015, 1.045, 1.075, 1.105, 1.135, 1.16, 1.185, 1.205, 1.222,
               1.235, 1.245, 1.25]
MANTLE_COLS = 34


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def table(rows, y, k):
    """Value k of a table of rows (y first), by a monotone cubic through the rows (smooth, no overshoot)."""
    ys = [r[0] for r in rows]
    vs = [r[k] for r in rows]
    if y <= ys[0]:
        return vs[0]
    if y >= ys[-1]:
        return vs[-1]
    i = max(j for j in range(len(ys) - 1) if ys[j] <= y)
    d = [(vs[j + 1] - vs[j]) / (ys[j + 1] - ys[j]) for j in range(len(ys) - 1)]

    def slope(j):
        if j == 0 or j == len(ys) - 1:
            return d[0] if j == 0 else d[-1]
        if d[j - 1] * d[j] <= 0:
            return 0.0
        return 2 / (1 / d[j - 1] + 1 / d[j])
    h = ys[i + 1] - ys[i]
    t = (y - ys[i]) / h
    m0, m1 = slope(i) * h, slope(i + 1) * h
    t2, t3 = t * t, t * t * t
    return (2 * t3 - 3 * t2 + 1) * vs[i] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * vs[i + 1] + (t3 - t2) * m1


def bow(p, y_unbowed):
    """Turns a point forward about the neck by BOW, fully above the neck, not at all below the shoulders."""
    w = smoothstep(0.88, 1.0, y_unbowed)
    a = BOW * w
    if a == 0:
        return p
    dy, dz = p[1] - NECK[1], p[2] - NECK[2]
    return (p[0], NECK[1] + dy * math.cos(a) - dz * math.sin(a), NECK[2] + dy * math.sin(a) + dz * math.cos(a))


def grid_object(name, rows, wrap, cap_bottom=None, outward=None, cap_top=None):
    """Quads between rows of figure points; `wrap` closes each row; `cap_bottom` a fan cap's centre."""
    bm = bmesh.new()
    vs = [[bm.verts.new(ft.fig_to_blender(p)) for p in row] for row in rows]
    n = len(rows[0])
    for r in range(len(rows) - 1):
        for c in range(n if wrap else n - 1):
            c1 = (c + 1) % n
            quad = [vs[r][c], vs[r][c1], vs[r + 1][c1], vs[r + 1][c]]
            bm.faces.new(quad)
    if cap_bottom is not None:
        centre = bm.verts.new(ft.fig_to_blender(cap_bottom))
        for c in range(n):
            bm.faces.new([centre, vs[0][(c + 1) % n], vs[0][c]])
    if cap_top is not None:
        centre = bm.verts.new(ft.fig_to_blender(cap_top))
        for c in range(n):
            bm.faces.new([centre, vs[-1][c], vs[-1][(c + 1) % n]])
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    _orient(bm, outward)
    return ft.object_from_bmesh(name, bm)


def _orient(bm, outward):
    """Winds the faces so their normals point away from `outward(point)` (an inside point per face)."""
    bm.normal_update()
    score = 0.0
    for f in bm.faces:
        c = f.calc_center_median()
        inside = outward(c) if outward else Vector((0, 0, c.z))
        score += f.normal.dot(c - inside) * f.calc_area()
    if score < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.normal_update()


def axis_inside(c):
    """A point on the figure's upright axis at the height of Blender point c (for the lathed parts)."""
    return Vector((0, 0, c.z))


def lathe(name, rings, segs, bowed=False, cap=True, cap_top=False):
    rows = []
    for (y, rx, rz, cz) in rings:
        row = []
        for j in range(segs):
            t = 2 * math.pi * j / segs
            p = (rx * math.sin(t), y, cz + rz * math.cos(t))
            row.append(bow(p, y) if bowed else p)
        rows.append(row)
    c0, c1 = rings[0], rings[-1]
    top = None
    if cap_top:
        top = bow((0, c1[0], c1[3]), c1[0]) if bowed else (0, c1[0], c1[3])
    return grid_object(name, rows, True, cap_bottom=(0, c0[0], c0[3]) if cap else None, cap_top=top, outward=axis_inside)


def ellipsoid(name, c, r, segs, rings, rot=None, bowed=False):
    """A closed ellipsoid (poles welded); `rot` a 3x3 Matrix about its centre (figure frame)."""
    rows = []
    for i in range(rings + 1):
        phi = math.pi * i / rings
        row = []
        for j in range(segs):
            t = 2 * math.pi * j / segs
            d = Vector((r[0] * math.sin(phi) * math.sin(t), r[1] * math.cos(phi), r[2] * math.sin(phi) * math.cos(t)))
            if rot is not None:
                d = rot @ d
            p = (c[0] + d.x, c[1] + d.y, c[2] + d.z)
            row.append(bow(p, c[1]) if bowed else p)
        rows.append(row)
    centre = ft.fig_to_blender(bow(c, c[1]) if bowed else c)
    return grid_object(name, rows, True, outward=lambda _c: centre)


def tube(name, pts, radii, segs):
    """A round tube along figure points, both ends capped."""
    rows = []
    for i, p in enumerate(pts):
        a = Vector(pts[max(0, i - 1)])
        b = Vector(pts[min(len(pts) - 1, i + 1)])
        d = (b - a).normalized()
        ref = Vector((1, 0, 0)) if abs(d.y) > 0.9 else Vector((0, 1, 0))
        u = d.cross(ref).normalized()
        v = d.cross(u)
        rows.append([tuple(Vector(p) + (u * math.cos(2 * math.pi * j / segs) + v * math.sin(2 * math.pi * j / segs)) * radii[i]) for j in range(segs)])
    bm = bmesh.new()
    vs = [[bm.verts.new(ft.fig_to_blender(q)) for q in row] for row in rows]
    for r in range(len(rows) - 1):
        for c in range(segs):
            c1 = (c + 1) % segs
            bm.faces.new([vs[r][c], vs[r][c1], vs[r + 1][c1], vs[r + 1][c]])
    bm.faces.new(list(reversed(vs[0])))
    bm.faces.new(vs[-1])
    centres = [ft.fig_to_blender(p) for p in pts]

    def nearest_axis(c):
        best = min(range(len(centres) - 1), key=lambda i: _seg_dist(c, centres[i], centres[i + 1]))
        a, b = centres[best], centres[best + 1]
        t = max(0.0, min(1.0, (c - a).dot(b - a) / max(1e-12, (b - a).length_squared)))
        return a + (b - a) * t
    _orient(bm, nearest_axis)
    return ft.object_from_bmesh(name, bm)


def _seg_dist(c, a, b):
    t = max(0.0, min(1.0, (c - a).dot(b - a) / max(1e-12, (b - a).length_squared)))
    return (a + (b - a) * t - c).length


# ---- the mantle ----

def mantle_ring(y, theta_deg):
    """Centre z, half-width, half-depth (toward theta) of the mantle's outer surface at height y (unbowed)."""
    yb = min(y, 0.84)
    behind = math.cos(math.radians(theta_deg)) < 0
    cz, rx, rz = 0.0, table(MANTLE, yb, 1), table(MANTLE, yb, 3 if behind else 2)
    # the hood round the head, and the slope from the shoulders up to it
    hy = y - HOOD_C[1]
    hood_k = math.sqrt(max(0.0, 1 - (hy / HOOD_R[1]) ** 2)) if hy > 0 else 1.0
    w = smoothstep(0.84, 0.985, y)
    rx = rx + (HOOD_R[0] * hood_k - rx) * w
    rz = rz + (HOOD_R[2] * hood_k - rz) * w
    cz = cz + (HOOD_C[2] - cz) * w
    return cz, rx, rz


def fold(theta_deg, y):
    """The folds' outward displacement at angle theta, height y (unbowed)."""
    amp = FOLD_A * smoothstep(0.92, 0.4, y)
    s = 0.0
    for c, k in FOLDS:
        d = (theta_deg - c + 180) % 360 - 180
        s += k * math.exp(-0.5 * (d / FOLD_W) ** 2)
    return amp * s


def _ellipse(cz, rx, rz, theta_deg, push):
    """A point of an ellipse round the upright axis, pushed out along its normal."""
    t = math.radians(theta_deg)
    s, c = math.sin(t), math.cos(t)
    n = Vector((s / max(rx, 1e-6), c / max(rz, 1e-6)))
    n = n.normalized() if n.length > 0 else Vector((0, 1))
    return Vector((rx * s + n.x * push, cz + rz * c + n.y * push))


def mantle_point(theta_deg, y, opening):
    cz, rx, rz = mantle_ring(y, theta_deg)
    q = _ellipse(cz, rx, rz, theta_deg, fold(theta_deg, y))
    # near its front edges, below the shoulders, the mantle lies on the robe: its inner side just
    # inside the robe's surface, so no dark slot opens under the edge
    phi = min(theta_deg, 360 - theta_deg)
    h = (1 - smoothstep(opening, opening + HUG, phi)) * (1 - smoothstep(0.80, 0.92, y))
    if h > 0:
        on_robe = _ellipse(table(ROBE, y, 3), table(ROBE, y, 1), table(ROBE, y, 2), theta_deg, T - 0.006)
        q = q.lerp(on_robe, h)
    return bow((q.x, y, q.y), y)


def mantle_rows():
    rows = []
    for y in MANTLE_ROWS:
        o = table(OPEN, y, 1)
        row = [mantle_point(o + (360 - 2 * o) * j / (MANTLE_COLS - 1), y, o) for j in range(MANTLE_COLS)]
        rows.append(row)
    return rows


def build_mantle():
    hood_centre = ft.fig_to_blender(bow(HOOD_C, HOOD_C[1]))

    def inside(c):
        # above the shoulders: the hood's centre; below: the body's axis
        return hood_centre if c.z > 0.95 else Vector((0, 0, c.z))
    obj = grid_object("mantle", mantle_rows(), False, outward=inside)
    mod = obj.modifiers.new("thickness", "SOLIDIFY")
    mod.thickness = T
    mod.offset = -1.0
    mod.use_even_offset = True
    mod.use_quality_normals = True
    mod.use_rim = True
    ft.apply_modifiers(obj)
    return obj


def build_veil():
    """A white edge round the face's opening, from one side of the neck over the brow to the other."""
    ys = [y for y in MANTLE_ROWS if 0.925 <= y <= 1.222]
    pts = []
    for y in ys:  # up the right side (theta < 0 is her right, toward -x)
        o = table(OPEN, y, 1)
        pts.append(_rim(-o, y))
    for y in reversed(ys[:-1]):
        o = table(OPEN, y, 1)
        pts.append(_rim(o, y))
    # both ends run on into the mantle's thickness, so no end shows
    o0 = table(OPEN, ys[0], 1)
    pts = [_rim(-(o0 + 14), ys[0])] + pts + [_rim(o0 + 14, ys[0])]
    # thinner toward its two ends at the shoulders, where it goes under the mantle (never under 0.026 across)
    radii = [0.021 - 0.008 * max(0.0, 1 - min(i, len(pts) - 1 - i) / 3) for i in range(len(pts))]
    return tube("veil", pts, radii, 8)


def _rim(theta_deg, y):
    """A point in the middle of the mantle's thickness at its opening's edge."""
    cz, rx, rz = mantle_ring(y, theta_deg)
    t = math.radians(theta_deg)
    k = 1 - (T / 2) / max(min(rx, rz), 1e-6)
    p = (rx * k * math.sin(t), y, cz + rz * k * math.cos(t))
    return bow(p, y)


def build():
    ft.clear_scene()
    parts = []
    robe = lathe("robe", ROBE, 24, bowed=True, cap_top=True)
    ft.paint_part(robe, "robe")
    parts.append(robe)
    head = ellipsoid("head", HEAD_C, HEAD_R, 16, 10, bowed=True)
    ft.paint_part(head, "skin")
    parts.append(head)
    mantle = build_mantle()
    ft.paint_part(mantle, "mantle")
    parts.append(mantle)
    veil = build_veil()
    ft.paint_part(veil, "veil")
    parts.append(veil)
    for side in (1, -1):
        pts = [(side * 0.11, 0.84, 0.0), (side * 0.13, 0.70, 0.0), (side * 0.13, 0.59, 0.03),
               (side * 0.09, 0.65, 0.115), (side * 0.045, 0.745, 0.165)]
        sl = tube("sleeve", pts, [0.047, 0.047, 0.048, 0.05, 0.052], 12)
        ft.paint_part(sl, "robe")
        parts.append(sl)
    hands = ellipsoid("hands", (0.0, 0.81, 0.185), (0.038, 0.076, 0.04), 14, 10, rot=Matrix.Rotation(0.2, 3, "X"))
    ft.paint_part(hands, "skin")
    parts.append(hands)

    obj = ft.join(parts, "Mary")
    extent = ft.finish(obj, HEIGHT)
    ft.triangulate(obj)
    ft.smooth_normals(obj)
    shade = ft.shade_folds(obj)
    ft.wire_material(obj)
    ft.save(OUT)
    print("@@JSON@@" + json.dumps({"ok": True, "saved": OUT, "object": obj.name, "verts": len(obj.data.vertices),
                                   "tris": len(obj.data.polygons), "extent": extent, "shade": shade}), flush=True)


build()
