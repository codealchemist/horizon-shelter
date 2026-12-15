# The supply plane and the bot allies' drones, modelled in Blender; writes export/plane.glb and export/drone.glb.
# Run with art/run_in_blender.py (it puts lib_blender.py in front); pass `plane` or `drone` to build only one.
#
# Ports of makePlane / makeDrone in src/three/models.ts, same size and facing (three.js coordinates):
#   plane  nose along +x, ~46 wingspan; propellers turn (spin parts, axis x)
#   drone  ~28 across; rotors turn (spin parts, axis y); parts with the material named "team" take the
#          drone's colour in the game, and its lamp (role light) glows in that colour
import math

TEAM = ("team", "#d9dde3")


def strut(part, mat, p0, p1, w, h=None):
    a, b = V3(*p0), V3(*p1)
    d = b - a
    m = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    m.translation = a
    part.add(cube, mat, m @ S(w, h or w, d.length) @ T((0, 0, 0.5)))


ALONG_X = Ry(math.pi / 2)  # cylinders are built along Blender Z; this lays them along three.js +x


def plane():
    root = new_root("plane", 8)
    b = Part("plane_body")
    # fuselage: nose, cabin, tail cone sweeping up
    b.add(cyl(3.4, 1.0, 6, 12), "white", at(17, 0, 0) @ ALONG_X)
    b.add(cyl(3.4, 3.4, 23, 12), "white", at(-6, 0, 0) @ ALONG_X)
    b.add(cyl(3.4, 1.2, 14, 12), "white", at(-6, 0, 0) @ Ry(-math.pi / 2 + 0.12))
    # blue bands round the cabin
    b.add(cyl(3.55, 3.55, 1.2, 12), "roof_blue", at(2, 0, 0) @ ALONG_X)
    b.add(cyl(3.55, 3.55, 1.2, 12), "roof_blue", at(-4, 0, 0) @ ALONG_X)
    # cockpit and cabin windows
    b.add(cube, "glass", at(17.4, 1.4, 0) @ Rz(0.5) @ B(3.2, 1.6, 4.4))
    for x in range(-2, 13, 4):
        for z in (-3.3, 3.3):
            b.add(cube, "glass", B(1.8, 1.4, 0.5, x, 0.6, z))
    b.add(cube, "dark", B(4, 4.4, 0.5, -1, -2, 3.35))  # cargo door
    # high wing with flaps
    b.add(taper_box(9, 46, 7, 44, 1.2), "roof_blue", at(2, 2.8, 0), bevel=0.3)
    for z in (-14, 14):
        b.add(cube, "metal", B(2.2, 0.5, 10, -1.8, 2.9, z))
    b.add(cube, "roof_blue", B(10, 1.6, 6, 2, 1.6, 0), bevel=0.4)  # wing root fairing
    # engines under the wing
    for z in (-11, 11):
        b.add(cyl(2.2, 1.8, 11, 10), "metal", at(-1, 0.8, z) @ ALONG_X)
        b.add(cyl(2.4, 2.4, 1.0, 10), "dark", at(9.6, 0.8, z) @ ALONG_X)
        b.add(cube, "metal", B(5, 2, 1.4, 2, 1.6, z))
    # tail
    b.add(taper_box(6.5, 1.2, 3.2, 0.8, 9), "roof_blue", at(-17, 1.6, 0), bevel=0.2)
    b.add(taper_box(5.5, 17, 3.5, 14, 0.9), "roof_blue", at(-17, 2.4, 0), bevel=0.2)
    b.add(cube, "white", B(3, 1, 0.9, -17.5, 8, 0))
    # landing gear
    for (x, z) in ((14, 0), (0, -4.2), (0, 4.2)):
        b.add(cube, "metal", B(0.8, 3, 0.8, x, -5.2, z))
        b.add(cyl(1.3, 1.3, 1.0, 10), "dark", at(x, -5.4, z) @ Rx(math.pi / 2) @ T((0, 0, -0.5)))
    b.build(root)
    light(root, "#ffffff", lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.2), at(22.6, 0, 0))
    light(root, "#ff4a3d", cube, B(1, 0.6, 1, 2, 3.3, -23))
    light(root, "#7cf29b", cube, B(1, 0.6, 1, 2, 3.3, 23))
    for i, z in enumerate((-11, 11)):
        p, kw = spin(f"prop_{i}", root, V3(10.4, 0.8, z), "x", 40)
        p.add(cyl(1.2, 0.2, 2.4, 8), "metal_light", ALONG_X)
        for k in range(3):
            a = k / 3 * math.tau
            p.add(taper_box(1.4, 0.4, 0.7, 0.3, 5.5), "dark", Rx(a) @ T((0.4, 0, 0.6)))
        p.build(**kw)
    return root


def drone():
    root = new_root("drone", 6)
    b = Part("drone_body")
    b.add(cube, TEAM, B(9, 3, 9), bevel=1.0)
    b.add(sphere_cap(4.2, frac=0.35, useg=12, vseg=8), TEAM, at(0, 1.6, 0) @ S(1, 1, 0.8))
    b.add(cube, "dark", B(6, 1.6, 7, 0, -1.4, 0), bevel=0.4)   # battery
    for (x, z) in ((-9, -9), (9, -9), (-9, 9), (9, 9)):
        strut(b, "dark", (x * 0.25, 1.2, z * 0.25), (x, 2.0, z), 1.4, 1.0)
        b.add(cyl(1.4, 1.4, 2.4, 8), "metal", at(x, 1.2, z))
        b.add(torus(5.4, 0.35, 16, 4), "dark", at(x, 3.4, z))
        for k in range(2):  # guard spokes
            a = k * math.pi / 2 + math.pi / 4
            b.add(cube, "dark", at(x, 3.4, z) @ turn(a) @ B(10.8, 0.3, 0.3))
        b.add(cube, "red" if z < 0 else "green", B(1, 0.8, 1, x, 0.6, z))
    for z in (-3.6, 3.6):  # skids
        b.add(cube, "dark", B(10, 0.6, 0.8, 0, -4.4, z))
        for x in (-2.6, 2.6):
            b.add(cube, "dark", B(0.6, 3, 0.6, x, -4, z))
    b.add(lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.6), "dark", at(3.8, -1.6, 0))
    b.add(cyl(0.9, 0.9, 0.8, 10), "glass", at(5.2, -1.6, 0) @ ALONG_X)
    b.build(root)
    light(root, TEAM[1], cube, B(3, 1, 3, -1, -2.6, 0))
    for i, (x, z) in enumerate(((-9, -9), (9, -9), (-9, 9), (9, 9))):
        p, kw = spin(f"rotor_{i}", root, V3(x, 3.0, z), "y", 30 if i % 2 else -30)
        p.add(cyl(0.7, 0.5, 0.8, 8), "metal_light", Matrix())
        p.add(cube, "metal_light", B(9.4, 0.3, 1.1, 0, 0.4, 0))
        p.build(**kw)
    return root


BUILDERS = dict(plane=plane, drone=drone)
report = []
for kind in ([ARG] if ARG else list(BUILDERS)):
    clear_scene()
    root = BUILDERS[kind]()
    bake_ao(root, rays=24, max_d=10.0, ground=False)
    report.append(export(root, kind))
print("\n".join(report))
