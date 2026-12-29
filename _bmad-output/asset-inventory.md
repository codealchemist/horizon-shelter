# Horizon & Shelter: Asset Inventory

**Date:** 2026-12-28

The game ships very few asset files: 3D models, icons and preview images. Sound and most visual effects are made in
code. Total shipped asset size is about 3.6 MB, of which the models are about 3.2 MB.

## 3D models (`public/models/`, glTF binary)

Every model except `scenery.glb` has a `<name>.parts.json` sidecar (part roles: lights, spinning parts, scan beam
start; values: roof height, scaffold tier, robot hip and leg offset). The game refuses a model whose sidecar is missing
or wrong and keeps the procedural fallback from `src/three/models.ts`.

| Model | Size (KB) | Source script | Used for |
| --- | --- | --- | --- |
| `main_shelter` | 349 | `art/main_shelter.py` (Sculta port in `art/sculta/models/`) | Main Shelter |
| `extractor` | 160 | `art/buildings.py` | Material Extractor |
| `generator` | 116 | `art/buildings.py` | Power Plant |
| `warehouse` | 134 | `art/buildings.py` | Fortified Warehouse |
| `engineering` | 178 | `art/buildings.py` | Engineering Hub |
| `defense` | 109 | `art/buildings.py` | Modular Defense |
| `detection` | 160 | `art/buildings.py` | Detection Station (spinning radar) |
| `charging_bay` | 161 | `art/buildings.py` | Charging Bay |
| `repair_shop` | 101 | `art/buildings.py` | Repair Facility |
| `drone_pad` | 110 | `art/buildings.py` | Drone Landing Area |
| `sewer` | 125 | `art/buildings.py` | Sewer System |
| `robot_factory` | 92 | `art/buildings.py` | Robot Factory |
| `truck_depot` | 157 | `art/buildings.py` | Truck Depot |
| `robot` | 74 | `art/robot.py` | Walking utility robot (instanced crowd) |
| `cargo` | 140 | `art/vehicles.py` (Sculta test crate in `art/sculta/models/`) | Cargo drone and crate |
| `drone` | 93 | `art/vehicles.py` | Bot allies' drones (team colour) |
| `truck` | 75 | `art/vehicles.py` | Solar pickup truck |
| `scaffold` | 131 | `art/site.py` | Construction scaffolding (one tier, stacked) |
| `rubble` | 292 | `art/site.py` | Rubble piles for destroyed buildings |
| `scenery` | 387 | `art/scenery_kit.py` | Scattered props (no sidecar) |

Style: low-poly, toon-shaded meshes with ink outlines (high quality setting), vertex colours from one shared palette
(`C` in `art/lib_blender.py`, also generated for Sculta by `art/sculta/palette.py`), glowing "light" parts.

## Procedural content (code, no files)

| Content | Code |
| --- | --- |
| Terrain (mesa, plateau, basin, river, mountains, lakes, geyser craters) | `src/ground.ts`, `src/three/terrain.ts` |
| Sky, clouds, distant mountains | `src/three/terrain.ts` |
| Disaster effects (meteors, lightning, flood water, cracks, rain, snow, embers, dust, steam) and lighting moods | `src/three/fx.ts`, `src/three/world.ts` |
| Fallback models for every building and vehicle | `src/three/models.ts` |
| New land layout and names | `src/regions.ts`, `src/scatter.ts` |
| Sounds (action and phase sounds) | `src/sound.ts` (Web Audio oscillators and noise) |
| Share card for event reports (1080×1350 PNG) | `src/report.ts` |
| UI icons | `@tabler/icons` via `src/icons.ts` |

## Icons and images (`public/`)

| File | Size | Purpose |
| --- | --- | --- |
| `icons/favicon.svg` | 3 KB | Browser tab icon |
| `icons/icon-192.png`, `icons/icon-512.png` | 14 KB, 59 KB | Web app icons |
| `icons/maskable-512.png` | 39 KB | Android maskable icon |
| `icons/apple-touch-icon.png` | 10 KB | iPhone home screen |
| `og-image.jpg` | 112 KB | Link preview (1200×630) |
| `screenshots/overview-wide.jpg` | 149 KB | Install dialog screenshot |

Icons are drawn by `art/make_icons.py`; the preview images come from **Dev → Save share images**.

## Not shipped

- `art/renders/robot_before_after.png` and `docs/captures/*.jpg`: comparison images for reviews.
- `art/out/` (git-ignored): build outputs of the art pipeline.

## Localization

Two languages, English and Spanish, in one file (`src/i18n.ts`, about 1,590 lines). The language choice is stored in
`localStorage` (`hs.lang`). There is no translation tooling.
