import { ok } from './setup.ts';

const st = await import('../src/state.ts');
const { orderCharge, orderSpare, setUntilFlat } = await import('../src/batteries.ts');
const { cancelRobotOrder } = await import('../src/cancel.ts');
const {
  coverException,
  insideAt,
  reservedAt,
  restartWorker,
  shelterCounts,
} = await import('../src/cover.ts');
const {
  assignJob,
  shelterHere,
  syncBuildings,
  unassignJob,
  workingCounts,
} = await import('../src/crews.ts');
const { sendForService } = await import('../src/maintenance.ts');
const { updatePeople } = await import('../src/people.ts');
const { buildPanel } = await import('../src/ui/side/build.ts');
const { crewList } = await import('../src/ui/side/crew.ts');
const { personPanel, personStatus } = await import('../src/ui/side/robot.ts');
const sim = await import('../src/sim.ts');
const bots = await import('../src/bots.ts');
const { IMPACT, PHASES } = await import('../src/config.ts');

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
  for (const p of s.people) p.toughness = Infinity;
  sim.triggerManual(s, ['lightning_storm']); // North Ridge and Center
  // Lightning can injure even off-sector robots, and a damaged robot can't walk to shelter. Isolate the cover order from
  // random casualties: how much damage each robot takes was already rolled when it was made.
  for (const p of s.people) p.toughness = 1e9;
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
  const counts = shelterCounts(s);
  ok(`safe-area robots are identified in the shared shelter count (${counts.notThreatened})`, counts.notThreatened === 2);
}
// 4. Before a threat is known, cover applies to every area; shared counts equal the buildings' occupants
{
  const s = fresh();
  sim.build(s, 'extractor', 'north_ridge', 0);
  sim.build(s, 'extractor', 'lowlands', 0);
  sim.advanceClock(s, 60, false);
  sim.setCover(s, true); sim.advanceClock(s, 1, false);
  const arriving = shelterCounts(s);
  const reserved = s.buildings.reduce((n, b) => n + Math.max(0, reservedAt(s, b.uid, 'shelter') - insideAt(s, b.uid, 'shelter')), 0);
  ok(`shared incoming count matches shelter reservations (${arriving.incoming})`, arriving.incoming === reserved);
  sim.advanceClock(s, 59, false);
  const counts = shelterCounts(s);
  const actual = s.buildings.reduce((n, b) => n + st.occupants(s, b), 0);
  ok(`unknown threat covers every robot (${actual}/${s.people.length})`, actual === s.people.length);
  ok(`shared totals match building occupants and places (${counts.sheltered}/${counts.places})`,
    counts.sheltered === actual && counts.places === st.totalPlaces(s));
  const theme = { buildings: Object.fromEntries(s.buildings.map((b) => [b.type, { color: '#fff' }])) } as any;
  const card = buildPanel(s, { sector: 'center', slot: 1 }, theme);
  const robot = personPanel(s, s.people[0]);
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
  const card = (b: typeof pad) => buildPanel(s, { sector: b.sector, slot: b.slotIndex }, theme);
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
  const card = (progress: number) => { b.progress = progress; return buildPanel(s, { sector: b.sector, slot: b.slotIndex }, theme); };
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
  const card = buildPanel(s, { sector: 'north_ridge', slot: 2 }, theme);
  ok('emergency price and penalties', [1, 2, 3, 4].every(n => card.includes(`data-act="repair:${n}" class="danger-btn" disabled`)) && card.includes('🧱9') && card.includes('15%') && card.includes('10%'));
  ok('normal price cannot buy an emergency repair', !sim.repair(s, urgent));
  s.resources.materials = 9;
  ok('emergency surcharge rounds only once', sim.repair(s, urgent) && s.resources.materials === 0);
  normal.repairOutput = urgent.repairOutput = 1;
  ok('earlier repair keeps its rate', sim.repairRate(normal, 1) === 4);
  ok('emergency repair takes 10% longer', sim.repairRate(urgent, 1) === 4 / 1.1);
  s.manualImpact!.remaining = 0.1;
  sim.advanceClock(s, 1, false);
  urgent.repairOutput = 1;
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
  ok(`emergency crew on site under cover (${w.repairPresent}/${crew.length}, ${hurtOnSite} hurt or killed)`, s.buildings.includes(w) && w.repairPresent + hurtOnSite > 0);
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
  ok('workplace shelter actions', personPanel(s, p).includes('Shelter here') && crewList(s, b).includes('Shelter all here'));
  shelterHere(s, b);
  ok('incoming guest leaves one place', shelterCounts(s, b).sheltered === 1 && other.inside === 'work' && b.present === 1);
  ok('full workplace hides both orders', !personPanel(s, other).includes('Shelter here') && !crewList(s, b).includes('Shelter all here'));
  sim.setCover(s, true);
  updatePeople(s, 1, null);
  sim.setCover(s, false);
  updatePeople(s, 1, null);
  ok('stays protected through all clear', st.sheltered(p) && p.at === b.uid && p.battery === battery);
  restartWorker(s, p);
  updatePeople(s, 2.9, null);
  ok('still sheltered during restart', st.sheltered(p) && p.battery === battery);
  updatePeople(s, 0.1, null);
  ok('working after three seconds', p.battery === battery && p.inside === 'work' && p.at === b.uid);
  shelterHere(s, b, [p]);
  sim.triggerManual(s, ['heatwave']);
  sim.setCover(s, true);
  b.hp = 60;
  ok('emergency called', sim.repair(s, b, 1, p.id));
  updatePeople(s, 2, null);
  ok('protected before emergency work', st.sheltered(p));
  updatePeople(s, 1, null);
  ok('exposed on emergency duty', p.inside === 'work' && st.emergencyRepair(b));
}

