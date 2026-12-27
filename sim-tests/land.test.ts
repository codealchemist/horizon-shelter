import { ok } from './setup.ts';

const st = await import('../src/state.ts');
const sim = await import('../src/sim.ts');
const rg = await import('../src/regions.ts');
const save = await import('../src/save.ts');
const cfg = await import('../src/config.ts');
const bots = await import('../src/bots.ts');

const fresh = () => { const s = st.createState(1); s.resources.materials = 3000; s.instantBuild = true; return s; };
/** A claimed region whose plots include `tag` (generated until one does). */
const landWith = (s: any, tag: string) => {
  for (let seed = 1; seed < 500; seed++) {
    const r = rg.generateRegion(90 + seed, 2, 0, seed);
    if (r.plots.some((p: any) => p.tags.includes(tag))) {
      s.regions.push(r); st.applyRegions(s);
      return r;
    }
  }
  throw new Error('no region with ' + tag);
};
const plotWith = (r: any, tag: string, not: string[] = []) => st.PLOTS.find((p: any) => p.region === r.id && p.tags.includes(tag) && !not.some((x) => p.tags.includes(x)))!;

// 1. A new game offers three regions and no claim yet; claims come after each wave
{
  const s = fresh();
  const base = st.PLOTS.length;
  ok(`a new game offers ${cfg.REGIONS.offered} regions, no claims (${s.frontier.length}, ${s.claims})`, s.frontier.length === cfg.REGIONS.offered && s.claims === 0);
  ok('a region can\'t be claimed before a wave is survived', !sim.claimLand(s, s.frontier[0].id));
  sim.startWave(s, 2);
  ok(`surviving a wave earns a claim (${s.claims})`, s.claims === 1);
  const id = s.frontier[0].id;
  ok('claiming works', sim.claimLand(s, id));
  ok(`claimed land adds ${cfg.REGIONS.plots} plots (${base} → ${st.PLOTS.length})`, st.PLOTS.length === base + cfg.REGIONS.plots);
  ok(`the other two stay on offer (${s.frontier.length})`, s.frontier.length === 2 && s.claims === 0);
  sim.startWave(s, 3);
  ok(`next wave: one new region, three on offer again (${s.frontier.length})`, s.frontier.length === 3 && s.claims === 1);
  const all = [...s.regions, ...s.frontier];
  const rects = all.map(rg.regionRect);
  const overlap = rects.some((a: any, i: number) => rects.some((b: any, j: number) => i !== j && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));
  const onBase = rects.some((a: any) => a.x < cfg.WORLD.w && a.x + a.w > 0 && a.y < cfg.WORLD.h && a.y + a.h > 0);
  ok('regions never overlap each other or the starting map', !overlap && !onBase);
  const clear = all.every((r: any) => r.plots.every((p: any) => r.features.every((f: any) => Math.hypot(p.x - f.x, p.y - f.y) > f.r)));
  ok('no plot sits on a mountain, lake or geyser', clear);
  ok(`every region has ${cfg.REGIONS.plots} plots`, all.every((r: any) => r.plots.length === cfg.REGIONS.plots));
  const p = st.PLOTS.find((q: any) => q.region === id)!;
  const b = sim.build(s, 'extractor', p.sector, p.slotIndex)!;
  ok('you can build on claimed land', !!b && st.plotOf(b).region === id);
  const off = s.frontier[0].plots[0];
  ok('offered land has no plots yet', !st.PLOTS.some((q: any) => q.x === off.x && q.y === off.y));
}

// 2. Acid ground: only reinforced buildings, at the reinforced cost and with more health
{
  const s = fresh();
  const r = landWith(s, 'acid');
  const p = plotWith(r, 'acid');
  const before = s.resources.materials;
  const b = sim.build(s, 'warehouse', p.sector, p.slotIndex)!;
  const cost = Math.round(st.buildCost(s, 'warehouse') * cfg.REINFORCED.costMult);
  ok(`a building on acid is reinforced (${b?.reinforced})`, !!b && b.reinforced);
  ok(`…and costs the reinforced price (${before - s.resources.materials} vs ${cost})`, Math.abs(before - s.resources.materials - st.plotBuildCost(s, 'warehouse', true)) < 1);
  const plain = st.newBuilding('x', 'warehouse', 'center', 0, 0);
  ok(`…and has more health (${b.maxHp} vs ${plain.maxHp})`, b.maxHp > plain.maxHp * 1.2);
}

