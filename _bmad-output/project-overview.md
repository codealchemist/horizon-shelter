# Horizon & Shelter: Project Overview

**Date:** 2026-12-28
**Type:** Game (browser, single-part monolith)
**Architecture:** Headless simulation core + display-only Three.js world + HTML-string UI

## Executive Summary

Horizon & Shelter is a wave-based urban survival and resource management game that runs in the browser. The player
grows a city of worker robots on a map split into four sectors, gathers Materials and Energy, researches technology and
builds defenses, then rides out a natural disaster at the end of every wave. A run never ends in a hard game over: the
Main Shelter always keeps a core of robots and all research, so a collapsed city can be rebuilt. The game is won by
claiming land northward into the mountains and, from wave 21, holding one mountain region undamaged for half a wave.

The game plays solo or in "co-op" with 1 to 3 bot allies that run in the same browser (there is no networking yet;
online co-op with other people is still a goal). It ships
as an installable, offline-capable web app on Netlify, in English and Spanish, for desktop and phones (phones play in
landscape). The current version in `package.json` is `1.2.0` (releases go through release pull requests); the README still calls the build a prototype.

## Project Classification

- **Repository type:** monolith (one part, root `.`)
- **Project type:** `game` (from `documentation-requirements.csv`; it also matches `web`, because it is a Vite app)
- **Primary language:** TypeScript (strict), plus Python for the Blender art pipeline
- **Architecture pattern:** fixed-step simulation over one mutable `GameState`, read each frame by a display-only 3D
  world, a 2D information canvas and an HTML UI. No framework, no ECS, no server.

## Technology Stack Summary

| Category | Technology | Version | Notes |
| --- | --- | --- | --- |
| Language | TypeScript | 5.9 (range `^5.6.0`) | `strict`, `noEmit`; Vite does the transpiling |
| Build / dev server | Vite | 6.4 (range `^6.0.0`) | Custom plugins in `vite.config.ts` (dev endpoints, service worker, site URL) |
| 3D rendering | Three.js | 0.170 | Overview (perspective) and map (orthographic, straight down) |
| Icons | @tabler/icons | 3.59 | Emoji in UI strings are swapped for inline SVG (`src/icons.ts`) |
| Audio | Web Audio API | built in | Every sound is synthesised in code; no audio files |
| Test runner | tsx + custom harness | tsx 4.23 | `sim-tests/run.ts`, 21 test files, about 1,000 checks |
| Runtime target | Node 22 (build), modern browsers (play) | | `netlify.toml` pins `NODE_VERSION = "22"` |
| Hosting | Netlify | | `dist/` with cache headers; deploy previews per PR |
| Offline / install | Service worker + web manifest | | `src/sw.js` template filled at build time |
| 3D content | Blender (Python scripts), Sculta (alternative) | Sculta v0.4.7 pinned | `.glb` + `.parts.json` sidecars in `public/models/` |
| Persistence | `localStorage` | | 3 save slots + autosave, JSON export/import (save format version 8) |

## Key Features (as implemented on master)

- **Wave loop:** four phases per wave (preparation 42%, alert 25%, impact 17%, recovery 16%); waves last 10 to 15
  minutes of game time and grow harder (threat `1 + 0.16 × (wave − 1)`).
- **Six disasters:** earthquake, flood, meteor shower, lightning storm, heatwave, blizzard; combined events from wave 7
  (2 at once) and wave 11 (3 at once).
- **Four resources:** Materials, Energy, robots (population) and Stability.
- **13 building types:** Main Shelter, Material Extractor, Power Plant, Fortified Warehouse, Engineering Hub, Modular
  Defense (dome), Detection Station, Charging Bay, Repair Facility, Drone Landing Area, Sewer System, Robot Factory,
  Truck Depot. Most run on their own once built; extractors, hubs, the factory and the shelter need robots on site.
- **Individual robots:** each has a job, a battery, wear, damage and toughness; they walk, charge, shelter, break down,
  get carried to repair, and can lose signal in lightning storms.
- **Research:** three branches (early warning `det_1–3`, engineering `eng_1–3`, power `pwr_1–2`), all done in the
  Engineering Hub.
- **Take cover:** the core risk-versus-speed decision; covered districts stop working.
- **Event reports:** a graded after-action report per strike (score, mitigation breakdown, lessons, shareable PNG).
- **New land:** claim one procedurally generated region per wave survived; plot traits (acid, geothermal, rockslides,
  ore, lakeshore, ruins); reinforced buildings; terrain hazards.
- **Victory:** the climb north into the mountains and the hold; victory scene is still a placeholder.
- **Co-op bots:** 1 to 3 bot allies split economy, defense, people and science; a solo autopilot exists for balance runs.
- **Presentation:** 3D overview with disaster effects and lighting moods, top-down 3D map with a 2D information layer,
  minimap, sounds, install prompt, offline play, EN/ES.
