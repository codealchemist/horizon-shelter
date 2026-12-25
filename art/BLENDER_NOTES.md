# Writing Blender models: notes

Read this before writing or changing a model script in `art/`. Everything here was checked against `lib_blender.py`.

## Run
```bash
python3 -I art/run_in_blender.py --check art/my_model.py                   # build + check only: one line, then problems
python3 -I art/run_in_blender.py art/my_model.py --pull art/out/blender     # export and copy the .glb out
python3 -I art/run_in_blender.py -v art/buildings.py repair_shop            # ARG = "repair_shop"; -v adds a line per part
python3 -I art/compare_glb.py OLD.glb NEW.glb                               # after a refactor: same nodes, materials, triangles?
```
- `lib_blender.py` goes in front of every script (so no imports needed: `bpy`, `bmesh`, `math`, `Matrix`, `Vector` are there).
- Output: `OK name: 1,492 tris, 6 parts, 6/6 closed, 106 KB`, then `! part: N open edges, N flat faces` lines. `sculta.sh run` prints the same shape.
- Errors print once, as `ERR my_model.py:42: NameError: ...` with the script's own line.
- `export(root, "name")` writes `name.glb` in the container (`/home/blender/work/export`); `--pull DIR` copies it out (see README “3D models: two tools”).
- The game finds parts only through the model's sidecar `name.parts.json` (README "Model parts sidecar"), never glTF extras
  (not exported). `light()`, `spin()`, `beam()`, `value()` and `mark()` record it; `export()` prints it as a `parts name: {…}`
  line, which `--pull` saves beside the .glb (with `blender-job`: pipe the output into `python3 -I art/save_parts.py DIR`).
  Entries name objects, so give every object a plain, unique name (no `.001`).

## Script shape
```python
clear_scene()
root = new_root("water_tower", height=58)          # building_<type>; sidecar height = roof height for smoke, badges, scaffolding
body = Part("tower_body")
body.add(cube, "concrete", B(4, 2, 4, 10, 0, 10), bevel=0.4)       # maker, material, placement
strut(body, "metal", (12, 0, 12), (7, 36, 7), 1.6)                 # beam between two points
body.build(root)
light(root, RED_LIGHT, cube, B(2, 2, 2, 0, 58, 0))                 # glows in the game
p, kw = spin("vane", root, V3(0, 57, 0), "y", 2)                    # turns while staffed
p.add(cube, "white", B(6, 0.4, 0.8, 3, 0, 0))
p.build(**kw)
bake_ao(root, rays=24)
print(export(root, "water_tower"))       # export(None, name) for a kit of loose props
```

## Coordinates (the one thing to get right)
- Every `matrix` / `location` argument (`Part.add`, `light`, `spin`, `.build`) is a Blender one: make it with `B()`,
  `at()` or `V3()` from game coordinates, never write raw numbers.
- Positions given to `B()`, `at()`, `V3()`, `strut()` are **game (three.js) coordinates: x right, y up, z toward the camera**
  (the front). They return Blender matrices/vectors.
- Shape makers (`cube`, `cyl`, `ring`, `taper_box`, `prism`, `torus`, `sphere_cap`) build in **Blender axes: Z up**; `cyl` and
  `taper_box` stand on z = 0. Rotations you write yourself are Blender ones: `Rz(a)` (= `turn(a)`) turns about up;
  `Rx(math.pi / 2)` lays a cylinder toward the front (three +z).
- Compose right to left: `B(...) @ Rz(a)` rotates first, then places. `B(w, h, d, x, y, z)` = w wide, h tall, d deep, base
  centre at (x, y, z).
- Inside `spin()` parts, positions are relative to the part's own origin (its pivot), given in `spin(..., location)`.

## Helpers (lib_blender.py)
| Helper | What it does |
|---|---|
| `Part(name).add(make, mat, matrix, bevel=0, post=None)` | Adds one piece; pieces are joined (not unioned) into one mesh per part. `post=seams()` insets big faces into panel lines (`seam` material). |
| `.build(parent, location=Vector())` | Makes the object. |
| `cube`, `cyl(rb, rt, h, seg=8)`, `ring(r_out, r_in, h, seg=16)`, `taper_box(bw, bd, tw, td, h)`, `prism(yz_points, length)`, `torus(R, r)`, `sphere_cap(r, fill=False)` | Shape makers. `sphere_cap` is open at the bottom: `fill=True` closes it; a dish seen from behind needs `bmesh.ops.solidify`. `cyl(r, 0, h)` gives a proper pointed cone. |
| `strut(part, mat, p0, p1, w, h=None, bevel=0)` | Box beam between two game points. |
| `along(a, b)` | `(matrix, length)` standing a shape built along +Z from Blender point `a` to `b` (for round beams: `cyl(r, r, length)`). |
| `lattice(part, h, rb, rt, mat, x, y, z, levels=4)` | Four-legged braced tower (frustum). |
| `solar(part, w, d, matrix, cols=3, rows=2)` | A framed solar panel lying flat, bottom centre at the matrix (tilt it with `at(...) @ Rx(a)`). |
| `light(parent, color, make, matrix, name=None)` | A part the game lights up (sidecar `light`); unnamed lights are `light_1`, `light_2` … per model. Colours: `WARM`, `CYAN`, `RED_LIGHT` or any hex. |
| `spin(name, parent, location, axis, speed)` | Returns `(part, kw)`: add pieces, then `part.build(**kw)`. `axis` is the game's (`"y"` = vertical). Sidecar `spin`. |
| `beam(name, parent, location)` | A marker with no mesh where the scan beam starts (sidecar `beam`). `empty(name, parent, location)` is a plain marker. |
| `value(key, v)`, `mark(name, **roles)` | A model value in the sidecar (`tier`, `hip`, `leg_x`; `new_root` sets `height`); more roles for a part (`mark("beacon", light="#ffb347")` on a spinning part makes it both). |
| `bake_ao(root, rays=24)` | Ambient occlusion into vertex colours; call once, after building, before `export`. Skipped with `--check`. |

Materials: a key of `C` (`concrete`, `concrete_dark`, `seam`, `metal`, `metal_light`, `dark`, `white`, `yellow`, `red`, `rust`,
`hazard_dark`, `glass`, `wood`, ... see `C` in lib_blender.py) or a literal `("name", "#hex")`.

## Keeping models light
- `bevel=` multiplies a box's triangles by ~4: bevel only what the camera sees up close.
- Match `seg` to size: 8 for posts and pipes, 12–16 for tanks and domes, more only for the biggest round shapes.
- A continuous curved member is cheaper swept as one mesh (see `rib()` in `main_shelter.py`: 8 ribs, 1,248 tris, where
  72 bevelled boxes took ~3,200).
- `-v` shows triangles per part; look there before cutting.

## Pitfalls
- **Open edges** (`! part: N open edges`): holes you can see through, since back faces are culled. Close them (caps,
  `holes_fill`) unless the hole can never be seen (a bottom face on the ground).
- **Look before calling it done.** In the model trial, every script built cleanly but two had a ladder standing off the
  tower or a lamp on the wrong face. `--pull art/out/blender`, then `art/sculta/sculta.sh compare NAME` (or open the
  .glb) shows it.
