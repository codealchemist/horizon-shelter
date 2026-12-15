# Survivor figure for the 3D overview, modelled in Blender (the sandboxed Blender MCP); writes export/person.glb.
#
# About as tall as the old capsule figure (~15.5 before the game's PERSON_SCALE), facing Blender -Y (glTF/three.js +Z).
# Four parts, each drawn as its own instanced batch; vertex colours carry the fixed shading and the game tints them
# per person by multiplying in an instance colour, so parts meant to take a tint are white:
#   person_body    suit (white = status colour), belt, gloves, backpack, collar
#   person_leg     one leg + boot, hanging from the hip at its origin; drawn twice per person and swung while walking
#   person_head    face (white = skin tone)
#   person_helmet  helmet shell (white = helmet colour) with dark goggles
# Root `person` extras: hip = hip height, leg_x = sideways offset of each leg.
#
# Regenerate: run this in the sandbox, then `./pull-glb ~/dev/horizon-shelter/public/models`
# (move the old person.glb away first: pull-glb never overwrites).
import math
import os

import bmesh
import bpy
from mathutils import Matrix

OUT = "/home/blender/work/export/person.glb"
HIP, LEG_X = 6.0, 1.35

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
SUIT_SHADE = srgb("#c9c9c9")   # seams and pockets: the status colour, a little darker
BELT = srgb("#3a3631")
GLOVE = srgb("#4a4540")
BOOT = srgb("#2f2b27")
PACK = srgb("#6b6255")
PACK_STRAP = srgb("#3f3a33")
GOGGLE = srgb("#1f2a33")
LENS = srgb("#7fc8e8")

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


root = bpy.data.objects.new("person", None)
bpy.context.scene.collection.objects.link(root)
root["hip"] = HIP
root["leg_x"] = LEG_X

# ── Body: suit, belt, arms, backpack ────────────────────────────────────────
body = Part("person_body")
body.add(taper(5.6, 3.4, 4.6, 3.0, 5.2), WHITE, T((0, 0, HIP - 0.4)), bevel=0.35)      # torso, broader at the shoulders
body.add(taper(4.8, 3.2, 4.9, 3.2, 1.6), WHITE, T((0, 0, HIP - 1.2)), bevel=0.2)       # hips
body.add(cube, BELT, box(5.0, 3.4, 0.8, 0, 0, HIP - 0.2))
body.add(cube, SUIT_SHADE, box(1.6, 0.5, 1.4, 1.2, -1.6, HIP + 2.4))                    # chest pocket
body.add(cyl(1.3, 1.5, 0.7, 8), SUIT_SHADE, T((0, 0, HIP + 4.8)))                      # collar
for side in (-1, 1):
    arm = T((side * 3.25, 0, HIP + 4.4)) @ Ry(side * 0.12) @ Rx(0.08)
    body.add(taper(1.5, 1.5, 1.3, 1.3, 4.2), WHITE, arm @ T((0, 0, -4.2)), bevel=0.2)
    body.add(cube, GLOVE, arm @ box(1.4, 1.4, 1.2, 0, 0, -5.3), bevel=0.15)
    body.add(cube, SUIT_SHADE, arm @ box(1.7, 1.7, 0.4, 0, 0, -0.6))                  # shoulder seam
body.add(cube, PACK, box(4.2, 2.2, 4.4, 0, 2.6, HIP + 0.6), bevel=0.35)                # backpack (behind = +Y)
body.add(cube, PACK_STRAP, box(4.4, 2.4, 0.5, 0, 2.6, HIP + 3.4))
body.add(cyl(0.9, 0.9, 4.6, 6), PACK_STRAP, T((-2.3, 2.6, HIP + 5.4)) @ Ry(math.pi / 2))   # bedroll on top
for side in (-1, 1):
    body.add(cube, PACK_STRAP, box(0.6, 0.3, 4.6, side * 1.5, -1.7, HIP + 0.4))      # straps over the chest
body.build(root)

# ── Leg: hangs from the hip at the origin ───────────────────────────────────
leg = Part("person_leg")
leg.add(taper(1.9, 2.0, 1.6, 1.8, HIP - 1.4), WHITE, T((0, 0, -HIP + 1.4)), bevel=0.15)
leg.add(cube, SUIT_SHADE, box(2.0, 2.1, 0.5, 0, 0, -HIP + 3.2))                       # knee pad
leg.add(cube, BOOT, box(2.0, 2.9, 1.6, 0, -0.45, -HIP), bevel=0.25)
leg.build(root)

# ── Head (white = skin tone) and helmet (white = helmet colour) ─────────────
head = Part("person_head")
head.add(ico(2.0, 1), WHITE, T((0, 0, HIP + 7.2)) @ S(1, 1.05, 1.12))
head.add(cube, WHITE, box(0.5, 0.6, 0.7, 0, -1.95, HIP + 6.9))                         # nose
head.build(root)

helmet = Part("person_helmet")
def dome(bm):
    bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=2.45)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.01], context="VERTS")
helmet.add(dome, WHITE, T((0, 0.1, HIP + 7.6)) @ S(1, 1.05, 0.95))
helmet.add(cyl(2.9, 2.9, 0.35, 12), WHITE, T((0, 0.2, HIP + 7.45)))                    # brim
helmet.add(cube, WHITE, box(0.5, 4.4, 0.5, 0, 0.1, HIP + 9.75))                        # crest
helmet.add(cube, GOGGLE, box(4.0, 0.7, 0.9, 0, -2.2, HIP + 8.0), bevel=0.12)           # goggles on the helmet front
for x in (-0.9, 0.9):
    helmet.add(cube, LENS, box(1.1, 0.3, 0.6, x, -2.6, HIP + 8.15))
helmet.build(root)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
if os.path.exists(OUT):
    os.remove(OUT)
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format="GLB", export_apply=True, export_yup=True, export_extras=True,
    export_vertex_color="ACTIVE", export_normals=True, export_materials="EXPORT",
)
tris = sum(sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in root.children)
top = max((ob.matrix_world @ v.co).z for ob in root.children for v in ob.data.vertices)
print(f"exported person: {len(root.children)} parts, {tris} triangles, top {top:.1f}, {os.path.getsize(OUT)} bytes -> {OUT}")
