import { ok } from './setup.ts';

const st = await import('../src/state.ts');
const sim = await import('../src/sim.ts');
const {
  backToWork,
  canCancelCharge,
  chargePlugs,
  chargersAt,
  orderCharge,
  orderSpare,
  rechargeBatteries,
  setUntilFlat,
} = await import('../src/batteries.ts');
const { reservedAt } = await import('../src/cover.ts');
const { releasePerson, repairCandidates, syncBuildings, trimCrew } = await import('../src/crews.ts');
const { kill, strikeRobot } = await import('../src/damage.ts');
const { neededCargo, updateDrones } = await import('../src/drones.ts');
const { sendForService, serviceWorn } = await import('../src/maintenance.ts');
const { updatePeople } = await import('../src/people.ts');
const { pickupHelpers, repairStations, sendPickup } = await import('../src/pickup.ts');
const { buildPanel } = await import('../src/ui/side/build.ts');
const { crewList } = await import('../src/ui/side/crew.ts');
const { personPanel } = await import('../src/ui/side/robot.ts');
const { t } = await import('../src/i18n.ts');
const { defaultTheme } = await import('../src/theme.ts');
const regions = await import('../src/regions.ts');
const save = await import('../src/save.ts');
const { BATTERY, CLOCK, DRONES, FACTORY, REPAIR, WEAR } = await import('../src/config.ts');
const H = CLOCK.hourSec;
const fresh = () => {
  const s = st.createState(1); s.wave.durationSec = 1e9; s.resources.materials = 2000; s.instantBuild = true; // no disasters
  return s;
};
const main = (s: any) => s.buildings.find((b: any) => b.type === 'main_shelter');

