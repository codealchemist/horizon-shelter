# Main Shelter for the 3D overview, modelled in Blender (the sandboxed Blender MCP); writes export/main_shelter.glb.
#
# Same footprint, facing and size as the code-built model in src/three/models.ts (`mainShelter`): ~90 units wide,
# door facing the camera (Blender -Y, which glTF turns into +Z), roof hatch at ~48, mast to ~84.
# The game finds parts by name through the sidecar main_shelter.parts.json (recorded by lib light()/spin()/new_root(), printed by export()):
#   values.height = roof height, for smoke, scaffolding and badges
#   light = "#rrggbb"   glows (the game swaps its material)
#   spin = {axis: "x"|"y"|"z" (three.js axes), speed: radians/s}   turns while staffed
# Everything else is one mesh, `shelter_body`, with toon colours per material and ambient occlusion computed here by
# ray casting and stored per face corner in its colour attribute (the game multiplies it into the material colour).
#
# Regenerate: python3 -I art/run_in_blender.py art/main_shelter.py --pull art/out/blender (see art/BLENDER_NOTES.md)

clear_scene()
root = new_root("main_shelter", height=48)
panel_seams = seams(0.55, 0.3, 4)


def box(w, d, h, x=0, y=0, z=0):
    """Place a base-centred box using this model's Blender axes."""
    return B(w, h, d, x, z, -y)


body = Part("shelter_body")

# ── Foundation and base ring ────────────────────────────────────────────────
body.add(cyl(62, 60, 2.5, 8), "concrete_dark", Rz(math.pi / 8), bevel=0.6)
body.add(cyl(57, 53, 12, 8), "concrete_dark", T((0, 0, 1.5)) @ Rz(math.pi / 8), bevel=1.0, post=panel_seams)
# buttresses at the octagon corners
for i in range(8):
    a = i / 8 * math.tau
    if abs(math.sin(a) + 1) < 0.3:  # not in front of the door
        continue
    def wedge(bm):
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            if v.co.z > 0 and v.co.x > 0:
                v.co.x = -0.2
    body.add(wedge, "concrete", Rz(a) @ T((59, 0, 1.5)) @ S(12, 7, 16) @ T((0, 0, 0.5)), bevel=0.5)

# ── Dome: panelled, with steel ribs ─────────────────────────────────────────
R, SQ, BASE = 48.0, 0.72, 13.0


def dome(bm):
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=R)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.01], context="VERTS")
    bmesh.ops.holes_fill(bm, edges=bm.edges, sides=0)  # close the floor so the mesh is closed
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 16, 3, "Z"), verts=bm.verts)


body.add(dome, "concrete", T((0, 0, BASE)) @ S(1, 1, SQ), post=panel_seams)


def dome_point(az: float, pol: float, out=0.0):
    """Point on the dome at azimuth az and polar angle pol (0 = rim), pushed `out` along the normal."""
    d = Vector((math.cos(az), math.sin(az), 0))
    p = d * (R * math.cos(pol)) + Vector((0, 0, BASE + R * SQ * math.sin(pol)))
    n = (d * (math.cos(pol) / R) + Vector((0, 0, math.sin(pol) / (R * SQ)))).normalized()
    return p + n * out, n


# One rib per octagon corner, swept along the dome as a single mesh with a chamfered 2.6 x 2.2 profile (the look of
# the bevelled boxes it replaces: 1,248 triangles where 72 boxes took ~3,200).
RIB = [(-1.0, -1.1), (1.0, -1.1), (1.3, -0.8), (1.3, 0.8), (1.0, 1.1), (-1.0, 1.1), (-1.3, 0.8), (-1.3, -0.8)]


