# Horizon & Shelter: Source Tree Analysis

**Date:** 2026-12-28

## Overview

A single Vite + TypeScript project at the repository root. Game code is in `src/`, headless tests in `sim-tests/`,
art source in `art/`, shipped assets in `public/`. Line counts are approximate, from `master` on 2026-12-28
after PR #106 (`src/` is about 14,900 lines of TypeScript in 90 files).

## Complete Directory Structure

```
horizon-shelter/
├── index.html                  # Page shell: fixed containers the UI writes into (#hud, #map, #world3d, #panel, #modal…)
├── package.json                # Scripts (dev, build, check, test, balance, deploy) and the 2 runtime dependencies
├── vite.config.ts              # Dev endpoints (theme defaults, share images), site URL, service worker generation
├── tsconfig.json               # Strict TypeScript, no emit
├── netlify.toml                # Build command, publish dir, Node 22, cache and security headers
├── CLAUDE.md                   # Agent rules: workflow, conventions, in-page globals
├── README.md                   # Commands, deploy/install, 3D model pipeline, sim tests, code map
├── skills-lock.json            # Pinned BMAD / Game Dev Studio skills (installed by PR #104)
├── src/                        # ── The game ──
│   ├── main.ts                 # ★ ENTRY POINT: creates state, UI, renderer, minimap; lazy-loads World3D; frame loop; `hs` globals
│   ├── style.css               # All styles
│   ├── config.ts               # ★ Every balance number and the map layout ([GDD] marks spec values)
│   ├── state.ts                # ★ GameState and entity types, plots, regions applied, derived values, createState
│   ├── sim.ts                  # ★ Simulation step: waves, disasters, economy, research, collapse, land, victory
│   ├── people.ts               # ★ Robots: the turn's step lists (DEST_STEPS, TURN_STEPS); re-exports the files below for old branches
│   ├── orders.ts, cancel.ts, dest.ts, movement.ts, crews.ts, cover.ts, batteries.ts,
│   │   pickup.ts, maintenance.ts, damage.ts, drones.ts, domes.ts   # Robots by concern
│   ├── trucks.ts               # Truck depots and their trucks
│   ├── bots.ts                 # Co-op bot allies and the solo autopilot
│   ├── regions.ts              # Seeded generation of new land (features, plots, traits, names)
│   ├── ground.ts               # Terrain height math shared by 3D and scenery (no Three.js)
│   ├── scatter.ts              # Where scenery props go (seeded, plain math)
│   ├── soil.ts                 # Soil colour per sector (shared by minimap and 3D ground)
│   ├── report.ts               # Event reports: score, prosperity, lessons, share card
│   ├── save.ts                 # Save slots, autosave, JSON export/import, save upgrades
│   ├── render.ts               # Map information canvas, map camera and taps
│   ├── minimap.ts              # Overview minimap
│   ├── batteryMarkers.ts       # Battery and charging markers shared by the canvas and labels
│   ├── ui.ts                   # ★ UI class: state, modals, views, per-frame redraw
│   ├── i18n.ts                 # English and Spanish strings (about 1,590 lines)
│   ├── icons.ts                # Emoji → Tabler SVG icons; canvas icon images
│   ├── sound.ts                # Synthesised sounds, settings, phase-change sounds
│   ├── theme.ts                # Graphics/Dev settings with defaults
│   ├── theme.defaults.json     # Saved game defaults for Graphics settings (written from the Dev tab)
│   ├── install.ts              # Install prompt and Safari steps
│   ├── poster.ts               # Dev only: link preview and install screenshot images
│   ├── sw.js                   # Service worker template (filled in at build)
│   ├── vite-env.d.ts
│   ├── three/                  # ── 3D world (display only) ──
│   │   ├── world.ts            # ★ World3D: scene, overview and map cameras, per-frame sync of everything visible
│   │   ├── terrain.ts          # Height field, sky, clouds, mountains
│   │   ├── models.ts           # Procedural fallback models
│   │   ├── buildingModels.ts   # Loads building and vehicle GLBs and swaps them in
│   │   ├── modelParts.ts       # Loads a GLB with its parts sidecar and checks them
│   │   ├── partsFormat.ts      # Sidecar format and checks (also used by tests)
│   │   ├── crowd.ts            # Robots as instanced batches
│   │   ├── fx.ts               # Disaster effects and lighting moods
│   │   └── scenery.ts          # Scenery kit loader, instanced props
│   └── ui/                     # ── HTML panels ──
│       ├── helpers.ts          # Shared HTML helpers and InfoCtx
│       ├── actions/            # What each button does, one file per area
│       ├── keys.ts             # Keyboard shortcuts
│       ├── hud.ts, forecast.ts, menu.ts, modals.ts, sidePanel.ts …   # Header, card, menu, modals, open tab
│       ├── areas.ts, screen.ts, themeEdit.ts   # Area buttons and keys, phone orientation notice, theme sliders
│       ├── side.ts             # Re-exports of side/ for old branches (removal is issue #99 step 9)
│       ├── side/               # Side tabs, one file each; buildings/ has each building type's card section
│       ├── report.ts           # Event report modal and history
│       ├── goal.ts             # Goals rows, progress ring, victory screen
│       ├── land.ts             # Offered regions and plot traits
│       └── panels/             # Header info panels
│           ├── materials.ts
│           ├── energy.ts
│           ├── stability.ts
│           ├── wave.ts
│           └── population.ts
├── sim-tests/                  # ── Headless rule tests (Node, tsx) ──
│   ├── run.ts                  # Runner: every *.test.ts, or those matching an argument
│   ├── setup.ts                # Stubs localStorage/document, check helpers, counters
│   ├── balance.ts              # Bot-played games: collapses per wave, --trace
│   └── *.test.ts               # 21 topic files (badges … victory), including structure.test.ts for the layout rules
├── scripts/
│   └── check.ts                # `npm run check`: types, tests, build, failures only
├── art/                        # ── 3D content source (not shipped) ──
│   ├── lib_blender.py          # Shared modelling helpers, palette, part roles, export
│   ├── run_in_blender.py       # Runs a script in the sandboxed Blender (--check, -v, --pull)
│   ├── save_parts.py           # Saves parts sidecars from a Blender report
│   ├── compare_glb.py          # Structural diff of two GLBs
│   ├── main_shelter.py, buildings.py, robot.py, vehicles.py, site.py, scenery_kit.py   # Model scripts
│   ├── make_icons.py           # App icons
│   ├── test_run_in_blender.py  # Tests for the runner
│   ├── BLENDER_NOTES.md        # Coordinates, helpers, pitfalls
│   ├── renders/                # Reference renders
│   └── sculta/                 # Alternative pipeline: Dockerfile (pinned v0.4.7), sculta.sh, lib, palette, models, compare
├── public/                     # ── Shipped as is ──
│   ├── models/                 # 20 GLBs (19 with .parts.json sidecars; scenery.glb has none), about 3.2 MB
│   ├── icons/                  # App icons (favicon, 192, 512, maskable, apple-touch)
│   ├── screenshots/            # Install dialog screenshot
│   ├── og-image.jpg            # Link preview image
│   └── manifest.webmanifest    # Web app manifest (fullscreen, landscape)
├── docs/
│   ├── gdd/                    # Game Design Document: gdd.md (index), 22 section files, epics.md, decision-log.md
│   └── captures/               # Before/after images used in PRs
├── .github/workflows/
│   ├── assign-copilot-on-label.yml   # Assigns Copilot to issues labelled agent:copilot + status:ready
│   └── copilot-setup-steps.yml       # Prepares Copilot's machine (Node 22, npm ci)
├── .claude/
│   ├── launch.json             # Preview "horizon-shelter" on port 5178
│   └── skills/                 # 58 BMAD core, BMad Method and Game Dev Studio skills
└── _bmad-output/               # This documentation (BMAD default output folder)
```

