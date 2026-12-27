// Jobs and crews: who works where, repair crews, and orders for a whole crew.
import { BUILDINGS, INJURY, PEOPLE } from './config';
import {
  canShelterHere,
  enterLocalShelter,
  guestRoom,
  heardCover,
  mustCover,
} from './cover';
import { injure } from './damage';
import {
  buildingById,
  clearLocalShelter,
  DestStep,
  dist,
  setDest,
} from './dest';
import { forgetOrder, hasSignal, orderArrives, rememberOrder } from './orders';
import {
  Building,
  canWork,
  emergencyRepair,
  GameState,
  isBuilt,
  isIdle,
  lowBattery,
  performance,
  Person,
  plotOf,
  Report,
  rescuing,
} from './state';

/** Workers a building can take right now (a bigger crew is allowed while building or repairing). */
export function workerCap(b: Building): number {
  const max = BUILDINGS[b.type].maxWorkers;
  if (b.repairing) return PEOPLE.buildCrewMax;
  if (!isBuilt(b)) return Math.max(max, PEOPLE.buildCrewMax);
  return max;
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
export function dropJob(s: GameState, p: Person) {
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

/** An emergency repair crew works through the strike; everyone else in the covered areas takes cover. */
export const goToEmergency: DestStep = (s, p) => {
  const job = buildingById(s, p.job);
  if (!job || !p.repairReturn || !emergencyRepair(job)) return false;
  setDest(p, 'job', job.uid);
  return true;
};

export const goToRepair: DestStep = (s, p) => !!p.repairReturn && goToJob(s, p);

export const goToJob: DestStep = (s, p) => {
  const job = buildingById(s, p.job);
  if (job) setDest(p, 'job', job.uid);
  return !!job;
};