// 1. Batteries drain with work; low robots slow down, charge at the nearest free plug and go back to work
{
  const s = fresh();
  const e = sim.build(s, 'extractor', 'center', 0)!;
  sim.advanceClock(s, 6 * H, true);
  const crew = s.people.filter((p) => p.job === e.uid);
  ok(`work drains the battery (${crew.map((p) => p.battery.toFixed(2))})`, crew.every((p) => p.battery < 0.8 && p.battery > 0.6));
  const spares = main(s).spares;
  for (const p of crew) p.battery = BATTERY.lowAt - 0.01;
  syncBuildings(s);
  ok(`a low battery cuts output (${e.output.toFixed(2)} < ${e.present})`, e.present > 0 && e.output < e.present);
  sim.advanceClock(s, 1 * H, true);
  ok(`low robots plug in at the Main Shelter (${crew.map((p) => p.inside)})`, crew.every((p) => p.inside === 'charge' && p.at === main(s).uid));
  ok(`no spare is used for charging (${main(s).spares} of ${spares})`, main(s).spares === spares);
  sim.advanceClock(s, (BATTERY.chargeH + 1) * H, true);
  ok(`charged, they go back to work (${crew.map((p) => p.battery.toFixed(2) + ' ' + p.inside)})`, crew.every((p) => p.battery > 0.8 && p.inside === 'work' && !p.parked));
}
// 1b. Plugs are limited; orders: send to charge (it waits at the station once full), back to work, work until flat
{
  const s = fresh();
  const e = sim.build(s, 'extractor', 'center', 0)!;
  sim.advanceClock(s, 1 * H, true);
  for (const p of s.people) p.battery = BATTERY.lowAt - 0.01;
  sim.advanceClock(s, 0.5 * H, true);
  const plugged = s.people.filter((p) => p.dest.kind === 'charge').length;
  ok(`no more robots charge than the Main Shelter has plugs (${plugged} ≤ ${BATTERY.plugsMain})`, plugged > 0 && plugged <= BATTERY.plugsMain);
  sim.advanceClock(s, (BATTERY.chargeH * 3) * H, true);
  const w = s.people.find((p) => p.job === e.uid)!;
  orderCharge(s, w, true);
  sim.advanceClock(s, (BATTERY.chargeH + 1) * H, true);
  ok(`a robot sent to charge waits at the station once full (${w.battery.toFixed(2)}, parked ${w.parked}, ${w.dest.kind})`, w.battery > 0.9 && w.parked === main(s).uid && w.dest.kind === 'loiter');
  backToWork(s, w);
  sim.advanceClock(s, 1 * H, true);
  ok(`back to work sends it back to its job (${w.inside})`, w.inside === 'work' && !w.parked);
  setUntilFlat(s, w, true);
  w.battery = BATTERY.lowAt - 0.01;
  sim.advanceClock(s, 1 * H, true);
  ok(`told to work until flat, it keeps working below 20% (${w.inside}, ${w.battery.toFixed(2)})`, w.inside === 'work');
  w.battery = 0.001;
  sim.advanceClock(s, 0.5 * H, true);
  ok(`...until its battery runs out (${st.flat(w) || s.people.some((q) => q.rescue === w.id) || w.battery > 0.9})`, !w.untilFlat || st.flat(w));
}
// 2. A flat robot stays where it stopped until another robot brings it a spare
{
  const s = fresh();
  const e = sim.build(s, 'extractor', 'center', 0)!;
  sim.advanceClock(s, 1 * H, true);
  const dead = s.people.find((p) => p.job === e.uid)!;
  main(s).spares = 0; // no spare anywhere yet: nobody can help
  dead.battery = 0.0001;
  sim.advanceClock(s, 0.5 * H, true);
  const at = { x: dead.x, y: dead.y };
  ok(`the robot is flat and stops working (${dead.battery}, present ${e.present})`, st.flat(dead) && dead.inside === null);
  sim.advanceClock(s, 2 * H, true);
  ok(`with no spare it stays put (${dead.x === at.x && dead.y === at.y})`, st.flat(dead) && dead.x === at.x && dead.y === at.y);
  main(s).spares = 1;
  sim.advanceClock(s, 0.2 * H, true);
  const helper = s.people.find((p) => p.rescue === dead.id);
  ok(`a helper is sent (${helper ? '#' + helper.id : 'none'})`, !!helper);
  sim.advanceClock(s, 2 * H, true);
  ok(`the spare is swapped in (battery ${dead.battery.toFixed(2)}, helper done ${helper?.rescue === null})`, dead.battery > 0.9 && helper?.rescue === null && helper?.carrying === null);
  ok(`the empty battery recharges at the Main Shelter (${main(s).spares} spares, ${main(s).charging.length} charging)`, main(s).spares === 0 && main(s).charging.length === 1);
}
// 3. Each Charging Bay adds a spare, plugs and 4 places
{
  const s = fresh();
  const total = () => st.batteryStock(s).cap;
  ok(`the shelter starts with ${BATTERY.spareMain} spares (${total()})`, total() === BATTERY.spareMain);
  const bay = sim.build(s, 'charging_bay', 'center', 0)!;
  sim.build(s, 'charging_bay', 'center', 2);
  sim.advanceClock(s, 60, true); // the build crew walks over, then it is built at once
  ok(`two bays add two spares (${total()})`, total() === BATTERY.spareMain + 2 * BATTERY.sparePerBay);
  const p = s.people[0];
  const { x, y } = st.plotOf(bay);
  p.x = x; p.y = y; p.battery = BATTERY.lowAt - 0.05;
  updatePeople(s, 0.01, null);
  ok("automatic Charging Bay trip can be cancelled", p.dest.uid === bay.uid && canCancelCharge(p));
  orderCharge(s, p, false);
  ok("cancelling frees the bay plug", p.untilFlat && !chargersAt(s, bay.uid));
  ok(`a bay has 4 places (${st.places(s, bay)})`, st.places(s, bay) === 4);
  ok(`a bay has ${BATTERY.plugsPerBay} charging plugs (${chargePlugs(bay)})`, chargePlugs(bay) === BATTERY.plugsPerBay);
}
// 3b. A Charging Bay charges robots faster than the Main Shelter; robots still pick the nearest plug, and spares recharge at one speed
{
  const s = fresh();
  const bay = sim.build(s, 'charging_bay', 'center', 0)!;
  sim.advanceClock(s, 60, true);
  const [a, b, c, d] = s.people;
  for (const [p, at] of [[a, main(s)], [b, bay]] as const) { p.inside = 'charge'; p.at = at.uid; p.battery = 0; }
  for (const x of [main(s), bay]) { x.spares = 0; x.charging = [BATTERY.rechargeH]; }
  rechargeBatteries(s, 2.49 * H, 1);
  ok(`nearly full at the bay after 2.49 h (${b.battery.toFixed(3)})`, b.battery > 0.99 && b.battery < 1);
  a.battery = b.battery = 0;
  ok('the robot panel says full in 3.0 h at the shelter, 2.5 h at the bay', personPanel(s, a).includes('full in 3.0 h') && personPanel(s, b).includes('full in 2.5 h'));
  rechargeBatteries(s, 2.501 * H, 1);
  ok(`full at the bay after 2.5 h, not yet at the shelter (${b.battery}, ${a.battery.toFixed(2)})`, b.battery === 1 && Math.abs(a.battery - 2.5 / 3) < 0.01);
  rechargeBatteries(s, 0.5 * H, 1);
  ok(`full at the shelter after 3 h (${a.battery})`, a.battery === 1);
  rechargeBatteries(s, 0.5 * H, 1); // 5.99 h so far
  ok('spares are not ready before 6 h, at the bay or the shelter', main(s).spares === 0 && bay.spares === 0);
  rechargeBatteries(s, 0.02 * H, 1);
  ok('...and both are ready after 6 h', main(s).spares === 1 && bay.spares === 1);
  for (const [p, x] of [[c, main(s)], [d, bay]] as const) {
    const pl = st.plotOf(x);
    p.x = pl.x; p.y = pl.y; p.battery = BATTERY.lowAt - 0.01;
    sim.advanceClock(s, 1, true);
    ok(`a low robot next to the ${x.type} charges there (${p.dest.kind})`, p.dest.kind === 'charge' && p.dest.uid === x.uid);
  }
}
// 4. Wear: no breakdowns while young, then ever more likely; the Repair Facility fixes them and resets wear
{
  let young = 0, old = 0;
  for (let k = 0; k < 4; k++) {
    const a = fresh(); sim.build(a, 'extractor', 'center', 0);
    for (const p of a.people) p.battery = 1;
    sim.advanceClock(a, 20 * H, true); young += a.metrics.breakdowns;
    const b = fresh(); sim.build(b, 'extractor', 'center', 0);
    for (const p of b.people) p.wear = WEAR.safeH + 100;
    sim.advanceClock(b, 20 * H, true); old += b.metrics.breakdowns;
  }
  ok(`no breakdowns before ${WEAR.safeH} h of work (${young}), many after (${old})`, young === 0 && old > 2);
  const s = fresh();
  const shop = sim.build(s, 'repair_shop', 'center', 0)!;
  sim.advanceClock(s, 20, true);
  const p = s.people.find((q) => !q.job)!;
  p.wear = 200; p.injured = true;
  sendPickup(s, p, pickupHelpers(s, p).closest);
  sim.advanceClock(s, 30, true);
  ok(`the damaged robot is carried into the Repair Facility (${p.inside}), which needs no staff (${shop.present})`, p.inside === 'repair' && shop.present === 0);
  sim.advanceClock(s, 90, true);
  ok(`repaired, with wear reset (${p.injured}, ${p.wear})`, !p.injured && p.wear === 0);
}
// 5. Cargo drones bring what is most needed
{
  const s = fresh();
  const pad = sim.build(s, 'drone_pad', 'lowlands', 0)!;
  pad.progress = 1;
  trimCrew(s, pad); syncBuildings(s);
  ok(`the drone pad is unique`, !sim.canBuild(s, 'drone_pad'));
  s.resources.materials = 10;
  ok(`low on materials → materials (${neededCargo(s)})`, neededCargo(s) === 'materials');
  s.resources.materials = st.materialCap(s);
  main(s).spares = 0; main(s).charging = [5, 5]; s.people[0].battery = 0;
  ok(`no charged spare and a flat robot → batteries (${neededCargo(s)})`, neededCargo(s) === 'batteries');
  main(s).charging = []; main(s).spares = 3; s.people[0].battery = 1;
  const ex = sim.build(s, 'extractor', 'center', 0)!; ex.progress = 1; ex.hp = ex.maxHp * 0.3;
  s.resources.materials = st.materialCap(s);
  ok(`damaged buildings → repairs (${neededCargo(s)})`, neededCargo(s) === 'repairs');
  ex.hp = ex.maxHp;
  s.resources.materials = 10;
  sim.advanceClock(s, (DRONES.firstH[1] + DRONES.intervalH[1] + 1) * H, true);
  ok(`drones land at a self-running pad (${s.drones.deliveries} deliveries, staff ${pad.present}, last ${s.drones.last})`, s.drones.deliveries >= 1 && pad.present === 0 && s.resources.materials > 10);
}

