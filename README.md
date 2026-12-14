# Horizon & Shelter — prototype

Wave-based urban survival / resource management prototype. Spec: [horizon-shelter-game-design-prototype-specs-gdd.md](horizon-shelter-game-design-prototype-specs-gdd.md).

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build to dist/
```

## Code map

| File | What it holds |
| --- | --- |
| `src/config.ts` | **All balance numbers** (GDD values marked `[GDD]`) and map layout |
| `src/state.ts` | Game state, plots, derived values (clock, fatigue, beds, airport, plane pose), canonical snapshot |
| `src/sim.ts` | Simulation: energy, waves/phases, construction, research, disasters, injuries, collapse |
| `src/people.ts` | Individual people: jobs, shifts, rest, homes, fatigue hazards, walking, taking cover, shelter/clinic capacity, defense coverage, injuries, airport arrivals and departures |
| `src/report.ts` | Event reports: scoring, prosperity, lessons, shareable PNG card |
| `src/save.ts` | Save slots, autosave, JSON export/import |
| `src/bots.ts` | Co-op bot allies |
| `src/render.ts` | Canvas 2D map of one area at a time (areas, camera lock, pan/zoom/pinch), buildings, disaster FX |
| `src/theme.ts` | Graphics / Dev theme (asset modes, colors, layers), persisted to localStorage |
| `src/ui.ts` | HUD + info panels, forecast, menu (saves), report modal, Build / Research / Reports / Log / Debug / Graphics panels |
| `src/i18n.ts` | English + Spanish strings |
| `src/three/world.ts` | 3D overview (Three.js, display-only): syncs buildings, people, drones, coverage domes, scan beams, risk holograms; tap a sector to open the map |
| `src/three/terrain.ts` | Height field (mesa, raised center, river basin), sky, clouds, mountains |
| `src/three/models.ts` | Procedural low-poly building models, scaffolding, rubble, drones |
| `src/three/fx.ts` | Disaster effects (meteors, lightning, flood water, cracks, rain/snow/embers/dust) and lighting mood |

`window.hs.state` exposes the live state in the browser console.
