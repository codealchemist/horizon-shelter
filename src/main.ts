import './style.css';
import { runBots } from './bots';
import { getLang, setLang } from './i18n';
import { Renderer } from './render';
import { AUTOSAVE, saveSlot } from './save';
import { activeEvents, tick } from './sim';
import { createState, GameState } from './state';
import { loadTheme } from './theme';
import type { World3D } from './three/world';
import { UI } from './ui';

setLang(getLang());

let state: GameState = createState(1);
let running = false;
let lastWave = 1;
const theme = loadTheme();
const renderer = new Renderer(document.getElementById('map') as HTMLCanvasElement, theme);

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

// 3D overview: loaded on demand so the 2D map is usable straight away.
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
    world.onSectorTap = (sector, x, y) => ui.openSector(sector, x, y);
    ui.onQuality = (q) => world?.setQuality(q);
  })
  .catch((err) => {
    console.warn('3D overview unavailable, using the 2D map only.', err);
    ui.has3d = false;
    ui.openArea({ sector: 'center', wing: 0 });
  });

// Expose for console debugging.
(window as unknown as { hs: unknown }).hs = { get state() { return state; }, ui, renderer, get world() { return world; } };

let lastFrame = performance.now();
let uiAccum = 0;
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
  if (striking && !wasStriking && theme.view.autoOverview && ui.has3d) ui.setView('overview');
  wasStriking = striking;
  if (ui.view === 'map' || !world) renderer.draw(state, dt);
  if (world) {
    world.highlight = ui.view === 'map' ? renderer.area : null;
    world.draw(state, dt);
  }
  uiAccum += realDt;
  if (uiAccum >= 0.2) { uiAccum = 0; ui.update(); }
  requestAnimationFrame(frame);
}
ui.update();
requestAnimationFrame(frame);
