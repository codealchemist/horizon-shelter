// Maintenance of worn robots at a Repair facility.
import { WEAR } from './config';
import { buildingById, DestStep, setDest } from './dest';
import { t } from './i18n';
import { forgetOrder, hasSignal, orderArrives, rememberOrder } from './orders';
import { findRepairShop, freeStations } from './pickup';
import {
  canWork,
  GameState,
  log,
  Person,
  rollToughness,
  standing,
} from './state';

/** Working robots worn past `minWear` with no maintenance order yet and in signal, most worn first. */
export function serviceCandidates(s: GameState, minWear: number = WEAR.safeH): Person[] {
  return s.people.filter((q) => canWork(q) && !q.localShelter && !q.service && q.pickup === null && q.wear >= minWear && hasSignal(s, q)).sort((a, b) => b.wear - a.wear);
}

/** No damage left, and a new random limit for the next strikes. */
export function clearDamage(p: Person) {
  p.damage = 0; p.toughness = rollToughness();
}

/** Maintenance done: damage and wear back to 0, and the robot returns to its job. */
export function finishService(s: GameState, p: Person) {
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

export function setService(p: Person, on: boolean) {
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

/** Maintenance: to a Repair facility with a free station; while all are busy it keeps working and waits. */
export const goToService: DestStep = (s, p) => {
  if (!p.service) return false;
  // A station once held is kept: allocateStations keeps every holder within the stations.
  if (p.dest.kind === 'repair' && buildingById(s, p.dest.uid)) return true;
  const c = findRepairShop(s, p);
  if (c) setDest(p, 'repair', c.uid);
  return !!c;
};

/** No Repair facility left: the order is dropped. */
export const dropService: DestStep = (s, p) => {
  if (p.service && !standing(s, 'repair_shop').length) p.service = false;
  return false;
};
