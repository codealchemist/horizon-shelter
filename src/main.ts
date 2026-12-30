import './style.css';
import { runBots } from './bots';
import { shouldDrawFrame, tooSoon } from './frame';
import { getLang, setLang, t } from './i18n';
import { Install } from './install';
import { Minimap } from './minimap';
import { Renderer } from './render';
import { AUTOSAVE, autosaveDue, saveSlot } from './save';
import { activeEvents, advanceClock, tick } from './sim';
import { waveSounds } from './sound';
import { createState, GameState, landBounds, log } from './state';
import { loadTheme } from './theme';
import type { World3D } from './three/world';
import { UI } from './ui';

setLang(getLang());

const install = new Install(window, navigator);
let state: GameState = createState(1);
let running = false;
const theme = loadTheme();
const renderer = new Renderer(document.getElementById('map') as HTMLCanvasElement, theme);
const minimap = new Minimap(document.querySelector('#minimap canvas') as HTMLCanvasElement, document.getElementById('minimap-home')!);
let world: World3D | null = null;

/** A new or loaded game: play it, frame the whole map, and show it from the starting land. */
function startGame(s: GameState) {
  state = s;
  waveSounds.reset(s);
  renderer.fit();
  world?.reset();
  running = true;
}

const ui = new UI(
  () => state,
  renderer,
  theme,
  (players, bots) => startGame(createState(players, bots)),
  startGame,
  install,
);
minimap.onOffer = (id) => ui.openOffer(id);

// The 3D world: the overview, and the map under the information canvas (render.ts).
ui.setView('overview');
import('./three/world')
  .then(({ World3D }) => {
    world = new World3D(
      document.getElementById('world3d') as HTMLCanvasElement,
      document.getElementById('world-labels')!,
      () => renderer.previewFx,
    );
    world.requestRedraw = requestRedraw;
    world.setQuality(theme.view.quality);
    world.setPerspective(theme.view.tilt);
    world.setLook(theme.view.look);
    world.setAngle(theme.view.angle);
    world.setCameraMove({ zoom: theme.view.zoom, side: theme.view.side, forward: theme.view.forward, height: theme.view.height });
    world.onSectorTap = (sector, x, y) => ui.openSector(sector, x, y);
    ui.capture = (w, h) => world!.capture(w, h);
    minimap.onFocus = (id) => world?.flyTo(id);
    ui.onHome = () => world?.flyTo('home');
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
    startGame(createState(players, bots));
    ui.gameStarted = true;
    const step = (dt: number) => { runBots(state, dt); advanceClock(state, dt, true); };
    let guard = 0;
    while (state.wave.number < wave && guard++ < 200000) step(0.5);
    while (state.wave.phase !== phase && guard++ < 400000) step(0.5);
    state.pendingReport = null;
    state.pendingVictory = false;
    ui.closeModal();
    waveSounds.reset(state);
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

let lastFrame: number | null = null;
let redraw = false;
let scheduled = false;

function scheduleFrame() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(frame);
}

function requestRedraw() {
  redraw = true;
  scheduleFrame();
}

ui.requestRedraw = requestRedraw;
renderer.requestRedraw = requestRedraw;

// A browser can suspend animation frames before the first hidden callback.
// Use its visibility timeline when available, without registering DOM listeners.
const visibility = PerformanceObserver.supportedEntryTypes.includes('visibility-state')
  ? new PerformanceObserver(() => { lastFrame = null; })
  : null;
visibility?.observe({ type: 'visibility-state' });
let frameFinished = 0;

let uiAccum = 0;
let miniAccum = 0;
/** Shared animation time, advanced only while the game runs. */
let animationTime = 0;
let wasStriking = false;
function frame(now: number) {
  scheduled = false;
  const paused = !running || ui.paused;
  const hidden = document.hidden;
  if (!shouldDrawFrame(paused, hidden, redraw)) {
    lastFrame = null;
    if (hidden) scheduleFrame();
    return;
  }

  // Fast screens (120 Hz and up): the game doesn't need every frame. `lastFrame` is null while paused.
  if (!paused && tooSoon(now, lastFrame)) { scheduleFrame(); return; }

  redraw = false;
  // A visibility entry may still be queued when the first visible frame arrives.
  // Elsewhere, detect suspension by idle time, excluding time spent drawing.
  const resumed = visibility ? visibility.takeRecords().length > 0 : now - frameFinished > 1000;
  const dt = paused || resumed || lastFrame === null ? 0 : Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = paused ? null : now;
  animationTime += dt;
  if (dt > 0) {
    const previousPhase = state.wave.phase;
    tick(state, dt);
    runBots(state, dt);
    if (autosaveDue(previousPhase, state.wave.phase)) {
      const saved = saveSlot(AUTOSAVE, state);
      log(state, t(saved ? 'autosaved' : 'autosaveFailed'), saved ? 'info' : 'bad');
    }
  }
  waveSounds.update(state);
  // When a disaster strikes, jump to the overview (if enabled) to watch it unfold.
  const striking = activeEvents(state).length > 0;
  if (striking && !wasStriking && theme.view.autoOverview) ui.setView('overview');
  wasStriking = striking;
  const onMap = ui.view === 'map';
  renderer.bounds = landBounds(state);
  if (world) {
    if (onMap) renderer.clampCam(); // the 3D map follows the map camera: settle it first
    world.highlight = onMap ? renderer.area : null;
    world.setMapView(onMap ? renderer.cam : null);
    world.draw(state, dt, animationTime);
  }
  // after the world, so markers sit on where people are drawn this frame
  if (onMap) renderer.draw(state, dt, animationTime);
  // the minimap, in the overview only, a few times a second (it is small and low-res)
  miniAccum += dt;
  if (!onMap && (paused || miniAccum >= 0.1)) {
    miniAccum = 0;
    minimap.draw(state, world?.focusId ?? 'home', ui.offer, animationTime);
  }
  uiAccum += dt;
  if (paused || uiAccum >= 0.2) { uiAccum = 0; ui.update(); }
  if (!visibility) frameFinished = performance.now();
  if (!paused) scheduleFrame();
}
ui.update();
requestRedraw();
