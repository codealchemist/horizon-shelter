# 5. Epic to Architecture Mapping

Epics from `docs/gdd/epics.md` (order set by the owner on 2026-12-28: solo first, online co-op last).

| Epic | Architecture it touches | New pieces | Sections |
| :---- | :---- | :---- | :---- |
| 1. Design and code clean-up | Re-exports in `src/people.ts` and `src/ui/side.ts` (issue #99 step 9); docs | A CI workflow that runs `npm run check` on pull requests `[ASSUMPTION]` | §6, §12 |
| 2. Summit victory video | Victory screen in `src/ui/goal.ts`; service worker; art pipeline | `public/media/` video, `src/media.ts`, a media cache | §9 |
| 3. Late-game balance | `src/config.ts`, `src/sim.ts`, `sim-tests/balance.ts` | Balance targets as test thresholds; optional seeded runs (`src/rng.ts`) for reproducible traces | §3, §12 |
| 4. Polish and solo release | Rendering quality paths in `src/three/`; `src/sound.ts`; onboarding UI; release flow | Soundtrack files and a music channel in `src/sound.ts`; a frame-time readout in the Dev tab; tutorial state in `GameState` | §9, §10 |
| 5. Online co-op | Command functions, bots, Log, save, main loop, menus | `src/commands.ts`, `src/rng.ts`, `src/net/`, `netlify/functions/`, a join flow in the menu | §8, §11 |

## Epic 5 story order (proposed)

1. Command layer: every order becomes a `Command`, applied through `applyCommand`; UI and bots use it in solo too, so nothing changes for players `[ASSUMPTION]`.
2. Seats: `seat` on commands, Log entries and `builtBy`; seat 0 is the host; bots take any seat without a person.
3. Sync: snapshot and delta encoder and decoder, tested in Node with two in-memory peers.
4. Transport and signalling: room code, link, WebRTC connection, reconnect.
5. Join flow and lobby in the welcome menu; version check.
6. No-pause rule for online games and leaving rules.
7. Host migration: a client mirror takes over as the authoritative state when the host leaves.
