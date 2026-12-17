"""
The village's people from Meshy, cut into parts at their joints for the lively village's pose code
(PLAN-village.md section 6; the village builder's `living-frame/src/scene/rig.ts` and `skierRound.ts`).

Each part is brought into its own frame as rig.ts defines it: the origin at the joint it hangs from,
+y along the bone toward the next joint (for the body and the head: up), +z its front, +x = y cross z.
The limbs are stretched along the bone to the code's bone lengths (SKIER or BODY), so a part laid on
the code's joints spans them exactly; across the bone they keep the model's shape at one scale. The
body is scaled so its shoulders sit at the code's shoulder height; the head sits on the collar.

Cuts: a plane through each joint across the bone (the faces near it bisected first, so every cut is
clean), each opening closed with a cap, and a small ball at each joint that bends (shoulder, elbow,
hip, knee), carried by the part below it and centred on its pivot, a little inside the limb: when the
joint bends the ball fills the wedge that opens on the outer side. Colours: the village's (lively.ts
COLOURS and JACKETS), one per part of the clothes; the jacket's is recoloured per person in code.

Usage (headless, through the blender-core runner):
  run_in_blender.py --empty living-frame/figures/prepare_village_person.py -- <skier|climber> <meshy.glb> <out.blend>
Writes <out>.blend (one object "Figure", each part's vertices marked by `_MARK`) and <out>.anchors.json.
"""
import json
import math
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
WHO, SRC, OUT = args[0], args[1], args[2]

PARTS = ["torso", "head", "upperR", "upperL", "foreR", "foreL", "thighR", "thighL", "shinR", "shinL", "bootR", "bootL"]

# Joints in the Meshy model's own frame (x its left, y up from its soles, z its front; Meshy's units),
# read from its cross-sections (the arms come free of the body below the armpit, the legs below the
# crotch) and checked on pictures with a grid. R is the figure's right (the code's j = 0).
SPECS = {
    "skier": {
        # lively.ts COLOURS / mountainLayout.ts JACKETS: the first skier's jacket; the hat's stripes are the jacket's too
        "colours": {"jacket": "#ff3b30", "trousers": "#26304a", "skin": "#f0c8a0", "hat": "#f4f1ec",
                    "mitten": "#26262c", "boot": "#3a3d46", "pack": "#9a6a3a"},
        "seeds": {"jacket": "#e84a2e", "trousers": "#1e2a4a", "skin": "#f0c3a0", "hat": "#ece4de", "hatStripe": "#b8484a",
                  "mitten": "#1c2236", "boot": "#2a2a2e", "pack": "#9a6a4a"},
        "merge": {"hatStripe": "jacket"},
        "decimate": 0.38,
        # the code's skeleton (skierRound.ts SKIER): bone lengths and the body's joints in its frame
        "code": {"upper": 0.11, "fore": 0.10, "thigh": 0.13, "shin": 0.13, "shoulderY": 0.185, "neckY": 0.22},
        "pelvis": (0.0, 0.27, 0.02),
        "neckCut": 0.645,
        "joints": {
            "hipR": (-0.072, 0.27, 0.02), "hipL": (0.072, 0.27, 0.02),
            "kneeR": (-0.075, 0.16, 0.022), "kneeL": (0.082, 0.16, 0.018),
            "ankleR": (-0.077, 0.055, 0.015), "ankleL": (0.093, 0.055, 0.015),
            "shoulderR": (-0.165, 0.565, 0.01), "shoulderL": (0.165, 0.565, 0.0),
            "elbowR": (-0.202, 0.448, 0.054), "elbowL": (0.202, 0.442, 0.024),
            "handR": (-0.236, 0.342, 0.095), "handL": (0.236, 0.33, 0.045),
        },
        # where the arm and the body touch, and the line of the gap between them below it (the armpit)
        "armpit": {"y": 0.44, "x": 0.147, "slope": 0.16},
        # the mitten's cuff, as a share of the way from the elbow to the hand's middle
        "wrist": 0.45,
        # the hat by place (the model's heights): the white band, and above it all in the jacket's colour but the pom-pom
        "hat": {"band": (0.775, 0.84), "pompom": 0.912},
        "cross": 0.7,     # the model's scale across its bones and for the body
        "head": 0.65,     # the head's scale (a little smaller: the code's head is small)
        "boot": 0.7,
    },
    # the climbers (lively.ts climberParts, livelyLayout.ts BODY_BASE: made at the base size and grown 1.2 by the
    # code); painted as one of TEAMS (jacket, pack, helmet), recoloured per climber in code
    "climber": {
        "colours": {"jacket": "#2fb6ff", "trousers": "#56627f", "skin": "#f0c8a0", "helmet": "#ffd21f",
                    "mitten": "#26262c", "boot": "#3b2a1f", "pack": "#e8402a", "harness": "#2a2d36"},
        "seeds": {"jacket": "#40b0e8", "trousers": "#5a5e66", "skin": "#f0b890", "helmet": "#e8b030",
                  "mitten": "#1c2836", "boot": "#8a5030", "pack": "#e07030"},
        "decimate": 0.4,
        "code": {"upper": 0.17, "fore": 0.16, "thigh": 0.19, "shin": 0.19, "shoulderY": 0.24, "neckY": 0.24},
        "pelvis": (0.0, 0.31, 0.045),
        "neckCut": 0.715,
        "joints": {
            "hipR": (-0.07, 0.31, 0.045), "hipL": (0.07, 0.31, 0.045),
            "kneeR": (-0.088, 0.18, 0.037), "kneeL": (0.088, 0.18, 0.037),
            "ankleR": (-0.095, 0.055, 0.03), "ankleL": (0.095, 0.055, 0.03),
            "shoulderR": (-0.16, 0.60, 0.0), "shoulderL": (0.16, 0.60, 0.0),
            "elbowR": (-0.183, 0.484, 0.036), "elbowL": (0.183, 0.484, 0.036),
            "handR": (-0.205, 0.375, 0.07), "handL": (0.205, 0.375, 0.07),
        },
        "armpit": {"y": 0.52, "x": 0.128, "slope": 0.11},
        "wrist": 0.5,
        "cross": 0.7,
        # at a view's own size a big head and stout limbs read best (the coded climber's do): head x1.3, limbs x1.2 across
        "head": 0.91,
        "limb_cross": 0.84,
        "boot": 0.8,
        # the boot's toe toward the book's cover, -z in its frame (lively.ts climber())
        "boot_flip": True,
        "torso_dark": "harness",
        # the pack's top stands up behind the helmet: it stays on the body
        "pack_top": {"z": -0.07, "y": 0.80},
    },
}
SPEC = SPECS[WHO]
J = {k: Vector(v) for k, v in SPEC["joints"].items()}
P = Vector(SPEC["pelvis"])
C = SPEC["code"]
UPY = Vector((0, 1, 0))
FRONT = Vector((0, 0, 1))


