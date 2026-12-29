# 2. Technology Stack

## Core technologies

Versions are the ones locked in `package-lock.json` on 2026-12-29.
Upgrading any of them is its own PR with `npm run check` and a browser check; this document does not ask for upgrades.

| Technology | Locked version | Role |
| :---- | :---- | :---- |
| TypeScript | 5.9.3 | Language for sim, UI, tests and build scripts |
| Vite | 6.4.6 | Dev server (port 5178 preview `horizon-shelter`), build, SW generation, dev-only endpoints |
| Three.js | 0.170.0 | 3D overview and orthographic map in one scene; `GLTFLoader` for models |
| @types/three | 0.170.0 | Types for Three.js, kept on the same minor as `three` |
| @tabler/icons | 3.59.0 | Outline SVG icons swapped in for emoji by `iconize` |
| tsx | 4.23.16 | Runs `sim-tests/` and `scripts/check.ts` in Node |
| Node | 22 (Netlify build) | Build and tests |
| Web Audio | browser | Synthesised action and phase sounds (`src/sound.ts`) |
| Service worker | browser | Offline play (`src/sw.js`, written to `dist/sw.js` at build) |
| Netlify | hosted | Static `dist/`, cache headers, deploy previews |
| Blender (scripted) / Sculta 0.4.7 | tools | 3D models as GLB with a `.parts.json` sidecar |

Rules:
- Runtime dependencies stay limited to `three` and `@tabler/icons`; a new runtime dependency needs the owner's yes in the PR.
- `three` and `@types/three` move together.
- Online co-op needs no new runtime library: browsers have `RTCPeerConnection` and `RTCDataChannel` built in.

## Integration points

| Integration | Where | Notes |
| :---- | :---- | :---- |
| Browser storage | `src/save.ts`, `src/theme.ts`, `src/i18n.ts`, `src/sound.ts`, `src/ui/forecast.ts` | Keys listed in §7 |
| Service worker | `src/sw.js`, `vite.config.ts` (`serviceWorker()`) | Registered in production builds only (`src/main.ts`) |
| Dev-server endpoints | `vite.config.ts` | `POST /__dev/theme-defaults`, `POST /__dev/share-image`; dev build only |
| Install prompt | `src/install.ts` | Chromium prompt or Safari steps |
| Share sheet | `src/poster.ts`, `src/ui/report.ts` | PNG cards through the Web Share API, else a download |
| Netlify Functions + Blobs | `netlify/functions/` (new, epic 5) | Room codes and WebRTC signalling only |
| STUN/TURN | browser ICE config (new, epic 5) | Public STUN; a free TURN service for strict networks `[ASSUMPTION]` |
