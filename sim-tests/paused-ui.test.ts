import { ok } from './setup.ts';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
const matchMedia = globalThis.matchMedia;
try {
  (globalThis as any).matchMedia = () => ({ matches: false });
  const { UI } = await server.ssrLoadModule('/src/ui.ts');
  let draws = 0;
  let panels = 0;
  const ui = Object.assign(Object.create(UI.prototype), {
    getState: () => ({ pendingReport: null }), modal: { kind: 'menu' }, pointerBusy: true,
    requestRedraw: () => draws++, renderModal: () => panels++,
  });
  ui.update();
  ui.update();
  ok('a held pointer does not spin the paused frame loop', draws === 0);
  ui.releasePointer();
  ok('release retries the skipped paused updates once', draws === 1 && !ui.pointerBusy);
  ui.releasePointer();
  ok('release without a skipped update stays idle', draws === 1);
  ui.modal = { kind: 'info', key: 'population' };
  ui.refreshInfo();
  ok('info orders refresh both the panel and the paused scene', panels === 1 && draws === 2);
} finally {
  globalThis.matchMedia = matchMedia;
  await server.close();
}
