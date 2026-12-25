# Every building except the Main Shelter (art/main_shelter.py), modelled in Blender; writes export/<type>.glb.
# Run with art/run_in_blender.py (it puts lib_blender.py in front); pass a type to build only that one:
#   python3 -I art/run_in_blender.py art/buildings.py                 all twelve
#   python3 -I art/run_in_blender.py art/buildings.py repair_shop     one
#
# Each one ports its code-built model in src/three/models.ts: same footprint (~90 units, front toward +z in
# three.js), height, colours, lights, spinning parts and scan-beam point, plus the detail the code version lacks.
# Positions below are three.js coordinates (x right, y up, z toward the camera); see lib_blender.py.
import math
import random

random.seed(11)



def pad(part, w, d, h=3.0):
    part.add(cube, "concrete_dark", B(w, h, d), bevel=0.6, post=seams(0.8, 0.3, 60))


def container(part, mat, x, y, z, length=28.0, h=12.0, w=11.0, rot=0.0):
    m = at(x, y, z) @ turn(rot)
    part.add(cube, mat, m @ B(length, h, w), bevel=0.3)
    n = int(length / 2.6)
    for i in range(n):  # corrugation
        xx = -length / 2 + 1.6 + i * (length - 3.2) / max(1, n - 1)
        part.add(cube, mat, m @ B(0.9, h - 1.2, w + 0.6, xx, 0.6, 0))
    for zz in (-w / 4, w / 4):  # door bars at the end
        part.add(cube, "metal", m @ B(0.5, h - 1.6, 0.5, length / 2 + 0.3, 0.8, zz))
    part.add(cube, "hazard_dark", m @ B(length + 0.4, 0.8, w + 0.4, 0, h - 0.4, 0))


def barrels(part, x, z, y=0.0, n=3):
    for i in range(n):
        a = i / n * math.tau
        px, pz = x + math.cos(a) * 3.2, z + math.sin(a) * 3.2
        mat = ["rust", "container_blue", "red"][i % 3]
        part.add(cyl(2.3, 2.3, 7, 8), mat, at(px, y, pz))
        part.add(cyl(2.5, 2.5, 0.6, 8), "metal", at(px, y + 2.2, pz))
        part.add(cyl(2.5, 2.5, 0.6, 8), "metal", at(px, y + 5.0, pz))


def railing(part, x0, z0, x1, z1, y, mat="yellow", post_every=6.0, h=4.0):
    length = math.hypot(x1 - x0, z1 - z0)
    n = max(1, int(length / post_every))
    for i in range(n + 1):
        t = i / n
        part.add(cube, mat, B(0.6, h, 0.6, x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t))
    strut(part, mat, (x0, y + h, z0), (x1, y + h, z1), 0.6)
    strut(part, mat, (x0, y + h / 2, z0), (x1, y + h / 2, z1), 0.4)


def gable(part, mat, w, h, d, x, y, z, rot=0.0, overhang=1.5, ridge="metal"):
    """Gable roof along x: w long, d deep, h tall, eaves at three y."""
    m = at(x, y, z) @ turn(rot)
    part.add(prism([(-(d / 2 + overhang), -0.6), ((d / 2 + overhang), -0.6), (0, h)], w + overhang * 2), mat, m,
             post=seams(0.35, 0.15, 30))
    part.add(cube, ridge, m @ B(w + overhang * 2 + 0.4, 1.0, 1.6, 0, h - 0.6, 0))


def windows(part, w, h, d, y0, count, z_face, x0=0.0, mat="glass", frame="white", m=None):
    m = m or Matrix()
    step = w / count
    for i in range(count):
        x = x0 - w / 2 + step * (i + 0.5)
        part.add(cube, frame, m @ B(5.2, 4.6, 0.5, x, y0 - 0.3, z_face))
        part.add(cube, mat, m @ B(4.2, 3.6, 0.7, x, y0 + 0.2, z_face))