// A flood misses Center but blocks both east and west exits.
{
  const s = fresh();
  const pad = sim.build(s, 'drone_pad', 'center', 0)!;
  pad.progress = 1;
  s.drones.nextAt = s.time;
  sim.triggerManual(s, ['flood']);
  ok('even an unaffected pad waits', !s.drones.unloading && !st.dronePose(s));
  s.manualImpact = null;
  updateDrones(s, true);
  s.time += DRONES.approachSec / 2;
  ok('held drone flies in after clearance', st.dronePose(s)!.alt > 0);
  s.time += DRONES.approachSec / 2;
  updateDrones(s, true);
  s.time += DRONES.unloadSec - 1;
  sim.triggerManual(s, ['flood']);
  updateDrones(s, false);
  ok('interruption loses exactly one crate', !pad.cargo.length && !s.drones.deliveries &&
    s.log.filter(e => e.msg === t('cargo.lost')).length === 1);
  for (let i = 1; i < DRONES.approachSec; i++) {
    s.time++;
    const pose = st.dronePose(s)!;
    ok('drone climbs clear of flood', pose.alt > 0 && !st.struckSectors(['flood']).has(st.sectorAt(pose.x, pose.y)));
  }
}

// A strike after unloading diverts the departing drone without taking back the crate.
{
  const s = fresh();
  const pad = sim.build(s, 'drone_pad', 'center', 0)!;
  pad.progress = 1;
  s.drones.nextAt = s.time;
  updateDrones(s, true);
  s.time += DRONES.unloadSec;
  updateDrones(s, true);
  s.time++;
  const before = st.dronePose(s)!;
  sim.triggerManual(s, ['flood']);
  const after = st.dronePose(s)!;
  ok('diversion starts in place and preserves the completed delivery', before.x === after.x &&
    before.y === after.y && before.alt === after.alt && pad.cargo.length === 1 && s.drones.deliveries === 1);
  s.time++;
  ok('outbound drone turns north away from flooded wings', st.dronePose(s)!.y < before.y);
}

