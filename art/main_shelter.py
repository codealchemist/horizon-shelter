# Main Shelter for the 3D overview, modelled in Blender (the sandboxed Blender MCP); writes export/main_shelter.glb.
#
# Same footprint, facing and size as the code-built model in src/three/models.ts (`mainShelter`): ~90 units wide,
# door facing the camera (Blender -Y, which glTF turns into +Z), roof hatch at ~48, mast to ~84.
# The game finds parts by their custom properties (glTF extras → three.js userData):
#   root `building_main_shelter`  height = roof height, for smoke, scaffolding and badges
#   role = "light", color = "#rrggbb"   glows (the game swaps its material)
#   role = "spin", axis = "x"|"y"|"z" (three.js axes), speed = radians/s   turns while staffed
# Everything else is one mesh, `shelter_body`, with toon colours per material and ambient occlusion computed here by
# ray casting and stored per face corner in its colour attribute (the game multiplies it into the material colour).
#
# Regenerate: python3 -I art/run_in_blender.py art/main_shelter.py --pull art/out/blender (see art/BLENDER_NOTES.md)
# (move the old main_shelter.glb away first: pull-glb never overwrites).
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob)
for me in list(bpy.data.meshes):
    bpy.data.meshes.remove(me)
for ma in list(bpy.data.materials):
    bpy.data.materials.remove(ma)

MATS: dict[str, bpy.types.Material] = {}


def mat(name: str, hex_: str):
    if name not in MATS:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        h = hex_.lstrip("#")
        srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
        lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
        bsdf = m.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (*lin, 1)
        bsdf.inputs["Roughness"].default_value = 0.85
        m.diffuse_color = (*lin, 1)
        MATS[name] = m
    return MATS[name]


CONCRETE = ("concrete", "#a3a6ab")
CONCRETE_DARK = ("concrete_dark", "#767b82")
SEAM = ("seam", "#8c9197")
METAL = ("metal", "#5d646e")
METAL_LIGHT = ("metal_light", "#8d949d")
HAZARD = ("hazard", "#e0b13a")
HAZARD_DARK = ("hazard_dark", "#2f3136")
WHITE = ("white", "#e8e4dc")
DOOR_RECESS = ("door_recess", "#3a3d42")
WARM = "#ffd36b"
RED = "#ff4a3d"

T = Matrix.Translation
S = lambda x, y, z: Matrix.Diagonal((x, y, z, 1))
Rx = lambda a: Matrix.Rotation(a, 4, "X")
Ry = lambda a: Matrix.Rotation(a, 4, "Y")
Rz = lambda a: Matrix.Rotation(a, 4, "Z")


class Part:
    """One mesh object built from many pieces, each with its own material."""

    def __init__(self, name: str):
        self.name = name
        self.bm = bmesh.new()
        self.mats: list[tuple[str, str]] = []

    def add(self, make, m, matrix=Matrix(), bevel=0.0, post=None):
        tmp = bmesh.new()
        make(tmp)
        bmesh.ops.transform(tmp, matrix=matrix, verts=tmp.verts)
        if bevel:
            bmesh.ops.bevel(tmp, geom=list(tmp.verts) + list(tmp.edges), offset=bevel, segments=1, affect="EDGES", profile=0.5, clamp_overlap=True)
        if post:
            post(tmp)
        if m not in self.mats:
            self.mats.append(m)
        mi = self.mats.index(m)
        for f in tmp.faces:
            if f.material_index == 0:
                f.material_index = mi
            else:  # post() marked these faces with a material of its own (1 = seam)
                if SEAM not in self.mats:
                    self.mats.append(SEAM)
                f.material_index = self.mats.index(SEAM)
        me = bpy.data.meshes.new("tmp")
        tmp.to_mesh(me)
        tmp.free()
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        return self

    def build(self, parent=None, location=(0, 0, 0), **props):
        me = bpy.data.meshes.new(self.name)
        self.bm.normal_update()
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(mat(*m))
        for p in me.polygons:
            p.use_smooth = False
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.location = location
        if parent:
            ob.parent = parent
        for k, v in props.items():
            ob[k] = v
        return ob


def cube(bm):
    bmesh.ops.create_cube(bm, size=1)


def cyl(r1, r2, h, seg=8):
    def f(bm):
        bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=h)
        bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
    return f


def box(w, d, h, x=0, y=0, z=0):
    """Matrix for a unit cube scaled to w×d×h with its base centre at (x, y, z)."""
    return T((x, y, z + h / 2)) @ S(w, d, h)


