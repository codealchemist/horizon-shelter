# Horizon & Shelter: Component Inventory

**Date:** 2026-12-28

This catalog lists the game's content (buildings, disasters, techs, robots), its systems, its UI panels and its 3D
pieces, with the file that owns each. Numbers come from `src/config.ts` on `master`.

## 1. Buildings (13 types)

"Self-running" means `maxWorkers: 0`: it works without a crew once built (crews still build and repair it).

| Type id | Name | Cost | Energy | Build | Crew | HP | Places / protection | Limit | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `main_shelter` | Main Shelter | pre-placed | +10 | — | 2 | 100 | 20 / 100% | 1 | Never falls; vault keeps 100 Materials safe; 4 charging plugs, 3 spares; scavenging crew |
| `extractor` | Material Extractor | 50 | −5 | 16 s | 2 | 100 | 2 / 30% | | Materials by crew; +25% Lowlands; +40% on ore plots |
| `generator` | Power Plant | 70 | +25 | 20 s | self | 100 | 2 / 30% | | +20% North Ridge; +25% with `pwr_1`; +50% geothermal |
| `warehouse` | Fortified Warehouse | 60 | −2 | 18 s | self | 120 | 2 / 50% | | +150 storage; protects 50% of stock |
| `engineering` | Engineering Hub | 80 | −10 | 22 s | 2 | 100 | 2 / 30% | | Speeds works; all research happens here |
| `defense` | Modular Defense | 65 | −8 | 18 s | self | 140 | 4 / 80% | | Dome radius 300; cuts damage up to 80% (3 domes) or 90% (4+); not floods |
| `detection` | Detection Station | 90 | −15 | 24 s | self | 90 | 2 / 30% | | Needed for `det_*` techs and warnings |
| `charging_bay` | Charging Bay | 75 | −6 | 20 s | self | 100 | 4 / 60% | | 3 plugs, 20% faster charging, +1 spare; never breaks down |
| `repair_shop` | Repair Facility | 85 | −6 | 20 s | self | 100 | 2 / 30% | | 3 stations; repairs damaged robots, resets wear |
| `drone_pad` | Drone Landing Area | 95 | −6 | 24 s | self | 110 | 2 / 30% | 1 in the city | Cargo drone every 8–14 h; holds 3 crates |
| `sewer` | Sewer System | 70 | −4 | 20 s | self | 120 | 2 / 70% | | Flood guard in its zone: 75% with one, 90% with two or more |
| `robot_factory` | Robot Factory | 110 | −8 | 26 s | 1 | 110 | 2 / 30% | 1 per zone | One robot per 16 h of work, 80 Materials each, needs a free place |
| `truck_depot` | Truck Depot | 90 | −6 | 22 s | self | 100 | 0 / 0% | 1 per zone | Up to 2 solar trucks (50 Materials, 8 h each) for robot pickup |

Modifiers: co-op build cost ×0.9; reinforced ×1.6 cost and ×1.4 HP (forced on acid plots); mountain area ×1.3 cost.

## 2. Disasters (6 types)

| Id | Target sectors | HP damage | Off-sector | Stability | Stock lost | Vulnerable (×1.6) | Power penalty | Climate |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `earthquake` | center, perimeter | 74 | 35% | 35 | — | Warehouse, Charging Bay | — | no |
| `flood` | lowlands, perimeter | 81 | — | 27 | 35% | Extractor | — | no |
| `meteor_shower` | north_ridge, perimeter | 94 | 10% | 30 | 20% | — | — | no |
| `lightning_storm` | north_ridge, center | 61 | 10% | 24 | — | Generator, Detection | −40% | no |
| `heatwave` | lowlands, north_ridge | 27 | — | 57 | — | Generator | −15% | yes |
| `blizzard` | perimeter, north_ridge | 54 | 10% | 46 | — | Extractor, Defense | −10% | yes |

Introduction order: waves 1–2 earthquake and flood, 3–4 meteor shower and lightning storm, 5–6 heatwave and blizzard;
combined events from wave 7 (×0.7 each). Terrain hazards on claimed land: geyser eruptions and rockslides.

## 3. Research (8 techs, 3 branches)

