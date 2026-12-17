"""Steps shared by the Meshy figures (Mary, the Child, Joseph, the shepherds): reading a Meshy model's
texture at each face, cleaning the colour regions (no island under 0.0025 cm2, no band under
0.25 mm), and cutting off a base Meshy added. Used by `mary/prepare_meshy_mary.py` and
`prepare_meshy_figure.py`; the steps that make the finished figure are in `figure_tools.py`.
"""
import math
from collections import Counter, defaultdict

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

import figure_tools as ft

MIN_ISLAND = 0.0025                    # cm2
MIN_BAND = 0.025                       # cm: nothing thinner than 0.25 mm, colour bands included


def srgb_to_lab(rgb):
    lin = [ft.srgb_to_linear(c) for c in rgb]
    x = 0.4124 * lin[0] + 0.3576 * lin[1] + 0.1805 * lin[2]
    y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
    z = 0.0193 * lin[0] + 0.1192 * lin[1] + 0.9505 * lin[2]
    xn, yn, zn = x / 0.95047, y / 1.0, z / 1.08883

    def f(t):
        return t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    return (116 * f(yn) - 16, 500 * (f(xn) - f(yn)), 200 * (f(yn) - f(zn)))


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def otsu(values, bins=64):
    """The threshold that best splits values in two (Otsu: greatest variance between the two groups)."""
    lo, hi = min(values), max(values)
    hist = [0] * bins
    for v in values:
        hist[min(bins - 1, int((v - lo) / (hi - lo + 1e-12) * bins))] += 1
    total = len(values)
    sum_all = sum(i * h for i, h in enumerate(hist))
    best, best_t, w0, sum0 = -1.0, 0, 0, 0.0
    for i, h in enumerate(hist):
        w0 += h
        if w0 == 0 or w0 == total:
            continue
        sum0 += i * h
        m0, m1 = sum0 / w0, (sum_all - sum0) / (total - w0)
        between = w0 * (total - w0) * (m0 - m1) ** 2
        if between > best:
            best, best_t = between, i + 1
    return lo + (hi - lo) * best_t / bins


def load(src, name):
    """Meshy's GLB as one object at the world's origin, and its texture."""
    ft.clear_scene()
    bpy.ops.import_scene.gltf(filepath=src)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    obj = ft.join(meshes, name) if len(meshes) > 1 else meshes[0]
    obj.name = name
    for o in list(bpy.context.scene.objects):
        if o is not obj:
            bpy.data.objects.remove(o)
    obj.parent = None
    obj.data.transform(obj.matrix_world)
    obj.matrix_world = Matrix.Identity(4)
    img = next(i for i in bpy.data.images if i.size[0] > 0)
    return obj, img


def widen(bm, cls, part, into):
    """Grows `part` by one ring of faces into the neighbouring faces of `into` (a thin edge made wider)."""
    grow = set()
    for f in bm.faces:
        if cls[f.index] != into:
            continue
        if any(cls[n.index] == part for e in f.edges for n in e.link_faces):
            grow.add(f.index)
    for i in grow:
        cls[i] = part
    return len(grow)


def face_colours(obj, img):
    """The texture's colour (sRGB) at each face: the mean of its corners and its middle."""
    w, h = img.size
    px = np.empty(w * h * img.channels, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, img.channels)
    uv = obj.data.uv_layers.active.data

    def at(u, v):
        x = min(w - 1, max(0, int(u % 1.0 * w)))
        y = min(h - 1, max(0, int(v % 1.0 * h)))
        return px[y, x, :3]
    out = []
    for p in obj.data.polygons:
        uvs = [uv[li].uv for li in p.loop_indices]
        mid = sum((Vector(q) for q in uvs), Vector((0, 0))) / len(uvs)
        samples = [at(q.x, q.y) for q in uvs] + [at(mid.x, mid.y)] * 2
        out.append(tuple(float(c) for c in np.mean(samples, axis=0)))
    return out


def weld(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    size = max(obj.dimensions)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5 * size)
    bm.to_mesh(obj.data)
    bm.free()
    if obj.data.has_custom_normals:
        obj.data.free_normals_split() if hasattr(obj.data, "free_normals_split") else None
        bpy.context.view_layer.objects.active = obj
        bpy.ops.mesh.customdata_custom_splitnormals_clear()


