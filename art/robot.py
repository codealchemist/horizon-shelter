# Walking utility robot for the 3D world, modelled in Blender (the sandboxed Blender MCP); writes export/robot.glb.
#
# A stocky two-legged worker about as tall as the old survivor (~16 before the game's PERSON_SCALE), facing Blender -Y
# (glTF/three.js +Z). Four parts, each drawn as its own instanced batch; vertex colours carry the fixed shading and
# the game tints parts per robot by multiplying in an instance colour, so parts meant to take a tint are white:
#   robot_body   chassis shell (white = status colour), joints, gripper arms, the battery pack on its back
#   robot_leg    one piston leg + foot, hanging from the hip at its origin; drawn twice and swung while walking
#   robot_head   visor head (white = chassis paint, picked per robot)
#   robot_light  beacon and light bar (white = team colour, drawn unlit so it glows)
# Root `robot` extras: hip = hip height, leg_x = sideways offset of each leg.
#
# Regenerate: python3 -I art/run_in_blender.py art/robot.py, then `~/dev/blender-mcp-sandbox/pull-glb public/models`
# (move the old robot.glb away first: pull-glb never overwrites).
import math
import os

import bmesh
import bpy
from mathutils import Matrix

OUT = "/home/blender/work/export/robot.glb"
HIP, LEG_X = 5.6, 1.7

for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob)
for me in list(bpy.data.meshes):
    bpy.data.meshes.remove(me)
for ma in list(bpy.data.materials):
    bpy.data.materials.remove(ma)

T = Matrix.Translation
S = lambda x, y, z: Matrix.Diagonal((x, y, z, 1))
Rx = lambda a: Matrix.Rotation(a, 4, "X")
Ry = lambda a: Matrix.Rotation(a, 4, "Y")


def srgb(hex_):
    h = hex_.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c]


WHITE = srgb("#ffffff")
SHELL_SHADE = srgb("#c4c4c4")  # panel lines on the shell: the status colour, a little darker
FRAME = srgb("#4a4f57")        # joints, arms, frame
FRAME_DARK = srgb("#2e3136")
STEEL = srgb("#8d949d")
HAZARD = srgb("#e0b13a")
CELL = srgb("#3b6a8f")         # battery pack casing
VISOR = srgb("#141a20")
EYE = srgb("#7ff3ff")
white_mat = bpy.data.materials.new("tinted")
white_mat.use_nodes = True
white_mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9


class Part:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new("Col")

    def add(self, make, color, matrix=Matrix(), bevel=0.0):
        tmp = bmesh.new()
        make(tmp)
        bmesh.ops.transform(tmp, matrix=matrix, verts=tmp.verts)
        if bevel:
            bmesh.ops.bevel(tmp, geom=list(tmp.verts) + list(tmp.edges), offset=bevel, segments=1, affect="EDGES", profile=0.5, clamp_overlap=True)
        me = bpy.data.meshes.new("tmp")
        tmp.to_mesh(me)
        tmp.free()
        n0 = len(self.bm.faces)
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        self.bm.faces.ensure_lookup_table()
        for f in self.bm.faces[n0:]:
            for l in f.loops:
                l[self.col] = (*color, 1)
        return self

    def build(self, parent):
        me = bpy.data.meshes.new(self.name)
        self.bm.normal_update()
        self.bm.to_mesh(me)
        self.bm.free()
        me.materials.append(white_mat)
        for p in me.polygons:
            p.use_smooth = False
        me.color_attributes.active_color = me.color_attributes["Col"]
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.parent = parent
        return ob


def cube(bm):
    bmesh.ops.create_cube(bm, size=1)


def taper(top_w, top_d, bot_w, bot_d, h):
    """Box from z=0 (bottom) to z=h, narrower or wider at the top."""
    def f(bm):
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            up = v.co.z > 0
            v.co.x *= (top_w if up else bot_w)
            v.co.y *= (top_d if up else bot_d)
            v.co.z = h if up else 0
    return f


def ico(r, sub=1):
    return lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)


def cyl(r1, r2, h, seg=8):
    def f(bm):
        bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=h)
        bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
    return f


def box(w, d, h, x=0, y=0, z=0):
    return T((x, y, z + h / 2)) @ S(w, d, h)


root = bpy.data.objects.new("robot", None)
bpy.context.scene.collection.objects.link(root)
root["hip"] = HIP
root["leg_x"] = LEG_X

# ── Body: a stocky boxy chassis (white = status colour), arms, battery pack on the back ─────────────
body = Part("robot_body")
body.add(taper(6.6, 4.4, 5.6, 3.8, 5.6), WHITE, T((0, 0, HIP - 0.2)), bevel=0.45)       # torso shell
body.add(cube, FRAME_DARK, box(5.2, 3.6, 1.2, 0, 0, HIP - 1.0), bevel=0.2)               # waist joint
body.add(cube, FRAME, box(6.0, 3.9, 0.6, 0, 0, HIP - 0.4))                               # hip plate
body.add(cube, SHELL_SHADE, box(4.4, 0.4, 0.5, 0, -2.25, HIP + 3.6))                     # chest panel line
body.add(cube, FRAME_DARK, box(2.6, 0.5, 1.6, 0, -2.2, HIP + 1.4), bevel=0.15)           # chest vent
for k in range(3):
    body.add(cube, STEEL, box(2.2, 0.3, 0.2, 0, -2.45, HIP + 0.9 + k * 0.5))
