"""
The village's still pieces from Meshy (PLAN-village.md section 6): the three houses, the church, two
pines, a street lamp, the lift's station and chair, and the balloon with its basket.

Each model is sized to today's piece (globeLayout/mountainLayout specs, snowGlobe.ts, lively.ts and
livelyLayout.ts of the village builder's branch, 17 Dec), its faces told into the piece's parts by the
texture's colours (k-means from seeds, then by place where colour cannot tell), painted in today's
village colours, shaded in its folds, and split along the parts so that each part's vertices are its
own: every part is a mark (`_MARK`), so the code can light the windows and lamp panes by night, light
the snow as it lights the slope, and recolour a chair's seat. Windows are also listed as anchors
(`winK` its middle, `winKn` its outward normal, `winKs` its width and height), as snowGlobe.ts lists
today's lit windows. Thin parts that Meshy made thinner than 0.25 mm (S1) are thickened.

Usage (headless, through the blender-core runner):
  run_in_blender.py --empty living-frame/figures/prepare_village_model.py -- <piece> <meshy.glb> <out.blend>
"""
import json
import os
import sys
from collections import Counter

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import figure_tools as ft  # noqa: E402
import meshy_tools as mt  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
PIECE, SRC, OUT = args[0], args[1], args[2]

SNOW = "#f4f7ff"      # snowGlobe.ts LOOK.roofSnow (the pines' is LOOK.snow #f2f6ff x 0.92)
GLASS = "#22303d"     # LOOK.glassDay: a window by day; the code lights it by night
DOOR = "#4a2e20"      # LOOK.door


def house(wall, trim, w, d, h, roof, seeds, inflate=()):
    return {"colours": {"wall": wall, "trim": trim, "snow": SNOW, "inside": GLASS, "door": DOOR, "chimney": trim},
            "seeds": seeds, "fit": {"x": w + 0.16, "z": d + 0.16}, "today_height": h + roof, "inflate": inflate,
            "windows": True, "shade": True, "walls": True}


