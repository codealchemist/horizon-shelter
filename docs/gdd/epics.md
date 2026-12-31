# Horizon & Shelter - Development Epics

Order set by the owner on 2026-12-28: solo first, online co-op last.
Each epic serves a pillar (§3 of the GDD); stories are written with `gds-create-epics-and-stories`, one epic at a time (owner, 2026-12-29).
Epic 2 has its stories; the other epics list high-level stories until theirs are written.

## Epic 1: Design and code clean-up

**Goal:** one source of truth for design and code that agents can change in parallel.
**Pillars served:** all (keeps the design and the code in step).

- The GDD in `docs/gdd/` replaces `horizon-shelter-game-design-prototype-specs-gdd.md` and `docs/design/`; `CLAUDE.md`, the README and the BMAD docs point to it.
- Issue #99 step 9: remove the re-exports in `src/people.ts` and `src/ui/side.ts` now that no PR depends on them.
- Robot naming in code (`Person`, `people`, `injured`) stays as debt unless a later story takes it on.

## Epic 2: Summit victory video

**Goal:** the win feels earned and memorable.
**Pillars served:** the climb to the horizon.
**Design:** the victory scene (§13), the victory video (§17), its asset and offline needs (§18), and the owner's decision of 2026-12-28 (decision log): 20–40 s, the game's own robot and landscape, no text or voices, skippable, works offline.
**Stories:** written with `gds-create-epics-and-stories` on 2026-12-29; each is sized for one agent and one pull request, and they run in order.

### Story 2.1: Storyboard the summit video

As the game's owner,
I want a storyboard of the summit video with its length, shots and look agreed before anything is rendered,
So that the render follows a plan I have approved and no work is wasted on shots I would cut.

**Acceptance Criteria:**

**Given** the victory scene in §13 and the video direction in §17
**When** the storyboard is written
**Then** it lists every shot in order (the robot climbs, stops at the top, looks out at the horizon), with the camera, what is on screen and a duration for each
**And** the shots add up to 20–40 s in total
**And** it names the game models and terrain it uses (the robot model and the mountain landscape) and anything new it would need
**And** it states the look (toon shading, ink outlines, the shared palette and lighting from §17) with one still frame or reference per shot
**And** it sets the delivery format: resolution, frame rate, codec and a file size target that keeps the game playable offline (§18)
**And** it has no text, dialogue or voices
**And** the owner approves it before Story 2.2 starts.

**Tasks:**

- [ ] Write the storyboard in `docs/gdd/victory-video-storyboard.md`, one sentence per line, and link it from §17 and the GDD index.
- [ ] Render or capture one rough still per shot (from Blender with the existing models, or a screenshot from the game) and keep them under `art/renders/victory/`.
- [ ] Propose the delivery format and size target, checking the size of the current build and the offline cache.
- [ ] Record the approved length and look in the decision log.

**References:** §13 Victory scene, §17 Victory video and Art style, §18 Asset requirements and Offline, decision log (2026-12-28), `art/BLENDER_NOTES.md`.

### Story 2.2: Render the summit video

As a player,
I want the summit video made from the same robot and landscape I played with,
So that the ending looks like my game and not a different one.

**Acceptance Criteria:**

**Given** the storyboard approved in Story 2.1
**When** the video is rendered
**Then** every shot matches the storyboard in order, framing and duration, within 20–40 s in total
**And** it uses the game's own robot model and the mountain landscape, with the game's palette and toon look
**And** it has no text, dialogue or voices
**And** the delivered file meets the agreed resolution, frame rate, codec and size target
**And** the scene and render scripts are committed, so the video can be rendered again from the repository
**And** a short note says how to render it again and how long a render takes.

**Tasks:**

- [ ] Build the scene in Blender by script, reusing `art/robot.py`, `art/lib_blender.py` and the existing terrain and scenery kit (read `art/BLENDER_NOTES.md` first).
- [ ] Animate the climb, the stop at the top and the look at the horizon, following the storyboard.
- [ ] Render through the sandboxed runner (`art/run_in_blender.py`) and encode the file to the agreed format.
- [ ] Add a poster frame (the last shot) for while the video loads.
- [ ] Put the video and poster under `public/` (for example `public/video/`) and write the render note beside the scripts.

**References:** §17 Victory video and Art style, §18 Asset requirements, §22 Assumptions and dependencies (a renderer for the victory video), `art/BLENDER_NOTES.md`, Story 2.1 storyboard.

### Story 2.3: Play the video at the win, then the final report

As a player who has just held the summit,
I want the video to play when I win and the final report to follow it,
So that the win feels earned and I still see how my city did.

**Acceptance Criteria:**

**Given** the win condition in §13 is met
**When** the victory screen opens
**Then** the summit video plays in place of today's placeholder scene, with the "The mountains are yours" title kept in both languages
**And** a Skip control (button, Escape or a tap) ends it at once
**And** when it ends or is skipped, the final report shows, as it does today
**And** the Final report button under Goals reopens the report without playing the video again, with a way to watch the video again
**And** the video plays with no network after the first visit, because the offline cache includes it (§18)
**And** if the video cannot play (missing file or the browser refuses it), the poster frame or today's placeholder shows and the final report is still reachable
**And** it works on desktop and on phones in landscape, and does not block the game, which can go on after the win
**And** `npm run check` passes, with a test for the victory screen's video, skip and fallback.

**Tasks:**

- [ ] Replace the placeholder scene in `victoryHtml` (`src/ui/goal.ts`) with the video and its poster, and add the Skip control and its handler in the area's action file.
- [ ] Add the Skip and Watch again strings to `src/i18n.ts` in English and Spanish.
- [ ] Make sure the service worker precache in `vite.config.ts` includes the video and poster, and check the build size.
- [ ] Add the fallback to the poster or placeholder when the video fails to load or play.
- [ ] Update §13 (Victory scene: "Today") and §17 to describe the video in place of the placeholder.
- [ ] Add a test for the victory screen (video shown, skip goes to the report, fallback) and check it in the browser on desktop and a phone-sized window.

**References:** §13 Victory scene and Progress display, §16 Interface, §17 Victory video, §18 Offline and Phones, `src/ui/goal.ts`, `src/ui/modals.ts`, Stories 2.1 and 2.2.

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
