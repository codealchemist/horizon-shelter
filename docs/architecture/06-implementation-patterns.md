# 6. Implementation Patterns and Consistency Rules

These rules exist so that agents working in parallel make the same choice.
`CLAUDE.md` holds the day-to-day rules (imports, sorted lists, where buttons and tests go); this section adds the architectural ones and does not repeat those.

## Naming patterns

| Thing | Pattern | Example |
| :---- | :---- | :---- |
| Files | lower camel case, one concern each | `buildingModels.ts`, `sim-tests/victory.test.ts` |
| Types and classes | Pascal case | `GameState`, `World3D`, `Command` |
| Functions and variables | camel case, verbs for commands | `build`, `setCover`, `claimLand`, `applyCommand` |
| Config tables | upper snake case | `DISASTER_DEFS`, `START`, `COOP` |
| Ids in config | lower snake case strings | `main_shelter`, `det_1`, `north_ridge` |
| i18n keys | dotted, grouped by panel | `b.extractor`, `built` |
| `localStorage` keys | `hs.` prefix | `hs.save.auto`, `hs.sound` |
| Data attributes | `data-act="act:arg"` | `data-act="build:extractor"` |
| Network messages | `t` field in lower camel case | `{ t: 'cmd' }`, `{ t: 'delta' }` |
| Netlify functions | kebab case file names | `netlify/functions/room-create.mts` |
| Robots | code says `Person`, `people`, `injured`; text says robots | naming debt, GDD §22 |

## Structure patterns

- One concern per file; split a file before it passes about 900 lines (`i18n.ts` and `three/world.ts` are known exceptions).
- Rules are plain functions `(s: GameState, …) => result`; no classes in the sim.
- Presentation classes (`UI`, `World3D`, `Renderer`, `Minimap`) own caches and DOM or GPU objects, never game facts.
- Network code (epic 5) lives in `src/net/` and talks to the game only through `applyCommand`, `toSaveFile`/`fromSaveFile` and the sync encoder.

## Format patterns

- **Game state** is JSON-safe: numbers, strings, booleans, arrays and plain objects only; no `Map`, `Set`, class instances, functions or object cycles.
- References between entities use ids (`uid` for buildings, `id` for robots and trucks, region `id`), never object pointers.
- **Times:** game time in seconds (`s.time`, `wave.elapsedSec`); in-game clock shown as day and hour (one hour is 30 game seconds); real time only for frame deltas.
- **Saves:** `{ format: 'horizon-shelter-save', version, savedAt, state }` (§7).
- **Command args** (epic 5): ids and primitive values only, so a command can be sent over the network and logged.
- **Network messages** (epic 5): JSON text messages under a size cap `[ASSUMPTION]`; binary only if measurements ask for it.

## Communication patterns

- Presentation reads `GameState` and calls command functions; nothing else changes the state.
- There is no event bus.
  Views notice changes by comparing with their caches (for example `waveSounds` polls the phase each frame).
- Every order to a robot passes `orderArrives` (`src/orders.ts`), which applies lost signal in lightning storms.
- A command returns a result the UI can turn into a sound (`playResult`); it never throws for a normal "can't do that".
- UI numbers that the sim computes call the sim's exported function (`CLAUDE.md`, "Shared formulas").

## Lifecycle patterns

- **Game start:** `createState(players, bots)` or `fromSaveFile(data)`, then `startGame` in `src/main.ts`.
- **Pause:** solo and local bots pause while any modal is open; online games never pause (ADR-15).
- **Model loading:** procedural stand-in first, GLB swapped in when it and its sidecar pass their checks; failures are logged and the stand-in stays.
- **Media loading** (epics 2, 4): the game never waits for the video or music; if a file is not cached or fails, the placeholder victory screen or silence is used.
- **Saves:** autosave at each new wave and when the menu opens; old versions upgraded in `fromSaveFile`, unknown ones rejected with a message.

## Location patterns

- Numbers in `src/config.ts`; strings in `src/i18n.ts`; models in `public/models/`; media in `public/media/`; graphics defaults in `src/theme.defaults.json`.
- Design in `docs/gdd/`; architecture in `docs/architecture/`; current-state scans in `_bmad-output/`.

## Random numbers

- Today: `Math.random()` in the sim, seeded mulberry32 for land and scenery (§3).
- From epic 5 story 1 (or earlier if epic 3 wants reproducible balance traces): a seeded stream in `src/rng.ts` whose seed and position live in `GameState`, used by every sim call site `[ASSUMPTION]`.
- With it, a save plus a list of commands replays a game exactly in Node, which helps desync and balance debugging; the network design does not depend on it.
- Presentation effects (`three/fx.ts`, `three/models.ts`, `three/world.ts`, `sound.ts`) keep `Math.random()`: they are not game state.

## Error handling

- Expected refusals (no materials, no plot, no crew) are return values, shown by the UI with the Not possible sound; they are not errors.
- Unexpected errors in presentation code are caught at the boundary that started them (model load, 3D start, share, install) and logged with a plain sentence; the game keeps running.
- The sim does not catch its own errors: a throw is a bug and a test must reproduce it.
- Loading user files (save import, later network data) validates the shape before use and rejects with a message, never with a half-loaded state.

## Logging

- **Player Log:** `log(s, msg, kind)` in `src/state.ts`, newest first, capped at 150 entries; kinds `info`, `good`, `bad`, `bot`.
- Today `msg` is translated when it is written.
  From epic 5, Log entries store an i18n key, parameters and the acting `seat`, and are translated when shown, so each player reads them in their own language `[ASSUMPTION]`.
- **Console:** `console.warn` or `console.error` with one plain sentence, only for failures a developer must see (models, 3D start, service worker, network); no logging in the sim's hot paths.
- No telemetry or analytics (GDD §21).

## Consistency rules for user-facing text

- Every string is an EN and ES pair; plain words; singular `…1` keys for counts of 1 (`CLAUDE.md`).
- Player names in co-op are user input: escape them before they go into any HTML string (§11).
