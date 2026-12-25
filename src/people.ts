// Robots: jobs, cover, batteries (charging and rescues), wear and breakdowns, pickups and repairs, and drone deliveries.
// The code still calls them people (`Person`, `s.people`).
import { BATTERY, BUILDINGS, CLOCK, DEFENSE, DRONES, INJURY, MOUNTAIN, PEOPLE, PRODUCTION, REPAIR, WEAR } from './config';
import { t } from './i18n';
import {
  activeEvents, batteryStock, Building, canWork, Inside, Cargo, coverSectors, emergencyRepair, flat, GameState, hpEfficiency, hpFrac, isActive, isBuilt,
  isIdle, log, lowBattery, materialCap, operational, occupants, padOf, padOpen, performance, Person, places, plotOf, protection, Report, rollToughness,
  sectorAt, standing, struckSectors, Truck,
} from './state';

const rand = ([a, b]: [number, number]) => a + Math.random() * (b - a);

// ── Capacities ──────────────────────────────────────────────────────────────

/** Workers a building can take right now (a bigger crew is allowed while building or repairing). */
export function workerCap(b: Building): number {
  const max = BUILDINGS[b.type].maxWorkers;
  if (!isBuilt(b) || b.repairing) return Math.max(max, PEOPLE.buildCrewMax);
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
  const notThreatened = exceptions.filter((reason) => reason === 'notThreatened').length;
  const emergencyCrews = exceptions.filter((reason) => reason === 'emergencyRepair').length;
  const damaged = exceptions.filter((reason) => reason === 'damaged').length;
  return {
    sheltered, incoming, places: placesCount, out,
    notThreatened, emergencyCrews, damaged, noRoom: Math.max(0, out - notThreatened - emergencyCrews - damaged),
  };
}

// ── Jobs ────────────────────────────────────────────────────────────────────

function dist(ax: number, ay: number, bx: number, by: number) { return Math.hypot(ax - bx, ay - by); }
/** How far a robot is from a building. */
function distTo(p: { x: number; y: number }, b: Building) { const pl = plotOf(b); return dist(p.x, p.y, pl.x, pl.y); }

export function assignJob(s: GameState, b: Building): boolean {
  if (b.workers >= workerCap(b)) return false;
  const p0 = plotOf(b);
  // Charged robots first, then the nearest.
  const p = s.people
    .filter(isIdle)
    .sort((a, c) => Number(lowBattery(a)) - Number(lowBattery(c)) || dist(a.x, a.y, p0.x, p0.y) - dist(c.x, c.y, p0.x, p0.y))[0];
  if (!p) return false;
  p.job = b.uid;
  b.workers++;
  return true;
}

export function unassignJob(s: GameState, b: Building): boolean {
  // Prefer one that is not on site yet.
  const crew = s.people.filter((p) => p.job === b.uid);
  const p = crew.find((q) => !(q.at === b.uid && q.inside === 'work')) ?? crew[0];
  if (!p) return false;
  p.job = null;
  b.workers--;
  return true;
}

/** Drop workers above the building's current cap (e.g. construction crew after completion). */
export function trimCrew(s: GameState, b: Building) {
  while (b.workers > workerCap(b) && unassignJob(s, b)) { /* loop */ }
}

/** Free every robot tied to a building that no longer exists. Robots inside are thrown into the open. */
export function evacuate(s: GameState, b: Building, report: Report | null) {
  for (const p of [...s.people]) {
    if (p.job === b.uid) p.job = null;
    if (p.dest.uid === b.uid) p.dest = { kind: 'loiter', uid: null };
    if (p.at === b.uid) {
      p.at = null; p.inside = null;
      if (Math.random() < INJURY.collapseInjuryChance) injure(s, p, 'building', 1, report);
    }
  }
}

/** Recount crews. `present` = workers on site and able to work; `output` = their summed performance (low batteries do less). */
export function syncBuildings(s: GameState) {
  for (const b of s.buildings) { b.workers = 0; b.present = 0; b.output = 0; }
  const byUid = new Map(s.buildings.map((b) => [b.uid, b]));
  for (const p of s.people) {
    if (!p.job) continue;
    const b = byUid.get(p.job);
    if (!b) { p.job = null; continue; }
    b.workers++;
    if (canWork(p) && p.at === b.uid && p.inside === 'work') { b.present++; b.output += performance(p.battery); }
  }
}

