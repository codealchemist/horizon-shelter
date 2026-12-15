import { ok } from './setup.ts';

const st = await import('../src/state.ts');
const sim = await import('../src/sim.ts');
const people = await import('../src/people.ts');

const fresh = () => { const s = st.createState(1); s.resources.materials = 2000; s.instantBuild = true; s.wave.durationSec = 1e9; return s; };

// 1. Workers live (and rest) where they work, while it has room
{
  const s = fresh();
  const ex = sim.build(s, 'extractor', 'lowlands', 0)!;
  sim.advanceClock(s, 30, false);
  const crew = s.people.filter((p) => p.job === ex.uid);
  ok(`the extractor crew lives at the extractor (${crew.map((p) => p.home === ex.uid).join(',')})`, crew.length === 2 && crew.every((p) => p.home === ex.uid));
  const p = crew[0];
  p.fatigue = 12; people.sendToRest(p); sim.advanceClock(s, 20, false);
  ok(`a worker sent to rest rests at their workplace (${p.inside} at ${p.at === ex.uid})`, p.inside === 'home' && p.at === ex.uid);
}
// 2. "Rest in": the player picks another place; it is kept, and the person goes to rest there
{
  const s = fresh();
  const ex = sim.build(s, 'extractor', 'lowlands', 0)!;
  const house = sim.build(s, 'housing', 'lowlands', 1)!;
  sim.advanceClock(s, 30, false);
  const p = s.people.find((q) => q.job === ex.uid)!;
  p.fatigue = 12;
  ok('rest in the house is allowed', people.restIn(s, p, house));
  sim.advanceClock(s, 30, false);
  ok(`they rest in the house (${p.inside}, ${p.at === house.uid}), keeping their job`, p.inside === 'home' && p.at === house.uid && p.job === ex.uid);
  people.sendToRest(p, false); sim.advanceClock(s, 30, false);
  ok(`the chosen place is kept after going back to work (${p.home === house.uid}, pinned ${p.homePinned})`, p.home === house.uid && p.homePinned);
  people.unpinHome(p); sim.advanceClock(s, 5, false);
  ok(`"live where they work" moves them back (${p.home === ex.uid})`, p.home === ex.uid);
  // a full building refuses: the second extractor's 2 places hold its own crew
  const full = sim.build(s, 'extractor', 'lowlands', 2)!;
  sim.advanceClock(s, 30, false);
  const outsider = s.people.find((q) => q.job === ex.uid && q !== p)!;
  ok(`a full building refuses (${st.places(s, full)} places, ${people.residents(s, full)} living there)`, !people.restIn(s, outsider, full));
}
// 3. A chosen place that is destroyed is dropped
{
  const s = fresh();
  const ex = sim.build(s, 'extractor', 'lowlands', 0)!;
  const house = sim.build(s, 'housing', 'lowlands', 1)!;
  sim.advanceClock(s, 30, false);
  const p = s.people.find((q) => q.job === ex.uid)!;
  people.restIn(s, p, house);
  s.buildings = s.buildings.filter((b) => b !== house);
  sim.advanceClock(s, 5, false);
  ok(`their place falls back to work (${p.home === ex.uid}, pinned ${p.homePinned})`, p.home === ex.uid && !p.homePinned);
}
// 4. Leave job: just this person stops working there
{
  const s = fresh();
  const ex = sim.build(s, 'extractor', 'lowlands', 0)!;
  sim.advanceClock(s, 30, false);
  const [a, b] = s.people.filter((q) => q.job === ex.uid);
  people.releasePerson(s, a);
  ok(`one leaves (${a.job}), the other stays (${b.job === ex.uid}), crew count ${ex.workers}`, a.job === null && b.job === ex.uid && ex.workers === 1);
}