// 5b. Landings queue crates at an unstaffed pad, pause at three, then resume after a crate is removed.
{
  const s = fresh();
  const pad = sim.build(s, 'drone_pad', 'center', 0)!;
  pad.progress = 1;
  trimCrew(s, pad); syncBuildings(s);
  s.resources.materials = 10;
  s.drones.nextAt = s.time;
  updateDrones(s, true);
  s.time += DRONES.unloadSec - 1;
  updateDrones(s, true);
  ok('no crate before unload finishes', !pad.cargo.length && !s.drones.deliveries && st.dronePose(s)?.alt === 0);
  s.time++;
  updateDrones(s, true);
  ok(`an unstaffed pad receives a crate without changing stock (${pad.present} present, ${pad.cargo})`, pad.present === 0 && pad.cargo.length === 1 && s.resources.materials === 10);
  pad.cargo = ['materials', 'batteries', 'repairs'];
  s.drones.nextAt = null;
  updateDrones(s, true);
  ok(`a full pad does not start a new landing schedule (${s.drones.nextAt})`, s.drones.nextAt === null);
  s.drones.nextAt = s.time;
  const n = s.drones.deliveries;
  updateDrones(s, true);
  ok(`a full pad stops drone landings (${pad.cargo.length} crates)`, s.drones.deliveries === n && pad.cargo.length === DRONES.maxCrates);
  pad.cargo.shift();
  updateDrones(s, true);
  s.time += DRONES.approachSec;
  updateDrones(s, true);
  s.time += DRONES.unloadSec;
  updateDrones(s, true);
  ok(`delivery schedule resumes when a crate is cleared (${pad.cargo.length} crates)`, s.drones.deliveries === n + 1 && pad.cargo.length === DRONES.maxCrates);
}

// 5c. An idle robot carries one crate to the shelter before its contents enter stock.
{
  const s = fresh();
  const pad = sim.build(s, 'drone_pad', 'center', 0)!;
  pad.progress = 1;
  trimCrew(s, pad); syncBuildings(s);
  const shelter = main(s);
  s.resources.materials = 10;
  pad.cargo = ['materials'];
  // Free the shelter crew so it acts as an available carrier.
  const carrier = s.people.find((p: any) => p.job === shelter.uid)!;
  carrier.job = null; carrier.at = null; carrier.inside = null; carrier.battery = 1;
  for (let i = 0; i < 2000 && (pad.cargo.length || s.people.some((p: any) => p.cargo)); i++) updatePeople(s, 0.5, null);
  ok(`cargo enters stock only after a robot reaches the shelter (${pad.cargo.length} waiting, ${s.people.filter((p: any) => p.cargo).length} carrying, ${s.resources.materials})`, pad.cargo.length === 0 && s.people.every((p: any) => p.cargo === null) && s.resources.materials > 10);
  ok(`the log records the shelter delivery`, s.log.some((e: any) => e.msg.includes('cargo.reachedShelter') || e.msg.includes('delivered a cargo crate')));
}