# ── Extractor ───────────────────────────────────────────────────────────────
def extractor():
    root = new_root("extractor", 70)
    b = Part("extractor_body")
    b.add(cube, "concrete_dark", B(74, 4, 64), bevel=0.6, post=seams(0.8, 0.3, 60))
    lattice(b, 60, 16, 5, "rust", x=-12, y=4, z=-6, levels=5)
    b.add(cube, "metal", B(16, 6, 16, -12, 64, -6), bevel=0.5)
    b.add(cyl(3.2, 3.2, 2, 12), "metal_light", at(-12, 71, -7) @ Rx(math.pi / 2))
    b.add(cube, "yellow", B(20, 1.2, 20, -12, 36, -6))
    railing(b, -22, 4, -2, 4, 37.2)
    b.add(cube, "metal", B(22, 9, 16, -12, 4, 9), bevel=0.4, post=seams(0.4, 0.2, 20))
    b.add(cube, "hazard_dark", B(10, 7, 0.6, -12, 4, 17.2))
    # ore pile with loose rocks
    b.add(cyl(16, 2, 14, 7), "ore", at(22, 4, 16))
    for i in range(9):
        a = random.random() * math.tau
        r = random.uniform(13, 19)
        b.add(lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0), "ore",
              at(22 + math.cos(a) * r, 4, 16 + math.sin(a) * r) @ S(2.2, 1.8, 1.6) @ T((0, 0, 0.5)))
    # conveyor from the drill floor down to the pile
    strut(b, "hazard_dark", (-2, 22, 4), (18, 13, 10), 6, 1.6)
    strut(b, "metal", (-2, 23.2, 1), (18, 14.2, 7), 0.6)
    strut(b, "metal", (-2, 23.2, 7), (18, 14.2, 13), 0.6)
    for t in (0.25, 0.7):
        x, y, z = -2 + 20 * t, 22 - 9 * t, 4 + 6 * t
        b.add(cube, "metal", B(1.2, y - 4, 1.2, x, 4, z))
    # shed
    b.add(cube, "concrete", B(22, 16, 18, 22, 4, -18), bevel=0.5, post=seams(0.5, 0.2, 20))
    gable(b, "rust", 22, 7, 18, 22, 20, -18)
    b.add(cube, "hazard_dark", B(7, 9, 0.6, 15, 4, -8.8))
    barrels(b, 32, -4, 4)
    # pipe from the shed to the drill house
    b.add(cyl(1.4, 1.4, 22, 8), "metal_light", at(11, 8, -6) @ Ry(-math.pi / 2))
    b.build(root)
    light(root, WARM, cube, B(8, 4, 1, 25, 10, -8.6))
    light(root, RED_LIGHT, cube, B(2, 2, 2, -12, 74, -6))
    # drill string: turns while staffed
    p, kw = spin("drill", root, V3(-12, 6, -6), "y", 6)
    p.add(cyl(3.4, 3.4, 40, 8), "metal", Matrix())
    for zz in (6, 18, 30):
        p.add(cyl(4.6, 4.6, 1.6, 8), "metal_light", T((0, 0, zz)))
    for k in range(10):  # auger flights
        a = k * 0.9
        p.add(cube, "yellow", T((0, 0, 2 + k * 3.6)) @ Rz(a) @ S(10, 1.4, 0.8))
    p.build(**kw)
    return root


# ── Generator: two wind turbines and a power house ──────────────────────────
def turbine(root, b, x, z, h, speed, name):
    b.add(cyl(6, 6, 2, 12), "concrete", at(x, 3, z), bevel=0.3)
    b.add(cyl(3.4, 1.9, h - 3, 12), "white", at(x, 3, z))
    b.add(cube, "white", at(x, h - 2, z - 2) @ B(6.4, 6.4, 13), bevel=1.2)
    b.add(cyl(3.2, 1.2, 4, 10), "white", at(x, h + 1.2, z - 8.5) @ Rx(-math.pi / 2))
    b.add(cube, "red", at(x, h - 2, z - 2) @ B(6.6, 0.8, 9, 0, 5.2, 0))
    p, kw = spin(name, root, V3(x, h + 1, z + 5), "z", speed)
    p.add(cyl(2.6, 0.5, 4.5, 10), "white", Rx(math.pi / 2))  # nose cone, toward +z (three)
    for i in range(3):
        a = i / 3 * math.tau
        p.add(taper_box(3.4, 1.0, 1.0, 0.5, 30), "white", Ry(a) @ T((0, 0, 1.6)) @ Rz(0.15))
        p.add(cube, "red", Ry(a) @ T((0, 0, 28)) @ S(1.2, 0.6, 3))
    p.build(**kw)


def generator():
    root = new_root("generator", 92)
    b = Part("generator_body")
    pad(b, 66, 56)
    turbine(root, b, -20, -12, 78, 2.4, "rotor_a")
    turbine(root, b, 20, -20, 66, 2.7, "rotor_b")
    b.add(cube, "metal", B(26, 14, 16, 14, 3, 16), bevel=0.5, post=seams(0.4, 0.2, 20))
    b.add(cube, "metal_light", B(27, 1.2, 17, 14, 17, 16), bevel=0.3)
    for k in range(3):
        b.add(cyl(2, 2, 2.4, 8), "metal_light", at(8 + k * 6, 18, 14))
    b.add(cube, "hazard_dark", B(8, 10, 0.6, 22, 3, 24.3))
    for x in (-8, 2):
        b.add(cyl(3.2, 2.8, 18, 10), "dark", at(x, 3, 18))
        b.add(cyl(3.6, 3.6, 1.4, 10), "metal_light", at(x, 19.5, 18))
    container(b, "container_blue", -22, 3, 18, length=18, h=8, w=8)
    # transformer with insulators
    b.add(cube, "concrete", B(10, 1.5, 8, 4, 3, -2))
    b.add(cube, "metal", B(8, 8, 6, 4, 4.5, -2), bevel=0.4)
    for k in range(3):
        b.add(cyl(0.7, 0.5, 4, 6), "white", at(1.5 + k * 2.5, 12.5, -2))
    # cable trays from the towers
    strut(b, "hazard_dark", (-20, 6, -12), (8, 6, 10), 1.2, 0.6)
    strut(b, "hazard_dark", (20, 6, -20), (16, 6, 8), 1.2, 0.6)
    b.build(root)
    light(root, CYAN, cube, B(20, 3, 1, 14, 10, 24.2))
    light(root, RED_LIGHT, cube, B(1.6, 1.6, 1.6, -20, 84.6, -14))
    light(root, RED_LIGHT, cube, B(1.6, 1.6, 1.6, 20, 72.6, -22))
    return root


