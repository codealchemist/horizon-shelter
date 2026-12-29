# Horizon & Shelter - Development Epics

Order set by the owner on 2026-12-28: solo first, online co-op last.
Each epic serves a pillar (§3 of the GDD); stories are written later with `gds-create-epics-and-stories`.

## Epic 1: Design and code clean-up

**Goal:** one source of truth for design and code that agents can change in parallel.
**Pillars served:** all (keeps the design and the code in step).

- The GDD in `docs/gdd/` replaces `horizon-shelter-game-design-prototype-specs-gdd.md` and `docs/design/`; `CLAUDE.md`, the README and the BMAD docs point to it.
- Issue #99 step 9: remove the re-exports in `src/people.ts` and `src/ui/side.ts` now that no PR depends on them.
- Robot naming in code (`Person`, `people`, `injured`) stays as debt unless a later story takes it on.

## Epic 2: Summit victory video

**Goal:** the win feels earned and memorable.
**Pillars served:** the climb to the horizon.

- Story: storyboard the video (robot climbs, stops at the top, looks at the horizon) and agree its length and look.
- Story: render the video from the game's robot model and landscape.
- Story: play it at the win, then show the final report; keep it playable offline; allow skipping.

## Epic 3: Late-game balance

**Goal:** a solo player who plays well can win soon after wave 20 without the city collapsing every wave.
**Pillars served:** setbacks never game over; the climb to the horizon.

- Story: measure late-game collapses with balance runs (solo and co-op, 32 waves) and set targets.
- Story: tune threat growth, combined events or mitigation after wave 20 against those targets.
- Story: check the first six waves against the first-time player target in §14.

## Epic 4: Polish and solo release

**Goal:** a first-time player on a phone or laptop understands the game and keeps playing.
**Pillars served:** risk against speed (first waves teach the cover call).

- Story: meet the performance targets in §18 on a mid-range phone.
- Story: onboarding for the first waves (what to build, when to take cover), in both languages.
- Story: a soundtrack for the solo release, with its own volume setting, playable offline.
- Story: release checklist for the free solo release (install, offline, link preview, version notes).

## Epic 5: Online co-op

**Goal:** 2–4 people play one shared city together online.
**Pillars served:** risk against speed (shared calls), a living workforce (parallel work).

- Starts after the solo release (epic 4).
- Story: game architecture for networked play (state ownership, hosting, joining) with `gds-game-architecture`.
- Story: host and join a game by link or code.
- Story: shared orders with "who did it" in the Log and event report.
- Story: bots take empty and abandoned seats.
- Story: pausing rules for online games.
