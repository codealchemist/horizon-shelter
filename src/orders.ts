// Orders to robots: lost signal (every order must pass `orderArrives`), the orders each robot remembers, and who can be
// sent to help.
import { BATTERY, SIGNAL } from './config';
import { t } from './i18n';
import {
  activeEvents,
  canWork,
  emergencyRepair,
  GameState,
  log,
  Person,
  rescuing,
  RobotOrder,
  sectorAt,
  struckSectors,
} from './state';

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

export type OrderKind = RobotOrder['kind'];

export function rememberOrder(p: Person, kind: OrderKind) {
  const battery = ['charge', 'spare', 'untilFlat'].includes(kind)
    ? { chargeOrder: p.chargeOrder, parked: p.parked, untilFlat: p.untilFlat, swapOrder: p.swapOrder }
    : undefined;
  (p.orders ??= []).push({ kind, battery });
}

export function forgetOrder(p: Person, ...kinds: OrderKind[]) {
  if (p.orders) p.orders = p.orders.filter((order) => !kinds.includes(order.kind));
}

/** Able to go and help another robot: in signal, enough battery, not helping already, swapping its battery, charging, in maintenance, on a repair crew or sheltering at work. */
export function canHelp(s: GameState, p: Person): boolean {
  return canWork(p) && hasSignal(s, p) && !rescuing(p) && !p.swapOrder && !p.repairReturn && !p.localShelter && p.battery >= BATTERY.helperMin
    && p.dest.kind !== 'charge' && p.dest.kind !== 'repair' && !emergencyRepair(s.buildings.find((b) => b.uid === p.job));
}
