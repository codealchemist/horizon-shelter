# Horizon & Shelter: Architecture

**Date:** 2026-12-28
**Scope:** the whole repository (single part), as it is on `master` after PR #106 (issue #99, steps 1–8)
**Scan level:** deep (critical directories read; the largest files read by outline and key functions)

## 1. Executive Summary

The game is a static web app with no backend. One TypeScript object, `GameState`, holds everything about a run. A
headless simulation advances it in fixed steps; three presentation layers read it every frame and never write to it
except through the same sim functions the bots use. This split is the central architectural decision: it lets the
same rules run in the browser, in the Node sim tests and in the bot-played balance runs.

```
             ┌───────────────────── browser frame loop (src/main.ts) ─────────────────────┐
             │                                                                            │
 player ──►  UI (src/ui.ts, src/ui/*)  ──calls──►  sim API (build, repair, setCover, …)   │
 clicks      data-act dispatcher                       │                                  │
             │                                         ▼                                  │
 bots  ────► runBots (src/bots.ts) ───calls──►   GameState (src/state.ts)                 │
             │                                         ▲   │                              │
             │   tick → advanceClock → stepSim ────────┘   │ read only                    │
             │   (src/sim.ts, people.ts, trucks.ts)        ▼                              │
             │                              World3D (src/three/world.ts)  overview + map  │
             │                              Renderer (src/render.ts)      info canvas     │
             │                              Minimap  (src/minimap.ts)     overview corner │
             │                              UI.update every 0.2 s         HUD, panels     │
             └────────────────────────────────────────────────────────────────────────────┘
 Node: sim-tests/*.test.ts and sim-tests/balance.ts import the same sim modules with stubbed localStorage/document.
```

## 2. Technology Stack

| Category | Technology | Version | Why it is used here |
| --- | --- | --- | --- |
| Language | TypeScript | 5.9 | Strict types across sim and UI; `tsc --noEmit` is part of the build |
| Bundler / dev server | Vite | 6.4 | Fast HMR, `?raw` imports for icons, custom plugins (see §9) |
| 3D | Three.js | 0.170 | Overview and top-down map share one scene; GLB models via `GLTFLoader` |
| Icons | @tabler/icons | 3.59 | Outline SVG icons injected where emoji appear in UI strings |
| Audio | Web Audio | browser | Short synthesised tones; no assets to load |
| Tests | tsx + custom harness | 4.23 | Runs the real sim in Node; no Jest/Vitest |
| Hosting | Netlify | | Static `dist/`, cache headers, deploy previews |
| Offline | Service worker | | Precaches the whole build for the installed app |
| Art | Blender (Python), Sculta | Sculta v0.4.7 | Low-poly models exported to GLB with a parts sidecar |

Runtime dependencies are only `three` and `@tabler/icons`. There is no UI framework, state library, physics engine,
ECS or network layer.

## 3. Architecture Pattern

**Simulation-first, single mutable state, immediate-mode presentation.**

- **State:** `GameState` (`src/state.ts`) is a plain JSON-safe object: wave clock, resources, shelter and recovery
  flags, cover order, techs and research, `buildings[]`, `people[]` (robots), `trucks[]`, reports, log, drones,
  defects, regions, claims, holds and victory. Saves serialise it directly (`src/save.ts`).
- **Module-level derived data:** `PLOTS` and `LAND` in `state.ts` are rebuilt from the claimed regions by
  `applyRegions`; `setGroundRegions` (`src/ground.ts`) keeps terrain math in step.
- **Simulation:** plain functions that take `(s: GameState, dt)` and mutate `s`. No classes, no events; order is fixed
  in `stepSim` (§5).
- **Commands:** player and bot actions are ordinary exported functions (`build`, `repair`, `demolish`, `startResearch`,
  `setCover`, `claimLand`, `assignJob`, `orderCharge`, `sendPickup`, `shelterHere`, …). Every order to a robot passes
  `orderArrives` (`src/orders.ts`), which is where lightning-storm signal loss is applied.
