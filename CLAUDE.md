# Horizon & Shelter: notes for Claude

Wave-based survival prototype: Vite + TypeScript, Three.js world (overview + top-down map) with a 2D information canvas over the map, EN/ES text. 3D is required: there is no 2D-only fallback.
README.md has the commands, the code map (what each file holds) and how the sim tests work. Read it before exploring.
Design: the Game Design Document (GDD) in `docs/gdd/`, one file per section, indexed in `docs/gdd/gdd.md`. When a mechanic or a panel changes, update the section file for it: one sentence per line, no line over 300 characters.

## Workflow
- **Git:** commit directly on master. The remote is `origin` (GitHub, `codealchemist/horizon-shelter`). Commit only after the user says so, then ask about the next step. Push only when the user asks.
- **Tickets:** work for later goes in GitHub Issues on `codealchemist/horizon-shelter` (`gh issue create`), never only in a chat message. File one for each planned feature, each bug found outside the current task, and each review finding that is skipped.
  - Body: what is wrong or wanted, where in the code (files, functions), and how to check it is done.
  - Labels: exactly one type and one release level, set when the issue is created. The release notes group by them, so never leave them to be guessed.
    - Type: `type:feature` (players notice something new), `type:fix` (something did not work), `type:refactor` (simpler or shared code, no change players notice), `type:docs` (documentation only), `type:chore` (tooling, workflows, dependencies, setup).
    - Release level: `release:major` (breaks saves or removes something players rely on), `release:minor` (feature), `release:patch` (fix, or a chore that changes the shipped game), `release:none` (refactor, docs and other chores).
    - A BMAD story or spec that becomes an issue keeps its type: a quick-dev spec's `type:` maps `feature`, `bugfix`, `refactor` and `chore` to `type:feature`, `type:fix`, `type:refactor` and `type:chore`; a story with no type gets one before the issue is created.
    - A pull request that closes an issue (`Fixes #12`) takes the issue's labels. A pull request with no issue to close carries both labels itself.
    - The web forms in `.github/ISSUE_TEMPLATE/` set both labels; issues made with `gh` or the API need them added by hand.
  - Before starting work, check `gh issue list` for a matching issue; reference it in the commit (`Fixes #12`) so it closes when pushed.
  - `gh` is not signed in: it uses git's saved token for this repo, in the same command and never printed. Git keys it by repo path (`credential.useHttpPath`), so the path is required: `GITHUB_TOKEN="$(printf 'protocol=https\nhost=github.com\npath=codealchemist/horizon-shelter.git\n\n' | git credential fill | sed -n 's/^password=//p')" gh issue list -R codealchemist/horizon-shelter`. The local `gh` is old (1.11): no `gh label`; use `gh api` for labels.
- **Check everything with one command:** `npm run check` runs types, sim tests and the build, and prints only failures.
  - Sim tests play random games, so a rare test-only FAIL can be noise: run `npm test` once more before digging in.
  - `npm test -- <name>` runs a single test file.
- **Balance changes:** compare `npm run balance` before and after, over several runs.
- **Browser checks:** use the preview named `horizon-shelter` (port 5178, from `.claude/launch.json`).
  - Set a game up in one call, then check with DOM queries (`read_page`, `javascript_tool`).
  - Take a screenshot only for visual changes, one per change, at scale 0.5–0.8.
  - Check the phone layout with `resize_window` preset `mobile`, then reset it to `desktop`.
  - Every file edit reloads the page through HMR and resets the game, so set it up again after edits.

## In-page globals
- `hs.state`, `hs.ui`, `hs.renderer`, `hs.world`.
- `await hs.dev.setup({ wave: 6, players: 3, phase: 'alert', lang: 'en' })` starts a game, lets the bots play up to that point, closes modals and returns a one-line summary.
- `hs.dev.run(seconds)` advances the game; `hs.dev.summary()` returns the summary line.
- `hs.ui.openModal({ kind: 'info', key: 'materials' | 'energy' | 'stability' | 'wave' | 'population' })` and `{ kind: 'report', id }` open panels directly.