# piece: colours (today's), seeds (the texture's colour for each part, sRGB hex), how it is sized and placed
SPECS = {
    "house-red": house("#b4554c", "#6b2f2b", 1.35, 1.1, 1.05, 0.75,
                       {"wall": "#a04a44", "trim": "#5e2a28", "snow": "#e8e8e8", "window": "#2a1a18", "door": "#8a6040", "chimney": "#a85a48"}),
    "house-ochre": house("#d8b36c", "#7a5a2a", 1.2, 1.0, 0.95, 0.68,
                         {"wall": "#c89040", "trim": "#7a5028", "snow": "#e8e8e8", "window": "#2a1c18", "door": "#8a5a38"},
                         inflate=[((-0.14, 0.0, 0.25), (0.14, 0.2, 0.4))]) | {"drop_windows": [(-0.11, 0.51, 0.67)]},
    "house-blue": house("#7f9db8", "#3f5468", 1.15, 0.95, 0.9, 0.62,
                        {"wall": "#7090b0", "trim": "#34485e", "snow": "#e8e8e8", "window": "#1c2028", "door": "#8a5a38", "chimney": "#8a8278"},
                        inflate=[((-0.6, 0.0, -0.4), (-0.36, 0.24, 0.4))]),
    "church": {"colours": {"wall": "#e9e2d2", "roof": "#6d5f55", "snow": SNOW, "spire": "#4d5a68", "window": GLASS, "door": DOOR, "cross": "#b58d4c"},
               "seeds": {"wall": "#e0d4bc", "snow": "#ececec", "spire": "#4a5868", "window": "#2a2420", "door": "#7a4a30", "cross": "#a07040"},
               "fit": {"x": 1.3 + 0.16, "z": 1.55 + 0.64 + 0.16}, "sy": 4.4, "shift": (0, 0, 0.32), "today_height": 1.35 + 2.7 + 1.5, "windows": True, "shade": True,
               # set by hand on the openings (found with rays through the prepared model, cm): narrow pointed arches on the
               # tower's slit, the two front arches (on the front's slanted walls) and the three on the +x side (the side the
               # views show: the church stands left of the middle); the belfry's opening a glow inside the tower
               "windows_by_hand": [
                   ((0.0, 1.5, 1.407), (0, 0, 1), 0.07, 0.42, "arch"),
                   ((-0.425, 0.6, 1.249), (-0.717, 0, 0.697), 0.16, 0.58, "arch"),
                   ((0.425, 0.6, 1.249), (0.717, 0, 0.697), 0.16, 0.58, "arch"),
                   ((0.6326, 0.59, 0.665), (1, 0, 0), 0.17, 0.56, "arch"),
                   ((0.6326, 0.59, 0.19), (1, 0, 0), 0.17, 0.56, "arch"),
                   ((0.6326, 0.59, -0.32), (1, 0, 0), 0.17, 0.56, "arch"),
                   ((0.0, 2.31, 1.275), (0, 0, 1), 0.2, 0.36, "glow"),   # just in front of the bell, inside the opening
               ]},
    "pine-slim": {"colours": {"pine": "#2c5a3a", "snow": "#f2f6ff", "trunk": "#5b3b26"},
                  "seeds": {"pine": "#1f4a30", "snow": "#e8e8e8", "trunk": "#5a3420"}, "height": 1.0, "shade": True},
    "pine-broad": {"colours": {"pine": "#2c5a3a", "snow": "#f2f6ff", "trunk": "#5b3b26"},
                   "seeds": {"pine": "#1f4a30", "snow": "#e8e8e8", "trunk": "#5a3420"}, "height": 1.0, "shade": True},
    # snowGlobe.ts LOOK.post; the panes are lit by the code (LOOK.lanternDay / lanternNight)
    "lamp": {"colours": {"post": "#2b2a2e", "pane": "#f3e3b0", "snow": SNOW, "foot": "#5b3b26"},
             "seeds": {"post": "#202024", "pane": "#e8d8a8", "snow": "#e8e8e8", "foot": "#8a5a38"}, "height": 1.0, "shade": True},
    # snowGlobe.ts: steel posts, the roof #7a3b2a under snow; the wheel at the cable's height (0.84 over the pad, skierRound.ts)
    "lift-station": {"colours": {"steel": "#3a4450", "roof": "#7a3b2a", "snow": SNOW, "wheel": "#6b2f2b", "hut": "#b4554c"},
                     "seeds": {"steel": "#30343a", "roof": "#8a3a2a", "snow": "#e8e8e8", "wheel": "#6a2a22", "hut": "#c08060"},
                     "station": {"post_x": 0.48, "post_z": 0.42, "wheel_y": 0.84, "roof_under": 0.84 + 0.25, "wheel_r": 0.27}, "shade": True},
    # lively.ts chairShape: the grip at the origin, the seat 0.68 below it, 0.46 wide, its front 0.1 ahead
    "lift-chair": {"colours": {"seat": "#ff7a1a", "steel": "#4a4f57"},
                   "seeds": {"seat": "#e07030", "steel": "#3a3c40"}, "chair": {"hang": 0.68, "width": 0.46, "front": 0.1, "back": -0.095}, "shade": False},
    # livelyLayout.ts BALLOON: 1.6 across, 12 gores red and yellow, the skirt blue, the basket 0.34 wide, its top 0.42 under the mouth
    "balloon": {"colours": {"red": "#e8392f", "yellow": "#ffcf2e", "skirt": "#2f6fd8", "basket": "#a8743a", "dark": "#4d5157"},
                "seeds": {"red": "#c83028", "yellow": "#e8c040", "skirt": "#2a4a90", "basket": "#8a5a30", "dark": "#2a2a2e"},
                "balloon": {"width": 1.6, "height": 2.0, "basket_w": 0.34, "basket_h": 0.27, "basket_top": -0.42}, "drop": ["dark"], "shade": True},
}
SPEC = SPECS[PIECE]


def fig(co):
    return Vector((co.x, co.z, -co.y))


def blend(p):
    return Vector((p.x, -p.z, p.y))


