import { createServer } from 'vite';
import { ok } from './setup.ts';

// The map's badges stay inside the open area (which clips the canvas), and the selection outline is drawn under them.
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  (globalThis as any).matchMedia ??= () => ({ matches: false });
  (globalThis as any).Image = class { complete = false; };
  (globalThis as any).window = { devicePixelRatio: 1 };
  (globalThis as any).document.getElementById = () => null;
  (globalThis as any).ResizeObserver = class { observe() {} };
  const load = (p: string) => server.ssrLoadModule(p);
  const { createState, PLOTS, applyRegions } = await load('/src/state.ts');
  const { generateRegion, regionRect } = await load('/src/regions.ts');
  const { build } = await load('/src/sim.ts');
  const { SECTOR_RECTS, inRect } = await load('/src/config.ts');
  const { defaultTheme, mergeTheme } = await load('/src/theme.ts');
  const { Renderer } = await load('/src/render.ts');

  const pills: { y: number; h: number }[] = [];
  const calls: string[] = [];
  const known: Record<string, unknown> = {
    measureText: () => ({ width: 10 }),
    roundRect: (_x: number, y: number, _w: number, h: number) => pills.push({ y, h }),
    fillText: (text: string) => calls.push(text),
    strokeRect: () => calls.push('outline'),
  };
  const ctx = new Proxy(known, { get: (o, k: string) => o[k] ?? (() => {}) });
  (globalThis as any).document.createElement = () => ({ getContext: () => ctx }); // the pictures of free plots
  const theme = defaultTheme();
  const canvas = { width: 400, height: 300, getContext: () => ctx, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }), addEventListener() {} };
  const renderer = new Renderer(canvas, theme);

  const s = createState(1);
  s.regions = [generateRegion(1, 0, 2, 7)];
  applyRegions(s);
  s.resources.materials = 1e6; s.resources.baseEnergy = 1e4;
  const areaOf = (p: any) => (p.region ? regionRect(s.regions[0]) : SECTOR_RECTS[p.sector].find((r: any) => inRect(r, p.x, p.y)));

  const home = s.buildings[0]; // the Main Shelter
  const free = PLOTS.filter((p: any) => p.sector !== home.sector || p.slotIndex !== home.slotIndex);
  const nearest = (p: any) => {
    const dist = (q: any) => Math.hypot(q.x - p.x, q.y - p.y);
    return free.filter((q: any) => q !== p).sort((q: any, r: any) => dist(q) - dist(r))[0];
  };
  const reset = () => { s.buildings = [home]; for (const p of s.people) p.job = null; };
  for (const [type, badges] of [['extractor', 2], ['charging_bay', 2], ['repair_shop', 2], ['drone_pad', 2]] as const) {
    const bad: string[] = [];
    for (const p of free) {
      reset();
      const b = build(s, type, p.sector, p.slotIndex, 0, true);
      const near = nearest(p);
      const dome = build(s, 'defense', near.sector, near.slotIndex, 0, true);
      b.progress = dome.progress = 1;
      if (type === 'charging_bay') b.spares = 1;
      renderer.plotOf = (x: any) => (x === b ? p : undefined); // draw this building only; the dome still covers it
      const area = areaOf(p);
      for (const coverage of [true, false]) {
        if (!coverage) s.buildings = s.buildings.filter((x: any) => x !== dome);
        pills.length = 0;
        renderer.drawBadges(s);
        const n = pills.filter((q) => q.y >= p.y - 20).length; // without the warnings along the top edge
        if (n !== badges + (coverage ? 1 : 0)) bad.push(`${p.sector} ${p.slotIndex}: ${n} badges`);
        if (pills.some((q) => q.y < area.y || q.y + q.h > area.y + area.h)) bad.push(`${p.sector} ${p.slotIndex}: cut off`);
      }
    }
    ok(`${type}: every badge inside the area on all ${free.length} plots, with and without a dome over it (${bad.join(', ') || 'all in'})`, !bad.length);
  }

  // The Building badges setting hides the whole stack, the coverage % included, and keeps the red warnings
  const { emergencyRepair, lacksCrew } = await load('/src/state.ts');
  reset();
  const spot = free[0];
  const next = nearest(spot);
  const b = build(s, 'extractor', spot.sector, spot.slotIndex, 0, true);
  const dome = build(s, 'defense', next.sector, next.slotIndex, 0, true);
  b.progress = dome.progress = 1;
  Object.assign(b, { defect: true, hp: b.maxHp / 2, repairing: true, emergency: true });
  renderer.plotOf = (x: any) => (x === b ? spot : undefined);
  const drawn = (badges: boolean) => {
    theme.layers.badges = badges;
    pills.length = 0;
    renderer.drawBadges(s);
    return { warnings: pills.filter((q) => q.y < spot.y - 20).length, stack: pills.filter((q) => q.y >= spot.y - 20).length };
  };
  const warnings = 1 + +emergencyRepair(b) + +lacksCrew(b);
  const on = drawn(true), off = drawn(false);
  ok(`badges off: no stack (${on.stack} → ${off.stack})`, on.stack === 3 && off.stack === 0);
  ok(`badges off: red warnings kept (${on.warnings} → ${off.warnings} of ${warnings})`, warnings > 1 && on.warnings === warnings && off.warnings === warnings);
  theme.layers.badges = true;
  delete renderer.plotOf;

  // The selection outline goes under the badges
  reset();
  renderer.drawPlots = () => {}; // free plots have outlines too
  renderer.selected = { sector: 'center', slot: home.slotIndex };
  calls.length = 0;
  renderer.draw(s, 0.1, 0);
  const outline = calls.lastIndexOf('outline'), count = calls.indexOf('0/20');
  ok(`selection outline drawn before the badges (${outline} < ${count})`, outline >= 0 && outline < count);
  delete renderer.drawPlots;

  const { batteryMarker } = await load('/src/batteryMarkers.ts');
  const robot = { ...s.people[0], battery: 0.19, inside: null, dest: { kind: 'charge', uid: home.uid } };
  ok('low on the way to a plug', batteryMarker(robot) === 'low');
  ok('above threshold on the way', batteryMarker({ ...robot, battery: 0.2 }) === null);
  for (const state of [{ injured: true }, { battery: 0 }, { carrying: home.uid }, { returning: true }]) {
    ok('other markers take priority over low battery', batteryMarker({ ...robot, ...state }) === null);
  }
  robot.inside = 'charge';
  ok('plugged in below threshold', batteryMarker(robot) === 'charging');
  robot.inside = null;
  ok('cancel while low', batteryMarker(robot) === 'low');
  ok('full and waiting', batteryMarker({ ...robot, battery: 1, parked: home.uid }) === null);

  const bottom = free.filter((p: any) => p.region).sort((a: any, b: any) => b.y - a.y)[0];
  const bay = build(s, 'charging_bay', bottom.sector, bottom.slotIndex, 0, true);
  bay.progress = 1;
  bay.spares = 1;
  for (const [station, plugs] of [[home, 4], [bay, 3]] as const) {
    const plot = renderer.plotOf(station);
    const arcs: number[][] = [];
    known.arc = (...args: number[]) => arcs.push(args);
    theme.layers.badges = station === bay;
    s.people = s.people.slice(0, plugs);
    renderer.people = new Map();
    s.people.forEach((p: any, i: number) => {
      Object.assign(p, { inside: 'charge', at: station.uid, battery: 0.1 + i * 0.25 });
      renderer.people.set(p.id, { x: plot.x, z: plot.y + 30 });
    });
    renderer.draw(s, 0.1, 0);
    const rings = arcs.filter(a => a[3] === -Math.PI / 2);
    ok(`${plugs} occupied plugs show separate rings with the current charge at ${station.type}`,
      rings.length === plugs && rings.every(([x, , radius, start, end], i) =>
        (!i || x - rings[i - 1][0] > radius * 2) && Math.abs(end - start - 2 * Math.PI * s.people[i].battery) < 1e-6));
  }

  // An old theme with the removed layers off still draws all of them
  renderer.theme = mergeTheme(defaultTheme(), { layers: { grid: false, labels: false, workers: false, coverage: false, badges: false } } as any);
  const always = ['drawPlots', 'drawCoverage', 'drawPeople', 'drawNoSignal', 'drawLabels'];
  const ran: string[] = [];
  for (const m of always) renderer[m] = () => ran.push(m);
  renderer.draw(s, 0.1, 0);
  ok(`grid, coverage, robots and labels are always drawn (${ran.join(' ')})`, ran.join() === always.join());
} finally {
  await server.close();
}
