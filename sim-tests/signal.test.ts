import { ok } from './setup.ts';

const st = await import('../src/state.ts');
const sim = await import('../src/sim.ts');
const { backToWork, orderCharge, orderSpare, setUntilFlat } = await import('../src/batteries.ts');
const { cancelRobotOrder } = await import('../src/cancel.ts');
const { coverException, restartPaused, restartWorker, shelterCounts } = await import('../src/cover.ts');
const {
  assignJob,
  releasePerson,
  repairCandidates,
  shelterHere,
  syncBuildings,
  trimCrew,
  unassignJob,
  workerCap,
} = await import('../src/crews.ts');
const { sendForService, serviceWorn } = await import('../src/maintenance.ts');
const { hasSignal, orderArrives } = await import('../src/orders.ts');
const { pickupHelpers, sendPickup } = await import('../src/pickup.ts');
const bots = await import('../src/bots.ts');
const save = await import('../src/save.ts');
const { crewList } = await import('../src/ui/side/crew.ts');
const { personPanel, signalNote } = await import('../src/ui/side/robot.ts');
const { SIGNAL, WEAR } = await import('../src/config.ts');

const random = Math.random;
/** Run with every roll fixed: 0 loses every order the storm can lose, 0.5 loses none. */
const rolled = <T>(value: number, run: () => T): T => {
  Math.random = () => value;
  try { return run(); } finally { Math.random = random; }
};
const step = (s: any, sec: number) => rolled(0.5, () => sim.advanceClock(s, sec, false));

/** A city with a crewed extractor in the Center and one in the Lowlands, and a strike under way. */
function city(events: any[] = ['lightning_storm']) {
  const s = st.createState(1); s.resources.materials = 2000; s.instantBuild = true; s.wave.durationSec = 1e9;
  const { hit, safe } = rolled(0.5, () => {
    sim.build(s, 'repair_shop', 'lowlands', 3);
    sim.advanceClock(s, 40, false);
    const hit = sim.build(s, 'extractor', 'center', 0)!, safe = sim.build(s, 'extractor', 'lowlands', 0)!;
    sim.advanceClock(s, 60, false);
    return { hit, safe };
  });
  for (const p of s.people) p.toughness = 1e9; // strikes damage no robot here: only the signal matters
  if (events.length) sim.triggerManual(s, events);
  const crew = (b: any) => s.people.filter((p) => p.job === b.uid);
  return { s, hit, safe, p: crew(hit)[0], far: crew(safe)[0], crew };
}