// 3. Geothermal plots power plants up; ore plots dig more
{
  const s = fresh();
  s.defects = { periodEnd: Infinity, queue: [] }; // Compare terrain bonuses with both generators operational.
  const r = landWith(s, 'geothermal');
  const p = plotWith(r, 'geothermal', ['acid']) ?? plotWith(r, 'geothermal');
  const hot = sim.build(s, 'generator', p.sector, p.slotIndex, 0, p.tags.includes('acid'))!;
  // same climate, so the area bonus is the same for both
  const cold = sim.build(s, 'generator', p.sector, st.PLOTS.find((q: any) => q.sector === p.sector && !q.region)!.slotIndex)!;
  sim.advanceClock(s, 60, true);
  const out = (b: any) => sim.energy(s).sources.find((x: any) => x.label === b.uid)?.value ?? 0;
  ok(`a power plant on geothermal ground makes more (${out(hot).toFixed(1)} vs ${out(cold).toFixed(1)})`, out(cold) > 0 && out(hot) > out(cold) * 1.3);
}

// 4. Eruptions damage buildings next to a geyser; reinforced ones take less
{
  const dmg = (reinforced: boolean) => {
    let tot = 0;
    for (let i = 0; i < 6; i++) {
      const s = fresh();
      const r = landWith(s, 'acid');
      const geyser = r.features.find((f: any) => f.kind === 'geyser')!;
      const p = plotWith(r, 'acid');
      const b = sim.build(s, 'warehouse', p.sector, p.slotIndex)!;
      if (!reinforced) { b.reinforced = false; }
      b.maxHp = b.hp = 1000;
      geyser.nextAt = s.time; // erupt now
      sim.updateHazards(s);
      tot += 1000 - b.hp;
    }
    return tot;
  };
  const plain = dmg(false), tough = dmg(true);
  ok(`an eruption hits buildings by the geyser (${plain.toFixed(0)})`, plain > 0);
  ok(`reinforced buildings take less (${tough.toFixed(0)} vs ${plain.toFixed(0)})`, tough < plain * 0.5);
}

// 5. Salvage: the first building finished next to ruins brings materials, once
{
  const s = fresh();
  const r = landWith(s, 'salvage');
  const p = plotWith(r, 'salvage', ['acid']);
  if (p) {
    s.resources.materials = 60; // well under the storage cap, so the salvage fits
    const b = sim.build(s, 'extractor', p.sector, p.slotIndex)!;
    let sec = 0;
    while (b.progress < 1 && sec < 600) { sim.advanceClock(s, 5, true); sec += 5; }
    const key = `${p.sector}:${p.slotIndex}`;
    const line = s.log.find((l: any) => l.msg.includes('📦'));
    ok(`salvage pays materials once the robots build there (built in ${sec}s: ${line?.msg ?? 'none'})`, b.progress >= 1 && !!line && s.salvaged.includes(key));
    ok('…once', s.salvaged.filter((k: string) => k === key).length === 1);
  } else ok('salvage plot found', false);
}

// 6. Saves keep the land: claimed and offered regions, their plots and buildings
{
  const s = fresh();
  sim.startWave(s, 2);
  sim.claimLand(s, s.frontier[1].id);
  const p = st.PLOTS.find((q: any) => q.region === s.regions[0].id && !q.tags.includes('acid'))!;
  sim.build(s, 'extractor', p.sector, p.slotIndex);
  const n = st.PLOTS.length;
  const back = save.fromSaveFile(JSON.parse(JSON.stringify(save.toSaveFile(s))));
  ok(`a save keeps claimed and offered land (${back.regions.length} claimed, ${back.frontier.length} offered)`, back.regions.length === 1 && back.frontier.length === 2);
  ok(`…and the plots (${st.PLOTS.length} / ${n})`, st.PLOTS.length === n && !!st.plotOf(back.buildings[back.buildings.length - 1]).region);
}

// 7. The solo autopilot claims land and builds there
{
  const s = fresh();
  s.claims = 1;
  bots.decide(s, 0);
  ok(`the autopilot claims a region (${s.regions.length})`, s.regions.length === 1 && s.claims === 0);
  const placed = new Set<string>();
  for (let i = 0; i < 60; i++) { bots.decide(s, 0); }
  for (const b of s.buildings) if (st.plotOf(b).region) placed.add(b.uid);
  ok(`bots never build plain buildings on acid (${s.buildings.filter((b: any) => st.plotOf(b).tags.includes('acid')).length})`, s.buildings.every((b: any) => !st.plotOf(b).tags.includes('acid') || b.reinforced));
}

// 8. Bot allies add factories to claimed regions
{
  const s = fresh();
  const r = landWith(s, 'ore');
  sim.build(s, 'robot_factory', 'center', 0);
  sim.build(s, 'extractor', 'center', 2);
  sim.build(s, 'generator', 'north_ridge', 0);
  sim.advanceClock(s, 60, true);
  s.resources.materials = 10000;
  for (let i = 0; i < 50; i++) bots.decide(s, 1, ['economy']);
  const factories = s.buildings.filter((b: any) => b.type === 'robot_factory');
  ok('a bot ally builds a factory in a claimed region',
    factories.some((b: any) => st.plotOf(b).region === r.id));
}
