import { writeFileSync } from 'node:fs';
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

export default defineConfig({
  plugins: [saveDefaults()],
  build: {
    // The 3D overview (Three.js) is a separate chunk loaded after the game starts.
    chunkSizeWarningLimit: 700,
  },
});
