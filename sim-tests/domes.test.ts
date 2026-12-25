import { createServer } from 'vite';
import { ok } from './setup.ts';

// Overlapping defense domes: 35 / 70 / 80% for 1 to 3 working domes, 90% for 4 or more; and what the map and panels show.
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  (globalThis as any).matchMedia ??= () => ({ matches: false });
  const load = (p: string) => server.ssrLoadModule(p);
  const { createState, plotAt } = await load('/src/state.ts');
  const { build, energy, triggerManual, advanceClock } = await load('/src/sim.ts');
  const { coverageAt, domesOver } = await load('/src/people.ts');
  const { buildPanel } = await load('/src/ui/side.ts');
  const { stabilityHtml } = await load('/src/ui/panels/stability.ts');
  const { defaultTheme } = await load('/src/theme.ts');
  const { setLang } = await load('/src/i18n.ts');
  const { Renderer } = await load('/src/render.ts');

  const spot = plotAt('lowlands', 2); // every plot below is within one dome's radius of it
  const around: [string, number][] = [['lowlands', 1], ['lowlands', 3], ['lowlands', 7], ['center', 4], ['center', 3]];
  /** A city with a warehouse on the spot and `n` working domes over it. */
  const city = (n: number) => {
    const s = createState(1);
    s.resources.materials = 5000; s.resources.baseEnergy = 1000; s.wave.durationSec = 1e9;
    build(s, 'warehouse', 'lowlands', 2)!;
    const domes = around.slice(0, n).map(([sector, slot]) => build(s, 'defense', sector, slot)!);
    for (const b of s.buildings) b.progress = 1;
    return { s, domes };
  };
  const at = (s: any, ratio = 1) => coverageAt(s, spot.x, spot.y, ratio);
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

  const cuts = [0, 1, 2, 3, 4, 5].map((n) => at(city(n).s));
  ok(`0 to 5 full domes cut 0/35/70/80/90/90% (${cuts.map((c) => Math.round(c * 100)).join('/')})`,
    cuts.every((c, i) => near(c, [0, 0.35, 0.7, 0.8, 0.9, 0.9][i])));

  {
    const { s, domes } = city(4);
    for (const d of domes) d.hp = d.maxHp * 0.5;
    ok(`4 domes at half HP cut 70% (${at(s)})`, near(at(s), 0.7));
    ok(`and at half power too, 35% (${at(s, 0.5)})`, near(at(s, 0.5), 0.35));
    for (const d of domes) d.hp = d.maxHp * 0.6;
    ok(`4 worn domes pass 80%: 84% (${at(s)})`, near(at(s), 0.84));
    for (const d of domes) d.hp = d.maxHp;
    domes[0].defect = true;
    ok(`a broken-down dome doesn't count towards the 4 (${at(s)})`, near(at(s), 0.8) && domesOver(s, spot.x, spot.y).length === 3);
    const far = plotAt('north_ridge', 0);
    ok('no protection outside the domes', coverageAt(s, far.x, far.y, 1) === 0);
  }

  // Damage in a real strike, as the event report counts it
  for (const [event, cut] of [['meteor_shower', 0.9], ['flood', 0]] as const) {
    const { s } = city(4);
    triggerManual(s, [event]); advanceClock(s, 21, true); // the whole strike
    const r = s.activeReport ?? s.reports[s.reports.length - 1];
    ok(`${event}: domes ${cut ? 'cut damage' : 'cut nothing'} (${r?.mitigation.defense.toFixed(1)} of ${r?.structures.hpRaw.toFixed(1)})`,
      !!r && r.structures.hpRaw > 0 && (cut ? r.mitigation.defense > 0 : r.mitigation.defense === 0));
  }

  // The defense panel and the stability rules
  const { s, domes } = city(5);
  for (const lang of ['en', 'es']) {
    setLang(lang);
    const card = buildPanel(s, { sector: domes[0].sector, slot: domes[0].slotIndex }, defaultTheme());
    const here = plotAt(domes[0].sector, domes[0].slotIndex);
    const n = domesOver(s, here.x, here.y).length;
    const cut = Math.round(coverageAt(s, here.x, here.y, energy(s).ratio) * 100);
    ok(`${lang}: defense panel shows this spot's cut (${cut}%, ${n} domes) and both limits`,
      card.includes(`<b>${cut}%</b> · ${n} `) && card.includes('80%, ') && card.includes('90% ') && !/\{\w+\}/.test(card));
    const rules = stabilityHtml({ s, tab: 'how', filter: '', theme: defaultTheme() });
    ok(`${lang}: stability rules show the new limit`, rules.includes('90% ') && !/\{(each|cap|top|n)\}/.test(rules));
  }

  // The map's coverage layer: a badge with the cut on each covered building
  const texts: string[] = [];
  const ctx = { measureText: () => ({ width: 10 }), fillText: (x: string) => texts.push(x), beginPath() {}, roundRect() {}, fill() {}, drawImage() {} };
  (globalThis as any).Image = class { complete = false; };
  (globalThis as any).window = { devicePixelRatio: 1 };
  (globalThis as any).document.getElementById = () => null;
  (globalThis as any).ResizeObserver = class { observe() {} };
  const theme = defaultTheme();
  const renderer = new Renderer({ getContext: () => ctx, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }), addEventListener() {} }, theme);
  renderer.drawBadges(s);
  ok(`coverage layer shows 90% (${texts.join(' ')})`, texts.includes('90%'));
  texts.length = 0; theme.layers.coverage = false;
  renderer.drawBadges(s);
  ok('no protection badges with the coverage layer off', !texts.some((x) => x.endsWith('%')));
} finally {
  await server.close();
}
