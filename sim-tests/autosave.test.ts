import { ok } from './setup.ts';
import { createServer } from 'vite';

const { PHASES } = await import('../src/config.ts');
const { autosaveDue, fromSaveFile, toSaveFile } = await import('../src/save.ts');
const { advanceClock, forecast } = await import('../src/sim.ts');
const { createState } = await import('../src/state.ts');

for (const level of [0, 3]) {
  const s = createState(1);
  s.forcedWarning = level;
  s.wave.durationSec = 100;
  const saves: string[] = [];
  for (let i = 0; i * 0.5 <= 100; i++) {
    const before = s.wave.phase;
    advanceClock(s, 0.5, true);
    if (autosaveDue(before, s.wave.phase)) saves.push(JSON.stringify(toSaveFile(s)));
  }
  ok(`warning level ${level}: one save through the next wave start`, saves.length === 1 && s.wave.number === 2);
  const replay = fromSaveFile(JSON.parse(saves[0]));
  const w = replay.wave;
  ok('save holds the first alert tick', w.phase === 'alert' && w.elapsedSec === PHASES[1].start * w.durationSec);
  ok('saved forecast respects sensors', forecast(replay).revealed === (level > 0));
  const before = w.phase;
  advanceClock(replay, 0.5, true);
  ok('resuming an alert does not autosave', !autosaveDue(before, w.phase));
  advanceClock(replay, PHASES[2].start * w.durationSec - w.elapsedSec, true);
  ok('the same events strike again', w.impactTriggered && w.events.join() === s.reports[0].events.join());
}

const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
const setItem = localStorage.setItem;
const originalMatchMedia = globalThis.matchMedia;
try {
  (globalThis as any).matchMedia = () => ({ matches: false });
  const { UI } = await server.ssrLoadModule('/src/ui.ts');
  const ui = Object.assign(Object.create(UI.prototype), {
    gameStarted: true, getState: () => createState(1), renderModal() {},
  });
  let writes = 0;
  localStorage.setItem = () => { writes++; };
  ui.openModal({ kind: 'menu' });
  ok('opening the menu leaves storage alone', writes === 0);
} finally {
  localStorage.setItem = setItem;
  globalThis.matchMedia = originalMatchMedia;
  await server.close();
}
