"""Prepares Meshy's Mary for the nativity (the method "meshy"): the same frame, size and colours as the
Blender one, so that only the shape differs.

    python3 .claude/skills/blender-core/scripts/run_in_blender.py --empty \
        living-frame/figures/mary/prepare_meshy_mary.py -- living-frame/figures/mary/meshy-original.glb OUT.blend

`meshy-original.glb` is Meshy's model as delivered (image to 3D from `reference.png`: meshy-t2.5 smart
topology, 8,000 triangles asked, texture meshy-n1; task [Meshy task id]). Here:
- its seams are welded and it is turned to face +z (her front from where her face and hands are),
  set on the ground, its upright axis at the origin, scaled to 1.25 cm;
- its texture is read at each face (its corners and middle) and the face is given one of FIGURES'
  four colours as this texture paints them (`calibrate`: blue is the mantle, light colourless the
  veil, and the warm rest is split into robe and skin by hue where the two groups are most
  distinct; Meshy paints the robe peach, so the plain nearest of the four put most of the robe in
  skin); the hairline and the blush land in skin;
- colour islands smaller than 0.0025 cm2 go to the colour round them, the veil's edge is widened by
  one ring of faces into the mantle, and bands narrower than 0.25 mm are opened away (`open_thin`),
  so no colour band is under 0.25 mm across (each region's narrowest and widest are reported);
- then `figure_tools` as for the Blender Mary: smooth normals, the shading in the folds, the material.
"""
import json
import math
import os
import sys
from collections import Counter

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import figure_tools as ft  # noqa: E402
from meshy_tools import (  # noqa: E402
    check_bands, clean_islands, face_colours, hex_rgb, load as load_meshy, open_thin, otsu, smooth_edges, srgb_to_lab, weld, widen)

SRC, OUT = sys.argv[sys.argv.index("--") + 1:][:2]
HEIGHT = 1.25
PARTS = list(ft.MARY_COLOURS)          # mantle, robe, veil, skin
L_WEIGHT = 0.35


PART_LAB = {p: srgb_to_lab(hex_rgb(ft.MARY_COLOURS[p])) for p in PARTS}


def nearest_part(rgb):
    lab = srgb_to_lab(rgb)
    best, bd = None, 1e9
    for p, q in PART_LAB.items():
        d = (L_WEIGHT * (lab[0] - q[0])) ** 2 + (lab[1] - q[1]) ** 2 + (lab[2] - q[2]) ** 2
        if d < bd:
            best, bd = p, d
    return best


def calibrate(cols):
    """
    Each face's part from the texture, against FIGURES' four as this texture paints them (CIE Lab):
    - the mantle: blue (b* under -10);
    - the veil: light and nearly without colour (L* over 60, chroma under 12); darker colourless faces
      (the blue's shaded edges) go to the mantle;
    - the rest are warm, robe or skin. Meshy paints the robe peach (about L 74, a 8, b 22), close to
      its skin (about L 72, a 17, b 31), so the plain nearest of the four put most of the robe in skin.
      They are told apart by hue: each warm face's place along the line from FIGURES' robe to its
      skin in (a*, b*), split where the two groups are most distinct (Otsu).
    Returns the split and each face's part.
    """
    labs = [srgb_to_lab(c) for c in cols]
    r, k = PART_LAB["robe"][1:], PART_LAB["skin"][1:]
    d = (k[0] - r[0], k[1] - r[1])
    dl = math.hypot(*d)
    cls, warm, along = [], [], {}
    for i, (L, a, b) in enumerate(labs):
        if b < -10:
            cls.append("mantle")
        elif math.hypot(a, b) < 12:
            cls.append("veil" if L > 60 else "mantle")
        else:
            cls.append(None)
            warm.append(i)
            along[i] = ((a - r[0]) * d[0] + (b - r[1]) * d[1]) / dl
    cut = otsu([along[i] for i in warm])
    for i in warm:
        cls[i] = "skin" if along[i] > cut else "robe"
    return {"robe_to_skin_cut": round(cut, 2), "robe_axis_ab": [round(v, 2) for v in r], "skin_axis_ab": [round(v, 2) for v in k]}, cls


def main():
    obj, img = load_meshy(SRC, "Mary")
    cols = face_colours(obj, img)
    raw_counts = Counter(nearest_part(c) for c in cols)
    centres, cls = calibrate(cols)
    calibrated = centres
    # the colours are per face; welding keeps the faces (only seam vertices merge), so the order holds
    weld(obj)
    me = obj.data
    assert len(me.polygons) == len(cls)

    # turn her to face +z: from her axis toward the middle of her face and hands
    zs = [v.co.z for v in me.vertices]
    lo, hi = min(zs), max(zs)
    mid = [v.co for v in me.vertices if lo + 0.4 * (hi - lo) <= v.co.z <= lo + 0.7 * (hi - lo)]
    axis = sum(mid, Vector()) / len(mid)
    skin = [me.polygons[i].center for i, c in enumerate(cls) if c == "skin" and me.polygons[i].center.z > lo + 0.45 * (hi - lo)]
    front = sum(skin, Vector()) / len(skin) - axis
    turn = math.atan2(front.x, -front.y)          # 0 when she already faces Blender's -y (+z in the page)
    me.transform(Matrix.Translation((-axis.x, -axis.y, 0)))
    me.transform(Matrix.Rotation(-turn, 4, "Z"))
    extent = ft.finish(obj, HEIGHT)

    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    moved = clean_islands(bm, cls)
    grown = widen(bm, cls, "veil", "mantle")
    moved += clean_islands(bm, cls)
    thin, passes = smooth_edges(bm, cls), 0
    for passes in range(1, 4):
        thin += open_thin(bm, cls)
        thin += smooth_edges(bm, cls, 1)
        moved += clean_islands(bm, cls)
        band = check_bands(bm, cls)
        if sum(v["thin_faces"] for v in band.values()) == 0:
            break
    bm.free()

    ft.triangulate(obj)  # already triangles; keeps the face order
    assert len(me.polygons) == len(cls)
    ft.smooth_normals(obj)
    attr = me.color_attributes.new(name=ft.ATTR, type="FLOAT_COLOR", domain="CORNER")
    lin = {p: ft.hex_linear(ft.MARY_COLOURS[p]) for p in PARTS}
    for p, c in zip(me.polygons, cls):
        r, g, b = lin[c]
        for li in p.loop_indices:
            attr.data[li].color = (r, g, b, 1.0)
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = me.color_attributes.find(ft.ATTR)
    for layer in list(me.uv_layers):
        me.uv_layers.remove(layer)
    shade = ft.shade_folds(obj)
    ft.wire_material(obj)
    for i in list(bpy.data.images):
        bpy.data.images.remove(i)
    ft.save(OUT)
    print("@@JSON@@" + json.dumps({
        "ok": True, "saved": OUT, "verts": len(me.vertices), "tris": len(me.polygons), "turned_deg": round(math.degrees(turn), 1),
        "extent": extent, "faces_nearest_of_four": dict(raw_counts), "warm_split": calibrated, "faces_by_part": dict(Counter(cls)),
        "island_faces_moved": moved, "veil_faces_added": grown, "thin_band_faces_moved": thin, "opening_passes": passes, "regions_cm": band, "shade": shade}), flush=True)


main()
