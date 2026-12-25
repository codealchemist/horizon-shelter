# Shared helpers for the building scripts in art/ (run inside Blender; art/run_in_blender.py puts this file in front
# of the script it sends, so a script uses these names directly). Part roles go in the model's parts sidecar, not in
# glTF extras: see "Part roles" below.
#
# Coordinates: the helpers take three.js-style positions as the game's code-built models use them
# (x right, y up, z toward the camera), so models port one to one. Blender is Z up with the front at -Y:
# three (x, y, z) = Blender (x, -z, y). glTF export turns it back.
from collections import Counter
import contextlib
import io
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

EXPORTED = []
EXPORT_DIR = "/home/blender/work/export"
CHECK = globals().get("CHECK", False)  # set by run_in_blender.py (--check, -v)
VERBOSE = globals().get("VERBOSE", False)

T = Matrix.Translation
S = lambda x, y, z: Matrix.Diagonal((x, y, z, 1))
Rx = lambda a: Matrix.Rotation(a, 4, "X")
Ry = lambda a: Matrix.Rotation(a, 4, "Y")
Rz = lambda a: Matrix.Rotation(a, 4, "Z")


def V3(x, y, z):
    """three.js position → Blender position."""
    return Vector((x, -z, y))


def turn(a):
    """A turn about three.js Y (up) by a radians, as a Blender matrix."""
    return Rz(a)


def clear_scene():
    reset_parts()
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)
    for ma in list(bpy.data.materials):
        bpy.data.materials.remove(ma)


# ── Materials ───────────────────────────────────────────────────────────────
def _lin(hex_):
    h = hex_.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c]


def material(name, hex_):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        lin = _lin(hex_)
        bsdf = m.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (*lin, 1)
        bsdf.inputs["Roughness"].default_value = 0.85
        m.diffuse_color = (*lin, 1)
        m.use_backface_culling = True
    return m


# The game's palette (src/three/models.ts PAL), plus a few shades for detail. art/sculta/palette.py reads C and the
# light colours below (with _lin) to make the Sculta palette, so keep them plain literals.
C = dict(
    concrete="#a3a6ab", concrete_dark="#767b82", seam="#8c9197", metal="#5d646e", metal_light="#8d949d",
    rust="#9a5b3a", roof_blue="#3f6e9e", roof_red="#a5473a", red="#b8433a", yellow="#e0b13a", white="#e8e4dc",
    wood="#8a6a44", wood_dark="#6a5034", dark="#3a3d42", hazard_dark="#2f3136", tent="#d8b35a", green="#5d7a4a",
    container_blue="#3b6a8f", container_red="#a64a36", glass="#2e3a44", asphalt="#3b3d40", ore="#7a5a3e",
)
WARM, CYAN, RED_LIGHT = "#ffd36b", "#7ff3ff", "#ff4a3d"


# ── Geometry makers (unit shapes, placed by a matrix) ───────────────────────
def cube(bm):
    bmesh.ops.create_cube(bm, size=1)


def cyl(r_bottom, r_top, h, seg=8, caps=True):
    """Cylinder or cone standing on z = 0. A radius of 0 makes a pointed cone (one apex vertex)."""
    def f(bm):
        bmesh.ops.create_cone(bm, cap_ends=caps, segments=seg, radius1=r_bottom, radius2=r_top, depth=h)
        bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
    return f


