# Scenery kit for the 3D overview: small low-poly props (rocks, shrubs, wrecks, debris) the game scatters
# over the terrain. Runs inside Blender (the sandboxed Blender MCP) and writes export/scenery.glb.
#
# Units are game units: a person is ~15 tall, a building plot ~90 wide. Each prop is one object named
# `prop_<kind>`, built around its own origin on the ground (Blender Z up; glTF turns it into Y up).
# The objects are laid out in a row only so they are easy to look at in Blender; the game ignores that offset.
#
# Every vertex gets a colour that darkens towards the ground: cheap ambient occlusion that the game multiplies
# with the material colour, so props sit in the terrain instead of floating on it.
#
# Regenerate: run this in the sandbox, then `./pull-glb ~/dev/horizon-shelter/public/models`
# (move the old scenery.glb away first: pull-glb never overwrites).
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

random.seed(7)
OUT = "/home/blender/work/export/scenery.glb"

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
        bsdf.inputs["Roughness"].default_value = 0.9
        m.diffuse_color = (*lin, 1)
        MATS[name] = m
    return MATS[name]


ROCK = ("rock", "#8d8479")
ROCK_DARK = ("rock_dark", "#6f675f")
SHRUB = ("shrub", "#7c7a45")
SHRUB_DRY = ("shrub_dry", "#9a8a52")
GRASS = ("grass", "#b0a060")
BARK = ("bark", "#5b4a3a")
RUST = ("rust", "#8a5a3e")
PAINT = ("paint", "#4d6a80")
GLASS = ("glass", "#2e3438")
RUBBER = ("rubber", "#2a2a2c")
WOOD = ("wood", "#8a6a44")
WOOD_DARK = ("wood_dark", "#6a5034")
METAL = ("metal", "#5d646e")
BARREL_RED = ("barrel_red", "#a5473a")
BARREL_BLUE = ("barrel_blue", "#3f6e9e")
SAND = ("sandbag", "#b8a37a")


class Prop:
    def __init__(self, name: str):
        self.name = name
        self.bm = bmesh.new()
        self.mats: list[tuple[str, str]] = []

    def _mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def add(self, make, m, matrix: Matrix, jitter=0.0):
        """`make(bm)` adds geometry to a temp bmesh; it is transformed, jittered and merged in with material m."""
        tmp = bmesh.new()
        make(tmp)
        bmesh.ops.transform(tmp, matrix=matrix, verts=tmp.verts)
        if jitter:
            for v in tmp.verts:
                v.co += Vector([random.uniform(-jitter, jitter) for _ in range(3)])
        mi = self._mi(m)
        for f in tmp.faces:
            f.material_index = mi
        me = bpy.data.meshes.new("tmp")
        tmp.to_mesh(me)
        tmp.free()
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        return self

    def build(self, x: float):
        bm = self.bm
        # nothing below the ground
        for v in bm.verts:
            v.co.z = max(v.co.z, -2.0)
        bm.normal_update()
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        for m in self.mats:
            me.materials.append(mat(*m))
        for p in me.polygons:
            p.use_smooth = False
        # ground occlusion in the vertex colour
        top = max((v.co.z for v in me.vertices), default=1.0) or 1.0
        attr = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for i, v in enumerate(me.vertices):
            t = min(1.0, max(0.0, (v.co.z + 0.5) / max(4.0, top * 0.55)))
            t = t * t * (3 - 2 * t)
            k = 0.5 + 0.5 * t
            attr.data[i].color = (k, k, k, 1)
        me.color_attributes.active_color = attr
        ob = bpy.data.objects.new(self.name, me)
        ob.location = (x, 0, 0)
        bpy.context.scene.collection.objects.link(ob)
        return ob


T = Matrix.Translation
S = lambda x, y, z: Matrix.Diagonal((x, y, z, 1))
Rz = lambda a: Matrix.Rotation(a, 4, "Z")
Rx = lambda a: Matrix.Rotation(a, 4, "X")
Ry = lambda a: Matrix.Rotation(a, 4, "Y")


def ico(sub=1, r=1.0):
    return lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)


def cube(s=1.0):
    return lambda bm: bmesh.ops.create_cube(bm, size=s)


def cone(r1, r2, h, seg=6):
    def f(bm):
        bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=h)
        bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
    return f


def torus(R, r, seg=10, rseg=5):
    def f(bm):
        verts = []
        for i in range(seg):
            a = i / seg * math.tau
            ring = []
            for j in range(rseg):
                b = j / rseg * math.tau
                ring.append(bm.verts.new(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b))))
            verts.append(ring)
        for i in range(seg):
            for j in range(rseg):
                a, b = verts[i][j], verts[(i + 1) % seg][j]
                c, d = verts[(i + 1) % seg][(j + 1) % rseg], verts[i][(j + 1) % rseg]
                bm.faces.new((a, b, c, d))
    return f


def rock(p: Prop, r, sx, sy, sz, m=ROCK, at=(0, 0, 0), rot=0.0):
    p.add(ico(1, r), m, T(at) @ Rz(rot) @ S(sx, sy, sz) @ T((0, 0, r * 0.35)), jitter=r * 0.22)


props: list[Prop] = []

# ── Rocks ────────────────────────────────────────────────────────────────────
p = Prop("prop_rock_a"); rock(p, 6, 1.3, 1.0, 0.75); props.append(p)
p = Prop("prop_rock_b"); rock(p, 10, 1.4, 1.1, 0.6, ROCK_DARK); rock(p, 4, 1.2, 1, 0.8, at=(10, 5, 0), rot=0.6); props.append(p)
p = Prop("prop_rocks_small")
for i in range(5):
    a = i / 5 * math.tau + random.random()
    rock(p, random.uniform(1.8, 3.2), 1.2, 1, 0.7, random.choice([ROCK, ROCK_DARK]), at=(math.cos(a) * 7, math.sin(a) * 7, 0), rot=a)
