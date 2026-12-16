import './style.css';
import { runBots } from './bots';
import { getLang, setLang, t } from './i18n';
import { iconize } from './icons';
import { HOME, Minimap } from './minimap';
import { Renderer } from './render';
import { AUTOSAVE, saveSlot } from './save';
import { activeEvents, advanceClock, tick } from './sim';
import { createState, GameState, landBounds } from './state';
import { loadTheme } from './theme';
import type { World3D } from './three/world';
import { UI } from './ui';

setLang(getLang());

let state: GameState = createState(1);
let running = false;
let lastWave = 1;
const theme = loadTheme();
const renderer = new Renderer(document.getElementById('map') as HTMLCanvasElement, theme);
const minimap = new Minimap(document.querySelector('#minimap canvas') as HTMLCanvasElement);

const ui = new UI(
  () => state,
  renderer,
  theme,
  (players, bots) => {
    state = createState(players, bots);
    lastWave = 1;
    renderer.fit();
    running = true;
  },
  (loaded) => {
    state = loaded;
    lastWave = loaded.wave.number;
    renderer.fit();
    running = true;
  },
);
minimap.onOffer = (id) => ui.openOffer(id);

// The 3D world: the overview, and the map under the information canvas (render.ts).
let world: World3D | null = null;
ui.setView('overview');
import('./three/world')
  .then(({ World3D }) => {
    world = new World3D(
      document.getElementById('world3d') as HTMLCanvasElement,
      document.getElementById('world-labels')!,
      () => renderer.previewFx,
    );
    world.setQuality(theme.view.quality);
    world.setPerspective(theme.view.tilt);
    world.setLook(theme.view.look);
    world.setAngle(theme.view.angle);
    world.setCameraMove({ zoom: theme.view.zoom, side: theme.view.side, forward: theme.view.forward, height: theme.view.height });
    world.onSectorTap = (sector, x, y) => ui.openSector(sector, x, y);
    ui.capture = (w, h) => world!.capture(w, h);
    minimap.onFocus = (id, rect) => world?.flyTo(id, rect);
    ui.onHome = () => world?.flyTo('home', HOME);
    world.setPreview(document.getElementById('pip') as HTMLCanvasElement);
    renderer.people = world.peopleSpots;
    ui.onQuality = (q) => world?.setQuality(q);
    ui.onTilt = (deg) => world?.setPerspective(deg);
    ui.onLook = (deg) => world?.setLook(deg);
    ui.onAngle = (deg) => world?.setAngle(deg);
    ui.onCameraMove = (m) => world?.setCameraMove(m);
  })
  .catch((err) => console.error('The 3D view could not start.', err));

// Dev helpers for the console and for automated browser checks.
const dev = {
  /**
   * Start a game and fast-forward it with the bots playing:
   *   await hs.dev.setup({ wave: 6, players: 3, phase: 'alert', lang: 'en' })
   * Lands at the start of `phase` in wave `wave`, closes any report and modal, and returns a short summary.
   */
  async setup(opts: { wave?: number; players?: number; bots?: boolean; phase?: 'prep' | 'alert' | 'impact' | 'recovery'; lang?: 'en' | 'es' } = {}) {
    const { wave = 1, players = 1, bots = true, phase = 'prep', lang } = opts;
    if (lang) setLang(lang);
    state = createState(players, bots);
    lastWave = 1;
    renderer.fit();
    running = true;
    ui.gameStarted = true;
    const step = (dt: number) => { runBots(state, dt); advanceClock(state, dt, true); };
    let guard = 0;
    while (state.wave.number < wave && guard++ < 200000) step(0.5);
    while (state.wave.phase !== phase && guard++ < 400000) step(0.5);
    state.pendingReport = null;
    ui.closeModal();
    lastWave = state.wave.number;
    ui.update();
    return dev.summary();
  },
  /** One line on the current game: wave, phase, people, resources, buildings, reports. */
  summary() {
    const s = state;
    return `wave ${s.wave.number} ${s.wave.phase} · ${s.people.length} people · ${Math.floor(s.resources.materials)} materials · `
      + `stability ${Math.round(s.resources.stability)}% · ${s.buildings.length} buildings · ${s.reports.length} reports`;
  },
  /** Advance the open game by `seconds` of game time with the bots playing. */
  run(seconds: number) {
    for (let t = 0; t < seconds; t += 0.5) { runBots(state, 0.5); advanceClock(state, 0.5, true); }
    ui.update();
    return dev.summary();
  },
};

// The installed game (and repeat visits) start from the cache and play offline. Production builds only: the dev
// server has no service worker, so edits always show.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Offline play is not available.', err));
  });
}

// Expose for console debugging.
(window as unknown as { hs: unknown }).hs = { get state() { return state; }, ui, renderer, get world() { return world; }, dev };

let lastFrame = performance.now();
let uiAccum = 0;
let miniAccum = 0;
/** The minimap's animation clock: like the map's, it only runs with the game, so pausing freezes its pulses. */
let miniClock = 0;
let wasStriking = false;
function frame(now: number) {
  const realDt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  // Any open modal (menu, info, report) freezes the clock, events and animations.
  const dt = running && !ui.paused ? realDt : 0;
  if (dt > 0) {
    tick(state, dt);
    runBots(state, dt);
    if (state.wave.number !== lastWave) {
      lastWave = state.wave.number;
      saveSlot(AUTOSAVE, state);
    }
  }
  // When a disaster strikes, jump to the overview (if enabled) to watch it unfold.
  const striking = activeEvents(state).length > 0;
  if (striking && !wasStriking && theme.view.autoOverview) ui.setView('overview');
  wasStriking = striking;
  const onMap = ui.view === 'map';
  renderer.bounds = landBounds(state, false);
  if (world) {
    if (onMap) renderer.clampCam(); // the 3D map follows the map camera: settle it first
    world.highlight = onMap ? renderer.area : null;
    world.showWorkers = theme.layers.workers;
    world.setMapView(onMap ? renderer.cam : null);
    world.draw(state, dt);
  }
  // after the world, so markers sit on where people are drawn this frame
  if (onMap) renderer.draw(state, dt);
  // the minimap, in the overview only, a few times a second (it is small and low-res)
  miniAccum += realDt;
  miniClock += dt;
  if (!onMap && miniAccum >= 0.1) {
    miniAccum = 0;
    const focus = world?.focusId ?? 'home';
    minimap.draw(state, focus, ui.offer, miniClock);
    const home = document.getElementById('minimap-home')!;
    home.hidden = focus === 'home';
    const label = `🏠 ${t('minimap.home')}`;
    if (home.dataset.label !== label) { home.dataset.label = label; home.innerHTML = iconize(label); }
  }
  uiAccum += realDt;
  if (uiAccum >= 0.2) { uiAccum = 0; ui.update(); }
  requestAnimationFrame(frame);
}
ui.update();
requestAnimationFrame(frame);
