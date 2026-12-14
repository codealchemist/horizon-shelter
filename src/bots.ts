import { BUILDINGS, BuildingType, COOP, SectorId, TECHS, TechId } from './config';
import { t } from './i18n';
import { assignJob, defenseRadius, sendToRest, totalShelterCapacity, workerCap } from './people';
import { build, energy, forecast, repair, repairCost, setCover, startResearch, techAvailable } from './sim';
import {
  buildCost, buildingAtPlot, GameState, homeless, idleWorkers, isBuilt, isExhausted, log, materialCap, plotOf, PLOTS,
  standing,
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
  housing: ['center', 'north_ridge', 'perimeter', 'lowlands'],
  clinic: ['center', 'north_ridge', 'perimeter', 'lowlands'],
  airport: ['lowlands', 'north_ridge', 'perimeter', 'center'],
  sewer: ['lowlands', 'perimeter', 'center', 'north_ridge'],
};

const TECH_ORDER: TechId[] = ['det_1', 'eng_1', 'pwr_1', 'det_2', 'eng_2', 'pwr_2', 'det_3', 'eng_3'];

/** Positions of the co-op drones (for rendering): bot index → world target. */
export const droneTargets: { x: number; y: number }[] = [];

function freePlot(s: GameState, type: BuildingType) {
  if (type === 'defense') return bestDefensePlot(s);
  for (const sector of PREFERRED[type]) {
    const p = PLOTS.find((pl) => pl.sector === sector && !buildingAtPlot(s, pl.sector, pl.slotIndex));
    if (p) return p;
  }
  return null;
}

/** Defense goes where it covers the most buildings not yet covered by another defense. */
function bestDefensePlot(s: GameState) {
  const defenses = standing(s, 'defense').map((d) => ({ p: plotOf(d), r: defenseRadius(d) }));
  const uncovered = s.buildings.filter((b) => b.type !== 'defense').map(plotOf)
    .filter((bp) => !defenses.some((d) => Math.hypot(d.p.x - bp.x, d.p.y - bp.y) <= d.r));
  let best = null;
  let bestScore = -1;
  for (const pl of PLOTS) {
    if (buildingAtPlot(s, pl.sector, pl.slotIndex)) continue;
    const r = 300 * (pl.sector === 'perimeter' ? 1.2 : 1);
    const score = uncovered.filter((bp) => Math.hypot(bp.x - pl.x, bp.y - pl.y) <= r).length + (pl.sector === 'perimeter' ? 0.5 : 0);
    if (score > bestScore) { bestScore = score; best = pl; }
  }
  return best;
}

/** Homeless people and no home already going up. */
function needBeds(s: GameState) {
  return homeless(s) > 0 && !s.buildings.some((b) => b.type === 'housing' && !isBuilt(b)) && count(s, 'housing') < 6;
}

function count(s: GameState, type: BuildingType) {
  return s.buildings.filter((b) => b.type === type).length;
}

function tryBuild(s: GameState, bot: number, type: BuildingType): boolean {
  if (s.resources.materials < buildCost(s, type) + 15) return false;
  const p = freePlot(s, type);
  if (!p) return false;
  const b = build(s, type, p.sector, p.slotIndex, bot);
  if (!b) return false;
  droneTargets[bot - 1] = { x: p.x, y: p.y };
  log(s, `${t('bot')} ${bot}: ${t('build')} ${t('b.' + type)} → ${t('s.' + p.sector)}`, 'bot');
  return true;
}