def frame(tangent: Vector, normal: Vector, at: Vector):
    """Matrix mapping x→side, y→tangent, z→normal, placed at `at`."""
    side = tangent.cross(normal).normalized()
    m = Matrix((side, tangent.normalized(), normal.normalized())).transposed().to_4x4()
    m.translation = at
    return m


def panel_seams(bm):
    """Inset every face a little: the thin border faces become dark seams between panels."""
    faces = [f for f in bm.faces if f.calc_area() > 4]
    res = bmesh.ops.inset_individual(bm, faces=faces, thickness=0.55, depth=-0.3, use_even_offset=True)
    for f in res["faces"]:
        f.material_index = 1


root = bpy.data.objects.new("building_main_shelter", None)
bpy.context.scene.collection.objects.link(root)
root["height"] = 48.0

body = Part("shelter_body")

# ── Foundation and base ring ────────────────────────────────────────────────
body.add(cyl(62, 60, 2.5, 8), CONCRETE_DARK, Rz(math.pi / 8), bevel=0.6)
body.add(cyl(57, 53, 12, 8), CONCRETE_DARK, T((0, 0, 1.5)) @ Rz(math.pi / 8), bevel=1.0, post=panel_seams)
# buttresses at the octagon corners
for i in range(8):
    a = i / 8 * math.tau
    if abs(math.sin(a) + 1) < 0.3:  # not in front of the door
        continue
    def wedge(bm):
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            if v.co.z > 0 and v.co.x > 0:
                v.co.x = -0.2
    body.add(wedge, CONCRETE, Rz(a) @ T((59, 0, 1.5)) @ S(12, 7, 16) @ T((0, 0, 0.5)), bevel=0.5)

# ── Dome: panelled, with steel ribs ─────────────────────────────────────────
R, SQ, BASE = 48.0, 0.72, 13.0


def dome(bm):
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=R)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.01], context="VERTS")
    bmesh.ops.holes_fill(bm, edges=bm.edges, sides=0)  # close the floor so the mesh is closed
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 16, 3, "Z"), verts=bm.verts)


body.add(dome, CONCRETE, T((0, 0, BASE)) @ S(1, 1, SQ), post=panel_seams)


def dome_point(az: float, pol: float, out=0.0):
    """Point on the dome at azimuth az and polar angle pol (0 = rim), pushed `out` along the normal."""
    d = Vector((math.cos(az), math.sin(az), 0))
    p = d * (R * math.cos(pol)) + Vector((0, 0, BASE + R * SQ * math.sin(pol)))
    n = (d * (math.cos(pol) / R) + Vector((0, 0, math.sin(pol) / (R * SQ)))).normalized()
    return p + n * out, n


# One rib per octagon corner, swept along the dome as a single mesh with a chamfered 2.6 x 2.2 profile (the look of
# the bevelled boxes it replaces: 1,248 triangles where 72 boxes took ~3,200).
RIB = [(-1.0, -1.1), (1.0, -1.1), (1.3, -0.8), (1.3, 0.8), (1.0, 1.1), (-1.0, 1.1), (-1.3, 0.8), (-1.3, -0.8)]


def rib(az, steps=9, span=1.32, out=0.6):
    def f(bm):
        pts = [dome_point(az, k / steps * span, out) for k in range(steps + 1)]
        rings = []
        for k, (p, n) in enumerate(pts):
            t = (pts[min(k + 1, steps)][0] - pts[max(k - 1, 0)][0]).normalized()
            n = (n - t * n.dot(t)).normalized()
            side = t.cross(n)
            if k in (0, steps):  # run 0.2 past each end, like the boxes did
                p = p + t * (0.2 if k == steps else -0.2)
            rings.append([bm.verts.new(p + side * a + n * b) for a, b in RIB])
        m = len(RIB)
        for k in range(steps):
            for j in range(m):
                a, b = rings[k], rings[k + 1]
                bm.faces.new((a[j], a[(j + 1) % m], b[(j + 1) % m], b[j]))
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return f


for i in range(8):
    body.add(rib(i / 8 * math.tau + math.pi / 8), METAL_LIGHT)

# ── Roof hatch with railing ─────────────────────────────────────────────────
top = BASE + R * SQ
body.add(cyl(15, 16, 3, 12), CONCRETE_DARK, T((0, 0, top - 2)), bevel=0.5)
body.add(cyl(12.5, 12.5, 1.6, 12), METAL, T((0, 0, top + 1)))
for i in range(10):
    a = i / 10 * math.tau
    body.add(cube, METAL_LIGHT, box(0.8, 0.8, 6, 14 * math.cos(a), 14 * math.sin(a), top + 1))
