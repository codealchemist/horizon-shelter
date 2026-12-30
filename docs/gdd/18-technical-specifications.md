# 18. Technical Specifications

## Platforms

- **Web browser** on desktop (Chrome, Edge, Firefox, Safari) and phones and tablets (Android Chrome, iOS Safari), current versions.
- WebGL is required: the game is 3D and has no 2D-only fallback.
- Phones play in landscape only.
- **Installable web app** (fullscreen, landscape) that starts and plays offline after the first visit.
- Hosted as a static site on Netlify, with deploy previews per pull request; no server, accounts or backend today.

## Performance requirements

Targets set by the owner on 2026-12-28, to be measured:
- 60 FPS on a mid-range laptop at 1080p with High quality on, measured over a full wave with a 3-region city.
- 30 FPS on a mid-range phone in landscape with High quality off, over the same wave.
- First playable screen in under 5 s on a fresh visit over broadband; under 2 s on an installed, offline start.
- The simulation runs in fixed steps (0.25 s; 0.5 s when fast-forwarding and in headless runs) and must stay deterministic enough for headless tests and bot balance runs.

To save work, screens faster than 100 Hz draw about every second frame (60 a second at 120 Hz).
Shadows refresh 20 times a second and the map preview 8.

## Platform-specific details

- **Phones:** landscape lock and fullscreen where the browser allows it (Android); a turn-your-phone screen elsewhere; side panels slide in; High quality off by default.
- **Desktop:** keyboard shortcuts (§5); the Forecast and Goals card remembers its state.
- **Offline:** a service worker caches every file of the build on the first visit; a new deploy replaces the cache.
- **Storage:** saves, language, graphics and sound settings live in the browser's local storage; saves export to and import from JSON files (`horizon-shelter-save`, version `8`).

## Asset requirements

- **3D models:** one model per building type, the robot, the solar truck and the cargo drone, plus a scenery kit; today `20` models, about `3.2 MB` in total.
  Each model ships with a parts description (roles such as lights, spinning parts and beams) that the game requires; a procedural stand-in shows until a model loads.
- **Art source:** models are built by scripts in Blender (main path) or Sculta (alternative), with one shared palette.
- **Icons:** an outline icon set for the interface; app icons for install.
- **Audio:** sound effects are synthesised; the soundtrack for the solo release is the only audio file set, sized to stay playable offline.
- **Victory video:** one rendered video file (§13, §17), sized to stay playable offline.
- **Text:** English and Spanish for every string.

## Development and debug tools

The **Dev tab** exists only in the dev build; players never see it.
- Clock: `0×`, `1×`, `2×`, `5×`, `10×` speed, Skip phase, Next wave, Jump to wave 7.
- Triggers and overrides: any disaster or combined event on demand, warning level `0–3`, player count `1–4` live, forced collapse, resources (`+100` Materials, `+25` Energy, `+3` robots, full Stability), instant build and research.
- Overview camera sliders, disaster effect previews without damage, building colours, theme export, import and reset, a state snapshot, **Save as game defaults** and share images.
- In-page helpers for agents and tests set up a game at any wave and phase and advance it.
- Headless rule tests and bot-played balance runs use the same simulation as the browser.
