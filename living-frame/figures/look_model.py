"""Pictures of a model from the front, its right side, the back and above (orthographic, flat light), to look at
it before and after preparing it. Usage (headless, through the blender-core runner):
  run_in_blender.py --empty living-frame/figures/look_model.py -- <model.glb|model.blend> <out-prefix> [px]
A GLB is shown with its texture, a .blend's figure with its vertex colours. Writes <out-prefix>-{front,side,back,top}.png
and prints the bounds in the figure's frame (x its left, y up, z its front; cm or Meshy's units)."""
import json
import sys

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
SRC, OUT = args[0], args[1]
PX = int(args[2]) if len(args) > 2 else 512

if SRC.endswith(".blend"):
    bpy.ops.wm.open_mainfile(filepath=SRC)
    colour = "VERTEX"
else:
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    bpy.ops.import_scene.gltf(filepath=SRC)
    colour = "TEXTURE"
scene = bpy.context.scene
meshes = [o for o in scene.objects if o.type == "MESH"]
pts = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
mid = (lo + hi) / 2
size = max(hi - lo)

scene.render.engine = "BLENDER_WORKBENCH"
shading = scene.display.shading
shading.light = "STUDIO"
shading.color_type = colour
shading.show_shadows = False
shading.show_cavity = False
scene.render.resolution_x = scene.render.resolution_y = PX
scene.render.film_transparent = False
scene.world = scene.world or bpy.data.worlds.new("w")
scene.display_settings.display_device = "sRGB"
scene.view_settings.view_transform = "Standard"

cam_data = bpy.data.cameras.new("look")
cam_data.type = "ORTHO"
cam_data.ortho_scale = size * 1.1
cam = bpy.data.objects.new("look", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
# Blender: the figure's front (+z) is -Y, its up +Z, its left +X
VIEWS = {"front": Vector((0, -1, 0)), "side": Vector((-1, 0, 0)), "back": Vector((0, 1, 0)), "top": Vector((0, 0, 1))}
for name, d in VIEWS.items():
    cam.location = mid + d * size * 3
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y" if name != "top" else "Y").to_euler()
    scene.render.filepath = f"{OUT}-{name}.png"
    bpy.ops.render.render(write_still=True)

tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
print("@@JSON@@" + json.dumps({"ok": True, "tris": tris, "objects": len(meshes),
                               "fig_min": [lo.x, lo.z, -hi.y], "fig_max": [hi.x, hi.z, -lo.y]}))
