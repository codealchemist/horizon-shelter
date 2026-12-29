# 8. Online Co-op (novel pattern)

Online co-op is epic 5 and starts after the solo release (GDD §19).
It is the only part of the game without a standard solution in the current code, so it is designed here before any story is written.

## Goals from the GDD (§12)

- `2` to `4` people run one shared city with the same co-op scaling as bot allies.
- Anyone can give any order, including Take cover and claims; the Log and event report name who did what.
- The host starts a game and shares a link or code; others join from the welcome menu.
- Bots fill empty seats and take the seat of a player who leaves.
- The host's browser keeps the save.
- No paid central server (GDD §2, §21).

## Pattern: host-authoritative commands and state sync

- The host's browser runs the only simulation, exactly as in solo, with bots on the empty seats.
- Clients run no rules: they send **commands** and draw a **mirror state** that the host keeps up to date.
- The host applies its own and remote commands through the same `applyCommand`, in arrival order, at the next sim step.
- The host sends a full snapshot when a client joins or asks to resync, then deltas at a fixed rate.
- Clients draw the mirror like a normal state: `World3D`, `Renderer` and the UI need no network knowledge beyond a "connected as seat N" flag.
- Robot and truck positions are interpolated on the client between two deltas, so movement looks smooth at a low send rate.

Why not lockstep: lockstep needs every browser to compute bit-identical results, but the sim uses unseeded `Math.random()` and floating-point maths across about 30 files, and one difference splits the cities for good.
Why not client prediction: no order needs instant feedback in a strategy game; a round trip of a few hundred milliseconds before a build starts is acceptable `[ASSUMPTION]`.

## Components

| Component | File | Role |
| :---- | :---- | :---- |
| Command layer | `src/commands.ts` | `Command` union, `applyCommand(s, cmd)`, `validate(s, cmd)`; used by UI, bots and the network |
| Seed and replay | `src/rng.ts` | seeded random stream in `GameState` (§6); lets Node tests replay a session |
| Protocol | `src/net/protocol.ts` | message types and their shape checks |
| Sync | `src/net/sync.ts` | snapshot and delta encoding on the host; applying them on the client |
| Transport | `src/net/transport.ts` | one interface (`send`, `onMessage`, `close`) with a WebRTC implementation and an in-memory one for tests |
| Signalling | `src/net/signalling.ts`, `netlify/functions/` | room code, offer, answer and ICE candidates through Netlify Functions and Blobs |
| Session | `src/net/session.ts` | host or client role, seats, joins, leaves, pause, reconnect, version check |
| UI | `src/ui/actions/net.ts`, `src/ui/side/` or `src/ui/menu.ts` | host, join, lobby, seat list, connection notices |

## Command contract

```ts
// src/commands.ts (epic 5)
type Seat = 0 | 1 | 2 | 3;              // 0 = host
type Command =
  | { kind: 'build'; type: BuildingType; sector: SectorId; slot: number; reinforced: boolean }
  | { kind: 'repair'; uid: number; count: number }
  | { kind: 'demolish'; uid: number }
  | { kind: 'setCover'; on: boolean }
  | { kind: 'claimLand'; regionId: string }
  | { kind: 'startResearch'; tech: TechId }
  | { kind: 'assignJob'; uid: number }
  // … one kind per exported order function
interface Issued { seat: Seat; seq: number; cmd: Command }
function applyCommand(s: GameState, issued: Issued): CommandResult;
```

- Each kind maps to one existing sim function; command args are ids and primitives (§6), so functions that take a `Building` today get a thin wrapper that looks the building up by `uid`.
- `applyCommand` checks the same conditions the UI uses to disable a button, because a remote client's view can be a step old.
- The acting seat goes into `builtBy`, the Log entry and the event report; `setCover` and `claimLand` already take a `who` argument for the Log, which becomes the seat's name.
- Dev-tab actions are not commands and are not available in online games.

## Message contract (sketch)

| Direction | `t` | Payload |
| :---- | :---- | :---- |
| client → host | `hello` | game version, player name, colour, wanted seat |
| host → client | `welcome` | seat, host version, full snapshot, seat list |
| host → client | `reject` | reason (version mismatch, game full, game ended) |
| client → host | `cmd` | `seq`, `Command` |
| host → client | `ack` | `seq`, result (so the client plays the right sound) |
| host → client | `delta` | host step number, changed entities and fields, removed ids |
| host → client | `event` | report ready, victory, Log entries, pause state, seat changes |
| client → host | `resync` | asks for a full snapshot after a gap |
| both | `ping` / `pong` | round-trip time for the connection notice |

