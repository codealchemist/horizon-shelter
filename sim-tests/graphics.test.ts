import { ok } from './setup.ts';
import { createServer } from 'vite';

// The Graphics tab: one switch per on/off setting, each click flips and saves it. UI code needs Vite's raw SVG imports.
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
const setItem = localStorage.setItem;
try {
  const compact = { matches: false };
  (globalThis as any).matchMedia = (query: string) => query.includes('860px') ? compact : { matches: false };
  const { UI, readSections } = await server.ssrLoadModule('/src/ui.ts');
  const { graphicsPanel } = await server.ssrLoadModule('/src/ui/side.ts');
  const { defaultTheme, mergeTheme } = await server.ssrLoadModule('/src/theme.ts');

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
    'layer:badges': (th) => th.layers.badges,
  };
  ok(`Graphics shows seven switches in order (${Object.keys(switches())})`, Object.keys(switches()).join() === Object.keys(settings).join());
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
  // The B key: the same setting, only on the map of a running game
  Object.assign(ui, { gameStarted: true, modal: null, view: 'map' });
  const body = { tagName: 'BODY' };
  /** Whether the key flipped the badges and the Graphics switch with them; puts the setting back on. */
  const flips = (key: any = {}, on: any = {}) => {
    const before = { modal: ui.modal, view: ui.view, gameStarted: ui.gameStarted };
    saved = null;
    Object.assign(ui, on).onKey({ key: 'b', target: body, ...key });
    const off = !theme.layers.badges && !switches()['layer:badges'] && saved?.layers.badges === false;
    theme.layers.badges = true;
    Object.assign(ui, before);
    return off;
  };
  ok('B hides the building badges, moves the switch and saves it', flips() && flips({ key: 'B' }));
  theme.layers.badges = false;
  ui.onKey({ key: 'b', target: body });
  ok('B shows them again', theme.layers.badges && saved.layers.badges);
  ok('B works with a slider focused', flips({ target: { tagName: 'INPUT', type: 'range' } }));
  const ignored: [string, any, any?][] = [
    ['in a modal', {}, { modal: { kind: 'menu' } }], ['in the overview', {}, { view: 'overview' }], ['before a game', {}, { gameStarted: false }],
    ['in a text field', { target: { tagName: 'INPUT', type: 'text' } }], ['in a text area', { target: { tagName: 'TEXTAREA' } }],
    ['with Ctrl', { ctrlKey: true }], ['with Cmd', { metaKey: true }], ['with Alt', { altKey: true }], ['held down', { repeat: true }], ['as another key', { key: 'n' }],
  ];
  for (const [when, key, on] of ignored) ok(`B does nothing ${when}`, !flips(key, on) && saved === null);
  ui.sections = readSections();
  ok('Both sections start open', ui.sections.forecast && ui.sections.goals);
  const press = (key: string) => ui.onKey({ key, target: body });
  for (const [when, event, state] of ignored) {
    if (state?.view) continue;
    const before = { modal: ui.modal, gameStarted: ui.gameStarted };
    Object.assign(ui, state).onKey({ key: 'g', target: body, ...event });
    ok(`G does nothing ${when}`, ui.sections.goals);
    Object.assign(ui, before);
  }
  ui.view = 'overview';
  press('f');
  ok('F closes only Forecast in overview', !ui.sections.forecast && ui.sections.goals);
  ui.view = 'map';
  press('G');
  const desktop = saved;
  const getItem = localStorage.getItem;
  localStorage.getItem = () => JSON.stringify(desktop);
  const restored = readSections();
  localStorage.getItem = getItem;
  ok('G works on map and both choices persist', !restored.forecast && !restored.goals);
  compact.matches = true;
  click('section:forecast');
  ok('Compact Forecast opens', ui.compactSection === 'forecast');
  press('g');
  ok('Compact Goals replaces Forecast', ui.compactSection === 'goals');
  click('section:goals');
  ok('Compact choices never overwrite desktop', ui.compactSection === null && saved === desktop);
  compact.matches = false;
  ok('Only the badges row shows a shortcut', [...graphicsPanel(theme).matchAll(/<kbd[^>]*>([^<]*)<\/kbd>/g)].map((m) => m[1]).join() === 'B');

  const old = JSON.parse(JSON.stringify(theme));
  delete old.layers.badges;
  ok('A saved theme without the badges layer loads with badges on', mergeTheme(defaultTheme(), old).layers.badges === true);
  old.layers.badges = false;
  ok('A saved theme keeps the badges off', mergeTheme(defaultTheme(), old).layers.badges === false);
  ok('FX intensity stays a slider', /type="range"[^>]*data-theme="fx"/.test(graphicsPanel(theme)));
} finally {
  localStorage.setItem = setItem;
  await server.close();
}
