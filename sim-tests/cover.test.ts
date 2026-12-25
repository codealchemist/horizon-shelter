import { ok } from './setup.ts';

const st = await import('../src/state.ts');
const ppl = await import('../src/people.ts');
const side = await import('../src/ui/side.ts');
const sim = await import('../src/sim.ts');
const bots = await import('../src/bots.ts');
const { PHASES } = await import('../src/config.ts');

const fresh = () => { const s = st.createState(1); s.resources.materials = 2000; s.instantBuild = true; s.wave.durationSec = 1e9; return s; };

// 1. Nobody runs for cover on their own when a strike begins: it is the player's order
{
  const s = fresh();
  sim.triggerManual(s, ['earthquake']); sim.advanceClock(s, 5, false);
  ok(`no automatic take-cover order (${s.cover})`, !s.cover);
}
// 2. Allies never order cover; only the solo autopilot (standing in for the player in balance runs) does
{
  const near = () => { const s = st.createState(3); s.forcedWarning = 3; s.wave.elapsedSec = PHASES[2].start * s.wave.durationSec - 10; return s; };
  const a = near(); bots.decide(a, 1);
  const b = near(); bots.decide(b, 0);
  ok(`ally leaves cover to the player (${a.cover}), autopilot orders it (${b.cover})`, !a.cover && b.cover);
}
// 3. Take cover only applies to the struck areas: elsewhere people keep working
{
  const s = fresh();
  const hit = sim.build(s, 'extractor', 'north_ridge', 0)!, safe = sim.build(s, 'extractor', 'lowlands', 0)!;
  sim.advanceClock(s, 60, false);
  const hitCrew = s.people.filter((p) => p.job === hit.uid);
  sim.triggerManual(s, ['lightning_storm']); // North Ridge and Center
  // Lightning can injure even off-sector robots. Isolate the cover order from random casualties.
  const random = Math.random;
  try {
    Math.random = () => 0.5;
    sim.setCover(s, true);
    sim.advanceClock(s, 12, false);
  } finally {
    Math.random = random;
  }
  ok(`struck North Ridge crew stops (${hit.present} on site), Lowlands keeps working (${safe.present})`, s.buildings.includes(hit) && hit.present === 0 && safe.present === 2);
  ok(`the struck crew shelters (${hitCrew.map((p) => p.dest.kind).join(',')})`, hitCrew.length === 2 && hitCrew.every((p) => p.dest.kind === 'shelter'));
  const counts = ppl.shelterCounts(s);
  ok(`safe-area robots are identified in the shared shelter count (${counts.notThreatened})`, counts.notThreatened === 2);
}
// 4. Before a threat is known, cover applies to every area; shared counts equal the buildings' occupants
{
  const s = fresh();
  sim.build(s, 'extractor', 'north_ridge', 0);
  sim.build(s, 'extractor', 'lowlands', 0);
  sim.advanceClock(s, 60, false);
  sim.setCover(s, true); sim.advanceClock(s, 1, false);
  const arriving = ppl.shelterCounts(s);
  const reserved = s.buildings.reduce((n, b) => n + Math.max(0, ppl.reservedAt(s, b.uid, 'shelter') - ppl.insideAt(s, b.uid, 'shelter')), 0);
  ok(`shared incoming count matches shelter reservations (${arriving.incoming})`, arriving.incoming === reserved);
  sim.advanceClock(s, 59, false);
  const counts = ppl.shelterCounts(s);
  const actual = s.buildings.reduce((n, b) => n + st.occupants(s, b), 0);
  ok(`unknown threat covers every robot (${actual}/${s.people.length})`, actual === s.people.length);
  ok(`shared totals match building occupants and places (${counts.sheltered}/${counts.places})`,
    counts.sheltered === actual && counts.places === st.totalPlaces(s));
  const theme = { buildings: Object.fromEntries(s.buildings.map((b) => [b.type, { color: '#fff' }])) } as any;
  const card = side.buildPanel(s, { sector: 'center', slot: 1 }, theme);
  const robot = side.personPanel(s, s.people[0]);
  ok(`building details retain cover totals`, card.includes('Take-cover status') && card.includes('Sheltered: 6'));
  ok(`robot details retain cover totals`, robot.includes('Sheltered: 6'));
  sim.advanceClock(s, 10, false);
  ok(`covered robots stay inside until the order ends`, s.people.every((p) => p.inside === 'shelter'));
  sim.setCover(s, false); sim.advanceClock(s, 1, false);
  ok(`robots leave shelter after the order ends`, s.people.every((p) => p.inside !== 'shelter'));
}
// 4b. The take-cover summary lists only the reasons that apply, so it stays short in the building details
{
  const s = fresh();
  const pad = sim.build(s, 'drone_pad', 'center', 0)!, factory = sim.build(s, 'robot_factory', 'center', 2)!;
  sim.advanceClock(s, 30, false);
  const theme = { buildings: Object.fromEntries(s.buildings.map((b) => [b.type, { color: '#fff' }])) } as any;
  const card = (b: typeof pad) => side.buildPanel(s, { sector: b.sector, slot: b.slotIndex }, theme);
  ok(`delivery and production facts have a text label`,
    card(pad).includes('<dt>✈ Deliveries</dt>') && card(factory).includes('<dt>🤖 Production</dt>'));
  const outside = () => s.people.forEach((p) => { p.at = null; p.inside = null; p.dest = { kind: 'loiter', uid: null }; });
  outside(); s.cover = true;
  ok(`robots with no shelter are the only reason listed`, card(pad).includes('still out: 6 (no shelter available: 6)</dd>'));
  s.people.forEach((p) => { p.at = s.buildings[0].uid; p.inside = 'shelter'; });
  ok(`no reasons are listed when nobody is out`, card(pad).includes('still out: 0</dd>'));
}
// 4c. Changing numbers in the building details reserve their longest width, so chips never jump between rows
{
  const s = fresh(); s.instantBuild = false;
  const b = sim.build(s, 'drone_pad', 'center', 0)!;
  const theme = { buildings: { drone_pad: { color: '#fff' } } } as any;
  const card = (progress: number) => { b.progress = progress; return side.buildPanel(s, { sector: b.sector, slot: b.slotIndex }, theme); };
  ok(`construction progress reserves room for 100%`, [0, 0.57, 0.999].every((p) =>
    card(p).includes(`<span class="steady" data-longest="100%">${Math.round(p * 100)}%</span>`)));
  ok(`HP reserves room for full HP`, card(0).includes(`data-longest="${b.maxHp}/${b.maxHp}"`));
}
// 5. A robot sent to a safe-sector shelter remains inside until the cover order ends
{
  const s = fresh();
  const hit = sim.build(s, 'extractor', 'north_ridge', 0)!;
  sim.advanceClock(s, 30, false);
  const robot = s.people.find((p) => p.job === hit.uid)!;
  const home = s.buildings.find((b) => b.type === 'main_shelter')!;
  const p = st.plotOf(home);
  robot.at = null; robot.inside = null; robot.dest = { kind: 'loiter', uid: null };
  robot.x = p.x; robot.y = p.y;
  s.wave.riskKnown = true; s.wave.events = ['heatwave'];
  sim.setCover(s, true); sim.advanceClock(s, 10, false);
  const shelter = s.buildings.find((b) => b.uid === robot.at);
  ok(`robot reaches shelter outside the threatened sector (${shelter?.sector})`,
    robot.inside === 'shelter' && !!shelter && !st.coverSectors(s).has(shelter.sector));
  robot.job = null;
  sim.advanceClock(s, 10, false);
  ok(`robot remains sheltered in the safe sector (${robot.inside})`, robot.inside === 'shelter');
  sim.setCover(s, false); sim.advanceClock(s, 1, false);
  ok(`robot leaves only after cover ends (${robot.inside})`, robot.inside !== 'shelter');
}
{
  const s = fresh();
  const normal = sim.build(s, 'warehouse', 'north_ridge', 0)!;
  const urgent = sim.build(s, 'warehouse', 'north_ridge', 2)!;
  sim.advanceClock(s, 60, false);
  s.instantBuild = false;
  normal.hp = normal.maxHp - 21;
  urgent.hp = urgent.maxHp - 21;
  s.resources.materials = 16;
  ok('normal repair costs 8', sim.repair(s, normal) && s.resources.materials === 8);
  sim.triggerManual(s, ['heatwave']);
  const theme = { buildings: { warehouse: { color: '#fff' } } } as any;
  const card = side.buildPanel(s, { sector: 'north_ridge', slot: 2 }, theme);
  ok('emergency price and penalties', card.includes('data-act="repair" class="danger-btn" disabled') && card.includes('🧱9') && card.includes('15%') && card.includes('10%'));
  ok('normal price cannot buy an emergency repair', !sim.repair(s, urgent));
  s.resources.materials = 9;
  ok('emergency surcharge rounds only once', sim.repair(s, urgent) && s.resources.materials === 0);
  normal.output = urgent.output = 1;
  ok('earlier repair keeps its rate', sim.repairRate(normal, 1) === 4);
  ok('emergency repair takes 10% longer', sim.repairRate(urgent, 1) === 4 / 1.1);
  s.manualImpact!.remaining = 0.1;
  sim.advanceClock(s, 1, false);
  urgent.output = 1;
  ok('normal rate resumes after impact', urgent.repairing && sim.repairRate(urgent, 1) === 4);
}
// 6. Emergency repair: the crew works through the strike under a cover order; the flag clears when it ends
{
  const s = fresh();
  const w = sim.build(s, 'warehouse', 'north_ridge', 0)!;
  sim.advanceClock(s, 60, false); s.instantBuild = false;
  sim.triggerManual(s, ['heatwave']); // Lowlands and North Ridge, light damage
  sim.setCover(s, true);
  w.hp = 60;
  ok(`repair during the strike is an emergency (${sim.repair(s, w)}, ${w.emergency})`, w.emergency);
  const crew = s.people.filter((p) => p.job === w.uid);
  sim.advanceClock(s, 16, false); // they walk from the bunker in the Center
  const hurtOnSite = crew.filter((p) => p.injured || !s.people.includes(p)).length; // the risk is real: they can be hurt or killed
  ok(`emergency crew on site under cover (${w.present}/${crew.length}, ${hurtOnSite} hurt or killed)`, s.buildings.includes(w) && w.present + hurtOnSite > 0);
  s.manualImpact!.remaining = 0.1; sim.advanceClock(s, 1, false);
  ok(`emergency flag cleared after the strike (${w.emergency})`, s.buildings.includes(w) && !w.emergency);
  const b = sim.build(s, 'warehouse', 'north_ridge', 2)!; s.instantBuild = true; sim.advanceClock(s, 30, false);
  b.hp = 50; sim.repair(s, b);
  ok(`a repair with no strike is a normal repair (${b.emergency})`, !b.emergency);
}
// 7. The bunker protects fully: everyone inside comes through a heavy strike unhurt
{
  let hurt = 0;
  for (let i = 0; i < 10; i++) {
    const s = st.createState(1); s.wave.number = 6;
    sim.setCover(s, true); sim.advanceClock(s, 30, false);
    if (!s.people.every((p) => st.sheltered(p) && p.at === 'b_shelter')) { hurt += 100; continue; }
    sim.triggerManual(s, ['earthquake', 'lightning_storm']); sim.advanceClock(s, 21, false);
    hurt += s.metrics.injuries + s.metrics.deaths;
  }
  ok(`nobody hurt inside the bunker (${hurt})`, hurt === 0);
}
// 8. Emergency crews really are at risk
{
  let crew = 0;
  for (let i = 0; i < 30; i++) {
    const s = fresh(); s.wave.number = 6;
    const w = sim.build(s, 'warehouse', 'north_ridge', 0)!; sim.advanceClock(s, 60, false); s.instantBuild = false;
    sim.triggerManual(s, ['blizzard']); w.hp = 60; sim.repair(s, w);
    const workers = s.people.filter((p) => p.job === w.uid);
    sim.advanceClock(s, 21, false);
    crew += workers.filter((p) => p.injured || !s.people.includes(p)).length / Math.max(1, workers.length);
  }
  ok(`emergency crews get hurt (${(crew / 30).toFixed(2)} of each crew per 20 s test strike)`, crew > 0);
}

