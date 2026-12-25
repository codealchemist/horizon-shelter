# The cargo drone that lands on the drone pad, the bot allies' drones and the depot's trucks, modelled in Blender; writes
# export/cargo.glb, export/drone.glb and export/truck.glb. Run with art/run_in_blender.py (it puts lib_blender.py in
# front); pass `cargo`, `drone` or `truck` to build only one. Used by makeCargo / makeDrone / makeTruck in
# src/three/models.ts (three.js coordinates):
#   cargo  nose along +x, ~58 across, six rotors (spin parts, axis y), cargo pod underneath, feet at y = -4
#   drone  ~28 across; rotors turn (spin parts, axis y); parts with the material named "team" take the
#          drone's colour in the game, and its lamp (a light in the sidecar) glows in that colour
#   truck  nose along +x, ~42 long, wheels on y = 0 (they turn: spin parts, axis z); the open bed, where a damaged robot
#          lies, is at y = 7, from x = -20 to 5
import math

TEAM = ("team", "#d9dde3")



ALONG_X = Ry(math.pi / 2)  # cylinders are built along Blender Z; this lays them along three.js +x


def cargo():
    """Heavy-lift cargo drone: six rotors on arms round a long body, a cargo pod slung underneath, landing legs.
    The game holds it 4 units over the ground when landed, so the feet reach y = -4."""
    root = new_root("cargo", 10)
    b = Part("cargo_body")
    b.add(cube, "white", B(26, 5, 12, 0, 2, 0), bevel=1.2)                      # fuselage
    # canopy: its flat bottom (y = 6.77) sits inside the fuselage (top at y = 7)
    b.add(sphere_cap(6, frac=0.3, useg=14, vseg=8, fill=True), "white", at(0, 3.8, 0) @ S(1.9, 0.9, 0.7))
    b.add(cube, "roof_blue", B(26.4, 1.2, 12.4, 0, 3.4, 0))                    # band
    b.add(cube, "glass", at(12.6, 4.4, 0) @ Rz(0.4) @ B(2, 2.4, 7))             # sensor window at the nose
    b.add(cube, "yellow", B(4, 0.4, 12.6, -8, 4.2, 0))                          # hazard stripe
    arms = []
    for k in range(6):                                                         # six rotor arms
        a = k / 6 * math.tau + math.pi / 6
        x, z = math.cos(a) * 22, math.sin(a) * 18
        arms.append((x, z))
        strut(b, "dark", (math.cos(a) * 6, 4.4, math.sin(a) * 5), (x, 5.4, z), 1.8, 1.2)
        b.add(cyl(1.8, 1.8, 3.2, 10), "metal", at(x, 3.6, z))                   # motor
        b.add(torus(7.2, 0.45, 20, 4), "dark", at(x, 6.4, z))                   # rotor guard
        b.add(cube, "red" if z < 0 else "green", B(1.2, 0.8, 1.2, x, 2.8, z))
    # cargo pod on a frame under the body
    b.add(cube, "container_blue", B(18, 6, 9, 0, -3.6, 0), bevel=0.6)
    for x in (-6, 0, 6):
        b.add(cube, "metal", B(0.6, 6.2, 9.4, x, -3.7, 0))
    b.add(cube, "yellow", B(18.4, 0.6, 9.4, 0, -1.2, 0))
    for (x, z) in ((-7, -4), (7, -4), (-7, 4), (7, 4)):
        b.add(cube, "metal", B(0.8, 3.4, 0.8, x, -1, z))
    # landing legs: splayed struts to long skids
    for z in (-7.5, 7.5):
        b.add(cube, "dark", B(24, 0.8, 1.2, 0, -4, z))
        for x in (-8, 8):
            strut(b, "dark", (x * 0.8, 2, z * 0.6), (x, -3.6, z), 0.9)
    b.build(root)
    light(root, "#ffffff", cube, B(1.6, 1.2, 4, 13.4, 2.6, 0))
    light(root, "#ffb347", cube, B(2, 1, 2, -11, 7.4, 0))
    for i, (x, z) in enumerate(arms):
        p, kw = spin(f"rotor_{i}", root, V3(x, 5.6, z), "y", 34 if i % 2 else -34)
        p.add(cyl(0.9, 0.6, 1.0, 8), "metal_light", Matrix())
        p.add(cube, "metal_light", B(13, 0.35, 1.4, 0, 0.5, 0))
        p.build(**kw)
    return root


