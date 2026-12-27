// Batteries: spares, charging plugs and orders, and rescues of robots that ran flat.
import { BATTERY, CLOCK, PEOPLE } from './config';
import { mustCover } from './cover';
import {
  buildingById,
  DestStep,
  dist,
  setDest,
  Stop,
  TurnStep,
} from './dest';
import { t } from './i18n';
import { canHelp, forgetOrder, orderArrives, rememberOrder } from './orders';
import { endPickup } from './pickup';
import {
  Building,
  canWork,
  flat,
  GameState,
  isActive,
  isBuilt,
  log,
  lowBattery,
  Person,
  plotOf,
} from './state';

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

export function batteryHome(s: GameState, from: string) {
  return s.buildings.find((x) => x.uid === from && x.hp > 0) ?? s.buildings.find((x) => x.type === 'main_shelter')!;
}

export function rechargeSpare(b: Building, charge: number) {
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

/**
 * Send helpers to robots whose battery ran out: an idle robot if there is one, else the nearest worker (not an
 * emergency crew, not under a take-cover order, not out of signal). It fetches a charged spare, carries it over and swaps it in.
 */
export function dispatchRescues(s: GameState) {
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

/** Give up a rescue; a carried spare goes back where it came from, still charged. */
export function dropRescue(s: GameState, p: Person) {
  if (p.carrying) batteryHome(s, p.carrying).spares++;
  p.rescue = null;
  p.carrying = null;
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

export function setCharge(p: Person, on: boolean) {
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

export function resumeWork(p: Person) {
  forgetOrder(p, 'charge');
  p.parked = null; p.chargeOrder = false;
}

/** On a rescue: fetch a spare, then carry it to the flat robot. */
export const goOnRescue: DestStep = (s, p) => {
  if (p.rescue === null) return false;
  const dead = s.people.find((q) => q.id === p.rescue);
  if (dead && (dead.injured ? dead.swapOrder : flat(dead) || dead.swapOrder)) {
    if (p.carrying) { setDest(p, 'deliver', null); return true; }
    const b = nearestSpare(s, p);
    if (b) { setDest(p, 'fetch', b.uid); return true; }
  }
  dropRescue(s, p);
  return false;
};

/** After a rescue: bring the old battery back. */
export const returnBattery: DestStep = (s, p) => {
  if (!p.returning) return false;
  setDest(p, 'return', batteryHome(s, p.returning.from).uid);
  return true;
};

/** Ordered to swap its battery: to the nearest spare, unless a helper is bringing one. */
export const goSwap: DestStep = (s, p) => {
  if (!p.swapOrder || s.people.some((q) => q.rescue === p.id)) return false;
  const b = nearestSpare(s, p);
  if (b) setDest(p, 'fetch', b.uid);
  return !!b;
};

/** Charging: plugged in until full. Then back to work, or, if the player sent it (or it has no job), it waits there. */
export const goCharge: DestStep = (s, p) => {
  if (p.dest.kind === 'charge') {
    const st = buildingById(s, p.dest.uid);
    if (st && chargePlugs(st) > 0 && p.battery < 1) return true;
    if (p.battery >= 1) {
      if (p.chargeOrder || !p.job) p.parked = p.dest.uid;
      p.chargeOrder = false; p.untilFlat = false;
    }
    setDest(p, 'loiter', null);
  }
  if (!p.chargeOrder && (!lowBattery(p) || p.untilFlat)) return false;
  const c = findCharger(s, p);
  if (c) setDest(p, 'charge', c.uid); // every plug busy: it keeps going and tries again
  return !!c;
};

/** Waiting by the station where it charged. */
export const waitParked: DestStep = (s, p) => {
  if (!p.parked) return false;
  const st = buildingById(s, p.parked);
  if (st && st.hp > 0) { setDest(p, 'loiter', st.uid); return true; }
  p.parked = null; // its station is gone: back to work
  return false;
};

/** At a spare: take it, to carry it to a flat robot or for itself. */
export const fetchSpare: Stop = {
  seconds: () => BATTERY.swapSec,
  arrive(_s, p, b) {
    if (b && b.spares > 0) {
      b.spares--;
      if (p.rescue !== null) p.carrying = b.uid;
      else rechargeSpare(b, swapBattery(p));
    }
    setDest(p, 'loiter', null);
  },
};

/** At the flat robot: swap its battery, and keep the old one to bring back. */
export const deliverSpare: Stop = {
  seconds: () => BATTERY.swapSec,
  arrive(s, p, _b, dead) {
    if (!dead || !p.carrying) return;
    p.returning = { from: p.carrying, charge: swapBattery(dead) };
    p.carrying = null; p.rescue = null;
    log(s, t('rescued'), 'good');
    setDest(p, 'loiter', null);
  },
};

export const putBatteryBack: Stop = {
  seconds: () => PEOPLE.shelterEntrySec,
  arrive(_s, p, b) {
    if (!b || !p.returning) return;
    rechargeSpare(b, p.returning.charge);
    delete p.returning;
    setDest(p, 'loiter', null);
  },
};

/** Battery: work drains it fastest, moving less, standing idle a little; parked inside a shelter, nothing. */
export const drainBattery: TurnStep = ({ s, p, hrs, moving }) => {
  if (!canWork(p)) return false;
  const B = BATTERY;
  const rate = p.inside === 'work' ? B.workPerH : p.inside ? 0 : moving ? B.movePerH : B.idlePerH;
  p.battery = Math.max(0, p.battery - (rate * hrs) / B.capacityH);
  if (p.battery > 0) return false;
  p.cargo = null; // a stopped robot loses the crate it was carrying
  if (p.carrying) {
    // it carries a charged spare: it uses it, and the rescue goes to someone else
    p.returning = { from: p.carrying, charge: swapBattery(p) }; p.carrying = null; p.rescue = null;
    return false;
  }
  if (p.rescue !== null) dropRescue(s, p);
  endPickup(p);
  if (p.dest.kind === 'fetch') setDest(p, 'loiter', null);
  if (p.inside === 'work') { p.inside = null; p.at = null; } // stops on the spot, next to its building
  log(s, t('batteryFlat'), 'bad');
  return true;
};
