// Damaged robots: pickups by other robots, and the Repair facility's stations and queue.
import { REPAIR } from './config';
import { mustCover } from './cover';
import {
  buildingById,
  clearLocalShelter,
  DestStep,
  dist,
  distTo,
  setDest,
  Stop,
  TurnStep,
} from './dest';
import { t } from './i18n';
import { canHelp, orderArrives } from './orders';
import {
  activeEvents,
  Building,
  coverSectors,
  GameState,
  hpFrac,
  isActive,
  isBuilt,
  isIdle,
  log,
  operational,
  Person,
  sectorAt,
  struckSectors,
  Truck,
} from './state';

/** Repair stations in a Repair facility (fewer when it is damaged). */
export function repairStations(b: Building): number {
  if (b.type !== 'repair_shop' || !isBuilt(b) || b.hp <= 0) return 0;
  return Math.max(1, Math.floor(REPAIR.stations * hpFrac(b)));
}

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
export function endPickup(p: Person) { p.pickup = null; p.hauling = false; }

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
export function layDown(s: GameState, p: Person) {
  const here = s.buildings.some((b) => b.uid === p.dest.uid);
  if (here && (p.dest.kind === 'queue' || (p.dest.kind === 'repair' && p.inside === 'repair'))) return;
  if (p.inside === 'shelter' && s.cover) return;
  clearLocalShelter(p);
  p.dest = { kind: 'loiter', uid: null };
  p.at = null; p.inside = null; p.enterT = 0;
}

/** Robots holding or heading to a repair station of this facility. */
const stationHolders = (s: GameState, b: Building) => s.people.filter((q) => q.dest.kind === 'repair' && q.dest.uid === b.uid);

/** Stations free for maintenance: damaged robots in the queue come first. */
const spareStations = (s: GameState, b: Building) => repairStations(b) - stationHolders(s, b).length - repairQueue(s, b).length;

/** The nearest working Repair facility with a station free for this robot's maintenance. */
export function findRepairShop(s: GameState, p: Person): Building | undefined {
  return operational(s, 'repair_shop').filter((b) => spareStations(s, b) > 0).sort((a, b) => distTo(p, a) - distTo(p, b))[0];
}

/**
 * Hand out repair stations, once per tick: damaged robots inside, then the queue, then maintenance (robots already
 * inside before those on their way). Beyond a facility's stations (fewer when it is damaged) damaged robots queue and
 * maintenance waits for another one. When the facility stops working everyone leaves, and damaged robots need pickup again.
 */
export function allocateStations(s: GameState) {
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

/** On a pickup: to the damaged robot, then with it to a Repair facility. */
export const goOnPickup: DestStep = (s, p) => {
  if (p.pickup === null) return false;
  const load = s.people.find((q) => q.id === p.pickup);
  const cur = p.dest.kind === 'haul' ? buildingById(s, p.dest.uid) : undefined;
  const shop = cur && isActive(cur) ? cur : nearestFacility(s, p);
  if (shop && load?.injured && p.hauling) { setDest(p, 'haul', shop.uid); return true; }
  if (shop && load && !p.hauling && stranded(load)) { setDest(p, 'pickup', null); return true; }
  endPickup(p); // nothing to carry any more, or nowhere to take it
  return false;
};

export const liftRobot: Stop = {
  seconds: () => REPAIR.pickupSec,
  arrive(_s, p) { p.hauling = true; },
};

export const setRobotDown: Stop = {
  seconds: () => REPAIR.pickupSec,
  arrive(s, p, b) {
    if (!b) return;
    const load = s.people.find((q) => q.id === p.pickup);
    if (load) joinQueue(s, load, b);
    endPickup(p);
    setDest(p, 'loiter', null);
  },
};

/** The robot it carries goes where it goes, into a shelter too. */
export const moveLoad: TurnStep = ({ s, p }) => {
  const load = p.hauling ? s.people.find((q) => q.id === p.pickup) : undefined;
  if (load) {
    const covering = p.dest.kind === 'shelter';
    load.x = p.x; load.y = p.y;
    load.dest = covering ? { ...p.dest } : { kind: 'carried', uid: null };
    load.at = covering ? p.at : null;
    load.inside = covering ? p.inside : null;
  }
  return false;
};
