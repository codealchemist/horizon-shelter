import { ok } from './setup.ts';
import { createServer } from 'vite';

// The Graphics tab: one switch per on/off setting, each click flips and saves it. UI code needs Vite's raw SVG imports.
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
const setItem = localStorage.setItem;
try {
  (globalThis as any).matchMedia = () => ({ matches: false });
  const { UI } = await server.ssrLoadModule('/src/ui.ts');
  const { graphicsPanel } = await server.ssrLoadModule('/src/ui/side.ts');
  const { defaultTheme } = await server.ssrLoadModule('/src/theme.ts');

  const theme = defaultTheme();
  let saved: any = null;
  localStorage.setItem = (_key, value) => { saved = JSON.parse(value); };
  const applied: string[] = [];
  const ui = Object.assign(Object.create(UI.prototype), {
    theme, getState: () => ({}), renderer: { selected: null }, onQuality: (q: string) => applied.push(q),
  });
  const click = (act: string) => ui.onClick({ target: { closest: () => ({ dataset: { act } }) } });
  const switches = () => Object.fromEntries([...graphicsPanel(theme).matchAll(/role="switch" aria-checked="(true|false)" data-act="([^"]+)"/g)]
    .map((m) => [m[2], m[1] === 'true']));

  const settings: Record<string, (th: any) => boolean> = {
    quality: (th) => th.view.quality === 'high',
    autooverview: (th) => th.view.autoOverview,
    'layer:grid': (th) => th.layers.grid,
    'layer:labels': (th) => th.layers.labels,
    'layer:workers': (th) => th.layers.workers,
    'layer:coverage': (th) => th.layers.coverage,
  };
  ok(`Graphics shows six switches in order (${Object.keys(switches())})`, Object.keys(switches()).join() === Object.keys(settings).join());
  for (const [act, read] of Object.entries(settings)) {
    const before = read(theme);
    const flips = [!before, before].every((want) => {
      saved = null;
      click(act);
      return read(theme) === want && switches()[act] === want && saved !== null && read(saved) === want;
    });
    ok(`Graphics switch ${act} flips both ways, shows it and saves it`, flips);
  }
  ok(`The quality switch applies the new quality (${applied})`, applied.join() === 'low,high');
  ok('FX intensity stays a slider', /type="range"[^>]*data-theme="fx"/.test(graphicsPanel(theme)));
} finally {
  localStorage.setItem = setItem;
  await server.close();
}