// 1. Only a lightning storm, only while it lasts, only in the areas it hits
{
  const lost = (events: any[], who: 'p' | 'far') => { const c = city(events); return !rolled(0, () => orderArrives(c.s, c[who])); };
  ok('a storm can cut off a robot in a struck area', lost(['lightning_storm'], 'p'));
  ok('not one in the Lowlands', !lost(['lightning_storm'], 'far'));
  ok('not with no strike, nor in another disaster', !lost([], 'p') && !lost(['earthquake'], 'p'));
  ok("not where only the other disaster of a combined strike hits", !lost(['flood', 'lightning_storm'], 'far'));
  const { s, p } = city();
  step(s, 25);
  ok('not once the storm is over', rolled(0, () => orderArrives(s, p)));
}
// 2. The chance per order
{
  const { s, p } = city();
  const N = 20000;
  let n = 0;
  for (let i = 0; i < N; i++) { p.noSignal = null; if (!orderArrives(s, p)) n++; }
  ok(`${SIGNAL.lossChance} of the orders are lost (${(n / N).toFixed(3)})`, SIGNAL.lossChance === 0.1 && Math.abs(n / N - SIGNAL.lossChance) < 0.01);
}
// 3. A lost robot keeps its task, ignores orders for 10 s (even ones that would arrive), then hears them again
{
  const { s, hit, p } = city();
  const lines = () => s.log.filter((l) => l.msg.includes('📵')).length;
  rolled(0, () => releasePerson(s, p));
  ok('it keeps its job', p.job === hit.uid && hit.workers === 2);
  ok(`one log line names it (${s.log[0].msg})`, lines() === 1 && s.log[0].msg.includes(`#${p.id} `));
  ok('its panel and its row show no signal', personPanel(s, p).includes('ignores orders for 10 s') && crewList(s, hit).includes('📵'));
  step(s, SIGNAL.lossSec - 1);
  rolled(0.5, () => releasePerson(s, p));
  ok('still deaf just before the time is up, still working, no second line', p.job === hit.uid && p.inside === 'work' && lines() === 1);
  step(s, 1);
  rolled(0.5, () => releasePerson(s, p));
  ok('it hears orders after 10 s', hasSignal(s, p) && p.job === null && hit.workers === 1);
}
// 3b. The notice for the overview and phones names every robot without signal, for as long as it lasts
{
  const { s, hit, crew } = city();
  const [a, b] = crew(hit);
  ok('no notice while every robot has signal', signalNote(s) === '');
  rolled(0, () => orderArrives(s, a));
  ok('one robot', signalNote(s).includes(`Robot #${a.id} lost signal`));
  step(s, 5);
  rolled(0, () => orderArrives(s, b));
  ok('two robots', signalNote(s).includes(`Robots #${a.id}, #${b.id} lost signal`));
  step(s, 5);
  ok('the first is back', signalNote(s).includes(`Robot #${b.id} lost signal`));
  step(s, 5);
  ok('the notice goes with the last one', signalNote(s) === '');
}
// 4. Every order can be lost, and changes nothing when it is
{
  const orders: Record<string, [(s: any, p: any, b: any) => void, ((p: any) => void)?]> = {
    'leave job': [(s, p) => releasePerson(s, p)],
    'crew −': [(s, _p, b) => unassignJob(s, b)],
    charge: [(s, p) => orderCharge(s, p, true)],
    'cancel charging': [(s, p) => orderCharge(s, p, false), (p) => { p.chargeOrder = true; }],
    'work until flat': [(s, p) => setUntilFlat(s, p, true)],
    'back to work': [(s, p) => backToWork(s, p), (p) => { p.parked = 'b_shelter'; }],
    maintenance: [(s, p) => sendForService(s, p, true)],
    'send worn robots': [(s) => serviceWorn(s), (p) => { p.wear = WEAR.safeH + 1; }],
    'shelter here': [(s, p, b) => shelterHere(s, b, [p])],
    'back to work from a workplace shelter': [(s, p) => restartWorker(s, p), (p) => { p.localShelter = true; p.inside = 'shelter'; p.dest = { kind: 'shelter', uid: p.job }; }],
    'spare battery': [(s, p) => orderSpare(s, p)],
    '× on the job': [(s, p) => cancelRobotOrder(s, p)],
    '× on charging': [(s, p) => cancelRobotOrder(s, p), (p) => { p.chargeOrder = true; }],
    'crew +': [(s, _p, b) => assignJob(s, b), (p) => { p.job = null; }],
  };
  for (const [name, [order, prepare]] of Object.entries(orders)) {
    const { s, hit, crew } = city();
    const [p, mate] = crew(hit);
    mate.job = null; // p is the only one the building's orders can pick…
    prepare?.(p);
    if (!p.job) { for (const q of s.people) if (q !== p) q.job ??= 'b_shelter'; } // …or the only idle one
    syncBuildings(s);
    const task = () => JSON.stringify([p.job, p.chargeOrder, p.untilFlat, p.parked, p.service, p.dest, p.inside, p.localShelter, p.restartIn, p.swapOrder]);
    const before = task();
    rolled(0, () => order(s, p, hit));
    const kept = task() === before && !hasSignal(s, p);
    p.noSignal = null;
    rolled(0.5, () => order(s, p, hit));
    ok(`"${name}" can be lost, and works when it arrives`, kept && task() !== before);
  }
}
// 4b. A repair order can be lost too: the repair starts with no crew, and a robot in signal can be sent after
{
  const { s, hit, p } = city();
  hit.hp = hit.maxHp * 0.5;
  rolled(0, () => sim.repair(s, hit, 1, p.id));
  ok('a repair order can be lost: nobody joins', hit.repairing && hit.workers === 0 && !p.repairReturn && !hasSignal(s, p));
  ok('a robot without signal is not offered for repairs', !repairCandidates(s, hit, true).includes(p));
  ok('another robot can be sent', rolled(0.5, () => assignJob(s, hit, true)) && hit.workers === 1);
}
// 4b2. So can an order to fetch a damaged robot
{
  const { s, hit, p, crew } = city();
  const victim = crew(hit)[1];
  victim.injured = true;
  rolled(0, () => sendPickup(s, victim, p));
  ok('a pickup order can be lost: nobody goes', p.pickup === null && !hasSignal(s, p));
  ok('a robot without signal is not offered as a helper', pickupHelpers(s, victim).closest !== p && !rolled(0.5, () => sendPickup(s, victim, p)));
  p.noSignal = null;
  ok('it goes when the order arrives', rolled(0.5, () => sendPickup(s, victim, p)) && p.pickup === victim.id);
}
// 4c. A robot repairing during cover that misses the all clear works on, and its exception ends with the signal back
{
  const { s, hit, p } = city();
  s.instantBuild = false; // the repair must outlast the check
  rolled(0.5, () => { sim.setCover(s, true); hit.hp = hit.maxHp * 0.5; sim.repair(s, hit, 1, p.id); });
  hit.emergency = false; // an ordinary repair, which only the player's order exempts from cover
  rolled(0, () => sim.setCover(s, false));
  step(s, 1);
  ok('missed the all clear: still repairing', p.repairReturn?.overrideCover === true && p.job === hit.uid && p.dest.kind === 'job');
  p.noSignal = null;
  step(s, 0.1);
  ok('its exception to cover ends once it hears', p.repairReturn?.overrideCover === false);
}
// 4d. A workplace shelter countdown follows the cover order the robot last heard
{
  const { s, hit, p } = city();
  rolled(0.5, () => { shelterHere(s, hit, [p]); sim.setCover(s, true); restartWorker(s, p); });
  rolled(0, () => sim.setCover(s, false));
  step(s, 5);
  ok('missed the all clear: the countdown stays paused', p.inside === 'shelter' && restartPaused(s, p));
  step(s, 9);
  ok('then it counts down and works again', p.inside === 'work');
}
// 4e. Losing the building is no order: a robot without signal is freed from it
{
  const { s, hit, p } = city();
  rolled(0, () => orderArrives(s, p));
  rolled(0.5, () => sim.demolish(s, hit));
  ok('a demolished building frees a robot without signal', p.job === null);
}
// 5. Take cover: a robot that misses it works on, then follows it once its signal is back
{
  const { s, hit, p, far } = city();
  const mate = s.people.find((q) => q.job === hit.uid && q !== p)!;
  // the storm only takes p: the others' signal can't be lost while they stand outside it
  const spots = s.people.map((q) => [q, q.x, q.y] as const);
  for (const [q] of spots) if (q !== p) q.y = 900;
  rolled(0, () => sim.setCover(s, true));
  for (const [q, x, y] of spots) { q.x = x; q.y = y; }
  step(s, 5);
  ok(`the robot works on while its mate takes cover (${p.inside}, ${mate.dest.kind})`, p.inside === 'work' && mate.dest.kind === 'shelter' && far.inside === 'work');
  ok('the cover status counts it as without signal', shelterCounts(s).noSignal === 1 && shelterCounts(s).noRoom === 0 && coverException(s, p) === 'noSignal');
  step(s, 6);
  ok(`it takes cover once the signal is back (${p.dest.kind})`, p.dest.kind === 'shelter');
}
// 5b. The end of the order can be missed too: the robot stays in shelter meanwhile
{
  const { s, hit, p } = city();
  rolled(0.5, () => sim.setCover(s, true));
  step(s, 8);
  p.dest = { kind: 'shelter', uid: 'b_shelter' }; p.at = 'b_shelter'; p.inside = 'shelter';
  const home = st.plotOf(s.buildings.find((b) => b.uid === 'b_shelter')!);
  p.x = home.x; p.y = home.y;
  rolled(0, () => sim.setCover(s, false));
  step(s, 5);
  ok(`missed "back to work": still sheltering (${p.inside})`, p.inside === 'shelter');
  step(s, 6);
  ok(`then it goes back to its job (${p.dest.kind})`, p.dest.kind === 'job' && p.job === hit.uid);
}
// 6. Bot allies' orders are lost too; finished work is no order, so its crew is still sent home
{
  const { s, hit } = city();
  for (const q of s.people) { q.job = null; q.inside = null; q.at = null; q.x = 750; q.y = 500; }
  syncBuildings(s);
  s.playersCount = 2; s.resources.materials = 0;
  rolled(0, () => bots.decide(s, 1));
  ok(`an ally's job order is lost (${s.people.filter((q) => !hasSignal(s, q)).length} without signal)`, s.people.some((q) => !hasSignal(s, q)));
  for (const q of s.people.slice(0, 4)) { q.job = hit.uid; q.noSignal = { until: s.time + 10, cover: false }; }
  syncBuildings(s);
  trimCrew(s, hit);
  ok(`a finished building lets extra robots go without signal (${hit.workers})`, hit.workers === workerCap(hit));
}
// 7. Saves keep it; older saves have none
{
  const { s, p } = city();
  rolled(0, () => orderArrives(s, p));
  const file = JSON.parse(JSON.stringify(save.toSaveFile(s)));
  const back = save.fromSaveFile(file);
  ok('a saved game keeps the lost signal', !hasSignal(back, back.people.find((q) => q.id === p.id)!));
  for (const q of file.state.people) delete q.noSignal;
  ok('older saves load with signal', save.fromSaveFile(file).people.every((q) => q.noSignal === null));
}