- **Dev tooling:** in-page `hs` globals, a Dev tab (dev build only), headless sim tests, a balance runner.

## Architecture Highlights

- `src/state.ts` defines the whole game as one serialisable `GameState`; saves are that object as JSON.
- `src/sim.ts`, `src/people.ts`, `src/trucks.ts` and `src/bots.ts` change the state in fixed steps (0.25 s, or 0.5 s
  when fast-forwarding) and run in Node with no DOM, which is what makes the sim tests and balance runs possible.
- `src/config.ts` holds every balance number; values that come from the original spec are marked `[GDD]`.
- `src/three/` only reads the state and draws it. `src/render.ts` draws the information layer and owns the map camera.
- `src/ui.ts` and `src/ui/` build HTML strings; clicks go through `data-act="act:arg"` attributes and one dispatcher.

See [architecture.md](./architecture.md) for details.

## Development Overview

### Prerequisites

- Node.js 22 and npm
- Optional, for art: Python 3, a sandboxed Blender (`art/run_in_blender.py`), Docker for Sculta

### Getting Started

```bash
npm install
npm run dev      # http://localhost:5173 (the agent preview uses port 5178)
npm run check    # types + sim tests + build; prints only failures
```

### Key Commands

- **Install:** `npm install` (CI and Copilot use `npm ci`)
- **Dev:** `npm run dev`
- **Build:** `npm run build` (typecheck, then `vite build` to `dist/`)
- **Test:** `npm test` (all sim tests) or `npm test -- <name>` (one file)
- **Balance:** `npm run balance -- --players 1,3 --runs 5 --waves 18`
- **Deploy:** `npm run deploy` (production) or `npm run deploy:draft` (draft URL)

## Repository Structure

A single Vite project. Game code in `src/` (with `src/three/` for 3D and `src/ui/` for panels), headless tests in
`sim-tests/`, art scripts in `art/`, shipped models and icons in `public/`, CI in `.github/workflows/`, agent skills in
`.claude/skills/`. See [source-tree-analysis.md](./source-tree-analysis.md).

## Current State and Known Gaps

- `npm run check` passed on master on 2026-12-27 (types OK, 1,006 checks passed, 0 failed, build OK); PR #106 was
  tested locally by the owner before it was merged on 2026-12-28.
- Issue #99 (split the shared files) is done except step 9: removing the re-exports kept in `src/people.ts` and
  `src/ui/side.ts` for older branches.
- The victory scene is a placeholder; a rendered video of a robot reaching the summit is still planned (owner,
  2026-12-28).
- The earlier design doc had drifted from the code in a few places (see below); the GDD in `docs/gdd/` fixes them.

### Where the earlier design doc and the code disagreed

Section numbers are chapters of the earlier design doc (`docs/design/`, removed on 2026-12-28 and kept in git history).
The GDD in `docs/gdd/` replaced it and states what the code does.

| Topic | Design doc says | Code says |
| --- | --- | --- |
| Building count | §4 headings: "9 Structures", "The 11 Prototype Buildings" | 13 building types (table in §4 already lists 13) |
| Robot Factory limit | §15: "One per city" | One per zone (`FACTORY.perZone = 1`; §4 agrees with the code) |
| Save format | §14: `"version": 5` | `SAVE_VERSION = 8`; versions below 5 are rejected |
| Detection Station staffing | §4 table: max workers `0` and not marked self-running | Self-running (`maxWorkers: 0`), listed as self-running in §16 |
| Map rendering | §9 title and first subsection: "Responsive 2D Canvas", "sector terrain" drawn in 2D | The map is the 3D world seen straight down; the canvas draws information only |
| Co-op | §1: "cooperative mode (2 to 4 players)" | Extra players are bot allies in the same browser; there is no networking |

## Owner Decisions (2026-12-28)

The three questions this scan raised were answered by the owner:

1. **Co-op:** online co-op with other people is still a goal. Bot allies stay, and the architecture should be ready
   for a network layer later.
2. **Victory scene:** the rendered video of a robot reaching the summit is still planned; the placeholder and final
   report are temporary.
3. **Design doc going forward:** the BMAD GDD replaces the current design doc
   (`horizon-shelter-game-design-prototype-specs-gdd.md` and its chapters in `docs/design/`) as the source of truth.
   Done on 2026-12-28: the GDD is in `docs/gdd/` and the old design doc was removed.

---

_Generated using the BMAD Game Dev Studio `gds-document-project` workflow (initial scan, deep level, 2026-12-27;
full rescan after PR #106, 2026-12-28)._