# ── Warehouse ───────────────────────────────────────────────────────────────
def warehouse():
    root = new_root("warehouse", 36)
    b = Part("warehouse_body")
    b.add(cube, "concrete_dark", B(84, 1.6, 68), bevel=0.4)
    for (w, d, x, z) in ((80, 4, 0, 32), (80, 4, 0, -32), (4, 64, -40, 0)):
        b.add(cube, "concrete_dark", B(w, 8, d, x, 0, z), bevel=0.5, post=seams(0.4, 0.2, 20))
    for x in (-36, -20, -4, 12, 28):  # wall posts
        b.add(cube, "concrete", B(5, 9.5, 5, x, 0, 32), bevel=0.4)
    b.add(cube, "concrete", B(62, 24, 38, -4, 0, -6), bevel=0.6, post=seams(0.5, 0.2, 30))
    for x in range(-33, 28, 10):  # pilasters
        b.add(cube, "concrete_dark", B(2.4, 24, 1.4, x, 0, 13.4))
    gable(b, "roof_blue", 62, 12, 38, -4, 24, -6)
    # roll-up door with slats and hazard frame
    b.add(cube, "dark", B(18, 16, 2, -4, 0, 13.2))
    for k in range(7):
        b.add(cube, "metal", B(17, 0.6, 0.6, -4, 1.5 + k * 2.1, 14.4))
    b.add(cube, "yellow", B(1.2, 17, 1, -13.6, 0, 14.2))
    b.add(cube, "yellow", B(1.2, 17, 1, 5.6, 0, 14.2))
    b.add(cube, "concrete_dark", B(20, 1.4, 3, -4, 16, 14))
    container(b, "container_red", 20, 1.6, 24, rot=0.1)
    container(b, "container_blue", 26, 1.6, -26)
    for k, (x, z, y) in enumerate(((-30, 22, 1.6), (-24, 22, 1.6), (-27, 22, 9.6))):
        b.add(cube, "wood", B(7.5, 8, 7.5, x, y, z), bevel=0.4)
        b.add(cube, "wood_dark", B(7.8, 1, 7.8, x, y + 3.5, z))
    # forklift
    fm = at(4, 1.6, 26) @ turn(-0.4)
    b.add(cube, "yellow", fm @ B(6, 4, 9), bevel=0.4)
    b.add(cube, "dark", fm @ B(5, 4, 5, 0, 4, -1.5))
    b.add(cube, "metal", fm @ B(5, 9, 0.8, 0, 0, 5))
    b.add(cube, "metal", fm @ B(4, 0.6, 5, 0, 0.6, 8))
    b.build(root)
    light(root, WARM, cube, B(6, 3, 1, 18, 17, 13.4))
    light(root, WARM, cube, B(4, 2, 1, -24, 17, 13.4))
    return root


