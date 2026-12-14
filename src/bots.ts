import { BUILDINGS, BuildingType, COOP, SectorId, TECHS, TechId } from './config';
import { t } from './i18n';
import { build, energy, repair, repairCost, setWorkers, startResearch, techAvailable } from './sim';
import {
  buildCost, buildingAtPlot, GameState, idleWorkers, isBuilt, log, materialCap, operational, PLOTS, popCap,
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
};

const TECH_ORDER: TechId[] = ['det_1', 'eng_1', 'pwr_1', 'det_2', 'eng_2', 'pwr_2', 'det_3', 'eng_3'];

/** Positions of the co-op drones (for rendering): bot index → world target. */
export const droneTargets: { x: number; y: number }[] = [];

function freePlot(s: GameState, type: BuildingType) {
  for (const sector of PREFERRED[type]) {
    const p = PLOTS.find((pl) => pl.sector === sector && !buildingAtPlot(s, pl.sector, pl.slotIndex));
    if (p) return p;
  }
  return null;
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
  // 1. Repair the most damaged building (outside impact so it's not wasted)
  if (s.wave.phase !== 'impact') {
    const damaged = s.buildings
      .filter((b) => isBuilt(b) && !b.repairing && b.hp < b.maxHp * 0.7)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (damaged && s.resources.materials >= repairCost(damaged) + 10 && repair(s, damaged)) {
      const p = PLOTS.find((pl) => pl.sector === damaged.sector && pl.slotIndex === damaged.slotIndex);
      if (p) droneTargets[bot - 1] = { x: p.x, y: p.y };
      log(s, `${t('bot')} ${bot}: ${t('repair')} ${t('b.' + damaged.type)}`, 'bot');
      return true;
    }
  }

  // 2. Staff idle workers (production first)
  if (idleWorkers(s) > 0) {
    const order: BuildingType[] = ['extractor', 'generator', 'detection', 'engineering', 'defense', 'warehouse', 'housing', 'main_shelter'];
    for (const type of order) {
      const target = s.buildings.find((b) => b.type === type && b.workers < BUILDINGS[type].maxWorkers);
      if (target) { setWorkers(s, target, target.workers + 1); return true; }
    }
  }

  // 3. Construction priorities
  const en = energy(s);
  const surplus = en.generated - en.consumed;
  if (count(s, 'extractor') < 2) return tryBuild(s, bot, surplus >= 5 ? 'extractor' : 'generator');
  if (surplus < 8) return tryBuild(s, bot, 'generator');
  if (s.resources.populationTotal >= popCap(s) - 1 && count(s, 'housing') < 3) {
    if (tryBuild(s, bot, 'housing')) return true;
  }
  if (s.resources.materials > materialCap(s) * 0.8 && count(s, 'warehouse') < 2) {
    if (tryBuild(s, bot, 'warehouse')) return true;
  }
  if (count(s, 'detection') < 1 && s.wave.number >= 2) { if (tryBuild(s, bot, 'detection')) return true; }
  if (count(s, 'engineering') < 1) { if (tryBuild(s, bot, 'engineering')) return true; }
  if (count(s, 'defense') < Math.min(4, s.wave.number)) { if (tryBuild(s, bot, 'defense')) return true; }
  if (count(s, 'extractor') < 3 + Math.floor(s.wave.number / 3)) { if (tryBuild(s, bot, 'extractor')) return true; }

  // 4. Research
  if (!s.activeResearch) {
    const next = TECH_ORDER.find((id) => techAvailable(s, id) && s.resources.materials >= TECHS[id].cost + 30);
    if (next && startResearch(s, next)) {
      log(s, `${t('bot')} ${bot}: ${t('research')} ${t('t.' + next)}`, 'bot');
      return true;
    }
  }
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
    const bot = 1 + Math.floor(Math.random() * bots);
    decide(s, bot);
  }
  // Keep drones near operational buildings when idle
  for (let i = 0; i < bots; i++) {
    if (!droneTargets[i]) {
      const b = operational(s, 'main_shelter')[0];
      const p = b && PLOTS.find((pl) => pl.sector === b.sector && pl.slotIndex === b.slotIndex);
      droneTargets[i] = p ? { x: p.x + 40 * (i - 1), y: p.y - 60 } : { x: 750, y: 500 };
    }
  }
  droneTargets.length = bots;
}
