import './style.css';
import { runBots } from './bots';
import { setLang, getLang } from './i18n';
import { Renderer } from './render';
import { tick } from './sim';
import { createState, GameState } from './state';
import { loadTheme } from './theme';
import { UI } from './ui';

setLang(getLang());

let state: GameState = createState(1);
let running = false;
const theme = loadTheme();
const renderer = new Renderer(document.getElementById('map') as HTMLCanvasElement, theme);

const ui = new UI(
  () => state,
  renderer,
  theme,
  (players, bots) => {
    state = createState(players, bots);
    renderer.selected = null;
    renderer.fit();
    running = true;
  },
);

// Expose for console debugging.
(window as unknown as { hs: unknown }).hs = { get state() { return state; } };

let lastFrame = performance.now();
let uiAccum = 0;
function frame(now: number) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (running) {
    tick(state, dt);
    runBots(state, dt);
  }
  renderer.draw(state, dt);
  uiAccum += dt;
  if (uiAccum >= 0.2) { uiAccum = 0; ui.update(); }
  requestAnimationFrame(frame);
}
ui.update();
requestAnimationFrame(frame);
