# 14. Architecture Decisions

## Decision records

| # | Date | Decision | Status | Section |
| ---: | :---- | :---- | :---- | :---- |
| ADR-1 | before 2026-12 | No game engine: Three.js, own simulation and HTML UI | In place | §2, §3 |
| ADR-2 | before 2026-12 | One JSON-safe `GameState`, mutated only by sim functions; views read only | In place | §3, §7 |
| ADR-3 | before 2026-12 | Headless sim in Node for tests and balance runs; no DOM in sim files | In place | §3, §12 |
| ADR-4 | before 2026-12 | Static Netlify site, service worker for offline, `localStorage` saves | In place | §7, §13 |
| ADR-5 | 2026-12-28 | Production deploys stay manual; releases through guarded release PRs | Owner | §13 |
| ADR-6 | 2026-12-29 | Architecture lives in `docs/architecture/`, one file per section, next to `docs/gdd/` | Workflow | architecture.md |
| ADR-7 | 2026-12-29 | Sim stays on the main thread until measurements say otherwise | Proposed `[ASSUMPTION]` | §3, §10 |
| ADR-8 | 2026-12-29 | Orders become serializable `Command`s with id-only args before online co-op | Proposed | §6, §8 |
| ADR-9 | 2026-12-29 | Seeded random stream in `GameState` for sim randomness | Proposed `[ASSUMPTION]` | §6 |
| ADR-10 | 2026-12-29 | Log entries store i18n keys and the acting seat | Proposed `[ASSUMPTION]` | §6 |
| ADR-11 | 2026-12-29 | Victory video as H.264 MP4 in an HTML video element; soundtrack as AAC files on the Web Audio context | Proposed `[ASSUMPTION]` | §9 |
| ADR-12 | 2026-12-29 | A CI workflow runs `npm run check` on pull requests | Proposed `[ASSUMPTION]` | §12 |
| ADR-13 | 2026-12-29 | Online co-op connects browsers directly with WebRTC data channels; Netlify Functions and Netlify Blobs only exchange the room code, offer, answer and ICE candidates; a free TURN relay serves strict networks (D1) | Owner | §2, §8, §11 |
| ADR-14 | 2026-12-29 | Online co-op is host-authoritative: only the host's browser simulates; clients send commands and draw snapshots and deltas (about 5 per second) (D2) | Owner | §3, §7, §8 |
| ADR-15 | 2026-12-29 | Online games have no pause: menus, panels and reports never stop the shared clock (D3) | Owner | §6, §8, GDD §12 |
| ADR-16 | 2026-12-29 | When the host leaves, the next connected player becomes host and the game goes on (live host migration) (D4) | Owner | §7, §8, GDD §12 |
| ADR-17 | 2026-12-29 | The victory video and soundtrack download in the background into a separate offline cache once the game has started; the current victory screen shows until then (D5) | Owner | §9 |

## Owner decisions (2026-12-29)

Each was asked one at a time with three options; all five are answered.

### D1. Online co-op connection and signalling (decided)

The owner chose WebRTC between browsers with signalling through Netlify Functions and Blobs on 2026-12-29 (ADR-13); a hosted WebSocket relay and a public signalling broker were turned down.

### D2. Online co-op sync model (decided)

The owner chose a host-authoritative sync on 2026-12-29 (ADR-14); deterministic lockstep and client prediction were turned down.

### D3. Pausing in online games (decided)

The owner chose no pause in online games on 2026-12-29 (ADR-15); host-only and anyone-pauses were turned down.

### D4. When the host leaves (decided)

The owner chose live host migration on 2026-12-29 (ADR-16); re-hosting from a shared autosave and ending the game were turned down.

### D5. Downloading the victory video and soundtrack (decided)

The owner chose a background download into a separate offline cache on 2026-12-29 (ADR-17); downloading with the game files and downloading only when played were turned down.
