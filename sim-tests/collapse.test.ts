import { ok } from './setup.ts';

const st = await import('../src/state.ts');
const sim = await import('../src/sim.ts');
const fresh = () => { const s = st.createState(1); s.resources.materials = 2000; s.instantBuild = true; s.wave.durationSec = 1e9; for (let i = 0; i < 14; i++) st.addPerson(s); return s; };
// 1. Collapse during an earthquake (center + perimeter) only hits those sectors; domed buildings survive
{
  const s = fresh();
  const ridge = sim.build(s, 'generator', 'north_ridge', 0)!;
  const low = sim.build(s, 'extractor', 'lowlands', 0)!;
  const cBare = sim.build(s, 'warehouse', 'center', 5)!;
  const pDome = sim.build(s, 'defense', 'perimeter', 0)!;
  const pUnder = sim.build(s, 'warehouse', 'perimeter', 1)!;
  sim.advanceClock(s, 90, true);
  sim.setCover(s, true); sim.advanceClock(s, 40, true);
  sim.triggerManual(s, ['earthquake']); sim.advanceClock(s, 1, true);
  const mat0 = s.resources.materials; s.resources.materials = 100;
  sim.collapse(s);
  const alive = (b: any) => s.buildings.includes(b);
  ok(`untouched sectors keep their buildings (ridge ${alive(ridge)}, lowlands ${alive(low)})`, alive(ridge) && alive(low));
  ok(`undomed center building falls (${!alive(cBare)})`, !alive(cBare));
  ok(`dome and the building under it survive (${alive(pDome)}, ${alive(pUnder)})`, alive(pDome) && alive(pUnder));
  ok(`salvage from lost buildings (${Math.round(s.resources.materials)} > 100)`, s.resources.materials > 100);
  const c = s.metrics.collapses; s.resources.stability = 0; sim.advanceClock(s, 1, true);
  ok(`only one collapse per strike (${s.metrics.collapses})`, s.metrics.collapses === c);
}
// 2. Floods: domes don't save, sewers might
{
  let saved = 0;
  for (let i = 0; i < 20; i++) {
    const s = fresh();
    const d = sim.build(s, 'defense', 'lowlands', 0)!; const x = sim.build(s, 'warehouse', 'lowlands', 1)!;
    sim.advanceClock(s, 90, true); sim.triggerManual(s, ['flood']); sim.advanceClock(s, 1, true);
    sim.collapse(s); if (s.buildings.includes(x)) saved++;
  }
  ok(`dome doesn't save buildings from a flood collapse (${saved}/20 survived)`, saved === 0);
  saved = 0;
  for (let i = 0; i < 20; i++) {
    const s = fresh();
    sim.build(s, 'sewer', 'center', 0); sim.build(s, 'sewer', 'center', 2); const x = sim.build(s, 'warehouse', 'lowlands', 1)!;
    sim.advanceClock(s, 90, true); sim.triggerManual(s, ['flood']); sim.advanceClock(s, 1, true);
    const random = Math.random;
    try {
      Math.random = () => (i + 0.5) / 20;
      sim.collapse(s);
    } finally {
      Math.random = random;
    }
    if (s.buildings.includes(x)) saved++;
  }
  ok(`2 sewers save 90% in a flood collapse (${saved}/20)`, saved === 18);
}
// 3. Stability loss follows harm: domes over the target sectors cut it
{
  const loss = (dome: boolean) => {
    let tot = 0;
    for (let i = 0; i < 6; i++) {
      const s = fresh();
      for (const [sec, sl] of [['center', 0], ['center', 2], ['perimeter', 1], ['perimeter', 5]] as any) sim.build(s, 'warehouse', sec, sl);
      if (dome) { sim.build(s, 'defense', 'center', 3); sim.build(s, 'defense', 'perimeter', 0); sim.build(s, 'defense', 'perimeter', 4); }
      sim.advanceClock(s, 90, true); sim.setCover(s, true); sim.advanceClock(s, 30, true);
      s.resources.stability = 100; sim.triggerManual(s, ['earthquake']); sim.advanceClock(s, 21, true);
      tot += s.reports[s.reports.length - 1]?.resources.stabilityLost ?? 0;
    }
    return tot / 6;
  };
  const a = loss(false), b = loss(true);
  ok(`domes cut stability loss (${a.toFixed(1)} → ${b.toFixed(1)})`, b < a * 0.85);
}
