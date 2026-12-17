"""Prepares a Meshy figure for the nativity, as Mary was (`mary/prepare_meshy_mary.py`): its own frame,
its planned size, the part colours of FIGURES on its faces, the same shading in its folds.

    python3 .claude/skills/blender-core/scripts/run_in_blender.py --empty \
        living-frame/figures/prepare_meshy_figure.py -- <figure> <meshy-original.glb> OUT.blend

<figure> is one of SPECS below (the Child, Joseph, the two shepherds). Meshy's model as delivered is
kept in `living-frame/figures/<figure>/meshy-original.glb`; its picture and prompt beside it. Here:
- the seams are welded; a base Meshy added under the feet is cut off (`cut`, a share of the height);
- the texture is read at each face and the face gets one of the figure's FIGURES colours as this
  texture paints them (`meshy_tools.classify`: k-means in CIE Lab started from FIGURES' colours, or
  from the texture's own colour for each part where those went wrong (`seeds`), lightness weighted
  less than hue), then cleaned as Mary's (no island under 0.0025 cm2, no band under 0.25 mm);
- a standing or kneeling figure keeps Meshy's front (it faces the camera of its picture, as Mary did)
  and is scaled to its height with the middle of its body on the ground at the origin
  (`figure_tools.finish`); the Child is laid along z with his head at -z and his face up, centred,
  his underside 0.09 below his middle as in code, and fitted to the code Child's length, width and
  thickness (N1: the animals' muzzles stay 0.15 cm clear of him);
- a hand that holds a staff or crook drawn in code is found and written beside the .blend as an
  anchor (`<OUT>.anchors.json`, in the figure's frame): the middle of the skin faces in a box;
- then `figure_tools`: smooth normals, the shading in the folds, the material.
"""
import json
import math
import os
import sys
from collections import Counter

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import figure_tools as ft  # noqa: E402
import meshy_tools as mt  # noqa: E402