def drone():
    root = new_root("drone", 6)
    b = Part("drone_body")
    b.add(cube, TEAM, B(9, 3, 9), bevel=1.0)
    b.add(sphere_cap(4.2, frac=0.35, useg=12, vseg=8, fill=True), TEAM, at(0, 1.6, 0) @ S(1, 1, 0.8))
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


def truck():
    """Solar rescue truck: a cab with panels on its roof and hood, more along the bed's sides, and an open bed."""
    root = new_root("truck", 17)
    b = Part("truck_body")
    b.add(cube, "dark", B(40, 2, 9, 0, 3.4, 0), bevel=0.3)                       # chassis
    b.add(cube, "yellow", B(11, 9.4, 15, 11, 5, 0), bevel=0.8)                   # cab
    b.add(cube, "yellow", B(6, 4.6, 14, 18.4, 4.4, 0), bevel=0.6)                # hood
    b.add(cube, "glass", B(0.6, 4, 12.6, 16.5, 9.4, 0))                          # windscreen
    for z in (-7.4, 7.4):
        b.add(cube, "glass", B(6, 3.6, 0.6, 11.6, 9.6, z))                       # side windows
        b.add(cube, "hazard_dark", B(25, 0.8, 0.6, -7.6, 5, z))
    b.add(cube, "dark", B(1.4, 2, 15, 21.6, 3.2, 0), bevel=0.3)                  # bumper
    b.add(cube, "metal", B(25.4, 1.4, 14.6, -7.6, 5.4, 0), bevel=0.2)            # bed floor (top at 6.8)
    b.add(cube, "metal_light", B(1, 4, 14.6, 4.4, 6.8, 0))                       # headboard
    b.add(cube, "red", B(1, 1.6, 14.6, -19.8, 6.8, 0))                           # low tailboard
    solar(b, 11.6, 15.6, at(10.6, 14.5, 0), cols=3, rows=3)                      # cab roof
    solar(b, 5, 12, at(18.6, 9, 0), cols=2, rows=3)                              # hood
    for side in (-1, 1):                                                         # folding panels along the bed
        solar(b, 23, 5.4, at(-7.4, 8.6, side * 9.4) @ Rx(side * 0.5), cols=5, rows=1)
        for x in (-16, 1):
            strut(b, "metal", (x, 6, side * 7), (x, 9, side * 9.4), 0.7)
    b.build(root)
    light(root, "#ffffff", cube, B(0.6, 1.6, 2.6, 21.6, 6, -4.6))
    light(root, "#ffffff", cube, B(0.6, 1.6, 2.6, 21.6, 6, 4.6))
    light(root, "#ffb347", cube, B(1.6, 1.4, 9, 4.2, 14.6, 0))                   # beacon bar behind the cab roof
    for i, (x, z) in enumerate(((13, -7), (13, 7), (-13, -7), (-13, 7))):
        p, kw = spin(f"wheel_{i}", root, V3(x, 3.4, z), "z", -25)
        p.add(cyl(3.4, 3.4, 2.8, 14), "hazard_dark", Rx(math.pi / 2) @ T((0, 0, -1.4)))
        p.add(cyl(1.6, 1.6, 3.2, 6), "metal_light", Rx(math.pi / 2) @ T((0, 0, -1.6)))
        p.build(**kw)
    return root


BUILDERS = dict(cargo=cargo, drone=drone, truck=truck)
report = []
for kind in ([ARG] if ARG else list(BUILDERS)):
    clear_scene()
    root = BUILDERS[kind]()
    bake_ao(root, rays=24, max_d=10.0, ground=False)
    report.append(export(root, kind))
print("\n".join(report))
