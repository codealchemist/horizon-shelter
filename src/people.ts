// Robots: jobs, cover, batteries (charging and rescues), wear and breakdowns, pickups and repairs, and drone deliveries.
// The code still calls them people (`Person`, `s.people`).
import {
  BATTERY,
  BUILDINGS,
  CLOCK,
  DEFENSE,
  DRONES,
  INJURY,
  MOUNTAIN,
  PEOPLE,
  PRODUCTION,
  REPAIR,
  SIGNAL,
  WEAR,
} from './config';
import { t } from './i18n';
import {
  activeEvents,
  batteryStock,
  Building,
  canWork,
  Cargo,
  coverSectors,
  departDrone,
  dronePose,
  emergencyRepair,
  flat,
  GameState,
  hpEfficiency,
  hpFrac,
  Inside,
  isActive,
  isBuilt,
  isIdle,
  log,
  lowBattery,
  materialCap,
  occupants,
  operational,
  padOf,
  padOpen,
  performance,
  Person,
  places,
  plotOf,
  protection,
  Report,
  rescuing,
  type RobotOrder,
  rollToughness,
  sectorAt,
  standing,
  struckSectors,
  Truck,
} from './state';

const rand = ([a, b]: [number, number]) => a + Math.random() * (b - a);

// ── Capacities ──────────────────────────────────────────────────────────────

/** Workers a building can take right now (a bigger crew is allowed while building or repairing). */
export function workerCap(b: Building): number {
  const max = BUILDINGS[b.type].maxWorkers;
  if (b.repairing) return PEOPLE.buildCrewMax;
  if (!isBuilt(b)) return Math.max(max, PEOPLE.buildCrewMax);
  return max;
}

/** Repair stations in a Repair facility (fewer when it is damaged). */
export function repairStations(b: Building): number {
  if (b.type !== 'repair_shop' || !isBuilt(b) || b.hp <= 0) return 0;
  return Math.max(1, Math.floor(REPAIR.stations * hpFrac(b)));
}

/** Robots heading to or inside a building for a given purpose. */
export function reservedAt(s: GameState, uid: string, kind: 'shelter' | 'repair') {
  return s.people.filter((p) => p.dest.kind === kind && p.dest.uid === uid).length;
}
export function insideAt(s: GameState, uid: string, kind: Exclude<Inside, null>) {
  return s.people.filter((p) => p.at === uid && p.inside === kind).length;
}

/** Shared shelter occupancy, incoming robots, and capacity for the HUD and building/map panels. */
export function shelterCounts(s: GameState, building?: Building) {
  const buildings = building ? [building] : s.buildings;
  const sheltered = buildings.reduce((n, b) => n + occupants(s, b), 0);
  const incoming = buildings.reduce((n, b) => n + Math.max(0, reservedAt(s, b.uid, 'shelter') - insideAt(s, b.uid, 'shelter')), 0);
  const placesCount = buildings.reduce((n, b) => n + places(s, b), 0);
  const allSheltered = s.buildings.reduce((n, b) => n + occupants(s, b), 0);
  const allIncoming = s.buildings.reduce((n, b) => n + Math.max(0, reservedAt(s, b.uid, 'shelter') - insideAt(s, b.uid, 'shelter')), 0);
  const out = Math.max(0, s.people.length - allSheltered - allIncoming);
  const exceptions = s.people.filter((p) => p.inside !== 'shelter' && p.dest.kind !== 'shelter').map((p) => coverException(s, p));
  const because = (why: ReturnType<typeof coverException>) => exceptions.filter((reason) => reason === why).length;
  const notThreatened = because('notThreatened'), emergencyCrews = because('emergencyRepair'), selectedCrews = because('selectedRepair');
  const noSignal = because('noSignal'), damaged = because('damaged');
  return {
    sheltered, incoming, places: placesCount, out,
    notThreatened, emergencyCrews, selectedCrews, noSignal, damaged,
    noRoom: Math.max(0, out - notThreatened - emergencyCrews - selectedCrews - noSignal - damaged),
  };
}

/**
 * Robots working in a finished building out of the most it can take right now (`max` 0: it takes no workers).
 * Sheltering robots are never in it (see `shelterCounts`). A repair raises the limit, like the crew's (`workerCap`).
 */
export function workingCounts(b: Building) {
  const staffed = isBuilt(b) && b.hp > 0 && BUILDINGS[b.type].maxWorkers > 0;
  // Regular workers can stay on site alongside the temporary repair crew.
  const regular = b.repairing ? b.present - b.repairPresent : 0;
  return staffed ? { working: b.present, max: regular + workerCap(b) } : { working: 0, max: 0 };
}

// ── Orders ──────────────────────────────────────────────────────────────────

/** Game seconds until a robot that lost signal hears orders again (0: it hears them now). */
export const signalLeft = (s: GameState, p: Person) => Math.max(0, (p.noSignal?.until ?? 0) - s.time);
export const hasSignal = (s: GameState, p: Person) => signalLeft(s, p) === 0;

/**
 * Does an order reach this robot? Every order to a robot, from the player or a bot ally, must pass here once before
 * it changes anything. In an area a lightning storm is hitting, it may lose signal instead.
 */
export function orderArrives(s: GameState, p: Person): boolean {
  if (!hasSignal(s, p)) return false;
  const storm = activeEvents(s).includes('lightning_storm') && struckSectors(['lightning_storm']).has(sectorAt(p.x, p.y));
  if (!storm || Math.random() >= SIGNAL.lossChance) return true;
  p.noSignal = { until: s.time + SIGNAL.lossSec, cover: s.cover };
  log(s, `📵 ${t('signalLost').replace('{id}', String(p.id))}`, 'bad');
  return false;
}

// ── Jobs ────────────────────────────────────────────────────────────────────

function dist(ax: number, ay: number, bx: number, by: number) { return Math.hypot(ax - bx, ay - by); }
/** How far a robot is from a building. */
function distTo(p: { x: number; y: number }, b: Building) { const pl = plotOf(b); return dist(p.x, p.y, pl.x, pl.y); }

export function repairCandidates(s: GameState, b: Building, playerOrder = false) {
  const site = plotOf(b);
  const rank = (p: Person) => p.at === b.uid && p.inside ? 0
    : !p.job && p.dest.kind === 'loiter' && !p.service && !p.chargeOrder ? 1 : 2;
  const distance = (p: Person) => dist(p.x, p.y, site.x, site.y);
  return s.people.filter(p => !p.repairReturn && canWork(p) && !rescuing(p) && !p.swapOrder && (playerOrder || !p.localShelter) && hasSignal(s, p))
    .sort((a, c) => rank(a) - rank(c) || distance(a) - distance(c));
}

export function joinRepair(s: GameState, b: Building, p: Person, playerOrder: boolean) {
  if (!b.repairing || b.workers >= workerCap(b) || p.repairReturn || (!playerOrder && p.localShelter)) return false;
  if (!orderArrives(s, p)) return false;
  const overrideCover = playerOrder && s.cover;
  p.repairReturn = { job: p.job, dest: p.dest, overrideCover, localShelter: p.localShelter, delay: p.inside === 'shelter' ? PEOPLE.shelterRepairSec : 0 };
  rememberOrder(p, 'buildingRepair');
  p.job = b.uid;
  // Keep the current shelter reservation and protection until cover ends.
  if (p.localShelter) {
    p.restartIn = PEOPLE.shelterRestartSec;
    p.repairReturn.delay = 0;
  } else if (overrideCover || emergencyRepair(b) || !mustCover(s, p)) setDest(p, 'job', b.uid);
  syncBuildings(s);
  return true;
}

