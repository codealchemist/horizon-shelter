# Sculta notes (v0.4.7)

Read this before writing a `.sculta` model; it replaces reading `sculta.sh spec` and probing. Run `spec --topic <t>` only for something not covered here (topics: deform, curves, uv, remesh, scene).

## Conventions
- **Axes and units:** Z up, as in the Blender scripts; the door faces −Y, which becomes glTF +Z. Use the same units as the Blender scripts.
- **Placement:** primitives are centred on `at=`; `z0=Z` puts the base at Z instead. `B(w, d, h, x, y, z)` (lib) is a box with its base centre at (x, y, z), like Blender's `box()`.
- **Rotation:** `rot=(rx, ry, rz)` is in **degrees**, applied X, then Y, then Z, about the shape's own centre, before `at=`. Use `DEG` (lib) for radians: `rot=(0, 0.6 * DEG, 0)`.
- **Shapes:** `cyl(r, h, segs=, axis=x|y|z)`, `cone(r_bottom, r_top, h, segs=)`, `sphere(r, segs=, rings=)`, `torus(R, r)`, `pipe(r_out, r_in, h, segs=)` (a ring), `revolve([(r, z), ...], segs=)` (domes, lathe shapes), `extrude2d([(x, y), ...], z0, z1)` (prisms and wedges: extrude, then `rot(90, 0, 0)` to stand the profile up).
- **One part per material:** `name = [piece, piece, ...] | flat() | mat(...)` unions the list into one part. A bare list with no pipe is an error.
- **Repeats:** build one copy and use `| radial(n)` (around Z) or `| array(n, (dx, dy, dz))` (copies offset by that step). These are cheaper than a comprehension with many helper calls.
- **Parts:** every top-level `name = ...` is exported with `--scene`. Prefix helpers with `_` to keep them out. Give each part the game needs a plain, stable name (`light_door`, `radar`) and list its roles in the model's sidecar `models/NAME.parts.json` (README "Model parts sidecar"; the same format as the Blender models): `{"node": "radar", "spin": {"axis": "y", "speed": 1.6}}`, `{"node": "light_door", "light": "#ffd36b"}`, `{"node": "beam_from", "beam": true}`, `values.height` for a building's roof. Leave out `root` (Sculta writes no root node). `spin.axis` is the game's (glTF) axis, so `y` turns round the vertical, Sculta's Z; the speed is radians/s. Use `| pivot((x, y, z))` for a part that turns. `run` copies the sidecar next to a `.glb` it writes; name the `.glb` like the script.
- **Colours:** `mat(color=)` takes **linear** values (glTF). Use the lib palette (`concrete()`, `metal()`, `warm()` …); to add a colour, convert sRGB hex to linear. Sculta's own PNG preview shows linear colours too dark; judge colours with `compare`.

## Helpers (lib.sculta, prepended automatically)
Call them as functions; a user helper can't follow `|`. Right: `concrete(seams(cone(...)))`. Wrong: `cone(...) | concrete()`.
- `seams(m, shade)`: panel seams (inset every face, darken the border ring). `panels(m, shade)` darkens the panels instead.
- `ao(m)`: soft base shading in vertex colours. It is milder than Blender's ray-cast shading, but darkens the whole model more.
- `beam((x0, y0, z0), (x1, y1, z1), w)`: square beam between two points (legs, braces, rails, ladders), one closed 12-tri mesh.
- Palette: `concrete`, `concrete_dark`, `seam_grey`, `metal`, `metal_light`, `dark` (roofs), `hazard`, `hazard_dark`, `white`, `recess`.
- `glow(m, hex, (r, g, b))`, plus `warm`, `red`, `cyan`: emissive materials named `light_<hex>`. The part still needs a `light` entry in the sidecar (with the same colour) to glow in the game.

## Language limits
- Maths: `+ - * / // %`, `sqrt sin cos tan asin acos atan atan2 abs floor min max pow`, `pi`. Strings join with `+`.
- **Not supported** (each is a syntax error): comparisons and `x if c else y`; a second `for` or an `if` filter in a comprehension (`[.. for i in a for j in b]`: build a row helper and loop over that); `*args`.

## Pitfalls (each cost a failed build)
- **No line may start with `+`.** Wrap a multi-line sum in parentheses: `x = ([a] \n + [b]) | flat()`. Lines inside `[...]` or `(...)` may break freely.
- **At most 2048 helper (`def`) calls per script.** Per-item maths in a comprehension adds up fast: 72 ribs × ~30 calls failed. Build one column, then `radial(8)`.
- **Inset before bevel.** After a bevel, the narrow bevel faces can't fit an inset ("amount does not fit face").
- **`inset(..., depth=-0.3)`** recesses the panels (same sign as Blender's `inset_individual`).
- **`vcolor(faces="rim")`** selects the border faces of the last inset, and **`faces="inner"`** the panels.

## Keeping models light
- **Curved members:** `sweep(profile2d, path3d)` makes one continuous mesh. The shelter's ribs went from ~3,900 tris (72 bevelled boxes) to 1,248. Give the profile chamfered corners instead of using `bevel`.
- **Overlaps cost triangles:** overlapping pieces in a `| flat()` union get cut where they meet, and a `bevel(all)` box is ~44 tris against 12. Bevel only what the camera sees up close.
- **Where the triangles are:** `run -v` lists triangles per part. Match segment counts to what the game camera can see (12 is plenty for small round parts).

## Workflow
1. `art/sculta/sculta.sh run MODEL` checks the script with no files written: one summary line, then problems only.
2. `art/sculta/sculta.sh run MODEL art/out/sculta/NAME.glb art/out/sculta/NAME.png -- --scene --view iso` writes the model and a preview.
3. Look at it before calling it done: open the PNG, or `compare`. Numbers alone missed a lamp on the tank wall and a ladder off the tower in the model trial.
4. `art/sculta/sculta.sh compare NAME` puts it beside `art/out/blender/NAME.glb`: a PNG of both, plus a stats table.
