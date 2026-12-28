import { chargePlugs } from './batteries';
import {
  BATTERY,
  BUILDINGS,
  BuildingType,
  COOP,
  FACTORY,
  MOUNTAIN,
  SectorId,
  TechId,
  TECHS,
  TRUCKS,
  WEAR,
} from './config';
import { assignJob, unassignJob, workerCap } from './crews';
import { coverageAt, defenseRadius } from './domes';
import { t } from './i18n';
import { sendForService, serviceCandidates } from './maintenance';
import { freeStations, sendPickups } from './pickup';
import { inMountains, Region } from './regions';
import {
  build,
  canBuildInZone,
  claimLand,
  energy,
  forecast,
  repair,
  repairCost,
  setCover,
  startResearch,
  techAvailable,
  underStrike,
  wavesSurvived,
} from './sim';
import {
  activeEvents,
  buildingAtPlot,
  GameState,
  idleWorkers,
  isBuilt,
  log,
  materialCap,
  Plot,
  plotBuildCost,
  plotOf,
  PLOTS,
  standing,
  totalPlaces,
} from './state';

/** Preferred sectors per building type (first free plot wins). */
const PREFERRED: Record<BuildingType, SectorId[]> = {
  main_shelter: ['center'],
  extractor: ['lowlands', 'center', 'north_ridge', 'perimeter'],
  generator: ['north_ridge', 'center', 'perimeter', 'lowlands'],
  warehouse: ['center', 'north_ridge', 'perimeter', 'lowlands'],
  engineering: ['center', 'north_ridge', 'perimeter', 'lowlands'],
  defense: ['perimeter', 'lowlands', 'north_ridge', 'center'],
  detection: ['north_ridge', 'center', 'perimeter', 'lowlands'],
  charging_bay: ['center', 'north_ridge', 'perimeter', 'lowlands'],
  repair_shop: ['center', 'north_ridge', 'perimeter', 'lowlands'],
  drone_pad: ['lowlands', 'north_ridge', 'perimeter', 'center'],
  sewer: ['lowlands', 'perimeter', 'center', 'north_ridge'],
  robot_factory: ['center', 'north_ridge', 'perimeter', 'lowlands'],
  truck_depot: ['center', 'north_ridge', 'perimeter', 'lowlands'],
};

const TECH_ORDER: TechId[] = ['det_1', 'eng_1', 'pwr_1', 'det_2', 'eng_2', 'pwr_2', 'det_3', 'eng_3'];

/** Positions of the co-op drones (for rendering): bot index → world target. */
export const droneTargets: { x: number; y: number }[] = [];

/** Free plots a bot can build on: never acid ground (its buildings must be reinforced). */
const freeGround = (s: GameState, pl: Plot) => !pl.tags.includes('acid') && !buildingAtPlot(s, pl.sector, pl.slotIndex);
/** Plots a bot picks for the city: not in the mountains, where every extra building is one more to keep undamaged for the win. */
const usable = (s: GameState, pl: Plot) => !pl.mountain && freeGround(s, pl);
const PLOT_BONUS: Partial<Record<BuildingType, Plot['tags'][number]>> = { extractor: 'ore', generator: 'geothermal' };

function freePlot(s: GameState, type: BuildingType) {
  if (type === 'defense') return bestDefensePlot(s);
  if (BUILDINGS[type].perZone) {
    for (const zone of [undefined, ...s.regions.map((r) => r.id)]) {
      if (type === 'truck_depot' && s.buildings.filter((b) => plotOf(b).region === zone).length < TRUCKS.botMinBuildings) continue;
      for (const safe of [true, false]) {
        const p = PLOTS.find((pl) => pl.region === zone && usable(s, pl) && canBuildInZone(s, type, pl)
          && safe !== pl.tags.includes('rockfall'));
        if (p) return p;
      }
    }
    return null;
  }
  const bonus = PLOT_BONUS[type];
  const rich = bonus && PLOTS.find((pl) => pl.tags.includes(bonus) && usable(s, pl) && !pl.tags.includes('rockfall'));
  if (rich) return rich;
  for (const safe of [true, false]) {
    for (const sector of PREFERRED[type]) {
      const p = PLOTS.find((pl) => pl.sector === sector && usable(s, pl) && safe !== pl.tags.includes('rockfall'));
      if (p) return p;
    }
  }
  return null;
}

/**
 * The offered region a bot would claim: the most plots that pay off, the fewest risky ones. Later in the game it
 * climbs instead, taking the northmost one until it holds a mountain region.
 */