- Clients and host must run the same build: `hello` carries the version from `package.json`, and a mismatch is refused with a message to reload `[ASSUMPTION]`.
- Rates: deltas about 5 times per second, snapshots only on join and resync `[ASSUMPTION]`, to be tuned after measuring sizes (§10).

## Seats and bots

- A game has `playersCount` seats (2–4); each seat is human or bot.
- The bot work split (GDD §12) is computed over **all** seats with the bots taking the split of the seats they hold, so a human seat keeps no automatic tasks `[ASSUMPTION]`.
- A player who leaves turns their seat into a bot seat at once; a player who rejoins with the same name takes it back `[ASSUMPTION]`.

## Join flow

1. Host picks "Host online game" in the welcome menu and gets a room code and a link (`/?join=CODE`).
2. The host's browser stores an offer under the code through a Netlify Function; the code expires after a short time with no join.
3. A joining browser reads the offer, answers, and both exchange ICE candidates through the same function until the data channel opens.
4. The joiner sends `hello`; the host answers `welcome` with a snapshot; the joiner starts drawing.
5. Strict networks that block direct connections fall back to a TURN relay.

## Pause and modals online

Decided by the owner on 2026-12-29 (ADR-15): online games have no pause.
- Nothing stops the shared clock: not the menu, panels, the event report, a phone turned upright or a hidden tab.
- The event report opens for every player without stopping the game, and stays in the Reports tab.
- `src/main.ts` keeps today's rule (any open modal sets game time to 0) for solo and local bots only; the session sets an online flag that skips it.
- A player who steps away keeps their seat; their robots go on with their current orders, and the bot split does not change for a short absence.
- On a client, a hidden tab still receives deltas; when it comes back it asks for `resync` if it missed any.

## Host leaving: live host migration

Decided by the owner on 2026-12-29 (ADR-16): when the host leaves, another player becomes host and the game goes on without a cut.
- **Full mirrors:** every client mirror is a complete `GameState` (every field, timers, counters and the random stream position once `src/rng.ts` exists), so any client can become the authoritative state.
- **Mesh of channels:** with 3 or 4 players, every pair of browsers keeps a data channel open (at most 6), so the remaining players are already connected when the host goes; only host-to-client channels carry sync traffic `[ASSUMPTION]`.
- **Who takes over:** the connected human player with the lowest seat number; every client works this out the same way from the seat list, so no vote is needed.
- **Detecting a loss:** the host's channel closes, or no delta or `pong` arrives for a few seconds `[ASSUMPTION]`.
- **Handover:** the new host takes the last complete step it applied as the state, turns the old host's seat into a bot seat, resends a `welcome` snapshot to the others so every mirror starts from the same step, and resumes the sim.
  Commands a client sent that the old host never acknowledged are sent again to the new host.
- **Saves:** the new host autosaves as in solo; the old host's browser keeps its own last autosave.
- **Room code:** the code now points at the new host, so a player who drops can rejoin through the same link.
- **Two players:** when the host of a 2-player game leaves, the remaining player becomes host of a game with one human and one bot seat.
- **What can be lost:** at most the steps between the last delta the new host received and the moment the old host left (a fraction of a second at 5 deltas per second).
- **Old host coming back:** it rejoins as a client with its old seat taken back from the bot; it does not take the host role back `[ASSUMPTION]`.

## Failure modes

| Failure | Behaviour |
| :---- | :---- |
| Client loses connection briefly | it keeps drawing the last mirror, shows a notice, reconnects and asks for `resync`; its seat is a bot meanwhile |
| Client gone for good | its seat stays a bot; the game goes on |
| Host gone | live host migration to the lowest connected human seat (above) |
| Command no longer valid on arrival | `ack` with a refusal; the client plays Not possible |
| Version mismatch | refused at `hello` with a reload message |
| Signalling function down or rate-limited | join fails with a message; solo play and local bots are unaffected |
| No direct connection and no TURN | join fails with a message that names the network as the cause |

## Testing

- `sim-tests/coop-net.test.ts` (new): host and two clients over the in-memory transport in Node, checking that mirrors match the host after commands, joins, leaves and resyncs.
- Host migration tests: the host leaves mid-wave and mid-impact; the new host's state matches the last delta and every remaining mirror matches the new host.
- Seeded runs (`src/rng.ts`) replay a recorded session in Node to reproduce a reported bug.
- Real WebRTC is checked by hand on Netlify deploy previews with two browsers and with a phone on mobile data.