function leaveRepair(s: GameState, p: Person, cancelled = false) {
  const prev = p.repairReturn!;
  const site = p.job;
  delete p.repairReturn;
  forgetOrder(p, 'buildingRepair');
  p.job = prev.job;
  if (p.injured) return; // it stays where it lies, is carried or is being repaired
  if (p.localShelter && p.job && p.at === p.job) {
    delete p.restartIn;
    return;
  }
  const workplace = s.buildings.find((b) => b.uid === p.job);
  if (cancelled && prev.localShelter && workplace && canShelterHere(s, workplace, p)) {
    enterLocalShelter(p, workplace);
    return;
  }
  if (prev.dest.kind === 'shelter' && heardCover(s, p)) {
    const shelter = s.buildings.find((b) => b.uid === prev.dest.uid);
    if (shelter && guestRoom(s, shelter) > 0) setDest(p, 'shelter', shelter.uid);
    else setDest(p, 'loiter', null);
  } else if (prev.dest.kind === 'charge' || prev.dest.kind === 'repair' || prev.dest.kind === 'cargo') {
    setDest(p, prev.dest.kind, prev.dest.uid);
  } else if (p.job) setDest(p, 'job', p.job);
  else setDest(p, 'loiter', site);
}

export function finishRepair(s: GameState, b: Building) {
  for (const p of s.people) if (p.job === b.uid && p.repairReturn) leaveRepair(s, p);
  syncBuildings(s);
  trimCrew(s, b);
}

export function assignJob(s: GameState, b: Building, playerOrder = false): boolean {
  if (b.workers >= workerCap(b)) return false;
  if (b.repairing) {
    if (!playerOrder && s.cover && emergencyRepair(b)) return false;
    const next = repairCandidates(s, b, playerOrder)[0];
    return !!next && joinRepair(s, b, next, playerOrder);
  }
  if (b.workers + s.people.filter(p => p.repairReturn?.job === b.uid).length >= workerCap(b)) return false;
  const p0 = plotOf(b);
  // Charged robots first, then the nearest. The one picked may lose signal: then nobody goes.
  const p = s.people
    .filter((q) => isIdle(q) && hasSignal(s, q))
    .sort((a, c) => Number(lowBattery(a)) - Number(lowBattery(c)) || dist(a.x, a.y, p0.x, p0.y) - dist(c.x, c.y, p0.x, p0.y))[0];
  if (!p || !orderArrives(s, p)) return false;
  p.job = b.uid;
  b.workers++;
  return true;
}

export function unassignJob(s: GameState, b: Building): boolean {
  const p = nextToLeave(b, crewOf(s, b).filter((q) => hasSignal(s, q)));
  return !!p && releasePerson(s, p);
}

/** The robots `b.workers` counts: during a repair, only the temporary repair crew. */
const crewOf = (s: GameState, b: Building) => s.people.filter((p) => p.job === b.uid && (!b.repairing || p.repairReturn));

/** Who leaves a building's crew first: one that is not on site yet, if any. */
const nextToLeave = (b: Building, crew: Person[]): Person | undefined =>
  crew.find((q) => !(q.at === b.uid && q.inside === 'work')) ?? crew[0];

/** Drop workers above the building's current cap (e.g. construction crew after completion). */
export function trimCrew(s: GameState, b: Building) {
  // Construction can finish while builders are away on a repair.
  let slots = workerCap(b) - b.workers;
  for (const p of s.people) {
    if (p.repairReturn?.job === b.uid && slots-- <= 0) p.repairReturn.job = null;
  }
  while (b.workers > workerCap(b)) {
    const p = nextToLeave(b, crewOf(s, b));
    if (!p) return;
    dropJob(s, p); // the work is over: not an order, so it needs no signal
  }
}

/** Free every robot tied to a building that no longer exists. Robots inside are thrown into the open. */
export function evacuate(s: GameState, b: Building, report: Report | null) {
  for (const p of [...s.people]) {
    if (p.repairReturn?.job === b.uid) p.repairReturn.job = null;
    if (p.job === b.uid && p.repairReturn) leaveRepair(s, p);
    if (p.job === b.uid) dropJob(s, p);
    if (p.dest.uid === b.uid) p.dest = { kind: 'loiter', uid: null };
    if (p.at === b.uid) {
      clearLocalShelter(p);
      p.at = null; p.inside = null;
      if (Math.random() < INJURY.collapseInjuryChance) injure(s, p, 'building', 1, report);
    }
  }
}

/** Recount crews. `present` = workers on site and able to work; `output` = their summed performance (low batteries do less). */
export function syncBuildings(s: GameState) {
  for (const b of s.buildings) { b.workers = 0; b.present = 0; b.output = 0; b.repairPresent = 0; b.repairOutput = 0; }
  const byUid = new Map(s.buildings.map((b) => [b.uid, b]));
  for (const p of s.people) {
    if (!p.job) continue;
    const b = byUid.get(p.job);
    if (!b) { p.job = null; continue; }
    if (!b.repairing || p.repairReturn) b.workers++;
    if (!canWork(p) || p.at !== b.uid || p.inside !== 'work') continue;
    b.present++;
    const output = performance(p.battery);
    b.output += output;
    if (p.repairReturn) {
      b.repairPresent++;
      b.repairOutput += output;
    }
  }
}

/** Order one robot off its job. */
export function releasePerson(s: GameState, p: Person): boolean {
  if (!orderArrives(s, p)) return false;
  dropJob(s, p);
  return true;
}

/** Take a robot off its job without an order (see releasePerson for the order). */
function dropJob(s: GameState, p: Person) {
  if (p.repairReturn) {
    leaveRepair(s, p, true);
    syncBuildings(s);
    return;
  }
  const b = p.job ? s.buildings.find((x) => x.uid === p.job) : undefined;
  p.job = null;
  clearLocalShelter(p);
  if (b && !b.repairing) b.workers = Math.max(0, b.workers - 1);
}

type OrderKind = RobotOrder['kind'];

function rememberOrder(p: Person, kind: OrderKind) {
  const battery = ['charge', 'spare', 'untilFlat'].includes(kind)
    ? { chargeOrder: p.chargeOrder, parked: p.parked, untilFlat: p.untilFlat, swapOrder: p.swapOrder }
    : undefined;
  (p.orders ??= []).push({ kind, battery });
}

function forgetOrder(p: Person, ...kinds: OrderKind[]) {
  if (p.orders) p.orders = p.orders.filter((order) => !kinds.includes(order.kind));
}

const cancelAfter = new WeakMap<Person, number>();

function orderActive(p: Person, kind: OrderKind): boolean {
  switch (kind) {
    case 'shelter': return !!p.localShelter;
    case 'buildingRepair': return !!p.repairReturn;
    case 'charge': return p.chargeOrder || !!p.parked && (!!p.job || !!p.orders?.some((order) => order.kind === 'charge'));
    case 'spare': return !!p.swapOrder;
    case 'untilFlat': return p.untilFlat;
    case 'service': return p.service;
  }
}

function latestOrder(p: Person): RobotOrder | undefined {
  const orders = p.orders;
  if (!orders) return;
  for (let i = orders.length - 1; i >= 0; i--) {
    if (orderActive(p, orders[i].kind)) return orders[i];
  }
}

export function cancelAction(p: Person, now = globalThis.performance.now()) {
  // Orders from older saves have no recorded sequence.
  const kind: OrderKind | 'job' | undefined = latestOrder(p)?.kind
    ?? (['shelter', 'buildingRepair', 'spare', 'charge', 'service', 'untilFlat'] as const)
      .find((candidate) => orderActive(p, candidate))
    ?? (p.job ? 'job' : undefined);
  return { kind, disabled: p.restartIn !== undefined || now < (cancelAfter.get(p) ?? 0) } as const;
}

