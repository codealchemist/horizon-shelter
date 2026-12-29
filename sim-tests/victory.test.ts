import { readFileSync } from 'node:fs';
import { ok } from './setup.ts';

const markup = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
ok('Forecast lives between preview and tabs', /<aside>[\s\S]*id="pip-slot"[\s\S]*id="forecast"[\s\S]*id="tabs"/.test(markup));
ok('One disclosure controls both columns', markup.includes('aria-expanded="true" aria-controls="forecast-body"'));

const st = await import('../src/state.ts');
const sim = await import('../src/sim.ts');
const rg = await import('../src/regions.ts');
const save = await import('../src/save.ts');
const { updatePeople } = await import('../src/people.ts');
const bots = await import('../src/bots.ts');
const cfg = await import('../src/config.ts');
const { MOUNTAIN } = cfg;

/** A city at the start of wave `n`, with a claimed region in row `gy` and finished domes on its first plots. */
function city(n: number, gy: number = MOUNTAIN.topRow, domes = 2) {
  const s = st.createState(1);
  sim.startWave(s, n);
  s.resources.materials = 5000;
  const r = rg.generateRegion(50, 0, gy, 7);
  s.regions.push(r);
  st.applyRegions(s);
  quiet(s);
  const plots = st.PLOTS.filter((p: any) => p.region === r.id);
  const bs = plots.slice(0, domes).map((p: any) => {
    const b = sim.build(s, 'defense', p.sector, p.slotIndex)!;
    b.progress = 1;
    return b;
  });
  return { s, r, bs, plots };
}
/** No eruptions, rockslides or defects by chance. */
function quiet(s: any) {
  for (const r of s.regions) for (const f of r.features) f.nextAt = 1e9;
  s.defects = { periodEnd: 1e9, queue: [] };
}
const held = (s: any) => sim.goalProgress(s).held;

// 1. The win: 20 waves survived, a mountain region claimed, its buildings held for half a wave
{
  const { s, r } = city(MOUNTAIN.waves + 1);
  const need = s.wave.durationSec * MOUNTAIN.holdWaves;
  sim.advanceClock(s, need - 5, true);
  ok(`no win before half a wave (${held(s)} / ${need} s)`, !s.victory && held(s) > need - 10);
  sim.advanceClock(s, 10, true);
  ok(`holding a mountain region for half a wave wins (wave ${s.victory?.wave})`, s.victory?.region === r.id && s.pendingVictory);
  ok(`…with the city in the final report (${s.victory?.buildings} buildings)`, s.victory?.buildings === s.buildings.length);
  const at = s.victory!.time;
  sim.advanceClock(s, 60, true);
  ok('the game goes on and is won only once', s.victory!.time === at);
  const back = save.fromSaveFile(JSON.parse(JSON.stringify(save.toSaveFile(s))));
  ok('a save keeps the win', back.victory?.time === at);
}

// 2. What doesn't count: too few waves, land below the mountains, a region with nothing finished
{
  const early = city(MOUNTAIN.waves).s;
  sim.advanceClock(early, 500, true);
  ok(`wave ${MOUNTAIN.waves} not survived yet: nothing counts (${held(early)})`, !early.victory && held(early) === 0);
  const low = city(MOUNTAIN.waves + 1, MOUNTAIN.topRow + 1).s;
  sim.advanceClock(low, 500, true);
  ok('the row below the mountains doesn\'t win', !low.victory && sim.goalProgress(low).region === null);
  const { s, plots } = city(MOUNTAIN.waves + 1, MOUNTAIN.topRow, 0);
  sim.build(s, 'defense', plots[0].sector, plots[0].slotIndex);
  s.people.forEach((p: any) => { p.job = null; });
  sim.advanceClock(s, 500, true);
  ok('neither does a region with only an unfinished site', !s.victory && held(s) === 0);
}

