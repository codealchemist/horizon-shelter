// Truck depots: one per zone, building trucks, answering damaged robots' signals, strikes on the way, saves and bots.
import { ok } from './setup.ts';

const st = await import('../src/state.ts');
const sim = await import('../src/sim.ts');
const { insideAt } = await import('../src/cover.ts');
const { injure } = await import('../src/damage.ts');
const { needPickup, repairQueue, sendPickup } = await import('../src/pickup.ts');
const trucks = await import('../src/trucks.ts');
const bots = await import('../src/bots.ts');
const { buildPanel } = await import('../src/ui/side/build.ts');
const { pickupPanel } = await import('../src/ui/side/pickup.ts');
const { personStatus } = await import('../src/ui/side/robot.ts');
const save = await import('../src/save.ts');
const regions = await import('../src/regions.ts');
const { t } = await import('../src/i18n.ts');
const { BUILDINGS, CLOCK, TRUCKS } = await import('../src/config.ts');
type State = ReturnType<typeof st.createState>;
type Person = State['people'][number];
const theme = { buildings: new Proxy({}, { get: () => ({ color: '#fff' }) }) } as any;

/** A calm game with full power, a Repair Facility (unless told not to) and a finished depot with `n` trucks. */
function fresh(n = 1, withShop = true) {
  const s = st.createState(1);
  s.wave.durationSec = 1e9; s.resources.materials = 2000; s.resources.baseEnergy = 100; s.instantBuild = true;
  s.defects.periodEnd = 1e12;
  const shop = withShop ? sim.build(s, 'repair_shop', 'center', 0)! : null;
  const depot = sim.build(s, 'truck_depot', 'center', 2)!;
  sim.advanceClock(s, 30, false);
  for (const p of s.people) { p.job = null; p.battery = 1; }
  depot.make = -1;
  for (let i = 0; i < n; i++) { depot.make = 1; s.resources.materials = 0; trucks.updateDepots(s, 0.1, 1); }
  return { s, shop: shop!, depot };
}
function run(s: State, sec: number, each: () => void = () => {}) {
  for (let i = 0; i < sec * 5; i++) { sim.advanceClock(s, 0.2, false); each(); }
}
function damage(s: State, p: Person, at: { x: number; y: number }) {
  p.x = at.x; p.y = at.y;
  for (let i = 0; i < 100 && !p.injured; i++) injure(s, p, 'building', 0, null);
  p.bleedChecked = true;
}
const panel = (s: State) => buildPanel(s, { sector: 'center', slot: 2 }, theme);
const WEST = { x: 150, y: 500 };  // Perimeter
const SOUTH = { x: 750, y: 900 }; // Lowlands