// Take cover can precede a restart or interrupt its countdown.
for (const coverFirst of [true, false]) {
  const s = fresh();
  const b = sim.build(s, 'extractor', 'lowlands', 0)!;
  sim.advanceClock(s, 60, false);
  const [p, q] = s.people.filter((r) => r.job === b.uid);
  shelterHere(s, b);
  sim.triggerManual(s, ['heatwave']);
  if (coverFirst) sim.setCover(s, true);
  restartWorker(s, p);
  restartWorker(s, q);
  updatePeople(s, 1, null);
  sim.setCover(s, true);
  for (let i = 0; i < 5; i++) updatePeople(s, 1, null);
  const order = coverFirst ? 'before' : 'during';
  ok(`cover ${order} restart holds both workers in place`, [p, q].every((r) => st.sheltered(r) && r.at === b.uid));
  b.hp = 60;
  ok(`emergency after cover ${order} restart`, sim.repair(s, b, 1, p.id));
  updatePeople(s, 2.9, null);
  ok(`full emergency delay with cover ${order} restart`, st.sheltered(p) && p.at === b.uid);
  updatePeople(s, 0.1, null);
  ok(`emergency overrides cover ${order} restart`, p.inside === 'work' && p.at === b.uid);
  ok(`unselected worker stays sheltered with cover ${order} restart`, st.sheltered(q));
}

{
  const s = fresh();
  const b = sim.build(s, 'extractor', 'lowlands', 0)!;
  sim.advanceClock(s, 60, false);
  shelterHere(s, b);
  const p = s.people.find((r) => r.job === b.uid)!;
  const panel = personPanel(s, p);
  ok('local shelter hides charge and service orders', !panel.includes('pcharge:') && !panel.includes('pservice:') && !crewList(s, b).includes('bcharge:'));
  restartWorker(s, p);
  updatePeople(s, 1, null);
  sim.setCover(s, true);
  updatePeople(s, 4, null);
  ok('restart visibly paused', personPanel(s, p).includes('Waiting for all clear'));
  ok('crew cancellation explains why it is paused',
    crewList(s, b).includes('title="Waiting for all clear" aria-label="Waiting for all clear" disabled'));
  sim.setCover(s, false);
  updatePeople(s, 1.9, null);
  ok('remaining restart time preserved', st.sheltered(p));
  updatePeople(s, 0.1, null);
  ok('restart finishes after all clear', p.inside === 'work' && p.at === b.uid);
}

