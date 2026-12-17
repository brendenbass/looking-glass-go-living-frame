"""
The lift's chair, built in Blender to the village builder's shape (HANDOFF-lively.md, "Where the
models go": a low back to the waist and a rail each side, so the rider is seen), with the Meshy
chair's softness (every edge rounded). Origin at the grip on the cable, +y up, +z the way it faces.
  Hanger 0.036 square from the grip back to z -0.11 and down to the back's top; seat 0.46 wide
  (x +-0.23), 0.045 thick, its top 0.68 below the grip, z -0.06 to +0.10; back up to 0.13 over the
  seat, z -0.095 to -0.06; a rail each side at x +-0.23, 0.11 over the seat, z -0.08 to +0.10, on a
  post at its front; a clamp round the cable at the grip.
Parts (marks): seat (recoloured #ff7a1a / #3ad16b by the code), steel.
Usage: run_in_blender.py --empty living-frame/figures/build_village_chair.py -- <out.blend>
"""
import json
import os
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import figure_tools as ft  # noqa: E402
import meshy_tools as mt  # noqa: E402

OUT = sys.argv[sys.argv.index("--") + 1:][0]
SEAT_TOP, HANG_W, ROUND = -0.68, 0.036, 0.006
COLOURS = {"seat": "#ff7a1a", "steel": "#4a4f57"}
h = HANG_W / 2
# boxes: (x0, x1, y0, y1, z0, z1, part), in the chair's frame (x its left, y up, z its front)
BOXES = [
    (-0.035, 0.035, -0.04, 0.035, -0.045, 0.045, "steel"),                       # the clamp round the cable
    (-h, h, -h, h, -0.11 - h, 0.0, "steel"),                                     # the hanger back from the grip
    (-h, h, SEAT_TOP + 0.13, h, -0.11 - h, -0.11 + h, "steel"),                  # and down behind the back
    (-0.23, 0.23, SEAT_TOP - 0.045, SEAT_TOP, -0.06, 0.10, "seat"),              # the seat
    (-0.225, 0.225, SEAT_TOP - 0.01, SEAT_TOP + 0.13, -0.095, -0.06, "seat"),    # the low back (a little narrower: no shared plane with the seat)
    (-0.2, 0.2, SEAT_TOP + 0.13 - 0.02, SEAT_TOP + 0.13 + 0.012, -0.11 - h, -0.058, "steel"),  # the hanger's foot along the back
]
for sx in (-1, 1):
    x = sx * 0.23
    BOXES.append((x - 0.016, x + 0.016, SEAT_TOP + 0.11 - 0.016, SEAT_TOP + 0.11 + 0.016, -0.08, 0.10, "steel"))   # rail
    BOXES.append((x - 0.016, x + 0.016, SEAT_TOP - 0.03, SEAT_TOP + 0.11, 0.10 - 0.03, 0.10, "steel"))           # its post


def main():
    ft.clear_scene()
    bm = bmesh.new()
    part_of_face = []
    for x0, x1, y0, y1, z0, z1, part in BOXES:
        res = bmesh.ops.create_cube(bm, size=1.0)
        verts = res["verts"]
        for v in verts:
            # unit cube to the box, in the figure's frame, then Blender's (x, -z, y)
            fx = x0 + (v.co.x + 0.5) * (x1 - x0)
            fy = y0 + (v.co.y + 0.5) * (y1 - y0)
            fz = z0 + (v.co.z + 0.5) * (z1 - z0)
            v.co = ft.fig_to_blender((fx, fy, fz))
        faces = list({f for v in verts for f in v.link_faces})
        edges = list({e for f in faces for e in f.edges})
        before = set(bm.faces)
        bmesh.ops.bevel(bm, geom=edges + verts, offset=ROUND, segments=1, affect="EDGES", profile=0.5)
        for f in bm.faces:
            if f not in before or f in faces:
                f.tag = True
        for f in bm.faces:
            if f.tag:
                part_of_face.append((f, part))
                f.tag = False
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.faces.ensure_lookup_table()
    # each face's part by the box it lies in (after the triangulation)
    def part_at(c):
        p = ft.blender_to_fig(c)
        inside = [b for b in BOXES if b[0] - 0.01 <= p[0] <= b[1] + 0.01 and b[2] - 0.01 <= p[1] <= b[3] + 0.01 and b[4] - 0.01 <= p[2] <= b[5] + 0.01]
        # the smallest box that holds it (the hanger's foot lies against the back)
        best = min(inside, key=lambda b: (b[1] - b[0]) * (b[3] - b[2]) * (b[5] - b[4]), default=None)
        return best[6] if best else "steel"
    obj = ft.object_from_bmesh("Figure", bm)
    me = obj.data
    cls = [part_at(p.center) for p in me.polygons]
    # each part its own vertices
    b2 = bmesh.new()
    b2.from_mesh(me)
    b2.faces.ensure_lookup_table()
    split = [e for e in b2.edges if len(e.link_faces) == 2 and cls[e.link_faces[0].index] != cls[e.link_faces[1].index]]
    bmesh.ops.split_edges(b2, edges=split)
    b2.to_mesh(me)
    b2.free()
    names = list(COLOURS)
    attr = me.attributes.new("_MARK", "INT", "POINT")
    for p, c in zip(me.polygons, cls):
        for v in p.vertices:
            attr.data[v].value = names.index(c) + 1
    ft.smooth_normals(obj, 40.0)
    mt.paint_faces(obj, cls, COLOURS)
    ft.wire_material(obj)
    ft.save(OUT)
    with open(OUT[:-len(".blend")] + ".anchors.json", "w") as fh:
        json.dump({"anchors": {"grip": [0, 0, 0], "seatTop": [0, SEAT_TOP, 0.02]}, "marks": names}, fh)
    print("@@JSON@@" + json.dumps({"ok": True, "tris": len(me.polygons), "verts": len(me.vertices), "faces": {n: cls.count(n) for n in names}}))


main()
