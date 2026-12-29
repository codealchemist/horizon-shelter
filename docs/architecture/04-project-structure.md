# 4. Project Structure

Existing folders are as they are on `master`; folders marked **new** are where the listed epic puts its code.
`README.md` ("Code map") says what each existing file holds.

```
horizon-shelter/
├── CLAUDE.md                 agent rules (workflow, keeping changes apart, conventions)
├── README.md                 commands, code map, sim tests, 3D model tools
├── CHANGELOG.md              release notes (release PRs)
├── index.html                fixed UI containers (#hud, #panel, #modal, #world3d, #map, …)
├── vite.config.ts            dev endpoints, site URL in preview tags, dist/sw.js
├── netlify.toml              build, Node 22, cache headers
├── docs/
│   ├── gdd/                  GDD, one file per section (what the game is)
│   ├── architecture/         this document, one file per section (how it is built)
│   └── captures/             screenshots for docs and PRs
├── _bmad-output/             current-state scan of the code (gds-document-project)
├── .claude/skills/           BMAD and Game Dev Studio skills
├── .github/workflows/        release check (pull_request_target), Copilot setup and assignment
├── netlify/functions/        new (epic 5): room and signalling functions
├── public/
│   ├── models/               <type>.glb + <type>.parts.json, scenery.glb
│   ├── media/                new (epics 2 and 4): victory video, soundtrack files
│   ├── icons/, screenshots/  app icons, install screenshots
│   └── manifest.webmanifest, og-image.jpg
├── art/                      Blender scripts (main path), art/sculta/ (alternative); art/out/ is git-ignored
├── scripts/check.ts          npm run check: types, sim tests, build; failures only
├── sim-tests/                <feature>.test.ts, run.ts, setup.ts, balance.ts
└── src/
    ├── main.ts               frame loop, startup, dev helpers (hs.dev), SW registration
    ├── config.ts             every balance number
    ├── state.ts, regions.ts, ground.ts, scatter.ts      state and plain math
    ├── sim.ts, people.ts and the robot step files        rules
    ├── bots.ts               bot allies and solo autopilot
    ├── commands.ts           new (epic 5): Command type, applyCommand, validation
    ├── rng.ts                new (epic 5, or earlier): seeded random stream kept in GameState
    ├── net/                  new (epic 5): session.ts, transport.ts, protocol.ts, sync.ts, signalling.ts
    ├── media.ts              new (epic 2): video and music playback and caching state
    ├── save.ts, theme.ts, i18n.ts, icons.ts, sound.ts, install.ts, poster.ts
    ├── render.ts, minimap.ts the 2D map information layer, the overview minimap
    ├── sw.js                 service worker template
    ├── three/                World3D, terrain, models, crowd, scenery, fx, parts sidecar format and loader
    ├── ui.ts                 UI class
    └── ui/
        ├── actions/          one file per area of buttons; a new area (e.g. net.ts) is a new file listed in index.ts
        ├── panels/           one info panel per file
        ├── side/             one side-panel tab per file; side/buildings/ one building card part per type
        └── hud.ts, menu.ts, modals.ts, forecast.ts, goal.ts, report.ts, keys.ts, helpers.ts, …
```

## Where new things go

| New thing | Place |
| :---- | :---- |
| A rule or mechanic | the sim file for its concern, called from `stepSim` or a robot step list (`DEST_STEPS`, `TURN_STEPS`, `STOPS`) |
| A balance number | `src/config.ts`, read by rule texts through `{n}` |
| A player order | an exported sim function taking ids, not objects; from epic 5 also a `Command` kind (§8) |
| A button | its area's file in `src/ui/actions/` |
| A shortcut | a row in `src/ui/keys.ts` |
| A panel or tab | its own file in `src/ui/panels/` or `src/ui/side/` |
| A string | an EN and ES key in `src/i18n.ts`, grouped by panel |
| A test | a new `sim-tests/<feature>.test.ts` |
| A 3D model | `public/models/<type>.glb` + `<type>.parts.json`, made by a script in `art/` |
| A video or music file | `public/media/` |
| A network message | a type in `src/net/protocol.ts` |
| A Netlify function | `netlify/functions/<name>.mts` |
| A design change | the GDD section file in `docs/gdd/` |
| An architecture change | the section file here, and a row in [14-decisions.md](14-decisions.md) |