/** One decision for the given bot. Returns true if it acted. */
function decide(s: GameState, bot: number): boolean {
  // 0. Call for cover shortly before a known strike.
  const fc = forecast(s);
  if (!s.cover && fc.revealed && !s.wave.impactTriggered && fc.secondsToImpact <= 25) {
    setCover(s, true, `${t('bot')} ${bot}: `);
    return true;
  }

  // 1. Repair the most damaged building (outside impact so it's not wasted)
  if (!s.wave.impactTriggered || s.wave.impactEnded) {
    const damaged = s.buildings
      .filter((b) => isBuilt(b) && !b.repairing && (b.defect || b.hp < b.maxHp * 0.7))
      .sort((a, b) => Number(b.defect) - Number(a.defect) || a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (damaged && s.resources.materials >= repairCost(damaged) + 10 && repair(s, damaged)) {
      const p = plotOf(damaged);
      droneTargets[bot - 1] = { x: p.x, y: p.y };
      log(s, `${t('bot')} ${bot}: ${t('repair')} ${t('b.' + damaged.type)}`, 'bot');
      return true;
    }
  }

  // 1b. Send an exhausted worker home (outside a crisis).
  if (!s.cover) {
    const tired = s.people.filter((p) => p.job && !p.resting && !p.injured && isExhausted(p))
      .sort((a, b) => b.fatigue - a.fatigue)[0];
    if (tired) { sendToRest(tired); return true; }
  }

  // 2. Staff idle workers: construction & repairs first, then production.

  if (idleWorkers(s) > 0) {
    const urgent = s.buildings.find((b) => (!isBuilt(b) || b.repairing) && b.workers < Math.min(2, workerCap(b)));
    if (urgent && assignJob(s, urgent)) return true;
    const order: BuildingType[] = ['extractor', 'airport', 'clinic', 'detection', 'engineering', 'main_shelter'];
    for (const type of order) {
      const target = s.buildings.find((b) => b.type === type && isBuilt(b) && b.workers < BUILDINGS[type].maxWorkers);
      if (target && assignJob(s, target)) return true;
    }
  }

  // 3. Research whenever affordable (techs survive collapses).
  if (!s.activeResearch) {
    const next = TECH_ORDER.find((id) => techAvailable(s, id) && s.resources.materials >= TECHS[id].cost + 30);
    if (next && startResearch(s, next)) {
      log(s, `${t('bot')} ${bot}: ${t('research')} ${t('t.' + next)}`, 'bot');
      return true;
    }
  }

  // 4. Construction priorities — don't build what nobody can staff.
  const unstaffed = s.buildings.filter((b) => (BUILDINGS[b.type].maxWorkers > 0 || !isBuilt(b)) && b.type !== 'main_shelter' && b.workers === 0).length;
  if (idleWorkers(s) === 0 && unstaffed > 0) {
    if (needBeds(s)) return tryBuild(s, bot, 'housing');
    return false;
  }
  const en = energy(s);
  const surplus = en.generated - en.consumed;
  if (count(s, 'extractor') < 2) { if (tryBuild(s, bot, surplus >= 5 ? 'extractor' : 'generator')) return true; }
  if (surplus < 8 && s.buildings.every((b) => b.type !== 'generator' || isBuilt(b))) { if (tryBuild(s, bot, 'generator')) return true; }
  if (count(s, 'airport') < 1 && count(s, 'extractor') >= 1 && surplus >= 6) { if (tryBuild(s, bot, 'airport')) return true; }
  if (count(s, 'sewer') < (s.wave.number >= 4 ? 2 : 1) && s.wave.number >= 1 && count(s, 'extractor') >= 2) { if (tryBuild(s, bot, 'sewer')) return true; }
  if (s.people.some((p) => p.injured) && count(s, 'clinic') < 1) { if (tryBuild(s, bot, 'clinic')) return true; }
  if (totalShelterCapacity(s) < s.people.length + 2) { if (tryBuild(s, bot, 'defense')) return true; }
  if (needBeds(s)) { if (tryBuild(s, bot, 'housing')) return true; }
  if (s.resources.materials > materialCap(s) * 0.8 && count(s, 'warehouse') < 2) { if (tryBuild(s, bot, 'warehouse')) return true; }
  if (count(s, 'detection') < 1 && s.wave.number >= 2) { if (tryBuild(s, bot, 'detection')) return true; }
  if (count(s, 'engineering') < 1) { if (tryBuild(s, bot, 'engineering')) return true; }
  if (count(s, 'clinic') < 1 && s.wave.number >= 3) { if (tryBuild(s, bot, 'clinic')) return true; }
  if (count(s, 'defense') < Math.min(5, s.wave.number + 1)) { if (tryBuild(s, bot, 'defense')) return true; }
  if (count(s, 'extractor') < 3 + Math.floor(s.wave.number / 3)) { if (tryBuild(s, bot, 'extractor')) return true; }
  return false;
}

export function runBots(s: GameState, realDt: number) {
  const bots = s.botAllies ? s.playersCount - 1 : 0;
  if (bots <= 0) return;
  s.botTimer += realDt * s.speed;
  const interval = COOP.botActionIntervalSec / bots;
  let guard = 0;
  while (s.botTimer >= interval && guard++ < 50) {
    s.botTimer -= interval;
    decide(s, 1 + Math.floor(Math.random() * bots));
  }
  for (let i = 0; i < bots; i++) {
    if (!droneTargets[i]) {
      const p = plotOf(s.buildings.find((b) => b.type === 'main_shelter')!);
      droneTargets[i] = { x: p.x + 40 * (i - 1), y: p.y - 60 };
    }
  }
  droneTargets.length = bots;
}