def bounds(me, faces=None):
    vs = [me.vertices[i].co for f in (faces if faces is not None else me.polygons) for i in f.vertices]
    ps = [fig(v) for v in vs]
    return Vector((min(p.x for p in ps), min(p.y for p in ps), min(p.z for p in ps))), Vector((max(p.x for p in ps), max(p.y for p in ps), max(p.z for p in ps)))


def transform(me, f):
    for v in me.vertices:
        v.co = blend(f(fig(v.co)))
    me.update()


def place(me, cls):
    """Sizes and places the piece in its frame (cm); returns what was done."""
    lo, hi = bounds(me)
    if "fit" in SPEC:
        sx = SPEC["fit"]["x"] / (hi.x - lo.x)
        sz = SPEC["fit"]["z"] / (hi.z - lo.z)
        sy = SPEC.get("sy", (sx + sz) / 2)
        c = (lo + hi) / 2
        sh = Vector(SPEC.get("shift", (0, 0, 0)))
        transform(me, lambda p: Vector(((p.x - c.x) * sx, (p.y - lo.y) * sy, (p.z - c.z) * sz)) + sh)
        return {"scale": [sx, sy, sz], "height": (hi.y - lo.y) * sy, "today_height": SPEC.get("today_height")}
    if "height" in SPEC:
        k = SPEC["height"] / (hi.y - lo.y)
        c = (lo + hi) / 2
        transform(me, lambda p: Vector(((p.x - c.x) * k, (p.y - lo.y) * k, (p.z - c.z) * k)))
        return {"scale": k}
    if "station" in SPEC:
        st = SPEC["station"]
        steel = [p for p, c in zip(me.polygons, cls) if c == "steel"]
        slo, shi = bounds(me, steel)
        wheel = [p for p, c in zip(me.polygons, cls) if c == "wheel"]
        wlo, whi = bounds(me, wheel)
        wc = (wlo + whi) / 2
        roof = [p for p, c in zip(me.polygons, cls) if c == "roof" and fig(p.center).y > wc.y + 0.1 * (hi.y - lo.y)]
        rlo, rhi = bounds(me, roof)
        sx = st["post_x"] / ((shi.x - slo.x) / 2 - 0.02)
        sz = st["post_z"] / ((shi.z - slo.z) / 2 - 0.02)
        sy = st["roof_under"] / (rlo.y - lo.y)
        kw = st["wheel_r"] / ((whi.x - wlo.x) / 2)
        wheel_ids = {i for p in wheel for i in p.vertices}
        for i, v in enumerate(me.vertices):
            p = fig(v.co)
            if i in wheel_ids:
                q = Vector(((p.x - wc.x) * kw, (p.y - wc.y) * kw + st["wheel_y"], (p.z - wc.z) * kw))
            else:
                q = Vector(((p.x - wc.x) * sx, (p.y - lo.y) * sy, (p.z - wc.z) * sz))
            # the peaked roof kept low (today's is flat; the lift behind stays in sight)
            if q.y > st["roof_under"]:
                q.y = st["roof_under"] + (q.y - st["roof_under"]) * 0.55
            v.co = blend(q)
        me.update()
        return {"scale": [sx, sy, sz], "wheel_scale": kw, "height": st["roof_under"] + ((hi.y - lo.y) * sy - st["roof_under"]) * 0.55}
    if "chair" in SPEC:
        ch = SPEC["chair"]
        seat = [p for p, c in zip(me.polygons, cls) if c == "seat"]
        slo, shi = bounds(me, seat)
        sx = ch["width"] / (shi.x - slo.x)
        # the seat's top: its highest point in its front half
        top = max(fig(me.vertices[i].co).y for p in seat for i in p.vertices if fig(me.vertices[i].co).z > (slo.z + shi.z) / 2)
        grip = hi.y - 0.045
        sy = ch["hang"] / (grip - top)
        sz = (ch["front"] - ch["back"]) / (shi.z - slo.z)
        cx = (lo.x + hi.x) / 2
        transform(me, lambda p: Vector(((p.x - cx) * sx, (p.y - grip) * sy, (p.z - shi.z) * sz + ch["front"])))
        return {"scale": [sx, sy, sz]}
    if "balloon" in SPEC:
        b = SPEC["balloon"]
        env = [p for p, c in zip(me.polygons, cls) if c in ("red", "yellow", "skirt")]
        elo, ehi = bounds(me, env)
        bas = [p for p, c in zip(me.polygons, cls) if c == "basket" and fig(p.center).y < lo.y + 0.12 * (hi.y - lo.y)]
        blo, bhi = bounds(me, bas)
        sx = b["width"] / (ehi.x - elo.x)
        sy = b["height"] / (ehi.y - elo.y)
        c = (elo + ehi) / 2
        kb = b["basket_w"] / (bhi.x - blo.x)
        bc = (blo + bhi) / 2
        basket_ids = {i for p in bas for i in p.vertices}

        for i, v in enumerate(me.vertices):
            p = fig(v.co)
            if i in basket_ids:
                kz = b["basket_w"] / (bhi.z - blo.z)
                kh = b["basket_h"] / (bhi.y - blo.y)
                q = Vector(((p.x - bc.x) * kb, (p.y - bhi.y) * kh + b["basket_top"], (p.z - bc.z) * kz))
            else:
                q = Vector(((p.x - c.x) * sx, (p.y - elo.y) * sy, (p.z - c.z) * sx))
            v.co = blend(q)
        me.update()
        return {"scale": [sx, sy, sx], "basket_scale": kb, "basket_h": (bhi.y - blo.y) * kb}
    raise RuntimeError("no placement")