// Only an assignment made during the current order overrides ordinary cover.
{
  const s = fresh();
  const b = s.buildings[0];
  b.hp -= 40;
  sim.repair(s, b);
  const p = s.people.find(q => q.repairReturn)!;
  sim.setCover(s, true);
  sim.advanceClock(s, 20, false);
  ok('later cover pauses ordinary repair', st.sheltered(p) && b.repairing && !b.repairPresent);
  sim.setCover(s, false);
  updatePeople(s, 1, null);
  ok('ordinary crew resumes', p.dest.kind === 'job');
  p.battery = 0.15;
  orderCharge(s, p, true);
  updatePeople(s, 1, null);
  ok('ordinary crew can charge', p.dest.kind === 'charge');
}
{
  const s = fresh();
  const b = s.buildings[0];
  sim.setCover(s, true);
  sim.advanceClock(s, 20, false);
  b.hp -= 40;
  const p = s.people[0];
  sim.repair(s, b, 1, p.id);
  ok('explicit repair exception visible', coverException(s, p) === 'selectedRepair' && shelterCounts(s).selectedCrews === 1);
  sim.advanceClock(s, 2, false);
  ok('sheltered crew is exposed while starting', !st.sheltered(p) && !b.repairPresent);
  sim.setCover(s, false);
  sim.setCover(s, true);
  updatePeople(s, 1, null);
  ok('new cover order supersedes exception', p.dest.kind === 'shelter');
}