def rib(az, steps=9, span=1.32, out=0.6):
    def f(bm):
        pts = [dome_point(az, k / steps * span, out) for k in range(steps + 1)]
        rings = []
        for k, (p, n) in enumerate(pts):
            t = (pts[min(k + 1, steps)][0] - pts[max(k - 1, 0)][0]).normalized()
            n = (n - t * n.dot(t)).normalized()
            side = t.cross(n)
            if k in (0, steps):  # run 0.2 past each end, like the boxes did
                p = p + t * (0.2 if k == steps else -0.2)
            rings.append([bm.verts.new(p + side * a + n * b) for a, b in RIB])
        m = len(RIB)
        for k in range(steps):
            for j in range(m):
                a, b = rings[k], rings[k + 1]
                bm.faces.new((a[j], a[(j + 1) % m], b[(j + 1) % m], b[j]))
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return f


for i in range(8):
    body.add(rib(i / 8 * math.tau + math.pi / 8), "metal_light")

# ── Roof hatch with railing ─────────────────────────────────────────────────
top = BASE + R * SQ
body.add(cyl(15, 16, 3, 12), "concrete_dark", T((0, 0, top - 2)), bevel=0.5)
body.add(cyl(12.5, 12.5, 1.6, 12), "metal", T((0, 0, top + 1)))
for i in range(10):
    a = i / 10 * math.tau
    body.add(cube, "metal_light", box(0.8, 0.8, 6, 14 * math.cos(a), 14 * math.sin(a), top + 1))
body.add(ring(14.8, 14.0, 0.8, 12), "metal_light", T((0, 0, top + 6.2)))  # top rail (closed, 12 sides like the hatch)

# ── Entrance: blast door portal, canopy, hazard band, lamps, ramp ───────────
FY = -48.0  # portal centre (front is -Y)
body.add(cube, "concrete", box(36, 18, 33, 0, FY, 0), bevel=1.2)
body.add(cube, "dark", box(24, 2, 25, 0, FY - 8.6, 0.5))
# hazard stripes framing the door
for i in range(13):
    x = -12 + i * 2
    body.add(cube, "yellow" if i % 2 == 0 else "hazard_dark", T((x, FY - 9.4, 26.8)) @ Ry(0.6) @ S(1.6, 0.8, 3.4))
body.add(cube, "hazard_dark", box(27, 1.2, 0.8, 0, FY - 9.2, 24.6))
body.add(cube, "hazard_dark", box(27, 1.2, 0.8, 0, FY - 9.2, 28.6))
# canopy
body.add(cube, "concrete_dark", box(42, 12, 2.4, 0, FY - 12, 31.5), bevel=0.6)
for x in (-19, 19):
    body.add(cube, "metal", T((x, FY - 16, 20)) @ Rx(-0.5) @ S(1.4, 1.4, 16))
# blast door: two leaves slid half open, the lit hall shows through the gap
for side in (-1, 1):
    cx = side * 7.0
    body.add(cube, "metal_light", box(10.4, 1.6, 22, cx, FY - 10.2, 0.6), bevel=0.3)
    for k in range(3):  # chevrons
        body.add(cube, "yellow" if k % 2 == 0 else "hazard_dark", T((cx, FY - 11.1, 4 + k * 1.6)) @ Ry(side * 0.5) @ S(9, 0.4, 1.4))
    for z in (6, 16):
        body.add(cube, "metal", box(1.4, 0.8, 1.4, cx + side * 3.6, FY - 11.1, z))
    # door track
body.add(cube, "metal", box(30, 1.2, 1.2, 0, FY - 10.4, 22.6))
# ramp with side rails
RAMP_Y, RAMP_SLOPE = FY - 26, 0.1
ramp_z = lambda y: -1.0 + (y - RAMP_Y) * RAMP_SLOPE  # down and away from the door
body.add(cube, "metal", T((0, RAMP_Y, -1.0)) @ Rx(RAMP_SLOPE) @ S(24, 30, 2), bevel=0.3)
for x in (-12.5, 12.5):
    for k in range(4):
        y = FY - 13 - k * 8.5
        body.add(cube, "yellow", box(0.9, 0.9, 7, x, y, ramp_z(y)))
    body.add(cube, "yellow", T((x, RAMP_Y, ramp_z(RAMP_Y) + 7)) @ Rx(RAMP_SLOPE) @ S(0.9, 28, 0.9))
