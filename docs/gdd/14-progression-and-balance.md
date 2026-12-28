# 14. Progression and Balance

## Player progression

Progression lives inside a run; there is no meta-progression between runs.

| Track | How it grows | Kept after a collapse |
| :---- | :---- | :---- |
| Research | One tech at a time in the Engineering Hub (§10) | Yes |
| Robots | Robot Factory, about one robot per staffed factory per wave, capped by places | Guaranteed survivors only, plus recovery salvage |
| Buildings | Built on plots, `34` at the start plus `16` per claimed region | Only outside struck districts or under domes |
| Land | One claim per wave survived (§11) | Yes |
| Early warning | Detection Station plus `det_*` techs | Techs yes; the station must stand |

## Difficulty curve

- **Wave length:** waves 1–2 `600 s`, waves 3–6 `720 s`, wave 7 `840 s`, waves 8+ `900 s`.
- **Phases:** preparation `42%`, alert `25%`, impact `17%`, recovery `16%` (in a 12-minute wave: 5:02, 3:00, 2:03, 1:55).
- **Threat:** `1 + 0.16 × (wave − 1)` × co-op factor scales all disaster damage; Stability loss grows with √threat.
- **New disasters:** one new disaster per wave in waves 1–6; `2` combined from wave 7, `3` from wave 11.
- **Early warning** is the main counter-curve: level 0 at the start, levels 1–3 bought with research.
- **Late game:** balance runs show cities collapsing almost every wave after wave 20, so the window to win is soon after the count opens.

## Balance results (bot-played runs)

| Setup | Collapses by wave 12 | Robots at wave 12 |
| :---- | :---- | :---- |
| Solo (autopilot doing everything) | `0, 0, 0` | `11–14` |
| 2 players (1 bot) | `0, 0, 0` | `11–16` |
| 3 players (2 bots) | `0, 0, 0` | `16–18` |
| 4 players (3 bots) | `0, 1, 0` | `12–16` |

- 18-wave runs (solo and 3 players, 2 each) had their first collapses around waves `16–17`.
- Solo autopilot, 15 games of 32 waves: `7` won, in waves `21–26`.
- Co-op's advantage shows mainly in robots, not collapses.
- These runs measure rule changes, not human difficulty; the autopilot plays every 9 s without pause.

## Economy and resources

The full economy is in §6.
Balance numbers live only in `src/config.ts`; balance changes are compared with `npm run balance` before and after, over several runs.

## Balance goals

Demanding but fair (owner, 2026-12-28):
- A first-time solo player survives waves 1–6 without a collapse when they take cover on time.
- An experienced solo player can win in waves 21–26.
- Co-op makes winning clearly easier than solo, without making collapses impossible.
