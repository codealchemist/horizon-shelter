import { createServer } from 'vite';
import { ok } from './setup.ts';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
try {
  const { Renderer } = await server.ssrLoadModule('/src/render.ts');
  const { PLOTS } = await server.ssrLoadModule('/src/state.ts');
  const listeners = new Map<string, (event: any) => void>();
  const canvas = {
    getContext: () => ({}),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }),
    addEventListener: (type: string, handler: (event: any) => void) => listeners.set(type, handler),
    setPointerCapture: () => {},
  };
  (globalThis as any).window = { devicePixelRatio: 1 };
  (globalThis as any).document.getElementById = () => null;
  (globalThis as any).ResizeObserver = class { observe() {} };
  const renderer = new Renderer(canvas, {});
  const plot = PLOTS[0];
  renderer.cam = { x: plot.x, y: plot.y, zoom: 1 };
  const taps: any[] = [];
  renderer.onTap = (p: any) => taps.push(p);
  const pointer = (type: string, id: number, x: number, y: number, pointerType = 'touch') =>
    listeners.get(type)!({ type, pointerId: id, clientX: x, clientY: y, pointerType });

  pointer('pointerdown', 1, 200, 150);
  pointer('pointermove', 1, 209, 150);
  pointer('pointerup', 1, 209, 150);
  ok('touch movement below 12 px selects the plot without panning', taps[0] === plot && renderer.cam.x === plot.x);

  taps.length = 0;
  renderer.cam = { x: plot.x, y: plot.y, zoom: 1 };
  pointer('pointerdown', 1, 200, 150);
  pointer('pointermove', 1, 213, 150);
  pointer('pointerup', 1, 213, 150);
  ok('touch drag pans without selecting', taps.length === 0 && renderer.cam.x === plot.x - 13);

  renderer.cam = { x: plot.x, y: plot.y, zoom: 1 };
  pointer('pointerdown', 1, 200, 150, 'mouse');
  pointer('pointermove', 1, 207, 150, 'mouse');
  pointer('pointerup', 1, 207, 150, 'mouse');
  ok('mouse drag keeps its 6 px threshold', taps.length === 0 && renderer.cam.x === plot.x - 7);

  pointer('pointerdown', 1, 200, 150);
  pointer('pointercancel', 1, 200, 150);
  ok('cancelled touch does not select', taps.length === 0);

  taps.length = 0;
  renderer.cam = { x: plot.x, y: plot.y, zoom: 1 };
  pointer('pointerdown', 1, 180, 150);
  pointer('pointerdown', 2, 220, 150);
  pointer('pointermove', 2, 240, 150);
  pointer('pointerup', 2, 240, 150);
  pointer('pointerup', 1, 180, 150);
  ok('pinch zooms without selecting when either finger lifts', renderer.cam.zoom > 1 && taps.length === 0);
} finally {
  await server.close();
}
