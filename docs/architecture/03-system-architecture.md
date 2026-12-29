# 3. System Architecture

## Pattern

**Simulation first, one mutable state, immediate-mode presentation.**
This is the central decision of the codebase and every epic keeps it.

```
            browser frame loop (src/main.ts, requestAnimationFrame)
 player ──► UI (src/ui.ts, src/ui/*) ── data-act ──► sim command functions (build, repair, setCover, claimLand, …)
 bots ────► runBots (src/bots.ts) ─────────────────► sim command functions
                                                          │ mutate
            tick → advanceClock → stepSim ────────────► GameState (src/state.ts)
            (src/sim.ts, people.ts and the robot files)   │ read only
                                                          ▼
            World3D (src/three/world.ts): overview and orthographic map
            Renderer (src/render.ts): 2D information canvas and taps on the map
            Minimap (src/minimap.ts), UI.update every 0.2 s (HUD, panels)
 Node:      sim-tests/*.test.ts and sim-tests/balance.ts import the same sim modules
```

Epic 5 adds one box between the order sources and the sim (§8):

```
 player / bot / remote peer ──► Command { kind, args, seat } ──► applyCommand(s, cmd) ──► sim command functions
                                       ▲ host only                      │
 client browser ── RTCDataChannel ─────┘            host ── snapshots and deltas ──► client mirror state (read only)
```

## Layers and their rules

| Layer | Files | May import | Must not |
| :---- | :---- | :---- | :---- |
| Config | `src/config.ts` | nothing from the game | hold state |
| State | `src/state.ts`, `src/regions.ts`, `src/ground.ts`, `src/scatter.ts`, `src/soil.ts` | config | touch the DOM, Three.js or `localStorage` |
| Simulation | `src/sim.ts`, `src/people.ts` and the robot and city step files (README code map), `src/report.ts` (scoring), `src/bots.ts` | config, state, `i18n` (for text that the rules write) | import `ui`, `render`, `icons`, `three`, `?raw` modules or the DOM |
| Commands (epic 5) | `src/commands.ts` (new) | sim, state | import UI or network code |
| Network (epic 5) | `src/net/` (new) | commands, state, save | run game rules itself |
| Presentation | `src/three/`, `src/render.ts`, `src/minimap.ts`, `src/ui.ts`, `src/ui/`, `src/sound.ts`, `src/icons.ts` | everything above | change `GameState` except through command functions |
| Shell | `src/main.ts`, `src/install.ts`, `src/save.ts`, `src/sw.js`, `vite.config.ts` | everything | hold rules |

The headless rule (`CLAUDE.md`): sim code runs in Node with no DOM; `npm run check` breaks if it does not.

## Simulation loop

- `src/main.ts` caps real time at 0.1 s per frame; while any modal is open, game time is 0 (solo and local bots).
- `tick(s, dt)` scales by `s.speed` and calls `advanceClock`, which runs `stepSim` in 0.25 s steps (0.5 s fast-forward and headless).
- `stepSim` order is fixed: clock and phase, forecast reveal, impact start and pulses, impact end, manual impacts, next wave, robots (`updatePeople`), trucks, drones, defects, hazards, `syncBuildings`, `economy`, collapse check, `updateHolds` (details in `_bmad-output/architecture.md` §5).
- `runBots` runs after `tick`, one decision every `9 s ÷ bots` of game time.
- A new system adds one call at the right place in `stepSim` and says in its PR why it goes there.

## Presentation

- `World3D` is loaded by a dynamic `import()` after the UI starts, so the menu shows before Three.js downloads.
- Views keep their own caches keyed by building `uid` and robot `id`, and rebuild them from `GameState` each frame; they never store game facts.
- The map is the 3D world seen straight down (orthographic), so the 2D canvas uses world coordinates with no projection.
- The UI writes HTML strings into fixed containers in `index.html`; clicks are `data-act="act:arg"` rows in `src/ui/actions/<area>.ts`; keys are rows in `src/ui/keys.ts`.

## Randomness and determinism

- Region generation and scenery placement use a seeded generator (`seeded`, mulberry32, `src/regions.ts`).
- The rest of the sim calls `Math.random()` directly (about 20 call sites in `sim.ts`, `state.ts`, `damage.ts`, `orders.ts`, `drones.ts`, `crews.ts`), so two runs with the same orders differ.
- This is acceptable for solo play, tests (which check ranges and counts) and balance runs (which average many games).
- It is why online co-op uses one authoritative simulation instead of lockstep.
- New sim code calls the shared random function introduced by §6 ("Random numbers") once it exists, never `Math.random()` directly.

## Threads

- The sim, bots, UI and rendering share the main thread.
- A Web Worker for the sim is not planned: it would need the state copied to the views every frame. It is reconsidered only if epic 4 measurements show the sim, not rendering, missing the phone target (§10) `[ASSUMPTION]`.
