// Damage: strikes, breakdowns, repairs, and robots destroyed.
import { batteryHome, dropRescue, rechargeSpare } from './batteries';
import {
  INJURY,
  MOUNTAIN,
  PRODUCTION,
  REPAIR,
  WEAR,
} from './config';
import { buildingById, TurnStep } from './dest';
import { t } from './i18n';
import { clearDamage, finishService } from './maintenance';
import { endPickup, layDown } from './pickup';
import {
  canWork,
  GameState,
  hpEfficiency,
  isActive,
  log,
  Person,
  plotOf,
  Report,
} from './state';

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

/** Wear: hours of work since the last repair. Past WEAR.safeH, breakdowns become ever more likely. */
export const wearOut: TurnStep = ({ s, p, b, hrs }) => {
  if (p.inside !== 'work' || !canWork(p)) return false;
  p.wear += hrs * (b && plotOf(b).mountain ? MOUNTAIN.wearMult : 1);
  const over = p.wear - WEAR.safeH;
  if (over <= 0 || Math.random() >= (WEAR.failPerH + WEAR.growthPerH * over) * hrs) return false;
  breakDown(s, p);
  return true;
};

/** At a repair station (the facility runs on its own, slower when damaged): a repair, or maintenance. */
export const getRepaired: TurnStep = ({ s, p, dt, report }) => {
  const station = p.inside === 'repair' ? buildingById(s, p.at) : undefined;
  if (!station || !isActive(station) || !(p.injured || p.service)) return false;
  const left = (p.injured ? REPAIR.fixSec : REPAIR.serviceSec) - p.heal;
  const work = dt * hpEfficiency(station);
  p.heal += work;
  p.damage *= Math.max(0, 1 - work / left); // goes down evenly, to 0 when the work is done
  if (work >= left) { if (p.injured) fix(s, p, report, true); else finishService(s, p); }
  return true;
};

/** Left unrepaired, damage may short-circuit the robot (not while it is carried), or it restarts on the spot in the end. */
export const lieDamaged: TurnStep = ({ s, p, dt, report, carried }) => {
  if (!p.injured) return false;
  p.injuredFor += dt;
  if (carried) { p.injuredFor = Math.min(p.injuredFor, REPAIR.fieldFixSec); return true; } // restarts once set down
  p.shortFor += dt;
  if (!p.bleedChecked && p.shortFor >= REPAIR.shortSec) {
    p.bleedChecked = true;
    if (Math.random() < REPAIR.shortChance) { kill(s, p, report); return true; }
  }
  if (p.injuredFor >= REPAIR.fieldFixSec + REPAIR.bootSec) fix(s, p, report, false);
  return true;
};