def to_fig(co):
    """Blender (after the soles are put at z = 0) to the figure's frame."""
    return Vector((co.x, co.z, -co.y))


def to_blender(p):
    return Vector((p.x, -p.z, p.y))


def bone_frame(a, b):
    """rig.ts boneFrame: y from a toward b, z the front made square to it, x = y cross z."""
    y = (b - a).normalized()
    z = FRONT - y * FRONT.dot(y)
    z = z.normalized()
    return y.cross(z), y, z


# ---- the body's scaling: piecewise in height, so the shoulders land on the code's shoulder line ----
SH_Y = (J["shoulderR"].y + J["shoulderL"].y) / 2
SY_LOW = C["shoulderY"] / (SH_Y - P.y)


def body_y(y):
    if y <= SH_Y:
        return (y - P.y) * SY_LOW
    return C["shoulderY"] + (y - SH_Y) * SY_LOW * 0.88


def body_local(p):
    return Vector(((p.x - P.x) * SPEC["cross"], body_y(p.y), (p.z - P.z) * SPEC["cross"]))


NECK = Vector((0.0, SPEC["neckCut"], P.z))
HEAD_OFF = body_y(SPEC["neckCut"]) - C["neckY"]


def head_local(p):
    return Vector(((p.x - NECK.x) * SPEC["head"], (p.y - NECK.y) * SPEC["head"] + HEAD_OFF, (p.z - NECK.z) * SPEC["head"]))


def limb(a, b, length):
    """A limb's frame from joint a toward b, stretched along it to the code's length."""
    x, y, z = bone_frame(a, b)
    along = length / (b - a).length
    k = SPEC.get("limb_cross", SPEC["cross"])
    return lambda p: Vector(((p - a).dot(x) * k, (p - a).dot(y) * along, (p - a).dot(z) * k)), along


