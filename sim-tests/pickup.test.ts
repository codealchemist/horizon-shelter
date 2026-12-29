// Damaged robots: pickup by a helper, the repair queue, take-cover orders and the waiting timers.
import { ok } from './setup.ts';

const st = await import('../src/state.ts');
const sim = await import('../src/sim.ts');
const { orderCharge, orderSpare } = await import('../src/batteries.ts');
const { cancelRobotOrder } = await import('../src/cancel.ts');
const { insideAt, reservedAt, shelterCounts } = await import('../src/cover.ts');
const { finishRepair, repairCandidates, shelterHere } = await import('../src/crews.ts');
const { injure, kill } = await import('../src/damage.ts');
const { sendForService } = await import('../src/maintenance.ts');
const {
  bootProgress,
  helperOf,
  leaveQueue,
  needPickup,
  pickupHelpers,
  repairQueue,
  sendPickup,
  sendPickups,
} = await import('../src/pickup.ts');
const bots = await import('../src/bots.ts');
const { buildPanel } = await import('../src/ui/side/build.ts');
const { pickupPanel } = await import('../src/ui/side/pickup.ts');
const { personPanel } = await import('../src/ui/side/robot.ts');
const { t } = await import('../src/i18n.ts');
const save = await import('../src/save.ts');
const { REPAIR } = await import('../src/config.ts');
type Person = ReturnType<typeof st.addPerson>;
type State = ReturnType<typeof st.createState>;

/** A calm game: no strikes, no random defects, and (by default) a working Repair Facility. */
function fresh(withShop = true) {
  const s = st.createState(1);
  s.wave.durationSec = 1e9; s.resources.materials = 2000; s.instantBuild = true;
  s.defects.periodEnd = 1e12;
  const shop = withShop ? sim.build(s, 'repair_shop', 'center', 0)! : null;
  sim.advanceClock(s, 30, false);
  for (const p of s.people) { p.job = null; p.battery = 1; }
  return { s, shop: shop! };
}
/** Advance in the sim's own small steps, checking something at each. */
function run(s: State, sec: number, each: () => void = () => {}) {
  for (let i = 0; i < sec * 5; i++) { sim.advanceClock(s, 0.2, false); each(); }
}
/** Damage a robot where it stands, or at a spot, without a roll to destroy it at once. */
function damage(s: State, p: Person, at?: { x: number; y: number }) {
  if (at) { p.x = at.x; p.y = at.y; }
  for (let i = 0; i < 100 && !p.injured; i++) injure(s, p, 'building', 0, null);
  p.bleedChecked = true; // tests of the short circuit set it back
}
const FAR = { x: 150, y: 500 }; // the west Perimeter

