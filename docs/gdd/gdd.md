---
title: Horizon & Shelter - Game Design Document
game_type: Strategy, resource management and wave survival
platforms: Web browser (desktop and phones in landscape), installable offline web app
created: 2026-12-28
updated: 2026-12-28
status: v1.0
---

# Horizon & Shelter - Game Design Document

**Author:** Bert
**Game Type:** Strategy, resource management and wave survival
**Target Platform(s):** Web browser on desktop and phones (landscape), installable as an offline web app

This GDD is the canonical source of truth for the game's design.
It replaces the earlier design doc (`horizon-shelter-game-design-prototype-specs-gdd.md` and `docs/design/`), which stays in git history.
It was written with the BMAD Game Dev Studio `gds-gdd` workflow from the old design doc, the code on `master` after PR #106, the BMAD current-state docs in `_bmad-output/` and the owner's decisions.

Each section is its own file, so two changes to different sections don't conflict.
When a mechanic or a panel changes, update the section file that describes it, not this index.
"§7" in the text means section 7.
Numbers in this GDD mirror `src/config.ts`; if they ever disagree, fix whichever is wrong and say so in the PR.

**Format:** one sentence per line, and no line longer than 300 characters.
Give a mechanic that needs more than a few words its own bullet instead of a long table row.

| § | Section | Template part |
| ---: | :---- | :---- |
| 1 | [Executive Summary](01-executive-summary.md) | Executive Summary |
| 2 | [Goals and Context](02-goals-and-context.md) | Goals and Context |
| 3 | [Core Gameplay](03-core-gameplay.md) | Pillars, core loop, win and loss |
| 4 | [Game Mechanics](04-game-mechanics.md) | Primary mechanics |
| 5 | [Controls and Input](05-controls-and-input.md) | Controls and input |
| 6 | [Resources and Economy](06-resources-and-economy.md) | Strategy: resource systems |
| 7 | [Buildings](07-buildings.md) | Survival: base building |
| 8 | [Robots](08-robots.md) | Strategy: units |
| 9 | [Disasters, Damage and Collapse](09-disasters-and-collapse.md) | Survival: environmental threats |
| 10 | [Research and Early Warning](10-research.md) | Strategy: technology |
| 11 | [Land, Map and Terrain](11-land-and-map.md) | Strategy: map and terrain; survival: world structure |
| 12 | [Allies and Co-op](12-allies-and-co-op.md) | Strategy: AI; multiplayer |
| 13 | [Victory: The Summit](13-victory.md) | Strategy: victory conditions |
| 14 | [Progression and Balance](14-progression-and-balance.md) | Progression, difficulty, balance |
| 15 | [Level Design Framework](15-level-design.md) | Level types and progression |
| 16 | [Interface and Feedback](16-interface.md) | Panels, event report, saves |
| 17 | [Art and Audio Direction](17-art-and-audio.md) | Art and audio |
| 18 | [Technical Specifications](18-technical-specifications.md) | Performance, platforms, assets, dev tools |
| 19 | [Development Epics](19-development-epics.md) | Epic summary (details in [epics.md](epics.md)) |
| 20 | [Success Metrics](20-success-metrics.md) | Technical and gameplay metrics |
| 21 | [Out of Scope](21-out-of-scope.md) | Cut and deferred |
| 22 | [Assumptions and Dependencies](22-assumptions-and-dependencies.md) | Assumptions, dependencies, open items |

Decisions and version history: [decision-log.md](decision-log.md).
How the game is built: the game architecture in [`docs/architecture/`](../architecture/architecture.md).
