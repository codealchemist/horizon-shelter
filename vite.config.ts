import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const DEFAULTS_FILE = fileURLToPath(new URL('./src/theme.defaults.json', import.meta.url));

/**
 * Dev server only: POST /__dev/theme-defaults with the Graphics settings that differ from the built-in values,
 * and they are written to src/theme.defaults.json as the game's defaults. The page is not reloaded.
 */
function saveDefaults(): Plugin {
  let lastSave = 0;
  return {
    name: 'hs-save-defaults',
    apply: 'serve',
    // A save from the page must not reload it (and reset the game); other edits to the file reload as usual.
    handleHotUpdate(ctx) {
      if (ctx.file === DEFAULTS_FILE && Date.now() - lastSave < 2000) return [];
    },
    configureServer(server) {
      server.middlewares.use('/__dev/theme-defaults', (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            const data = JSON.parse(body);
            if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('expected an object');
            lastSave = Date.now();
            writeFileSync(DEFAULTS_FILE, JSON.stringify(data, null, 2) + '\n');
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, file: 'src/theme.defaults.json' }));
          } catch (err) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          }
        });
      });
    },
  };
}

/** Where Dev → Save share images writes each image (the page sends PNG data URLs). */
const SHARE_FILES: Record<string, string> = {
  og: 'public/og-image.jpg',
  wide: 'public/screenshots/overview-wide.jpg',
};

/** Dev server only: POST /__dev/share-image?name=og|wide with a JPEG data URL writes that image into public/. */
function saveShareImages(): Plugin {
  return {
    name: 'hs-save-share-images',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev/share-image', (req, res) => {
        const name = new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? '';
        const file = SHARE_FILES[name];
        if (req.method !== 'POST' || !file) { res.statusCode = 400; res.end(); return; }
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => {
          const body = Buffer.concat(chunks).toString();
          const m = /^data:image\/jpeg;base64,(.+)$/.exec(body);
          if (!m) { res.statusCode = 400; res.end(JSON.stringify({ ok: false, error: 'expected a JPEG data URL' })); return; }
          const out = fileURLToPath(new URL('./' + file, import.meta.url));
          mkdirSync(dirname(out), { recursive: true });
          writeFileSync(out, Buffer.from(m[1], 'base64'));
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true, file }));
        });
      });
    },
  };
}

/**
 * The site's address for the link preview tags, which need absolute URLs: SITE_URL if set, else Netlify's URL
 * (the site's main address, set during Netlify builds). Without either (the dev server, a local build) the tags
 * point at the page's own server.
 */
function siteUrl(): Plugin {
  const url = (process.env.SITE_URL || process.env.URL || '').replace(/\/$/, '');
  return {
    name: 'hs-site-url',
    transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', url),
    writeBundle(options) {
      if (!url || !options.dir) return;
      // Desktop Chromium compares the related app ID with the resolved manifest ID.
      const file = join(options.dir, 'manifest.webmanifest');
      const manifest = JSON.parse(readFileSync(file, 'utf8'));
      const app = manifest.related_applications[0];
      app.id = new URL(manifest.id, url).href;
      app.url = new URL(app.url, url).href;
      writeFileSync(file, JSON.stringify(manifest, null, 2));
    },
  };
}

/**
 * Build only: writes dist/sw.js, the service worker that lets the installed game start and play offline. It lists
 * every file of the build to cache on install; its cache name is a hash of those files and of the worker's own code, so a new deploy replaces
 * the old cache once the new worker takes over.
 */
function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'hs-service-worker',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const f of readdirSync(dir)) {
          const p = join(dir, f);
          if (statSync(p).isDirectory()) walk(p);
          else files.push('/' + relative(outDir, p).split(sep).join('/'));
        }
      };
      walk(outDir);
      const precache = files.filter((f) => f !== '/sw.js' && f !== '/og-image.jpg' && !f.startsWith('/screenshots/') && !f.endsWith('.DS_Store'));
      const template = readFileSync(fileURLToPath(new URL('./src/sw.js', import.meta.url)), 'utf8');
      const hash = createHash('sha256').update(template);
      for (const f of precache.sort()) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = hash.digest('hex').slice(0, 12);
      writeFileSync(join(outDir, 'sw.js'), template.replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(['/', ...precache.filter((f) => f !== '/index.html')])));
    },
  };
}

export default defineConfig({
  plugins: [saveDefaults(), saveShareImages(), siteUrl(), serviceWorker()],
  build: {
    // The 3D overview (Three.js) is a separate chunk loaded after the game starts.
    chunkSizeWarningLimit: 750,
  },
});