| Id | Effect | Cost | Time | Needs standing |
| --- | --- | --- | --- | --- |
| `det_1` | Warning level 1: disaster known ~95 s before impact | 90 | 70 s | Detection Station |
| `det_2` | Level 2: forecast from 55% wave time left, risk areas shown | 160 | 100 s | Detection Station |
| `det_3` | Level 3: forecast from the start of the wave | 240 | 140 s | Detection Station |
| `eng_1` | −25% building damage | 100 | 70 s | Engineering Hub |
| `eng_2` | +40% build and repair speed | 170 | 100 s | Engineering Hub |
| `eng_3` | ×2 recovery (robots salvaged, stability regen) | 240 | 140 s | Engineering Hub |
| `pwr_1` | +25% generator output | 110 | 70 s | Power Plant |
| `pwr_2` | −35% stability loss from heatwaves and blizzards | 180 | 100 s | Power Plant |

Known forecasts also cut damage by 10% / 18% / 28% at levels 1 / 2 / 3.

## 4. Robots and vehicles

| Actor | Code | Behaviour |
| --- | --- | --- |
| Robot (`Person`) | `people.ts`, `state.ts` | Job, walking (55 u/s), battery (24 h of work), charging, spares, wear (breakdowns after 72 h), damage and toughness, injury/death, take cover, lost signal |
| Helper roles | `batteries.ts`, `pickup.ts`, `crews.ts` | Rescue (bring a spare), pickup and haul (carry a damaged robot), cargo carrier (crate to shelter), repair crews, emergency crews |
| Solar truck | `trucks.ts` | 110 u/s, never damaged, no battery, serves one zone, avoids struck areas |
| Cargo drone | `drones.ts` (`updateDrones`) | Lands on the pad with the most needed supply: batteries, Materials or repair parts |
| Bot ally drones | `bots.ts`, `three/world.ts` | Show where each bot acts; numbered, team-coloured |

## 5. Game systems

| System | Owner | Public entry points |
| --- | --- | --- |
| Wave clock and phases | `sim.ts` | `tick`, `advanceClock`, `startWave`, `skipPhase` |
| Disasters and reports | `sim.ts`, `report.ts` | `triggerManual`, `activeEvents`, `startReport`, `finalizeReport`, `prosperity` |
| Early warning | `sim.ts` | `forecast`, `warningLevel` |
| Energy and economy | `sim.ts` | `energy`, `materialRate`, `incomeCapacity`, `stabilityRegen`, `worksSpeed` |
| Construction and repair | `sim.ts`, `crews.ts` | `build`, `canBuild`, `repair`, `repairCost`, `demolish`, `demolitionRefund`, `joinRepair` |
| Research | `sim.ts` | `startResearch`, `techAvailable`, `researchSpeed`, `researchBonus` |
| Crews and jobs | `crews.ts` | `assignJob`, `unassignJob`, `trimCrew`, `workerCap`, `workingCounts` |
| Batteries | `batteries.ts` | `orderCharge`, `orderSpare`, `setUntilFlat`, `backToWork`, `chargePlugs`, `rechargeBatteries` |
| Pickup and repair queue | `pickup.ts` | `needPickup`, `pickupHelpers`, `sendPickup`, `sendPickups`, `repairQueue`, `leaveQueue`, `nearestFacility` |
| Maintenance | `maintenance.ts`, `pickup.ts` | `sendForService`, `serviceWorn`, `serviceCandidates`, `freeStations` |
| Take cover and shelter | `sim.ts`, `cover.ts`, `crews.ts` | `setCover`, `shelterHere`, `restartWorker`, `mustCover`, `coverException`, `shelterCounts` |
| Lost signal | `orders.ts` | `orderArrives`, `hasSignal`, `signalLeft` |
| Defense coverage | `domes.ts` | `coverageAt`, `domesOver`, `defenseRadius` |
| Collapse and recovery | `sim.ts` | `collapse`, `regroup` |
| New land | `regions.ts`, `state.ts`, `sim.ts` | `generateRegion`, `frontierCells`, `applyRegions`, `refillFrontier`, `claimLand`, `regionName` |
| Victory | `sim.ts` | `goalProgress`, `wavesSurvived`, `holdNeeded` |
| Bots | `bots.ts` | `runBots`, `decide`, `botTasks`, `playerCover` |
| Saves | `save.ts` | `saveSlot`, `loadSlot`, `slotInfo`, `exportGame`, `importGame`, `fromSaveFile` |
| Sound | `sound.ts` | `sound.play(name)`, `waveSounds.update/reset`, settings |

## 6. UI components

### Fixed page areas (`index.html`)

