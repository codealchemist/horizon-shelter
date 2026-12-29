# 1. Project Context

## What exists

The game is a brownfield project: it is playable from wave 1 to the summit victory, solo or with 1 to 3 bot allies in the same browser (GDD §12, §19).
The code is about 13,000 lines of TypeScript in `src/`, plus headless tests in `sim-tests/` and 3D model scripts in `art/`.
There is no starter template to apply: every stack decision below is already made by the code unless it says otherwise.

## Requirements that drive the architecture

From the GDD (v1.0, 2026-12-28):
- **Platforms:** current desktop and mobile browsers with WebGL; phones in landscape; installable and playable offline after the first visit (§18).
- **Performance:** 60 FPS on a mid-range laptop at 1080p with High quality; 30 FPS on a mid-range phone with High quality off; first playable screen under 5 s fresh and under 2 s installed (§18).
- **Simulation:** fixed steps, deterministic enough for headless tests and bot balance runs (§18).
- **Saves:** browser storage, JSON export and import; no save from the current version may fail to load after an update (§16, §20).
- **Languages:** every string in English and Spanish (§16, §20).
- **Victory video:** 20–40 s, the game's robot and landscape, skippable, offline (§13, §17).
- **Soundtrack:** in scope for the solo release, with its own volume, offline (§17, epic 4).
- **Online co-op:** 2–4 people in one shared city; anyone gives any order; the Log names who did what; bots fill empty and abandoned seats; the host shares a link or code; the host's browser keeps the save (§12).
- **Cost:** a free game on a static host; no paid central server, accounts, analytics or cloud saves (§2, §21).
- **Development:** several AI agents change the code in parallel, so rules live in the headless sim, every rule has tests, and shared files are split (§2, `CLAUDE.md`).

## Complexity drivers

- **Individual robots:** every robot walks, works, charges, wears out and shelters, so the state has many small entities that change every step.
- **Fixed-step sim on the main thread:** fast-forward, bots and rendering share one thread on phones.
- **Online co-op** is the only new system that changes the architecture; the solo epics add content inside the current shape.

## Out of scope for this architecture

Competitive play, accounts, cloud saves, leaderboards, analytics, gamepads, portrait play and a 2D fallback (GDD §21).