// 3. Losing, damaging or breaking a building starts the count over
{
  const cases: [string, (s: any, b: any) => void][] = [
    ['losing a building', (s, b) => { s.buildings = s.buildings.filter((x: any) => x !== b); }],
    ['demolishing one', (s, b) => sim.demolish(s, b)],
    ['damage', (_s, b) => { b.hp -= 1; }],
    ['a breakdown', (_s, b) => { b.defect = true; }],
  ];
  for (const [name, harm] of cases) {
    const { s, bs } = city(MOUNTAIN.waves + 1);
    sim.advanceClock(s, 300, true);
    const before = held(s);
    harm(s, bs[0]);
    sim.advanceClock(s, 0.5, true);
    ok(`${name} resets the count (${before} → ${held(s)})`, before >= 299 && held(s) === 0);
    bs[0].hp = bs[0].maxHp; bs[0].defect = false;
    sim.advanceClock(s, 200, true);
    ok(`…and it starts again from zero (${held(s)})`, !s.victory && held(s) >= 195 && held(s) <= 201);
  }
  const { s, plots } = city(MOUNTAIN.waves + 1);
  sim.advanceClock(s, 100, true);
  sim.build(s, 'defense', plots[5].sector, plots[5].slotIndex);
  sim.advanceClock(s, 1, true);
  ok(`starting a new building there doesn't (${held(s)})`, held(s) >= 100);
}

// 4. The strike that destroys a building goes through the same rule
{
  const { s, bs } = city(MOUNTAIN.waves + 1);
  sim.advanceClock(s, 100, true);
  for (const b of bs) b.hp = b.maxHp = 1;
  sim.triggerManual(s, ['meteor_shower']);
  sim.advanceClock(s, 10, true);
  ok(`a strike on the region resets the count (${held(s)})`, held(s) === 0 && !s.victory);
}

// 5. Mountain land is harder
{
  const { s, r, plots } = city(MOUNTAIN.waves + 1, MOUNTAIN.topRow, 0);
  const p = plots.find((q: any) => !q.tags.includes('acid'))!;
  const before = s.resources.materials;
  sim.build(s, 'warehouse', p.sector, p.slotIndex);
  const paid = before - s.resources.materials;
  ok(`building there costs more (${paid})`, paid === Math.ceil(cfg.BUILDINGS.warehouse.cost * MOUNTAIN.costMult));

  /** Longest wait before a feature's next hazard, over many tries. */
  const longest = (gy: number) => {
    const g = city(5, gy, 0);
    const f = g.r.features.find((x: any) => x.kind === 'mountain')!;
    let max = 0;
    for (let i = 0; i < 200; i++) { f.nextAt = null; sim.updateHazards(g.s); max = Math.max(max, f.nextAt! - g.s.time); }
    return max / cfg.CLOCK.hourSec;
  };
  ok(`rocks fall more often (at most ${longest(MOUNTAIN.topRow).toFixed(1)} h apart)`, longest(MOUNTAIN.topRow) <= cfg.TERRAIN.rockfallH[1] * MOUNTAIN.hazardGap);
  ok('every mountain region has a mountain', [1, 2, 3, 4, 5, 6, 7, 8].every((seed) => rg.generateRegion(1, 0, MOUNTAIN.topRow - (seed % 3), seed).features.some((f: any) => f.kind === 'mountain')));

  /** Wear of a robot after an hour of work in a building on this plot. */
  const wearAt = (plot: any) => {
    const b = st.newBuilding('w', 'extractor', plot.sector, plot.slotIndex, 0);
    b.progress = 1;
    s.buildings.push(b);
    const w = s.people[1];
    Object.assign(w, { job: 'w', at: 'w', inside: 'work', dest: { kind: 'job', uid: 'w' }, x: plot.x, y: plot.y, wear: 0, battery: 1 });
    updatePeople(s, cfg.CLOCK.hourSec, null);
    s.buildings.pop();
    return w.wear;
  };
  const free = plots.find((q: any) => !st.buildingAtPlot(s, q.sector, q.slotIndex))!;
  const high = wearAt(free), home = wearAt(st.plotAt('lowlands', 0));
  ok(`robots wear out faster there (${high} vs ${home} h)`, home > 0 && Math.abs(high / home - MOUNTAIN.wearMult) < 1e-6);
  ok('the region is a mountain region', rg.inMountains(r));
}

// 6. The climb never depends on luck: always claiming the northmost offer reaches the mountains in two claims
{
  let reached = 0;
  for (let i = 0; i < 50; i++) {
    const s = st.createState(1);
    for (let n = 2; n <= 3; n++) {
      sim.startWave(s, n);
      sim.claimLand(s, [...s.frontier].sort((a, b) => a.gy - b.gy)[0].id);
    }
    if (s.regions.some(rg.inMountains)) reached++;
  }
  ok(`two claims always reach the mountains (${reached}/50)`, reached === 50);
}