# wing walls beside the ramp
for x in (-21, 21):
    body.add(cube, "concrete_dark", T((x, FY - 14, 0)) @ S(5, 12, 14) @ T((0, 0, 0.5)), bevel=0.6)

# ── Vents, pipes, utility boxes ─────────────────────────────────────────────
for (x, y, rot) in ((46, -12, 0.2), (-47, 16, math.pi + 0.3)):
    m = T((x, y, 0)) @ Rz(rot)
    body.add(cube, "metal", m @ box(12, 12, 13, 0, 0, 1.5), bevel=0.5)
    for k in range(4):
        body.add(cube, "hazard_dark", m @ box(1.0, 10, 1.4, 6.3, 0, 4 + k * 2.6))
    body.add(cube, "metal_light", m @ box(13, 13, 1.2, 0, 0, 14.5), bevel=0.3)
# pipe running round the base ring
for i in range(10):
    a0, a1 = (i - 0.2) / 16 * math.tau, (i + 0.8) / 16 * math.tau
    p0 = Vector((57.5 * math.cos(a0), 57.5 * math.sin(a0), 9))
    p1 = Vector((57.5 * math.cos(a1), 57.5 * math.sin(a1), 9))
    if p0.y < -38 or p1.y < -38:
        continue
    pipe, length = along(p0, p1)
    body.add(cyl(1.4, 1.4, length, 6), "metal_light", pipe)
# utility cabinets by the door
for x in (-28, 28):
    body.add(cube, "white", box(7, 5, 10, x, FY - 2, 1.5), bevel=0.4)
    body.add(cube, "metal", box(7.4, 5.4, 0.8, x, FY - 2, 11.5))

# ── Mast with lattice bracing ───────────────────────────────────────────────
MX, MY = -22.0, 10.0
mast_base = BASE + R * SQ * math.sqrt(max(0.0, 1 - (MX * MX + MY * MY) / (R * R))) - 4
body.add(cyl(2.2, 1.5, 84 - mast_base, 6), "metal", T((MX, MY, mast_base)))
for k in range(3):
    z = mast_base + 8 + k * 10
    body.add(cube, "metal_light", box(9 - k * 2, 0.8, 0.8, MX, MY, z))
    body.add(cube, "metal_light", box(0.8, 9 - k * 2, 0.8, MX, MY, z))
body.add(cube, "white", box(6, 6, 7, MX, MY, 66), bevel=0.4)

body.build(root)

# ── Lights (the game swaps their material) ──────────────────────────────────
light(root, WARM, cube, box(20, 1.0, 21, 0, FY - 9.4, 1), name="light_door")
light(root, WARM, cyl(10.5, 10.5, 0.8, 12), T((0, 0, top + 2.4)), name="light_hatch")
light(root, RED_LIGHT, cube, box(3, 3, 3, MX, MY, 84), name="light_beacon")
for x in (-15.5, 15.5):
    light(root, WARM, cube, box(3.2, 1.6, 2.2, x, FY - 11, 28.4), name=f"light_lamp_{'l' if x < 0 else 'r'}")
for x in (-28, 28):
    light(root, CYAN, cube, box(4, 0.6, 1.2, x, FY - 4.7, 7.5), name=f"light_cab_{'l' if x < 0 else 'r'}")

# ── Radar: turns while the shelter is staffed (around three.js Y = Blender Z) ─
radar, kw = spin("radar", root, V3(MX, 74, -MY), "y", 1.6)
radar.add(cyl(1.2, 1.2, 3, 6), "metal", Matrix())
radar.add(cube, "metal_light", box(10, 1.2, 1.2, 0, 0, 3))
radar.add(lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=6.5, radius2=1.5, depth=2.4), "white", T((4.5, 0, 4)) @ Ry(math.pi / 2 - 0.35))
radar.build(**kw)

# ── Ambient occlusion per face corner, by ray casting ───────────────────────
bake_ao(root, rays=40, max_d=28.0)

print(export(root, "main_shelter"))