## Keeping changes apart
Several branches are open at once, so unrelated features must not edit the same lines (`npm test -- structure` checks part of this):
- **Imports:** more than four names, or a line over 120 characters: one name per line, sorted. Import from the file that defines a name.
- **Shared lists and tables:** insert in sorted order, never at the end. Lists where order matters (`DEST_STEPS`, `TURN_STEPS`) say so.
- **A new button** goes in its area's file in `src/ui/actions/`; **a new shortcut** is a row in `src/ui/keys.ts`.
- **What only one building shows** on its card goes in its own file in `src/ui/side/buildings/`, listed in `index.ts` there.
- **A new robot behaviour** is a step in its concern's file (`batteries.ts`, `pickup.ts`, `cover.ts`…) and a line in `DEST_STEPS` or `TURN_STEPS` (`src/people.ts`), or a row in `STOPS` (`src/movement.ts`) for what it does on arrival.
- **New tests** go in a new `sim-tests/<feature>.test.ts`, not at the end of an existing file.

## Conventions
- **Strings:** every user-facing string is an i18n key with both EN and ES in `src/i18n.ts`, with new keys grouped by panel. Plain words: no jargon, no abbreviations a player wouldn't know. Use singular forms (`…1` keys) for counts of 1.
- **Numbers:** balance numbers live in `src/config.ts`, never inline. Rule texts read their values from config (`{n}` placeholders).
- **UI:** the UI builds HTML strings. Read only the file for the panel you change:
  - `src/ui.ts`: the `UI` class (state, modals, redraw). Clicks go through `data-act="act:arg"`, handled by `act`'s entry in `src/ui/actions/<area>.ts`. The header is `src/ui/hud.ts`, the main menu `src/ui/menu.ts`.
  - `src/ui/panels/<name>.ts`: one info panel each (`materials`, `energy`, `stability`, `wave`, `population`), a function taking `InfoCtx` (state, tab, filter, theme).
  - `src/ui/report.ts`: event report modal and history. `src/ui/side/<name>.ts`: the side panel, one file per tab, with the Build tab split into `plot`, `building`, `crew`, `robot` and `pickup`.
  - **Dev features go in the Dev tab** (`devPanel`, `devLive` in `src/ui/side/dev.ts`), which only the dev build shows (`import.meta.env.DEV`). Graphics holds only player settings.
  - Info panels use `mxFrame` (headline, chips, one `insight` line, tabs) with the shared helpers in `src/ui/helpers.ts`: `stackBar`, `meter`, `sparkline`, `miniBars`, `chip`, `tabsRow`, `filterRow`, `ruleCards`.
  - Panel files return HTML only; `iconize` runs where `UI` writes it (`set`, `renderModal`). New UI state lives on `UI` and is passed in.
  - Colour meanings: green, yellow and red only for status. Each resource has its own hue: materials amber, energy yellow, robots blue, stability teal.
- **Icons:** write emoji in strings. `iconize` swaps them for Tabler SVG icons when the HTML is written.
  - A new emoji needs an entry in `EMOJI_ICON` in `src/icons.ts`.
  - On the canvas, use `iconImage(name, color)`.
- **Shared formulas:** when the UI shows a number the sim computes (regen, rates, income), export the sim's function and call it. Never re-derive it in the UI.
- **Graphics defaults:** the game's starting Graphics settings are the built-in values in `src/theme.ts` plus `src/theme.defaults.json`. In the dev build, Dev → Save as game defaults writes the user's current settings (only what differs from built-in) to that file through a dev-server endpoint in `vite.config.ts`. Commit the file like code.
- **Map layers:** the map is the 3D world seen straight down (orthographic, `World3D.drawMap`), so map coordinates line up with the canvas in `src/render.ts` with no projection. Art belongs in the 3D world (Blender models, or Sculta as the alternative: see README "3D models: two tools"). Before writing a model, read `art/BLENDER_NOTES.md` (Blender, run through `art/run_in_blender.py`) or `art/sculta/NOTES.md` (Sculta, run only through `art/sculta/sculta.sh`). The canvas draws only information (rings, bars, badges, markers) and takes the taps.
- **Robots:** the game's workers are robots, but the code still calls them people (`Person`, `s.people`, `injured` = damaged). User-facing text always says robots.
- **Headless code:** sim code (`sim.ts`, `people.ts` and the robot files it steps through, `state.ts`, `bots.ts`) must run in Node with no DOM. Don't import `ui`, `render`, `icons` or Vite-only `?raw` imports there.