function bestRegion(s: GameState): Region | undefined {
  if (s.wave.number >= MOUNTAIN.botClimbWave && !s.regions.some(inMountains)) return [...s.frontier].sort((a, b) => a.gy - b.gy)[0];
  const score = (r: Region) => r.plots.reduce((n, p) => n + (p.tags.length === 0 ? 1 : 0)
    + (p.tags.includes('ore') || p.tags.includes('geothermal') ? 1.5 : 0) + (p.tags.includes('salvage') ? 0.5 : 0)
    - (p.tags.includes('acid') ? 1 : 0) - (p.tags.includes('rockfall') ? 0.5 : 0), 0);
  return [...s.frontier].sort((a, b) => score(b) - score(a))[0];
}

/** Defense goes where it covers the most buildings not yet covered by another defense. */
function bestDefensePlot(s: GameState) {
  const defenses = standing(s, 'defense').map((d) => ({ p: plotOf(d), r: defenseRadius(d) }));
  const uncovered = s.buildings.filter((b) => b.type !== 'defense').map(plotOf)
    .filter((bp) => !defenses.some((d) => Math.hypot(d.p.x - bp.x, d.p.y - bp.y) <= d.r));
  let best = null;
  let bestScore = -1;
  for (const pl of PLOTS) {
    if (!usable(s, pl)) continue;
    const r = 300 * (pl.sector === 'perimeter' ? 1.2 : 1);
    const score = uncovered.filter((bp) => Math.hypot(bp.x - pl.x, bp.y - pl.y) <= r).length + (pl.sector === 'perimeter' ? 0.5 : 0);
    if (score > bestScore) { bestScore = score; best = pl; }
  }
  return best;
}

/** Fewer than one spare battery per three robots, and no Charging bay already going up. */
function needBays(s: GameState) {
  const plugs = s.buildings.reduce((a, b) => a + chargePlugs(b), 0);
  return plugs < s.people.length * BATTERY.botPlugsPerRobot && !s.buildings.some((b) => b.type === 'charging_bay' && !isBuilt(b))
    && count(s, 'charging_bay') < 6;
}

function count(s: GameState, type: BuildingType) {
  return s.buildings.filter((b) => b.type === type).length;
}

function tryBuild(s: GameState, bot: number, type: BuildingType, at?: Plot): boolean {
  const p = at ?? freePlot(s, type);
  if (!p) return false;
  // on rockslide plots, reinforced when it can afford it
  const reinforced = p.tags.includes('rockfall') && s.resources.materials >= plotBuildCost(s, type, true, p) + 15;
  if (s.resources.materials < plotBuildCost(s, type, reinforced, p) + 15) return false;
  const b = build(s, type, p.sector, p.slotIndex, bot, reinforced);
  if (!b) return false;
  if (bot > 0) droneTargets[bot - 1] = { x: p.x, y: p.y };
  log(s, `${bot > 0 ? `${t('bot')} ${bot}: ` : ''}${t('build')} ${t('b.' + type)} → ${t('s.' + p.sector)}`, 'bot');
  return true;
}

/**
 * What a bot looks after. Allies split the work so they don't trip over each other:
 *   economy  — extractors, power, the drone pad, charging bays, warehouses, the robot factory (and their repairs)
 *   defense  — defense domes over unprotected buildings, sewers, all other repairs
 *   people   — staffing, helpers for damaged robots (charging and battery rescues run on their own)
 *   science  — research, detection, engineering, the repair facility, truck depots
 */
export type Task = 'economy' | 'defense' | 'people' | 'science';
export const ALL_TASKS: Task[] = ['economy', 'defense', 'people', 'science'];

/** Task split by number of bot allies (index = bot number − 1). */
export function botTasks(bots: number, bot: number): Task[] {
  if (bots <= 1) return ALL_TASKS;
  if (bots === 2) return bot === 1 ? ['economy', 'people'] : ['defense', 'science'];
  return [['economy'], ['defense'], ['people', 'science']][(bot - 1) % 3] as Task[];
}

const ECONOMY: BuildingType[] = ['extractor', 'generator', 'warehouse', 'drone_pad', 'charging_bay', 'robot_factory'];

/** Buildings not under any working defense dome. */
function uncovered(s: GameState) {
  return s.buildings.filter((b) => b.type !== 'main_shelter' && b.type !== 'defense'
    && coverageAt(s, plotOf(b).x, plotOf(b).y, 1) <= 0).length;
}

/**
 * What a player does in balance runs (the live game leaves it to the person): order cover shortly before a
 * known strike, or as soon as one hits. Returns true if it ordered it.
 */
export function playerCover(s: GameState): boolean {
  if (s.cover) return false;
  const fc = forecast(s);
  const soon = fc.revealed && !s.wave.impactTriggered && fc.secondsToImpact <= 25;
  const hit = s.wave.impactTriggered && !s.wave.impactEnded;
  if (!soon && !hit) return false;
  setCover(s, true);
  return true;
}

