# 19. Development Epics

The game is already playable from wave 1 to victory, so these epics cover what is left and what is new.
The order is solo first (owner, 2026-12-28): a complete, winnable solo game ships before online co-op.
Detailed goals, scope and high-level stories are in [epics.md](epics.md).

| # | Epic | Delivers | Depends on |
| ---: | :---- | :---- | :---- |
| 1 | **Design and code clean-up** | GDD replaces the old design doc; issue #99 step 9 (remove old re-exports); design gaps fixed in text | — |
| 2 | **Summit victory video** | The 20–40 s robot-on-the-summit video in place of the placeholder screen | — |
| 3 | **Late-game balance** | A winnable window after wave 20 that isn't a collapse every wave; the balance goals in §14 | 1 |
| 4 | **Polish and solo release** | Performance targets met, a tutorial in the first waves, a soundtrack, a free public release of the solo game | 2, 3 |
| 5 | **Online co-op** | 2–4 people in one shared city, with bots filling empty seats (§12) | 4, game architecture |

**Sequence:** epics 1 and 2 run in parallel now; epic 3 follows the clean-up; epic 4 releases the solo game; epic 5 starts with the game architecture document (`gds-game-architecture`) and comes after the solo release.
