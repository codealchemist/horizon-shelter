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
ACID = ("acid", "#b8f04a")
CRYSTAL = ("crystal", "#d8e04a")
CRYSTAL_DARK = ("crystal_dark", "#9fb83a")
REED = ("reed", "#8a9a4a")
MUSHROOM = ("mushroom", "#c9b48a")
MUSHROOM_GLOW = ("mushroom_glow", "#a8e05a")
CACTUS = ("cactus", "#6f8a4a")
CONCRETE = ("concrete", "#9a958c")
CONCRETE_DARK = ("concrete_dark", "#77736c")
HAZARD = ("hazard", "#e0b42a")
WHITE = ("white", "#d8d6cf")
ORE = ("ore", "#6fc7ff")
SIGN = ("sign", "#e0b42a")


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

# ── New land: mountains ──────────────────────────────────────────────────────
p = Prop("prop_rock_spire")                                   # tall jagged needle on a mountain
p.add(cone(9, 1.5, 46, 5), ROCK_DARK, Rz(0.3), jitter=1.6)
p.add(cone(6, 1, 28, 5), ROCK, T((8, 4, 0)) @ Ry(0.15), jitter=1.2)
rock(p, 6, 1.3, 1, 0.7, ROCK, at=(-7, -5, 0))
props.append(p)
p = Prop("prop_scree")                                        # fan of fallen stones
for i in range(9):
    a = random.uniform(-0.7, 0.7); d = random.uniform(2, 16)
    rock(p, random.uniform(1.4, 3.4), 1.3, 1, 0.6, random.choice([ROCK, ROCK_DARK]), at=(math.cos(a) * d, math.sin(a) * d, 0), rot=a)
props.append(p)
p = Prop("prop_mine_entrance")                                # timber frame in a rock face, rails out
rock(p, 14, 1.6, 0.9, 1.0, ROCK_DARK, at=(0, 6, 0))
p.add(cube(1), GLASS, T((0, -5, 7)) @ S(12, 4, 13))          # the dark mouth
for x in (-7, 7):
    p.add(cube(1), WOOD_DARK, T((x, -7, 7.5)) @ S(2, 2, 15))
p.add(cube(1), WOOD_DARK, T((0, -7, 15)) @ S(17, 2.4, 2.2))
for x in (-2.5, 2.5):
    p.add(cube(1), METAL, T((x, -18, 0.4)) @ S(0.8, 22, 0.8))
for y in range(-26, -8, 4):
    p.add(cube(1), WOOD, T((0, y, 0.2)) @ S(7, 1.2, 0.5))
p.add(cube(1), RUST, T((1, -24, 3.5)) @ S(6, 8, 4))            # ore cart
props.append(p)
p = Prop("prop_pylon_wreck")                                  # toppled cable-car pylon
for x, y in ((-3, -3), (3, -3), (-3, 3), (3, 3)):
    p.add(cube(1), RUST, T((x, y, 0)) @ Ry(1.35) @ T((0, 0, 17)) @ S(1.2, 1.2, 34))
p.add(cube(1), RUST, T((-30, 0, 4)) @ S(6, 12, 2))
p.add(cube(1), PAINT, T((14, 10, 4)) @ Rz(0.4) @ S(10, 7, 7), jitter=0.4)   # fallen cabin
props.append(p)
p = Prop("prop_warning_sign")
p.add(cube(1), METAL, T((0, 0, 6)) @ S(0.8, 0.8, 12))
p.add(cone(4.6, 4.6, 0.6, 3), SIGN, T((0, 0.5, 13)) @ Rx(math.pi / 2) @ Rz(math.pi / 2))
props.append(p)

# ── Lakes ────────────────────────────────────────────────────────────────────
p = Prop("prop_reeds")
for i in range(12):
    a = random.random() * math.tau; d = random.uniform(0, 5)
    p.add(cone(0.5, 0.1, random.uniform(8, 13), 3), REED, T((math.cos(a) * d, math.sin(a) * d, 0)) @ Rx(random.uniform(-0.2, 0.2)) @ Ry(random.uniform(-0.2, 0.2)))
    if i % 3 == 0:
        p.add(cube(1), BARK, T((math.cos(a) * d, math.sin(a) * d, 11)) @ S(0.9, 0.9, 2.4))
