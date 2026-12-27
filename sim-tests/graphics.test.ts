import { ok } from './setup.ts';
import type { Area } from '../src/render.ts';
import { createServer } from 'vite';

// The Graphics tab: one switch per on/off setting, each click flips and saves it. UI code needs Vite's raw SVG imports.
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
const setItem = localStorage.setItem;
try {
  const compact = { matches: false };
  (globalThis as any).matchMedia = (query: string) => query.includes('860px') ? compact : { matches: false };
  const { UI, readExpandedCard } = await server.ssrLoadModule('/src/ui.ts');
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
    badges: (th) => th.layers.badges,
  };
  ok(`Graphics shows three switches in order (${Object.keys(switches())})`, Object.keys(switches()).join() === Object.keys(settings).join());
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
    const off = !theme.layers.badges && !switches().badges && saved?.layers.badges === false;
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
  ui.desktopCard = readExpandedCard();
  ui.resetCompact();
  ui.drawerCovers = () => false;
  localStorage.setItem = (key, value) => { if (key === 'hs.expandedCard') saved = value; };
  ok('Forecast starts expanded', ui.expandedCard === 'forecast');
  const press = (key: string) => ui.onKey({ key, target: body });
  for (const [when, event, state] of ignored) {
    if (state?.view) continue;
    const before = { modal: ui.modal, gameStarted: ui.gameStarted };
    Object.assign(ui, state).onKey({ key: 'g', target: body, ...event });
    ok(`G does nothing ${when}`, ui.expandedCard === 'forecast');
    Object.assign(ui, before);
  }
  ui.view = 'overview';
  press('f');
  ok('F leaves expanded Forecast alone', ui.expandedCard === 'forecast' && saved === null);
  ui.drawerCovers = () => true;
  press('g');
  ok('Drawer blocks Goals', ui.expandedCard === 'forecast');
  ui.drawerCovers = () => false;
  ui.view = 'map';
  press('G');
  const desktop = saved;
  const getItem = localStorage.getItem;
  localStorage.getItem = () => desktop;
  const restored = readExpandedCard();
  localStorage.getItem = () => 'invalid';
  ok('Invalid preference falls back to Forecast', readExpandedCard() === 'forecast');
  localStorage.getItem = getItem;
  ok('G selects Goals on the map and persists it', restored === 'goals' && ui.expandedCard === 'goals');
  compact.matches = true;
  ok('Compact starts with Forecast and no overlay', ui.expandedCard === 'forecast' && !ui.detailsOpen);
  click('section:forecast');
  ok('Compact Forecast opens', ui.detailsOpen);
  press('g');
  ok('Compact Goals replaces Forecast', ui.expandedCard === 'goals' && ui.detailsOpen);
  press('g');
  ok('Active key leaves details open', ui.detailsOpen);
  click('section:goals');
  ok('Click closes details', !ui.detailsOpen);
  click('section:forecast');
  ok('Compact choices never overwrite desktop', ui.expandedCard === 'forecast' && saved === desktop);
  compact.matches = false;
  ok('Desktop selection returns', ui.expandedCard === 'goals');
  ui.view = 'overview';
  press('F');
  ok('F switches back to Forecast in overview and saves it', ui.expandedCard === 'forecast' && saved === 'forecast');
  ok('Only the badges row shows a shortcut', [...graphicsPanel(theme).matchAll(/<kbd[^>]*>([^<]*)<\/kbd>/g)].map((m) => m[1]).join() === 'B');

  // The number keys: the bottom bar's areas, in its order, from the map and the overview
  const { AREAS, areaKey } = await server.ssrLoadModule('/src/render.ts');
  const { setLang } = await server.ssrLoadModule('/src/i18n.ts');
  const { createState } = await server.ssrLoadModule('/src/state.ts');
  const order = ['north_ridge:0', 'perimeter:0', 'center:0', 'perimeter:1', 'lowlands:0'];
  const region = { sector: 'north_ridge', wing: -1, region: 'r1' };
  /** The areas a key opens, with the drawer closed unless `on` says otherwise. */
  const opens = (key: any, on: any = {}) => {
    const opened: string[] = [];
    const nav = Object.assign(Object.create(UI.prototype), {
      theme, gameStarted: true, modal: null, view: 'map', renderer: { area: region },
      drawerCovers: () => false, openArea: (a: Area) => opened.push(areaKey(a)), ...on,
    });
    nav.onKey({ key: '1', target: body, ...key });
    return opened.join();
  };
  for (const [i, area] of order.entries()) {
    const key = { key: String(i + 1) };
    ok(`${key.key} opens ${area} from the map and the overview`, opens(key) === area && opens(key, { view: 'overview' }) === area);
  }
  ok('A number opens an area with a slider focused', opens({ target: { tagName: 'INPUT', type: 'range' } }) === order[0]);
  for (const key of ['0', '6', '7', '8', '9']) ok(`${key} does nothing`, opens({ key }) === '');
  for (const [when, key, on] of ignored) {
    if (when !== 'in the overview' && when !== 'as another key') ok(`1 does nothing ${when}`, opens(key, on) === '');
  }
  ok('1 does nothing with the side drawer over the game', opens({}, { drawerCovers: () => true }) === '');

  const game = createState(1);
  localStorage.setItem = () => {}; // setLang saves a plain string, not a theme
  const bar = (area: Area) => [...(Object.assign(Object.create(UI.prototype), { view: 'map', renderer: { area } }).viewbar(game) as string)
    .matchAll(/<button class="([^"]*)" data-act="area:[^"]*" aria-keyshortcuts="(\d)" title="([^"]*)">([^<]*)<kbd aria-hidden="true">(\d)<\/kbd>/g)];
  for (const [lang, word, center] of [['es', 'Atajo', 'Centro'], ['en', 'Shortcut', 'Center']]) {
    setLang(lang);
    const buttons = bar(AREAS[2]);
    ok(`Each area button shows and announces its number (${lang})`, buttons.length === 5
      && buttons.every((m, i) => m[2] === String(i + 1) && m[5] === m[2] && m[3] === `${word}: ${i + 1}`) && buttons[2][4].includes(center));
    ok(`The bar highlights only the open area (${lang})`, buttons.map((m) => m[1].includes('on')).join() === 'false,false,true,false,false');
  }
  ok('On a claimed region the buttons keep their numbers and none is highlighted',
    bar(region as Area).length === 5 && bar(region as Area).every((m) => !m[1].includes('on')));
  Object.assign(game.wave, { events: ['flood'], revealedAt: 0, riskKnown: true, impactEnded: false });
  const marked = bar(AREAS[2]).map((m) => m[4].startsWith('⚠') && m[1].includes('risk'));
  ok(`Threatened areas keep their ⚠ mark (${marked})`, marked.join() === 'false,true,false,true,true');

  const old = JSON.parse(JSON.stringify(theme));
  delete old.layers.badges;
  ok('A saved theme without the badges setting loads with badges on', mergeTheme(defaultTheme(), old).layers.badges === true);
  old.layers.badges = false;
  ok('A saved theme keeps the badges off', mergeTheme(defaultTheme(), old).layers.badges === false);
  for (const badges of [true, false]) {
    const layers = { grid: false, labels: false, workers: false, coverage: false, badges };
    const merged = mergeTheme(defaultTheme(), { ...old, layers });
    ok(`A theme with the removed layers off keeps only its badges setting (${badges})`, JSON.stringify(merged.layers) === JSON.stringify({ badges }));
  }
  ok('FX intensity stays a slider', /type="range"[^>]*data-theme="fx"/.test(graphicsPanel(theme)));
} finally {
  localStorage.setItem = setItem;
  await server.close();
}