- **Presentation:** `World3D`, `Renderer`, `Minimap` and `UI` read the state each frame (UI every 0.2 s) and redraw.
  Views keep their own caches (instanced meshes, label elements) keyed by building uid and robot id.
- **Headless boundary:** `sim.ts`, `people.ts`, `state.ts`, `bots.ts` (and `trucks.ts`, `regions.ts`, `ground.ts`,
  `scatter.ts`, `config.ts`) must not import DOM, `ui`, `render`, `icons` or Vite-only `?raw` modules.

## 4. Data Architecture (game state)

There is no database. The data model is the TypeScript interfaces in `src/state.ts` and the definitions in
`src/config.ts`.

| Entity | Defined in | Key fields |
| --- | --- | --- |
| `GameState` | `state.ts` | `mode`, `playersCount`, `botAllies`, `speed`, `wave{number,durationSec,elapsedSec,phase,events,revealedAt,warnLevel}`, `resources{materials,baseEnergy,stability}`, `shelter{minSurvivors,inRecoveryMode,…}`, `cover`, `unlockedTechs`, `activeResearch`, `buildings`, `people`, `trucks`, `reports`, `drones`, `defects`, `regions`, `frontier`, `claims`, `holds`, `victory` |
| `Building` | `state.ts` | `uid`, `type`, `sector`, `slotIndex`, `hp/maxHp`, `progress`, `workers/present`, `repairing`, `spares`, `charging[]`, `make`, `defect`, `reinforced`, `emergency`, `cargo[]`, `builtBy` |
| `Person` (a robot) | `state.ts` | `id`, `job`, `dest{kind,uid}`, `at`, `inside`, `x/y`, `battery`, `wear`, `damage`, `toughness`, `injured`, `rescue`, `pickup`, `hauling`, `carrying`, `cargo`, `service`, `chargeOrder`, `parked`, `untilFlat`, `noSignal`, `orders[]` |
| `Truck` | `state.ts` | `id`, `zone`, `x/y`, `pickup`, `hauling`, `to`, `liftT`, `waiting` |
| `Plot` | `state.ts` | `sector`, `slotIndex`, `x/y`, `region?`, `mountain?`, `tags[]` |
| `Region` | `regions.ts` | grid cell `gx/gy`, `climate`, `features[]`, 16 plots with tags, generated name |
| `Report` | `state.ts` | wave, events, warning level and lead times, people/structures/mitigation/resources breakdowns, prosperity before/after, score, grade, tips |
| `BuildingDef`, `TechDef`, `DisasterDef` | `config.ts` | costs, energy, build times, worker caps, HP, per-zone limits, research costs, disaster damage profiles |

**Persistence**

| Key (`localStorage`) | Content |
| --- | --- |
| `hs.save.1`–`hs.save.3`, `hs.save.auto` | `{ format: "horizon-shelter-save", version: 8, savedAt, state }` |
| `hs.lang` | `en` or `es` |
| `hs.theme` | Graphics and Dev settings (`src/theme.ts`) |
| `hs.sound` | sound on/off and volume, kept apart from the theme |
| `hs.forecastExpanded` | Forecast and Goals card expanded or collapsed (desktop, `src/ui/forecast.ts`) |

Old saves are upgraded in `fromSaveFile` by merging over a fresh state; saves below version 5 (before robots) and from
newer versions are rejected.

## 5. Simulation Loop

`src/main.ts` runs `requestAnimationFrame`. Real time is capped at 0.1 s per frame. While any modal is open the game
time delta is 0, so the clock, events, bots and animations all stop.

`tick(s, dt)` scales by `s.speed` and calls `advanceClock`, which runs `stepSim` in 0.25 s steps (0.5 s for fast
forward and headless runs). Each step, in order:

1. Advance `time` and the wave clock; work out the phase from the wave fraction.
2. Reveal the forecast when the sensors allow (`sensorForecast`); remember the best warning level.
3. At the start of the impact phase, `beginImpact`; then one `impactPulse` every 2.5 s across the impact phase.
4. At the end of the impact, `endImpact` (finalises the event report).
5. Debug-triggered (manual) impacts run their own pulses outside the wave clock.
6. Start the next wave when the wave time is up (`startWave`: new events, claims, frontier refill).
7. `updatePeople` (robots: orders, movement, jobs, batteries, rescues, pickup, repair queue, sheltering, damage).
8. `updateTrucks`, `updateDrones`, `updateDefects`, `updateHazards` (eruptions, rockslides).
9. `syncBuildings` (who is on site, crew output), then `economy` (energy ratio, production, construction, repairs,
   research, factory, stability regen).
10. Collapse check (`collapse` when stability is 0), then `updateHolds` (victory progress).

Bots (`runBots`) run after `tick` in the browser, taking one decision every `9 s / bots` of game time.

## 6. Game Systems (component overview)

| System | Main code | Summary |
| --- | --- | --- |
| Waves and phases | `sim.ts`, `config.ts` (`PHASES`, `waveDuration`, `WAVE_INTRO`, `combinedEventCount`) | Four phases; 600/720/840/900 s waves; combined events from wave 7 |
| Disasters and damage | `sim.ts` (`impactPulse`), `config.ts` (`DISASTER_DEFS`, `IMPACT`) | Damage pulses; mitigation stack (climate tech → domes → `eng_1` → hubs → forecast) |
| Early warning | `sim.ts` (`sensorForecast`, `forecast`, `warningLevel`) | Levels 0–3 from Detection Stations and `det_*` techs |
| Economy and energy | `sim.ts` (`economy`, `energy`, `materialRate`, `incomeCapacity`) | Production by crew performance × power ratio × HP |
| Construction and repair | `sim.ts` (`build`, `repair`, `repairCost`), `crews.ts` (`joinRepair`, crews) | Crews of up to 4; emergency repairs during strikes |
| Research | `sim.ts` (`startResearch`, `researchSpeed`, `researchBonus`) | One tech at a time, only in the Engineering Hub |
| Robots | `people.ts` (each turn's steps), `batteries.ts`, `crews.ts`, `movement.ts`, `damage.ts` | Jobs, walking, batteries and charging, spares, rescues, wear and breakdowns, damage, death |
| Take cover and shelter | `cover.ts` (`mustCover`, `inCoverArea`), `crews.ts` (`shelterHere`), `sim.ts` (`setCover`) | Cover only in threatened areas; places and protection per building |
| Lost signal | `orders.ts` (`orderArrives`, `hasSignal`), `config.ts` (`SIGNAL`) | 10% chance an order is lost in a lightning storm |
| Repair Facility and pickup | `pickup.ts` (`needPickup`, `sendPickup`, `joinQueue`, `repairQueue`) | Damaged robots are carried; queue with damaged-first priority |
| Truck depots | `trucks.ts` | Automatic pickup per zone; trucks avoid struck areas |
| Cargo drones | `drones.ts` (`updateDrones`, `neededCargo`) | Deliveries every 8–14 h; robots carry crates to the shelter |
| Defense domes and sewers | `domes.ts` (`coverageAt`, `domesOver`), `state.ts` (`sewerGuard`) | Domes cut damage (not floods); sewers guard their zone from floods |
| Defects | `sim.ts` (`updateDefects`, `breakDown`) | 1–2 breakdowns per 3–6 waves on self-running buildings |
| Collapse and recovery | `sim.ts` (`collapse`, `regroup`) | Only struck districts fall; recovery mode bonuses |
| New land | `regions.ts`, `state.ts` (`applyRegions`, `refillFrontier`, `claimRegion`), `sim.ts` (`claimLand`, `updateHazards`) | Seeded regions, plot traits, reinforced builds, hazards |
| Victory | `sim.ts` (`goalProgress`, `updateHolds`, `win`), `ui/goal.ts` | Mountain claim + hold from wave 21 |
| Event reports | `report.ts`, `ui/report.ts` | Score and grade, prosperity, lessons, PNG share card |
| Bot allies | `bots.ts` | Task split by bot count; priority list; solo autopilot for balance |
| Saves | `save.ts` | Slots, autosave each wave and on menu open, JSON export/import |

A fuller catalog, including UI panels and 3D pieces, is in [component-inventory.md](./component-inventory.md).

## 7. Presentation Layer

### 7.1 3D world (`src/three/`)

- `World3D` (`world.ts`, about 1,410 lines) is loaded with a dynamic `import()` after the UI starts. It owns the
  WebGL renderer, scene, cameras, lights and label layer.
- **Overview:** a low, wide-angle perspective camera framing the starting land, with sky, clouds, mesas and mountains.
  Camera framing is driven by theme values (perspective, angle, look, zoom and moves), adjustable in the Dev tab.
- **Map:** the same scene drawn with an orthographic camera straight down, following the 2D canvas camera
  (`setMapView(renderer.cam)`), without sky and haze. While the map is open, a small low-frame-rate "old TV" preview of
  the overview draws in the side panel (`setPreview`).
- Each frame `draw(state, dt, time)` syncs buildings (scaffolding while building, leaning and smoke when damaged,
  rubble when destroyed), robots (instanced crowd), trucks, cargo drone and crates, ally drones, coverage domes, scan
  beams, risk holograms, steam, labels and the lighting mood of active disasters (`fx.ts`).
- **Models:** `buildingModels.ts` and `modelParts.ts` load `public/models/<type>.glb` with its `<type>.parts.json`
  sidecar (`partsFormat.ts` validates it). Until a model loads, or if the sidecar fails its checks, the procedural model
  from `models.ts` is shown and every problem is logged. Light parts keep their glow; other meshes get a toon material.
- **Terrain and scenery:** `terrain.ts` builds the height field from `ground.ts`; `scenery.ts` draws the props that
  `scatter.ts` places, one instanced batch per part.

### 7.2 Information layer (`src/render.ts`)

A transparent 2D canvas over the 3D map. It owns the map camera (one area at a time, clamped, pan, zoom, pinch) and
the taps, and draws only information: free plots, progress rings, health bars, badges, power lines, coverage, risk
areas, the selection and robot markers (damaged, flat, low or charging battery, no signal). Map coordinates match the
3D world with no projection because the 3D map is orthographic.

### 7.3 HTML UI (`src/ui.ts`, `src/ui/`)

- `UI` holds UI state (view, selection, open modal, tabs, filters) and writes HTML strings into fixed containers from
  `index.html` (`#hud`, `#phasebar`, `#viewbar`, `#forecast`, `#tabs`, `#panel`, `#modal`, …).
- All clicks are delegated: elements carry `data-act="act:arg"`. `UI.onClick` hands them to `runAction`
  (`src/ui/actions/index.ts`), which looks the action name up in the per-area tables in `src/ui/actions/` (`build`,
  `dev`, `graphics`, `map`, `menu`, `robot`). Keyboard shortcuts are rows in `SHORTCUTS` (`src/ui/keys.ts`): Esc,
  number keys 1–5 for the five starting areas, B for building badges.
- The header is `src/ui/hud.ts`, the main menu `src/ui/menu.ts`, the modal list `src/ui/modals.ts`, the side panel's
  tabs `src/ui/sidePanel.ts` with one file per tab in `src/ui/side/` (and one per building type in
  `src/ui/side/buildings/`).
- Info panels (`src/ui/panels/*.ts`) are pure functions of an `InfoCtx` and share helpers from `src/ui/helpers.ts`
  (`mxFrame`, `stackBar`, `meter`, `sparkline`, `miniBars`, `chip`, `tabsRow`, `filterRow`, `ruleCards`).
- `iconize` (`src/icons.ts`) swaps emoji for Tabler SVG icons when HTML is written. Text comes from `src/i18n.ts` (EN
  and ES side by side, grouped by panel).
- Sounds are asked for in `src/ui/actions/` for player actions; `waveSounds` in `src/sound.ts` is polled each frame for phase
  changes.

## 8. Rules and Balance Configuration

`src/config.ts` is the single home for numbers: starting values (`START`, `CAPS`, `COOP`), threat, phases, building
definitions, defects, production, techs and research, warning, disasters, impact pulses, world and plot layout,
regions, reinforced builds, mountain and victory, terrain hazards, shelter places and protection, robot movement,
injury, repair, clock, battery, wear, drones and defense. Rule texts in the UI read their numbers from config through
`{n}` placeholders, and UI numbers that the sim computes call the exported sim function instead of re-deriving it.

## 9. Build, Dev Server and Deployment

- `vite.config.ts` adds dev-server-only endpoints: `POST /__dev/theme-defaults` (writes `src/theme.defaults.json`
  without reloading the page) and `POST /__dev/share-image?name=og|wide` (writes the link-preview and install
  screenshots into `public/`). At build time it fills the site URL into the preview tags (`SITE_URL`, else Netlify's
  `URL`) and writes `dist/sw.js` from `src/sw.js` with the build version and the full file list.
- The service worker precaches every file of the build; pages are network-first, everything else cache-first; old
  caches are dropped on activate. It is registered only in production builds.
- `netlify.toml` builds with `npm run build`, publishes `dist/`, pins Node 22, and sets cache headers (`sw.js`,
  `index.html` and the manifest never stale; hashed assets immutable; models revalidated daily).

Details: [deployment-guide.md](./deployment-guide.md).

## 10. Testing Strategy

- **Sim tests** (`sim-tests/*.test.ts`, run by `sim-tests/run.ts` through `tsx`): build small cities in Node, trigger
  disasters on purpose and check rules. Topics: badges, buildings, collapse, cover, domes, graphics settings, install,
  land, map input, mechanics, models (every shipped GLB and sidecar), navigation, pickup, robots, scenery, signal, soil,
  sound, structure (the file layout rules in `CLAUDE.md`, and that every button has a handler), trucks, victory. `sim-tests/setup.ts` stubs `localStorage` and `document` and holds the pass/fail counters.
- **Balance runs** (`sim-tests/balance.ts`): whole bot-played games; collapses per wave; `--trace` for one game wave by
  wave. Used to compare rule versions, not to measure human difficulty.
- **One command:** `npm run check` (types, tests, build; failures only). On 2026-12-27, before PR #106, it reported
  1,006 passed, 0 failed; PR #106 added the structure test, and the owner tested PR #106 locally before merging it.
- **Browser checks:** agents use the `horizon-shelter` preview (port 5178) and the `hs.dev` helpers; Netlify deploy
  previews are for the owner's manual tests.
- There is no unit-test framework, no browser end-to-end suite and no CI job that runs the tests on PRs (the only
  workflows are Copilot setup and Copilot assignment).

## 11. Constraints and Risks for New Work

- **Headless rule:** new sim code must stay DOM-free, or the sim tests and balance runs break.
- **Shared files:** issue #99 split the files that caused most merge conflicts between parallel agent PRs (side panel,
  clicks and keys, robots, design doc). `CLAUDE.md` ("Keeping changes apart") has the rules that keep them apart.
  `src/people.ts` and `src/ui/side.ts` still re-export the split files for older branches; removing those re-exports
  is step 9 of issue #99, still open.
- **Large files:** `src/i18n.ts` (about 1,590 lines), `src/three/world.ts` (about 1,410), `src/sim.ts` (about
  920), `src/state.ts` (about 790).
- **Single-threaded sim:** the sim runs on the main thread with the renderer; fast-forward and bot runs share it.
- **No networking yet:** "co-op" is local bots. Online co-op with other people is still a goal (owner, 2026-12-28), so
  new systems should keep all rules in the headless sim and all changes going through the command functions, which
  is what a later network layer would need. Real multiplayer still needs a decision on who owns the state.
- **Naming debt:** robots are still `Person`, `people`, `injured` in code; user-facing text must say robots.
- **3D is required:** there is no 2D-only fallback if WebGL fails.