body.add(ring(14.8, 14.0, 0.8, 12), METAL_LIGHT, T((0, 0, top + 6.2)))  # top rail (closed, 12 sides like the hatch)

# ── Entrance: blast door portal, canopy, hazard band, lamps, ramp ───────────
FY = -48.0  # portal centre (front is -Y)
body.add(cube, CONCRETE, box(36, 18, 33, 0, FY, 0), bevel=1.2)
body.add(cube, DOOR_RECESS, box(24, 2, 25, 0, FY - 8.6, 0.5))
# hazard stripes framing the door
for i in range(13):
    x = -12 + i * 2
    body.add(cube, HAZARD if i % 2 == 0 else HAZARD_DARK, T((x, FY - 9.4, 26.8)) @ Ry(0.6) @ S(1.6, 0.8, 3.4))
body.add(cube, HAZARD_DARK, box(27, 1.2, 0.8, 0, FY - 9.2, 24.6))
body.add(cube, HAZARD_DARK, box(27, 1.2, 0.8, 0, FY - 9.2, 28.6))
# canopy
body.add(cube, CONCRETE_DARK, box(42, 12, 2.4, 0, FY - 12, 31.5), bevel=0.6)
for x in (-19, 19):
    body.add(cube, METAL, T((x, FY - 16, 20)) @ Rx(-0.5) @ S(1.4, 1.4, 16))
# blast door: two leaves slid half open, the lit hall shows through the gap
for side in (-1, 1):
    cx = side * 7.0
    body.add(cube, METAL_LIGHT, box(10.4, 1.6, 22, cx, FY - 10.2, 0.6), bevel=0.3)
    for k in range(3):  # chevrons
        body.add(cube, HAZARD if k % 2 == 0 else HAZARD_DARK, T((cx, FY - 11.1, 4 + k * 1.6)) @ Ry(side * 0.5) @ S(9, 0.4, 1.4))
    for z in (6, 16):
        body.add(cube, METAL, box(1.4, 0.8, 1.4, cx + side * 3.6, FY - 11.1, z))
    # door track
body.add(cube, METAL, box(30, 1.2, 1.2, 0, FY - 10.4, 22.6))
# ramp with side rails
RAMP_Y, RAMP_SLOPE = FY - 26, 0.1
ramp_z = lambda y: -1.0 + (y - RAMP_Y) * RAMP_SLOPE  # down and away from the door
body.add(cube, METAL, T((0, RAMP_Y, -1.0)) @ Rx(RAMP_SLOPE) @ S(24, 30, 2), bevel=0.3)
for x in (-12.5, 12.5):
    for k in range(4):
        y = FY - 13 - k * 8.5
        body.add(cube, HAZARD, box(0.9, 0.9, 7, x, y, ramp_z(y)))
    body.add(cube, HAZARD, T((x, RAMP_Y, ramp_z(RAMP_Y) + 7)) @ Rx(RAMP_SLOPE) @ S(0.9, 28, 0.9))
# wing walls beside the ramp
for x in (-21, 21):
    body.add(cube, CONCRETE_DARK, T((x, FY - 14, 0)) @ S(5, 12, 14) @ T((0, 0, 0.5)), bevel=0.6)

# ── Vents, pipes, utility boxes ─────────────────────────────────────────────
for (x, y, rot) in ((46, -12, 0.2), (-47, 16, math.pi + 0.3)):
    m = T((x, y, 0)) @ Rz(rot)
    body.add(cube, METAL, m @ box(12, 12, 13, 0, 0, 1.5), bevel=0.5)
    for k in range(4):
        body.add(cube, HAZARD_DARK, m @ box(1.0, 10, 1.4, 6.3, 0, 4 + k * 2.6))
    body.add(cube, METAL_LIGHT, m @ box(13, 13, 1.2, 0, 0, 14.5), bevel=0.3)
# pipe running round the base ring
for i in range(10):
    a0, a1 = (i - 0.2) / 16 * math.tau, (i + 0.8) / 16 * math.tau
    p0 = Vector((57.5 * math.cos(a0), 57.5 * math.sin(a0), 9))
    p1 = Vector((57.5 * math.cos(a1), 57.5 * math.sin(a1), 9))
    if p0.y < -38 or p1.y < -38:
        continue
    d = p1 - p0
    along = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    along.translation = p0
    body.add(cyl(1.4, 1.4, d.length, 6), METAL_LIGHT, along)