// 1. The building: values, no places, one per zone
{
  const { s, depot } = fresh(0);
  const d = BUILDINGS.truck_depot;
  ok('cost 90, −6 energy, 22 s, 100 HP, no workers', d.cost === 90 && d.energy === -6 && d.buildTime === 22 && d.maxHp === 100 && d.maxWorkers === 0);
  ok('it has no shelter places', st.places(s, depot) === 0 && st.protection(depot) === 0);
  const home = st.PLOTS.find((p) => !p.region && !st.buildingAtPlot(s, p.sector, p.slotIndex))!;
  const region = regions.generateRegion(91, 2, 0, 1);
  s.regions.push(region); st.applyRegions(s);
  s.resources.materials = 2000;
  ok('a second one in the starting land is refused, and the Build tab says why', !sim.build(s, 'truck_depot', home.sector, home.slotIndex)
    && buildPanel(s, { sector: home.sector, slot: home.slotIndex }, theme).includes(t('zone.full').replace('{b}', t('b.truck_depot'))));
  const there = st.PLOTS.find((p) => p.region === region.id && !p.tags.includes('acid'))!;
  ok('a claimed region can have its own', !!sim.build(s, 'truck_depot', there.sector, there.slotIndex));
}
// 2. Building trucks: paid at the start, 8 h each, one at a time, up to two
{
  const { s, depot } = fresh(0);
  s.resources.materials = TRUCKS.cost - 1;
  run(s, 2);
  ok('it waits for Materials, and says so', depot.make < 0 && panel(s).includes(t('truck.needs').replace('{n}', '50')));
  s.resources.materials = TRUCKS.cost * 1.5;
  const crewless = depot.workers === 0;
  run(s, 1);
  ok(`the truck is paid when it starts (${s.resources.materials})`, crewless && depot.make > 0 && s.resources.materials === TRUCKS.cost * 0.5);
  ok('the panel shows the one in progress', panel(s).includes('0/2') && panel(s).includes(t('truck.next')));
  s.resources.materials = 150; // under the storage cap
  run(s, TRUCKS.buildH * CLOCK.hourSec - 3);
  const before = s.trucks.length;
  run(s, 4);
  ok(`the first is ready after ${TRUCKS.buildH} h (${before} → ${s.trucks.length}), and the second starts`, before === 0 && s.trucks.length === 1 && depot.make >= 0);
  run(s, TRUCKS.buildH * CLOCK.hourSec * 2.2);
  ok(`never more than two (${s.trucks.length}), and no more Materials spent`, s.trucks.length === 2 && depot.make < 0 && s.resources.materials === 150 - TRUCKS.cost);
  ok('both are ready at the depot, in their own lanes', s.trucks.every((tr) => trucks.isParked(s, tr)) && s.trucks[0].x !== s.trucks[1].x
    && panel(s).split(t('truck.parked')).length === 3);
}
// 3. The trip: signal, pickup, station; then back to the depot
{
  const { s, shop } = fresh();
  const [victim] = s.people, tr = s.trucks[0];
  damage(s, victim, WEST);
  run(s, 0.4);
  ok('the free truck answers at once, and the robot no longer needs a helper', tr.pickup === victim.id && !needPickup(s).includes(victim)
    && !sendPickup(s, victim, s.people[1]));
  ok('the panels show it', panel(s).includes(t('truck.pickup').replace('{n}', String(victim.id))) && personStatus(s, victim).includes(t('ps.truckComing'))
    && pickupPanel(s, null).includes(t('ps.truckComing')));
  let alone = false, shown = false;
  run(s, 25, () => {
    if (tr.hauling && (victim.x !== tr.x || victim.y !== tr.y)) alone = true;
    if (tr.hauling && panel(s).includes(t('truck.haul').replace('{n}', String(victim.id))) && personStatus(s, victim).includes(t('ps.truckCarried'))) shown = true;
  });
  ok(`it is taken to a repair station (${victim.inside})`, !alone && shown && (victim.inside === 'repair' ? victim.at === shop.uid : !victim.injured));
  run(s, 25);
  ok('and the truck goes back to its depot', trucks.isParked(s, tr) && !tr.waiting);
}
// 4. Two trucks take two robots; a full facility: the robot joins its queue
{
  const { s, shop } = fresh(2);
  shop.hp = 1; // one station, slow
  const [a, b, c] = s.people;
  damage(s, a, WEST); damage(s, b, SOUTH); damage(s, c, { x: 750, y: 150 });
  run(s, 0.4);
  ok('each truck takes one robot; the third waits', new Set(s.trucks.map((tr) => tr.pickup)).size === 2 && needPickup(s).length === 1);
  let queued = 0;
  run(s, 40, () => { queued = Math.max(queued, repairQueue(s, shop).length); });
  ok(`with no free station they queue (${queued})`, queued >= 2 && insideAt(s, shop.uid, 'repair') === 1 && needPickup(s).length === 0);
}
// 5. No facility, another zone, or a robot already helped: no truck
{
  const { s } = fresh(1, false);
  damage(s, s.people[0], WEST);
  run(s, 3);
  ok('with no Repair Facility trucks stay, and the panel says why', s.trucks[0].pickup === null && panel(s).includes(t('truck.noFacility')));
}
{
  const { s, depot } = fresh();
  const region = regions.generateRegion(91, 2, 0, 1);
  s.regions.push(region); st.applyRegions(s);
  const r = regions.regionRect(region);
  const [far, helped, helper] = s.people;
  damage(s, far, { x: r.x + r.w / 2, y: r.y + r.h / 2 });
  s.trucks[0].pickup = -1; // busy for the moment
  damage(s, helped, WEST);
  sendPickup(s, helped, helper);
  run(s, 2);
  ok('robots in another zone, or with a helper on the way, are left alone', s.trucks[0].pickup === null && trucks.signalsFor(s, depot).length === 0);
}
// 6. Strikes: a truck waits outside the struck area, then goes on; one caught inside drives out; nothing hurts it
{
  const { s } = fresh();
  const [victim] = s.people, tr = s.trucks[0];
  damage(s, victim, SOUTH);
  run(s, 1);
  s.manualImpact = { events: ['heatwave'], remaining: 1e6, total: 1e9 }; // hits the Lowlands and the North Ridge, not the Center
  let entered = false;
  run(s, 20, () => { if (st.struckSectors(['heatwave']).has(st.sectorAt(tr.x, tr.y))) entered = true; });
  ok('it waits at the edge of the struck area, still on its way', !entered && tr.waiting && tr.pickup === victim.id && !trucks.isParked(s, tr) && panel(s).includes(t('truck.waiting')));
  s.manualImpact = null;
  run(s, 25);
  ok(`and goes on afterwards (${victim.inside})`, !tr.waiting && (victim.inside === 'repair' || !victim.injured));
}
{
  const { s } = fresh();
  const [victim] = s.people, tr = s.trucks[0];
  damage(s, victim, SOUTH);
  for (let i = 0; i < 200 && !tr.hauling; i++) run(s, 0.2);
  const inside = st.sectorAt(tr.x, tr.y) === 'lowlands';
  s.manualImpact = { events: ['heatwave'], remaining: 1e6, total: 1e9 };
  for (let i = 0; i < 20 && st.sectorAt(tr.x, tr.y) === 'lowlands'; i++) run(s, 0.2);
  ok('a truck caught inside drives out with its robot', inside && st.sectorAt(tr.x, tr.y) !== 'lowlands' && tr.hauling && victim.x === tr.x);
}
{
  const { s } = fresh();
  const [victim] = s.people;
  s.manualImpact = { events: ['heatwave'], remaining: 1e6, total: 1e9 };
  damage(s, victim, SOUTH);
  run(s, 5);
  ok('a robot in a struck area gets no truck until it passes', s.trucks[0].pickup === null);
  s.manualImpact = { events: ['earthquake'], remaining: 1e6, total: 1e9 }; // the Center: over the depot itself
  run(s, 5);
  ok('a truck parked under the strike stays at its depot', s.trucks[0].pickup === null && trucks.isParked(s, s.trucks[0]));
}
// 7. Trucks outlive their depot: they finish the trip, then serve the next one
{
  const { s, depot, shop } = fresh();
  const [victim, second] = s.people, tr = s.trucks[0];
  damage(s, victim, WEST);
  run(s, 2);
  sim.demolish(s, depot);
  run(s, 25);
  damage(s, second, WEST);
  run(s, 3);
  ok('it finishes its trip without the depot, then answers no more', (victim.at === shop.uid || !victim.injured) && tr.pickup === null);
  s.resources.materials = 1000;
  const next = sim.build(s, 'truck_depot', 'center', 2)!;
  next.progress = 1;
  run(s, 1);
  ok('a new depot in the zone takes it over', trucks.trucksOf(s, next).length === 1 && tr.pickup === second.id);
}
// 8. The facility stops on the way: the robot is set down where it is. A robot destroyed on the way frees the truck
{
  const { s, shop } = fresh();
  const [victim] = s.people, tr = s.trucks[0];
  damage(s, victim, WEST);
  for (let i = 0; i < 200 && !tr.hauling; i++) run(s, 0.2);
  run(s, 1);
  shop.defect = true;
  run(s, 0.6);
  ok('with nowhere to go it sets the robot down', tr.pickup === null && needPickup(s).includes(victim) && victim.x > WEST.x);
  shop.defect = false;
  run(s, 1);
  s.people = s.people.filter((p) => p !== victim);
  run(s, 0.4);
  ok('a robot destroyed on the way frees it', tr.pickup === null);
}
{
  const { s, shop } = fresh();
  s.resources.materials = 200;
  const other = sim.build(s, 'repair_shop', 'north_ridge', 0)!;
  other.progress = 1;
  const [victim] = s.people, tr = s.trucks[0];
  damage(s, victim, SOUTH);
  for (let i = 0; i < 200 && !tr.hauling; i++) run(s, 0.2);
  const first = tr.to;
  shop.defect = true;
  run(s, 0.4);
  ok('when its facility stops it heads for the other one', first === shop.uid && tr.hauling && tr.to === other.uid);
  run(s, 25);
  ok(`and delivers there (${victim.inside})`, victim.at === other.uid || !victim.injured);
}
// 9. Saves: trucks are kept; older saves have none
{
  const { s } = fresh(2);
  const file = JSON.parse(JSON.stringify(save.toSaveFile(s)));
  ok('trucks are saved', save.fromSaveFile(JSON.parse(JSON.stringify(file))).trucks.length === 2);
  delete file.state.trucks;
  const old = save.fromSaveFile(file);
  sim.advanceClock(old, 1, false);
  ok('an older save loads with none', old.trucks.length === 0);
}
// 10. Bot allies build a depot once there is a Repair Facility and enough buildings around
{
  const s = st.createState(3);
  s.wave.durationSec = 1e9; s.resources.materials = 5000; s.resources.baseEnergy = 200; s.instantBuild = true;
  s.defects.periodEnd = 1e12;
  s.unlockedTechs = ['det_1', 'det_2', 'det_3', 'eng_1', 'eng_2', 'eng_3', 'pwr_1', 'pwr_2'];
  const count = () => s.buildings.filter((b) => b.type === 'truck_depot').length;
  sim.build(s, 'engineering', 'center', 0); sim.build(s, 'detection', 'north_ridge', 0);
  sim.advanceClock(s, 40, true);
  for (let i = 0; i < 5; i++) { s.wave.number = 1; bots.decide(s, 2, ['science']); }
  const without = count();
  sim.build(s, 'repair_shop', 'center', 2);
  sim.advanceClock(s, 60, true);
  for (let i = 0; i < 20; i++) { bots.decide(s, 1, ['people']); bots.decide(s, 2, ['science']); sim.advanceClock(s, 5, true); }
  ok(`a bot ally builds one, only with a Repair Facility (${without} → ${count()})`, without === 0 && count() === 1);
}
