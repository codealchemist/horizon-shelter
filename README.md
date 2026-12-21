# Horizon & Shelter — prototype

Wave-based urban survival / resource management prototype. Spec: [horizon-shelter-game-design-prototype-specs-gdd.md](horizon-shelter-game-design-prototype-specs-gdd.md).

The self-running Drone Landing Area stores up to three crates; idle robots carry deliveries to the Main Shelter before supplies enter stock.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build to dist/
npm run check      # types + sim tests + build, prints only failures
npm test           # rule checks, headless (npm test -- collapse runs one file)
npm run balance    # bot-played games, collapses per wave (see below)
npm run preview    # serve the production build (dist/) locally, service worker included
npm run deploy     # build and publish to Netlify (needs the Netlify CLI, logged in and linked: netlify login, netlify link)
npm run deploy:draft  # the same, to a draft URL for checking before it goes live
```

## Deploy and install

* **Netlify:** `netlify.toml` builds with `npm run build` and publishes `dist/`. During Netlify builds `URL` holds the site's address, which `vite.config.ts` writes into the link preview tags (`%SITE_URL%` in `index.html`; they need absolute URLs). Elsewhere, set `SITE_URL` when building.
* **Install (web app):** The welcome and pause menus offer **Install the game** when the browser supports it, or show Safari's home-screen / Dock steps. The option is hidden in the installed app. `public/manifest.webmanifest` (fullscreen, landscape), icons in `public/icons/`, iPhone home-screen tags in `index.html`. The build writes `dist/sw.js` from the template `src/sw.js`: it caches every file of the build on first visit, so the installed game starts and plays offline; a new deploy gets a new cache and the old one is dropped. The dev server has no service worker.
* **Icons:** `python3 -I art/make_icons.py` draws them (SVG, rendered with headless Chrome).
* **Link preview and install screenshot:** in the dev build, set up a good-looking game, close the map, then Dev → Save share images. It writes `public/og-image.jpg` (1200×630, with the title) and `public/screenshots/overview-wide.jpg` (the install dialog's screenshot).

## 3D models: two tools

Models can be built two ways, so we can pick a tool per model and compare the outputs. Blender stays the main path.

* **Blender:** the Python scripts in `art/` (see the code map), run in the sandboxed Blender by `art/run_in_blender.py`. `art/lib_blender.py` (palette, placement, beams, lights, spinners, ambient occlusion, export) goes in front of every script. `art/BLENDER_NOTES.md` has the coordinates, helpers and pitfalls: read it before writing a model.
  ```bash
  python3 -I art/run_in_blender.py --check art/main_shelter.py                  # check only: one summary line, then problems
  python3 -I art/run_in_blender.py art/main_shelter.py --pull art/out/blender    # export and copy the .glb out (checked by pull-glb)
  python3 -I art/run_in_blender.py -v art/buildings.py repair_shop               # one building; -v adds a line per part
  ```
  Errors name the script's own line. `--pull` also saves each model's parts sidecar (`<name>.parts.json`) next to it. `--pull public/models` never replaces a file there: move the old model (and sidecar) away first. With the dispatcher's queue instead: `blender-job art/buildings.py --pull art/out | python3 -I art/save_parts.py art/out`.
* **Sculta:** `.sculta` scripts in `art/sculta/models/`, run by `art/sculta/sculta.sh` in a Docker container. The image is a ~4 MB static CLI built from source at a pinned, reviewed commit (v0.4.7, `art/sculta/Dockerfile`). Runs get no network, no host folders and no capabilities. The script goes in on stdin; only the output files named on the command line come out, after a check of type and size.
  ```bash
  art/sculta/sculta.sh build                       # once, or after changing the pin
  art/sculta/sculta.sh run art/sculta/models/main_shelter.sculta              # check only: one summary line, then problems
  art/sculta/sculta.sh run art/sculta/models/main_shelter.sculta art/out/sculta/main_shelter.glb art/out/sculta/main_shelter.png -- --scene --view iso
  art/sculta/sculta.sh compare main_shelter        # Blender vs Sculta: stats table + art/out/compare_main_shelter.png (needs the dev server)
  ```
  `art/sculta/lib.sculta` (palette, `B()`, seams, shading, glowing parts) goes in front of every model, and errors name the model's own line. `art/sculta/NOTES.md` has the language conventions and pitfalls: read it instead of `sculta.sh spec`. Write outputs to `art/out/sculta/` (git-ignored); for `compare`, put the Blender export in `art/out/blender/` (`pull-glb art/out/blender`). Copy a model into `public/models/` only once it should replace the Blender one, together with its sidecar (`run` writes `NAME.parts.json` next to `NAME.glb` from `art/sculta/models/NAME.parts.json`). Before updating the pin, review the new code again.

### Model parts sidecar (`<name>.parts.json`)

Every model the game loads from `public/models/` (all but `scenery.glb`) comes with a sidecar of the same name, and the game reads part roles and model values **only** from it: Blender and Sculta models use the same format, so either can replace the other. glTF extras are not exported (Blender) and not read. Format, checks and loader: `src/three/partsFormat.ts` and `src/three/modelParts.ts`.

```json
{ "format": 1, "model": "detection", "root": "building_detection",
  "values": { "height": 100 },
  "parts": [ { "node": "radar_head", "spin": { "axis": "y", "speed": 0.6 } },
             { "node": "light_1", "light": "#ff4a3d" },
             { "node": "beam_from", "beam": true } ] }