// A local order shares places with incoming robots and keeps the job.
{
  const s = fresh();
  const b = sim.build(s, 'extractor', 'north_ridge', 0)!;
  sim.advanceClock(s, 60, false);
  const [p, other] = s.people.filter((q) => q.job === b.uid);
  const guest = s.people.find((q) => !q.job)!;
  guest.dest = { kind: 'shelter', uid: b.uid };
  const battery = p.battery;
  ok('workplace shelter actions', side.personPanel(s, p).includes('Shelter here') && side.crewList(s, b).includes('Shelter all here'));
  ppl.shelterHere(s, b);
  ok('incoming guest leaves one place', ppl.shelterCounts(s, b).sheltered === 1 && other.inside === 'work' && b.present === 1);
  ok('full workplace hides both orders', !side.personPanel(s, other).includes('Shelter here') && !side.crewList(s, b).includes('Shelter all here'));
  sim.setCover(s, true);
  ppl.updatePeople(s, 1, null);
  sim.setCover(s, false);
  ppl.updatePeople(s, 1, null);
  ok('stays protected through all clear', st.sheltered(p) && p.at === b.uid && p.battery === battery);
  ppl.restartWorker(p);
  ppl.updatePeople(s, 2.9, null);
  ok('still sheltered during restart', st.sheltered(p) && p.battery === battery);
  ppl.updatePeople(s, 0.1, null);
  ok('working after three seconds', p.battery === battery && p.inside === 'work' && p.at === b.uid);
  ppl.shelterHere(s, b, [p]);
  sim.triggerManual(s, ['heatwave']);
  sim.setCover(s, true);
  b.hp = 60;
  ok('emergency called', sim.repair(s, b));
  ppl.updatePeople(s, 2, null);
  ok('protected before emergency work', st.sheltered(p));
  ppl.updatePeople(s, 1, null);
  ok('exposed on emergency duty', p.inside === 'work' && st.emergencyRepair(b));
}

