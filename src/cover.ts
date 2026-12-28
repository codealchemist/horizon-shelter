// Taking cover: who the order concerns, where they go, and robots sheltering at their workplace.
import { PEOPLE } from './config';
import { buildingById, DestStep, dist, setDest } from './dest';
import { hasSignal, orderArrives, rememberOrder } from './orders';
import {
  Building,
  canWork,
  coverSectors,
  emergencyRepair,
  GameState,
  Inside,
  occupants,
  Person,
  places,
  plotOf,
  protection,
  sectorAt,
} from './state';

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

/** Places left in a building for robots taking cover: its places, minus those already inside or on the way. */
export function guestRoom(s: GameState, b: Building): number {
  return places(s, b) - reservedAt(s, b.uid, 'shelter');
}

export function canShelterHere(s: GameState, b: Building, p: Person) {
  return p.job === b.uid && p.at === b.uid && p.inside === 'work' && canWork(p) && guestRoom(s, b) > 0;
}

export function enterLocalShelter(p: Person, b: Building) {
  setDest(p, 'shelter', b.uid);
  rememberOrder(p, 'shelter');
  p.at = b.uid;
  p.inside = 'shelter';
  p.localShelter = true;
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
export const heardCover = (s: GameState, p: Person): boolean => (hasSignal(s, p) ? s.cover : p.noSignal!.cover);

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

export function restartPaused(s: GameState, p: Person): boolean {
  if (!heardCover(s, p) || p.repairReturn?.overrideCover) return false;
  const job = s.buildings.find((b) => b.uid === p.job);
  if (p.repairReturn && emergencyRepair(job)) return false;
  const shelter = s.buildings.find((b) => b.uid === p.at);
  const threatened = coverSectors(s);
  return !!(shelter && threatened.has(shelter.sector) || job && threatened.has(job.sector));
}

/** Spend the restart interval protected. Travel and battery drain begin on the next tick. */
export function waitInShelter(s: GameState, p: Person, dt: number): boolean {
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

/** Take cover: keep a place that still stands, else find one. With no room anywhere it huddles in place, exposed. */
export const seekCover: DestStep = (s, p) => {
  if (p.repairReturn?.overrideCover || !mustCover(s, p)) return false;
  // A robot caught carrying a delivery loses that crate when it abandons the route to take cover.
  p.cargo = null;
  const cur = p.dest.kind === 'shelter' ? buildingById(s, p.dest.uid) : undefined;
  if (!cur || places(s, cur) <= 0 || guestRoom(s, cur) < 0) setDest(p, 'shelter', findShelter(s, p)?.uid ?? null);
  return true;
};
