# Walking utility robot for the 3D world, modelled in Blender (the sandboxed Blender MCP); writes export/robot.glb.
#
# A stocky two-legged worker about as tall as the old survivor (~16 before the game's PERSON_SCALE), facing Blender -Y
# (glTF/three.js +Z). Four parts, each drawn as its own instanced batch; vertex colours carry the fixed shading and
# the game tints parts per robot by multiplying in an instance colour, so parts meant to take a tint are white:
#   robot_body   chassis shell (white = status colour), joints, gripper arms, the battery pack on its back
#   robot_leg    one piston leg + foot, hanging from the hip at its origin; drawn twice and swung while walking
#   robot_head   visor head (white = chassis paint, picked per robot)
#   robot_light  beacon and light bar (white = team colour, drawn unlit so it glows)
# Sidecar robot.parts.json values: hip = hip height, leg_x = sideways offset of each leg.
#
# Regenerate: python3 -I art/run_in_blender.py art/robot.py --pull art/out/blender (see art/BLENDER_NOTES.md), which
# also saves robot.parts.json; --pull public/models only to put it in the game (move the old robot.glb and
# robot.parts.json away first: they are never replaced).

clear_scene()

HIP, LEG_X = 5.6, 1.7

WHITE = ("white", "#ffffff")
SHELL_SHADE = ("shell_shade", "#c4c4c4")  # panel lines on the shell: the status colour, a little darker
FRAME = ("frame", "#4a4f57")        # joints, arms, frame
FRAME_DARK = ("frame_dark", "#2e3136")
STEEL = ("steel", "#8d949d")
HAZARD = ("hazard", "#e0b13a")
CELL = ("cell", "#3b6a8f")         # battery pack casing
VISOR = ("visor", "#141a20")
EYE = ("eye", "#7ff3ff")


def build_robot_part(part):
    # Store the palette per corner so each instance can tint one material.
    mesh = part.build(root).data
    colors = [mat.diffuse_color[:] for mat in mesh.materials]
    col = mesh.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    for face in mesh.polygons:
        for index in face.loop_indices:
            col.data[index].color = colors[face.material_index]
        face.material_index = 0  # the only slot left after clear() below
    mesh.color_attributes.active_color = col
    mesh.materials.clear()
    mesh.materials.append(material("tinted", "#ffffff"))


def ico(r, sub=1):
    return lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)


def box(w, d, h, x=0, y=0, z=0):
    """Place a base-centred box using this model's Blender axes."""
    return B(w, h, d, x, z, -y)


root = empty("robot", None, V3(0, 0, 0))
value("hip", HIP)
value("leg_x", LEG_X)

# ── Body: a stocky boxy chassis (white = status colour), arms, battery pack on the back ─────────────
body = Part("robot_body")
body.add(taper_box(5.6, 3.8, 6.6, 4.4, 5.6), WHITE, T((0, 0, HIP - 0.2)), bevel=0.45)       # torso shell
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
build_robot_part(body)

# ── Leg: hangs from the hip at the origin; a piston leg on a wide foot ─────────────────────────────
leg = Part("robot_leg")
leg.add(cube, FRAME, box(1.9, 2.0, 2.6, 0, 0, -2.6), bevel=0.25)                         # thigh
leg.add(cyl(0.8, 0.8, 2.4, 8), FRAME_DARK, Rx(0) @ T((0, 0, -4.4)) @ Ry(math.pi / 2) @ T((0, 0, -1.2)))  # knee joint
leg.add(cube, WHITE, box(1.8, 2.0, 2.0, 0, 0, -HIP + 1.2), bevel=0.25)                   # shin shell (status colour)
leg.add(cube, FRAME_DARK, box(2.4, 3.4, 1.2, 0, -0.5, -HIP), bevel=0.3)                  # foot
leg.add(cube, HAZARD, box(2.5, 0.3, 0.5, 0, -2.25, -HIP + 0.3))
build_robot_part(leg)

# ── Head: a rounded box with a wide visor (white = chassis paint, picked per robot) ────────────────
head = Part("robot_head")
head.add(cube, WHITE, box(4.4, 3.8, 3.4, 0, 0, HIP + 5.9), bevel=0.6)
head.add(cube, VISOR, box(3.8, 0.6, 1.4, 0, -1.75, HIP + 7.0), bevel=0.2)
for x in (-1.0, 1.0):
    head.add(cube, EYE, box(0.9, 0.3, 0.5, x, -2.05, HIP + 7.45))
head.add(cube, FRAME_DARK, box(0.6, 1.2, 1.2, 2.4, 0, HIP + 6.8))                        # ear sensors
head.add(cube, FRAME_DARK, box(0.6, 1.2, 1.2, -2.4, 0, HIP + 6.8))
head.add(cyl(0.18, 0.14, 2.6, 6), STEEL, T((1.4, 1.0, HIP + 9.3)))                       # antenna
build_robot_part(head)

# ── Helmet light: the beacon on top (white = team colour, drawn unlit so it glows) ─────────────────
lamp = Part("robot_light")
lamp.add(cyl(1.0, 0.8, 1.1, 10), WHITE, T((-0.3, 0.2, HIP + 9.3)))
lamp.add(cube, WHITE, box(2.6, 0.3, 0.4, 0, -2.05, HIP + 8.9))                           # light bar over the visor
build_robot_part(lamp)

top = max((ob.matrix_world @ v.co).z for ob in root.children for v in ob.data.vertices)
print(export(root, "robot"))
print(f"  top {top:.1f}")