def inflate(me, boxes, by=0.007):
    """Thin posts made thick enough (S1): the vertices in each box (the model's frame before placing, in its share of the bounds) pushed out along their normals."""
    if not boxes:
        return 0
    lo, hi = bounds(me)
    moved = 0
    for (a, b) in boxes:
        A, B = Vector(a), Vector(b)
        for v in me.vertices:
            p = fig(v.co)
            q = Vector((p.x, (p.y - lo.y), p.z))
            if A.x <= q.x <= B.x and A.y <= q.y <= B.y and A.z <= q.z <= B.z:
                v.co += v.normal * by
                moved += 1
    me.update()
    return moved


def wall_rule(me, cls, cols, t=0.004, ground=0.03, max_window=0.04):
    """
    A house's parts told mostly by shape (Meshy's texture shades a wall in patches that k-means
    splits): snow by its lightness; the door and the chimney by their colours (k-means); faces inside
    the shell (looking in) are its inside, seen only through the windows; every other upright face
    belongs to the nearest of the four wall planes: standing out of it by more than t it is trim
    (corner posts, frames, boards), flush with it it is wall, unless painted clearly darker than the
    wall (the median of all flush faces), when it is a window pane; a dark patch larger than a window
    is the texture's shading, so wall. Faces neither upright nor snow (under the eaves, ledges) are trim.
    """
    def median(vals):
        vals = sorted(vals)
        tot = sum(a for _, a in vals)
        acc = 0
        for v, a in vals:
            acc += a
            if acc >= tot / 2:
                return v
        return vals[-1][0]
    base = min(fig(v.co).y for v in me.vertices)
    top = max(fig(v.co).y for v in me.vertices)
    labs = [mt.srgb_to_lab(c) for c in cols]
    # the chimney stands above the eaves and the door on the ground: their colours elsewhere mean nothing
    for i, p in enumerate(me.polygons):
        h = (fig(p.center).y - base) / (top - base)
        if (cls[i] == "chimney" and h < 0.62) or (cls[i] == "door" and h > 0.42):
            cls[i] = "wall"
    planes = {}
    for key, axis, sign in (("front", 2, 1), ("back", 2, -1), ("left", 0, 1), ("right", 0, -1)):
        vals = [(fig(p.center)[axis], p.area) for p in me.polygons
                if fig(p.normal)[axis] * sign > 0.9 and fig(p.center)[axis] * sign > 0 and labs[p.index][0] < 75]
        if vals:
            planes[key] = (axis, sign, median(vals))
    where = {}
    for i, p in enumerate(me.polygons):
        n, c = fig(p.normal), fig(p.center)
        if labs[i][0] >= 75:
            cls[i] = "snow"
            continue
        if cls[i] in ("door", "chimney") or abs(n.y) > 0.6:
            if cls[i] not in ("door", "chimney"):
                cls[i] = "trim"
            continue
        key = min(planes, key=lambda k: abs(c[planes[k][0]] - planes[k][2]))
        axis, sign, at = planes[key]
        if n[axis] * sign < -0.5:
            cls[i] = "inside"
            continue
        d = (c[axis] - at) * sign
        where[i] = d
        cls[i] = "trim" if d > t else "flush"
    flush = [i for i, c in enumerate(cls) if c == "flush"]
    ref = [median([(labs[i][k], me.polygons[i].area) for i in flush]) for k in range(3)]
    # Meshy paints the panes on the wall's own large faces: the panes are not faces of their own, so
    # flush faces are wall, and the windows are found by their frames (frame_windows) as anchors
    for i in flush:
        cls[i] = "wall"
    big = 0
    return {"planes": {k: round(v[2], 4) for k, v in planes.items()}, "wall_lab": [round(x, 1) for x in ref], "big_dark_patches": big}


