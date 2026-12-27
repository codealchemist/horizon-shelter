# Horizon & Shelter: Development Guide

**Date:** 2026-12-27

## Prerequisites

- **Node.js 22** and npm (Netlify and Copilot's setup both use Node 22).
- A modern browser with WebGL (3D is required; there is no 2D fallback).
- Optional for art work: Python 3, the sandboxed Blender used by `art/run_in_blender.py`, and Docker for the Sculta
  path (`art/sculta/sculta.sh`).
- Optional for deploys: the Netlify CLI, logged in and linked (`netlify login`, `netlify link`).

There are no environment variables for local development. `SITE_URL` only matters for production builds outside
Netlify (it fills the link preview tags).

## Setup

```bash
npm install          # or npm ci for a clean, lockfile-exact install
npm run dev          # http://localhost:5173
```

Agents use the preview named `horizon-shelter` from `.claude/launch.json` (`npx vite --port 5178 --strictPort`).

## Everyday commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with HMR (no service worker; Dev tab visible) |
| `npm run check` | Typecheck, all sim tests, production build; prints only failures, exit 1 on any failure |
| `npm test` | All sim tests (`sim-tests/run.ts`) |
| `npm test -- <name>` | Only test files whose name contains `<name>` (for example `npm test -- collapse`) |
| `npm run balance` | Bot-played games; options `--players 1,3`, `--runs 5`, `--waves 18`, `--trace` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Typecheck, then `vite build` to `dist/` (also writes `dist/sw.js`) |
| `npm run preview` | Serve `dist/` locally, service worker included |

The sim tests play random games, so a rare failure in a rate-based check can be noise: run `npm test` again before
digging in. For balance changes, compare `npm run balance` before and after over several runs.

## Working in the browser

The page exposes `window.hs`:

- `hs.state`, `hs.ui`, `hs.renderer`, `hs.world`
- `await hs.dev.setup({ wave: 6, players: 3, phase: 'alert', lang: 'en' })` starts a game, lets the bots play up to
  that point, closes modals and returns a one-line summary.
- `hs.dev.run(seconds)` advances the game; `hs.dev.summary()` prints the summary line.
- `hs.ui.openModal({ kind: 'info', key: 'materials' | 'energy' | 'stability' | 'wave' | 'population' })` and
  `{ kind: 'report', id }` open panels directly.

Every file edit reloads the page through HMR and resets the game, so set the game up again after edits. Check the phone
layout by resizing to a mobile preset, then back to desktop. Take screenshots only for visual changes.

The Dev tab (dev build only) has game speed, wave jumps, disaster triggers, cheats, the overview camera sliders, effect
previews, building colours, theme export/import, **Save as game defaults** (writes `src/theme.defaults.json`) and
**Save share images** (writes `public/og-image.jpg` and `public/screenshots/overview-wide.jpg`).

## Common tasks

### Change a balance number
Edit `src/config.ts` (keep the `[GDD]` mark if the value comes from the design doc), update the design doc's tuning
section, run `npm run check` and compare `npm run balance` before and after.

### Add a building type
1. Add the id to `BuildingType` and `BUILDING_TYPES`, and a `BuildingDef` in `BUILDINGS` (`src/config.ts`); add
   `SHELTER` places if not the default.
2. Add its rules in the sim (`src/sim.ts` or `src/people.ts`), keeping them headless.
3. Add strings (EN and ES) in `src/i18n.ts`, a building card section in `src/ui/side.ts`, a colour in the theme.
4. Add a procedural model in `src/three/models.ts`, then a Blender (or Sculta) model with a `.parts.json` sidecar in
   `public/models/`.
5. Teach the bots (`src/bots.ts`) if allies should build it, and add sim tests.

### Add a UI string
Add a key with both `en` and `es` in `src/i18n.ts`, grouped with its panel. Plain words, no jargon; use the singular
`…1` keys for counts of one. Robots are "robots" in text even though code says `people`.

### Add a button or shortcut
Render it with `data-act="name:arg"` and handle `name` in `UI.onClick` (`src/ui.ts`); shortcuts go in `UI.onKey`.
Ask for the matching action sound in `src/ui.ts`. (Issue #99 proposes moving these into per-area action files and a
key table.)

### Add an icon
Write the emoji in the string and add it to `EMOJI_ICON` in `src/icons.ts`; on the canvas use `iconImage(name, color)`.

### Change a 3D model
Read `art/BLENDER_NOTES.md` (or `art/sculta/NOTES.md`), edit the script in `art/`, then:

```bash
python3 -I art/run_in_blender.py --check art/buildings.py repair_shop          # check only
python3 -I art/run_in_blender.py art/buildings.py repair_shop --pull public/models   # export GLB + sidecar
npm test -- models                                                             # checks every shipped pair
```

### Add a sim test
Add checks in a topic file under `sim-tests/` (prefer a new file named after the feature; see #99), using the helpers
in `sim-tests/setup.ts`. Tests import the real sim modules, so they must not import UI or 3D code.

## Code conventions (from `CLAUDE.md`)

- Numbers in `src/config.ts`, never inline; strings in `src/i18n.ts`, EN and ES.
- UI builds HTML strings; panel files return HTML only and `iconize` runs where `UI` writes it; new UI state lives on
  `UI` and is passed in.
- Status colours (green, yellow, red) only for status; each resource has its own hue (Materials amber, Energy yellow,
  robots blue, Stability teal).
- Dev features go in the Dev tab; Graphics holds player settings only.
- Map art lives in the 3D world; the canvas draws information only.
- Sim code must run in Node with no DOM.
- When the UI shows a number the sim computes, call the sim's exported function.