# utility cabinets by the door
for x in (-28, 28):
    body.add(cube, WHITE, box(7, 5, 10, x, FY - 2, 1.5), bevel=0.4)
    body.add(cube, METAL, box(7.4, 5.4, 0.8, x, FY - 2, 11.5))

# ── Mast with lattice bracing ───────────────────────────────────────────────
MX, MY = -22.0, 10.0
mast_base = BASE + R * SQ * math.sqrt(max(0.0, 1 - (MX * MX + MY * MY) / (R * R))) - 4
body.add(cyl(2.2, 1.5, 84 - mast_base, 6), METAL, T((MX, MY, mast_base)))
for k in range(3):
    z = mast_base + 8 + k * 10
    body.add(cube, METAL_LIGHT, box(9 - k * 2, 0.8, 0.8, MX, MY, z))
    body.add(cube, METAL_LIGHT, box(0.8, 9 - k * 2, 0.8, MX, MY, z))
body.add(cube, WHITE, box(6, 6, 7, MX, MY, 66), bevel=0.4)

body_ob = body.build(root)

# ── Lights (the game swaps their material) ──────────────────────────────────
def light(name, color, make, matrix):
    p = Part(name)
    p.add(make, ("light_" + color.strip("#"), color), matrix)
    return p.build(root, role="light", color=color)


light("light_door", WARM, cube, box(20, 1.0, 21, 0, FY - 9.4, 1))
light("light_hatch", WARM, cyl(10.5, 10.5, 0.8, 12), T((0, 0, top + 2.4)))
light("light_beacon", RED, cube, box(3, 3, 3, MX, MY, 84))
for x in (-15.5, 15.5):
    light(f"light_lamp_{'l' if x < 0 else 'r'}", WARM, cube, box(3.2, 1.6, 2.2, x, FY - 11, 28.4))
for x in (-28, 28):
    light(f"light_cab_{'l' if x < 0 else 'r'}", "#7ff3ff", cube, box(4, 0.6, 1.2, x, FY - 4.7, 7.5))

# ── Radar: turns while the shelter is staffed (around three.js Y = Blender Z) ─
radar = Part("radar")
radar.add(cyl(1.2, 1.2, 3, 6), METAL, Matrix())
radar.add(cube, METAL_LIGHT, box(10, 1.2, 1.2, 0, 0, 3))
radar.add(lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=6.5, radius2=1.5, depth=2.4), WHITE, T((4.5, 0, 4)) @ Ry(math.pi / 2 - 0.35))
radar.build(root, location=(MX, MY, 74), role="spin", axis="y", speed=1.6)

# ── Ambient occlusion per face corner, by ray casting ───────────────────────
occ_bm = bmesh.new()
for ob in root.children:
    tmp = bmesh.new()
    tmp.from_mesh(ob.data)
    bmesh.ops.transform(tmp, matrix=ob.matrix_world, verts=tmp.verts)
    me = bpy.data.meshes.new("occ_tmp")
    tmp.to_mesh(me)
    tmp.free()
    occ_bm.from_mesh(me)
    bpy.data.meshes.remove(me)
bmesh.ops.create_grid(occ_bm, x_segments=1, y_segments=1, size=400)  # the ground the building stands on
bvh = BVHTree.FromBMesh(occ_bm)
occ_bm.free()

# fixed hemisphere directions (cosine-weighted spiral), the same for every corner: no noise
N_RAYS, MAX_D = 40, 28.0
dirs = []
for i in range(N_RAYS):
    t = (i + 0.5) / N_RAYS
    r = math.sqrt(t)
    a = i * 2.39996
    dirs.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(1 - t))))

me = body_ob.data
mw = body_ob.matrix_world
attr = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
for poly in me.polygons:
    n = (mw.to_3x3() @ poly.normal).normalized()
    basis = n.to_track_quat("Z", "Y").to_matrix()
    for li in poly.loop_indices:
        v = me.vertices[me.loops[li].vertex_index].co
        # sample a little inside the face, away from the exact corner
        p = mw @ (v * 0.85 + poly.center * 0.15) + n * 0.08
        hit = 0.0
        for d in dirs:
            w = basis @ d
            loc, _, _, dist = bvh.ray_cast(p, w, MAX_D)
            if loc is not None:
                hit += 1 - (dist / MAX_D) ** 2
        ao = 1 - 0.8 * hit / N_RAYS
        ao = max(0.3, ao) ** 1.2
        attr.data[li].color = (ao, ao, ao, 1)
me.color_attributes.active_color = attr

print(export(root, "main_shelter"))