```

* `model`: the file name without `.glb`. `root`: the model's root node (Blender: `building_<type>`, `robot`); leave it out to use the whole scene (Sculta writes no root node).
* `values`: `height` (roof height; required for buildings), `tier` (one scaffold tier, at least 1; required for the scaffold), `hip` and `leg_x` (robot; required). None may be negative, and a required one must be above 0.
* `parts`: one entry per node, by its exact name (letters, digits, `_` and `-`, unique in the model). Roles: `light` (glow colour; the mesh keeps its glow material, every other mesh turns toon), `spin` (three.js axis and radians/s), `beam` (scan beam start). One entry may have several roles (a spinning light).
* **Checks:** the game loads the model and its sidecar together and keeps the built-in model, with every problem in the console, when the sidecar is missing, malformed or names a node the model doesn't have, has a duplicate entry, lacks a required value or has one out of range. Node names are compared as the file has them, so a name used twice in the `.glb` is caught even though three.js renames the second one. A mesh with a `light_…` material and no light entry gives a warning. `npm test -- models` checks every shipped pair, and that no model still carries glTF extras.
* **Where it comes from:** Blender scripts record roles with `light()`, `spin()`, `beam()`, `value()`, `mark()` (`art/lib_blender.py`), and `export()` prints the sidecar into the report, which `run_in_blender.py --pull` / `art/save_parts.py` save beside the `.glb`. Sculta sidecars are written by hand beside the script (`art/sculta/models/NAME.parts.json`). The build copies `public/models/` as is, and the service worker caches the sidecars with the models.

## Simulation tests (`sim-tests/`)

Both commands run the real game code in Node with no browser (`setup.ts` stubs `localStorage` and `document`).

* **`npm test`** runs every `*.test.ts`: it builds small cities, triggers disasters on purpose and checks the rules (collapses, self-running buildings and defects, robot batteries, charging plugs and orders, rescues, wear and repairs, cargo drones and the robot factory, crews and sheltering, take-cover areas and emergency repairs, new land: claims, plot traits, reinforced buildings, eruptions, salvage, saves). Exits non-zero on any FAIL. A few checks measure rates over random games, so a rare FAIL can be noise: run again first.
* **`npm run balance`** plays whole games and prints collapses per wave and the city at the end. Options: `--players 1,3` `--runs 5` `--waves 18`, and `--trace` for one game wave by wave (the city before each strike, then damage, stability lost and collapses).
  * Co-op games use the real bot allies. Solo has no bot in the game, so one bot does every task every 9 s; it never pauses, so it plays better than a person alone would.
  * Disasters, breakdowns and drone deliveries are random, so compare several runs, and treat bot results as a comparison between rule versions, not real difficulty.

## Code map

| File | What it holds |
| --- | --- |
| `src/config.ts` | **All balance numbers** (GDD values marked `[GDD]`) and map layout |
| `src/state.ts` | Game state, plots (the starting map's plus claimed regions', rebuilt by `applyRegions`), claims and offered regions, derived values (clock, robot batteries and spares, places and protection, struck and covered areas, drone pad, cargo drone pose), canonical snapshot |
| `src/sim.ts` | Simulation: energy, waves/phases, construction, research, disasters, damage to robots, battery recharging, the robot factory, collapse, claiming land, terrain hazards (eruptions, rockslides), salvage, reinforced builds |
| `src/regions.ts` | New land: seeded generation of regions (theme, features, 16 plots, plot traits, name), grid cells and frontier cells; plain math |
| `src/people.ts` | Individual robots (still `Person` in code): jobs, battery drain, charging at the nearest free plug (and the player's charge / work-until-flat / back-to-work orders), rescues of flat robots, wear and breakdowns, walking, taking cover (only in the threatened areas), emergency repair crews, Repair facility stations (self-running; damaged robots first) and maintenance orders, defense coverage, damage, and cargo drone deliveries carried from the pad to the Main Shelter |
| `src/report.ts` | Event reports: scoring, prosperity, lessons, shareable PNG card |
| `src/save.ts` | Save slots, autosave, JSON export/import |
| `src/bots.ts` | Co-op bot allies (and the solo autopilot, which also claims land) |
| `src/render.ts` | The map's information layer: a transparent canvas over the 3D map. Owns the map camera (one area at a time, camera lock, pan/zoom/pinch) and taps; draws free plots, construction and health, badges, power lines, coverage, risk, selection, markers on robots (damaged, battery flat or low, carrying a spare), weather tints |
| `src/ground.ts` | Terrain shape (heights, river, mesa, plateau, and regions: mountains, lake bowls, geyser craters, flat plot pads) shared by the 3D world and the scenery placement; plain math, no Three.js |
| `src/theme.ts` | Graphics and Dev theme (building colours, layers, camera), persisted to localStorage; defaults are the built-in values plus `src/theme.defaults.json` |
| `vite.config.ts` | Dev server: `POST /__dev/theme-defaults` writes `src/theme.defaults.json` (Dev → Save as game defaults); `POST /__dev/share-image` writes the share images. Build: fills in the site address for the preview tags and writes `dist/sw.js` |
| `src/sw.js` | Service worker template (offline play of the installed game); the build fills in its version and file list |
| `src/minimap.ts` | The overview's minimap: all the land at low resolution (starting land by sector, claimed regions with features and buildings, offered regions dashed); taps fly the overview to an area or show an offered region's card |
| `src/poster.ts` | Dev build only: the share images (link preview with the title, install screenshot) from the overview |
| `src/ui.ts` | `UI` class: HUD, forecast, view bar, menu (saves), modal state, click dispatch (`data-act` switch), theme editing |
| `src/ui/helpers.ts` | Shared HTML helpers (`mxFrame`, `stackBar`, `meter`, `sparkline`, `miniBars`, `chip`, `tabsRow`, `filterRow`, `insight`, `ruleCards`, `trendDelta`, `pStatus`…) and the `InfoCtx` panels receive |
| `src/ui/panels/*.ts` | One info panel per file: `materials`, `energy`, `stability`, `wave`, `population` |
| `src/ui/land.ts` | Offered regions with their features, plot traits and claim buttons; plot trait lines for the plot panel |
| `src/ui/report.ts` | Event report modal, casualties, history list and trend charts |
| `src/ui/side.ts` | Side panels: Build (plot panel with plot traits and the reinforced toggle; building panel listing every robot tied to it, spares and charging, factory progress; robot panel with battery and wear), Research, Reports, Log, Graphics, and Dev (dev build only: sandbox controls, camera, effect previews, assets, save defaults) |
| `src/i18n.ts` | English + Spanish strings |
| `src/icons.ts` | One icon set (Tabler outline): emoji in UI text become inline SVG icons; cached icon images for the canvas |
| `src/three/world.ts` | 3D world (Three.js, display-only): syncs buildings, robots, drones, the cargo drone, coverage domes, scan beams, risk holograms. Draws the overview (tap a sector to open the map) or, while the map is open, the map straight down (orthographic, following the canvas camera) plus the overview in the side panel's preview at a low frame rate and resolution |
| `src/three/terrain.ts` | Height field (mesa, raised center, river basin), sky, clouds, mountains |
| `src/three/models.ts` | Procedural low-poly building models, scaffolding, rubble, cargo drone, ally drones: the fallback for each Blender model, which replaces it once loaded |
| `src/three/buildingModels.ts` | Loads the building, cargo drone, ally drone, scaffolding and rubble models (`public/models/<type>.glb`, every type, each with its `<type>.parts.json` sidecar) and swaps them into shown buildings; lights keep their glow, other meshes turn toon |
| `src/three/partsFormat.ts` | The model parts sidecar format and its checks (plain code, used by the sim tests) |
| `src/three/modelParts.ts` | Loads a model with its sidecar, checks one against the other, finds lights, spinning parts and the scan beam start in a model or its copies |
| `src/three/fx.ts` | Disaster effects (meteors, lightning, flood water, cracks, rain/snow/embers/dust) and lighting mood |
| `src/scatter.ts` | Where scenery props go (seeded; clear of plots, river and cliffs; junk near the town, plants by the river; ground cover and set pieces by feature on new land); plain math, tested in `sim-tests/scenery.test.ts` |
| `src/three/scenery.ts` | Loads the scenery kit (`public/models/scenery.glb`) and draws the scattered props, one instanced batch per part |
| `src/three/crowd.ts` | Robots in the 3D world as instanced batches: the Blender walking utility robot (`public/models/robot.glb` + `robot.parts.json` for hip height and leg offset; body, two swinging legs, visor head with paint by id, beacon in the team colour that goes dark when flat or damaged; chassis = status colour), capsules until it loads |
| `art/robot.py` | Blender script for the walking utility robot; tint-able parts are white in its vertex colours |
| `art/run_in_blender.py` | Runs a script from `art/` in the sandboxed Blender, with `art/lib_blender.py` (shared modelling helpers, part roles for the sidecar, ambient occlusion, export with a closed-mesh check) in front; `--check`, `-v`, `--pull DIR` (models and their sidecars); `art/BLENDER_NOTES.md` is the guide to both |
| `art/save_parts.py` | Saves the parts sidecars printed in a Blender report (`blender-job … \| python3 -I art/save_parts.py DIR`); `run_in_blender.py` uses it for `--pull` |
| `art/buildings.py` | Blender script for the eleven other buildings (Charging bay, Repair facility, Drone landing area and Robot factory included), each a port of its code-built model with more detail; pass a type to build one |
| `art/vehicles.py` | Blender script for the cargo drone (six rotors, cargo pod) and the bot allies' drones (rotors turn; parts with the material `team` take each drone's colour) |
| `art/site.py` | Blender script for construction scaffolding (one tier the game stacks to a building's height, plus a top rail) and three rubble piles the game picks from |
| `art/main_shelter.py` | Blender script for the Main Shelter (panelled dome, blast door, mast, radar), with ambient occlusion computed by ray casting into its vertex colours |
| `art/make_icons.py` | Draws the app icons (a shelter dome at dusk) and renders the PNGs with headless Chrome into `public/icons/` |
| `art/sculta/` | Sculta path: `Dockerfile` (pinned build), `sculta.sh` (isolated runs, compact report via `report.py`), `lib.sculta` (shared helpers), `NOTES.md` (conventions, pitfalls), `compare/` (side-by-side viewer and GLB stats), `models/*.sculta` (`main_shelter` port; `cargo` test crate), each with its `models/*.parts.json` sidecar |
| `art/scenery_kit.py` | Blender script that builds the scenery kit; run it in the sandboxed Blender MCP, then copy the export with `pull-glb` into `public/models/` |

`window.hs.state` exposes the live state in the browser console. `await hs.dev.setup({ wave: 6, players: 3, phase: 'alert' })` starts a game and fast-forwards it with the bots playing; `hs.dev.run(seconds)` advances it.