body.add(cube, HAZARD, box(1.0, 0.3, 0.9, -2.2, -2.3, HIP + 4.4))                        # warning tab
body.add(cube, FRAME, box(2.6, 2.6, 0.8, 0, 0, HIP + 5.4), bevel=0.2)                    # neck
for side in (-1, 1):
    sh = T((side * 3.9, 0, HIP + 4.6))
    body.add(cube, FRAME, sh @ box(1.8, 2.4, 1.8, 0, 0, -0.9), bevel=0.3)                # shoulder block
    arm = sh @ Ry(side * 0.08) @ Rx(0.1)
    body.add(cyl(0.75, 0.7, 3.0, 8), FRAME_DARK, arm @ T((0, 0, -3.8)))                  # upper arm
    body.add(cube, WHITE, arm @ box(1.6, 1.8, 2.4, 0, 0, -6.0), bevel=0.3)               # forearm shell
    body.add(cube, STEEL, arm @ box(0.5, 1.2, 1.0, -0.4, -0.2, -7.0))                    # gripper fingers
    body.add(cube, STEEL, arm @ box(0.5, 1.2, 1.0, 0.4, -0.2, -7.0))
# battery pack (behind = +Y): casing, terminals and a charge strip
body.add(cube, CELL, box(4.6, 2.2, 4.8, 0, 2.9, HIP + 0.4), bevel=0.35)
body.add(cube, FRAME_DARK, box(4.8, 2.4, 0.5, 0, 2.9, HIP + 2.6))
body.add(cube, HAZARD, box(3.6, 0.3, 0.6, 0, 4.05, HIP + 1.4))
for x in (-1.2, 1.2):
    body.add(cyl(0.35, 0.35, 0.8, 6), STEEL, T((x, 2.9, HIP + 5.2)))
body.build(root)

# ── Leg: hangs from the hip at the origin; a piston leg on a wide foot ─────────────────────────────
leg = Part("robot_leg")
leg.add(cube, FRAME, box(1.9, 2.0, 2.6, 0, 0, -2.6), bevel=0.25)                         # thigh
leg.add(cyl(0.8, 0.8, 2.4, 8), FRAME_DARK, Rx(0) @ T((0, 0, -4.4)) @ Ry(math.pi / 2) @ T((0, 0, -1.2)))  # knee joint
leg.add(cube, WHITE, box(1.8, 2.0, 2.0, 0, 0, -HIP + 1.2), bevel=0.25)                   # shin shell (status colour)
leg.add(cube, FRAME_DARK, box(2.4, 3.4, 1.2, 0, -0.5, -HIP), bevel=0.3)                  # foot
leg.add(cube, HAZARD, box(2.5, 0.3, 0.5, 0, -2.25, -HIP + 0.3))
leg.build(root)

# ── Head: a rounded box with a wide visor (white = chassis paint, picked per robot) ────────────────
head = Part("robot_head")
head.add(cube, WHITE, box(4.4, 3.8, 3.4, 0, 0, HIP + 5.9), bevel=0.6)
head.add(cube, VISOR, box(3.8, 0.6, 1.4, 0, -1.75, HIP + 7.0), bevel=0.2)
for x in (-1.0, 1.0):
    head.add(cube, EYE, box(0.9, 0.3, 0.5, x, -2.05, HIP + 7.45))
head.add(cube, FRAME_DARK, box(0.6, 1.2, 1.2, 2.4, 0, HIP + 6.8))                        # ear sensors
head.add(cube, FRAME_DARK, box(0.6, 1.2, 1.2, -2.4, 0, HIP + 6.8))
head.add(cyl(0.18, 0.14, 2.6, 6), STEEL, T((1.4, 1.0, HIP + 9.3)))                       # antenna
head.build(root)

# ── Helmet light: the beacon on top (white = team colour, drawn unlit so it glows) ─────────────────
lamp = Part("robot_light")
lamp.add(cyl(1.0, 0.8, 1.1, 10), WHITE, T((-0.3, 0.2, HIP + 9.3)))
lamp.add(cube, WHITE, box(2.6, 0.3, 0.4, 0, -2.05, HIP + 8.9))                           # light bar over the visor
lamp.build(root)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
if os.path.exists(OUT):
    os.remove(OUT)
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format="GLB", export_apply=True, export_yup=True, export_extras=True,
    export_vertex_color="ACTIVE", export_normals=True, export_materials="EXPORT",
)
tris = sum(sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in root.children)
top = max((ob.matrix_world @ v.co).z for ob in root.children for v in ob.data.vertices)
print(f"exported robot: {len(root.children)} parts, {tris} triangles, top {top:.1f}, {os.path.getsize(OUT)} bytes -> {OUT}")
