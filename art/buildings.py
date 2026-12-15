# Every building except the Main Shelter (art/main_shelter.py), modelled in Blender; writes export/<type>.glb.
# Run with art/run_in_blender.py (it puts lib_blender.py in front); pass a type to build only that one:
#   python3 -I art/run_in_blender.py art/buildings.py            all ten
#   python3 -I art/run_in_blender.py art/buildings.py clinic     one
#
# Each one ports its code-built model in src/three/models.ts: same footprint (~90 units, front toward +z in
# three.js), height, colours, lights, spinning parts and scan-beam point, plus the detail the code version lacks.
# Positions below are three.js coordinates (x right, y up, z toward the camera); see lib_blender.py.
import math
import random

random.seed(11)


def strut(part, mat, p0, p1, w, h=None, bevel=0.0):
    """A beam between two three.js points."""
    a, b = V3(*p0), V3(*p1)
    d = b - a
    m = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    m.translation = a
    part.add(cube, mat, m @ S(w, h or w, d.length) @ T((0, 0, 0.5)), bevel=bevel)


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
    empty("beam_from", head, V3(0, 14, 14), role="beam")
    return root


# ── Housing: three cottages and a tent ──────────────────────────────────────
def housing():
    root = new_root("housing", 26)
    b = Part("housing_body")
    b.add(cube, "concrete_dark", B(84, 1.2, 74), bevel=0.3)
    houses = ((-18, -14, 30, 16, 20, "roof_blue", 0.0), (20, -18, 24, 14, 18, "roof_red", 0.2),
              (-4, 20, 26, 12, 16, "roof_blue", -0.15))
    lights = []
    for (x, z, w, h, d, roof, ry) in houses:
        m = at(x, 1.2, z) @ turn(ry)
        b.add(cube, "concrete_dark", m @ B(w + 1, 1.6, d + 1), bevel=0.3)
        b.add(cube, "white", m @ B(w, h, d, 0, 1.6, 0), bevel=0.4, post=seams(0.4, 0.15, 25))
        b.add(cube, "concrete", m @ B(3, 6, 3, w / 3, h + 6, -d / 5), bevel=0.3)        # chimney
        b.add(cube, "wood_dark", m @ B(4.6, 8, 0.8, w / 5, 1.6, d / 2 + 0.3))            # door
        b.add(cube, "concrete", m @ B(7, 0.8, 4, w / 5, 1.6, d / 2 + 2))                  # step
        b.add(cube, "white", m @ B(7.4, 4.8, 0.5, -w / 4, h * 0.45 + 1.0, d / 2 + 0.2))  # window frame
        for s in (-1, 1):
            b.add(cube, "wood", m @ B(1.6, 4.6, 0.6, -w / 4 + s * 4.4, h * 0.45 + 1.0, d / 2 + 0.3))
        lights.append(m @ B(6, 4, 1, -w / 4, h * 0.45 + 1.2, d / 2 + 0.4))
    b.build(root)
    roofs = Part("housing_roofs")  # roofs and yard
    for (x, z, w, h, d, roof, ry) in houses:
        m = at(x, 1.2, z) @ turn(ry)
        roofs.add(prism([(-(d / 2 + 1.6), -0.6), ((d / 2 + 1.6), -0.6), (0, 9)], w + 3.2), roof, m @ at(0, h + 1.6, 0),
                  post=seams(0.35, 0.15, 30))
        roofs.add(cube, "metal", m @ B(w + 3.6, 1.0, 1.6, 0, h + 1.6 + 8.4, 0))
    # tent, fence, water tank
    tm = at(28, 1.2, 18) @ turn(math.pi / 4)
    roofs.add(cyl(12, 0.6, 12, 4), "tent", tm)
    roofs.add(cube, "hazard_dark", at(28, 1.2, 18) @ B(4, 6, 0.6, 0, 0, 8.6))
    for k in range(7):
        x = -40 + k * 6
        roofs.add(cube, "wood", B(1, 5, 1, x, 1.2, 35))
    roofs.add(cube, "wood", B(38, 0.8, 0.6, -22, 4.4, 35))
    roofs.add(cube, "wood", B(38, 0.8, 0.6, -22, 2.4, 35))
    for x in (34, 40):
        for z in (-32, -26):
            roofs.add(cube, "metal", B(1, 10, 1, x, 1.2, z))
    roofs.add(cyl(5, 5, 7, 12), "container_blue", at(37, 11, -29))
    roofs.add(cube, "green", B(10, 2, 4, 6, 1.2, 33))
    roofs.build(root)
    for lm in lights:
        light(root, WARM, cube, lm)
    return root