FRAMES = {"torso": (body_local, None), "head": (head_local, None)}
STRETCH = {}
for s in "RL":
    for part, a, b, length in (("upper", "shoulder", "elbow", C["upper"]), ("fore", "elbow", "hand", C["fore"]),
                               ("thigh", "hip", "knee", C["thigh"]), ("shin", "knee", "ankle", C["shin"])):
        f, along = limb(J[a + s], J[b + s], length)
        FRAMES[part + s] = (f, J[a + s])
        STRETCH[part + s] = round(along / SPEC.get("limb_cross", SPEC["cross"]), 3)
    ank = J["ankle" + s]
    flip = Vector((-1, 1, -1)) if SPEC.get("boot_flip") else Vector((1, 1, 1))
    FRAMES["boot" + s] = ((lambda q: (lambda p: ((p - q) * SPEC["boot"]) * flip))(ank), ank)


# ---- the cuts: (name, point, normal toward the far part, reach of the bisection, side filter) ----
def cuts():
    out = [("neck", NECK, UPY, 0.2, None)]
    for s, sgn in (("R", -1), ("L", 1)):
        S, E, H = J["shoulder" + s], J["elbow" + s], J["hand" + s]
        K, A, Hp = J["knee" + s], J["ankle" + s], J["hip" + s]
        out.append(("shoulder" + s, S, (E - S).normalized(), 0.11, sgn))
        out.append(("elbow" + s, E, ((E - S).normalized() + (H - E).normalized()).normalized(), 0.08, sgn))
        out.append(("wrist" + s, E + (H - E) * SPEC["wrist"], (H - E).normalized(), 0.06, sgn))
        ap = SPEC["armpit"]
        out.append(("flank" + s, Vector((sgn * ap["x"], ap["y"], 0)), Vector((sgn * 1.0, ap["slope"], 0)).normalized(), 0.1, sgn))
        out.append(("knee" + s, K, ((K - Hp).normalized() + (A - K).normalized()).normalized() * -1, 0.08, sgn))
        out.append(("ankle" + s, A, -UPY, 0.08, sgn))
    out.append(("hip", Vector((0, P.y, P.z)), -UPY, 0.16, None))
    return out


def flank_out(p, sgn):
    """Outside the body's flank on that side (the arm's side of the gap under the armpit)."""
    ap = SPEC["armpit"]
    a = Vector((sgn * ap["x"], ap["y"], 0))
    n = Vector((sgn * 1.0, ap["slope"], 0)).normalized()
    return (p - a).dot(n) > 0


def part_of(c):
    pt = SPEC.get("pack_top")
    if c.y > SPEC["neckCut"] and not (pt and c.z < pt["z"] and c.y < pt["y"]):
        return "head"
    for s, sgn in (("R", -1), ("L", 1)):
        S, E, H = J["shoulder" + s], J["elbow" + s], J["hand" + s]
        nS = (E - S).normalized()
        if (c - S).dot(nS) > 0 and flank_out(c, sgn) and c.x * sgn > 0:
            nE = (nS + (H - E).normalized()).normalized()
            return ("fore" if (c - E).dot(nE) > 0 else "upper") + s
    if c.y < P.y:
        s = "R" if c.x < 0 else "L"
        Hp, K, A = J["hip" + s], J["knee" + s], J["ankle" + s]
        if c.y < A.y:
            return "boot" + s
        nK = ((K - Hp).normalized() + (A - K).normalized()).normalized()
        return ("shin" if (c - K).dot(nK) > 0 else "thigh") + s
    return "torso"


def bisect_near(bm, point, normal, reach, sgn):
    """Cuts the faces near a joint along its plane (a clean edge for the parts to part along)."""
    pb, nb = to_blender(point), to_blender(normal)
    faces = [f for f in bm.faces if (f.calc_center_median() - pb).length < reach
             and (sgn is None or f.calc_center_median().x * sgn > -0.01)]
    if not faces:
        return 0
    geom = list({v for f in faces for v in f.verts}) + list({e for f in faces for e in f.edges}) + faces
    res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=pb, plane_no=nb)
    return len([g for g in res["geom_cut"] if isinstance(g, bmesh.types.BMVert)])