## Critical Directories

### `src/`
The game. **Entry point:** `src/main.ts`, loaded by `index.html`. Sim modules (`config`, `state`, `sim`, `people`,
`trucks`, `bots`, `regions`, `ground`, `scatter`) are headless and imported by the tests.

### `src/three/`
Everything 3D. Reads state, never changes it. `world.ts` is loaded lazily so the UI appears before WebGL starts.

### `src/ui/`
HTML-string panels. Each info panel is one file and a pure function of `InfoCtx`. Clicks are handled in
`actions/`, one file per area.

### `sim-tests/`
The safety net for rules. New features add checks here, in one test file per feature.

### `art/` and `public/models/`
Source scripts and shipped results of the model pipeline. Every shipped model except `scenery.glb` has a
`.parts.json` sidecar that the game requires.

## Entry Points

- **Browser:** `index.html` → `src/main.ts`
- **Production service worker:** `dist/sw.js`, generated from `src/sw.js`
- **Tests:** `sim-tests/run.ts`; **balance:** `sim-tests/balance.ts`; **all checks:** `scripts/check.ts`
- **Art:** `art/run_in_blender.py <script>`; `art/sculta/sculta.sh run <model>`

## File Organization Patterns

- One concern per file at the top of `src/`; sub-folders only for 3D (`three/`) and panels (`ui/`, `ui/panels/`).
- Balance numbers only in `config.ts`; strings only in `i18n.ts`; colours and camera defaults in `theme.ts`.
- Tests are named by topic (`cover.test.ts`, `trucks.test.ts`, …).
- Generated or local files are git-ignored: `node_modules`, `dist`, `.netlify`, `art/out`, `__pycache__`.

## Configuration Files

- `package.json`: scripts and dependencies.
- `tsconfig.json`: strict compiler settings.
- `vite.config.ts`: dev endpoints, site URL, service worker.
- `netlify.toml`: build and headers.
- `src/config.ts`: game rules and balance.
- `src/theme.defaults.json`: default Graphics settings.
- `.claude/launch.json`: agent preview server.
- `skills-lock.json`: BMAD skill pins.
