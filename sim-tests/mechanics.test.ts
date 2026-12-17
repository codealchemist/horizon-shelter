import { ok } from './setup.ts';

const { createState } = await import('../src/state.ts');
const sim = await import('../src/sim.ts');
const ppl = await import('../src/people.ts');
const st = await import('../src/state.ts');
const { pStatus } = await import('../src/ui/helpers.ts');

// 1. Construction needs workers; more crew = faster
{
  const s = createState(1); s.resources.materials = 500;
  const a = sim.build(s, 'warehouse', 'center', 0)!; while (a.workers) ppl.unassignJob(s, a);
  const b = sim.build(s, 'warehouse', 'center', 2)!; while (b.workers > 1) ppl.unassignJob(s, b);
  const c = sim.build(s, 'warehouse', 'center', 5)!; while (c.workers < 3) ppl.assignJob(s, c);
  sim.advanceClock(s, 15, false);
  ok(`no crew → no progress (${a.progress.toFixed(2)})`, a.progress === 0);
  ok(`3 crew faster than 1 (${c.progress.toFixed(2)} > ${b.progress.toFixed(2)})`, c.progress > b.progress);
}
// 2. Take cover: robots end up inside a building's places and stay while it is damaged
{
  const s = createState(1);
  sim.setCover(s, true); sim.advanceClock(s, 30, false);
  const inside = () => s.people.filter((p) => st.sheltered(p)).length;
  ok(`all 6 sheltered after 30s (${inside()})`, inside() === 6);
  s.buildings[0].hp = 40; sim.advanceClock(s, 5, false);
  ok(`stay inside a damaged shelter (${inside()})`, inside() === 6);
  ok(`the bunker keeps its places and full protection when damaged`, st.places(s, s.buildings[0]) === 20 && st.protection(s.buildings[0]) === 1);
}
// 3. A covered damaged robot stays in shelter until the order ends, even when a Repair Facility is available
{
  const s = createState(1); s.resources.materials = 500; s.instantBuild = true;
  const shop = sim.build(s, 'repair_shop', 'center', 0)!;
  sim.advanceClock(s, 20, false); s.instantBuild = false;
  const victim = s.people.find((p) => p.job !== shop.uid)!;
  victim.injured = true;
  sim.setCover(s, true); sim.advanceClock(s, 30, false);
  ok(`damaged robot takes cover instead of leaving for repair (${victim.inside})`, victim.inside === 'shelter');
  ok(`damaged sheltered robot remains in the Population sheltered count (${pStatus(victim)})`, pStatus(victim) === 'sheltered');
  sim.advanceClock(s, 10, false);
  ok(`damaged robot stays inside while cover is active (${victim.inside})`, victim.inside === 'shelter');
  sim.setCover(s, false); sim.advanceClock(s, 1, false);
  ok(`damaged robot can leave for repair after cover ends (${victim.dest.kind})`, victim.dest.kind === 'repair');
}
// 4. Damaged robots go to the Repair Facility (it runs on its own) and get fixed
{
  const s = createState(1); s.resources.materials = 500; s.instantBuild = true;
  const cl = sim.build(s, 'repair_shop', 'center', 0)!;
  sim.advanceClock(s, 20, false); s.instantBuild = false;
  const victim = s.people.find((p) => !p.job)!;
  victim.injured = true;
  sim.advanceClock(s, 15, false);
  ok(`damaged robot walks into the repair facility (${victim.inside})`, victim.inside === 'repair');
  ok(`repair facility needs no staff (${cl.present})`, cl.present === 0);
  sim.advanceClock(s, 60, false);
  ok(`repaired (${victim.injured})`, !victim.injured);
}
// 5. Operation needs workers: unstaffed extractor produces nothing
{
  const s = createState(1); s.resources.materials = 500; s.instantBuild = true;
  const e = sim.build(s, 'extractor', 'lowlands', 0)!;
  sim.advanceClock(s, 30, false);
  while (e.workers) ppl.unassignJob(s, e);
  s.buildings[0].workers = 0; for (const p of s.people) if (p.job === 'b_shelter') p.job = null;
  sim.advanceClock(s, 10, false);
  ok(`unstaffed income 0 (${s.incomePerSec})`, s.incomePerSec === 0);
}
// 6. Surprise strike: exposed people get hurt more than a sheltered population
{
  let hurtOpen = 0, hurtSheltered = 0;
  for (let i = 0; i < 20; i++) {
    const a = createState(1); a.wave.number = 4; sim.triggerManual(a, ['meteor_shower', 'earthquake']);
    for (const p of a.people) { p.x = 300; p.y = 500; }  // perimeter, in the open
    sim.advanceClock(a, 21, false); hurtOpen += a.metrics.injuries + a.metrics.deaths;
    const b = createState(1); b.wave.number = 4; sim.setCover(b, true); sim.advanceClock(b, 30, false);
    sim.triggerManual(b, ['meteor_shower', 'earthquake']); sim.advanceClock(b, 21, false); hurtSheltered += b.metrics.injuries + b.metrics.deaths;
  }
  ok(`open (${hurtOpen}) hurt more than sheltered (${hurtSheltered})`, hurtOpen > hurtSheltered);
}