# ── Clinic ──────────────────────────────────────────────────────────────────
def clinic():
    root = new_root("clinic", 30)
    b = Part("clinic_body")
    pad(b, 70, 60)
    b.add(cube, "white", B(52, 22, 34, -6, 3, -6), bevel=0.5, post=seams(0.5, 0.2, 30))
    b.add(cube, "concrete", B(54, 3, 36, -6, 25, -6), bevel=0.4)
    b.add(cube, "red", B(26, 1, 6, -6, 28, -6))
    b.add(cube, "red", B(6, 1, 26, -6, 28, -6))
    b.add(cube, "concrete", B(16, 14, 4, -6, 3, 12), bevel=0.4)
    b.add(cube, "concrete_dark", B(22, 1.6, 10, -6, 17, 14), bevel=0.3)
    for x in (-15, 3):
        b.add(cube, "metal_light", B(1, 14, 1, x, 3, 18.5))
    b.add(cube, "red", B(16.4, 2.4, 0.6, -6, 13, 14.3))
    windows(b, 46, 0, 0, 7, 6, 11.4, x0=-6, mat="glass")
    for x in (-24, 6):  # roof units
        b.add(cube, "metal_light", B(7, 4, 6, x, 28, -16), bevel=0.4)
        b.add(cyl(2, 2, 0.6, 10), "dark", at(x, 32, -16))
    b.add(cyl(13, 13, 2, 16), "dark", at(26, 3, 18))
    for (w, d, x, z) in ((1.6, 8, 23, 18), (1.6, 8, 29, 18), (6, 1.6, 26, 18)):  # H
        b.add(cube, "white", B(w, 0.3, d, x, 5, z))
    # ambulance
    am = at(22, 3, -20) @ turn(0.3)
    b.add(cube, "white", am @ B(16, 8, 8), bevel=0.8)
    b.add(cube, "red", am @ B(16.2, 1.4, 8.2, 0, 4, 0))
    b.add(cube, "glass", am @ B(0.6, 3, 6.4, 8.1, 4.4, 0))
    for x in (-5, 5):
        for z in (-4, 4):
            b.add(cyl(1.8, 1.8, 1.2, 10), "dark", am @ at(x, 1.8, z) @ Rx(math.pi / 2) @ T((0, 0, -0.6)))
    b.build(root)
    light(root, WARM, cube, B(40, 4, 1, -6, 15, 11.2))
    light(root, "#ffffff", cube, B(10, 10, 1, -6, 3, 14.2))
    light(root, "#e9e46b", torus(9, 0.6, 20, 4), at(26, 5.2, 18) @ S(1, 1, 0.6))
    light(root, "#4a8dff", cube, at(22, 3, -20) @ turn(0.3) @ B(3, 1, 2, -2, 8, 0))
    return root


# ── Airport: airstrip, hangar, control tower ────────────────────────────────
def airport():
    root = new_root("airport", 46)
    b = Part("airport_body")
    b.add(cube, "asphalt", B(96, 1.5, 26, 0, 0, 14), bevel=0.3)
    for x in range(-40, 41, 12):
        b.add(cube, "white", B(6, 0.4, 1.6, x, 1.5, 14))
    for z in (2.6, 25.4):
        b.add(cube, "white", B(94, 0.3, 0.8, 0, 1.5, z))
    for x in (-44, 44):
        for k in range(4):
            b.add(cube, "white", B(4, 0.3, 1.2, x, 1.5, 6 + k * 4))
    # hangar: half barrel along z with ribs
    arc = [(math.cos(t) * 14, math.sin(t) * 14) for t in (i / 10 * math.pi for i in range(11))]
    hm = at(-22, 0, -18) @ turn(math.pi / 2)
    b.add(prism(arc, 30), "metal", hm)
    rib = [(math.cos(t) * 14.6, math.sin(t) * 14.6) for t in (i / 10 * math.pi for i in range(11))]
    for k in range(5):
        b.add(prism(rib, 0.9), "metal_light", hm @ T((-13 + k * 6.5, 0, 0)))
    b.add(cube, "dark", B(22, 12, 1, -22, 0, -3.5))
    for x in range(-32, -11, 4):
        b.add(cube, "metal", B(0.5, 12, 0.6, x, 0, -2.9))
    # control tower
    b.add(cyl(6.5, 6.5, 2, 8), "concrete", at(24, 0, -16))
    b.add(cyl(6, 5, 30, 8), "white", at(24, 0, -16))
    for y in (8, 16, 24):
        b.add(cube, "glass", B(2, 3, 0.6, 24, y, -10.6))
    b.add(cyl(8, 10, 9, 8), "concrete_dark", at(24, 30, -16))
    b.add(cyl(11, 11, 2, 8), "metal", at(24, 39, -16))
    b.add(cyl(0.4, 0.3, 8, 6), "metal_light", at(28, 41, -14))
    # windsock, fuel tank, baggage cart
    b.add(cyl(0.5, 0.4, 14, 6), "metal_light", at(42, 0, -6))
    b.add(cyl(1.6, 0.8, 6, 8), "red", at(42, 13, -6) @ Ry(math.pi / 2))
    b.add(cyl(4, 4, 16, 12), "white", at(36, 4, -30) @ Ry(math.pi / 2) @ T((0, 0, -8)))
    for x in (30, 40):
        b.add(cube, "metal", B(2, 4, 6, x, 0, -30))
    b.add(cube, "yellow", B(8, 3, 5, 2, 0, -14), bevel=0.4)
    b.build(root)
    for x in (-46, 46):
        for z in (4, 24):
            light(root, "#7cf29b", cube, B(2, 2, 2, x, 1.5, z))
    light(root, CYAN, cyl(8.3, 10.3, 4, 8, caps=False), at(24, 32, -16))
    p, kw = spin("beacon", root, V3(24, 43, -16), "y", 2.5)
    p.add(cyl(1.4, 1.4, 2, 8), "metal", Matrix())
    beacon = p.build(**kw)
    light(beacon, RED_LIGHT, cube, B(8, 2, 2, 2, 1, 0))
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
                defense=defense, detection=detection, housing=housing, clinic=clinic, airport=airport, sewer=sewer)

report = []
for type_ in ([ARG] if ARG else list(BUILDERS)):
    clear_scene()
    root = BUILDERS[type_]()
    bake_ao(root, rays=24)
    report.append(export(root, type_))
print("\n".join(report))
