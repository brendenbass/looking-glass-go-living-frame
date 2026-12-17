"""Shared steps for a modelled crib figure (Blender 5.3, run headless through the blender-core runner).

Used by both Marys (`mary/build_blender_mary.py`, `mary/prepare_meshy_mary.py`) so that the two
differ only in their shapes:
- the figure's own frame: feet on the ground at y = 0, facing +z, its left toward +x, in cm
  (`nativity.ts`, "Figures"). Blender is Z up, so a figure point (x, y, z) is Blender (x, -z, y);
  the glTF exporter turns Blender (x, y, z) back into (x, z, -y) (`.claude/skills/BLENDER-SKILLS.md`);
- the part colours: the four sRGB colours of `FIGURES` (nativityLayout.ts), turned into linear values
  here, once, exactly as three's `Color` does, and stored on the face corners of one float colour
  attribute that a material uses (so the GLB's COLOR_0 is linear float RGB);
- the shading in the folds: `shade_folds`, the same function for both: each vertex is darkened by
  how much of the open sky above its surface its own figure hides within a short distance, to
  between 0.7 and 1.0. The scene's own bake adds the light; it has no shadows inside one figure.
"""
import math

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ATTR = "Col"

# FIGURES' Mary (living-frame/src/scene/nativityLayout.ts); a test checks these against it.
MARY_COLOURS = {"mantle": "#4a7cd8", "robe": "#e6dccb", "veil": "#f2eee6", "skin": "#e2b48c"}

SHADE_MIN = 0.7


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_linear(hex_colour):
    h = hex_colour.lstrip("#")
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))


def fig_to_blender(p):
    """A point of the figure's own frame (x left, y up, z forward; cm) in Blender's axes."""
    return Vector((p[0], -p[2], p[1]))


def blender_to_fig(v):
    return (v.x, v.z, -v.y)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def object_from_bmesh(name, bm):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def paint_part(obj, part):
    """Every corner of `obj` gets `part`'s colour (linear), alpha 1; returns the attribute."""
    mesh = obj.data
    attr = mesh.color_attributes.get(ATTR) or mesh.color_attributes.new(name=ATTR, type="FLOAT_COLOR", domain="CORNER")
    r, g, b = hex_linear(MARY_COLOURS[part])
    for d in attr.data:
        d.color = (r, g, b, 1.0)
    mesh.color_attributes.active_color = attr
    mesh.color_attributes.render_color_index = mesh.color_attributes.find(ATTR)
    return attr


def wire_material(obj):
    """One material whose Base Color is the colour attribute, so the exporter writes COLOR_0 as linear float RGB."""
    mat = bpy.data.materials.new("FigureColours")
    tree = mat.node_tree
    bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    node = tree.nodes.new("ShaderNodeVertexColor")
    node.layer_name = ATTR
    tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.material_index = 0


def join(objs, name):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    out = bpy.context.view_layer.objects.active
    out.name = name
    out.data.name = name
    return out


def apply_modifiers(obj):
    bpy.context.view_layer.objects.active = obj
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def triangulate(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
    bm.to_mesh(obj.data)
    bm.free()


def smooth_normals(obj, sharp_deg=60.0):
    """Smooth shading, with edges sharper than `sharp_deg` kept sharp (the mantle's hem and edges)."""
    mesh = obj.data
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(sharp_deg))


def _hemisphere(n):
    """n fixed directions over the upper hemisphere (z up), cosine-weighted (a Fibonacci spiral)."""
    out = []
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        u = (i + 0.5) / n
        r = math.sqrt(u)
        t = golden * i
        out.append(Vector((r * math.cos(t), r * math.sin(t), math.sqrt(max(0.0, 1 - u)))))
    return out


def shade_folds(obj, reach_frac=0.2, rays=64):
    """
    Darkens each corner's colour by the figure's own occlusion: from each vertex, `rays` fixed
    cosine-weighted directions over its normal's hemisphere; the share that meets the figure within
    `reach_frac` of its height is hidden. The factor is 0.7 + 0.3 * the open share, so a fold's
    valley, the inside of the hood and the places under the arms read darker from every view.
    Returns the factor's least, mean and greatest values.
    """
    mesh = obj.data
    height = max(v.co.z for v in mesh.vertices) - min(v.co.z for v in mesh.vertices)
    reach = reach_frac * height
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    tree = BVHTree.FromBMesh(bm)
    dirs = _hemisphere(rays)
    eps = 0.002 * height
    factor = []
    for v in bm.verts:
        n = v.normal.normalized()
        if n.length < 0.5:
            factor.append(1.0)
            continue
        helper = Vector((1, 0, 0)) if abs(n.x) < 0.9 else Vector((0, 1, 0))
        t = n.cross(helper).normalized()
        b = n.cross(t)
        origin = v.co + n * eps
        hidden = 0
        for d in dirs:
            w = t * d.x + b * d.y + n * d.z
            hit = tree.ray_cast(origin, w, reach)
            if hit[0] is not None:
                hidden += 1
        factor.append(SHADE_MIN + (1 - SHADE_MIN) * (1 - hidden / rays))
    bm.free()
    attr = mesh.color_attributes[ATTR]
    for loop in mesh.loops:
        k = factor[loop.vertex_index]
        c = attr.data[loop.index].color
        attr.data[loop.index].color = (c[0] * k, c[1] * k, c[2] * k, 1.0)
    return {"min": round(min(factor), 3), "mean": round(sum(factor) / len(factor), 3), "max": round(max(factor), 3)}


def finish(obj, height, ground_band=0.1):
    """
    Scales the figure to `height` (cm, its highest point), feet on y = 0, and puts the middle of its
    body on the ground at the origin: the middle of the plan box of everything within `ground_band`
    cm of the ground (FIGURES: x, z are "the feet, or the middle of the body on the ground").
    Returns its extents.
    """
    zs = [v.co.z for v in obj.data.vertices]
    lo, hi = min(zs), max(zs)
    k = height / (hi - lo)
    for v in obj.data.vertices:
        v.co.z -= lo
        v.co *= k
    low = [v.co for v in obj.data.vertices if v.co.z <= ground_band]
    cx = (min(p.x for p in low) + max(p.x for p in low)) / 2
    cy = (min(p.y for p in low) + max(p.y for p in low)) / 2
    for v in obj.data.vertices:
        v.co.x -= cx
        v.co.y -= cy
    obj.data.update()
    xs = [v.co.x for v in obj.data.vertices]
    ys = [v.co.y for v in obj.data.vertices]
    zs = [v.co.z for v in obj.data.vertices]
    # in the figure's frame: x left, y up, z forward (= Blender -y)
    return {"x": [round(min(xs), 4), round(max(xs), 4)], "y": [round(min(zs), 4), round(max(zs), 4)],
            "z": [round(-max(ys), 4), round(-min(ys), 4)], "scale": round(k, 6), "moved_forward": round(cy, 4)}


def save(path):
    bpy.ops.wm.save_as_mainfile(filepath=path)