def regions(bm, cls):
    """Edge-connected groups of faces of one colour: lists of face indices."""
    seen, out = set(), []
    for f in bm.faces:
        if f.index in seen:
            continue
        stack, group = [f], []
        seen.add(f.index)
        while stack:
            g = stack.pop()
            group.append(g.index)
            for e in g.edges:
                for n in e.link_faces:
                    if n.index not in seen and cls[n.index] == cls[f.index]:
                        seen.add(n.index)
                        stack.append(n)
        out.append(group)
    return out


def clean_islands(bm, cls):
    moved = 0
    for _ in range(4):
        changed = False
        for group in regions(bm, cls):
            area = sum(bm.faces[i].calc_area() for i in group)
            if area >= MIN_ISLAND:
                continue
            part = cls[group[0]]
            votes = Counter()
            gs = set(group)
            for i in group:
                for e in bm.faces[i].edges:
                    for n in e.link_faces:
                        if n.index not in gs:
                            votes[cls[n.index]] += e.calc_length()
            if votes:
                new = votes.most_common(1)[0][0]
                if new != part:
                    for i in group:
                        cls[i] = new
                    moved += len(group)
                    changed = True
        if not changed:
            break
    return moved


def smooth_edges(bm, cls, passes=2):
    """A majority filter: a face whose edge neighbours mostly have another colour takes it (no single-triangle teeth along a colour's edge)."""
    moved = 0
    for _ in range(passes):
        new = list(cls)
        for f in bm.faces:
            votes = Counter(cls[n.index] for e in f.edges for n in e.link_faces if n.index != f.index)
            if votes:
                top, k = votes.most_common(1)[0]
                if top != cls[f.index] and k >= 2:
                    new[f.index] = top
        moved += sum(1 for a, b in zip(cls, new) if a != b)
        cls[:] = new
    return moved


def _boundary_tree(bm, cls, group):
    """A KD tree of points along the edges where a region meets another colour (or the mesh ends)."""
    gs = set(group)
    pts = []
    for i in group:
        for e in bm.faces[i].edges:
            if len(e.link_faces) < 2 or any(n.index not in gs for n in e.link_faces):
                a, b = e.verts[0].co, e.verts[1].co
                pts += [a, (a + b) / 2, b, a.lerp(b, 0.25), a.lerp(b, 0.75)]
    if not pts:
        return None
    tree = KDTree(len(pts))
    for k, q in enumerate(pts):
        tree.insert(q, k)
    tree.balance()
    return tree


def open_thin(bm, cls, half=MIN_BAND / 2):
    """
    Removes colour bands narrower than MIN_BAND (a morphological opening over the faces): a face
    stays only if it lies within 2 x `half` of a face at least `half` from its region's edge; the rest
    take the colour most of their neighbours have. Returns the faces moved.
    """
    moved = 0
    for group in regions(bm, cls):
        tree = _boundary_tree(bm, cls, group)
        if tree is None:
            continue
        centres = {i: bm.faces[i].calc_center_median() for i in group}
        core = [i for i in group if tree.find(centres[i])[2] >= half]
        keep = set()
        if core:
            ct = KDTree(len(core))
            for k, i in enumerate(core):
                ct.insert(centres[i], k)
            ct.balance()
            keep = {i for i in group if ct.find(centres[i])[2] <= half * 2}
        lose = [i for i in group if i not in keep]
        for _ in range(8):
            if not lose:
                break
            rest = []
            for i in lose:
                votes = Counter()
                for e in bm.faces[i].edges:
                    for n in e.link_faces:
                        if n.index != i and (n.index not in lose or cls[n.index] != cls[i]):
                            votes[cls[n.index]] += e.calc_length()
                votes.pop(cls[i], None)
                if votes:
                    cls[i] = votes.most_common(1)[0][0]
                    moved += 1
                else:
                    rest.append(i)
            lose = rest
    return moved


