# 20. Success Metrics

Set by the owner on 2026-12-28: automated tests and bot-played runs, with no player analytics.

## Technical metrics

- `npm run check` (types, headless rule tests, build) passes on every merged PR.
- Frame rate targets in §18 are met on the reference laptop and phone.
- The installed game starts and plays a full wave offline.
- No save from the current version fails to load after an update; older saves are upgraded or rejected with a message.
- Every user-facing string exists in English and Spanish.

## Gameplay metrics

Measured with bot balance runs (no player analytics are collected today):

- Solo autopilot wins in at least half of 32-wave games, in waves 21–26.
- No collapses by wave 12 in solo and co-op runs.
- Co-op runs end with more robots than solo runs at wave 12.