// Take cover can precede a restart or interrupt its countdown.
for (const coverFirst of [true, false]) {
  const s = fresh();
  const b = sim.build(s, 'extractor', 'lowlands', 0)!;
  sim.advanceClock(s, 60, false);
  const [p, q] = s.people.filter((r) => r.job === b.uid);
  ppl.shelterHere(s, b);
  sim.triggerManual(s, ['heatwave']);
  if (coverFirst) sim.setCover(s, true);
  ppl.restartWorker(p);
  ppl.restartWorker(q);
  ppl.updatePeople(s, 1, null);
  sim.setCover(s, true);
  for (let i = 0; i < 5; i++) ppl.updatePeople(s, 1, null);
  const order = coverFirst ? 'before' : 'during';
  ok(`cover ${order} restart holds both workers in place`, [p, q].every((r) => st.sheltered(r) && r.at === b.uid));
  b.hp = 60;
  ok(`emergency after cover ${order} restart`, sim.repair(s, b));
  ppl.updatePeople(s, 2.9, null);
  ok(`full emergency delay with cover ${order} restart`, st.sheltered(p) && p.at === b.uid);
  ppl.updatePeople(s, 0.1, null);
  ok(`emergency overrides cover ${order} restart`, p.inside === 'work' && p.at === b.uid);
}

{
  const s = fresh();
  const b = sim.build(s, 'extractor', 'lowlands', 0)!;
  sim.advanceClock(s, 60, false);
  ppl.shelterHere(s, b);
  const p = s.people.find((r) => r.job === b.uid)!;
  const panel = side.personPanel(s, p);
  ok('local shelter hides charge and service orders', !panel.includes('pcharge:') && !panel.includes('pservice:') && !side.crewList(s, b).includes('bcharge:'));
  ppl.restartWorker(p);
  ppl.updatePeople(s, 1, null);
  sim.setCover(s, true);
  ppl.updatePeople(s, 4, null);
  ok('restart visibly paused', side.personPanel(s, p).includes('Waiting for all clear'));
  sim.setCover(s, false);
  ppl.updatePeople(s, 1.9, null);
  ok('remaining restart time preserved', st.sheltered(p));
  ppl.updatePeople(s, 0.1, null);
  ok('restart finishes after all clear', p.inside === 'work' && p.at === b.uid);
}
