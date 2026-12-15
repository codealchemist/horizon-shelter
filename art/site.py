# Construction scaffolding and collapse rubble, modelled in Blender; writes export/scaffold.glb and export/rubble.glb.
# Run with art/run_in_blender.py (it puts lib_blender.py in front); pass `scaffold` or `rubble` to build only one.
#
# scaffold.glb  root `building_scaffold` (extras: tier = height of one tier), with two pieces:
#               `scaffold_tier`  one storey of the frame (74 × 62, like makeScaffold); the game stacks as many as a
#                                building needs and stretches them a little to fit its height
#               `scaffold_top`   guard rail and top deck, put on the highest tier
# rubble.glb    root `building_rubble` with variants `rubble_0`, `rubble_1`, `rubble_2`; the game picks one and turns it
# Pieces are laid apart in the file so they are easy to look at in Blender; the game places each at its own origin.
import math
import random

TIER = 14.0
W, D = 74.0, 62.0
POSTS_X = (-W / 2, -W / 6, W / 6, W / 2)
POSTS_Z = (-D / 2, 0.0, D / 2)
TUBE = 1.1


def strut(part, mat, p0, p1, w, h=None):
    a, b = V3(*p0), V3(*p1)
    d = b - a
    m = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    m.translation = a
    part.add(cube, mat, m @ S(w, h or w, d.length) @ T((0, 0, 0.5)))


def tube(part, p0, p1, mat="metal_light"):
    a, b = V3(*p0), V3(*p1)
    d = b - a
    m = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    m.translation = a
    part.add(cyl(TUBE / 2, TUBE / 2, d.length, 6), mat, m)


def perimeter():
    """Post positions round the frame."""
    pts = [(x, -D / 2) for x in POSTS_X] + [(x, D / 2) for x in POSTS_X]
    pts += [(-W / 2, 0.0), (W / 2, 0.0)]
    return pts


def scaffold():
    root = new_root("scaffold", 0)
    root["tier"] = TIER
    tier = empty("scaffold_tier", root, V3(0, 0, 0))
    top = empty("scaffold_top", root, V3(140, 0, 0))

    p = Part("scaffold_tier_frame")
    for (x, z) in perimeter():  # standards (with a coupler collar at the tier joint)
        tube(p, (x, 0, z), (x, TIER, z))
        p.add(cyl(0.9, 0.9, 1.0, 6), "metal", at(x, TIER - 1.6, z))
    for y in (TIER - 1.2, 6.0):  # ledgers round the frame
        for z in (-D / 2, D / 2):
            tube(p, (-W / 2, y, z), (W / 2, y, z))
        for x in (-W / 2, W / 2):
            tube(p, (x, y, -D / 2), (x, y, D / 2))
    for (x0, x1) in zip(POSTS_X[:-1], POSTS_X[1:]):  # face braces, alternating
        tube(p, (x0, 0.4, D / 2), (x1, TIER - 1.4, D / 2), "metal")
        tube(p, (x1, 0.4, -D / 2), (x0, TIER - 1.4, -D / 2), "metal")
    tube(p, (-W / 2, 0.4, -D / 2), (-W / 2, TIER - 1.4, 0), "metal")
    tube(p, (W / 2, 0.4, D / 2), (W / 2, TIER - 1.4, 0), "metal")
    # deck: planks on the walkway outside the frame, with yellow toe boards
    deck_y = TIER - 0.6
    for z in (-D / 2 - 3.2, D / 2 + 3.2):
        for k in range(3):
            p.add(cube, "wood", B(W + 6, 0.6, 1.9, 0, deck_y, z + (k - 1) * 2.05), bevel=0.1)
        p.add(cube, "yellow", B(W + 6, 1.4, 0.4, 0, deck_y + 0.6, z + (3.4 if z > 0 else -3.4)))
        for x in POSTS_X:  # transoms carrying the planks
            tube(p, (x, deck_y - 0.6, z - 3.6), (x, deck_y - 0.6, z + 3.6), "metal")
    # outside standards of the walkway
    for z in (-D / 2 - 6.4, D / 2 + 6.4):
        for x in POSTS_X:
            tube(p, (x, 0, z), (x, TIER, z))
        tube(p, (-W / 2, TIER - 1.2, z), (W / 2, TIER - 1.2, z))
    # a ladder up the left end of the front walkway
    for side in (-1.2, 1.2):
        tube(p, (-W / 2 + 6 + side, 0, D / 2 + 3.2), (-W / 2 + 6 + side, TIER, D / 2 + 3.2), "yellow")
    for k in range(5):
        p.add(cube, "yellow", B(2.6, 0.4, 0.4, -W / 2 + 6, 1.8 + k * 2.6, D / 2 + 3.2))
    # tarps hung on part of the back and side faces
    p.add(cube, ("tarp", "#4d7f9e"), B(W / 3 + 2, TIER - 2, 0.3, W / 3, 0.8, -D / 2 - 6.8), post=seams(0.3, 0.1, 40))
    p.add(cube, ("tarp", "#4d7f9e"), B(0.3, TIER - 2, D / 2, -W / 2 - 0.8, 0.8, -D / 4), post=seams(0.3, 0.1, 40))
    p.build(tier)

    t = Part("scaffold_top_rail")
    for z in (-D / 2 - 6.4, D / 2 + 6.4):
        for x in POSTS_X:
            tube(t, (x, 0, z), (x, 5, z))
        tube(t, (-W / 2, 4.6, z), (W / 2, 4.6, z), "yellow")
        tube(t, (-W / 2, 2.4, z), (W / 2, 2.4, z), "metal_light")
    for x in (-W / 2, W / 2):
        tube(t, (x, 4.6, -D / 2 - 6.4), (x, 4.6, D / 2 + 6.4), "yellow")
    # a hoist arm with a pulley and a bucket on the front-right corner
    tube(t, (W / 2, 0, D / 2 + 6.4), (W / 2, 9, D / 2 + 6.4), "metal")
    tube(t, (W / 2, 9, D / 2 + 6.4), (W / 2 + 7, 9, D / 2 + 6.4), "metal")
    t.add(cyl(1.0, 1.0, 0.8, 10), "dark", at(W / 2 + 7, 8.4, D / 2 + 6.4) @ Rx(math.pi / 2) @ T((0, 0, -0.4)))
    t.add(cube, "dark", B(0.2, 9, 0.2, W / 2 + 7, -0.6, D / 2 + 6.4))
    t.add(cyl(1.6, 1.2, 2.4, 8), "metal", at(W / 2 + 7, -3, D / 2 + 6.4))
    t.build(top)
    return root


