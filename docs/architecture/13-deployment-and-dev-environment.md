# 13. Deployment and Development Environment

## Deployment

- Netlify builds with `npm run build` (Node 22) and publishes `dist/`.
- Every pull request gets a deploy preview; the owner tests there.
- Production deploys stay manual (owner, 2026-12-28): `npm run deploy`, or a deploy from Netlify after a release PR is merged.
- Releases go through release PRs (`release/vX.Y.Z`) that change only the version and `CHANGELOG.md`, guarded by the Release check workflow.
- Cache headers (`netlify.toml`): `sw.js`, `index.html` and the manifest are never stale; hashed assets are immutable; models revalidate daily; media files (epics 2, 4) get the same rule as models `[ASSUMPTION]`.
- The service worker's cache name carries the build version, so a deploy replaces the offline copy.
- Epic 5 adds Netlify Functions and Blobs, deployed with the same site; deploy previews get their own Blobs data by using the deploy context in the store or key name.

## Development environment

### Prerequisites

- Node 22 and npm (the lockfile is npm's).
- A WebGL browser for the preview.
- For models: the sandboxed Blender runner (`art/run_in_blender.py`) or Docker for Sculta (`art/sculta/sculta.sh`).
- The local `gh` is old (1.11) and not signed in: see `CLAUDE.md` for the token command.

### Setup commands

```bash
npm install          # dependencies from package-lock.json
npm run dev          # Vite dev server (the agents' preview "horizon-shelter" uses port 5178)
npm run check        # types, sim tests and build; failures only
npm test -- <name>   # one sim test file
npm run balance      # bot-played balance runs
npm run build        # production build into dist/
```

### AI tooling (MCP servers)

- The workflow's engine MCP list covers Unity, Unreal, Godot, Phaser and Roblox; none applies to a Three.js and Vite game.
- Agents use the browser preview tools and the `hs.dev` in-page helpers instead; no game MCP server is planned.
- An MCP can be added later if one for Three.js scenes proves useful.