`#hud` (resources and clock), `#phasebar`, `#map` (info canvas), `#world3d` (WebGL), `#world-labels`, `#viewbar`
(area buttons), `#minimap`, `#impact-clock`, `#banner`, `#ticker`, `#signal-note`, `#pip-slot` (overview preview),
`#forecast` (Forecast and Goals card), `#tabs`, `#panel`, `#modal`, `#drawer-scrim`, `#rotate` (turn your phone).

### Panels and modals

| Component | File | Contents |
| --- | --- | --- |
| HUD, menu, modals | `ui.ts`, `ui/hud.ts`, `ui/menu.ts`, `ui/modals.ts`, `ui/keys.ts` | Header blocks that open info panels; main menu with saves, install, version; Forecast and Goals card; key shortcuts |
| Info panel frame | `ui/helpers.ts` (`mxFrame`) | Headline + chips, one "what to do now" line, tabs (Overview, list, How it works) |
| Materials panel | `ui/panels/materials.ts` | Stock, cap, producers, losses |
| Energy panel | `ui/panels/energy.ts` | Sources, consumers, ratio |
| Stability panel | `ui/panels/stability.ts` | Gauge, regen, drains |
| Wave panel | `ui/panels/wave.ts` | Timeline, phases, warning levels, past waves |
| Population panel | `ui/panels/population.ts` | Robots, places, batteries, wear, maintenance |
| Build tab | `ui/side/` (`plot`, `building`, `buildings/`, `crew`, `robot`, `pickup`) | Plot panel (build list, traits, reinforced toggle); building card (HP, chips, facts, Work crew card, robot list, crew orders, Repair card, Demolish with confirmation); robot panel; pickup list |
| Research tab | `ui/side/research.ts` | Tech tree, current research and bonus, warnings |
| Reports tab, Log tab | `ui/side/reports.ts` | Past event reports; event log |
| Graphics tab | `ui/side/graphics.ts` | Switches (high quality, automatic overview, building badges), effect strength, sound |
| Dev tab (dev build only) | `ui/side/dev.ts` | Speed, wave jumps, disaster triggers, cheats, camera sliders, effect previews, colours, save defaults, share images |
| Event report | `ui/report.ts` | Summary, Damage, People, History tabs; share card |
| Offered land | `ui/land.ts` | Region cards with features and plot traits; claim buttons |
| Goals and victory | `ui/goal.ts` | Goal rows, progress ring, victory screen and final report |

### Shared UI helpers

`stackBar`, `meter`, `sparkline`, `miniBars`, `chip`, `tabsRow`, `filterRow`, `insight`, `ruleCards`, `trendDelta`,
`pStatus` (all in `src/ui/helpers.ts`); `iconize`, `ic`, `iconImage` (`src/icons.ts`); `t` (`src/i18n.ts`).

## 7. Rendering components

| Component | File | Role |
| --- | --- | --- |
| `World3D` | `three/world.ts` | Scene, overview and map cameras, per-frame sync, labels, preview, capture |
| Terrain | `three/terrain.ts`, `ground.ts` | Height field (mesa, plateau, basin, river, regions), sky, clouds, mountains |
| Building models | `three/buildingModels.ts`, `three/modelParts.ts`, `three/partsFormat.ts` | GLB + sidecar loading and checks |
| Fallback models | `three/models.ts` | Procedural low-poly versions of every model |
| Crowd | `three/crowd.ts` | Instanced robots with status colours, beacons and poses |
| Effects | `three/fx.ts` | Meteors, lightning, flood water, cracks, rain/snow/embers/dust, lighting moods |
| Scenery | `three/scenery.ts`, `scatter.ts` | Seeded props, instanced per part |
| Info canvas | `render.ts` | Map camera, taps, badges, rings, bars, markers, coverage, risk |
| Battery markers | `batteryMarkers.ts` | Shared battery icons and charging rows |
| Minimap | `minimap.ts` | All land at low resolution; taps fly the overview |

## 8. Reuse guidance for new features

- New rule numbers go in `config.ts`; rule texts read them through `{n}` placeholders.
- A UI number the sim computes should call the exported sim function (for example `energy`, `materialRate`,
  `stabilityRegen`, `coverageAt`), never a copy of the formula.
- New info panels use `mxFrame` and the helpers above; new icons need an `EMOJI_ICON` entry.
- New robot orders must go through `orderArrives` so lost signal applies.
- New 3D art goes through the Blender or Sculta pipeline with a sidecar; keep a procedural fallback in `models.ts`.
