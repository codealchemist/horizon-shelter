# 12. Testing and Quality

## What exists

- **Sim tests:** `sim-tests/<feature>.test.ts`, run by `sim-tests/run.ts` through `tsx`, with `sim-tests/setup.ts` stubbing `localStorage` and `document`; they build small cities in Node and check rules, models and sidecars, structure rules and that every button has a handler.
- **Balance runs:** `npm run balance` plays whole games with bots; `--trace` follows one game wave by wave.
- **One command:** `npm run check` runs types, sim tests and the build and prints only failures.
- **Browser checks:** the `horizon-shelter` preview (port 5178) and the `hs.dev` helpers (`setup`, `run`, `summary`).
- **Owner tests:** Netlify deploy previews per pull request.
- **CI:** only the release check and Copilot workflows; no workflow runs `npm run check` on pull requests.

## Rules

- Every rule change has a sim test; every new feature gets its own test file (`CLAUDE.md`).
- Sim tests check ranges and counts, because the sim's randomness is unseeded; once `src/rng.ts` exists, tests may fix a seed to check exact outcomes.
- Balance changes compare `npm run balance` before and after over several runs.
- A save format change adds a test that loads a save of the previous version.
- Rendering is checked in the browser preview, with one screenshot per visual change.

## Additions by epic

| Epic | Addition |
| :---- | :---- |
| 1 | A `pull_request` workflow that runs `npm ci` and `npm run check` with read-only permissions, so GDD §20's "check passes on every merged PR" is enforced `[ASSUMPTION]` |
| 3 | Balance targets from GDD §20 as thresholds in a balance report (solo autopilot wins at least half of 32-wave games in waves 21–26; no collapse by wave 12) |
| 4 | Frame-time readout and a documented measurement run on the reference devices; an offline start check of the installed build |
| 5 | Two-peer and three-peer sync tests over the in-memory transport; protocol shape tests; a manual WebRTC checklist on deploy previews |

## Sim test noise

Sim tests play random games, so a rare test-only failure can be noise: run `npm test` once more before digging in (`CLAUDE.md`).