props.append(p)
p = Prop("prop_boat_hull")                                    # rusted hull, half sunk and listing
p.add(ico(2, 1), RUST, T((0, 0, 0)) @ Rx(0.35) @ S(22, 8, 5), jitter=0.5)
p.add(cube(1), PAINT, T((4, 0, 5)) @ Rx(0.35) @ S(8, 6, 5))
p.add(cube(1), RUST, T((-6, 0, 8)) @ Rx(0.35) @ S(1, 1, 10))
props.append(p)
p = Prop("prop_pier")                                         # broken jetty: planks on posts, a gap
for i, y in enumerate((0, 8, 16, 24, 34, 42)):
    for x in (-4, 4):
        p.add(cube(1), WOOD_DARK, T((x, y, 2)) @ S(1.4, 1.4, 8))
    if i != 3:
        p.add(cube(1), WOOD, T((0, y, 5.6)) @ Rz(random.uniform(-0.08, 0.08)) @ S(10, 7.2, 0.8))
p.add(cube(1), WOOD, T((3, 29, 3.6)) @ Ry(0.5) @ S(9, 6, 0.8))         # plank fallen in
props.append(p)

# ── Acid geysers ─────────────────────────────────────────────────────────────
p = Prop("prop_acid_crystals")
for i in range(6):
    a = random.random() * math.tau; d = random.uniform(0, 5)
    h = random.uniform(5, 11)
    p.add(cone(1.6, 0, h, 5), random.choice([CRYSTAL, CRYSTAL_DARK]), T((math.cos(a) * d, math.sin(a) * d, 0)) @ Rx(random.uniform(-0.4, 0.4)) @ Ry(random.uniform(-0.4, 0.4)))
p.add(cone(5, 4, 1, 7), ACID, T((0, 0, -0.4)), jitter=0.6)
props.append(p)
p = Prop("prop_vehicle_skeleton")                             # car eaten to the frame by acid
p.add(cube(1), RUST, T((0, 0, 4)) @ S(34, 1.6, 1.6))
for y in (-6, 6):
    p.add(cube(1), RUST, T((0, y, 4)) @ S(34, 1.2, 1.2))
for x in (-14, -2, 10):
    p.add(cube(1), RUST, T((x, 0, 4)) @ S(1.2, 13, 1.2))
for x in (-6, 4):
    for y in (-6, 6):
        p.add(cube(1), METAL, T((x, y, 9)) @ S(1, 1, 10))
p.add(cube(1), METAL, T((-1, 0, 14)) @ S(11, 13, 0.8))
p.add(torus(3.2, 1.1, 10, 5), RUBBER, T((12, -9, 1.2)))
props.append(p)
p = Prop("prop_hazard_barrels")
for x, y, tilt in ((0, 0, 0), (6, 1, 0), (2, 6, 0), (-6, 4, math.pi / 2)):
    m = Rx(tilt) @ T((0, 0, -4)) if tilt else Matrix.Identity(4)
    z = 2.6 if tilt else 0
    p.add(cone(2.6, 2.6, 8, 8), HAZARD, T((x, y, z)) @ m)
    p.add(cone(2.7, 2.7, 1.2, 8), GLASS, T((x, y, z)) @ m @ T((0, 0, 3.4)))
p.add(cone(5, 4, 0.6, 8), ACID, T((-5, 9, 0)), jitter=0.5)         # spill
props.append(p)
p = Prop("prop_mushrooms")                                    # ring of pale and glowing caps
for i in range(7):
    a = i / 7 * math.tau; d = 5 + random.uniform(-1, 1)
    h = random.uniform(2.5, 5)
    m = MUSHROOM_GLOW if i % 2 else MUSHROOM
    p.add(cone(0.6, 0.5, h, 5), WHITE, T((math.cos(a) * d, math.sin(a) * d, 0)))
    p.add(ico(1, 1), m, T((math.cos(a) * d, math.sin(a) * d, h)) @ S(2.2, 2.2, 1.1))
props.append(p)

# ── Rock fields ──────────────────────────────────────────────────────────────
p = Prop("prop_standing_stone")
p.add(cube(1), ROCK_DARK, Ry(0.06) @ T((0, 0, 9)) @ S(5, 3, 18), jitter=0.6)
rock(p, 2.4, 1.2, 1, 0.7, ROCK, at=(4, 3, 0))
props.append(p)
p = Prop("prop_ore_vein")                                     # rock split by glowing blue crystals
rock(p, 8, 1.4, 1, 0.8, ROCK_DARK)
for i in range(5):
    a = i / 5 * math.tau
    p.add(cone(1.2, 0, random.uniform(4, 8), 4), ORE, T((math.cos(a) * 4, math.sin(a) * 4, 5)) @ Rx(math.cos(a) * 0.7) @ Ry(math.sin(a) * 0.7))