/** One decision for the given bot (or the solo autopilot). Returns true if it acted. */
export function decide(s: GameState, bot: number, tasks: Task[] = ALL_TASKS): boolean {
  const has = (k: Task) => tasks.includes(k);
  const who = bot > 0 ? `${t('bot')} ${bot}: ` : '';
  const mark = (x: number, y: number) => { if (bot > 0) droneTargets[bot - 1] = { x, y }; };
  // 0. Taking cover is the player's call: allies never order it. Only the solo autopilot (balance runs,
  // standing in for the player) does.
  if (bot === 0 && playerCover(s)) return true;
  // Claiming land is the player's call too: only the solo autopilot claims, the best region on offer.
  if (bot === 0 && s.claims > 0) {
    const r = bestRegion(s);
    if (r && claimLand(s, r.id)) return true;
  }

  // Damaged robots can't walk: send a helper for one of them.
  if (has('people') && sendPickups(s)) return true;

  // 1. Repairs: broken-down buildings first, then the most damaged (outside impact so it's not wasted).
  if ((has('defense') || has('economy')) && (!s.wave.impactTriggered || s.wave.impactEnded)) {
    // the economy bot repairs its own buildings, the defense bot everything else
    const mine = (type: BuildingType) => (has('defense') ? has('economy') || !ECONOMY.includes(type) : ECONOMY.includes(type));
    const climbing = !s.victory && wavesSurvived(s) >= MOUNTAIN.waves; // mountain buildings must have no damage at all to win
    const damaged = s.buildings
      .filter((b) => isBuilt(b) && !b.repairing && !(s.cover && underStrike(s, b)) && (b.defect || b.hp < b.maxHp * (climbing && plotOf(b).mountain ? 1 : 0.7)) && mine(b.type))
      .sort((a, b) => Number(b.defect) - Number(a.defect) || a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (damaged && s.resources.materials >= repairCost(damaged, underStrike(s, damaged)) + 10 && repair(s, damaged, 2)) {
      const p = plotOf(damaged);
      mark(p.x, p.y);
      log(s, `${who}${t('repair')} ${t('b.' + damaged.type)}`, 'bot');
      return true;
    }
  }

  // 2. Robots: staff idle workers (construction & repairs first, then production).
  // Research stands still without a robot in an Engineering Hub: staffing one then counts as needing hands.
  const hubs = s.buildings.filter((b) => b.type === 'engineering' && isBuilt(b));
  const emptyHub = s.activeResearch && hubs.every((b) => b.workers === 0) ? hubs[0] : undefined;
  // Nobody free but something needs hands (a site with no crew, or that hub):
  // pull someone off Main Shelter scavenging, an extractor with a full crew, Engineering, or one of several extractors.
  if ((has('people') || has('economy')) && idleWorkers(s) === 0) {
    const needy = s.buildings.find((b) => b.workers === 0 && (!isBuilt(b) || b.repairing || b.type === 'robot_factory')) ?? emptyHub;
    if (needy) {
      if (needy.repairing) return assignJob(s, needy);
      const donor = s.buildings.find((b) => b.type === 'main_shelter' && b.workers > 0)
        ?? s.buildings.find((b) => b.type === 'extractor' && b.workers >= 2)
        ?? s.buildings.find((b) => b.type === 'engineering' && b.workers > 0)
        ?? (count(s, 'extractor') >= 3 ? s.buildings.find((b) => b.type === 'extractor' && b.workers > 0) : undefined);
      if (donor && !donor.repairing && unassignJob(s, donor) && assignJob(s, needy)) return true;
    }
  }
  if ((has('people') || has('economy')) && idleWorkers(s) > 0) {
    const urgent = s.buildings.find((b) => b.repairing ? !b.workers : !isBuilt(b) && b.workers < Math.min(2, workerCap(b)));
    if (urgent && assignJob(s, urgent)) return true;
    if (emptyHub && assignJob(s, emptyHub)) return true;
    const order: BuildingType[] = has('people')
      ? ['extractor', 'repair_shop', 'robot_factory', 'engineering', 'main_shelter']
      : ['extractor', 'robot_factory'];
    for (const type of order) {
      const target = s.buildings.find((b) => b.type === type && isBuilt(b) && !b.repairing && b.workers < BUILDINGS[type].maxWorkers);
      if (target && assignJob(s, target)) return true;
    }
  }

  // Maintenance: one worn robot at a time to a Repair facility with a free station, outside strikes and cover orders.
  if (has('people') && !s.cover && !activeEvents(s).length && !s.people.some((p) => p.service)) {
    const worn = serviceCandidates(s, WEAR.safeH * WEAR.botServiceAt)[0];
    if (worn && freeStations(s) > 0 && sendForService(s, worn, true)) return true;
  }

  // The autopilot goes for the win: a dome in the mountains, on the quietest free plot there.
  if (bot === 0 && !s.victory && wavesSurvived(s) >= MOUNTAIN.waves && !s.buildings.some((b) => plotOf(b).mountain)) {
    const free = PLOTS.filter((pl) => pl.mountain && freeGround(s, pl));
    const spot = free.find((pl) => !pl.tags.includes('rockfall')) ?? free[0];
    if (spot && tryBuild(s, bot, 'defense', spot)) return true;
  }

  // 3. Research whenever affordable (techs survive collapses).
  if (has('science') && !s.activeResearch) {
    const next = TECH_ORDER.find((id) => techAvailable(s, id) && s.resources.materials >= TECHS[id].cost + 30);
    if (next && startResearch(s, next)) {
      log(s, `${who}${t('research')} ${t('t.' + next)}`, 'bot');
      return true;
    }
  }

  // 4. Construction — don't start what nobody can build or staff.
  // Short-handed: a site still waiting for a crew. Self-running buildings only need a crew while they go up.
  const short = s.buildings.some((b) => b.type !== 'main_shelter' && b.workers === 0 && (!isBuilt(b) || BUILDINGS[b.type].maxWorkers > 0));
  const go = (type: BuildingType) => tryBuild(s, bot, type);
  const en = energy(s);
  const surplus = en.generated - en.consumed;
  if (has('economy')) {
    if (short) return needBays(s) ? go('charging_bay') : false;
    if (count(s, 'extractor') < 2) { if (go(surplus >= 5 ? 'extractor' : 'generator')) return true; }
    if (surplus < 8 && s.buildings.every((b) => b.type !== 'generator' || isBuilt(b))) { if (go('generator')) return true; }
    if (count(s, 'drone_pad') < 1 && count(s, 'extractor') >= 1 && surplus >= 6) { if (go('drone_pad')) return true; }
    if (needBays(s)) { if (go('charging_bay')) return true; }
    if (count(s, 'robot_factory') < FACTORY.perZone * (1 + s.regions.length) && count(s, 'extractor') >= 1 && surplus >= 8) {
      if (go('robot_factory')) return true;
    }
  }
  if (has('defense') && !short && count(s, 'extractor') >= 1) {
    if (count(s, 'sewer') < (s.wave.number >= 4 ? 2 : 1)) { if (go('sewer')) return true; }
    if (uncovered(s) > 0 && count(s, 'defense') < 8 && surplus >= 4) { if (go('defense')) return true; }
    if (totalPlaces(s) < s.people.length + 2) { if (go('defense')) return true; }
  }
  if (has('science') && !short) {
    // damaged robots, or robots getting worn: they will break down more and more often without one
    if (s.people.some((p) => p.injured || p.wear > WEAR.safeH * 0.7) && count(s, 'repair_shop') < 1) { if (go('repair_shop')) return true; }
    if (count(s, 'engineering') < 1) { if (go('engineering')) return true; } // all research happens there
    if (count(s, 'detection') < 1 && s.wave.number >= 2) { if (go('detection')) return true; }
    if (count(s, 'repair_shop') < 1 && s.wave.number >= 3) { if (go('repair_shop')) return true; }
    if (standing(s, 'repair_shop').length && surplus >= 8) { if (go('truck_depot')) return true; }
  }
  if (has('economy') && !short) {
    if (s.resources.materials > materialCap(s) * 0.8 && count(s, 'warehouse') < 2) { if (go('warehouse')) return true; }
    if (count(s, 'extractor') < 3 + Math.floor(s.wave.number / 3)) { if (go('extractor')) return true; }
  }
  return false;
}

let botTurn = 0;

/** Bot allies take turns (one decision every COOP.botActionIntervalSec / bots), each on its own tasks. */
export function runBots(s: GameState, realDt: number) {
  const bots = s.botAllies ? s.playersCount - 1 : 0;
  if (bots <= 0) return;
  s.botTimer += realDt * s.speed;
  const interval = COOP.botActionIntervalSec / bots;
  let guard = 0;
  while (s.botTimer >= interval && guard++ < 50) {
    s.botTimer -= interval;
    const bot = 1 + (botTurn++ % bots);
    decide(s, bot, botTasks(bots, bot));
  }
  for (let i = 0; i < bots; i++) {
    if (!droneTargets[i]) {
      const p = plotOf(s.buildings.find((b) => b.type === 'main_shelter')!);
      droneTargets[i] = { x: p.x + 40 * (i - 1), y: p.y - 60 };
    }
  }
  droneTargets.length = bots;
}