def split_parts(obj, cls):
    """Each part's faces get their own vertices (the edges between parts split), so a part is a run of vertices."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and cls[e.link_faces[0].index] != cls[e.link_faces[1].index]]
    bmesh.ops.split_edges(bm, edges=edges)
    bm.to_mesh(obj.data)
    bm.free()


def islands(me, cls, part):
    """Connected groups of a part's faces: (middle, outward normal, width, height, area, face ids)."""
    faces = [p for p, c in zip(me.polygons, cls) if c == part]
    vert_faces = {}
    for p in faces:
        for v in p.vertices:
            vert_faces.setdefault(v, []).append(p.index)
    seen, out = set(), []
    by_index = {p.index: p for p in faces}
    for p in faces:
        if p.index in seen:
            continue
        stack, grp = [p.index], []
        while stack:
            i = stack.pop()
            if i in seen:
                continue
            seen.add(i)
            grp.append(by_index[i])
            for v in by_index[i].vertices:
                stack.extend(j for j in vert_faces[v] if j not in seen)
        area = sum(q.area for q in grp)
        c = sum((fig(q.center) * q.area for q in grp), Vector()) / max(area, 1e-12)
        n = sum((fig(q.normal) * q.area for q in grp), Vector())
        n = Vector((n.x, 0, n.z)).normalized() if Vector((n.x, 0, n.z)).length > 1e-6 else Vector((0, 0, 1))
        right = Vector((0, 1, 0)).cross(n).normalized()
        pts = [fig(me.vertices[i].co) for q in grp for i in q.vertices]
        w = max(pt.dot(right) for pt in pts) - min(pt.dot(right) for pt in pts)
        h = max(pt.y for pt in pts) - min(pt.y for pt in pts)
        out.append((c, n, w, h, area, [q.index for q in grp]))
    return out


FRAME_LOG = []


def frame_windows(me, cls):
    """Windows found by their frames (cm, after placing): small trim rings on the walls, off the ground; the pane about 0.75 of the frame."""
    out = []
    for c, n, w, h, area, ids in islands(me, cls, "trim"):
        lo = min(fig(me.vertices[v].co).y for i in ids for v in me.polygons[i].vertices)
        upright = sum(me.polygons[i].area for i in ids if abs(fig(me.polygons[i].normal).y) < 0.5) / max(area, 1e-9)
        FRAME_LOG.append([round(x, 3) for x in (c.x, c.y, c.z, w, h, lo, upright, area)])
        if 0.1 < w < 0.5 and 0.1 < h < 0.55 and lo > 0.12 and upright > 0.15 and 0.4 < h / w < 2.6:
            # the middle on the wall's face (the frame's front less its standing out), where the code puts its pane
            front = max(fig(me.vertices[v].co).dot(n) for i in ids for v in me.polygons[i].vertices)
            c = c + n * (front - 0.008 - c.dot(n))
            out.append((c, n, w * 0.75, h * 0.75, area))
    out.sort(key=lambda t: (-t[0].y, t[0].x))
    return out


