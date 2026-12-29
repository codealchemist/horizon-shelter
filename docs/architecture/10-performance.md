# 10. Performance

## Targets (GDD §18)

| Target | Device | Settings |
| :---- | :---- | :---- |
| 60 FPS over a full wave with a 3-region city | mid-range laptop, 1080p | High quality on |
| 30 FPS over the same wave | mid-range phone, landscape | High quality off |
| First playable screen under 5 s | fresh visit, broadband | — |
| First playable screen under 2 s | installed, offline | — |

The reference laptop and phone are not named yet `[ASSUMPTION]`: epic 4 names them before measuring.

## Budget per frame

- At 60 FPS a frame has about 16 ms; at 30 FPS about 33 ms.
- The sim runs at most a few 0.25 s steps per frame at normal speed, so its cost is small next to rendering; fast-forward is a dev tool and has no target `[ASSUMPTION]`.
- `UI.update` runs every 0.2 s and the minimap every 0.1 s, not every frame; new UI work keeps to those timers.

## Strategies already in the code

- Instanced meshes for robots (`three/crowd.ts`) and scenery (`three/scenery.ts`).
- High quality switch: shadows, ink outlines and full resolution; off by default on phones.
- The map preview of the overview draws at a low frame rate and resolution.
- `World3D` loads after the UI by dynamic import, so the menu shows before Three.js arrives.
- Models are small GLBs (about 3.2 MB for 20) with procedural stand-ins while they load.

## Rules for new work

- Measure before optimising: epic 4 adds a frame-time readout (sim, 3D, canvas, UI) to the Dev tab `[ASSUMPTION]`.
- No per-frame allocation of large arrays or new Three.js materials in `World3D.draw`; reuse caches keyed by id.
- No layout-forcing DOM reads in the frame loop; HTML is written on the UI timer.
- A change that adds draw calls per building or per robot says so in its PR, with a measurement on the phone setting.
- Online co-op: the host sends deltas at a fixed low rate and the client interpolates; the host's frame budget includes encoding, so delta encoding works on changed entities only.

## Loading

- First visit: HTML, the JS bundle and Three.js, then models; video and music are not part of it.
- Installed: everything from the service worker cache, so the start is limited by parsing and the first frame.
