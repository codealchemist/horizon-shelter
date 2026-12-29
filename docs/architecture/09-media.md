# 9. Victory Video and Soundtrack

Epics 2 and 4 add the game's first large media files.

## Victory video (epic 2)

- **Source:** rendered from the game's own robot model and landscape (GDD §17), with the Blender scripts in `art/` as the main path `[ASSUMPTION]`; render settings and the source scene live in `art/` beside the model scripts.
- **File:** one H.264 MP4 at 1080p, 20–40 s, no audio track or a quiet one, aimed at about 6–10 MB `[ASSUMPTION]`; H.264 MP4 plays in every target browser, Safari included.
- **Place:** `public/media/summit.mp4` plus a poster frame `public/media/summit.jpg`.
- **Playback:** an HTML `<video playsinline muted>` in the victory modal (`src/ui/goal.ts`), with a Skip button; when it ends or is skipped, the final report shows as today.
- **Fallback:** if the file is not cached and the network fails, or it cannot play, the current placeholder scene shows; the win itself never waits for the video.
- **Never in the sim:** the sim only sets `victory`; the UI decides to play the video.

## Soundtrack (epic 4)

- **Files:** a few AAC `.m4a` loops in `public/media/music/`, kept small enough for phones `[ASSUMPTION]`; style, length and phase behaviour are still open in GDD §22 item 2.
- **Playback:** a music channel in `src/sound.ts` on the existing Web Audio context, with its own volume and switch in the Graphics tab, saved in `hs.sound`.
- **Phases:** if the music reacts to wave phases, it reads the phase the same way `waveSounds` does (polling the state), never from inside the sim.
- Sound effects stay synthesised (GDD §17, §21).

## Offline caching

Decided by the owner on 2026-12-29 (ADR-17).
- Today the service worker precaches every file of the build on the first visit, about 4 MB with the models.
- Video and music are left out of the install precache and fetched into a separate cache (`hs-media-<version>`) in the background once the game has started, so the first visit on a phone stays small and the installed game still plays them offline afterwards.
- `vite.config.ts` lists `public/media/` files in a second list in `dist/sw.js`; the worker fills that cache after it activates; the media cache is dropped with the build's other caches on update.
- Until the media cache is full, the game behaves as if the files were missing (fallbacks above).