props.append(p)
p = Prop("prop_boulder"); rock(p, 15, 1.2, 1.0, 0.85, ROCK_DARK); rock(p, 7, 1, 1.2, 0.7, at=(-14, 8, 0)); props.append(p)

# ── Plants ───────────────────────────────────────────────────────────────────
p = Prop("prop_shrub")
for i in range(4):
    a = i / 4 * math.tau + random.random() * 0.5
    r = random.uniform(3.2, 4.6)
    p.add(ico(1, r), random.choice([SHRUB, SHRUB_DRY]), T((math.cos(a) * 3.5, math.sin(a) * 3.5, r * 0.75)) @ S(1, 1, 0.8), jitter=0.7)
props.append(p)
p = Prop("prop_grass")
for i in range(9):
    a = random.random() * math.tau
    d = random.uniform(0, 4)
    h = random.uniform(5, 9)
    p.add(cone(0.9, 0, h, 3), GRASS, T((math.cos(a) * d, math.sin(a) * d, 0)) @ Rx(random.uniform(-0.35, 0.35)) @ Ry(random.uniform(-0.35, 0.35)))
props.append(p)
p = Prop("prop_dead_tree")
p.add(cone(2.4, 1.0, 26, 6), BARK, Rx(0.06), jitter=0.3)
for h, a, tilt, l in ((14, 0.3, 0.9, 13), (18, 2.4, 0.8, 11), (21, 4.2, 0.7, 9), (24, 1.4, 0.5, 7)):
    p.add(cone(0.9, 0.2, l, 5), BARK, T((0, 0, h)) @ Rz(a) @ Rx(tilt))
props.append(p)

# ── Debris and wrecks ────────────────────────────────────────────────────────
p = Prop("prop_car_wreck")
p.add(cube(1), RUST, T((0, 0, 6)) @ S(40, 16, 7), jitter=0.4)              # body
p.add(cube(1), PAINT, T((-2, 0, 12)) @ S(20, 14, 6))                       # cabin
p.add(cube(1), GLASS, T((-2, 0, 12.5)) @ S(20.6, 12, 4))                   # windows
p.add(cube(1), PAINT, T((14, 0, 9.4)) @ Ry(0.25) @ S(10, 15, 1))           # sprung bonnet
for x in (-13, 13):
    for y in (-8, 8):
        p.add(cone(4, 4, 3, 8), RUBBER, T((x, y, 4)) @ Rx(math.pi / 2) @ T((0, 0, -1.5)))
props.append(p)
p = Prop("prop_crates")
p.add(cube(1), WOOD, T((0, 0, 4)) @ S(8, 8, 8))
p.add(cube(1), WOOD_DARK, T((0, 0, 4)) @ S(8.4, 8.4, 1.2))
p.add(cube(1), WOOD, T((8.5, 1, 3.5)) @ Rz(0.3) @ S(7, 7, 7))
p.add(cube(1), WOOD, T((2, 1, 11)) @ Rz(-0.2) @ S(6, 6, 6))
props.append(p)
p = Prop("prop_barrels")
for i, (x, y, m) in enumerate(((0, 0, BARREL_RED), (6, 2, BARREL_BLUE), (2, 6, RUST))):
    p.add(cone(2.6, 2.6, 8, 8), m, T((x, y, 0)))
    for z in (2, 6):
        p.add(cone(2.8, 2.8, 0.7, 8), METAL, T((x, y, z)))
p.add(cone(2.6, 2.6, 8, 8), BARREL_BLUE, T((-3, 7, 2.6)) @ Rx(math.pi / 2) @ T((0, 0, -4)))
props.append(p)
p = Prop("prop_sandbags")
for row, (n, z) in enumerate(((5, 1.6), (4, 4.6), (3, 7.6))):
    for i in range(n):
        x = (i - (n - 1) / 2) * 5.6
        p.add(ico(1, 1), SAND, T((x, 0, z)) @ Rz(random.uniform(-0.1, 0.1)) @ S(3.0, 2.2, 1.6), jitter=0.12)
props.append(p)
p = Prop("prop_fence")
for i, x in enumerate((-15, -5, 5, 15)):
    tilt = 0.35 if i == 3 else random.uniform(-0.06, 0.06)
    p.add(cube(1), WOOD_DARK, T((x, 0, 0)) @ Ry(tilt) @ T((0, 0, 5.5)) @ S(1.6, 1.6, 11))
p.add(cube(1), WOOD, T((-5, 0, 8)) @ S(22, 0.8, 1.6))
p.add(cube(1), WOOD, T((-5, 0, 4)) @ S(22, 0.8, 1.6))
p.add(cube(1), WOOD, T((10, 0, 3)) @ Ry(-0.4) @ S(11, 0.8, 1.6))         # broken rail
props.append(p)
p = Prop("prop_tires")
for i, (x, y, z) in enumerate(((0, 0, 0), (0.6, 0.3, 2.1), (-0.4, 0.2, 4.2), (8, 2, 0))):
    p.add(torus(3.2, 1.2, 10, 5), RUBBER, T((x, y, z + 1.2)))
props.append(p)

x = 0.0
for p in props:
    p.build(x)
    x += 50

os.makedirs(os.path.dirname(OUT), exist_ok=True)
if os.path.exists(OUT):
    os.remove(OUT)
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format="GLB", export_apply=True, export_yup=True,
    export_vertex_color="ACTIVE", export_normals=True, export_materials="EXPORT",
)
tris = sum(sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in bpy.data.objects)
print(f"exported {len(props)} props, {tris} triangles, {os.path.getsize(OUT)} bytes -> {OUT}")