// 1. A damaged robot never moves on its own, whatever it was doing
{
  const { s } = fresh();
  const [walker, idle, charging] = s.people;
  const ex = sim.build(s, 'extractor', 'lowlands', 0)!;
  walker.job = ex.uid;
  run(s, 2);
  orderCharge(s, charging, true);
  charging.battery = 0.5;
  run(s, 8);
  const three = [walker, idle, charging];
  for (const p of three) damage(s, p);
  const at = three.map((p) => [p.x, p.y]);
  run(s, 40);
  ok('damaged robots stay where they were damaged', three.every((p, i) => p.injured && p.x === at[i][0] && p.y === at[i][1]));
  ok('a damaged robot frees the charging plug it held', !charging.inside && charging.dest.kind === 'loiter');
  sim.setCover(s, true);
  run(s, 30);
  ok('a take-cover order does not move them either: they stay exposed', three.every((p, i) => p.x === at[i][0] && p.y === at[i][1] && !p.inside));
  const c = shelterCounts(s);
  ok(`they are counted as damaged, not as lacking room (${c.damaged}, ${c.noRoom})`, c.damaged === 3 && c.noRoom === 0);
}
// 2. The two choices, and the trip: the robot moves only while carried, the helper goes back to its job
{
  const { s, shop } = fresh();
  const [victim, near, far] = s.people;
  const ex = sim.build(s, 'extractor', 'lowlands', 0)!;
  near.job = ex.uid;
  for (const p of s.people.slice(3)) p.battery = 0.1; // too low to help
  damage(s, victim, FAR);
  near.x = FAR.x + 50; near.y = FAR.y; far.x = FAR.x + 200; far.y = FAR.y;
  const h = pickupHelpers(s, victim);
  ok(`closest #${h.closest?.id}, closest idle #${h.idle?.id}`, h.closest === near && h.idle === far);
  const list = pickupPanel(s, null);
  ok('the list shows both orders, with distance and the job left', list.includes(`data-act="psend:${victim.id}"`) && list.includes(`data-act="psendidle:${victim.id}"`)
    && list.includes('50 m') && list.includes('200 m') && list.includes(t('pick.leaves').replace('{b}', t('b.extractor'))) && list.includes(`pfocus:${victim.id}`));
  near.job = null;
  ok('one button when the closest robot is idle', !pickupPanel(s, null).includes('psendidle') && pickupHelpers(s, victim).idle === near);
  near.job = ex.uid; far.job = ex.uid;
  ok('the idle button is off when no robot is idle', new RegExp(`psendidle:${victim.id}" disabled`).test(pickupPanel(s, null)));
  far.job = null;

  ok('the closest robot is sent', sendPickup(s, victim, near) && near.pickup === victim.id);
  ok('it no longer counts as needing pickup, and nobody else can be sent', !needPickup(s).includes(victim) && !sendPickup(s, victim, far));
  let alone = true, carried = false, last = { x: victim.x, y: victim.y };
  run(s, 40, () => {
    const moved = victim.x !== last.x || victim.y !== last.y;
    if (near.hauling) carried = true;
    else if (moved && victim.injured && victim.dest.kind !== 'queue' && victim.inside !== 'repair') alone = false;
    last = { x: victim.x, y: victim.y };
  });
  ok(`it moves only while carried, up to a repair station (${victim.inside})`, carried && alone && victim.inside === 'repair' && victim.at === shop.uid);
  ok('the helper goes back to its job', near.pickup === null && !near.hauling && near.dest.kind === 'job' && near.dest.uid === ex.uid);
  run(s, 40);
  ok('and it is repaired', !victim.injured && victim.wear === 0);
}
// 3. No working Repair Facility: nobody can be sent, and the list says why
{
  const { s } = fresh(false);
  const [victim, helper] = s.people;
  damage(s, victim);
  const list = pickupPanel(s, null);
  ok('sending is refused and disabled, with the reason', !sendPickup(s, victim, helper) && helper.pickup === null
    && list.includes(t('pick.noFacility')) && /psend:\d+" disabled/.test(list));
}
// 4. The queue: first come first served, damaged before maintenance, removal, and a facility that stops working
{
  const { s, shop } = fresh();
  while (s.people.length < 10) st.addPerson(s);
  const [a, b, c, d, e, worker] = s.people;
  const pl = st.plotOf(shop);
  const drop = (p: Person) => { damage(s, p, { x: pl.x + 40, y: pl.y + 40 }); p.dest = { kind: 'queue', uid: shop.uid }; p.queuedAt = s.time; run(s, 0.4); };
  [a, b, c, d].forEach(drop);
  damage(s, e, { x: pl.x + 150, y: pl.y });
  sendPickup(s, e, worker);
  run(s, 15);
  ok(`beyond the stations, robots queue in order (${repairQueue(s, shop).map((p) => p.id)})`,
    insideAt(s, shop.uid, 'repair') === REPAIR.stations && repairQueue(s, shop)[0] === d && repairQueue(s, shop)[1] === e && worker.pickup === null);
  const theme = { buildings: { repair_shop: { color: '#fff' } } } as any;
  const card = buildPanel(s, { sector: 'center', slot: 0 }, theme);
  ok('the queue keeps the safe row and patch timer', card.includes(t('pick.safe')) && card.includes(t('pick.patch')));
  ok('the facility lists its queue, with a button to take each out', card.includes(t('pick.queue')) && card.includes(`data-act="pqueue:${d.id}"`) && card.includes(`data-act="pqueue:${e.id}"`));
  worker.wear = 60; sendForService(s, worker, true);
  leaveQueue(d);
  run(s, 0.4);
  ok('a robot taken out needs pickup again', needPickup(s).includes(d) && !repairQueue(s, shop).includes(d));
  let queueJumped = false;
  run(s, 30, () => { if (worker.dest.kind === 'repair' && repairQueue(s, shop).length) queueJumped = true; });
  ok(`the queued robot gets the next station before maintenance (${e.inside})`, !queueJumped && (e.inside === 'repair' || !e.injured));

  for (const p of [a, b, c]) if (!p.injured) { p.job = null; drop(p); }
  shop.defect = true;
  run(s, 0.4);
  const lost = [a, b, c, e].filter((p) => p.injured);
  ok(`when the facility stops, its robots need pickup again (${lost.length})`, lost.length >= 3 && lost.every((p) => !p.inside && needPickup(s).includes(p)));
}
// 5. A facility that stops while a robot is carried there: it is set down, and the helper is free
{
  const { s, shop } = fresh();
  const [victim, helper] = s.people;
  damage(s, victim, FAR); helper.x = FAR.x + 20; helper.y = FAR.y;
  sendPickup(s, victim, helper);
  run(s, 6);
  const moved = helper.hauling;
  shop.defect = true;
  run(s, 0.6);
  const at = victim.x;
  run(s, 5);
  ok('it is set down on the way and needs pickup', moved && helper.pickup === null && victim.x === at && needPickup(s).includes(victim));
}
// 6. A damaged or destroyed helper sets its robot down
{
  for (const lose of [(s: State, h: Person) => damage(s, h), (s: State, h: Person) => kill(s, h, null)]) {
    const { s } = fresh();
    const [victim, helper] = s.people;
    damage(s, victim, FAR); helper.x = FAR.x + 20; helper.y = FAR.y;
    sendPickup(s, victim, helper);
    run(s, 6);
    const was = victim.dest.kind;
    lose(s, helper);
    run(s, 0.4);
    ok(`the carried robot (${was}) needs pickup again`, was === 'carried' && needPickup(s).includes(victim));
  }
}
// 7. Take cover: the helper shelters with its load, takes two places, then finishes the trip
{
  const { s, shop } = fresh();
  const [victim, helper] = s.people;
  damage(s, victim, FAR); helper.x = FAR.x + 20; helper.y = FAR.y;
  sendPickup(s, victim, helper);
  run(s, 6);
  sim.setCover(s, true);
  run(s, 30);
  const b = s.buildings.find((x) => x.uid === helper.at)!;
  ok(`both take cover (${helper.inside}, ${victim.inside})`, helper.inside === 'shelter' && victim.inside === 'shelter' && victim.at === helper.at);
  ok(`each takes a place (${st.occupants(s, b)})`, st.occupants(s, b) >= 2 && reservedAt(s, b.uid, 'shelter') === st.occupants(s, b));
  sim.setCover(s, false);
  run(s, 25);
  ok(`then the pickup goes on (${victim.dest.kind})`, victim.at === shop.uid || !victim.injured);
}
{
  const { s } = fresh();
  const [victim, helper] = s.people;
  damage(s, victim, { x: 750, y: 900 }); // Lowlands, hit by a flood; the Center is not
  s.wave.riskKnown = true; s.wave.events = ['flood'];
  sim.setCover(s, true);
  sendPickup(s, victim, helper);
  run(s, 30);
  ok(`a helper does not walk into a threatened area (${helper.inside})`, helper.inside === 'shelter' && helper.pickup === victim.id && !victim.inside);
  sim.setCover(s, false);
  run(s, 60);
  ok('and fetches it once the order ends', victim.inside === 'repair' || !victim.injured);
{
  const { s } = fresh();
  const p = s.people[0];
  damage(s, p, FAR);
  const details = () => personPanel(s, p);
  const safe = details();
  ok('no risk keeps both rows', safe.includes(t('pick.safe')) && safe.includes(t('pick.patch')));
  p.bleedChecked = false;
  const risk = t('pick.short').replace('{c}', String(Math.round(REPAIR.shortChance * 100)));
  for (const html of [details(), pickupPanel(s, null)]) {
    ok('risk and patch have separate timers', html.includes(`${risk}<span>02:30</span></span>`) && html.includes(`${t('pick.patch')}<span>06:00</span>`));
  }
  p.injuredFor = REPAIR.fieldFixSec;
  ok('restart removes the timer group', !details().includes('wait-rows'));
  p.inside = 'repair';
  ok('station repair removes the timer group', !details().includes('wait-rows'));
}

}
// 8. Timers: the short circuit is rolled once at 150 s (disaster damage only, paused while carried); self-patch at 360 s + 10 s
{
  const random = Math.random;
  const wait = (canShort: boolean, queued: boolean, luck: number) => {
    const { s, shop } = fresh();
    shop.hp = shop.maxHp * 0.01; // one station, very slow
    const [p, first] = s.people;
    damage(s, p); p.bleedChecked = !canShort;
    if (queued) {
      first.injured = true; first.at = shop.uid; first.inside = 'repair'; first.dest = { kind: 'repair', uid: shop.uid }; first.bleedChecked = true;
      p.dest = { kind: 'queue', uid: shop.uid };
    }
    const at = { x: p.x, y: p.y };
    let booted = 0, end = 0;
    Math.random = () => luck;
    for (let sec = 1; sec <= 400 && !end; sec++) {
      first.heal = 0; // the station never frees up
      sim.advanceClock(s, 1, false);
      if (bootProgress(p) !== null) booted++;
      if (!p.injured || !s.people.includes(p)) end = sec;
    }
    Math.random = random;
    return { end, booted, alive: s.people.includes(p), still: queued || p.x === at.x || Math.hypot(p.x - at.x, p.y - at.y) < 60 };
  };
  for (const queued of [false, true]) {
    const where = queued ? 'in the queue' : 'waiting for pickup';
    const dead = wait(true, queued, 0.1);
    ok(`${where}: destroyed at ${REPAIR.shortSec} s with bad luck (${dead.end})`, !dead.alive && Math.abs(dead.end - REPAIR.shortSec) <= 1);
    const lucky = wait(true, queued, 0.9);
    ok(`${where}: patched up where it stands after ${REPAIR.fieldFixSec} + ${REPAIR.bootSec} s (${lucky.end}, restarting for ${lucky.booted})`,
      lucky.alive && lucky.still && Math.abs(lucky.end - REPAIR.fieldFixSec - REPAIR.bootSec) <= 1 && Math.abs(lucky.booted - REPAIR.bootSec) <= 1);
    const worn = wait(false, queued, 0.1);
    ok(`${where}: a breakdown never destroys it (${worn.end})`, worn.alive);
  }
  const { s } = fresh();
  const [victim, helper] = s.people;
  damage(s, victim, FAR); victim.bleedChecked = false;
  helper.x = FAR.x + 20; helper.y = FAR.y;
  sendPickup(s, victim, helper);
  for (let i = 0; i < 50 && victim.dest.kind !== 'carried'; i++) run(s, 0.2);
  ok('carrying pauses only the risk display', personPanel(s, victim).includes('<span>⏸ ') && pickupPanel(s, null).includes(t('pick.patch')));
  const before = { short: victim.shortFor, total: victim.injuredFor };
  run(s, 3);
  ok('the short-circuit clock pauses while it is carried, the other runs on', victim.shortFor === before.short && victim.injuredFor > before.total + 2.5);
}
// 9. Bots send helpers: an idle robot first, then the closest; never into a strike
{
  const { s } = fresh();
  const ex = sim.build(s, 'extractor', 'lowlands', 0)!;
  const [victim, near, far, ...rest] = s.people;
  for (const p of [near, ...rest]) p.job = ex.uid;
  damage(s, victim, FAR);
  near.x = FAR.x + 20; near.y = FAR.y;
  sim.triggerManual(s, ['meteor_shower']);
  ok('not during a strike there', st.struckSectors(['meteor_shower']).has('perimeter') && !sendPickups(s));
  s.manualImpact = null;
  bots.decide(s, 1, ['people']);
  ok(`the idle one goes, though further away (#${helperOf(s, victim)?.id})`, helperOf(s, victim) === far);
  far.pickup = null; far.job = ex.uid;
  bots.decide(s, 1, ['people']);
  ok(`with nobody idle, the closest goes (#${helperOf(s, victim)?.id})`, helperOf(s, victim) === near);
}
// 10. A robot with a flat battery that is damaged too is carried off, not brought a battery; older saves load
{
  const { s, shop } = fresh();
  const [victim, helper] = s.people;
  damage(s, victim, FAR); victim.battery = 0;
  run(s, 5);
  ok('nobody brings it a battery', !s.people.some((p) => p.rescue !== null) && needPickup(s).includes(victim));
  helper.x = FAR.x + 20; helper.y = FAR.y;
  sendPickup(s, victim, helper);
  run(s, 25);
  ok(`it reaches the facility (${victim.inside})`, victim.inside === 'repair');

  const old = JSON.parse(JSON.stringify(save.toSaveFile(s)));
  const q = old.state.people[2];
  q.injured = true; q.injuredFor = 100; q.dest = { kind: 'repair', uid: shop.uid }; q.x = FAR.x; q.y = FAR.y; q.inside = q.at = null; // walking, in the old rules
  for (const p of old.state.people) { delete p.pickup; delete p.hauling; delete p.queuedAt; delete p.shortFor; }
  const back = save.fromSaveFile(old);
  const p = back.people[2];
  sim.advanceClock(back, 1, false);
  ok(`a damaged robot walking in an older save stops and needs pickup (${p.shortFor.toFixed(0)} s)`, p.x === FAR.x && needPickup(back).includes(p) && p.shortFor >= 100);
}
// 11. A damaged robot gets a battery only when the player orders one
{
  const { s } = fresh();
  const [victim] = s.people;
  damage(s, victim, FAR); victim.battery = 0;
  orderSpare(s, victim);
  let sent = false;
  run(s, 60, () => { if (s.people.some((p) => p.rescue === victim.id)) sent = true; });
  ok(`an ordered battery is brought to it (${victim.battery})`, sent && victim.battery === 1 && victim.injured && !victim.swapOrder);
}
// 12. Finished building repairs and cancelled orders leave a damaged crew member at its repair station
{
  const { s, shop } = fresh();
  const ex = sim.build(s, 'extractor', 'lowlands', 0)!;
  run(s, 40);
  const p = s.people.find((q) => q.job === ex.uid && q.inside === 'work')!;
  s.instantBuild = false;
  ex.hp = ex.maxHp * 0.5;
  sendForService(s, p, true);
  ok('it joins the building repair', sim.repair(s, ex, 1, p.id) && !!p.repairReturn);
  damage(s, p);
  p.dest = { kind: 'queue', uid: shop.uid }; p.queuedAt = s.time;
  run(s, 0.4);
  finishRepair(s, ex);
  run(s, 0.4);
  ok(`the finished repair does not move it (${p.inside})`, !p.repairReturn && p.job === ex.uid && p.inside === 'repair' && p.at === shop.uid);
  cancelRobotOrder(s, p, 1e9);
  run(s, 0.4);
  ok(`nor does cancelling its maintenance (${p.inside})`, !p.service && p.inside === 'repair' && p.at === shop.uid);
}
// 13. A robot sheltering at its workplace is not sent; a helper is not taken for a building repair
{
  const { s } = fresh();
  const ex = sim.build(s, 'extractor', 'lowlands', 0)!;
  run(s, 40);
  const worker = s.people.find((q) => q.job === ex.uid && q.inside === 'work')!;
  const [victim, helper] = s.people.filter((q) => !q.job);
  damage(s, victim, FAR);
  shelterHere(s, ex, [worker]);
  ok('a robot sheltering at work is not sent', !!worker.localShelter && !sendPickup(s, victim, worker));
  sendPickup(s, victim, helper);
  ex.hp = ex.maxHp * 0.5;
  ok('a helper is not offered for a building repair', helper.pickup === victim.id && !repairCandidates(s, ex, true).includes(helper));
  damage(s, worker);
  ok('damaged in a workplace shelter without a cover order, it lies outside', !worker.localShelter && !worker.inside && needPickup(s).includes(worker));
}