# ── Engineering: sawtooth workshop and a tower crane ────────────────────────
def engineering():
    root = new_root("engineering", 84)
    b = Part("engineering_body")
    pad(b, 72, 60)
    b.add(cube, "white", B(46, 20, 32, -10, 3, 6), bevel=0.5, post=seams(0.5, 0.2, 30))
    for i in range(3):
        x = -26 + i * 15
        m = at(x, 23, 6) @ turn(math.pi / 2)
        # sawtooth: steep glazed face to the west, slope to the east
        b.add(prism([(-7.5, 0), (7.5, 0), (-7.5, 8)], 32), "roof_red", m, post=seams(0.35, 0.15, 30))
        b.add(cube, "glass", B(0.6, 6.6, 30, x - 7.7, 23.6, 6))
    # roller door and windows
    b.add(cube, "dark", B(14, 13, 1.2, 2, 3, 22.4))
    for k in range(6):
        b.add(cube, "metal", B(13.4, 0.5, 0.5, 2, 4.2 + k * 2, 23.2))
    b.add(cube, "concrete_dark", B(18, 1.4, 3, 2, 16, 22.5))
    windows(b, 18, 0, 0, 9, 3, 22.2, x0=-22)
    # crane
    lattice(b, 74, 5, 4, "yellow", x=24, y=3, z=-16, levels=8, leg=1.6, brace=0.6)
    b.add(cube, "concrete", B(14, 3, 14, 24, 3, -16), bevel=0.5)
    # lumber and workbench
    for k in range(5):
        b.add(cube, "wood", B(14, 1.1, 2.2, -26, 3 + (k // 2) * 1.2, -22 + (k % 2) * 2.4 + k * 0.6))
    b.add(cube, "wood_dark", B(10, 4, 4, -22, 3, 28))
    for x in (-27, -17):
        b.add(cyl(1.2, 1.2, 6, 8), "red", at(x, 3, 28))
    b.build(root)
    light(root, CYAN, cube, B(34, 4, 1, -10, 14, 22.4))
    # crane jib: turns slowly while staffed
    p, kw = spin("jib", root, V3(24, 77, -16), "y", 0.25)
    p.add(cube, "yellow", B(70, 4, 4, 18, 0, 0))
    for k in range(9):  # truss on top of the boom
        x0 = -12 + k * 7
        strut(p, "yellow", (x0, 4, 0), (x0 + 3.5, 7, 0), 0.7)
        strut(p, "yellow", (x0 + 3.5, 7, 0), (x0 + 7, 4, 0), 0.7)
    strut(p, "yellow", (-12, 7, 0), (52, 7, 0), 0.7)
    strut(p, "metal", (0, 16, 0), (52, 7, 0), 0.5)
    strut(p, "metal", (0, 16, 0), (-14, 6, 0), 0.5)
    p.add(cube, "yellow", B(2.4, 12, 2.4, 0, 4, 0))
    p.add(cube, "concrete_dark", B(10, 8, 8, -14, -2, 0), bevel=0.4)
    p.add(cube, "white", B(8, 7, 7, 0, 2, 4), bevel=0.5)
    p.add(cube, "glass", B(6, 3.6, 0.6, 0, 4.6, 7.7))
    p.add(cube, "dark", B(1, 34, 1, 46, -34, 0))
    p.add(cube, "container_blue", B(6, 5, 6, 46, -40, 0), bevel=0.3)
    p.build(**kw)
    return root


# ── Defense tower ───────────────────────────────────────────────────────────
def defense():
    root = new_root("defense", 70)
    b = Part("defense_body")
    b.add(cube, "concrete_dark", B(84, 1.6, 30, 0, 0, 2), bevel=0.4)
    for side in (-1, 1):
        b.add(cube, "concrete", B(34, 22, 10, side * 30, 0, 4), bevel=0.6, post=seams(0.5, 0.2, 30))
        for k in range(3):
            b.add(cube, "concrete", B(6, 5, 10, side * (18 + k * 11), 22, 4), bevel=0.4)
        b.add(cube, "concrete_dark", B(30, 1.2, 1.6, side * 30, 12, 9.4))
        for k in range(4):  # sandbags along the wall foot
            b.add(cube, "tent", B(5, 2.2, 3.6, side * (18 + k * 7), 1.6, 11), bevel=0.6)
    b.add(cube, "concrete", B(24, 52, 24), bevel=0.8, post=seams(0.5, 0.2, 40))
    for x in (-13, 13):  # corner buttresses
        for z in (-13, 13):
            b.add(taper_box(5, 5, 2.4, 2.4, 20), "concrete_dark", at(x, 0, z))
    for y in (18, 32):  # arrow slits
        b.add(cube, "hazard_dark", B(2, 6, 0.8, 0, y, 12.2))
    b.add(cube, "hazard_dark", B(8, 11, 1, 0, 0, 12.3))
    b.add(cube, "yellow", B(9.6, 1, 1.2, 0, 11, 12.4))
    b.add(cube, "red", B(26, 3, 26, 0, 46, 0), bevel=0.3)
    b.add(cube, "concrete_dark", B(30, 14, 30, 0, 49, 0), bevel=0.8)
    b.add(cube, "dark", B(34, 3, 34, 0, 63, 0), bevel=0.4)
    for x in (-5, 5):  # guns
        b.add(cyl(1.3, 1.1, 14, 8), "metal", at(x, 58, 14) @ Rx(-math.pi / 2))
        b.add(cyl(1.8, 1.8, 2, 8), "dark", at(x, 58, 26.5) @ Rx(-math.pi / 2))
    b.add(cyl(0.6, 0.4, 14, 6), "metal_light", at(-12, 66, -12))
    b.build(root)
    light(root, CYAN, cube, B(31, 5, 31, 0, 53, 0))
    light(root, RED_LIGHT, cube, B(3, 4, 3, 0, 66, 0))
    for side in (-1, 1):
        light(root, WARM, cube, B(2.4, 1.6, 1.6, side * 42, 22, 8.6))
    return root


# ── Detection: lattice tower with a turning dish ────────────────────────────
def detection():
    root = new_root("detection", 100)
    b = Part("detection_body")
    pad(b, 56, 56)
    for (x0, z0, x1, z1) in ((-27, 27, 27, 27), (-27, -27, 27, -27), (-27, -27, -27, 27), (27, -27, 27, 10)):
        railing(b, x0, z0, x1, z1, 3, mat="metal_light", post_every=9, h=5)
    lattice(b, 66, 15, 6, "metal", y=3, levels=6, leg=2.0, brace=0.7)
    b.add(cube, "dark", B(18, 4, 18, 0, 69, 0), bevel=0.4)
    railing(b, -9, 9, 9, 9, 73, mat="yellow", post_every=6, h=3)
    railing(b, -9, -9, 9, -9, 73, mat="yellow", post_every=6, h=3)
    b.add(cube, "white", B(18, 12, 14, 22, 3, 18), bevel=0.5, post=seams(0.4, 0.2, 20))
    b.add(cube, "hazard_dark", B(5, 8, 0.6, 16, 3, 25.2))
    b.add(cube, "metal", B(6, 4, 5, 26, 15, 16), bevel=0.3)
    strut(b, "hazard_dark", (16, 9, 12), (2, 9, 2), 1.0, 0.6)
    b.build(root)
    light(root, RED_LIGHT, cube, B(3, 3, 3, 0, 70, 9))
    light(root, CYAN, cube, B(10, 3, 1, 22, 9, 25.2))
    # the head turns; the scan beam starts at its feed horn
    p, kw = spin("radar_head", root, V3(0, 74, 0), "y", 0.6)
    p.add(cyl(6, 5, 4, 12), "metal", Matrix())

    def dish(bm):
        sphere_cap(18, frac=0.25, useg=16, vseg=12)(bm)
        bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.8)
    p.add(dish, "white", T(V3(0, 10, 6)) @ Rx(-2.07))
    p.add(cyl(1.2, 1.2, 14, 6), "metal", T(V3(0, 4, 6)))
    for x in (-8, 8):
        strut(p, "metal", (x, 6, 1), (0, 14, 14), 0.6)
    p.add(cube, "metal_light", B(2.4, 2.4, 3, 0, 13, 14))
    p.add(cube, "concrete_dark", B(6, 5, 6, 0, 2, -6), bevel=0.3)
    head = p.build(**kw)
    beam("beam_from", head, V3(0, 14, 14))
    return root


# ── Housing: three cottages and a tent ──────────────────────────────────────
# ── Charging bay: an open canopy over four robot stalls, charging posts and battery racks ────────────
def charging_bay():
    root = new_root("charging_bay", 24)
    b = Part("charging_bay_body")
    b.add(cube, "concrete_dark", B(84, 1.4, 72), bevel=0.3, post=seams(0.8, 0.3, 60))
    b.add(cube, "asphalt", B(64, 0.3, 30, -6, 1.4, -6))
    for k in range(5):                                      # stall lines
        b.add(cube, "yellow", B(0.8, 0.3, 24, -38 + k * 16, 1.6, -6))
    leds = []
    for k in range(4):                                      # a charging post per stall, cable down to a floor plate
        x = -30 + k * 16
        b.add(cube, "white", B(4, 11, 3, x, 1.4, -21), bevel=0.4)
        b.add(cube, "dark", B(3, 4, 0.4, x, 6, -19.4))
        b.add(cube, "hazard_dark", B(5, 0.4, 5, x, 1.6, -12))
        b.add(cyl(0.45, 0.45, 9, 6), "dark", at(x + 1.6, 2, -19) @ Rx(-1.2))
        leds.append(B(2.4, 1.2, 0.4, x, 10, -19.4))
    for x in (-40, 28):                                     # canopy posts
        for z in (-24, 10):
            b.add(cube, "metal", B(2, 19, 2, x, 1.4, z))
    b.add(cube, "metal_light", B(74, 1.6, 40, -6, 20.4, -7), bevel=0.3)      # canopy
    b.add(cube, "container_blue", B(72, 0.6, 38, -6, 22, -7))                # solar skin on top
    for k in range(9):
        b.add(cube, "metal", B(0.4, 0.3, 38, -38 + k * 8, 22.6, -7))
    # battery racks along the front: blue cells with charge lights
    for x in (-24, 2):
        b.add(cube, "metal", B(22, 1, 8, x, 1.4, 24))
        for r in range(2):
            for k in range(5):
                b.add(cube, "container_blue", B(3.4, 5, 6, x - 8 + k * 4, 2.4 + r * 5.4, 24), bevel=0.3)
                b.add(cube, "yellow", B(3.6, 0.6, 6.2, x - 8 + k * 4, 5.8 + r * 5.4, 24))
        b.add(cube, "metal", B(22, 1, 8, x, 13.2, 24))
        for xx in (x - 11, x + 11):
            b.add(cube, "metal", B(1, 13, 8, xx, 1.4, 24))
    # transformer box and cable tray
    b.add(cube, "concrete", B(12, 10, 10, 34, 1.4, 22), bevel=0.4)
    b.add(cube, "hazard_dark", B(5, 6, 0.6, 34, 3, 27.2))
    b.add(cube, "metal", B(1.6, 1.6, 30, 34, 1.4, 2))
    b.build(root)
    for m in leds:
        light(root, "#7cf29b", cube, m)
    for x in (-24, 2):
        for r in range(2):
            light(root, "#7cf29b", cube, B(20, 0.8, 0.4, x, 4 + r * 5.4, 27.3))
    light(root, WARM, cube, B(60, 0.6, 2, -6, 19.8, -7))
    return root


# ── Repair facility: workshop hall, an open bay with a gantry crane over a robot lift ────────────────
def repair_shop():
    root = new_root("repair_shop", 30)
    b = Part("repair_shop_body")
    pad(b, 84, 70)
    b.add(cube, "concrete", B(46, 24, 36, -16, 3, -10), bevel=0.5, post=seams(0.5, 0.2, 30))
    gable(b, "roof_blue", 46, 6, 36, -16, 27, -10)
    b.add(cube, "dark", B(20, 16, 0.8, -16, 3, 8.2))                          # roll-up door, half open
    for k in range(6):
        b.add(cube, "metal", B(20.4, 0.5, 1, -16, 12 + k * 1.4, 8.6))
    b.add(cube, "hazard_dark", B(22, 1.2, 1, -16, 19, 8.6))
    windows(b, 30, 0, 0, 22, 3, 8.2, x0=-16, mat="glass")
    # open repair bay: lift platform, gantry, hanging hook, a robot shape on the lift
    b.add(cube, "concrete_dark", B(30, 1.2, 30, 22, 3, 0))
    b.add(cube, "hazard_dark", B(14, 1.4, 14, 22, 4.2, 0))
    for (x, z) in ((10, -12), (34, -12), (10, 12), (34, 12)):
        b.add(cube, "yellow", B(1.8, 24, 1.8, x, 4.2, z))
    for z in (-12, 12):
        b.add(cube, "yellow", B(26, 2, 2, 22, 28, z))
    b.add(cube, "yellow", B(2.4, 2.4, 26, 22, 27.8, 0))
    b.add(cube, "dark", B(4, 3, 4, 22, 25, 0))
    b.add(cyl(0.2, 0.2, 9, 6), "metal", at(22, 16, 0))
    b.add(cube, "metal_light", B(8, 7, 5, 22, 5.6, 0), bevel=0.6)             # robot on the lift: chassis
    b.add(cube, "metal_light", B(5, 4, 4, 22, 13, 0), bevel=0.6)              # head
    b.add(cube, "dark", B(4, 1.2, 0.4, 22, 14.4, -2.1))
    # tool racks, spare parts, a work bench
    for k in range(4):
        b.add(cube, "container_red", B(4, 8, 3, -34 + k * 5, 3, 20), bevel=0.3)
    b.add(cube, "wood", B(16, 1, 6, 2, 8, 24))
    for x in (-5, 9):
        b.add(cube, "metal", B(1, 5, 5, x, 3, 24))
    barrels(b, 36, 26)
    b.add(cube, "metal_light", B(6, 3, 5, -28, 30, -16), bevel=0.4)          # roof unit
    b.build(root)
    light(root, WARM, cube, B(28, 3, 1, -16, 22, 8.2))
    light(root, "#ffffff", cube, B(10, 0.6, 4, 22, 26.6, 0))
    p, kw = spin("beacon", root, V3(-16, 34, -10), "y", 3.5)
    p.add(cyl(1.2, 1.2, 1.6, 8), "metal", Matrix())
    beacon = p.build(**kw)
    light(beacon, "#ffb347", cube, B(6, 1.6, 1.6, 1.4, 0.6, 0))
    return root


# ── Drone landing area: raised pad with a landing ring, control cabin, cargo, windsock ───────────────
def drone_pad():
    root = new_root("drone_pad", 26)
    b = Part("drone_pad_body")
    b.add(cube, "concrete_dark", B(88, 1.2, 80), bevel=0.3, post=seams(0.8, 0.3, 60))
    b.add(cyl(30, 31, 3, 24), "concrete", at(0, 1.2, 6))                         # the pad (the drone lands at z=+6)
    b.add(cyl(27, 27, 0.3, 24), "asphalt", at(0, 4.2, 6))
    b.add(torus(22, 0.9, 32, 4), "yellow", at(0, 4.6, 6) @ S(1, 1, 0.3))
    for (w, d) in ((16, 3), (3, 16)):                                             # cross marking
        b.add(cube, "white", B(w, 0.3, d, 0, 4.5, 6))
    for k in range(8):                                                            # ramp/steps around the pad
        a = k / 8 * math.tau
        b.add(cube, "concrete_dark", at(math.cos(a) * 31, 1.2, 6 + math.sin(a) * 31) @ turn(-a) @ B(3, 1.6, 8))
    # control cabin with a radar dish on the roof
    b.add(cube, "white", B(18, 12, 14, -30, 1.2, -28), bevel=0.4, post=seams(0.4, 0.15, 20))
    b.add(cube, "concrete_dark", B(20, 1.6, 16, -30, 13.2, -28), bevel=0.3)
    b.add(cube, "glass", B(14, 4, 0.5, -30, 7, -20.8))
    b.add(cube, "metal", B(1.6, 6, 1.6, -30, 14.8, -28))
    # cargo: stacked crates and battery boxes by the pad
    for (x, z, h) in ((30, -30, 0), (37, -30, 0), (30, -23, 0), (33.5, -27, 7)):
        b.add(cube, "wood", B(6.6, 6.6, 6.6, x, 1.2 + h, z), bevel=0.3)
    for k in range(3):
        b.add(cube, "container_blue", B(4, 3, 6, 38, 1.2 + k * 3.1, -18), bevel=0.3)
    b.add(cube, "yellow", B(8, 3, 5, 26, 1.2, 34), bevel=0.4)                     # tug
    # windsock
    b.add(cyl(0.5, 0.4, 16, 6), "metal_light", at(-38, 1.2, 30))
    b.add(cyl(1.6, 0.8, 7, 8), "red", at(-38, 15.4, 30) @ Ry(math.pi / 2))
    b.build(root)
    for k in range(12):                                                           # landing lights round the ring
        a = k / 12 * math.tau
        light(root, "#7cf29b" if k % 3 else "#ffffff", cube, B(1.6, 1, 1.6, math.cos(a) * 28.5, 4.2, 6 + math.sin(a) * 28.5))
    light(root, CYAN, cube, B(12, 3, 0.6, -30, 7.5, -20.5))
    p, kw = spin("radar", root, V3(-30, 21, -28), "y", 1.2)
    p.add(cyl(1, 1, 1.4, 8), "metal", Matrix())

    def small_dish(bm):                                                           # solid, so it shows from behind too
        sphere_cap(5, 0.25, 12, 6)(bm)
        bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.3)
    p.add(small_dish, "white", T(V3(0, 1.4, 0)) @ Rx(math.pi / 2.6))
    p.build(**kw)
    return root


# ── Robot factory: assembly hall with sawtooth roof, stack, conveyor and finished robots outside ─────
def robot_factory():
    root = new_root("robot_factory", 34)
    b = Part("robot_factory_body")
    pad(b, 86, 72)
    b.add(cube, "concrete", B(56, 18, 40, -8, 3, -8), bevel=0.5, post=seams(0.5, 0.2, 30))
    for k in range(4):                                                            # sawtooth roof with glazing
        x = -32 + k * 14
        b.add(prism([(-7, 0), (7, 0), (7, 7)], 40), "metal", at(x + 7, 21, -8) @ turn(math.pi / 2))
        b.add(cube, "glass", B(0.4, 6, 40, x + 14, 21, -8))
    b.add(cyl(3.2, 2.6, 34, 10), "concrete_dark", at(26, 3, -22))                # stack
    b.add(cyl(3.4, 3.4, 1.4, 10), "red", at(26, 30, -22))
    b.add(cube, "dark", B(18, 12, 0.8, -8, 3, 12.2))                              # loading door
    b.add(cube, "hazard_dark", B(20, 1.2, 1, -8, 15, 12.6))
    # conveyor out of the door, with robots waiting at its end
    b.add(cube, "metal", B(8, 3, 22, -8, 3, 23))
    b.add(cube, "dark", B(7, 0.6, 22, -8, 6, 23))
    for z in (16, 22, 28):
        b.add(cube, "metal_light", B(4, 3, 3, -8, 6.6, z), bevel=0.3)
    for k, x in enumerate((8, 15, 22)):
        b.add(cube, "metal_light", B(5, 6, 4, x, 3, 26), bevel=0.5)               # chassis
        b.add(cube, "yellow" if k % 2 else "white", B(4, 3.2, 3.4, x, 9.2, 26), bevel=0.5)  # head
        b.add(cube, "dark", B(3, 0.9, 0.4, x, 10.6, 27.8))
    # robot arm on the roof edge and a parts yard
    b.add(cube, "yellow", B(3, 4, 3, 30, 3, 8))
    b.add(cube, "yellow", at(30, 7, 8) @ Rz(0.5) @ B(2, 14, 2))
    for k in range(3):
        b.add(cube, "container_red" if k != 1 else "container_blue", B(10, 5, 5, 32, 3 + k * 5.2, -2), bevel=0.3)
    b.build(root)
    light(root, WARM, cube, B(36, 3, 0.6, -8, 10, 12.4))
    for x in (8, 15, 22):
        light(root, CYAN, cube, B(2.6, 0.6, 0.4, x, 10.7, 28))
    light(root, RED_LIGHT, cube, B(2, 1, 2, 26, 37, -22))
    return root


# ── Truck depot: a two-bay garage under solar panels, a parking apron and a mast that receives the signals ─
def truck_depot():
    root = new_root("truck_depot", 27)
    b = Part("truck_depot_body")
    pad(b, 88, 74)
    b.add(cube, "concrete", B(58, 19, 30, -12, 3, -18), bevel=0.5, post=seams(0.5, 0.2, 30))
    b.add(cube, "metal", B(61, 1.6, 33, -12, 22, -18), bevel=0.3)                # flat roof
    for x in (-27, 3):                                                           # two bays, doors rolled up
        b.add(cube, "dark", B(22, 14, 0.8, x, 3, -2.8))
        for k in range(3):
            b.add(cube, "metal_light", B(22.4, 0.9, 1.2, x, 13 + k * 1.4, -2.6))
        b.add(cube, "yellow", B(24.4, 1.2, 1.4, x, 17.2, -2.6))
        for xx in (x - 11.8, x + 11.8):
            b.add(cube, "yellow", B(1.2, 14.2, 1.4, xx, 3, -2.6))
        b.add(cube, "asphalt", B(21, 0.3, 34, x, 3, 16))                         # parking lane, with its edge lines
        for xx in (x - 10.8, x + 10.8):
            b.add(cube, "white", B(0.8, 0.4, 34, xx, 3, 16))
    for x in (-31, -12, 7):                                                      # solar panels on the roof, facing front
        solar(b, 17, 24, at(x, 27, -18) @ Rx(0.22), cols=3, rows=4)
        for z in (-27, -9):
            b.add(cube, "metal", B(1, 5.6 if z < -18 else 2, 1, x, 23.6, z))
    # radio mast for the emergency signals
    b.add(cube, "concrete_dark", B(12, 2, 12, 32, 3, -24), bevel=0.3)
    lattice(b, 32, 4.4, 1.6, "red", 32, 5, -24, levels=4, leg=1.0, brace=0.5)
    b.add(cube, "metal", B(4, 1, 4, 32, 37, -24))
    # service corner: work bench, tyres, a tow hook on a small crane
    for k in range(3):
        b.add(torus(3.4, 1.3, 12, 5), "dark", at(36, 4.2 + k * 2.3, 6))
    b.add(cube, "container_red", B(9, 6, 6, 34, 3, -8), bevel=0.4)
    b.add(cube, "yellow", B(2.4, 16, 2.4, 34, 3, 26))
    b.add(cube, "yellow", B(14, 1.8, 1.8, 28, 18, 26))
    b.add(cyl(0.3, 0.3, 6, 6), "metal", at(22, 12, 26))
    b.add(cube, "dark", B(2, 2, 1.4, 22, 10.4, 26))
    b.build(root)
    for x in (-27, 3):
        light(root, WARM, cube, B(18, 1, 0.6, x, 18.8, -2.4))
    light(root, RED_LIGHT, cube, B(2, 1.6, 2, 32, 40.4, -24))
    p, kw = spin("antenna", root, V3(32, 38, -24), "y", 1.4)
    p.add(cyl(0.7, 0.7, 2.4, 8), "metal", Matrix())
    p.add(cube, "white", B(12, 2.6, 1, 0, 0.4, 1))
    p.build(**kw)
    return root


# ── Sewer: pump house, pipes, culvert ───────────────────────────────────────
def sewer():
    root = new_root("sewer", 28)
    b = Part("sewer_body")
    b.add(cube, "concrete_dark", B(80, 2, 60), bevel=0.5, post=seams(0.8, 0.3, 60))
    b.add(cube, "concrete", B(30, 18, 22, -18, 2, -12), bevel=0.5, post=seams(0.5, 0.2, 25))
    gable(b, "metal", 30, 7, 22, -18, 20, -12)
    b.add(cube, "hazard_dark", B(7, 10, 0.6, -26, 2, -0.7))
    for k in range(6):  # ladder up the side
        b.add(cube, "metal_light", B(3, 0.4, 0.4, -3.2, 4 + k * 2.6, -4))
    b.add(cube, "metal_light", B(0.4, 16, 0.4, -4.8, 2, -4))
    b.add(cube, "metal_light", B(0.4, 16, 0.4, -1.6, 2, -4))
    for z in (-14, 2):
        b.add(cyl(5, 5, 44, 12), "rust", at(-8, 8, z) @ Ry(math.pi / 2))
        for k in range(5):
            b.add(cyl(6, 6, 1.4, 12), "metal", at(-6 + k * 10, 8, z) @ Ry(math.pi / 2))
        b.add(cyl(6.5, 6.5, 3, 12), "metal", at(36, 8, z) @ Ry(math.pi / 2))
        for x in (2, 22):  # saddles
            b.add(cube, "concrete_dark", B(4, 4, 8, x, 2, z), bevel=0.3)
        b.add(torus(2.4, 0.4, 10, 4), "red", at(12, 14.2, z))
        b.add(cyl(0.4, 0.4, 1.4, 6), "metal", at(12, 13, z))
    b.add(cube, "concrete", B(8, 14, 26, 40, 0, -6), bevel=0.5)
    b.add(cube, "dark", B(36, 1, 10, 0, 2, 22))
    for x in range(-16, 17, 4):
        b.add(cube, "metal", B(1, 1.4, 10, x, 2.2, 22))
    b.add(cube, "concrete", B(38, 1.6, 12, 0, 1.2, 22))
    for x in (-30, 30):
        b.add(cyl(5.6, 5.6, 0.8, 12), "concrete", at(x, 2, 24))
        b.add(cyl(5, 5, 1.1, 12), "metal", at(x, 2, 24))
    # roof fan shroud
    b.add(cyl(8.5, 8.5, 2, 16), "metal_light", at(-18, 25.6, -12))
    b.build(root)
    light(root, CYAN, cube, B(10, 4, 1, -18, 10, -0.8))
    p, kw = spin("fan", root, V3(-18, 27, -12), "y", 3)
    p.add(cyl(1.6, 1.6, 1.4, 8), "dark", Matrix())
    for k in range(4):
        p.add(cube, "metal", Rz(k * math.pi / 2) @ T((3.8, 0, 0.6)) @ Rx(0.35) @ S(7, 2.4, 0.4))
    p.build(**kw)
    return root


BUILDERS = dict(extractor=extractor, generator=generator, warehouse=warehouse, engineering=engineering,
                defense=defense, detection=detection, charging_bay=charging_bay, repair_shop=repair_shop,
                drone_pad=drone_pad, sewer=sewer, robot_factory=robot_factory, truck_depot=truck_depot)

report = []
for type_ in ([ARG] if ARG else list(BUILDERS)):
    clear_scene()
    root = BUILDERS[type_]()
    bake_ao(root, rays=24)
    report.append(export(root, type_))
print("\n".join(report))