def check_bands(bm, cls, half=MIN_BAND / 2):
    """
    The check after the opening, per colour: its regions' widest inscribed width, and how many of its
    faces lie farther than 2 x `half` (one band width) from any point at least `half` inside the region (a band
    under MIN_BAND across); 0 is the aim.
    """
    out = defaultdict(lambda: {"regions": 0, "widest": [], "thin_faces": 0})
    for group in regions(bm, cls):
        rec = out[cls[group[0]]]
        rec["regions"] += 1
        tree = _boundary_tree(bm, cls, group)
        if tree is None:
            continue
        centres = {i: bm.faces[i].calc_center_median() for i in group}
        d = {i: tree.find(centres[i])[2] for i in group}
        rec["widest"].append(round(2 * max(d.values()), 4))
        core = [i for i in group if d[i] >= half]
        if not core:
            rec["thin_faces"] += len(group)
            continue
        ct = KDTree(len(core))
        for k, i in enumerate(core):
            ct.insert(centres[i], k)
        ct.balance()
        rec["thin_faces"] += sum(1 for i in group if ct.find(centres[i])[2] > half * 2)
    return {k: v for k, v in out.items()}


def classify(cols, colours, l_weight=0.5, rounds=30):
    """
    Each face's part: k-means over the faces' texture colours in CIE Lab (lightness weighted
    `l_weight`, so painted shading counts less than hue), started from the figure's FIGURES colours,
    so each cluster stays one part and settles on that part as this texture paints it. Returns each
    part's settled colour (Lab) and each face's part.
    """
    names = list(colours)
    pts = [srgb_to_lab(c) for c in cols]
    w = lambda q: (l_weight * q[0], q[1], q[2])  # noqa: E731
    pts = [w(q) for q in pts]
    centres = {p: w(srgb_to_lab(hex_rgb(colours[p]))) for p in names}

    def nearest(q):
        return min(names, key=lambda p: sum((a - b) ** 2 for a, b in zip(q, centres[p])))
    cls = [nearest(q) for q in pts]
    for _ in range(rounds):
        for p in names:
            mine = [q for q, c in zip(pts, cls) if c == p]
            if mine:
                centres[p] = tuple(sum(v[k] for v in mine) / len(mine) for k in range(3))
        new = [nearest(q) for q in pts]
        if new == cls:
            break
        cls = new
    settled = {p: [round(centres[p][0] / l_weight, 1), round(centres[p][1], 1), round(centres[p][2], 1)] for p in names}
    return settled, cls


def cut_base(obj, frac):
    """
    Cuts off a base Meshy added under the feet: everything below `frac` of the figure's height goes,
    and the cut is closed with flat faces (the figure then stands on its cut). Returns the faces
    added, which have no texture of their own.
    """
    me = obj.data
    zs = [v.co.z for v in me.vertices]
    lo, hi = min(zs), max(zs)
    h = lo + frac * (hi - lo)
    bm = bmesh.new()
    bm.from_mesh(me)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, h), plane_no=(0, 0, 1), clear_inner=True)
    before = len(bm.faces)
    open_edges = [e for e in bm.edges if len(e.link_faces) < 2]
    bmesh.ops.holes_fill(bm, edges=open_edges, sides=0)
    added = len(bm.faces) - before
    # the bisection leaves quads where it cut triangles: triangles everywhere again
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
    bm.to_mesh(me)
    bm.free()
    return added


def clean(bm, cls, grow=()):
    """The colour regions cleaned as for Mary: islands, a thin edge widened (`grow`: (part, into) pairs), the edges smoothed, bands under 0.25 mm opened away. Returns what moved and the final check."""
    moved = clean_islands(bm, cls)
    grown = sum(widen(bm, cls, part, into) for part, into in grow)
    moved += clean_islands(bm, cls)
    thin, passes = smooth_edges(bm, cls), 0
    band = {}
    for passes in range(1, 4):
        thin += open_thin(bm, cls)
        thin += smooth_edges(bm, cls, 1)
        moved += clean_islands(bm, cls)
        band = check_bands(bm, cls)
        if sum(v["thin_faces"] for v in band.values()) == 0:
            break
    return {"island_faces_moved": moved, "faces_grown": grown, "thin_band_faces_moved": thin, "opening_passes": passes, "regions_cm": band}


def paint_faces(obj, cls, colours):
    """Each face's corners get its part's colour (linear), on one float colour attribute; the UV maps go."""
    me = obj.data
    attr = me.color_attributes.new(name=ft.ATTR, type="FLOAT_COLOR", domain="CORNER")
    lin = {p: ft.hex_linear(colours[p]) for p in colours}
    for p, c in zip(me.polygons, cls):
        r, g, b = lin[c]
        for li in p.loop_indices:
            attr.data[li].color = (r, g, b, 1.0)
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = me.color_attributes.find(ft.ATTR)
    for layer in list(me.uv_layers):
        me.uv_layers.remove(layer)
