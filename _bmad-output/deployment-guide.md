# Horizon & Shelter: Deployment Guide

**Date:** 2026-12-28

## Infrastructure

The game is a static site. There is no server, database or API: Netlify serves the files in `dist/`, and everything
else runs in the player's browser.

## Build

```bash
npm run build   # tsc --noEmit && vite build
```

The build:

- typechecks the whole project and bundles it to `dist/` with hashed file names;
- copies `public/` as is (models, sidecars, icons, manifest, preview images);
- fills the site's absolute URL into the link preview tags in `index.html` (`%SITE_URL%`), from `SITE_URL` or, on
  Netlify, from `URL`;
- writes `dist/sw.js` from `src/sw.js`, with this build's version and the list of every file to precache.

## Netlify

`netlify.toml`:

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Publish directory | `dist` |
| Node version | `22` |

Headers:

| Path | Header |
| --- | --- |
| `/sw.js` | `Cache-Control: no-cache`, `Service-Worker-Allowed: /` |
| `/index.html` | `Cache-Control: no-cache` |
| `/manifest.webmanifest` | `Content-Type: application/manifest+json`, `Cache-Control: no-cache` |
| `/assets/*` | `Cache-Control: public, max-age=31536000, immutable` |
| `/models/*` | `Cache-Control: public, max-age=86400, must-revalidate` |
| `/*` | `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` |

Deploy commands (need the Netlify CLI, logged in and linked):

```bash
npm run deploy        # netlify deploy --build --prod
npm run deploy:draft  # the same to a draft URL, to check before it goes live
```

The owner tests branches and PRs on Netlify deploy previews before merging.

## Offline play and install

- The service worker is registered only in production builds. On install it caches every file of the build, so the
  installed game starts and plays offline. Pages are network-first (a new deploy shows on the next start); everything
  else is cache-first. Activating a new build drops the caches of older builds.
- `public/manifest.webmanifest` sets fullscreen and landscape; icons are in `public/icons/` (drawn by
  `python3 -I art/make_icons.py`).
- The welcome and pause menus offer **Install the game** where the browser supports it, or show Safari's home-screen
  or Dock steps.

## CI/CD

There is no CI job that builds, tests or deploys. The two GitHub Actions workflows support agent work:

- `copilot-setup-steps.yml`: prepares GitHub Copilot's machine (checkout, Node 22, `npm ci`).
- `assign-copilot-on-label.yml`: when an issue has `agent:copilot` and `status:ready`, assigns Copilot and moves the
  label to `status:in-progress` (needs the `COPILOT_ASSIGN_TOKEN` secret).

Checks before merging are run by people and agents with `npm run check`. Netlify builds the deploy previews.

## Updating the share images

In the dev build, set up a good-looking game, close the map, then **Dev → Save share images**. It writes
`public/og-image.jpg` (1200×630, with the title) and `public/screenshots/overview-wide.jpg` (the install dialog's
screenshot). Commit them like code.
