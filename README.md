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
| `src/state.ts` | Game state, plots, derived values, canonical snapshot |
| `src/sim.ts` | Simulation: energy, waves/phases, construction, research, disasters, collapse |
| `src/bots.ts` | Co-op bot allies |
| `src/render.ts` | Canvas 2D map, camera (pan/zoom/pinch), buildings, disaster FX |
| `src/theme.ts` | Graphics / Dev theme (asset modes, colors, layers), persisted to localStorage |
| `src/ui.ts` | HUD, forecast, Build / Research / Log / Debug / Graphics panels |
| `src/i18n.ts` | English + Spanish strings |

`window.hs.state` exposes the live state in the browser console.
