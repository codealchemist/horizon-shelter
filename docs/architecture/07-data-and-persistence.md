# 7. Data Architecture and Persistence

## Game state

There is no database: the data model is the TypeScript interfaces in `src/state.ts` and the definitions in `src/config.ts`.
`_bmad-output/architecture.md` §4 lists every field; the main entities are:

| Entity | Defined in | Identity | Notes |
| :---- | :---- | :---- | :---- |
| `GameState` | `state.ts` | one per run | wave clock, resources, shelter, cover, techs, research, entities, reports, log, drones, defects, regions, claims, holds, victory |
| `Building` | `state.ts` | `uid` (from `uidSeq`) | `builtBy`: 0 human, 1–3 bot ally (becomes a seat number in epic 5) |
| `Person` (a robot) | `state.ts` | `id` (from `personSeq`) | position, job, destination, battery, wear, damage, orders |
| `Truck` | `state.ts` | `id` | per zone |
| `Region`, `Plot` | `regions.ts`, `state.ts` | region `id`, sector + slot | regions carry their seed |
| `Report` | `state.ts` | `id` | one per impact |
| `LogEntry` | `state.ts` | position | `{ t, wave, msg, kind }`; gains `key`, `params`, `seat` in epic 5 (§6) |
| `BuildingDef`, `TechDef`, `DisasterDef` | `config.ts` | string ids | static, never saved |

Derived data kept outside the state:
- `PLOTS` and `LAND` in `state.ts` are module-level and rebuilt from the claimed regions by `applyRegions`; `setGroundRegions` keeps terrain math in step.
- So one JavaScript context holds one live game; a client mirror (epic 5) and a host game must not share a context, or must rebuild these after every snapshot `[ASSUMPTION]`.

## Persistence

| `localStorage` key | Content | Owner |
| :---- | :---- | :---- |
| `hs.save.1`, `hs.save.2`, `hs.save.3`, `hs.save.auto` | `{ format: 'horizon-shelter-save', version: 8, savedAt, state }` | `src/save.ts` |
| `hs.lang` | `en` or `es` | `src/i18n.ts` |
| `hs.theme` | graphics and Dev settings | `src/theme.ts` |
| `hs.sound` | sound on/off and volume (music volume joins it in epic 4) | `src/sound.ts` |
| `hs.forecastExpanded` | Forecast and Goals card state | `src/ui/forecast.ts` |
| `hs.player` | new (epic 5): player name and colour for co-op | `src/net/` `[ASSUMPTION]` |

Rules:
- A change to the shape of `GameState` that old saves don't have bumps `version` in `src/save.ts` and adds an upgrade step in `fromSaveFile`, with a test that loads a save of the previous version.
- Saves below version 5 (before robots) and from newer versions are rejected with a message.
- Settings never go into a save; a save never goes into settings.
- JSON export and import use the same save format, so a save moves between browsers and (epic 5) between players.

## Online co-op data (epic 5)

- The host's `GameState` is the only real state; clients hold a read-only mirror rebuilt from snapshots and deltas (§8).
- Seats: `seats: { seat, kind: 'human' | 'bot', name?, color }[]` in `GameState`, so saves remember who played; seat 0 is the host.
- The host saves as in solo; because every client mirror is a complete `GameState`, a client can take over as host and keep saving (ADR-16).
- So the mirror must hold every field of `GameState`, timers and counters included, not only what the views draw.
- Room codes and signalling messages live only in Netlify Blobs, with a short expiry, and never hold game state.

## Size

- A save is a few hundred kilobytes of JSON at most in late waves `[ASSUMPTION]`; reports and the Log are the largest growing parts.
- Epic 5 measures the real size before setting snapshot and delta rates (§8, §10).