# Each figure: its FIGURES colours (nativityLayout.ts), its size, and what is special about it.
# Parts that Meshy painted but FIGURES has no colour for go to the nearest part: the kneeling
# shepherd's bare hair and beard to his `band` (dark brown), the sandals to the darkest part.
SPECS = {
    "child": {
        "colours": {"wrap": "#f0e3c6", "band": "#d8c49e", "skin": "#d99c74"},
        # Meshy painted the wrap beige and the bands tan, far darker than FIGURES': started from
        # FIGURES' colours, the wrap took no face at all. Started instead from the texture's own
        # colour for each part (its clusters, read 17 Dec: the lightest beige, the darker tan, the
        # orange of the face).
        "seeds": {"wrap": "#d3b48f", "band": "#b68a58", "skin": "#c37f54"},
        "length": 0.74,            # CHILD.length
        "under": 0.09,             # his underside below his middle, as the code's Child
        # Meshy made him fatter than the code's Child (0.33 wide, 0.35 thick, his head raised), so
        # the ox's muzzle came within 0.04 cm of him in the centre view (N1 asks 0.15). He is fitted
        # to the code Child's width (0.23 cm) and a little under its thickness (0.21 for 0.22), his
        # length kept: at 0.22 the ox's muzzle was 0.148 away.
        "width": 0.228,
        "thickness": 0.21,
        "l_weight": 1.0,
    },
    "joseph": {
        "colours": {"cloak": "#6e4a2a", "robe": "#c79a46", "headcloth": "#8c6a42", "beard": "#8a7a6c", "skin": "#e0b48e"},
        "height": 1.95,
        "cut": 0.055,              # Meshy stood him on a round base about 5 % of his height
        "anchors": {"staffHand": {"x": [0.02, 1.0], "y": [0.3, 0.62], "part": "skin"}},  # his left fist (+x)
        # the sandals came out grey, the beard's colour: beard only above his shoulders, the rest cloak
        "only_above": {"beard": [0.7, "cloak"]},
        "l_weight": 0.5,
    },
    "shepherd-standing": {
        "colours": {"tunic": "#8a6c4a", "fleece": "#c9bc9e", "headcloth": "#a8946c", "band": "#4e3a2c", "beard": "#4a3e34", "skin": "#c3906a"},
        # started from FIGURES' colours the head cloth and the tunic changed places (both brown);
        # started from the texture's own colour for each part (its clusters, read 17 Dec)
        "seeds": {"tunic": "#7c5533", "fleece": "#ad987c", "headcloth": "#99764c", "band": "#402b16", "beard": "#0b0704", "skin": "#ba7c50"},
        "height": 1.66,
        "anchors": {"crookHand": {"x": [-1.0, -0.05], "y": [0.5, 0.8], "part": "skin"}},  # his right fist (-x)
        "l_weight": 0.5,
    },
    "shepherd-kneeling": {
        "colours": {"tunic": "#d06c48", "cloak": "#8c6c48", "headcloth": "#efe6d0", "band": "#6a3a28", "skin": "#c99a72"},
        "height": 1.15,
        "l_weight": 0.5,
    },
    # ---- the third batch (17 Dec): the wise men, the angel in parts, the animals ----
    "king-gold": {
        "colours": {"robe": "#b8243a", "mantle": "#dcaa40", "crown": "#f0cc5a", "skin": "#e0b391", "hair": "#d9d2c6", "gift": "#e0ad2e"},
        # started from FIGURES' colours, his crown and casket went into his gold mantle; from the
        # texture's own (17 Dec) the bright gold is one part, the crown above his brow and the casket
        # (and the mantle's lit folds, nearly the casket's colour) below
        "seeds": {"robe": "#98151d", "mantle": "#bb822e", "crown": "#f5ba5a", "skin": "#d89266", "hair": "#dcc7af"},
        "only_above": {"crown": [0.85, "gift"]},
        "height": 2.02,
        "l_weight": 0.5,
    },
    "king-frankincense": {
        "colours": {"robe": "#2a8a64", "mantle": "#9a3c78", "crown": "#f0cc5a", "skin": "#b98a62", "hair": "#2e2622"},
        "height": 2.0,
        # the censer and its chain are drawn in code, hanging from his left fist (+x)
        "anchors": {"censerHand": {"x": [0.02, 1.0], "y": [0.3, 0.62], "part": "skin"}},
        "l_weight": 0.5,
    },
    "king-myrrh": {
        # his mantle and his jar are the same cream (#e8e2d4, #eadfc6): the texture cannot tell them
        # apart, and both take the mantle's
        "colours": {"robe": "#7a46ae", "mantle": "#e8e2d4", "crown": "#f0cc5a", "skin": "#8a5a40", "hair": "#1f1a18"},
        "height": 1.98,
        "l_weight": 0.5,
    },
    "angel": {
        "colours": {"robe": "#f5f2ea", "gold": "#d9ab3a", "hair": "#9a6e32", "skin": "#e8c3a0"},
        # started from FIGURES' colours her hair took the sash's gold and her face the hair's; from
        # the texture's own (17 Dec), and her hair only on her head (the hem's shadow went to it)
        "seeds": {"robe": "#decbb9", "skin": "#d69166", "hair": "#925e11", "gold": "#c29130"},
        "only_above": {"hair": [0.6, "robe"]},
        "height": 1.68,
        # where her wings are fixed: her back, between the shoulders (code: 0.73 of her height, 0.05 out)
        "wing_root": {"y": 0.73, "x": 0.05},
        "l_weight": 0.5,
    },
    "angel-wing": {
        "colours": {"wing": "#f3efe4", "gold": "#d9ab3a"},
        # its joint at the origin, spreading along +x, up +y, its carved face toward +z; 1 cm long
        # (the code's wing reaches 1.02 cm from its root)
        "wing": {"length": 1.0},
        "l_weight": 0.5,
    },
    "ox": {
        "colours": {"hide": "#8a6644", "muzzle": "#b89a7a", "horn": "#c4b48e", "hoof": "#2e2620"},
        # the second picture's ox (head held high, 17 Dec): its colours from the texture's own
        "seeds": {"hide": "#7f5029", "muzzle": "#e2b184", "horn": "#a2855b", "hoof": "#453221"},
        # any pale faces at the top of the head are horn
        "regions": [("horn", ("muzzle",), lambda c, d: c[1] > 0.8 * d["h"])],
        "height": 1.31,
        # the muzzle, for N1: muzzle-coloured, on the raised head at the front
        "marks": [("muzzle", lambda p, vc, d: "muzzle" in vc and p[1] > 0.45 * d["h"] and p[2] > d["z1"] - 0.3 * d["L"])],
        "l_weight": 0.5,
    },
    "donkey": {
        "colours": {"coat": "#7d726a", "muzzle": "#cfc4b2", "mane": "#3a322d", "hoof": "#2b2622"},
        "height": 1.28,
        # the muzzle (N1), and the right ear, which flicks (PART.ear) about its root
        "marks": [
            # the muzzle: pale, at the front of the head (not the pale insides of the ears above it)
            ("muzzle", lambda p, vc, d: "muzzle" in vc and 0.5 * d["h"] < p[1] < 0.78 * d["h"] and p[2] > d["z1"] - 0.15 * d["L"]),
            # the right ear: above the poll on its right, over the head (not the mane behind it)
            ("earR", lambda p, vc, d: p[0] < -0.012 and p[1] > 0.8 * d["h"] and p[2] > d["z1"] - 0.25 * d["L"]),
        ],
        "l_weight": 0.5,
    },
    "camel": {
        "colours": {"coat": "#b98a57", "blanket": "#8a1f2e", "trim": "#d9a73c", "hoof": "#5a4632"},
        "height": 1.95,
        # for the views' checks: its head, its hump under the cloth, its hooves
        "marks": [
            ("head", lambda p, vc, d: p[2] > d["z1"] - 0.22 * d["L"] and p[1] > 0.72 * d["h"]),
            ("hump", lambda p, vc, d: p[1] > 0.62 * d["h"] and d["z0"] + 0.3 * d["L"] < p[2] < d["z0"] + 0.6 * d["L"]),
            ("hooves", lambda p, vc, d: p[1] < 0.04 * d["h"]),
        ],
        "l_weight": 0.5,
    },
    "sheep": {
        # one model for all three sheep (each recoloured in the page): sheep-c's colours
        "colours": {"wool": "#e9e3d5", "face": "#5a4c44", "leg": "#4e423b"},
        "height": 0.47,
        # the head, which grazes (PART.graze) about its neck
        "marks": [("head", lambda p, vc, d: p[2] > d["z1"] - 0.3 * d["L"] and p[1] > 0.6 * d["h"])],
        "l_weight": 0.5,
    },
    "lamb": {
        "colours": {"wool": "#f1ece0", "face": "#cfc5b4", "hoof": "#3a3330"},
        # Meshy painted wool and face the same greyish beige: wool and hooves from the texture's own
        # colours (17 Dec), the face as the front of the head
        "seeds": {"wool": "#c8baa0", "hoof": "#5f5243"},
        "regions": [("face", ("wool",), lambda c, d: c[2] > d["z1"] - 0.12 * d["L"] and c[1] > 0.45 * d["h"])],
        "height": 0.36,
        "l_weight": 0.5,
    },
}