// 5d. Destroyed-pad cargo is lost; saves from before cargo fields were added still load.
{
  const s = fresh();
  const pad = sim.build(s, 'drone_pad', 'center', 0)!;
  pad.progress = 1;
  trimCrew(s, pad); syncBuildings(s);
  pad.cargo = ['materials', 'repairs'];
  pad.hp = 0;
  s.manualImpact = { events: ['earthquake'], remaining: 2.5, total: 2.5 };
  sim.advanceClock(s, 2.5, true);
  ok(`destroying the pad loses its stored crates`, !s.buildings.some((b: any) => b.uid === pad.uid));
  const oldState = fresh();
  const oldPad = sim.build(oldState, 'drone_pad', 'center', 0)!;
  oldPad.progress = 1;
  oldPad.workers = 1; oldPad.present = 1;
  oldState.people[0].job = oldPad.uid;
  oldState.people[0].at = oldPad.uid; oldState.people[0].inside = 'work';
  const old = save.toSaveFile(oldState) as any;
  old.version = 6;
  for (const b of old.state.buildings) delete b.cargo;
  for (const p of old.state.people) delete p.cargo;
  const loaded = save.fromSaveFile(old);
  ok(`a v6 save loads with empty cargo fields and releases the old pad controller`, loaded.buildings.every((b: any) => Array.isArray(b.cargo)) && loaded.people.every((p: any) => p.cargo === null) && loaded.people.every((p: any) => p.job !== loaded.buildings.find((b: any) => b.type === 'drone_pad')?.uid));
}
// 6. The Robot Factory builds robots, for materials, while there are free places; robots never leave
{
  const s = fresh();
  const f = sim.build(s, 'robot_factory', 'center', 0)!;
  sim.advanceClock(s, 30, true);
  const n0 = s.people.length, m0 = s.resources.materials;
  ok(`the factory is staffed (${f.present}) and started a robot (${f.make.toFixed(2)})`, f.present > 0 && f.make >= 0 && m0 <= 2000 - FACTORY.cost);
  const homePlot = st.PLOTS.find((p: any) => !p.region && !st.buildingAtPlot(s, p.sector, p.slotIndex))!;
  ok('a second factory in the starting land is refused',
    !sim.canBuild(s, 'robot_factory', false, homePlot) && !sim.build(s, 'robot_factory', homePlot.sector, homePlot.slotIndex));
  const region = regions.generateRegion(91, 2, 0, 1);
  s.regions.push(region);
  st.applyRegions(s);
  (globalThis as any).matchMedia ??= () => ({ matches: false });
  const panel = buildPanel(s, { sector: homePlot.sector, slot: homePlot.slotIndex }, defaultTheme());
  ok('the Build tab explains the limit and lists zones with room',
    panel.includes('This zone already has a Robot Factory.') && panel.includes(sim.regionName(region)));
  const regionPlot = st.PLOTS.find((p: any) => p.region === region.id && !st.buildingAtPlot(s, p.sector, p.slotIndex))!;
  const second = sim.build(s, 'robot_factory', regionPlot.sector, regionPlot.slotIndex)!;
  ok('a factory can be built in a claimed region without one', !!second && st.plotOf(second).region === region.id);
  sim.advanceClock(s, (FACTORY.robotH + 2) * H, true);
  ok(`a new robot after ~${FACTORY.robotH} h (${n0} → ${s.people.length})`, s.people.length > n0);
  f.make = second.make = -1;
  while (s.people.length < st.totalPlaces(s)) st.addPerson(s);
  const full = s.people.length;
  sim.advanceClock(s, 30, true);
  ok(`two factories never build past the city's places (${s.people.length} ≤ ${st.totalPlaces(s)})`,
    s.people.length === full && f.make < 0 && second.make < 0);
  const idle = fresh();
  sim.advanceClock(idle, 40 * H, true);
  ok(`idle robots never leave (${idle.people.length})`, idle.people.length === 6);
}
// 7. Leave job: just this robot stops working there
{
  const s = fresh();
  const ex = sim.build(s, 'extractor', 'lowlands', 0)!;
  sim.advanceClock(s, 30, false);
  const [a, b] = s.people.filter((q) => q.job === ex.uid);
  const visitor = s.people.find((q) => q.job !== ex.uid)!;
  visitor.at = ex.uid;
  const rows = crewList(s, ex);
  ok(`crew rows have separate select and release buttons, visitors only select`,
    rows.includes(`data-act="person:${a.id}"`) && rows.includes(`data-act="pcancel:${a.id}"`) &&
    rows.includes(`data-act="person:${visitor.id}"`) && !rows.includes(`data-act="pcancel:${visitor.id}"`) &&
    !/<button\b[^>]*>(?:(?!<\/button>)[\s\S])*<button\b/.test(rows));
  releasePerson(s, a);
  ok(`one leaves (${a.job}), the other stays (${b.job === ex.uid}), crew count ${ex.workers}`, a.job === null && b.job === ex.uid && ex.workers === 1);
  ok(`released robot no longer has a release button`, !crewList(s, ex).includes(`data-act="pcancel:${a.id}"`));
}
// 8. Maintenance: a worn robot sent for maintenance goes to the Repair Facility, comes back with wear reset and resumes work
{
  const s = fresh();
  const p = s.people[0];
  ok(`no maintenance without a Repair Facility`, !sendForService(s, p, true) && !p.service);
  const shop = sim.build(s, 'repair_shop', 'center', 0)!;
  const ex = sim.build(s, 'extractor', 'center', 2)!;
  sim.advanceClock(s, 30, true);
  const w = s.people.find((q) => q.job === ex.uid)!;
  w.wear = WEAR.safeH + 20;
  ok(`the order is accepted`, sendForService(s, w, true));
  let entered = false;
  for (let k = 0; k < 60 && !entered; k++) { sim.advanceClock(s, 0.5, true); entered = w.inside === 'repair'; }
  ok(`it goes into the Repair Facility, keeping its job (staffed ${shop.present})`, entered && w.job === ex.uid);
  sim.advanceClock(s, 60, true);
  ok(`wear reset, order done, back at work (${w.wear}, ${w.service}, ${w.inside})`, w.wear < 3 && !w.service && w.inside === "work");
  for (const q of s.people) q.wear = WEAR.safeH + 5;
  const sent = serviceWorn(s);
  ok(`"send worn robots" fills the free stations only (${sent} ≤ ${repairStations(shop)})`, sent > 0 && sent <= repairStations(shop));
}
// 9. Damaged robots come first: a robot damaged while every station is held for maintenance bumps one of them
{
  const s = fresh();
  const shop = sim.build(s, 'repair_shop', 'center', 0)!;
  sim.advanceClock(s, 30, true);
  for (const q of s.people) q.wear = WEAR.safeH + 5;
  serviceWorn(s);
  sim.advanceClock(s, 0.5, true);
  const victim = s.people.find((q) => !q.service)!;
  victim.injured = true; victim.injuredFor = 0;
  victim.dest = { kind: 'queue', uid: shop.uid }; // a helper set it down there
  sim.advanceClock(s, 0.1, true); // a robot in maintenance gives its station up
  const held = reservedAt(s, shop.uid, 'repair');
  ok(`the damaged robot gets a station (${victim.dest.kind}), stations still ${held} ≤ ${repairStations(shop)}`,
    victim.dest.kind === 'repair' && held <= repairStations(shop));
  ok(`a robot in maintenance is never sent on a rescue`, s.people.every((q) => !(q.service && q.rescue !== null)));
}
// 10. Damage builds up pulse by pulse in a strike, breaks a robot at 100%, and goes down evenly in the Repair Facility
{
  const s = fresh();
  s.wave.number = 4;
  const bar = (p: any) => {
    const m = personPanel(s, p).match(/<div class="meter">.*?<span>(.*?)<\/span><b class="(.*?)">(\d+)%<\/b>.*?width:(\d+)%;background:(.*?)"/s);
    return { label: m?.[1], cls: m?.[2], pct: Number(m?.[3]), width: Number(m?.[4]), color: m?.[5] };
  };
  const [p, safe] = s.people;
  const main_ = main(s);
  const none = bar(p);
  ok(`no damage: an empty bar called ${t('ps.damage')} (${none.label}, ${none.pct}%)`, none.label === `✚ ${t('ps.damage')}` && none.pct === 0 && none.width === 0);
  for (const q of s.people) q.toughness = 1e9; // only p can get hurt
  p.toughness = 3; // a tough one, so that it takes several pulses
  safe.inside = 'shelter'; safe.at = main_.uid; safe.dest = { kind: 'shelter', uid: main_.uid }; safe.toughness = 1e-6;
  sim.setCover(s, true);
  sim.triggerManual(s, ['meteor_shower']);
  const seen: number[] = [];
  for (let i = 0; i < 200 && s.manualImpact && !p.injured; i++) {
    p.x = 300; p.y = 500; p.inside = null; p.at = null; p.enterT = 0; // walking in the perimeter
    sim.advanceClock(s, 0.5, false);
    if (seen.at(-1) !== p.damage) seen.push(p.damage);
  }
  ok(`damage rises step by step in the storm (${seen.slice(0, 5).map((d) => d.toFixed(2)).join(', ')}…)`,
    seen.length >= 4 && seen.every((d, i) => i === 0 || d > seen[i - 1]) && seen[1] < 0.5);
  ok(`a robot in the Main Shelter takes none (${safe.damage})`, safe.damage === 0);
}
{
  const s = fresh();
  const p = s.people[0];
  p.toughness = 1;
  strikeRobot(s, p, 0.3, 'open', 0, null);
  const part = p.damage;
  ok(`below 100% it can still work (${part.toFixed(2)})`, part > 0.3 && part < 0.4 && !p.injured && st.canWork(p));
  const html = personPanel(s, p);
  ok('the bar is red and shows the percentage', html.includes('>36%</b>') && html.includes('width:36%;background:var(--bad)') && !html.includes(t('ps.injured')));
  p.damage = 0.999;
  ok('it never reads 100% while the robot can work', personPanel(s, p).includes('>99%</b>'));
  strikeRobot(s, p, 0.3, 'open', 0, null);
  ok('at 100% it is damaged and cannot work', p.damage === 1 && p.injured && !st.canWork(p) && personPanel(s, p).includes('>100%</b>') && personPanel(s, p).includes(t('ps.injured')));

  const shop = sim.build(s, 'repair_shop', 'center', 0)!;
  sim.advanceClock(s, 20, true);
  const repair = (sec: number) => {
    const at = st.plotOf(shop);
    p.x = at.x; p.y = at.y;
    if (p.injured) p.dest = { kind: 'queue', uid: shop.uid };
    for (let i = 0; i < 100 && p.inside !== 'repair'; i++) updatePeople(s, 0.1, null);
    const d: number[] = [p.damage];
    for (let i = 0; i < sec * 2 + 4 && p.damage > 0; i++) { updatePeople(s, 0.5, null); d.push(p.damage); }
    return d;
  };
  const fixed = repair(REPAIR.fixSec);
  const mid = fixed[Math.round((fixed.length - 1) / 2)] / fixed[0];
  ok(`repair brings it down evenly (half way ${mid.toFixed(2)}, ${fixed.length} steps)`,
    fixed.length > 40 && fixed.every((d, i) => i === 0 || d < fixed[i - 1]) && Math.abs(mid - 0.5) < 0.05 && !p.injured && p.damage === 0);

  p.damage = 0.6; p.wear = 10;
  sendForService(s, p, true);
  const served = repair(REPAIR.serviceSec);
  ok(`maintenance repairs partial damage too (${served.length} steps)`, served.length > 30 && served.every((d, i) => i === 0 || d < served[i - 1]) && p.damage === 0 && p.wear < 1 && !p.service);

  const old = JSON.parse(JSON.stringify(save.toSaveFile(s)));
  old.state.people[1].injured = true;
  for (const q of old.state.people) { delete q.damage; delete q.toughness; }
  const back = save.fromSaveFile(old).people;
  ok('older saves get damage from the damaged state', back[0].damage === 0 && back[1].damage === 1 && back.every((q) => q.toughness > 0));
}
{
  // Building damage up must break robots as often as rolling each pulse's risk did
  const s = fresh();
  const p = s.people[0];
  const N = 20000, risk = 0.04, pulses = 15;
  let broke = 0;
  for (let i = 0; i < N; i++) {
    p.damage = 0; p.toughness = st.rollToughness(); p.injured = false;
    for (let k = 0; k < pulses && !p.injured; k++) strikeRobot(s, p, risk, 'open', 0, null);
    if (p.injured) broke++;
  }
  const want = 1 - (1 - risk) ** pulses;
  ok(`same odds as a roll per pulse (${(broke / N).toFixed(3)} vs ${want.toFixed(3)})`, Math.abs(broke / N - want) < 0.02);
}

// Automatic and ordered trips can be cancelled before and after plugging in.
for (const ordered of [false, true]) {
  const s = fresh();
  const e = sim.build(s, 'extractor', 'center', 0)!;
  sim.advanceClock(s, H, true);
  const crew = s.people.filter((p) => p.job === e.uid);
  const p = crew[0];
  const { t } = await import('../src/i18n.ts');
  const cancelShown = () => {
    const html = personPanel(s, p);
    return html.includes(t('ps.chargeCancel')) && !html.includes('data-act="pflat:');
  };
  for (const worker of crew) {
    worker.battery = ordered ? 0.6 : BATTERY.lowAt - 0.02;
    if (ordered) orderCharge(s, worker, true);
  }
  updatePeople(s, 0.01, null);
  ok('cancel replaces charging controls on the way', !p.inside && cancelShown());
  ok('charging crew has no redundant orders', !/data-act="b(charge|flat):/.test(crewList(s, e)));
  orderCharge(s, p, false);
  updatePeople(s, 0.01, null);
  ok('cancel turns the robot around and restores work controls', p.dest.kind === 'job' && p.untilFlat === !ordered && personPanel(s, p).includes('data-act="pflat:'));
  if (ordered) orderCharge(s, p, true);
  else setUntilFlat(s, p, false);
  sim.advanceClock(s, H, true);
  ok('cancel available while plugged in', p.inside === 'charge' && cancelShown());
  orderCharge(s, p, false);
  ok('cancel releases the plug immediately', !p.inside && !canCancelCharge(p) && !p.untilFlat);
  sim.advanceClock(s, H, true);
  ok('returns to work after unplugging', p.inside === 'work');
}

// Ordered swaps use the nearest stock and preserve the old battery's charge.
{
  const s = fresh();
  const bay = sim.build(s, 'charging_bay', 'center', 0)!;
  sim.advanceClock(s, 60, true);
  const p = s.people[0];
  const pl = st.plotOf(bay);
  p.x = pl.x; p.y = pl.y; p.battery = 0.5;
  orderSpare(s, p);
  for (let i = 0; i < 300 && p.swapOrder; i++) updatePeople(s, 0.1, null);
  ok('self swap at nearest bay', p.battery > 0.99 && bay.spares === 0 && bay.charging.length === 1);
  ok('half-full spare needs about half the recharge time', Math.abs(bay.charging[0] - BATTERY.rechargeH / 2) < 0.1);
}
{
  const s = fresh();
  const p = s.people[0];
  p.injured = true; p.battery = 0.5;
  main(s).spares = 0;
  const html = personPanel(s, p);
  ok('damaged robot sees unavailable spare reason', html.includes(t('ps.noSpare')) && html.includes('data-act="pspare:' + p.id + '" disabled'));
  main(s).spares = 1;
  orderSpare(s, p);
  for (let i = 0; i < 600 && p.swapOrder; i++) updatePeople(s, 0.1, null);
  ok('helper carries the old battery before recharge', p.battery === 1 && s.people.some(q => q.returning?.charge === 0.5) && !main(s).charging.length);
  for (let i = 0; i < 600 && !main(s).charging.length; i++) updatePeople(s, 0.1, null);
  ok('returned battery starts proportional recharge', main(s).charging[0] === BATTERY.rechargeH / 2);
}

{
  const s = fresh();
  const target = s.people[0];
  target.battery = 0;
  orderSpare(s, target);
  ok('pending swap is visible', personPanel(s, target).includes(t('ps.swapOrdered')));
  const total = () => {
    const stock = st.batteryStock(s);
    return stock.charged + stock.charging + s.people.filter(q => q.carrying || q.returning).length;
  };
  const initial = total();
  for (let i = 0; i < 600 && !s.people.some(q => q.returning); i++) updatePeople(s, 0.1, null);
  const helper = s.people.find(q => q.returning)!;
  const { pStatus } = await import('../src/ui/helpers.ts');
  ok('return trip still counts as rescuing', pStatus(helper) === 'rescuing' && total() === initial);
  ok('returning helpers cannot join a repair crew', !repairCandidates(s, main(s)).includes(helper));
  s.shelter.minSurvivors = s.people.length;
  kill(s, helper, null);
  ok('protected survivor keeps the battery', s.people.includes(helper) && !!helper.returning && total() === initial && !main(s).charging.length);
  s.shelter.minSurvivors = 1;
  kill(s, helper, null);
  ok('destroyed helper returns battery to recharge without losing stock', !s.people.includes(helper) && total() === initial && main(s).charging[0] === BATTERY.rechargeH);
}