export function cancelRobotOrder(s: GameState, p: Person, now = globalThis.performance.now()): boolean {
  const { kind, disabled } = cancelAction(p, now);
  if (!kind || disabled || !orderArrives(s, p)) return false; // one order: the steps below don't ask again
  const order = latestOrder(p);
  const orders = p.orders;
  switch (kind) {
    case 'shelter': p.restartIn = PEOPLE.shelterRestartSec; break;
    case 'job':
    case 'buildingRepair': dropJob(s, p); break;
    case 'service': setService(p, false); break;
    case 'charge': setCharge(p, false); resumeWork(p); break;
    case 'spare':
      p.swapOrder = false;
      if (p.dest.kind === 'fetch' && p.rescue === null) setDest(p, 'loiter', null);
      break;
    case 'untilFlat': p.untilFlat = false; break;
  }
  if (kind !== 'job' && kind !== 'shelter') forgetOrder(p, kind);
  if (order?.battery) {
    Object.assign(p, order.battery);
    p.orders = orders?.filter((entry) => entry !== order);
  }
  cancelAfter.set(p, now + PEOPLE.cancelOrderCooldownMs);
  return true;
}

// ── Batteries ───────────────────────────────────────────────────────────────

/** Charged spares in a building not already claimed by a robot on its way to take one. */
export function freeSpares(s: GameState, b: Building): number {
  const claimed = s.people.filter((p) => p.dest.kind === 'fetch' && p.dest.uid === b.uid).length;
  return b.spares - claimed;
}

