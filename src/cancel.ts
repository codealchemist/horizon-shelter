// Taking back a robot's latest order, one at a time (the crew list's ×).
import { resumeWork, setCharge } from './batteries';
import { PEOPLE } from './config';
import { dropJob } from './crews';
import { setDest } from './dest';
import { setService } from './maintenance';
import { forgetOrder, orderArrives, OrderKind } from './orders';
import { GameState, Person, RobotOrder } from './state';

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
