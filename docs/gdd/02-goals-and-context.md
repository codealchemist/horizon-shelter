# 2. Goals and Context

## Project Goals

1. Ship a complete, winnable solo game: survive to wave 21 and win on a mountain region, with the summit victory video in place of the placeholder screen.
2. Add online co-op with other people (§12), on top of the existing local bot allies.
3. Keep the game free to play in the browser, hosted as a static site on Netlify, with offline play.

How the game is built supports these goals: several AI agents work on it in parallel, so rules live in the headless simulation, every rule has tests, and files are split so parallel changes don't collide.

## Background and Rationale

The game started as a prototype spec covering rules, economy, waves, co-op scaling, state and debugging tools.
It grew through about 100 issues and PRs, many of them written by coding agents coordinated through GitHub labels.
Along the way the workers became robots with batteries, wear and repairs; the map became a 3D world seen from above; land claims, terrain hazards and the mountain victory were added; and bot allies replaced the idea of local multiplayer for now.
The earlier design doc drifted from the code in places (building count, save version, Robot Factory limit, the 2D map, co-op).
This GDD restates the design as it is implemented, fixes those gaps, and records what comes next.

**Owner decisions behind this GDD (2026-12-28):**
- Online co-op with other people is still a goal.
- The rendered video of a robot reaching the summit is still planned for the victory.
- This GDD replaces the earlier design doc.
- The game is classified as strategy, resource management and wave survival.
