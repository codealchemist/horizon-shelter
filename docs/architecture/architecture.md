---
title: Horizon & Shelter - Game Architecture
workflow: gds-game-architecture (BMAD Game Dev Studio)
stepsCompleted: [1, 2, 3, 4, 5, 6, 7, 8, 9]
inputDocuments:
  - docs/gdd/gdd.md (v1.0, merged in PR #108)
  - _bmad-output/ (current-state docs, refreshed after PR #106)
  - CLAUDE.md, README.md and the code on master at 27ec389
created: 2026-12-29
updated: 2026-12-29
status: v1.0 (all decisions answered by the owner)
---

# Horizon & Shelter - Game Architecture

**Author:** Bert (owner), drafted with the BMAD `gds-game-architecture` workflow
**Game type:** strategy, resource management and wave survival (GDD §1)
**Platform:** web browser on desktop and phones in landscape, installable offline web app (GDD §18)

This document says how the game is built and how new work must fit in, so that several agents can change it in parallel without guessing.
The GDD in `docs/gdd/` says what the game is; this document says how the code does it.
`_bmad-output/` describes the code as it is today in more detail; where the two disagree, the code wins, then this document.

Items tagged `[ASSUMPTION]` were inferred and are not confirmed by the owner or measured yet.
The owner's decisions D1–D5 are recorded in [14-decisions.md](14-decisions.md) (ADR-13 to ADR-17).

**Format:** one file per section, one sentence per line, no line longer than 300 characters (the same rules as the GDD).

## Executive summary

Horizon & Shelter is a static TypeScript web app with no backend: one plain `GameState` object holds a run, a headless simulation advances it in fixed steps, and Three.js, a 2D information canvas and an HTML UI only read it.
Every player and bot order is an exported sim function, so the same rules run in the browser, in the Node tests and in the bot balance runs.
The solo epics keep this shape and add a rendered victory video and a soundtrack; online co-op (epic 5) adds a serializable command layer and a host-authoritative network session on top of it, with the host's browser running the only simulation and another player taking over if the host leaves.

## Decision summary

| Category | Decision | Version | Affects epics | Rationale |
| :---- | :---- | :---- | :---- | :---- |
| Language | TypeScript, strict | 5.9.3 | all | Types across sim and UI; `tsc --noEmit` in every check |
| Engine | No game engine: Three.js plus own code | three 0.170.0 | all | Already built; the game needs a 3D view, not engine physics |
| Bundler | Vite | 6.4.6 | all | HMR, `?raw` imports, dev-server endpoints, SW generation |
| Runtime libraries | `three`, `@tabler/icons` only | 0.170.0, 3.59.0 | all | Small download; no UI framework, ECS or physics |
| State | One mutable, JSON-safe `GameState` | — | all | Saves, tests and (later) network snapshots serialise it directly |
| Simulation | Fixed steps of 0.25 s (0.5 s fast and headless), main thread | — | 3, 4, 5 | Deterministic enough for tests; measured before any move to a worker |
| Orders | Exported sim functions; serializable command objects from epic 5 | — | 5 | One path for player, bot and remote orders |
| UI | HTML strings, `data-act` dispatch, no framework | — | all | Already built; agents change one panel file at a time |
| Audio | Web Audio synthesis for effects; soundtrack as audio files | browser | 4 | GDD §17: effects stay synthesised, music is in scope |
| Victory video | One pre-rendered video file played in an HTML `<video>` | — | 2 | GDD §13, §17: 20–40 s, skippable, offline |
| Persistence | `localStorage` saves (format `horizon-shelter-save`, version 8), JSON export/import | — | all | No accounts or cloud saves (GDD §21) |
| Offline | Service worker built by `vite.config.ts`, precaches the build | — | 2, 4 | GDD §18: installed game plays offline |
| Large media caching | Separate media cache filled in the background once the game has started (owner, 2026-12-29) | — | 2, 4 | Keeps the first visit small on phones |
| Hosting | Netlify static site, deploy previews per PR | Node 22 build | all | Free hosting, already in use |
| Co-op transport | WebRTC data channels between browsers; signalling through Netlify Functions and Netlify Blobs | — | 5 | No paid game server; host's browser keeps the save |
| Co-op sync | Host-authoritative: clients send commands, host sends snapshots and deltas | — | 5 | The sim uses unseeded randomness and floats, so lockstep is fragile |
| Online pause | No pause in online games: menus, panels and reports never stop the shared clock | — | 5 | Owner, 2026-12-29; closes GDD §22 item 1 |
| Host leaves | Live host migration: the next player takes over and the game goes on | — | 5 | Owner, 2026-12-29; mirrors are complete states |
| Tests | `tsx` + own harness in `sim-tests/`; `npm run check` | tsx 4.23.16 | all | Real sim in Node; no Jest or Vitest |
| Art pipeline | Scripted Blender (main) or Sculta, GLB + parts sidecar | Sculta 0.4.7 | 2, 4 | One palette; procedural stand-ins until models load |

## Sections

| # | Section |
| ---: | :---- |
| 1 | [Project Context](01-project-context.md) |
| 2 | [Technology Stack](02-technology-stack.md) |
| 3 | [System Architecture](03-system-architecture.md) |
| 4 | [Project Structure](04-project-structure.md) |
| 5 | [Epic to Architecture Mapping](05-epic-mapping.md) |
| 6 | [Implementation Patterns and Consistency Rules](06-implementation-patterns.md) |
| 7 | [Data Architecture and Persistence](07-data-and-persistence.md) |
| 8 | [Online Co-op (novel pattern)](08-online-co-op.md) |
| 9 | [Victory Video and Soundtrack](09-media.md) |
| 10 | [Performance](10-performance.md) |
| 11 | [Security and Privacy](11-security-and-privacy.md) |
| 12 | [Testing and Quality](12-testing.md) |
| 13 | [Deployment and Development Environment](13-deployment-and-dev-environment.md) |
| 14 | [Architecture Decisions (ADRs and open decisions)](14-decisions.md) |
| 15 | [Validation](15-validation.md) |

_Generated with the BMAD Game Dev Studio game architecture workflow, 2026-12-29, for Bert._