// Allies can queue repairs and replace missing crews without cancelling shelter.
{
  const s = fresh();
  const b = sim.build(s, 'warehouse', 'north_ridge', 0)!;
  sim.advanceClock(s, 60, false);
  sim.setCover(s, true);
  sim.advanceClock(s, 40, false);
  b.hp = b.maxHp * 0.3;
  const hp = b.hp;
  bots.decide(s, 1);
  ok('ally queues a sheltered crew without exposing it', b.repairing && b.workers === 2 && s.people.every(st.sheltered));
  sim.advanceClock(s, 10, false);
  ok('ally repair respects cover', b.hp === hp && s.people.every(st.sheltered) && !shelterCounts(s).selectedCrews);
  unassignJob(s, b);
  unassignJob(s, b);
  bots.decide(s, 1, ['people']);
  sim.advanceClock(s, 10, false);
  ok('ally replacement also stays sheltered', b.workers === 1 && s.people.every(st.sheltered));
  sim.setCover(s, false);
  sim.advanceClock(s, 60, false);
  ok('ally repair completes after cover ends', b.hp === b.maxHp && !b.repairing);
}
{
  const s = fresh();
  const b = s.buildings[0];
  sim.setCover(s, true);
  sim.advanceClock(s, 20, false);
  b.hp -= 40;
  sim.repair(s, b, 2, 'player');
  assignJob(s, b, true);
  ok('player count and plus orders can call out sheltered robots', shelterCounts(s).selectedCrews === 3);
}
// 9. Working and sheltered robots are separate counts, shown only on finished buildings
{
  const s = fresh();
  const theme = { buildings: new Proxy({}, { get: () => ({ color: '#fff' }) }) } as any;
  const card = (b: { sector: any; slotIndex: number }) => buildPanel(s, { sector: b.sector, slot: b.slotIndex }, theme);
  const working = (html: string) => html.match(/⛏ Working<\/dt><dd><b>(\d+\/\d+)/)?.[1];
  const shelteredIn = (html: string) => html.match(/🛏 Sheltered<\/dt><dd><b>(\d+\/\d+)/)?.[1];

  const ex = sim.build(s, 'extractor', 'lowlands', 0)!;
  s.instantBuild = false; ex.progress = 0.01;
  sim.advanceClock(s, 1, false);
  const { setLang } = await import('../src/i18n.ts');
  const crewTitle = (en: string, es: string) => {
    ok(en, card(ex).includes(`<b>${en}</b>`));
    setLang('es');
    ok(es, card(ex).includes(`<b>${es}</b>`));
    setLang('en');
  };
  crewTitle('Construction crew', 'Cuadrilla de construcción');
  const site = card(ex);
  ok(`no working or sheltered count under construction`, workingCounts(ex).max === 0 && !working(site) && !shelteredIn(site));
  ok(`the construction crew line stays`, site.includes('class="bc-crew"') && site.includes(`${ex.present} on site`));

  s.instantBuild = true; sim.advanceClock(s, 60, false);
  const busy = workingCounts(ex);
  ok(`working crew is counted as working only (${busy.working}/${busy.max}, ${st.occupants(s, ex)} sheltered)`,
    busy.working === 2 && busy.max === 2 && shelterCounts(s, ex).sheltered === 0);
  ok(`card shows both counts (${working(card(ex))}, ${shelteredIn(card(ex))})`, working(card(ex)) === '2/2' && shelteredIn(card(ex)) === '0/2');

  for (const p of s.people.filter((q) => q.job === ex.uid)) { p.inside = 'shelter'; p.dest = { kind: 'shelter', uid: ex.uid }; }
  syncBuildings(s);
  ok(`the same robots sheltering are counted as sheltered only (${working(card(ex))}, ${shelteredIn(card(ex))})`,
    working(card(ex)) === '0/2' && shelteredIn(card(ex)) === '2/2');

  const store = sim.build(s, 'warehouse', 'lowlands', 1)!;
  sim.advanceClock(s, 60, false);
  ok(`a building without workers shows only the sheltered count`, !working(card(store)) && shelteredIn(card(store)) === '0/2');

  ok('self-running building has a plain note', card(store).includes('Runs on its own') && !card(store).includes('bc-staff'));
  ex.hp = 50;
  crewTitle('Work crew', 'Cuadrilla de trabajo');
  ok('work crew and repair are separate cards', /bc-staff[^]*?<\/section>[^]*?bc-repair/.test(card(ex)));
  ex.repairing = true;
  crewTitle('Repair crew', 'Cuadrilla de reparación');
  ex.present = ex.repairPresent = 4;
  ok(`a repair crew never exceeds the working limit (${working(card(ex))})`, working(card(ex)) === '4/4');
  ex.present += 2;
  ok('regular workers stay separate from the repair crew', working(card(ex)) === '6/6' && card(ex).includes('4 on site'));
}
// 10. A working robot gets no protection from its building, even in the bunker; a sheltering one does
{
  const oneStep = (strike: boolean) => {
    const s = fresh();
    const home = s.buildings.find((b) => b.type === 'main_shelter')!;
    const at = st.plotOf(home);
    const [worker, guest] = s.people;
    for (const p of [worker, guest]) Object.assign(p, { at: home.uid, x: at.x, y: at.y, inside: 'shelter', toughness: 1e-6 }); // any risk above zero breaks it
    worker.inside = 'work'; worker.job = home.uid;
    if (strike) {
      sim.triggerManual(s, ['earthquake']);
      s.manualImpact!.remaining -= IMPACT.pulseIntervalSec - 0.1; // the next step lands a pulse, before anyone moves
    }
    const random = Math.random;
    Math.random = () => 0;
    try { sim.advanceClock(s, 0.2, false); } finally { Math.random = random; }
    return [worker, guest].map((p) => p.injured || !s.people.includes(p));
  };
  const calm = oneStep(false), struck = oneStep(true);
  ok(`strike hits the working robot, not the sheltered one (${struck}; no strike: ${calm})`, struck[0] && !struck[1] && !calm[0] && !calm[1]);
}

// Allied repair selection must leave workplace shelter orders intact.
for (const cover of [false, true]) {
  const s = fresh();
  const b = sim.build(s, 'extractor', 'lowlands', 0)!;
  sim.advanceClock(s, 60, false);
  const crew = s.people.filter((p) => p.job === b.uid);
  shelterHere(s, b);
  const available = s.people.filter((p) => !crew.includes(p));
  s.people = crew;
  sim.setCover(s, cover);
  b.hp = 50;
  const materials = s.resources.materials;
  ok('repair with no eligible crew costs nothing', !sim.repair(s, b, 2) && s.resources.materials === materials);
  bots.decide(s, 1, ['economy']);
  ok(`ally does not buy a repair with only local shelter workers (cover ${cover})`,
    !b.repairing);
  s.people = [...crew, ...available];
  bots.decide(s, 1, ['economy']);
  ok(`ally uses alternate workers (cover ${cover})`, b.repairing && crew.every((p) => !p.repairReturn));
  sim.advanceClock(s, 10, false);
  sim.setCover(s, false);
  sim.advanceClock(s, 100, false);
  ok(`ally repair completes without disturbing shelter (cover ${cover})`,
    b.hp === b.maxHp && !b.repairing && crew.every((p) => p.localShelter && st.sheltered(p) && p.at === b.uid));
}