def windows(me, cls, parts=("window", "door"), min_area=0.01, reach=0.12):
    """Each window (dark window or door-coloured faces gathered by nearness, cm; the door itself, on the ground, left out): its middle, outward normal and size, like snowGlobe.ts windowList."""
    faces = [p for p, c in zip(me.polygons, cls) if c in parts]
    groups = []
    for p in faces:
        c = fig(p.center)
        near = [g for g in groups if any((c - q).length < reach for q in g["pts"])]
        merged = {"pts": [c], "faces": [p]}
        for g in near:
            merged["pts"] += g["pts"]
            merged["faces"] += g["faces"]
            groups.remove(g)
        groups.append(merged)
    out = []
    for g in groups:
        grp = g["faces"]
        area = sum(q.area for q in grp)
        if area < min_area:
            continue
        c = sum((fig(q.center) * q.area for q in grp), Vector()) / area
        n = sum((fig(q.normal) * q.area for q in grp), Vector())
        n = Vector((n.x, 0, n.z)).normalized() if Vector((n.x, 0, n.z)).length > 1e-6 else Vector((0, 0, 1))
        right = Vector((0, 1, 0)).cross(n).normalized()
        pts = [fig(me.vertices[i].co) for q in grp for i in q.vertices]
        w = max(pt.dot(right) for pt in pts) - min(pt.dot(right) for pt in pts)
        h = max(pt.y for pt in pts) - min(pt.y for pt in pts)
        low = min(pt.y for pt in pts)
        if c.y > 0.25 and low > 0.12 and min(w, h) > 0.05:
            out.append((c, n, w, h, area))
    out.sort(key=lambda t: (-t[0].y, t[0].x))
    return out