def ball(bm_out, r, cls_list, cls, mark_list, mark):
    """A small ball (6 x 4) round the part's origin."""
    res = bmesh.ops.create_uvsphere(bm_out, u_segments=6, v_segments=4, radius=r)
    verts = res["verts"]
    faces = list({f for v in verts for f in v.link_faces})
    tri = bmesh.ops.triangulate(bm_out, faces=faces)
    for f in tri["faces"]:
        cls_list.append(cls)
    for v in verts:
        mark_list[v] = mark
    return len(tri["faces"])


def main():
    obj, img = mt.load(SRC, WHO)
    mt.weld(obj)
    me = obj.data
    # soles at z = 0
    lo = min(v.co.z for v in me.vertices)
    for v in me.vertices:
        v.co.z -= lo
    if SPEC.get("decimate"):
        mod = obj.modifiers.new("dec", "DECIMATE")
        mod.ratio = SPEC["decimate"]
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bm = bmesh.new()
    bm.from_mesh(me)
    cut_verts = {}
    for name, point, normal, reach, sgn in cuts():
        cut_verts[name] = bisect_near(bm, point, normal, reach, sgn)
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
    bm.to_mesh(me)
    bm.free()

    cols = mt.face_colours(obj, img)
    settled, cls = mt.classify(cols, SPEC["seeds"], 0.5)
    cls = [SPEC.get("merge", {}).get(c, c) for c in cls]
    first = Counter(cls)
    parts = [part_of(to_fig(p.center)) for p in me.polygons]
    # the dark clothes told by place: mittens on the hands, boots on the feet, trousers between
    for i, p in enumerate(me.polygons):
        if parts[i].startswith("fore"):
            c = to_fig(p.center)
            s = parts[i][-1]
            E, H = J["elbow" + s], J["hand" + s]
            beyond = (c - E).dot((H - E).normalized()) > SPEC["wrist"] * (H - E).length
            cls[i] = "mitten" if beyond else ("jacket" if cls[i] in ("mitten", "boot", "trousers") else cls[i])
        elif cls[i] in ("mitten", "boot", "trousers"):
            part = parts[i]
            if part.startswith("boot") or (part.startswith("shin") and to_fig(p.center).y < SPEC["joints"]["ankleR"][1] + 0.09):
                cls[i] = "boot"
            elif part.startswith(("thigh", "shin", "torso")) and SPEC.get("torso_dark") and cls[i] != "trousers":
                cls[i] = SPEC["torso_dark"]
            elif part.startswith(("thigh", "shin", "torso")):
                cls[i] = "trousers" if to_fig(p.center).y < P.y + 0.06 else ("jacket" if cls[i] != "trousers" else "trousers")
    for i, p in enumerate(me.polygons):
        y = to_fig(p.center).y
        if WHO == "skier" and parts[i] == "head":
            # the hat: the pom-pom white, everything above the white band the jacket's colour (it changes with
            # the jacket), the band white, the face skin under it, the collar the jacket's
            hat = SPEC["hat"]
            if y > hat["pompom"]:
                cls[i] = "hat"
            elif y > hat["band"][1]:
                cls[i] = "jacket"
            elif y > hat["band"][0]:
                cls[i] = "hat" if cls[i] != "skin" or y > hat["band"][0] + 0.02 else "skin"
            elif cls[i] not in ("skin", "jacket"):
                cls[i] = "jacket"
        elif WHO == "climber" and parts[i] == "head":
            # the head: helmet, face and hood only (the hood the jacket's colour; skin only on the face's front)
            c = to_fig(p.center)
            if cls[i] not in ("helmet", "skin", "jacket") or (cls[i] == "skin" and (abs(c.x) > 0.07 or c.z < 0.03)):
                cls[i] = "jacket"
            # the hood's lower ring round the neck stays on the body (it does not turn or grow with the head)
            if cls[i] == "jacket" and y < SPEC["neckCut"] + 0.05:
                parts[i] = "torso"
        elif WHO == "climber" and parts[i] == "torso" and y > J["shoulderR"].y - 0.04 and cls[i] not in ("jacket", "pack"):
            # round the neck: the jacket (the pack's straps and top stay the pack's)
            cls[i] = "jacket"
    bmc = bmesh.new()
    bmc.from_mesh(me)
    bmc.faces.ensure_lookup_table()
    moved = mt.clean_islands(bmc, cls)
    bmc.free()

    # ---- each part on its own, capped, in its own frame; all joined into one mesh ----
    src = bmesh.new()
    src.from_mesh(me)
    src.faces.ensure_lookup_table()
    out = bmesh.new()
    out_cls, marks, report = [], {}, {}
    for k, part in enumerate(PARTS, start=1):
        sel = [f for f in src.faces if parts[f.index] == part]
        if not sel:
            raise RuntimeError(f"{part}: no faces")
        local, origin = FRAMES[part]
        vmap = {}
        new_faces = []
        for f in sel:
            vs = []
            for v in f.verts:
                if v not in vmap:
                    nv = out.verts.new(local(to_fig(v.co)))
                    vmap[v] = nv
                    marks[nv] = k
                vs.append(vmap[v])
            nf = out.faces.new(vs)
            new_faces.append(nf)
            out_cls.append(cls[f.index])
        out.faces.ensure_lookup_table()
        # caps: every opening of this part closed, in the colour of the faces round it
        open_edges = [e for e in {e for f in new_faces for e in f.edges} if len(e.link_faces) < 2]
        loops_r = []
        if open_edges:
            ring_cls = Counter(out_cls[len(out_cls) - len(new_faces) + new_faces.index(e.link_faces[0])] for e in open_edges)
            before = len(out.faces)
            filled = bmesh.ops.holes_fill(out, edges=open_edges, sides=0)
            tri = bmesh.ops.triangulate(out, faces=filled["faces"])
            for _ in tri["faces"]:
                out_cls.append(ring_cls.most_common(1)[0][0])
            # the opening at this part's own joint: its radius for the ball
            if origin is not None:
                rad = [v.co.length for e in open_edges for v in e.verts if abs(v.co.y) < 0.02]
                loops_r = rad
            report[part] = {"faces": len(new_faces), "caps": len(out.faces) - before}
        else:
            report[part] = {"faces": len(new_faces), "caps": 0}
        if origin is not None and part[:-1] in ("upper", "fore", "thigh", "shin") and loops_r:
            r = 0.92 * (sum(loops_r) / len(loops_r))
            colour = Counter(out_cls[-len(new_faces):]).most_common(1)[0][0]
            n = ball(out, r, out_cls, "jacket" if part[:-1] in ("upper", "fore") else "trousers", marks, k)
            report[part]["ball"] = {"r": round(r, 4), "tris": n, "main": colour}
    src.free()
    out.faces.ensure_lookup_table()
    assert len(out_cls) == len(out.faces), (len(out_cls), len(out.faces))

    # ---- the figure object: Blender's axes, the marks, the colours ----
    for v in out.verts:
        v.co = to_blender(v.co)
    out.verts.index_update()
    mark_of = [marks.get(v, 0) for v in out.verts]
    fig = ft.object_from_bmesh("Figure", out)
    attr = fig.data.attributes.new("_MARK", "INT", "POINT")
    for i, k in enumerate(mark_of):
        attr.data[i].value = k
    for o in list(bpy.data.objects):
        if o is not fig:
            bpy.data.objects.remove(o)
    ft.smooth_normals(fig, 50.0)
    mt.paint_faces(fig, out_cls, SPEC["colours"])
    ft.wire_material(fig)
    for i in list(bpy.data.images):
        bpy.data.images.remove(i)
    ft.save(OUT)
    # the joints in the code's frames, for the note and the checks
    anchors = {}
    for s in "RL":
        anchors["shoulder" + s] = list(body_local(J["shoulder" + s]))
        anchors["hip" + s] = list(body_local(J["hip" + s]))
    anchors["neck"] = [0.0, C["neckY"], 0.0]
    with open(OUT[:-len(".blend")] + ".anchors.json", "w") as fh:
        json.dump({"anchors": {k: [round(x, 4) for x in v] for k, v in anchors.items()}, "marks": PARTS}, fh)
    print("@@JSON@@" + json.dumps({"ok": True, "who": WHO, "tris": len(fig.data.polygons), "verts": len(fig.data.vertices),
                                   "texture_palette_lab": settled, "faces_first": dict(first), "faces_by_part_class": dict(Counter(out_cls)),
                                   "cut_verts": cut_verts, "island_faces_moved": moved, "parts": report, "stretch_along_vs_across": STRETCH,
                                   "body_sy": [round(SY_LOW, 3), round(SY_LOW * 0.88, 3)], "head_offset": round(HEAD_OFF, 4),
                                   "anchors": anchors}), flush=True)


main()