/** The nearest building with an unclaimed charged spare (the one `p` already heads to counts as free for it). */
function nearestSpare(s: GameState, p: Person): Building | null {
  let best: Building | null = null, bestD = Infinity;
  for (const b of s.buildings) {
    if (b.spares <= 0 || b.hp <= 0) continue;
    const mine = p.dest.kind === 'fetch' && p.dest.uid === b.uid;
    if (!mine && freeSpares(s, b) <= 0) continue;
    const pl = plotOf(b);
    const d = dist(p.x, p.y, pl.x, pl.y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}

function batteryHome(s: GameState, from: string) {
  return s.buildings.find((x) => x.uid === from && x.hp > 0) ?? s.buildings.find((x) => x.type === 'main_shelter')!;
}

function rechargeSpare(b: Building, charge: number) {
  if (charge >= 1) b.spares++;
  else b.charging.push(BATTERY.rechargeH * (1 - charge));
}

export function hasSpare(s: GameState) {
  return s.buildings.some((b) => b.hp > 0 && freeSpares(s, b) > 0);
}

/** Order a robot to fetch a charged spare battery. Returns whether the order was taken. */
export function orderSpare(s: GameState, p: Person): boolean {
  if (p.localShelter || p.swapOrder || !hasSpare(s) || !orderArrives(s, p)) return false;
  rememberOrder(p, 'spare');
  p.swapOrder = true;
  p.chargeOrder = false;
  p.parked = null;
  return true;
}

function swapBattery(p: Person) {
  const charge = p.battery;
  p.battery = 1;
  p.untilFlat = false;
  p.swapOrder = false;
  forgetOrder(p, 'spare', 'charge', 'untilFlat');
  return charge;
}

/** Charging plugs in a building: the Main Shelter and each working Charging bay. */
export function chargePlugs(b: Building): number {
  if (!isBuilt(b) || b.hp <= 0) return 0;
  if (b.type === 'main_shelter') return BATTERY.plugsMain;
  return b.type === 'charging_bay' && isActive(b) ? BATTERY.plugsPerBay : 0;
}

/** Robots plugged in or heading to a plug at this station. */
export const chargersAt = (s: GameState, uid: string) =>
  s.people.filter((p) => p.dest.kind === 'charge' && p.dest.uid === uid).length;

/** The nearest charging station with a free plug (the one `p` already heads to counts as free for it). */
function findCharger(s: GameState, p: Person): Building | null {
  let best: Building | null = null, bestD = Infinity;
  for (const b of s.buildings) {
    const plugs = chargePlugs(b);
    if (!plugs) continue;
    const mine = p.dest.kind === 'charge' && p.dest.uid === b.uid;
    if (!mine && chargersAt(s, b.uid) >= plugs) continue;
    const pl = plotOf(b);
    const d = dist(p.x, p.y, pl.x, pl.y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}

/** Hours from empty to full at full power where this robot is plugged in: a Charging bay is faster than the Main Shelter. */
export function chargeHours(s: GameState, p: Person): number {
  const atBay = s.buildings.some((b) => b.uid === p.at && b.type === 'charging_bay');
  return BATTERY.chargeH / (atBay ? 1 + BATTERY.bayChargeBonus : 1);
}

/**
 * Plugged-in robots charge, and empty batteries recharge in their building (both slower when power is short).
 * Called by the sim with the power ratio.
 */
export function rechargeBatteries(s: GameState, dt: number, powerRatio: number) {
  const hrs = (dt / CLOCK.hourSec) * powerRatio;
  for (const p of s.people) if (p.inside === 'charge') p.battery = Math.min(1, p.battery + hrs / chargeHours(s, p));
  for (const b of s.buildings) {
    if (!b.charging.length || b.hp <= 0) continue;
    b.charging = b.charging.map((h) => h - hrs);
    const done = b.charging.filter((h) => h <= 0).length;
    if (done) { b.spares += done; b.charging = b.charging.filter((h) => h > 0); }
  }
}

/** Able to go and help another robot: in signal, enough battery, not helping already, swapping its battery, charging, in maintenance, on a repair crew or sheltering at work. */
function canHelp(s: GameState, p: Person): boolean {
  return canWork(p) && hasSignal(s, p) && !rescuing(p) && !p.swapOrder && !p.repairReturn && !p.localShelter && p.battery >= BATTERY.helperMin
    && p.dest.kind !== 'charge' && p.dest.kind !== 'repair' && !emergencyRepair(s.buildings.find((b) => b.uid === p.job));
}

/**
 * Send helpers to robots whose battery ran out: an idle robot if there is one, else the nearest worker (not an
 * emergency crew, not under a take-cover order, not out of signal). It fetches a charged spare, carries it over and swaps it in.
 */
function dispatchRescues(s: GameState) {
  const taken = new Set(s.people.map((p) => p.rescue).filter((id): id is number => id !== null));
  for (const dead of s.people) {
    // a damaged one is carried off instead, unless the player ordered it a battery
    if (!(dead.injured ? dead.swapOrder : flat(dead)) || taken.has(dead.id) || mustCover(s, dead)) continue;
    if (!hasSpare(s)) return; // no spare anywhere: wait for one to recharge
    const helper = s.people
      .filter((p) => canHelp(s, p) && p.inside !== 'shelter' && !mustCover(s, p))
      .sort((a, c) => Number(!!a.job) - Number(!!c.job) || dist(a.x, a.y, dead.x, dead.y) - dist(c.x, c.y, dead.x, dead.y))[0];
    if (!helper) return;
    helper.rescue = dead.id;
    taken.add(dead.id);
    log(s, t('rescueSent'), 'info');
  }
}

// ── Damaged robots: pickup and the repair queue ─────────────────────────────

/** The robot carrying this one, if any. */
export const carrierOf = (s: GameState, p: Person) => s.people.find((q) => q.pickup === p.id && q.hauling);
/** The robot sent for this one (on its way, or carrying it), if any. */
export const helperOf = (s: GameState, p: Person) => s.people.find((q) => q.pickup === p.id);

/** The truck sent for this one (on its way, or carrying it), if any. */
export const truckFor = (s: GameState, p: Person) => s.trucks.find((tr) => tr.pickup === p.id);
/** Being carried, by a robot or a truck. */
export const isCarried = (s: GameState, p: Person) => !!carrierOf(s, p) || !!truckFor(s, p)?.hauling;

/** A damaged robot patching itself up: how far its restart is (0..1), or null. */
export function bootProgress(p: Person): number | null {
  if (!p.injured || p.inside === 'repair' || p.dest.kind === 'carried' || p.injuredFor < REPAIR.fieldFixSec) return null;
  return Math.min(1, (p.injuredFor - REPAIR.fieldFixSec) / REPAIR.bootSec);
}

/** Damaged and lying somewhere, with nobody carrying it: not at a facility, and not restarting on its own. */
export const stranded = (p: Person) =>
  p.injured && p.inside !== 'repair' && p.dest.kind !== 'queue' && p.dest.kind !== 'carried' && bootProgress(p) === null;

/** Damaged robots nobody was sent for yet, the longest waiting first. */
export function needPickup(s: GameState): Person[] {
  return s.people.filter((p) => stranded(p) && !helperOf(s, p) && !truckFor(s, p)).sort((a, b) => b.injuredFor - a.injuredFor);
}

/** The robots that could fetch this one: the closest, and the closest with no job. */
export function pickupHelpers(s: GameState, p: Person, able: (q: Person) => boolean = () => true): { closest?: Person; idle?: Person } {
  const near = s.people.filter((q) => canHelp(s, q) && able(q)).sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y));
  return { closest: near[0], idle: near.find(isIdle) };
}

/** Order a robot to carry a damaged one to a Repair facility. Needs a working one. */
export function sendPickup(s: GameState, p: Person, helper: Person | undefined): boolean {
  if (!helper || !canHelp(s, helper) || !stranded(p) || helperOf(s, p) || truckFor(s, p) || !operational(s, 'repair_shop').length) return false;
  if (!orderArrives(s, helper)) return false;
  helper.pickup = p.id;
  helper.hauling = false;
  log(s, t('pickupSent').replace('{h}', String(helper.id)).replace('{n}', String(p.id)), 'info');
  return true;
}

/** What a bot does: send an idle robot (else the closest) to the one waiting longest, leaving threatened areas for later. */
export function sendPickups(s: GameState): boolean {
  const danger = s.cover ? coverSectors(s) : struckSectors(activeEvents(s));
  return needPickup(s).filter((p) => !danger.has(sectorAt(p.x, p.y))).some((p) => {
    const h = pickupHelpers(s, p, (q) => !mustCover(s, q));
    return sendPickup(s, p, h.idle ?? h.closest);
  });
}

/** The helper's trip is over (or given up): a robot it carries is set down where it stands. */
function endPickup(p: Person) { p.pickup = null; p.hauling = false; }

/** Damaged robots waiting outside a Repair facility for a station, first come first served. */
export function repairQueue(s: GameState, b: Building): Person[] {
  return s.people.filter((p) => p.injured && p.dest.kind === 'queue' && p.dest.uid === b.uid).sort((a, c) => a.queuedAt - c.queuedAt);
}

/** Take a robot out of the repair queue: it needs pickup again. Returns whether it was in one. */
export function leaveQueue(p: Person): boolean {
  if (p.dest.kind !== 'queue') return false;
  setDest(p, 'loiter', null);
  return true;
}

/** Where a helper or truck takes the robot it carries: the nearest working facility with a station for it, else the nearest one's queue. */
export function nearestFacility(s: GameState, who: Person | Truck): Building | undefined {
  const full = (b: Building) => Number(s.people.filter((q) => q.dest.uid === b.uid
    && ((q.injured && (q.dest.kind === 'repair' || q.dest.kind === 'queue')) || (q !== who && q.dest.kind === 'haul'))).length
    + s.trucks.filter((tr) => tr !== who && tr.hauling && tr.to === b.uid).length >= repairStations(b));
  return operational(s, 'repair_shop').sort((a, b) => full(a) - full(b) || distTo(who, a) - distTo(who, b))[0];
}

/** Set a carried robot down at a Repair facility, in its queue: allocateStations gives it a free station. */
export function joinQueue(s: GameState, p: Person, b: Building) {
  setDest(p, 'queue', b.uid);
  p.queuedAt = s.time;
}

/** A damaged robot stays where it is, unless it is carried, at a facility, or in a shelter while the order lasts. */
function layDown(s: GameState, p: Person) {
  const here = s.buildings.some((b) => b.uid === p.dest.uid);
  if (here && (p.dest.kind === 'queue' || (p.dest.kind === 'repair' && p.inside === 'repair'))) return;
  if (p.inside === 'shelter' && s.cover) return;
  clearLocalShelter(p);
  p.dest = { kind: 'loiter', uid: null };
  p.at = null; p.inside = null; p.enterT = 0;
}

// ── Drone landing area ──────────────────────────────────────────────────────

/** What the city needs most right now, for the next cargo drone. */
export function neededCargo(s: GameState): Cargo {
  const bat = batteryStock(s);
  if (bat.charging > 0 && (bat.charged === 0 || s.people.some(flat))) return 'batteries';
  if (s.resources.materials < materialCap(s) * DRONES.lowMaterials) return 'materials';
  if (s.buildings.some((b) => isBuilt(b) && b.hp > 0 && b.hp < b.maxHp * 0.7)) return 'repairs';
  if (bat.charging > 0) return 'batteries';
  return 'materials';
}

/** Materials a drone brings (more in later waves). */
export const droneMaterials = (s: GameState) => DRONES.materials + DRONES.materialsPerWave * (s.wave.number - 1);

function unload(s: GameState, cargo: Cargo) {
  if (cargo === 'materials') {
    const before = s.resources.materials;
    s.resources.materials = Math.min(materialCap(s), s.resources.materials + droneMaterials(s));
    log(s, `🛸 ${t('drone.materials')} +${Math.round(s.resources.materials - before)}`, 'good');
  } else if (cargo === 'batteries') {
    let n = 0;
    for (const b of s.buildings) { n += b.charging.length; b.spares += b.charging.length; b.charging = []; }
    log(s, `🛸 ${t('drone.batteries')} (${n})`, 'good');
  } else {
    let hp = DRONES.repairHp;
    const hurt = s.buildings.filter((b) => isBuilt(b) && b.hp > 0 && b.hp < b.maxHp).sort((a, b) => hpFrac(a) - hpFrac(b));
    for (const b of hurt) {
      if (hp <= 0) break;
      const add = Math.min(hp, b.maxHp - b.hp);
      b.hp += add; hp -= add;
    }
    log(s, `🛸 ${t('drone.repairs')}`, 'good');
  }
}

/** Apply a crate after a robot carries it to the Main Shelter. */
function deliverCargo(s: GameState, cargo: Cargo) {
  unload(s, cargo);
  log(s, t('cargo.reachedShelter'), 'good');
}

/**
 * Cargo drones land every few hours while the pad stands, has room, and the sky is clear (`calm`).
 * Each completed unload stores a crate; stock changes only after a robot carries it to the Main Shelter.
 */
export function updateDrones(s: GameState, calm: boolean) {
  const D = s.drones;
  const pad = padOf(s);
  if (D.departure && s.time - D.departure.since >= DRONES.approachSec) D.departure = null;
  if (!pad) { D.nextAt = null; D.unloading = null; D.held = false; return; }
  if (D.unloading) {
    const done = s.time - D.unloading.since >= DRONES.unloadSec;
    if (!done && calm) return;
    if (done) {
      pad.cargo.push(D.unloading.cargo);
      D.last = D.unloading.cargo;
      D.deliveries++;
    } else log(s, t('cargo.lost'), 'bad');
    departDrone(s, dronePose(s)!);
    D.unloading = null;
    return;
  }
  if (D.nextAt === null) {
    if (!padOpen(s)) return;
    D.nextAt = s.time + rand(D.deliveries === 0 ? DRONES.firstH : DRONES.intervalH) * CLOCK.hourSec;
    return;
  }
  if (s.time < D.nextAt - DRONES.approachSec) return;
  if (!padOpen(s) || !calm || (s.cover && coverSectors(s).has(pad.sector))) {
    D.held = true;
    return;
  }
  if (D.held) {
    D.nextAt = s.time + DRONES.approachSec;
    D.held = false;
    return;
  }
  if (s.time < D.nextAt) return;
  D.unloading = { since: s.time, cargo: neededCargo(s) };
  D.nextAt = s.time + rand(DRONES.intervalH) * CLOCK.hourSec;
}

/** Seconds until the next landing (≤ 0: waiting for the pad to open or the sky to clear). */
export const nextDroneIn = (s: GameState) => (s.drones.nextAt === null ? null : s.drones.nextAt - s.time);

// ── Defense coverage ────────────────────────────────────────────────────────

export function defenseRadius(b: Building) {
  return DEFENSE.radius * (b.sector === 'perimeter' ? 1 + DEFENSE.perimeterRadiusBonus : 1);
}

/** Working defense domes covering a world position. */
export function domesOver(s: GameState, x: number, y: number): Building[] {
  return standing(s, 'defense').filter((d) => {
    const p = plotOf(d);
    return isActive(d) && dist(p.x, p.y, x, y) <= defenseRadius(d);
  });
}

/** Damage reduction at a world position from the domes over it (useless against floods); the limit is higher where enough overlap. */
export function coverageAt(s: GameState, x: number, y: number, energyRatio: number): number {
  const domes = domesOver(s, x, y);
  const red = domes.reduce((sum, d) => sum + DEFENSE.reductionPerDefense * hpFrac(d) * energyRatio, 0);
  return Math.min(domes.length >= DEFENSE.stackedDomes ? DEFENSE.stackedReductionCap : DEFENSE.reductionCap, red);
}

// ── Movement & sheltering ───────────────────────────────────────────────────

/** Places left in a building for robots taking cover: its places, minus those already inside or on the way. */
export function guestRoom(s: GameState, b: Building): number {
  return places(s, b) - reservedAt(s, b.uid, 'shelter');
}

export function canShelterHere(s: GameState, b: Building, p: Person) {
  return p.job === b.uid && p.at === b.uid && p.inside === 'work' && canWork(p) && guestRoom(s, b) > 0;
}

/** Reserve each place immediately so a crew order also respects incoming robots. Returns whether any robot took it. */
export function shelterHere(s: GameState, b: Building, crew = s.people): boolean {
  let taken = false;
  for (const p of crew) {
    if (!canShelterHere(s, b, p) || !orderArrives(s, p)) continue;
    enterLocalShelter(p, b);
    taken = true;
  }
  syncBuildings(s);
  return taken;
}

function enterLocalShelter(p: Person, b: Building) {
  setDest(p, 'shelter', b.uid);
  rememberOrder(p, 'shelter');
  p.at = b.uid;
  p.inside = 'shelter';
  p.localShelter = true;
}

function clearLocalShelter(p: Person) {
  if (p.localShelter) forgetOrder(p, 'shelter');
  p.localShelter = false;
  delete p.restartIn;
}

/** Order a robot sheltering at its workplace back to work. Returns whether the order was taken. */
export function restartWorker(s: GameState, p: Person): boolean {
  if (p.restartIn !== undefined || !orderArrives(s, p)) return false;
  p.restartIn = PEOPLE.shelterRestartSec;
  return true;
}

/**
 * Where a robot takes cover: a building with room. The walk is weighed against how much safer the place is
 * (PEOPLE.shelterDetour); a building outside the threatened areas counts as fully safe.
 */
function findShelter(s: GameState, p: Person): Building | null {
  const need = p.hauling ? 2 : 1; // a helper brings the robot it carries
  const threatened = coverSectors(s);
  let best: Building | null = null;
  let bestScore = Infinity;
  for (const b of s.buildings) {
    if (guestRoom(s, b) < need) continue;
    const pl = plotOf(b);
    const safety = threatened.has(b.sector) ? protection(b) : 1;
    const score = dist(p.x, p.y, pl.x, pl.y) + (1 - safety) * PEOPLE.shelterDetour;
    if (score < bestScore) { bestScore = score; best = b; }
  }
  return best;
}

/** The sector a robot's duties keep it in: its job, else where it stands (damaged ones and helpers too). */
function dutySector(s: GameState, p: Person) {
  const b = p.job && !p.injured && p.pickup === null ? s.buildings.find((x) => x.uid === p.job) : undefined;
  return b ? b.sector : sectorAt(p.x, p.y);
}

/** Do take-cover orders concern this robot? Only in the areas they apply to (see coverSectors). */
export function inCoverArea(s: GameState, p: Person): boolean {
  if (p.inside === 'shelter' || p.dest.kind === 'shelter') return true;
  const threatened = coverSectors(s);
  if (threatened.has(dutySector(s, p))) return true;
  // a helper doesn't walk into a threatened area either, to fetch a robot or to deliver it
  const goal = p.hauling ? s.buildings.find((b) => b.uid === p.dest.uid) : undefined;
  const lying = p.pickup !== null && !p.hauling ? s.people.find((q) => q.id === p.pickup) : undefined;
  return (!!goal && threatened.has(goal.sector)) || (!!lying && threatened.has(sectorAt(lying.x, lying.y)));
}

/** Take cover is a standing order: a robot without signal follows the last one it heard, and the current one once its signal is back. */
const heardCover = (s: GameState, p: Person): boolean => (hasSignal(s, p) ? s.cover : p.noSignal!.cover);

/** Does this robot go to (or stay in) shelter? */
export function mustCover(s: GameState, p: Person): boolean {
  return heardCover(s, p) && inCoverArea(s, p);
}

/** Why a robot remains outside instead of heading to cover under an active order. */
export function coverException(s: GameState, p: Person): 'notThreatened' | 'damaged' | 'emergencyRepair' | 'selectedRepair' | 'noSignal' | null {
  if (!s.cover || p.inside === 'shelter' || p.dest.kind === 'shelter') return null;
  if (!inCoverArea(s, p)) return 'notThreatened';
  if (p.injured) return 'damaged';
  const job = p.job ? s.buildings.find((b) => b.uid === p.job) : undefined;
  if (p.repairReturn && canWork(p)) {
    if (emergencyRepair(job)) return 'emergencyRepair';
    if (p.repairReturn.overrideCover) return 'selectedRepair';
  }
  return mustCover(s, p) ? null : 'noSignal';
}

/** Robots holding or heading to a repair station of this facility. */
const stationHolders = (s: GameState, b: Building) => s.people.filter((q) => q.dest.kind === 'repair' && q.dest.uid === b.uid);

/** Stations free for maintenance: damaged robots in the queue come first. */
const spareStations = (s: GameState, b: Building) => repairStations(b) - stationHolders(s, b).length - repairQueue(s, b).length;

/** The nearest working Repair facility with a station free for this robot's maintenance. */
function findRepairShop(s: GameState, p: Person): Building | undefined {
  return operational(s, 'repair_shop').filter((b) => spareStations(s, b) > 0).sort((a, b) => distTo(p, a) - distTo(p, b))[0];
}

/**
 * Hand out repair stations, once per tick: damaged robots inside, then the queue, then maintenance (robots already
 * inside before those on their way). Beyond a facility's stations (fewer when it is damaged) damaged robots queue and
 * maintenance waits for another one. When the facility stops working everyone leaves, and damaged robots need pickup again.
 */
function allocateStations(s: GameState) {
  for (const b of s.buildings) {
    if (b.type !== 'repair_shop') continue;
    const held = stationHolders(s, b);
    const inside = held.filter((q) => q.injured && q.inside === 'repair').sort((a, c) => a.queuedAt - c.queuedAt);
    const queue = repairQueue(s, b);
    const service = held.filter((q) => !q.injured).sort((a, c) => Number(c.inside === 'repair') - Number(a.inside === 'repair'));
    const works = isActive(b);
    const cap = works ? repairStations(b) : 0;
    [...inside, ...queue, ...service].forEach((q, i) => {
      if (i < cap) {
        if (q.dest.kind === 'queue') { setDest(q, 'repair', b.uid); q.at = b.uid; q.inside = 'repair'; }
        return;
      }
      if (q.dest.kind === 'repair') q.heal = 0;
      if (q.injured && works) setDest(q, 'queue', b.uid); else setDest(q, 'loiter', null);
    });
  }
}

/** Repair stations free for maintenance (nobody holds, heads to or queues for them), across every working Repair facility. */
export function freeStations(s: GameState): number {
  return operational(s, 'repair_shop').reduce((a, b) => a + Math.max(0, spareStations(s, b)), 0);
}

/** Working robots worn past `minWear` with no maintenance order yet and in signal, most worn first. */
export function serviceCandidates(s: GameState, minWear: number = WEAR.safeH): Person[] {
  return s.people.filter((q) => canWork(q) && !q.localShelter && !q.service && q.pickup === null && q.wear >= minWear && hasSignal(s, q)).sort((a, b) => b.wear - a.wear);
}

function setDest(p: Person, kind: Person['dest']['kind'], uid: string | null) {
  if (p.dest.kind === kind && p.dest.uid === uid) return;
  clearLocalShelter(p);
  p.dest = { kind, uid };
  p.at = null;
  p.inside = null;
  p.enterT = 0;
}

/** Where a robot stands when inside/at a building (small ring around the plot centre). */
function slotPos(b: Building, id: number) {
  const pl = plotOf(b);
  const a = (id * 2.399) % (Math.PI * 2);
  return { x: pl.x + Math.cos(a) * 18, y: pl.y + 30 + Math.sin(a) * 10 };
}

/** Give up a rescue; a carried spare goes back where it came from, still charged. */
function dropRescue(s: GameState, p: Person) {
  if (p.carrying) batteryHome(s, p.carrying).spares++;
  p.rescue = null;
  p.carrying = null;
}

function chooseDest(s: GameState, p: Person) {
  const byUid = (uid: string | null) => (uid ? s.buildings.find((b) => b.uid === uid) : undefined);

  const seekShelter = () => {
    const cur = p.dest.kind === 'shelter' ? byUid(p.dest.uid) : undefined;
    if (cur && places(s, cur) > 0 && guestRoom(s, cur) >= 0) return; // keep a place that still stands
    const sh = findShelter(s, p);
    setDest(p, 'shelter', sh ? sh.uid : null); // null: no room anywhere, huddle in place, exposed
  };

  // A station once held is kept: allocateStations keeps every holder within the stations.
  const seekRepair = () => {
    if (p.dest.kind === 'repair' && byUid(p.dest.uid)) return true;
    const c = findRepairShop(s, p);
    if (c) setDest(p, 'repair', c.uid);
    return !!c;
  };

  if (p.service && !standing(s, 'repair_shop').length) p.service = false; // no Repair facility left: order dropped
  const job = byUid(p.job);
  // An emergency repair crew works through the strike; everyone else in the covered areas takes cover.
  if (job && p.repairReturn && emergencyRepair(job)) { setDest(p, 'job', job.uid); return; }
  if (!p.repairReturn?.overrideCover && mustCover(s, p)) {
    // A robot caught carrying a delivery loses that crate when it abandons the route to take cover.
    p.cargo = null;
    seekShelter(); return;
  }
  if (p.rescue !== null) {
    const dead = s.people.find((q) => q.id === p.rescue);
    if (!dead || !(dead.injured ? dead.swapOrder : flat(dead) || dead.swapOrder)) { dropRescue(s, p); }
    else if (p.carrying) { setDest(p, 'deliver', null); return; }
    else {
      const b = nearestSpare(s, p);
      if (b) { setDest(p, 'fetch', b.uid); return; }
      dropRescue(s, p);
    }
  }
  if (p.pickup !== null) {
    const load = s.people.find((q) => q.id === p.pickup);
    const cur = p.dest.kind === 'haul' ? byUid(p.dest.uid) : undefined;
    const shop = cur && isActive(cur) ? cur : nearestFacility(s, p);
    if (shop && load?.injured && p.hauling) { setDest(p, 'haul', shop.uid); return; }
    if (shop && load && !p.hauling && stranded(load)) { setDest(p, 'pickup', null); return; }
    endPickup(p); // nothing to carry any more, or nowhere to take it
  }
  if (p.returning) {
    setDest(p, 'return', batteryHome(s, p.returning.from).uid);
    return;
  }
  if (p.swapOrder && !s.people.some((q) => q.rescue === p.id)) {
    const b = nearestSpare(s, p);
    if (b) { setDest(p, 'fetch', b.uid); return; }
  }
  // Idle robots automatically clear pad crates, one robot per unclaimed crate.
  if (p.cargo && !p.repairReturn) {
    const shelter = byUid(p.dest.uid)?.type === 'main_shelter' ? byUid(p.dest.uid) : s.buildings.find((b) => b.type === 'main_shelter');
    if (shelter) { setDest(p, 'cargo', shelter.uid); return; }
    p.cargo = null;
  }
  if (!p.job && !p.service && !p.chargeOrder && !lowBattery(p)) {
    const pad = padOf(s);
    const claimed = pad && s.people.filter((q) => q !== p && q.dest.kind === 'cargo' && q.dest.uid === pad.uid && q.cargo === null).length;
    if (pad && pad.cargo.length > (claimed ?? 0)) { setDest(p, 'cargo', pad.uid); return; }
  }
  // Charging: plugged in until full. Then back to work, or, if the player sent it (or it has no job), it waits there.
  if (p.dest.kind === 'charge') {
    const st = byUid(p.dest.uid);
    if (st && chargePlugs(st) > 0 && p.battery < 1) return;
    if (p.battery >= 1) {
      if (p.chargeOrder || !p.job) p.parked = p.dest.uid;
      p.chargeOrder = false; p.untilFlat = false;
    }
    setDest(p, 'loiter', null);
  }
  if (p.chargeOrder || (lowBattery(p) && !p.untilFlat)) {
    const c = findCharger(s, p);
    if (c) { setDest(p, 'charge', c.uid); return; } // every plug busy: it keeps going and tries again
  }
  if (job && p.repairReturn) { setDest(p, 'job', job.uid); return; }
  // maintenance: to a Repair facility with a free station; while all are busy it keeps working and waits
  if (p.service && seekRepair()) return;
  if (p.parked) {
    const st = byUid(p.parked);
    if (st && st.hp > 0) { setDest(p, 'loiter', st.uid); return; }
    p.parked = null; // its station is gone: back to work
  }
  if (job) { setDest(p, 'job', job.uid); return; }
  if (p.dest.kind !== 'loiter' || !byUid(p.dest.uid)) setDest(p, 'loiter', null);
}

export function restartPaused(s: GameState, p: Person): boolean {
  if (!heardCover(s, p) || p.repairReturn?.overrideCover) return false;
  const job = s.buildings.find((b) => b.uid === p.job);
  if (p.repairReturn && emergencyRepair(job)) return false;
  const shelter = s.buildings.find((b) => b.uid === p.at);
  const threatened = coverSectors(s);
  return !!(shelter && threatened.has(shelter.sector) || job && threatened.has(job.sector));
}

/** Spend the restart interval protected. Travel and battery drain begin on the next tick. */
function waitInShelter(s: GameState, p: Person, dt: number): boolean {
  if (!p.localShelter || p.inside !== 'shelter' || p.injured || !p.job) return false;
  if (p.restartIn === undefined) return true;
  if (restartPaused(s, p)) return true;
  p.restartIn -= dt;
  if (p.restartIn <= 1e-9) {
    const onSite = p.at === p.job;
    setDest(p, 'job', p.job);
    if (onSite) { p.at = p.job; p.inside = 'work'; }
  }
  return true;
}

export function updatePeople(s: GameState, dt: number, report: Report | null) {
  const main = s.buildings.find((b) => b.type === 'main_shelter')!;
  const hrs = dt / CLOCK.hourSec;
  dispatchRescues(s);
  allocateStations(s);
  for (const p of [...s.people]) {
    // it missed the end of the cover order: its exception to it ends once the signal is back
    if (!s.cover && p.repairReturn?.overrideCover && hasSignal(s, p)) p.repairReturn.overrideCover = false;
    const carried = p.injured && isCarried(s, p);
    if (p.injured) { if (!carried) layDown(s, p); }
    else if (flat(p)) continue; // stands still until a helper brings a spare
    else if (waitInShelter(s, p, dt)) continue;
    else chooseDest(s, p);
    let moving = false;

    // Movement
    let target: { x: number; y: number } | null = null;
    const b = p.dest.uid ? s.buildings.find((x) => x.uid === p.dest.uid) : undefined;
    const dead = p.dest.kind === 'deliver' ? s.people.find((q) => q.id === p.rescue)
      : p.dest.kind === 'pickup' ? s.people.find((q) => q.id === p.pickup) : undefined;
    if (p.injured) target = null; // it can't walk
    else if (b && p.dest.kind !== 'loiter') target = slotPos(b, p.id);
    else if (dead) target = { x: dead.x + 10, y: dead.y };
    else if (p.dest.kind === 'loiter') {
      const pl = plotOf(b ?? main);
      const a = (p.id * 1.7) % (Math.PI * 2);
      target = { x: pl.x + Math.cos(a) * 70, y: pl.y + 70 + Math.sin(a) * 18 };
    }
    if (p.repairReturn && p.repairReturn.delay > 0 && p.dest.kind === 'job') {
      p.repairReturn.delay = Math.max(0, p.repairReturn.delay - dt);
      if (p.repairReturn.delay > 1e-9) target = null;
    }
    if (target && !p.inside) {
      const d = dist(p.x, p.y, target.x, target.y);
      const step = PEOPLE.walkSpeed * dt;
      if (d > step) {
        p.x += ((target.x - p.x) / d) * step;
        p.y += ((target.y - p.y) / d) * step;
        moving = true;
      } else {
        p.x = target.x; p.y = target.y;
        const k = p.dest.kind;
        if ((b && k !== 'loiter') || dead) {
          p.enterT += dt;
          const jobEntry = p.repairReturn?.dest.kind === 'shelter' ? 0 : PEOPLE.jobEntrySec;
          const need = k === 'job' ? jobEntry : k === 'fetch' || k === 'deliver' || k === 'cargo' ? BATTERY.swapSec
            : k === 'pickup' || k === 'haul' ? REPAIR.pickupSec : PEOPLE.shelterEntrySec;
          if (p.enterT >= need) {
            p.enterT = 0;
            if (k === 'fetch' && b) {
              if (b.spares > 0) {
                b.spares--;
                if (p.rescue !== null) p.carrying = b.uid;
                else rechargeSpare(b, swapBattery(p));
              }
              setDest(p, 'loiter', null);
            } else if (k === 'return' && b && p.returning) {
              rechargeSpare(b, p.returning.charge);
              delete p.returning;
              setDest(p, 'loiter', null);
            } else if (k === 'deliver' && dead && p.carrying) {
              p.returning = { from: p.carrying, charge: swapBattery(dead) };
              p.carrying = null; p.rescue = null;
              log(s, t('rescued'), 'good');
              setDest(p, 'loiter', null);
            } else if (k === 'pickup') {
              p.hauling = true;
            } else if (k === 'haul' && b) {
              const load = s.people.find((q) => q.id === p.pickup);
              if (load) joinQueue(s, load, b);
              endPickup(p);
              setDest(p, 'loiter', null);
            } else if (k === 'cargo' && b?.type === 'drone_pad' && !p.cargo) {
              const crate = b.cargo.shift();
              if (crate) { p.cargo = crate; const home = s.buildings.find((x) => x.type === 'main_shelter'); setDest(p, 'cargo', home?.uid ?? null); }
              else setDest(p, 'loiter', null);
            } else if (k === 'cargo' && b?.type === 'main_shelter' && p.cargo) {
              deliverCargo(s, p.cargo); p.cargo = null;
              setDest(p, 'loiter', null);
            } else if (b) {
              p.at = b.uid;
              p.inside = k === 'job' ? 'work' : k === 'shelter' ? 'shelter' : k === 'charge' ? 'charge' : 'repair';
            }
          }
        }
      }
    }

    // The robot it carries goes where it goes, into a shelter too.
    const load = p.hauling ? s.people.find((q) => q.id === p.pickup) : undefined;
    if (load) {
      const covering = p.dest.kind === 'shelter';
      load.x = p.x; load.y = p.y;
      load.dest = covering ? { ...p.dest } : { kind: 'carried', uid: null };
      load.at = covering ? p.at : null;
      load.inside = covering ? p.inside : null;
    }

    // Battery: work drains it fastest, moving less, standing idle a little; parked inside a shelter, nothing.
    if (canWork(p)) {
      const B = BATTERY;
      const rate = p.inside === 'work' ? B.workPerH : p.inside ? 0 : moving ? B.movePerH : B.idlePerH;
      p.battery = Math.max(0, p.battery - (rate * hrs) / B.capacityH);
      if (p.battery <= 0) {
        p.cargo = null; // a stopped robot loses the crate it was carrying
        if (p.carrying) {
          // it carries a charged spare: it uses it, and the rescue goes to someone else
          p.returning = { from: p.carrying, charge: swapBattery(p) }; p.carrying = null; p.rescue = null;
        } else {
          if (p.rescue !== null) dropRescue(s, p);
          endPickup(p);
          if (p.dest.kind === 'fetch') setDest(p, 'loiter', null);
          if (p.inside === 'work') { p.inside = null; p.at = null; } // stops on the spot, next to its building
          log(s, t('batteryFlat'), 'bad');
          continue;
        }
      }
    }

    // Wear: hours of work since the last repair. Past WEAR.safeH, breakdowns become ever more likely.
    if (p.inside === 'work' && canWork(p)) {
      p.wear += hrs * (b && plotOf(b).mountain ? MOUNTAIN.wearMult : 1);
      const over = p.wear - WEAR.safeH;
      if (over > 0 && Math.random() < (WEAR.failPerH + WEAR.growthPerH * over) * hrs) {
        breakDown(s, p);
        continue;
      }
    }

    // At a repair station (the facility runs on its own, slower when damaged): a repair, or maintenance.
    // Left unrepaired, damage may short-circuit the robot (not while it is carried), or it restarts on the spot in the end.
    const station = p.inside === 'repair' ? s.buildings.find((x) => x.uid === p.at) : undefined;
    if (station && isActive(station) && (p.injured || p.service)) {
      const left = (p.injured ? REPAIR.fixSec : REPAIR.serviceSec) - p.heal;
      const work = dt * hpEfficiency(station);
      p.heal += work;
      p.damage *= Math.max(0, 1 - work / left); // goes down evenly, to 0 when the work is done
      if (work >= left) { if (p.injured) fix(s, p, report, true); else finishService(s, p); }
    } else if (p.injured) {
      p.injuredFor += dt;
      if (carried) { p.injuredFor = Math.min(p.injuredFor, REPAIR.fieldFixSec); continue; } // restarts once set down
      p.shortFor += dt;
      if (!p.bleedChecked && p.shortFor >= REPAIR.shortSec) {
        p.bleedChecked = true;
        if (Math.random() < REPAIR.shortChance) { kill(s, p, report); continue; }
      }
      if (p.injuredFor >= REPAIR.fieldFixSec + REPAIR.bootSec) fix(s, p, report, false);
    }
  }
}

export const canCancelCharge = (p: Person) => p.chargeOrder || p.dest.kind === 'charge';
export const canSetUntilFlat = (p: Person) => !p.localShelter && !p.injured && !flat(p) && p.dest.kind !== 'charge';

/** Send a robot to charge (it waits at the station once full), or cancel the order. Returns whether the order was taken. */
export function orderCharge(s: GameState, p: Person, on: boolean): boolean {
  if (on && (p.localShelter || p.injured || p.chargeOrder)) return false;
  if (!orderArrives(s, p)) return false;
  setCharge(p, on);
  return true;
}

function setCharge(p: Person, on: boolean) {
  if (on) rememberOrder(p, 'charge');
  else forgetOrder(p, 'charge');
  if (!on && canCancelCharge(p)) {
    if (p.dest.kind === 'charge') setDest(p, 'loiter', null);
    p.parked = null;
    p.untilFlat = lowBattery(p);
  }
  p.chargeOrder = on && !p.injured;
  if (on) { p.untilFlat = false; p.parked = null; p.swapOrder = false; }
}

/** Keep working until the battery runs out (skip the trip to charge at 20%), or go back to charging at 20%. Returns whether the order was taken. */
export function setUntilFlat(s: GameState, p: Person, on: boolean): boolean {
  if (on && p.untilFlat || !orderArrives(s, p)) return false;
  if (on) {
    rememberOrder(p, 'untilFlat');
    p.chargeOrder = false;
    p.parked = null;
  } else {
    forgetOrder(p, 'untilFlat');
    // An explicit toggle off also clears the setting saved by later battery orders.
    for (const order of p.orders ?? []) {
      if (order.battery) order.battery.untilFlat = false;
    }
  }
  p.untilFlat = on;
  return true;
}

/** A robot waiting at a charging station goes back to its job (or, with none, to the Main Shelter). Returns whether the order was taken. */
export function backToWork(s: GameState, p: Person): boolean {
  if (!orderArrives(s, p)) return false;
  resumeWork(p);
  return true;
}

function resumeWork(p: Person) {
  forgetOrder(p, 'charge');
  p.parked = null; p.chargeOrder = false;
}

/** No damage left, and a new random limit for the next strikes. */
function clearDamage(p: Person) {
  p.damage = 0; p.toughness = rollToughness();
}

/** Maintenance done: damage and wear back to 0, and the robot returns to its job. */
function finishService(s: GameState, p: Person) {
  clearDamage(p);
  forgetOrder(p, 'service');
  p.wear = 0; p.heal = 0; p.service = false;
  p.inside = null; p.at = null;
  log(s, t('serviced'), 'good');
}

/** Order (or cancel) maintenance for a working robot. Needs a standing Repair facility. Returns whether the order was taken. */
export function sendForService(s: GameState, p: Person, on: boolean): boolean {
  if (on && (p.localShelter || p.injured || !standing(s, 'repair_shop').length)) return false;
  if (!orderArrives(s, p)) return false;
  setService(p, on);
  return true;
}

function setService(p: Person, on: boolean) {
  if (on && !p.service) rememberOrder(p, 'service');
  if (!on) forgetOrder(p, 'service');
  p.service = on;
  if (!on && p.inside === 'repair' && !p.injured) { p.inside = null; p.at = null; p.heal = 0; }
}

/** Send the most worn robots for maintenance, as many as there are free repair stations. Returns how many went. */
export function serviceWorn(s: GameState): number {
  const go = serviceCandidates(s).slice(0, freeStations(s));
  return go.filter((p) => sendForService(s, p, true)).length;
}

/** The robot stops working where it is, and drops what it was doing. `canShort`: it may short-circuit later (see REPAIR). */
function knockOut(s: GameState, p: Person, canShort: boolean) {
  if (p.rescue !== null) dropRescue(s, p);
  endPickup(p);
  p.cargo = null;
  p.injured = true; p.damage = 1; p.injuredFor = 0; p.shortFor = 0; p.heal = 0; p.bleedChecked = !canShort;
  layDown(s, p);
}

/** Worn out: the robot breaks down on the job and needs the Repair facility. It never short-circuits (only events destroy robots). */
function breakDown(s: GameState, p: Person) {
  knockOut(s, p, false);
  s.metrics.breakdowns++;
  log(s, t('breakdown'), 'bad');
}

/** Repaired: in the Repair facility its wear is reset too; a field patch takes it down only part of the way. */
function fix(s: GameState, p: Person, report: Report | null, shop: boolean) {
  clearDamage(p);
  p.injured = false; p.heal = 0; p.injuredFor = 0; p.shortFor = 0; p.bleedChecked = false;
  if (shop) p.service = false;
  p.wear = shop ? 0 : Math.min(p.wear, REPAIR.fieldWearH);
  if (p.inside === 'repair') { p.inside = null; p.at = null; }
  if (report) report.people.healed++;
  log(s, t(shop ? 'healed' : 'patched'), 'good');
}

/**
 * One strike pulse on a robot, `risk` being its chance of breaking in it. Damage builds up pulse by pulse and the robot
 * breaks when it is full; one that is already broken can be destroyed instead.
 */
export function strikeRobot(s: GameState, p: Person, risk: number, exposure: 'open' | 'building', severity: number, report: Report | null) {
  if (p.injured) {
    if (Math.random() < risk) injure(s, p, exposure, severity, report);
    return;
  }
  p.damage = Math.min(1, p.damage - Math.log(1 - Math.min(1, risk)) / p.toughness);
  if (p.damage >= 1) injure(s, p, exposure, severity, report);
}

export function injure(s: GameState, p: Person, exposure: 'open' | 'building', severity: number, report: Report | null) {
  if (p.injured) {
    if (Math.random() < INJURY.reinjuryDeathChance) kill(s, p, report);
    return;
  }
  const deathChance = (exposure === 'open' ? INJURY.deathChanceOpen : INJURY.deathChanceBuilding) * severity;
  if (Math.random() < deathChance) { kill(s, p, report); return; }
  knockOut(s, p, true);
  s.metrics.injuries++;
  s.resources.stability -= PRODUCTION.stabilityPerInjury;
  if (report) report.people.injured++;
  log(s, t('injured'), 'bad');
}

export function kill(s: GameState, p: Person, report: Report | null) {
  if (s.people.length <= s.shelter.minSurvivors) {
    // The core crew cannot be wiped out: the robot survives, damaged.
    if (p.injured) { p.damage = 1; p.injuredFor = 0; } else knockOut(s, p, true);
    return;
  }
  if (p.rescue !== null) dropRescue(s, p);
  if (p.returning) rechargeSpare(batteryHome(s, p.returning.from), p.returning.charge);
  s.people = s.people.filter((q) => q !== p);
  for (const q of s.people) if (q.rescue === p.id) dropRescue(s, q);
  s.metrics.deaths++;
  s.resources.stability -= PRODUCTION.stabilityPerDeath;
  if (report) report.people.killed++;
  log(s, t('casualty'), 'bad');
}