{
  const s = fresh();
  const b = s.buildings[0];
  sim.advanceClock(s, 10, false);
  const p = s.people.find((r) => r.job === b.uid)!;
  const q = s.people.find((r) => r !== p)!;
  p.battery = q.battery = 0.75;
  setUntilFlat(s, p, true);
  orderCharge(s, p, true);
  orderCharge(s, q, true);
  ok('× cancels charging and restores the previous order',
    cancelRobotOrder(s, p, 100) && p.job === b.uid && !p.chargeOrder && p.untilFlat);
  ok('× cooldown is per robot',
    !cancelRobotOrder(s, p, 599) && cancelRobotOrder(s, q, 100));
  ok('× cancels one order at a time',
    cancelRobotOrder(s, p, 600) && p.job === b.uid && !p.untilFlat);
  shelterHere(s, b, [p]);
  orderSpare(s, p);
  ok('local shelter refuses spare orders and hides the control',
    !p.swapOrder && !personPanel(s, p).includes('pspare:'));
  ok('crew list puts shelter cancellation on ×',
    crewList(s, b).includes('Cancel shelter order') && !crewList(s, b).includes('prestart:'));
  ok('× starts a protected restart and stays disabled until it ends',
    cancelRobotOrder(s, p, 1100) && !cancelRobotOrder(s, p, 1700) && st.sheltered(p));
  updatePeople(s, 3, null);
  ok('× leaves the job after the shelter order ends',
    p.inside === 'work' && cancelRobotOrder(s, p, 4200) && !p.job);
}

{
  const s = fresh();
  const b = s.buildings[0];
  sim.build(s, 'repair_shop', 'center', 0);
  sim.advanceClock(s, 10, false);
  const p = s.people.find((r) => r.job === b.uid)!;
  p.battery = 0.7;
  sendForService(s, p, true);
  orderCharge(s, p, true);
  orderSpare(s, p);
  ok('spare cancellation restores charging before maintenance',
    cancelRobotOrder(s, p, 0) && !p.swapOrder && p.chargeOrder && p.service);
  ok('charge cancellation restores maintenance',
    cancelRobotOrder(s, p, 500) && !p.chargeOrder && p.service);
  ok('maintenance cancellation restores the job',
    cancelRobotOrder(s, p, 1000) && !p.service && p.job === b.uid);
  shelterHere(s, b, [p]);
  b.hp -= 40;
  ok('explicit repair can call a locally sheltered worker', sim.repair(s, b, 1, p.id));
  updatePeople(s, 2.9, null);
  ok('explicit repair keeps protection during the countdown', st.sheltered(p));
  updatePeople(s, 0.1, null);
  ok('leaving a repair crew restores prior shelter when there is room',
    cancelRobotOrder(s, p, 4500) && !p.repairReturn && p.localShelter && st.sheltered(p));
}

for (const selectRobot of [false, true]) {
  const s = fresh();
  const b = sim.build(s, 'extractor', 'lowlands', 0)!;
  sim.advanceClock(s, 60, false);
  const crew = s.people.filter((p) => p.job === b.uid);
  shelterHere(s, b);
  sim.setCover(s, true);
  b.hp = 60;
  s.instantBuild = false;
  const selection = selectRobot ? crew[0].id : 'player';
  const label = selectRobot ? 'individual repair' : 'crew repair';
  ok(`${label} starts during Take cover without a strike`,
    sim.repair(s, b, selectRobot ? 1 : crew.length, selection) && !b.emergency);
  const selected = crew.filter((p) => p.repairReturn);
  updatePeople(s, 2.9, null);
  ok(`${label} keeps selected robots protected for the countdown`,
    selected.length === (selectRobot ? 1 : crew.length) && selected.every(st.sheltered));
  updatePeople(s, 0.1, null);
  sim.advanceClock(s, 1, false);
  ok(`${label} overrides Take cover after three seconds`,
    b.hp > 60 && selected.every((p) => p.inside === 'work') && crew.filter((p) => !selected.includes(p)).every(st.sheltered));
}