// 7. Bots: the autopilot builds a dome up there once the win is open; allies leave mountain land to the player
{
  const mountainBuildings = (s: any) => s.buildings.filter((b: any) => st.plotOf(b).mountain).length;
  const { s } = city(MOUNTAIN.waves + 1, MOUNTAIN.topRow, 0);
  s.claims = 0;
  for (let i = 0; i < 100; i++) { s.resources.materials = 5000; bots.decide(s, 1); }
  ok(`allies never build there (${mountainBuildings(s)}, ${s.buildings.length} in the city)`, mountainBuildings(s) === 0 && s.buildings.length > 3);
  for (let i = 0; i < 20; i++) bots.decide(s, 0);
  ok(`the autopilot builds one dome there (${mountainBuildings(s)})`, mountainBuildings(s) === 1);
}

// 8. Saves from before the climb load with no progress
{
  const old = JSON.parse(JSON.stringify(save.toSaveFile(st.createState(1))));
  delete old.state.holds; delete old.state.victory; delete old.state.pendingVictory;
  const s = save.fromSaveFile(old);
  sim.startWave(s, MOUNTAIN.waves + 1);
  sim.advanceClock(s, 5, true);
  ok('an older save loads and plays on', s.victory === null && held(s) === 0);
}

// 9. The UI: progress and victory screens in both languages, with every text and placeholder filled in
{
  // Load the UI's raw SVG imports through Vite (its modules are separate copies, so the city is built from them).
  const { createServer } = await import('vite');
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
  try {
    (globalThis as any).matchMedia ??= () => ({ matches: false });
    const load = (p: string) => server.ssrLoadModule(p);
    const goal = await load('/src/ui/goal.ts');
    const { buildPanel } = await load('/src/ui/side/build.ts');
    const { UI } = await load('/src/ui.ts');
    const { setLang, t } = await load('/src/i18n.ts');
    const { defaultTheme } = await load('/src/theme.ts');
    const { createState, applyRegions, PLOTS } = await load('/src/state.ts');
    const { startWave, build, advanceClock } = await load('/src/sim.ts');
    const { generateRegion } = await load('/src/regions.ts');
    const raw = /\{\w+\}|\b(goal|mtn)\.\w+|undefined|NaN/;
    for (const lang of ['en', 'es']) {
      setLang(lang);
      const s = createState(1);
      const pages: string[] = [];
      const panel = () => {
        const html = goal.goalCard(s);
        pages.push(html, goal.goalSummary(s));
        return html;
      };
      ok(`${lang}: both goals views show from the start`, panel().includes('0/20') && goal.goalSummary(s).includes("0/20"));
      ok(`${lang}: Build has no goal`, !buildPanel(s, null, defaultTheme()).includes('class="goal"'));
      ok(`${lang}: hold ring starts muted`, panel().split('class="goal-row"')[3].includes('class="ring muted"'));
      ok(`${lang}: all three steps and pending value visible`, [t('goal.pending'), t('goal.holdShort'), t('goal.claim'), t('goal.hold')].every(label => panel().includes(label)));
      ok(`${lang}: the short hold label retains the full tooltip and accessible name`, panel().includes(`title="${t('goal.hold')}"`) && panel().includes(`aria-label="${t('goal.hold')}"`));
      s.wave.elapsedSec = s.wave.durationSec / 2;
      ok(`${lang}: mid-wave progress fills both rings fractionally with a rounded label`,
        [panel(), goal.goalSummary(s)].every(h => h.includes('--fill:2.5%') && h.includes('>3%</span>')));
      s.wave.elapsedSec = 0;
      const lines: Record<string, string> = {};
      const card = Object.assign(Object.create(UI.prototype), {
        desktopExpanded: true, compactExpanded: true,
        els: { 'forecast-header': { setAttribute(key: string, value: string) { lines[key] = value; } } },
        set(name: string, html: string) { lines[name] = html; },
      });
      const line = () => { card.renderForecast(s); return lines['forecast-info']; };
      ok(`${lang}: unknown impact countdown`, line().includes(t('forecast.in')) && /\d+:\d+/.test(line()));
      s.wave.revealedAt = 0;
      ok(`${lang}: known disaster and time`, line().includes(t('d.' + s.wave.events[0])) && /\d+:\d+/.test(line()));
      card.desktopExpanded = card.compactExpanded = false;
      ok(`${lang}: collapsed red countdown matches compact map`, line() === lines['impact-clock'] && /class="danger"/.test(line()) && line().includes(t('forecast.in')));
      ok(`${lang}: header contains only titles and chevron`, lines['aria-expanded'] === 'false' &&
        lines['forecast-header'] === `<span>${t('forecast')}</span><span>${t('goals')}</span><i aria-hidden="true"></i>`);
      s.wave.impactTriggered = true;
      ok(`${lang}: collapsed and map impact pill`, line() === lines['impact-clock'] && line().includes(`class="alert">${t('forecast.now')}</span>`));
      s.wave.impactEnded = true;
      ok(`${lang}: collapsed recovery countdown`, line().includes(t('nextWave')) && /\d+:\d+/.test(line()));
      s.wave.impactEnded = false;
      card.desktopExpanded = card.compactExpanded = true;
      ok(`${lang}: impact alert`, line().includes(t('forecast.now')));
      s.wave.impactEnded = true;
      ok(`${lang}: recovery countdown`, line().includes(t('nextWave')) && /\d+:\d+/.test(line()));
      startWave(s, 21);
      ok(`${lang}: full wave ring and empty hold ring`, panel().includes('--fill:100%') && goal.goalSummary(s).includes('--fill:0%'));
      ok(`${lang}: unchecked mountain step and climb hint`, panel().includes(`class="ring muted" style="--fill:0%" role="img" aria-label="${t('goal.claimPending')}"`) && panel().includes(t('goal.where').replace('{n}', String(-MOUNTAIN.topRow))));
      s.resources.materials = 5000;
      const r = generateRegion(50, 0, -2, 7);
      s.frontier[0] = generateRegion(51, 0, -3, 8);
      panel();
      s.regions.push(r);
      applyRegions(s);
      quiet(s);
      const { regionName } = await load('/src/sim.ts');
      ok(`${lang}: full region name in the claim label and tooltip`,
        panel().includes(`title="${regionName(r)}" aria-label="${regionName(r)}">${regionName(r)}</b>`));
      const claimed = panel();
      ok(`${lang}: claimed region shows construction hint`,
        claimed.includes(t('goal.noBuildings')) && claimed.includes(t('goal.holdShort')) &&
        claimed.includes('00:00 / 07:30') && claimed.includes(t('goal.claimDone')));
      const p = PLOTS.find((q: any) => q.region === r.id);
      const plot = buildPanel(s, { sector: p.sector, slot: p.slotIndex }, defaultTheme());
      pages.push(plot);
      ok(`${lang}: a mountain plot shows its rule and the higher price`, plot.includes('30%') && plot.includes(`🧱${Math.ceil(65 * MOUNTAIN.costMult * (p.tags.includes('acid') ? cfg.REINFORCED.costMult : 1))}`));
      const b = build(s, 'defense', p.sector, p.slotIndex);
      b.progress = 1;
      advanceClock(s, 90, true);
      ok(`${lang}: the Goals header and the card count the time held`, goal.goalSummary(s).includes('01:30') && panel().includes('01:30 / 07:30'));
      ok(`${lang}: checked claim and partial hold`, panel().includes(`class="ring won" style="--fill:100%" role="img" aria-label="${t('goal.claimDone')}">✓`) && goal.goalSummary(s).includes('--fill:20%'));
      b.hp -= 5;
      ok(`${lang}: a damaged building is pointed out`, panel().includes('class="small warn"') && goal.goalSummary(s).includes('warn'));
      ok(`${lang}: collapsed damage warning retains target`, goal.goalSummary(s).includes('ring warn') && goal.goalSummary(s).includes('/ 07:30'));
      ok(`${lang}: expanded hold ring warns about damage`, panel().includes('class="ring warn"'));
      b.hp = b.maxHp;
      advanceClock(s, 460, true);
      panel();
      ok(`${lang}: victory and report`, goal.goalSummary(s).includes(t('goal.chipWon')) && panel().includes(t('goal.report')));
      pages.push(goal.victoryHtml(s, ''), goal.victoryHtml(s, 'report'));

      // the win opens the victory screen once, and the report button opens it again
      const opened: string[] = [];
      const ui = Object.assign(Object.create(UI.prototype), {
        getState: () => s, gameStarted: true, modal: null, pointerBusy: true, renderer: {},
        openModal(m: any) { opened.push(m.kind); },
      });
      s.pendingReport = null;
      ui.update(); ui.update();
      ui.onClick({ target: { closest: () => ({ dataset: { act: 'goal' } }) } });
      ok(`${lang}: winning opens the victory screen once, the report button reopens it (${opened})`, opened.join() === 'victory,victory' && !s.pendingVictory);
      const bad = pages.map((h) => h.replace(/<[^>]*>/g, ' ').match(raw)?.[0]).filter(Boolean);
      ok(`${lang}: every text is filled in (${bad.join(' ') || 'yes'})`, bad.length === 0);
    }
  } finally {
    await server.close();
  }
}