def main():
    obj, img = mt.load(SRC, PIECE)
    mt.weld(obj)
    me = obj.data
    cols = mt.face_colours(obj, img)
    settled, cls = mt.classify(cols, SPEC["seeds"], 0.5)
    first = Counter(cls)
    dropped = 0
    if SPEC.get("drop"):
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        gone = [f for f in bm.faces if cls[f.index] in SPEC["drop"]]
        keep = [c for f, c in zip(bm.faces, cls) if c not in SPEC["drop"]]
        bmesh.ops.delete(bm, geom=gone, context="FACES")
        loose = [v for v in bm.verts if not v.link_faces]
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
        dropped = len(gone)
        bm.to_mesh(me)
        bm.free()
        cls = keep
    walls = wall_rule(me, cls, cols) if SPEC.get("walls") else None
    if PIECE == "lamp":
        # the lantern's panes are as pale as snow: told by place, the upright faces of the lantern
        top = max(fig(v.co).y for v in me.vertices)
        bot = min(fig(v.co).y for v in me.vertices)
        for i, p in enumerate(me.polygons):
            h = (fig(p.center).y - bot) / (top - bot)
            if cls[i] in ("snow", "pane", "foot") and 0.6 < h < 0.86 and abs(fig(p.normal).y) < 0.5:
                cls[i] = "pane"
            elif cls[i] == "pane":
                cls[i] = "snow" if h > 0.8 else "post"
    if PIECE == "church":
        top = max(fig(v.co).y for v in me.vertices)
        bot = min(fig(v.co).y for v in me.vertices)
        for i, p in enumerate(me.polygons):
            if cls[i] == "cross" and fig(p.center).y < bot + 0.93 * (top - bot):
                cls[i] = "wall"
    if PIECE == "balloon":
        # under the skirt only the basket stays: the lines (painted in the fabric's colours) are drawn by the code
        skirt = [p for p, c in zip(me.polygons, cls) if c == "skirt"]
        sk_lo = min(fig(me.vertices[i].co).y for p in skirt for i in p.vertices)
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        b_lo = min(fig(v.co).y for v in me.vertices)
        b_hi = max(fig(v.co).y for v in me.vertices)
        basket_top = b_lo + 0.12 * (b_hi - b_lo)
        # under the skirt only the basket (the lowest eighth) stays: lines and burner are drawn by the code
        gone = [f for f in bm.faces if fig(f.calc_center_median()).y < sk_lo - 0.005
                and not (cls[f.index] == "basket" and fig(f.calc_center_median()).y < basket_top)]
        cls = [c for f, c in zip(bm.faces, cls) if f not in set(gone)]
        bmesh.ops.delete(bm, geom=gone, context="FACES")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        bm.to_mesh(me)
        bm.free()
        dropped += len(gone)
    moved_in = inflate(me, SPEC.get("inflate", ()), by=0.007 / 1.4)
    placed = place(me, cls)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    if SPEC.get("walls"):
        # a house's frames and panes are its detail: only stray islands are cleaned
        report = {"island_faces_moved": mt.clean_islands(bm, cls)}
    else:
        report = mt.clean(bm, cls)
    bm.free()
    ft.triangulate(obj)
    assert len(me.polygons) == len(cls)
    if SPEC.get("windows_by_hand"):
        wins = [(Vector(c), Vector(n).normalized(), w, h, kind) for c, n, w, h, kind in SPEC["windows_by_hand"]]
    else:
        wins = (frame_windows(me, cls) if SPEC.get("walls") else windows(me, cls)) if SPEC.get("windows") else []
        wins = [(c, n, w, h, "square") for c, n, w, h, _ in wins
                if not any((c - Vector(d)).length < 0.1 for d in SPEC.get("drop_windows", ()))]
    split_parts(obj, cls)
    assert len(me.polygons) == len(cls)
    present = set(cls)
    names = [n for n in SPEC["colours"] if n in present]
    attr = me.attributes.new("_MARK", "INT", "POINT")
    vmark = [0] * len(me.vertices)
    for p, c in zip(me.polygons, cls):
        for v in p.vertices:
            vmark[v] = names.index(c) + 1
    for i, k in enumerate(vmark):
        attr.data[i].value = k
    ft.smooth_normals(obj, 50.0)
    mt.paint_faces(obj, cls, SPEC["colours"])
    shade = ft.shade_folds(obj) if SPEC.get("shade") else None
    ft.wire_material(obj)
    for i in list(bpy.data.images):
        bpy.data.images.remove(i)
    obj.name = "Figure"
    ft.save(OUT)
    anchors = {}
    for k, (c, n, w, h, kind) in enumerate(wins):
        anchors[f"win{k}"] = [round(c.x, 4), round(c.y, 4), round(c.z, 4)]
        anchors[f"win{k}n"] = [round(n.x, 4), round(n.y, 4), round(n.z, 4)]
        # size, and its shape: 0 a square pane, 1 a pointed arch, 2 a glow inside an opening
        anchors[f"win{k}s"] = [round(w, 4), round(h, 4), ["square", "arch", "glow"].index(kind)]
    if PIECE == "lamp":
        pane = [p for p, c in zip(me.polygons, cls) if c == "pane"]
        a, b = bounds(me, pane)
        anchors["lantern"] = [round(x, 4) for x in (a + b) / 2]
    lo, hi = bounds(me)
    with open(OUT[:-len(".blend")] + ".anchors.json", "w") as fh:
        json.dump({"anchors": anchors, "marks": names}, fh)
    print("@@JSON@@" + json.dumps({"ok": True, "piece": PIECE, "tris": len(me.polygons), "verts": len(me.vertices),
                                   "texture_palette_lab": settled, "faces_first": dict(first), "faces_by_part": dict(Counter(cls)),
                                   "dropped_faces": dropped, "walls": walls, "inflated_vertices": moved_in, "placed": placed, "windows": len(wins), "trim_islands": FRAME_LOG,
                                   "bounds": [list(lo), list(hi)], **report, "shade": shade}), flush=True)


main()