{
  const s = fresh();
  const p = s.people[0];
  setUntilFlat(s, p, true);
  orderSpare(s, p);
  setUntilFlat(s, p, false);
  ok('cancelling spare battery leaves an explicitly cleared battery setting off',
    cancelRobotOrder(s, p, 0) && !p.swapOrder && !p.untilFlat);
}

// Crew labels follow the individual robot through travel, work and completion.
{
  const { populationHtml } = await import('../src/ui/panels/population.ts');
  const { t, setLang } = await import('../src/i18n.ts');
  const s = fresh();
  s.instantBuild = false;
  const b = sim.build(s, 'extractor', 'north_ridge', 0)!;
  let p = s.people.find(q => q.job === b.uid)!;
  function labels(en: string, es: string) {
    for (const [lang, label] of [['en', en], ['es', es]] as const) {
      setLang(lang);
      const rows = populationHtml({ s, tab: 'people', filter: 'all' });
      const short = label[0].toUpperCase() + label.slice(1);
      const site = s.buildings.find(q => q.uid === p.job)!;
      const row = rows.split(`#${p.id} · `)[1]?.split('</small>')[0];
      ok(label, personStatus(s, p).includes(label + ' ' + t('b.' + site.type)) &&
        row?.endsWith('<small>' + short));
    }
    setLang('en');
  }
  sim.advanceClock(s, 0.1, false);
  labels('going to build', 'yendo a construir');
  for (let i = 0; i < 60 && p.inside !== 'work'; i++) sim.advanceClock(s, 1, false);
  labels('building', 'construyendo');
  sim.advanceClock(s, 60, false);
  ok('builder resumes production', personStatus(s, p).includes('working at'));
  b.hp = 50;
  sim.repair(s, b, 1, p.id);
  labels('repairing', 'reparando');
  const worker = s.people.find(q => q.job === b.uid && q !== p)!;
  ok('production worker keeps normal label', personStatus(s, worker).includes('working at'));
  sim.advanceClock(s, 30, false);
  ok('repairer resumes production', personStatus(s, p).includes('working at'));
  s.instantBuild = true;
  const other = sim.build(s, 'warehouse', 'lowlands', 0)!;
  sim.advanceClock(s, 60, false);
  s.instantBuild = false;
  other.hp -= 40;
  sim.repair(s, other);
  p = s.people.find(q => q.repairReturn)!;
  sim.advanceClock(s, 0.1, false);
  labels('going to repair', 'yendo a reparar');
}

for (const reinforced of [false, true]) {
  const s = fresh();
  const b = sim.build(s, 'warehouse', 'north_ridge', 0, 0, reinforced)!;
  b.progress = 1;
  const theme = { buildings: { warehouse: { color: '#fff' } } } as any;
  const card = (uid: string | null = null) => buildPanel(s, { sector: b.sector, slot: b.slotIndex }, theme, null, undefined, uid);
  ok('healthy building offers only demolition', !card().includes('bc-repair') && card().includes('data-act="demolish"'));
  b.hp = b.maxHp / 2;
  ok('one repair card with four crew choices', card().includes('bc-repair') && card().match(/data-act="repair:/g)?.length === 4);
  b.repairing = true;
  ok('no second repair while repairing', !card().includes('bc-repair'));
  b.repairing = false;
  ok('confirmation belongs to this building', !card('other').includes('bc-confirm') && card(b.uid).includes('bc-confirm'));
  const confirm = card(b.uid);
  ok('cancel comes first and empty building has no robot warning',
    confirm.includes('cancelDemolish') && confirm.indexOf('cancelDemolish') < confirm.indexOf('confirmDemolish') &&
    !confirm.includes('Robots inside') && confirm.includes('🧱9 Materials'));
  s.people[0].at = b.uid;
  s.people[0].inside = 'shelter';
  b.progress = 0.5;
  ok('unfinished building updates refund and warns about occupants', !card().includes('bc-repair') &&
    card(b.uid).includes('Robots inside') && card(b.uid).includes('🧱5 Materials'));
  const before = s.resources.materials;
  sim.demolish(s, b);
  ok(`refund matches preview (reinforced ${reinforced})`, s.resources.materials === before + 5 && !s.buildings.includes(b));
}