/** Take one robot off its job. */
export function releasePerson(s: GameState, p: Person) {
  const b = p.job ? s.buildings.find((x) => x.uid === p.job) : undefined;
  p.job = null;
  if (b) b.workers = Math.max(0, b.workers - 1);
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

/** An empty battery goes back to recharge where its spare came from (or the Main Shelter if that is gone). */
function returnEmpty(s: GameState, from: string | null) {
  const b = s.buildings.find((x) => x.uid === from && x.hp > 0) ?? s.buildings.find((x) => x.type === 'main_shelter')!;
  b.charging.push(BATTERY.rechargeH);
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

/** Able to go and help another robot: enough battery, not helping already, charging, in maintenance or on an emergency crew. */
function canHelp(s: GameState, p: Person): boolean {
  return canWork(p) && p.rescue === null && p.pickup === null && p.battery >= BATTERY.helperMin
    && p.dest.kind !== 'charge' && p.dest.kind !== 'repair' && !emergencyRepair(s.buildings.find((b) => b.uid === p.job));
}

/**
 * Send helpers to robots whose battery ran out: an idle robot if there is one, else the nearest worker (not an
 * emergency crew, not under a take-cover order). It fetches a charged spare, carries it over and swaps it in.
 */
function dispatchRescues(s: GameState) {
  const taken = new Set(s.people.map((p) => p.rescue).filter((id): id is number => id !== null));
  for (const dead of s.people) {
    if (!flat(dead) || dead.injured || taken.has(dead.id) || mustCover(s, dead)) continue; // a damaged one is carried off instead
    if (!s.buildings.some((b) => freeSpares(s, b) > 0)) return; // no spare anywhere: wait for one to recharge
    const helper = s.people
      .filter((p) => canHelp(s, p) && !mustCover(s, p))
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

/** Send a robot to carry a damaged one to a Repair facility. Needs a working one. */
export function sendPickup(s: GameState, p: Person, helper: Person | undefined): boolean {
  if (!helper || !canHelp(s, helper) || !stranded(p) || helperOf(s, p) || truckFor(s, p) || !operational(s, 'repair_shop').length) return false;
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

/** Take a robot out of the repair queue: it needs pickup again. */
export function leaveQueue(p: Person) {
  if (p.dest.kind === 'queue') setDest(p, 'loiter', null);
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
 * Each landing stores a crate; stock changes only after a robot carries it to the Main Shelter.
 */
export function updateDrones(s: GameState, calm: boolean) {
  const D = s.drones;
  const pad = padOf(s);
  if (!pad) { D.nextAt = null; return; }
  if (D.nextAt === null) {
    if (!padOpen(s)) return;
    D.nextAt = s.time + rand(D.deliveries === 0 ? DRONES.firstH : DRONES.intervalH) * CLOCK.hourSec;
    return;
  }
  // Drones wait for a clear sky, and for the pad's own area to be out of a take-cover order.
  if (s.time < D.nextAt || !padOpen(s) || !calm || (s.cover && coverSectors(s).has(pad.sector))) return;
  const cargo = neededCargo(s);
  pad.cargo.push(cargo);
  D.deliveries++;
  D.landedAt = s.time;
  D.last = cargo;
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

/** Under a take-cover order, does this robot go to shelter? Only in the areas it covers (see coverSectors). */
export function mustCover(s: GameState, p: Person): boolean {
  if (!s.cover) return false;
  if (p.inside === 'shelter' || p.dest.kind === 'shelter') return true;
  const threatened = coverSectors(s);
  if (threatened.has(dutySector(s, p))) return true;
  // a helper doesn't walk into a threatened area either, to fetch a robot or to deliver it
  const goal = p.hauling ? s.buildings.find((b) => b.uid === p.dest.uid) : undefined;
  const lying = p.pickup !== null && !p.hauling ? s.people.find((q) => q.id === p.pickup) : undefined;
  return (!!goal && threatened.has(goal.sector)) || (!!lying && threatened.has(sectorAt(lying.x, lying.y)));
}

/** Why a robot remains outside instead of heading to cover under an active order. */
export function coverException(s: GameState, p: Person): 'notThreatened' | 'emergencyRepair' | 'damaged' | null {
  if (!s.cover || p.inside === 'shelter' || p.dest.kind === 'shelter') return null;
  if (!mustCover(s, p)) return 'notThreatened';
  if (p.injured) return 'damaged';
  const job = p.job ? s.buildings.find((b) => b.uid === p.job) : undefined;
  return !flat(p) && emergencyRepair(job) ? 'emergencyRepair' : null;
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

/** Working robots worn past `minWear` with no maintenance order yet, most worn first. */
export function serviceCandidates(s: GameState, minWear: number = WEAR.safeH): Person[] {
  return s.people.filter((q) => canWork(q) && !q.service && q.pickup === null && q.wear >= minWear).sort((a, b) => b.wear - a.wear);
}

function setDest(p: Person, kind: Person['dest']['kind'], uid: string | null) {
  if (p.dest.kind === kind && p.dest.uid === uid) return;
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
  if (p.carrying) {
    const b = s.buildings.find((x) => x.uid === p.carrying && x.hp > 0) ?? s.buildings.find((x) => x.type === 'main_shelter')!;
    b.spares++;
  }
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
  if (job && emergencyRepair(job) && p.pickup === null) { setDest(p, 'job', job.uid); return; }
  if (mustCover(s, p)) {
    // A robot caught carrying a delivery loses that crate when it abandons the route to take cover.
    p.cargo = null;
    seekShelter(); return;
  }
  if (p.rescue !== null) {
    const dead = s.people.find((q) => q.id === p.rescue);
    if (!dead || !flat(dead) || dead.injured) { dropRescue(s, p); }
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
  // Idle robots automatically clear pad crates, one robot per unclaimed crate.
  if (p.cargo) {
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
  // maintenance: to a Repair facility with a free station; while all are busy it keeps working and waits
  if (p.service && seekRepair()) return;
  if (p.parked) {
    const st = byUid(p.parked);
    if (st && st.hp > 0) { setDest(p, 'loiter', st.uid); return; }
    p.parked = null; // its station is gone: back to work
  }
  if (job) { setDest(p, 'job', job.uid); return; }
  setDest(p, 'loiter', null); // idle: parks by the Main Shelter
}

export function updatePeople(s: GameState, dt: number, report: Report | null) {
  const main = s.buildings.find((b) => b.type === 'main_shelter')!;
  const hrs = dt / CLOCK.hourSec;
  dispatchRescues(s);
  allocateStations(s);
  for (const p of [...s.people]) {
    const carried = p.injured && isCarried(s, p);
    if (p.injured) { if (!carried) layDown(s, p); }
    else if (flat(p)) continue; // stands still until a helper brings a spare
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
          const need = k === 'job' ? PEOPLE.jobEntrySec : k === 'fetch' || k === 'deliver' || k === 'cargo' ? BATTERY.swapSec
            : k === 'pickup' || k === 'haul' ? REPAIR.pickupSec : PEOPLE.shelterEntrySec;
          if (p.enterT >= need) {
            p.enterT = 0;
            if (k === 'fetch' && b) {
              if (b.spares > 0) { b.spares--; p.carrying = b.uid; }
              setDest(p, 'loiter', null);
            } else if (k === 'deliver' && dead) {
              dead.battery = 1; dead.untilFlat = false;
              returnEmpty(s, p.carrying);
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
          p.battery = 1; returnEmpty(s, p.carrying); p.carrying = null; p.rescue = null;
        } else {
          if (p.rescue !== null) dropRescue(s, p);
          endPickup(p);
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
export const canSetUntilFlat = (p: Person) => !p.injured && !flat(p) && p.dest.kind !== 'charge';

/** Send a robot to charge (it waits at the station once full), or cancel the order. */
export function orderCharge(p: Person, on: boolean) {
  if (!on && canCancelCharge(p)) {
    if (p.dest.kind === 'charge') setDest(p, 'loiter', null);
    p.parked = null;
    p.untilFlat = lowBattery(p);
  }
  p.chargeOrder = on && !p.injured;
  if (on) { p.untilFlat = false; p.parked = null; }
}

/** Keep working until the battery runs out (skip the trip to charge at 20%), or go back to charging at 20%. */
export function setUntilFlat(p: Person, on: boolean) {
  p.untilFlat = on;
  if (on) { p.chargeOrder = false; p.parked = null; }
}

/** A robot waiting at a charging station goes back to its job (or, with none, to the Main Shelter). */
export function backToWork(p: Person) {
  p.parked = null; p.chargeOrder = false;
}

/** No damage left, and a new random limit for the next strikes. */
function clearDamage(p: Person) {
  p.damage = 0; p.toughness = rollToughness();
}

/** Maintenance done: damage and wear back to 0, and the robot returns to its job. */
function finishService(s: GameState, p: Person) {
  clearDamage(p);
  p.wear = 0; p.heal = 0; p.service = false;
  p.inside = null; p.at = null;
  log(s, t('serviced'), 'good');
}

/** Order (or cancel) maintenance for a working robot. Needs a standing Repair facility. */
export function sendForService(s: GameState, p: Person, on: boolean): boolean {
  if (on && (p.injured || !standing(s, 'repair_shop').length)) return false;
  p.service = on;
  if (!on && p.inside === 'repair') { p.inside = null; p.at = null; p.heal = 0; }
  return true;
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
  s.people = s.people.filter((q) => q !== p);
  for (const q of s.people) if (q.rescue === p.id) dropRescue(s, q);
  s.metrics.deaths++;
  s.resources.stability -= PRODUCTION.stabilityPerDeath;
  if (report) report.people.killed++;
  log(s, t('casualty'), 'bad');
}
