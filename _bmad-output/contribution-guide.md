# Horizon & Shelter: Contribution Guide

**Date:** 2026-12-27
**Sources:** `CLAUDE.md`, the repository's labels and the history of issues #1–#99 and PRs #4–#104.

## Who contributes

The owner plans the work; most changes are made by AI coding agents (Claude, Codex, GitHub Copilot) coordinated
through GitHub issues, labels and PRs by an agent coordinator the owner runs. GitHub is the source of truth for planned
work. BMAD's own GitHub and label setup is not used.

## Planning work

- Work for later goes in a GitHub issue, never only in a chat message: one per planned feature, per bug found outside
  the current task, and per review finding that is skipped.
- Issue body: what is wrong or wanted, where in the code (files, functions), and how to check that it is done.
- Before starting, look for a matching issue and reference it in the commit or PR (`Fixes #12`).

## Labels

| Group | Labels | Meaning |
| --- | --- | --- |
| Kind | `bug`, `enhancement`, `cleanup`, `documentation`, `accessibility` | `cleanup` = simpler or shared code, no behaviour change |
| Routing | `agent:claude`, `agent:codex`, `agent:copilot` | Which agent picks the issue up |
| Lifecycle | `status:ready` → `status:in-progress` → `status:in-review` → `status:done` | Set by the owner and the agents |
| Effort | `model:light`, `model:standard`, `model:deep` | Which model setting agents use |
| Priority | `priority:low` … `priority:critical` | |
| Review | `reviewer:claude`, `reviewer:codex`, `reviewer:copilot`; `review:pending`, `review:complete`, `review:changes-requested` | Cross-agent code review |
| Owner testing | `test:passed`, `test:changes-needed` | Result of the owner's test on a deploy preview |

Copilot is assigned automatically by `.github/workflows/assign-copilot-on-label.yml` when an issue has
`agent:copilot` and `status:ready`.

## Branches, commits and PRs

- `CLAUDE.md` says: commit directly on `master`, only after the owner says so, and push only when asked. In practice,
  agent work since PR #57 arrives as PRs from `agent/issue-<n>` branches (tooling changes from branches such as
  `chore/bmad-setup`), and the owner merges them.
- Never commit or push without the owner's go-ahead.
- PRs for visual changes include before/after captures (some live in `docs/captures/`).

## Before asking for review

1. `npm run check` passes (types, sim tests, build).
2. For balance changes, `npm run balance` compared before and after over several runs.
3. For visual changes, one screenshot per change; check the phone layout too.
4. The design doc (`horizon-shelter-game-design-prototype-specs-gdd.md`) is updated when a mechanic or a panel changes,
   and the README code map when files move.

## Code standards

- Balance numbers only in `src/config.ts`; rule texts read them through placeholders.
- Every user-facing string is an i18n key with EN and ES in `src/i18n.ts`, grouped by panel; plain words.
- User-facing text says robots, though the code still says `Person`/`people`/`injured`.
- Sim code (`sim.ts`, `people.ts`, `state.ts`, `bots.ts`) stays headless: no DOM, UI, render, icons or `?raw` imports.
- UI numbers that the sim computes call the sim's exported function.
- Dev-only features go in the Dev tab.
- 3D art goes through the Blender or Sculta pipeline, with a `.parts.json` sidecar for every shipped model.

## Avoiding merge conflicts

Parallel agent PRs often conflict in a few hotspot files (`src/ui/side.ts`, `src/ui.ts`, `src/people.ts`, the design
doc, `sim-tests/cover.test.ts`, `sim-tests/robots.test.ts`). Until issue #99 lands, keep edits in those files small,
insert into shared lists in sorted order, and put new tests in a new file named after the feature.
