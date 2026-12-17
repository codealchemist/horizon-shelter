# Horizon & Shelter: notes for Claude

Wave-based survival prototype: Vite + TypeScript, Three.js world (overview + top-down map) with a 2D information canvas over the map, EN/ES text. 3D is required: there is no 2D-only fallback.
README.md has the commands, the code map (what each file holds) and how the sim tests work. Read it before exploring.
Design doc: `horizon-shelter-game-design-prototype-specs-gdd.md`. Update it when a mechanic or a panel changes.

## Workflow
- **Git:** commit directly on master. The remote is `origin` (GitHub, `codealchemist/horizon-shelter`). Commit only after the user says so, then ask about the next step. Push only when the user asks.
- **Tickets:** work for later goes in GitHub Issues on `codealchemist/horizon-shelter` (`gh issue create`), never only in a chat message. File one for each planned feature, each bug found outside the current task, and each review finding that is skipped.
  - Body: what is wrong or wanted, where in the code (files, functions), and how to check it is done. Labels: `bug`, `enhancement` or `cleanup`.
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

## Conventions
- **Strings:** every user-facing string is an i18n key with both EN and ES in `src/i18n.ts`, with new keys grouped by panel. Plain words: no jargon, no abbreviations a player wouldn't know. Use singular forms (`…1` keys) for counts of 1.
- **Numbers:** balance numbers live in `src/config.ts`, never inline. Rule texts read their values from config (`{n}` placeholders).
- **UI:** the UI builds HTML strings. Read only the file for the panel you change:
  - `src/ui.ts`: the `UI` class (HUD, menu, modal state). Clicks go through `data-act="act:arg"`, handled by the switch in `onClick`.
  - `src/ui/panels/<name>.ts`: one info panel each (`materials`, `energy`, `stability`, `wave`, `population`), a function taking `InfoCtx` (state, tab, filter, theme).
  - `src/ui/report.ts`: event report modal and history. `src/ui/side.ts`: Build / Research / Reports / Log / Graphics / Dev panels.
  - **Dev features go in the Dev tab** (`devPanel`, `devLive` in `src/ui/side.ts`), which only the dev build shows (`import.meta.env.DEV`). Graphics holds only player settings.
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
- **Headless code:** sim code (`sim.ts`, `people.ts`, `state.ts`, `bots.ts`) must run in Node with no DOM. Don't import `ui`, `render`, `icons` or Vite-only `?raw` imports there.