def ring(r_out, r_in, h, seg=16):
    """Closed flat ring (walkways, rims, railings) standing on z = 0."""
    def f(bm):
        o = [[bm.verts.new((r * math.cos(i / seg * math.tau), r * math.sin(i / seg * math.tau), z)) for i in range(seg)]
             for r, z in ((r_out, 0), (r_out, h), (r_in, h), (r_in, 0))]
        for k in range(4):
            a, b = o[k], o[(k + 1) % 4]
            for i in range(seg):
                j = (i + 1) % seg
                bm.faces.new((a[i], a[j], b[j], b[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return f


def sphere_cap(r, frac=0.5, useg=12, vseg=8, fill=False):
    """Upper part of a sphere down to height r*(1-2*frac)... frac=0.5 is a hemisphere.
    Open at the bottom unless fill=True (a flat floor closes it). A dish seen from behind needs a back: solidify it."""
    def f(bm):
        bmesh.ops.create_uvsphere(bm, u_segments=useg, v_segments=vseg, radius=r)
        cut = r * (1 - 2 * frac)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < cut - 0.01], context="VERTS")
        if fill:
            bmesh.ops.holes_fill(bm, edges=bm.edges, sides=0)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return f


def prism(points_yz, length):
    """Extrude a 2D outline in Blender (y, z) along X, centred: used for gable roofs and half barrels."""
    def f(bm):
        a = [bm.verts.new((-length / 2, y, z)) for y, z in points_yz]
        b = [bm.verts.new((length / 2, y, z)) for y, z in points_yz]
        n = len(points_yz)
        bm.faces.new(list(reversed(a)))
        bm.faces.new(b)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return f


def taper_box(bw, bd, tw, td, h):
    """Box from z=0 to z=h, bw×bd at the bottom and tw×td at the top."""
    def f(bm):
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            up = v.co.z > 0
            v.co.x *= (tw if up else bw)
            v.co.y *= (td if up else bd)
            v.co.z = h if up else 0
    return f


def torus(R, r, seg=12, rseg=5):
    def f(bm):
        rings = []
        for i in range(seg):
            a = i / seg * math.tau
            rings.append([bm.verts.new(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
                          for b in (j / rseg * math.tau for j in range(rseg))])
        for i in range(seg):
            for j in range(rseg):
                bm.faces.new((rings[i][j], rings[(i + 1) % seg][j], rings[(i + 1) % seg][(j + 1) % rseg], rings[i][(j + 1) % rseg]))
    return f


# ── Placement in three.js terms ─────────────────────────────────────────────
def B(w, h, d, x=0, y=0, z=0):
    """Unit cube → w (x) × h (up) × d (depth) box, base centre at three (x, y, z)."""
    return T(V3(x, y + h / 2, z)) @ S(w, d, h)


def at(x=0, y=0, z=0):
    return T(V3(x, y, z))


def along(a, b):
    """(matrix, length) that stands a shape built along +Z from Blender point a toward b."""
    d = b - a
    m = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    m.translation = a
    return m, d.length


def strut(part, mat, p0, p1, w, h=None, bevel=0.0):
    """A w x h box beam between two game (three.js) points."""
    m, n = along(V3(*p0), V3(*p1))
    part.add(cube, mat, m @ S(w, h or w, n) @ T((0, 0, 0.5)), bevel=bevel)


def seams(thickness=0.5, depth=0.25, min_area=6.0):
    """Post step: inset larger faces; the borders become seam-coloured panel lines."""
    def f(bm):
        faces = [fc for fc in bm.faces if fc.calc_area() > min_area]
        res = bmesh.ops.inset_individual(bm, faces=faces, thickness=thickness, depth=-depth, use_even_offset=True)
        for fc in res["faces"]:
            fc.material_index = 1
    return f


class Part:
    """One mesh object made of many pieces, each with a material from C (by key) or a literal (name, hex)."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.mats = []

    def _mi(self, key):
        if key not in self.mats:
            self.mats.append(key)
        return self.mats.index(key)

    def add(self, make, mat, matrix=Matrix(), bevel=0.0, post=None, seam_mat="seam"):
        tmp = bmesh.new()
        make(tmp)
        bmesh.ops.remove_doubles(tmp, verts=tmp.verts, dist=1e-5)  # e.g. the apex of cyl(r, 0, h)
        bmesh.ops.dissolve_degenerate(tmp, edges=tmp.edges, dist=1e-5)
        bmesh.ops.transform(tmp, matrix=matrix, verts=tmp.verts)
        if bevel:
            bmesh.ops.bevel(tmp, geom=list(tmp.verts) + list(tmp.edges), offset=bevel, segments=1, affect="EDGES",
                            profile=0.5, clamp_overlap=True)
        for fc in tmp.faces:
            fc.material_index = 0
        if post:
            post(tmp)
        own, seam = self._mi(mat), None
        for fc in tmp.faces:
            if fc.material_index == 1:
                seam = seam if seam is not None else self._mi(seam_mat)
                fc.material_index = seam
            else:
                fc.material_index = own
        me = bpy.data.meshes.new("tmp")
        tmp.to_mesh(me)
        tmp.free()
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        return self

    def build(self, parent, location=Vector()):
        me = bpy.data.meshes.new(self.name)
        self.bm.normal_update()
        self.bm.to_mesh(me)
        self.bm.free()
        for key in self.mats:
            name, hex_ = (key, C[key]) if isinstance(key, str) else key
            me.materials.append(material(name, hex_))
        for p in me.polygons:
            p.use_smooth = False
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.parent = parent
        ob.location = location
        return ob


# ── Part roles: the sidecar <model>.parts.json (see README "Model parts sidecar") ─
# The game reads part roles and model values only from the sidecar, never from glTF extras. Scripts record them
# here (light, spin, beam, value); export() prints the sidecar as a `parts <model>: {json}` line in its report,
# which art/save_parts.py writes next to the .glb.
PARTS = {"values": {}, "parts": {}}


def reset_parts():
    PARTS["values"] = {}
    PARTS["parts"] = {}
    _light_n[0] = 0


def mark(name, **props):
    """Give the object `name` roles in the sidecar; a part may have several (light=…, spin=…, beam=True)."""
    PARTS["parts"].setdefault(name, {}).update(props)


def value(key, v):
    """A number for the whole model in the sidecar: height (roof), tier (scaffold), hip, leg_x (robot)."""
    PARTS["values"][key] = float(v)


def is_light(ob):
    return "light" in PARTS["parts"].get(ob.name, {})


def new_root(type_, height):
    root = bpy.data.objects.new(f"building_{type_}", None)
    bpy.context.scene.collection.objects.link(root)
    value("height", height)
    return root


def empty(name, parent, location):
    ob = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = parent
    ob.location = location
    return ob


def beam(name, parent, location):
    """Where the scan beam starts: a marker with no mesh."""
    mark(name, beam=True)
    return empty(name, parent, location)


_light_n = [0]


def light(parent, color, make, matrix, location=Vector(), name=None):
    """A part the game lights up (warm windows, screens, beacons): it swaps the material for a glow.
    Unnamed lights are numbered per model (light_1, light_2 … in the order they are made)."""
    _light_n[0] += 1
    name = name or f"light_{_light_n[0]}"
    p = Part(name)
    p.add(make, ("light_" + color.strip("#"), color), matrix)
    mark(name, light=color)
    return p.build(parent, location)


def spin(name, parent, location, axis, speed):
    """A part that turns while the building is staffed; build its geometry around its own origin.
    `axis` is the three.js axis (y = up, z = toward the camera)."""
    mark(name, spin={"axis": axis, "speed": float(speed)})
    return Part(name), dict(parent=parent, location=location)


def solar(part, w, d, m, cols=3, rows=2):
    """A solar panel w x d with a metal frame and cell lines, lying flat with its bottom centre at the matrix m."""
    part.add(cube, "metal_light", m @ B(w, 0.7, d))
    part.add(cube, "container_blue", m @ B(w - 1, 0.3, d - 1, 0, 0.7, 0))
    for k in range(1, cols):
        part.add(cube, "metal_light", m @ B(0.35, 0.2, d - 1, -w / 2 + k * w / cols, 1, 0))
    for k in range(1, rows):
        part.add(cube, "metal_light", m @ B(w - 1, 0.2, 0.35, 0, 1, -d / 2 + k * d / rows))


# ── Lattice tower ───────────────────────────────────────────────────────────
def lattice(part, h, rb, rt, mat, x=0, y=0, z=0, levels=4, leg=2.2, brace=0.9):
    """Four-legged open tower (frustum), with rings and X bracing on every side."""
    def corner(k, t):
        a = k / 4 * math.tau + math.pi / 4
        r = rb + (rt - rb) * t
        return V3(x + math.cos(a) * r, y + h * t, z + math.sin(a) * r)

    def beam(p0, p1, thick):
        m, n = along(p0, p1)
        part.add(cube, mat, m @ S(thick, thick, n) @ T((0, 0, 0.5)))

    for k in range(4):
        beam(corner(k, 0), corner(k, 1), leg)
    for lv in range(levels):
        t0, t1 = lv / levels, (lv + 1) / levels
        for k in range(4):
            j = (k + 1) % 4
            beam(corner(k, t1), corner(j, t1), brace)
            beam(corner(k, t0), corner(j, t1), brace * 0.8)
            beam(corner(j, t0), corner(k, t1), brace * 0.8)


# ── Ambient occlusion, baked per face corner into a colour attribute ────────
def world_matrix(ob):
    m = ob.matrix_basis.copy()
    p = ob.parent
    while p is not None:
        m = p.matrix_basis @ m
        p = p.parent
    return m


def bake_ao(root, rays=28, max_d=24.0, strength=0.8, ground=True):
    if CHECK:  # the slowest step, and the check doesn't need it
        return
    meshes = [o for o in root.children_recursive if o.type == "MESH"]
    occ = bmesh.new()
    for ob in meshes:
        tmp = bmesh.new()
        tmp.from_mesh(ob.data)
        bmesh.ops.transform(tmp, matrix=world_matrix(ob), verts=tmp.verts)
        me = bpy.data.meshes.new("occ_tmp")
        tmp.to_mesh(me)
        tmp.free()
        occ.from_mesh(me)
        bpy.data.meshes.remove(me)
    if ground:
        bmesh.ops.create_grid(occ, x_segments=1, y_segments=1, size=300)
    bvh = BVHTree.FromBMesh(occ)
    occ.free()
    dirs = []
    for i in range(rays):
        t = (i + 0.5) / rays
        r = math.sqrt(t)
        a = i * 2.39996
        dirs.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(1 - t))))
    for ob in meshes:
        if is_light(ob):
            continue
        me = ob.data
        mw = world_matrix(ob)
        rot = mw.to_3x3()
        attr = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
        for poly in me.polygons:
            n = (rot @ poly.normal).normalized()
            basis = n.to_track_quat("Z", "Y").to_matrix()
            for li in poly.loop_indices:
                v = me.vertices[me.loops[li].vertex_index].co
                p = mw @ (v * 0.85 + poly.center * 0.15) + n * 0.08
                hit = 0.0
                for d in dirs:
                    loc, _, _, dist = bvh.ray_cast(p, basis @ d, max_d)
                    if loc is not None:
                        hit += 1 - (dist / max_d) ** 2
                ao = max(0.3, 1 - strength * hit / rays) ** 1.2
                attr.data[li].color = (ao, ao, ao, 1)
        me.color_attributes.active_color = attr


def _report(root, type_, kb):
    """One summary line, then problems only (VERBOSE: one line per part). Open = edges not shared by exactly two
    faces (holes show through with back-face culling); flat = faces with no area."""
    obs = root.children_recursive if root else bpy.context.scene.objects
    meshes = sorted((ob for ob in obs if ob.type == "MESH"), key=lambda o: o.name)
    lines, tris_all, closed = [], 0, 0
    for ob in meshes:
        mesh = ob.data
        tris = sum(f.loop_total - 2 for f in mesh.polygons)
        uses = Counter(key for f in mesh.polygons for key in f.edge_keys)
        open_e = sum(uses[e.key] != 2 for e in mesh.edges)
        flat = sum(f.area < 1e-6 for f in mesh.polygons)
        tris_all += tris
        closed += open_e == 0
        d = ob.dimensions  # Blender x, y, z = three w, d, h
        if open_e or flat:
            lines.append(f"! {ob.name}: " + ", ".join(s for s in (open_e and f"{open_e} open edges", flat and f"{flat} flat faces") if s))
        if VERBOSE:
            mats = ",".join(m.name for m in ob.data.materials)
            lines.append(f"  {ob.name}: {tris} tris, {d.x:.1f}x{d.z:.1f}x{d.y:.1f} (w x h x d), {mats}")
    size = "check only" if kb is None else f"{kb} KB"
    head = f"OK {type_}: {tris_all:,} tris, {len(meshes)} parts, {closed}/{len(meshes)} closed, {size}"
    return "\n".join([head] + lines)


def sidecar(type_, root):
    """The model's parts sidecar (<type_>.parts.json) as one line of JSON; checks that every entry names an object."""
    names = {ob.name for ob in bpy.context.scene.objects}
    missing = [n for n in PARTS["parts"] if n not in names]
    if missing:
        raise ValueError(f"{type_}: parts with no object of that name: {', '.join(missing)}")
    doc = {"format": 1, "model": type_, "root": root.name if root else None, "values": PARTS["values"],
           "parts": [dict(node=n, **p) for n, p in sorted(PARTS["parts"].items())]}
    return json.dumps(doc, separators=(",", ":"))


def export(root, type_):
    """Export the scene as <type_>.glb (CHECK: only check it). Returns the report; print it.
    root: the model's root object, or None to report every mesh in the scene (a kit of props).
    The report ends with a `parts <type_>: {json}` line, the sidecar; art/save_parts.py saves it."""
    parts = f"\nparts {type_}: {sidecar(type_, root)}" if root else ""
    if CHECK:
        return _report(root, type_, None)
    out = os.path.join(EXPORT_DIR, f"{type_}.glb")
    os.makedirs(EXPORT_DIR, exist_ok=True)
    if os.path.exists(out):
        os.remove(out)
    with contextlib.redirect_stdout(io.StringIO()):  # the exporter logs every primitive
        bpy.ops.export_scene.gltf(
            filepath=out, export_format="GLB", export_apply=True, export_yup=True, export_extras=False,
            export_vertex_color="ACTIVE", export_normals=True, export_materials="EXPORT",
        )
    report = _report(root, type_, os.path.getsize(out) // 1024) + parts
    EXPORTED.append(type_)
    return report