args = sys.argv[sys.argv.index("--") + 1:]
FIGURE, SRC, OUT = args[0], args[1], args[2]
SPEC = SPECS[FIGURE]
COLOURS = SPEC["colours"]


def assign_unknown(bm, cls, unknown):
    """Faces with no texture of their own (the cut's cap) take the part most of their neighbours have."""
    for _ in range(50):
        left = [i for i in unknown if cls[i] is None]
        if not left:
            return
        for i in left:
            votes = Counter(cls[n.index] for e in bm.faces[i].edges for n in e.link_faces if n.index != i and cls[n.index] is not None)
            if votes:
                cls[i] = votes.most_common(1)[0][0]
    for i in unknown:
        if cls[i] is None:
            cls[i] = next(iter(COLOURS))


def face_angle_estimate(me, cls):
    """The way the face (skin in the top fifth) points in plan, from the upright axis: 0 is Blender's -y."""
    zs = [v.co.z for v in me.vertices]
    lo, hi = min(zs), max(zs)
    mid = [v.co for v in me.vertices if lo + 0.4 * (hi - lo) <= v.co.z <= lo + 0.7 * (hi - lo)]
    axis = sum(mid, Vector()) / len(mid)
    face = [me.polygons[i].center for i, c in enumerate(cls) if c == "skin" and me.polygons[i].center.z > lo + 0.8 * (hi - lo)]
    if not face:
        return None
    d = sum(face, Vector()) / len(face) - axis
    return round(math.degrees(math.atan2(d.x, -d.y)), 1)


