// Truck depots and their solar trucks: building them, answering damaged robots' signals, and driving. Runs in Node (no DOM).
import {
  CLOCK,
  REPAIR,
  SectorId,
  SECTORS,
  TRUCKS,
} from './config';
import { t } from './i18n';
import { joinQueue, nearestFacility, needPickup, stranded } from './pickup';
import {
  activeEvents,
  Building,
  GameState,
  isActive,
  log,
  operational,
  plotOf,
  regionAt,
  sectorAt,
  sectorRects,
  standing,
  struckSectors,
  Truck,
  truckCost,
} from './state';

interface Spot { x: number; y: number }
const dist = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

/** The zone a building stands in (a region's id, or null for the starting land). */
const zoneOf = (b: Building) => plotOf(b).region ?? null;
/** The trucks serving this depot's zone. */
export const trucksOf = (s: GameState, depot: Building) => s.trucks.filter((tr) => tr.zone === zoneOf(depot));

/** Damaged robots in this depot's zone still waiting for a truck or a helper, the longest waiting first. */
export const signalsFor = (s: GameState, depot: Building) =>
  needPickup(s).filter((p) => !p.inside && (regionAt(p.x, p.y)?.id ?? null) === zoneOf(depot));

/** Working depots build their trucks, one at a time (slower when power is short, like the Robot factory). */
export function updateDepots(s: GameState, dt: number, powerRatio: number) {
  for (const b of operational(s, 'truck_depot')) {
    if (b.make < 0) {
      if (trucksOf(s, b).length >= TRUCKS.perDepot || s.resources.materials < truckCost(s)) continue;
      s.resources.materials -= truckCost(s);
      b.make = 0;
    }
    b.make += (dt / (TRUCKS.buildH * CLOCK.hourSec)) * powerRatio;
    if (b.make < 1) continue;
    b.make = -1;
    // trucks are never removed, so the count gives the next id
    const tr: Truck = { id: s.trucks.length + 1, zone: zoneOf(b), x: 0, y: 0, pickup: null, hauling: false, to: null, liftT: 0, waiting: false };
    s.trucks.push(tr);
    Object.assign(tr, homeSpot(s, tr));
    log(s, `🚚 ${t('truck.built')}`, 'good');
  }
}

/** The depot a truck parks at, if one stands in its zone. */
const depotOf = (s: GameState, tr: Truck) => standing(s, 'truck_depot').find((b) => zoneOf(b) === tr.zone);

/** Its parking lane in front of the depot (they match the lanes of the model, art/buildings.py). */
function homeSpot(s: GameState, tr: Truck): Spot | null {
  const depot = depotOf(s, tr);
  if (!depot) return null;
  const { x, y } = plotOf(depot);
  return { x: x + (trucksOf(s, depot).indexOf(tr) === 0 ? -35 : 4), y: y + 21 };
}

/** Where a truck sets a robot down: in front of the facility, side by side with the ones queueing there. */
function dropSpot(shop: Building, id: number): Spot {
  const { x, y } = plotOf(shop);
  return { x: x + ((id % 5) - 2) * 16, y: y + 58 };
}

/** Standing in its lane at the depot, with nowhere to go. */
export function isParked(s: GameState, tr: Truck): boolean {
  const home = homeSpot(s, tr);
  return tr.pickup === null && !!home && dist(tr, home) < 1;
}

/** Send free trucks to the robots signalling in their zone. Struck areas wait: a truck there, or a robot there, is not picked. */
function answerSignals(s: GameState, struck: Set<SectorId>) {
  if (!operational(s, 'repair_shop').length) return;
  for (const depot of s.buildings) {
    if (depot.type !== 'truck_depot' || !isActive(depot)) continue;
    const free = trucksOf(s, depot).filter((tr) => tr.pickup === null && !struck.has(sectorAt(tr.x, tr.y)));
    if (!free.length) continue;
    for (const p of signalsFor(s, depot)) {
      if (struck.has(sectorAt(p.x, p.y))) continue;
      const tr = free.sort((a, b) => dist(a, p) - dist(b, p)).shift();
      if (!tr) break;
      tr.pickup = p.id;
      log(s, `🚚 ${t('truck.sent').replace('{n}', String(p.id))}`, 'info');
    }
  }
}

/** The nearest point outside the struck areas, or null when everything is struck. */
function wayOut(from: Spot, struck: Set<SectorId>): Spot | null {
  const inset = 5; // clear of the edge, which two areas share
  const clamp = (v: number, start: number, size: number) => Math.min(start + size - inset, Math.max(start + inset, v));
  return SECTORS.filter((sec) => !struck.has(sec)).flatMap(sectorRects)
    .map((r) => ({ x: clamp(from.x, r.x, r.w), y: clamp(from.y, r.y, r.h) }))
    .sort((a, b) => dist(a, from) - dist(b, from))[0] ?? null;
}

/** The trip is over (or given up): a robot still on the truck is set down where it stands. */
function endTrip(tr: Truck) { tr.pickup = null; tr.hauling = false; tr.to = null; tr.liftT = 0; }

/** Drive `step` units toward a spot, but never into a struck area. Returns true once there. */
function drive(tr: Truck, to: Spot, step: number, struck: Set<SectorId>): boolean {
  const d = dist(tr, to);
  const k = d > step ? step / d : 1;
  const next = { x: tr.x + (to.x - tr.x) * k, y: tr.y + (to.y - tr.y) * k };
  tr.waiting = struck.has(sectorAt(next.x, next.y));
  if (tr.waiting) return false;
  Object.assign(tr, next);
  return k === 1;
}

/** Trucks answer signals and drive: to the damaged robot, with it to a Repair facility, then back to their depot. */
export function updateTrucks(s: GameState, dt: number) {
  if (!s.trucks.length) return;
  const struck = struckSectors(activeEvents(s));
  answerSignals(s, struck);
  const step = TRUCKS.speed * dt;
  for (const tr of s.trucks) {
    const load = s.people.find((p) => p.id === tr.pickup);
    const shop = operational(s, 'repair_shop').find((b) => b.uid === tr.to) ?? (load && nearestFacility(s, tr));
    // the robot is gone, repaired itself, or there is nowhere to take it
    if (!load || !shop || !(tr.hauling ? load.injured : stranded(load))) endTrip(tr);

    const goal = tr.pickup === null ? homeSpot(s, tr) : tr.hauling ? dropSpot(shop!, load!.id) : { x: load!.x, y: load!.y };
    if (!goal || isParked(s, tr)) tr.waiting = false;
    else if (struck.has(sectorAt(tr.x, tr.y))) {
      // caught inside when the strike began: out by the shortest way, then wait
      const out = wayOut(tr, struck);
      if (out) drive(tr, out, step, new Set());
      tr.waiting = true;
    } else if (drive(tr, goal, step, struck) && tr.pickup !== null) {
      tr.liftT += dt;
      if (tr.liftT >= REPAIR.pickupSec) {
        tr.liftT = 0;
        if (tr.hauling) { joinQueue(s, load!, shop!); endTrip(tr); }
        else tr.hauling = true;
      }
    }
    if (tr.hauling && load) {
      tr.to = shop!.uid; // another one, if the first stopped working
      load.x = tr.x; load.y = tr.y;
      load.dest = { kind: 'carried', uid: null };
      load.at = null; load.inside = null;
    }
  }
}