def rubble():
    root = new_root("rubble", 0)

    def rock(sub=1):
        return lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)

    for v in range(3):
        rnd = random.Random(31 + v * 7)
        piece = empty(f"rubble_{v}", root, V3(v * 120, 0, 0))
        p = Part(f"rubble_{v}_pile")
        # scorched ground and a low mound of dust and broken stuff
        p.add(cyl(36, 34, 0.5, 14), ("scorch", "#3d3833"), at(0, -0.3, 0) @ S(1, 0.85, 1))
        p.add(rock(2), ("debris", "#7b766e"), at(0, -2, 0) @ S(24, 18, 7) @ T((0, 0, 0.3)))
        for i in range(9):  # broken slabs, tilted, some with rebar sticking out
            s = rnd.uniform(9, 20)
            x, z = rnd.uniform(-26, 26), rnd.uniform(-20, 20)
            mat = rnd.choice(["concrete", "concrete_dark", "concrete", "seam"])
            m = at(x, rnd.uniform(0, 4), z) @ turn(rnd.uniform(0, math.tau)) @ Rx(rnd.uniform(-0.6, 0.6)) @ Ry(rnd.uniform(-0.5, 0.5))
            p.add(cube, mat, m @ B(s, s * 0.22, s * 0.7), bevel=0.5)
            if i % 2 == 0:
                for k in range(3):
                    p.add(cyl(0.25, 0.25, rnd.uniform(4, 9), 4), "rust",
                          m @ at(-s / 2 + 1 + k * 1.6, s * 0.11, rnd.uniform(-s * 0.2, s * 0.2)) @ Ry(-math.pi / 2 + rnd.uniform(-0.6, 0.6)))
        for i in range(16):  # bricks and chunks
            x, z = rnd.uniform(-30, 30), rnd.uniform(-24, 24)
            mat = rnd.choice(["roof_red", "concrete", "concrete_dark", "rust"])
            r = rnd.uniform(1.4, 3.4)
            p.add(rock(1), mat, at(x, 0, z) @ turn(rnd.uniform(0, math.tau)) @ S(r * 1.4, r, r * 0.8) @ T((0, 0, 0.4)))
        # a twisted beam and a broken pipe
        bx, bz = rnd.uniform(-10, 10), rnd.uniform(-8, 8)
        m = at(bx, 2, bz) @ turn(rnd.uniform(0, math.tau))
        p.add(cube, "rust", m @ Rz(0.25) @ B(26, 2.4, 1.6, -6, 0, 0))
        p.add(cube, "rust", m @ T((7, 0, 0)) @ Ry(-0.5) @ B(14, 2.4, 1.6, 7, 0, 0))
        p.add(cyl(2, 2, 16, 10, caps=False), "metal", at(rnd.uniform(-20, 20), 2, rnd.uniform(-16, 16)) @ turn(rnd.uniform(0, 3)) @ Ry(math.pi / 2 - 0.15))
        if v == 1:  # a wall stump still standing
            p.add(cube, "concrete", at(-14, 0, -10) @ turn(0.3) @ B(22, 12, 3), bevel=0.4, post=seams(0.4, 0.2, 20))
            p.add(cube, "concrete", at(-14, 0, -10) @ turn(0.3) @ at(6, 12, 0) @ Rz(0.4) @ B(9, 7, 3), bevel=0.4)
        if v == 2:  # a half-buried container
            p.add(cube, "container_red", at(12, -2, 6) @ turn(-0.5) @ Rz(0.3) @ B(26, 11, 10), bevel=0.3)
        p.build(piece)
    return root


BUILDERS = dict(scaffold=scaffold, rubble=rubble)
report = []
for kind in ([ARG] if ARG else list(BUILDERS)):
    clear_scene()
    root = BUILDERS[kind]()
    # tiers stack in the air, so only the rubble is shaded by the ground
    bake_ao(root, rays=24, max_d=16.0, ground=(kind == "rubble"))
    report.append(export(root, kind))
print("\n".join(report))