def lay_child(obj, cls):
    """The Child along the figure's z (Blender y), head at -z (Blender +y), face up, centred; scaled to his length."""
    me = obj.data
    pts = [v.co.copy() for v in me.vertices]
    cx = sum(p.x for p in pts) / len(pts)
    cy = sum(p.y for p in pts) / len(pts)
    sxx = sum((p.x - cx) ** 2 for p in pts)
    syy = sum((p.y - cy) ** 2 for p in pts)
    sxy = sum((p.x - cx) * (p.y - cy) for p in pts)
    ang = 0.5 * math.atan2(2 * sxy, sxx - syy)            # the long axis in plan
    long_dir = Vector((math.cos(ang), math.sin(ang), 0))
    skin = [me.polygons[i].center for i, c in enumerate(cls) if c == "skin"]
    head = sum(skin, Vector()) / len(skin)
    if (head - Vector((cx, cy, head.z))).dot(long_dir) < 0:
        long_dir = -long_dir
    # turn about Blender z so the head points to +y
    turn = math.atan2(long_dir.x, long_dir.y)
    me.transform(Matrix.Translation((-cx, -cy, 0)))
    me.transform(Matrix.Rotation(turn, 4, "Z"))
    # roll about the long axis (Blender y) so the face looks up (+z)
    n = Vector()
    for i, c in enumerate(cls):
        if c == "skin":
            n += me.polygons[i].normal * me.polygons[i].area
    roll = math.atan2(n.x, n.z)
    me.transform(Matrix.Rotation(roll, 4, "Y"))
    # centre; scale to his length, width and thickness; underside at -under
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    k = Vector((SPEC["width"] / (max(xs) - min(xs)), SPEC["length"] / (max(ys) - min(ys)), SPEC["thickness"] / (max(zs) - min(zs))))
    c = Vector(((max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, min(zs)))
    for v in me.vertices:
        d = v.co - c
        v.co = Vector((d.x * k.x, d.y * k.y, d.z * k.z))
        v.co.z -= SPEC["under"]
    me.update()
    k = [round(k.x, 4), round(k.y, 4), round(k.z, 4)]
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    return {"turned_deg": round(math.degrees(turn), 1), "rolled_deg": round(math.degrees(roll), 1), "scale_xyz_blender": k,
            "x": [round(min(xs), 4), round(max(xs), 4)], "y": [round(min(zs), 4), round(max(zs), 4)], "z": [round(-max(ys), 4), round(-min(ys), 4)]}


def anchors(me, cls):
    """Each anchor: the middle of the faces of its part inside its box (x in cm, y as a share of the height; the figure's frame)."""
    out = {}
    zs = [v.co.z for v in me.vertices]
    lo, hi = min(zs), max(zs)
    for name, a in SPEC.get("anchors", {}).items():
        pts = []
        for i, c in enumerate(cls):
            if c != a["part"]:
                continue
            p = me.polygons[i].center
            x, y = p.x, (p.z - lo) / (hi - lo)
            if a["x"][0] <= x <= a["x"][1] and a["y"][0] <= y <= a["y"][1]:
                pts.append(p)
        if not pts:
            raise RuntimeError(f"anchor {name}: no {a['part']} faces in its box")
        # the hand is the part's farthest reach from the body's upright axis in that box: the faces
        # within a fist's size (3 % of the height) of the farthest one
        far = max(pts, key=lambda p: p.x * p.x + p.y * p.y)
        fist = [p for p in pts if (p - far).length <= 0.03 * (hi - lo)]
        m = sum(fist, Vector()) / len(fist)
        out[name] = [round(c, 5) for c in ft.blender_to_fig(m)]
        out[name + "Faces"] = len(fist)
    return out


def dims_of(me):
    pts = [ft.blender_to_fig(v.co) for v in me.vertices]
    xs, ys, zs = [p[0] for p in pts], [p[1] for p in pts], [p[2] for p in pts]
    return pts, {"h": max(ys) - min(ys), "y0": min(ys), "x0": min(xs), "x1": max(xs), "z0": min(zs), "z1": max(zs), "L": max(zs) - min(zs)}


def apply_marks(me, cls):
    """Each vertex's part (`_MARK`: 0 none, k the k-th of SPEC's marks), the first mark that takes it."""
    marks = SPEC.get("marks", [])
    if not marks:
        return {}
    pts, d = dims_of(me)
    vc = [set() for _ in me.vertices]
    for i, p in enumerate(me.polygons):
        for v in p.vertices:
            vc[v].add(cls[i])
    attr = me.attributes.new("_MARK", "INT", "POINT")
    counts = Counter()
    for i, p in enumerate(pts):
        k = 0
        for j, (name, test) in enumerate(marks):
            if test(p, vc[i], d):
                k = j + 1
                counts[name] += 1
                break
        attr.data[i].value = k
    for name, _ in marks:
        if not counts[name]:
            raise RuntimeError(f"mark {name}: no vertex")
    return dict(counts)


def part_anchors(me):
    """Pivots of the moving parts and the angel's wing joint, in the figure's frame."""
    out = {}
    pts, d = dims_of(me)
    marks = [m[0] for m in SPEC.get("marks", [])]
    mark = me.attributes.get("_MARK")

    def of(name):
        k = marks.index(name) + 1
        return [p for i, p in enumerate(pts) if mark.data[i].value == k]
    if "head" in marks and FIGURE == "sheep":
        head = of("head")
        z0 = min(p[2] for p in head)
        ring = [p for p in head if p[2] < z0 + 0.03 * d["L"]]
        out["neck"] = [round(sum(p[k] for p in ring) / len(ring), 5) for k in range(3)]
    if "earR" in marks:
        ear = of("earR")
        y0 = min(p[1] for p in ear)
        ring = [p for p in ear if p[1] < y0 + 0.03 * d["h"]]
        out["earRoot"] = [round(sum(p[k] for p in ring) / len(ring), 5) for k in range(3)]
    if SPEC.get("wing_root"):
        w = SPEC["wing_root"]
        y = d["y0"] + w["y"] * d["h"]
        back = [p for p in pts if abs(p[0]) < 0.05 * d["h"] and abs(p[1] - y) < 0.03 * d["h"]]
        zb = min(p[2] for p in back)
        out["wingRoot"] = [round(w["x"] * d["h"], 5), round(y, 5), round(zb + 0.01, 5)]
    return out


def place_wing(obj):
    """The wing: its joint (the thick end, its first 12 %) at the origin, scaled to its length."""
    me = obj.data
    pts = [ft.blender_to_fig(v.co) for v in me.vertices]
    x0, x1 = min(p[0] for p in pts), max(p[0] for p in pts)
    joint = [p for p in pts if p[0] < x0 + 0.12 * (x1 - x0)]
    root = [sum(p[k] for p in joint) / len(joint) for k in range(3)]
    k = SPEC["wing"]["length"] / (x1 - x0)
    rb = ft.fig_to_blender(root)
    for v in me.vertices:
        v.co = (v.co - rb) * k
    me.update()
    pts = [ft.blender_to_fig(v.co) for v in me.vertices]
    return {"root_was": [round(c, 4) for c in root], "scale": round(k, 5),
            "x": [round(min(p[0] for p in pts), 4), round(max(p[0] for p in pts), 4)],
            "y": [round(min(p[1] for p in pts), 4), round(max(p[1] for p in pts), 4)],
            "z": [round(min(p[2] for p in pts), 4), round(max(p[2] for p in pts), 4)]}


def main():
    obj, img = mt.load(SRC, FIGURE)
    mt.weld(obj)
    if SPEC.get("cut"):
        mt.cut_base(obj, SPEC["cut"])
    cols = mt.face_colours(obj, img)
    settled, cls = mt.classify(cols, SPEC.get("seeds", COLOURS), SPEC["l_weight"])
    raw = Counter(cls)
    me = obj.data
    assert len(me.polygons) == len(cls)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    # the cut's cap: flat faces facing straight down at the bottom have no texture of their own
    lowest = min(v.co.z for v in me.vertices)
    cap = [f.index for f in bm.faces if f.normal.z < -0.99 and max(v.co.z for v in f.verts) < lowest + 1e-4] if SPEC.get("cut") else []
    for i in cap:
        cls[i] = None
    assign_unknown(bm, cls, cap)
    bm.free()

    for part, (share, fallback) in SPEC.get("only_above", {}).items():
        zs = [v.co.z for v in me.vertices]
        lo, hi = min(zs), max(zs)
        for i, p in enumerate(me.polygons):
            if cls[i] == part and p.center.z < lo + share * (hi - lo):
                cls[i] = fallback

    if FIGURE == "child":
        placed = lay_child(obj, cls)
        estimate = None
    elif SPEC.get("wing"):
        placed = place_wing(obj)
        estimate = None
    else:
        estimate = face_angle_estimate(me, cls)
        placed = ft.finish(obj, SPEC["height"])

    # parts told by place where the texture cannot tell them by colour (SPEC "regions")
    if SPEC.get("regions"):
        _, d = dims_of(me)
        for part, among, test in SPEC["regions"]:
            for i, p in enumerate(me.polygons):
                if cls[i] in among and test(ft.blender_to_fig(p.center), d):
                    cls[i] = part

    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    report = mt.clean(bm, cls)
    bm.free()

    ft.triangulate(obj)  # already triangles; keeps the face order
    assert len(me.polygons) == len(cls)
    found = anchors(me, cls)
    marked = apply_marks(me, cls)
    found.update(part_anchors(me))
    ft.smooth_normals(obj)
    mt.paint_faces(obj, cls, COLOURS)
    shade = ft.shade_folds(obj)
    ft.wire_material(obj)
    for i in list(bpy.data.images):
        bpy.data.images.remove(i)
    obj.name = "Figure"
    ft.save(OUT)
    anchor_file = OUT[:-len(".blend")] + ".anchors.json" if OUT.endswith(".blend") else OUT + ".anchors.json"
    points = {k: v for k, v in found.items() if not k.endswith("Faces")}
    with open(anchor_file, "w") as fh:
        json.dump({"anchors": points, "marks": [m[0] for m in SPEC["marks"]]} if SPEC.get("marks") else points, fh)
    print("@@JSON@@" + json.dumps({
        "ok": True, "figure": FIGURE, "saved": OUT, "verts": len(me.vertices), "tris": len(me.polygons), "placed": placed,
        "face_points_deg": estimate, "cap_faces": len(cap), "texture_palette_lab": settled, "faces_first": dict(raw),
        "faces_by_part": dict(Counter(cls)), "anchors": found, "marked_vertices": marked, "anchor_file": anchor_file, **report, "shade": shade}), flush=True)


main()
