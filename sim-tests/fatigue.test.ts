import { ok } from './setup.ts';

const st = await import('../src/state.ts');
const sim = await import('../src/sim.ts');
const ppl = await import('../src/people.ts');
const { CLOCK, FATIGUE, AIRPORT } = await import('../src/config.ts');
const H = CLOCK.hourSec;
const quiet = (s: any) => { s.wave.durationSec = 1e9; }; // no disasters during the test

// 1. No pop growth from housing
{
  const s = st.createState(1); quiet(s); s.resources.materials = 900; s.instantBuild = true;
  sim.build(s, 'housing', 'center', 0); sim.build(s, 'housing', 'center', 2);
  sim.advanceClock(s, 20 * H, true);
  ok(`housing creates nobody (${s.people.length})`, s.people.length === 6);
  ok(`6 start people all have places, places=${st.totalPlaces(s)}`, st.homeless(s) === 0 && st.totalPlaces(s) === 28);
}
// 2. Fatigue rises with work, output drops after 8h, rest at home recovers in 8h
{
  const s = st.createState(1); quiet(s); s.resources.materials = 900; s.instantBuild = true;
  const e = sim.build(s, 'extractor', 'center', 0)!;
  sim.advanceClock(s, 9 * H, true);
  const w = s.people.filter((p) => p.job === e.uid);
  ok(`workers tired after ~9h (${w.map((p) => p.fatigue.toFixed(1))})`, w.every((p) => p.fatigue > 8));
  ok(`output below crew size (${e.output.toFixed(2)} < ${e.present})`, e.output < e.present);
  ppl.restCrew(s, e, true);
  sim.advanceClock(s, 1 * H, true);
  ok(`resting crew leaves the site (present ${e.present})`, e.present === 0);
  sim.advanceClock(s, 8 * H, true);
  ok(`back to work fully rested (${w.map((p) => p.fatigue.toFixed(1))}, present ${e.present})`, w.every((p) => !p.resting) && e.present > 0);
}
// 3. Exhaustion past 12h causes injuries/accidents
{
  let acc = 0, inj = 0;
  for (let k = 0; k < 6; k++) {
    const s = st.createState(1); quiet(s); s.resources.materials = 900; s.instantBuild = true;
    const e = sim.build(s, 'extractor', 'center', 0)!;
    for (const p of s.people) if (p.job === e.uid) p.fatigue = 14;
    sim.advanceClock(s, 6 * H, true);
    acc += s.log.filter((l: any) => l.msg.includes('Accident')).length;
    inj += s.metrics.injuries;
  }
  ok(`exhausted crews cause accidents (${acc}) and injuries (${inj})`, acc > 0 && inj > 0);
}
// 4. Rotation: double crew, half work, fatigue stays bounded
{
  const s = st.createState(1); quiet(s); s.resources.materials = 900; s.instantBuild = true;
  const e = sim.build(s, 'extractor', 'center', 0)!;
  ppl.toggleRotate(s, e);
  while (e.workers < 4 && ppl.assignJob(s, e)) {}
  sim.advanceClock(s, 1 * H, true);
  ok(`rotation: 4 crew, 2 on shift (${e.workers}/${e.present})`, e.workers === 4 && e.present === 2);
  sim.advanceClock(s, 30 * H, true);
  const w = s.people.filter((p) => p.job === e.uid);
  ok(`rotation keeps everyone under 12h after 30h (${w.map((p) => p.fatigue.toFixed(1))})`, w.every((p) => p.fatigue < FATIGUE.dangerH));
  ppl.toggleRotate(s, e);
  ok(`rotation off trims crew to 2 (${e.workers})`, e.workers === 2);
}
// 5. Airport: flights arrive, limited; homeless when no beds; idle leave; unique
{
  const s = st.createState(1); quiet(s); s.resources.materials = 900; s.instantBuild = true;
  const ap = sim.build(s, 'airport', 'lowlands', 0)!;
  ok(`airport is unique`, !sim.canBuild(s, 'airport'));
  sim.advanceClock(s, 30, true);
  ok(`airport staffed (${ap.present})`, ap.present > 0);
  for (let h = 0; h < 600; h += 2) { sim.advanceClock(s, 2 * H, true); ppl.restTired(s); }
  ok(`flights capped at ${AIRPORT.maxFlights} (${s.airport.flights}, arrivals ${s.airport.arrivals})`, s.airport.flights === AIRPORT.maxFlights);
  ok(`idle people left by air (${s.airport.departures}), pop ${s.people.length}`, s.airport.departures > 0);
}
// 6. Newcomers without beds are homeless but can work
{
  const s = st.createState(1); quiet(s); s.resources.materials = 900; s.instantBuild = true;
  sim.build(s, 'airport', 'lowlands', 0);
  const pl = st.plotOf(s.buildings[1]);
  for (let i = 0; i < 18; i++) st.addPerson(s, pl);
  sim.advanceClock(s, 2, true);
  ok(`24 people, 20 bunker beds (airport unfinished): ${st.homeless(s)} homeless`, st.homeless(s) === 4);
  const e = sim.build(s, 'extractor', 'lowlands', 3)!;
  sim.advanceClock(s, 30, true);
  while (ppl.assignJob(s, e)) {}
  ok(`homeless can work (${e.workers})`, e.workers === 2);
}
// 7. Airport destroyed stops flights
{
  const s = st.createState(1); quiet(s); s.resources.materials = 900; s.instantBuild = true;
  const ap = sim.build(s, 'airport', 'lowlands', 0)!;
  sim.advanceClock(s, 2, true);
  ap.hp = 0; s.buildings = s.buildings.filter((b: any) => b !== ap);
  sim.advanceClock(s, 100 * H, true);
  ok(`no flights without an airport (${s.airport.flights})`, s.airport.flights === 0);
}