props.append(p)
p = Prop("prop_rock_arch")
for x in (-14, 14):
    p.add(cube(1), ROCK, T((x, 0, 9)) @ S(7, 8, 18), jitter=1.4)
p.add(ico(1, 1), ROCK_DARK, T((0, 0, 21)) @ S(20, 6, 5), jitter=1.0)
props.append(p)

# ── Ruins ────────────────────────────────────────────────────────────────────
p = Prop("prop_overpass_ruin")                                # broken motorway span on pillars
for x in (-26, 0):
    p.add(cube(1), CONCRETE, T((x, 0, 10)) @ S(4, 6, 20))
p.add(cube(1), CONCRETE_DARK, T((-14, 0, 21)) @ S(40, 16, 3))
p.add(cube(1), CONCRETE_DARK, T((22, 0, 10)) @ Ry(0.55) @ S(30, 16, 3), jitter=0.6)    # fallen span
p.add(cube(1), RUST, T((-14, 8, 23.5)) @ S(40, 0.6, 2))
for i in range(4):
    rock(p, random.uniform(2, 4), 1.2, 1, 0.8, CONCRETE, at=(random.uniform(8, 36), random.uniform(-10, 10), 0))
props.append(p)
p = Prop("prop_turbine_wreck")                                # wind turbine snapped and lying down
p.add(cone(3, 2, 18, 8), WHITE, Matrix.Identity(4))
p.add(cone(2, 1.4, 34, 8), WHITE, T((4, 0, 2)) @ Ry(1.5))
p.add(cube(1), WHITE, T((38, 0, 3)) @ S(8, 5, 5))
for a in (0.3, 2.4, 4.5):
    p.add(cube(1), WHITE, T((42, 0, 3)) @ Rx(a) @ T((0, 0, 14)) @ S(1, 3.4, 28))
props.append(p)
p = Prop("prop_dish_wreck")                                   # crashed satellite dish
p.add(cube(1), METAL, T((0, 0, 6)) @ S(4, 4, 12))
p.add(ico(2, 1), WHITE, T((6, 0, 14)) @ Ry(1.0) @ S(16, 16, 4))
p.add(cube(1), METAL, T((10, 0, 18)) @ Ry(1.0) @ S(0.8, 0.8, 12))
props.append(p)
p = Prop("prop_bus_wreck")                                    # bus half buried in the ground
p.add(cube(1), HAZARD, T((0, 0, 3)) @ Ry(-0.25) @ S(46, 13, 13), jitter=0.5)
p.add(cube(1), GLASS, T((0, 0, 5)) @ Ry(-0.25) @ S(42, 13.4, 4))
p.add(cube(1), RUST, T((0, 0, 9.8)) @ Ry(-0.25) @ S(44, 12, 0.8))
props.append(p)
p = Prop("prop_fuel_tanks")
for i, (x, y) in enumerate(((-9, 0), (9, 2))):
    p.add(cone(7, 7, 16, 12), WHITE if i == 0 else RUST, T((x, y, 0)))
    p.add(cone(7, 2, 3, 12), METAL, T((x, y, 16)))
p.add(cube(1), METAL, T((0, 1, 9)) @ S(6, 1.2, 1.2))
p.add(cone(7, 7, 16, 12), RUST, T((2, -14, 7)) @ Rx(math.pi / 2) @ T((0, 0, -8)))
props.append(p)
p = Prop("prop_radio_mast")                                   # lattice mast, leaning
lean = Ry(0.12)
for x, y in ((-2.5, -2.5), (2.5, -2.5), (0, 2.8)):
    p.add(cube(1), RUST, lean @ T((x, y, 24)) @ S(0.8, 0.8, 48))
for z in range(4, 48, 6):
    p.add(cone(3.6, 3.6, 0.5, 3), RUST, lean @ T((0, 0, z)))
p.add(cube(1), WHITE, lean @ T((0, 0, 49)) @ S(1.6, 1.6, 3))
props.append(p)
p = Prop("prop_cactus")                                       # mutated cactus clump
for i, (x, y, h) in enumerate(((0, 0, 14), (5, 2, 9), (-4, 3, 7))):
    p.add(cone(1.8, 1.4, h, 7), CACTUS, T((x, y, 0)))
    if i == 0:
        p.add(cone(1, 0.8, 5, 6), CACTUS, T((1.5, 0, 7)) @ Ry(-1.1))
        p.add(cone(0.9, 0.7, 5, 6), CACTUS, T((-1.5, 0, 9)) @ Ry(1.0))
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
