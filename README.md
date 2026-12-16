# Horizon & Shelter — prototype

Wave-based urban survival / resource management prototype. Spec: [horizon-shelter-game-design-prototype-specs-gdd.md](horizon-shelter-game-design-prototype-specs-gdd.md).

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build to dist/
npm run check      # types + sim tests + build, prints only failures
npm test           # rule checks, headless (npm test -- collapse runs one file)
npm run balance    # bot-played games, collapses per wave (see below)
```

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
| `src/people.ts` | Individual robots (still `Person` in code): jobs, battery drain, charging at the nearest free plug (and the player's charge / work-until-flat / back-to-work orders), rescues of flat robots, wear and breakdowns, walking, taking cover (only in the threatened areas), emergency repair crews, Repair facility stations (self-running; damaged robots first) and maintenance orders, defense coverage, damage, cargo drone deliveries (most needed supply first) |
| `src/report.ts` | Event reports: scoring, prosperity, lessons, shareable PNG card |
| `src/save.ts` | Save slots, autosave, JSON export/import |
| `src/bots.ts` | Co-op bot allies (and the solo autopilot, which also claims land) |
| `src/render.ts` | The map's information layer: a transparent canvas over the 3D map. Owns the map camera (one area at a time, camera lock, pan/zoom/pinch) and taps; draws free plots, construction and health, badges, power lines, coverage, risk, selection, markers on robots (damaged, battery flat or low, carrying a spare), weather tints |
| `src/ground.ts` | Terrain shape (heights, river, mesa, plateau, and regions: mountains, lake bowls, geyser craters, flat plot pads) shared by the 3D world and the scenery placement; plain math, no Three.js |
| `src/theme.ts` | Graphics and Dev theme (building colours, layers, camera), persisted to localStorage; defaults are the built-in values plus `src/theme.defaults.json` |
| `vite.config.ts` | Dev server only: `POST /__dev/theme-defaults` writes `src/theme.defaults.json` (Dev → Save as game defaults) |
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
| `src/three/buildingModels.ts` | Loads the building, cargo drone, ally drone, scaffolding and rubble models made in Blender (`public/models/<type>.glb`, every type) and swaps them into shown buildings. Parts are found by glTF extras: `role: light` + `color`, `role: spin` + `axis` + `speed`, `role: beam` (scan beam start), root `height` |
| `src/three/fx.ts` | Disaster effects (meteors, lightning, flood water, cracks, rain/snow/embers/dust) and lighting mood |
| `src/scatter.ts` | Where scenery props go (seeded; clear of plots, river and cliffs; junk near the town, plants by the river; ground cover and set pieces by feature on new land); plain math, tested in `sim-tests/scenery.test.ts` |
| `src/three/scenery.ts` | Loads the scenery kit (`public/models/scenery.glb`) and draws the scattered props, one instanced batch per part |
| `src/three/crowd.ts` | Robots in the 3D world as instanced batches: the Blender walking utility robot (`public/models/robot.glb`; body, two swinging legs, visor head with paint by id, beacon in the team colour that goes dark when flat or damaged; chassis = status colour), capsules until it loads |
| `art/robot.py` | Blender script for the walking utility robot; tint-able parts are white in its vertex colours |
| `art/run_in_blender.py` | Runs a script from `art/` in the sandboxed Blender, with `art/lib_blender.py` (shared modelling helpers, ambient occlusion, export) in front |
| `art/buildings.py` | Blender script for the eleven other buildings (Charging bay, Repair facility, Drone landing area and Robot factory included), each a port of its code-built model with more detail; pass a type to build one |
| `art/vehicles.py` | Blender script for the cargo drone (six rotors, cargo pod) and the bot allies' drones (rotors turn; parts with the material `team` take each drone's colour) |
| `art/site.py` | Blender script for construction scaffolding (one tier the game stacks to a building's height, plus a top rail) and three rubble piles the game picks from |
| `art/main_shelter.py` | Blender script for the Main Shelter (panelled dome, blast door, mast, radar), with ambient occlusion computed by ray casting into its vertex colours |
| `art/scenery_kit.py` | Blender script that builds the scenery kit; run it in the sandboxed Blender MCP, then copy the export with `pull-glb` into `public/models/` |

`window.hs.state` exposes the live state in the browser console. `await hs.dev.setup({ wave: 6, players: 3, phase: 'alert' })` starts a game and fast-forwards it with the bots playing; `hs.dev.run(seconds)` advances it.
