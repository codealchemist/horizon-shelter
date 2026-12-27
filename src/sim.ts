import { rechargeBatteries } from './batteries';
import {
  BATTERY,
  BUILDINGS,
  BuildingType,
  BUNKER,
  CLOCK,
  DEFECT_TYPES,
  DEFECTS,
  DISASTER_DEFS,
  DisasterId,
  FACTORY,
  IMPACT,
  INJURY,
  MOUNTAIN,
  PEOPLE,
  PHASES,
  PRODUCTION,
  REGIONS,
  REINFORCED,
  RESEARCH,
  SectorId,
  TECH_EFFECTS,
  TechId,
  TECHS,
  TERRAIN,
  WARNING,
  waveDuration,
} from './config';
import { inCoverArea } from './cover';
import {
  assignJob,
  evacuate,
  finishRepair,
  joinRepair,
  repairCandidates,
  syncBuildings,
  trimCrew,
} from './crews';
import { strikeRobot } from './damage';
import { coverageAt } from './domes';
import { updateDrones } from './drones';
import { t } from './i18n';
import { hasSignal, orderArrives } from './orders';
import { updatePeople } from './people';
import { inMountains, type Region } from './regions';
import { finalizeReport, startReport } from './report';
import {
  activeEvents,
  addPerson,
  applyRegions,
  buildCost,
  Building,
  buildingAtPlot,
  canWork,
  claimRegion,
  coopSpeed,
  departDrone,
  dronePose,
  emergencyRepair,
  eventsForWave,
  GameState,
  hasTech,
  hpEfficiency,
  hpFrac,
  isActive,
  isBuilt,
  log,
  materialCap,
  newBuilding,
  operational,
  Person,
  phaseAt,
  type Plot,
  plotAt,
  plotBuildCost,
  plotOf,
  PLOTS,
  protection,
  refillFrontier,
  regionAt,
  robotCost,
  sectorAt,
  sewerGuard,
  sheltered,
  standing,
  startPopulation,
  struckSectors,
  threat,
  totalPlaces,
} from './state';
import { updateDepots, updateTrucks } from './trucks';

export { activeEvents };

// ── Energy ──────────────────────────────────────────────────────────────────

export interface EnergyInfo {
  generated: number;
  consumed: number;
  ratio: number;
  sources: { label: string; value: number }[];
  consumers: { label: string; value: number }[];
}

export function energy(s: GameState): EnergyInfo {
  const sources: EnergyInfo['sources'] = [{ label: 'base', value: s.resources.baseEnergy }];
  const consumers: EnergyInfo['consumers'] = [];
  const penalty = activeEvents(s).reduce((m, e) => Math.max(m, DISASTER_DEFS[e].powerPenalty), 0);
  for (const b of s.buildings) {
    if (!isBuilt(b) || b.hp <= 0) continue;
    const def = BUILDINGS[b.type];
    if (b.type === 'main_shelter') {
      sources.push({ label: b.uid, value: def.energy }); // the core runs on its own
    } else if (b.type === 'generator') {
      if (!isActive(b)) continue; // broken down
      let out = def.energy;
      if (b.sector === 'north_ridge') out *= 1 + PRODUCTION.northRidgeGenDetBonus;
      if (plotOf(b).tags.includes('geothermal')) out *= 1 + TERRAIN.geothermalGenerator;
      if (hasTech(s, 'pwr_1')) out *= 1 + TECH_EFFECTS.pwr1GeneratorBonus;
      out *= hpEfficiency(b);
      out *= 1 - penalty;
      sources.push({ label: b.uid, value: out });
    } else if (isActive(b)) {
      consumers.push({ label: b.uid, value: -def.energy }); // only staffed buildings draw power
    }
  }
  const generated = sources.reduce((a, x) => a + x.value, 0);
  const consumed = consumers.reduce((a, x) => a + x.value, 0);
  const ratio = consumed <= 0 ? 1 : Math.min(1, generated / consumed);
  return { generated, consumed, ratio, sources, consumers };
}

// ── Early warning ───────────────────────────────────────────────────────────

export function warningLevel(s: GameState): number {
  if (s.forcedWarning !== null) return s.forcedWarning;
  if (operational(s, 'detection').length === 0) return 0;
  if (hasTech(s, 'det_3')) return 3;
  if (hasTech(s, 'det_2')) return 2;
  if (hasTech(s, 'det_1')) return 1;
  return 0;
}

export interface Forecast { revealed: boolean; riskSectors: SectorId[]; secondsToImpact: number }

/** What the sensors can tell right now. */
function sensorForecast(s: GameState) {
  const lvl = warningLevel(s);
  const impactAt = PHASES[2].start * s.wave.durationSec;
  const secondsToImpact = impactAt - s.wave.elapsedSec;
  const remainingFrac = 1 - s.wave.elapsedSec / s.wave.durationSec;
  let revealed = false;
  let risk = false;
  if (lvl >= 3) { revealed = true; risk = true; }
  else if (lvl === 2 && remainingFrac <= WARNING.level2RemainingFraction) { revealed = true; risk = true; }
  if (lvl >= 1 && secondsToImpact <= WARNING.level1SecondsBeforeImpact) revealed = true;
  return { revealed, risk, secondsToImpact, lvl };
}

export function forecast(s: GameState): Forecast {
  const raw = sensorForecast(s);
  const revealed = s.wave.impactTriggered || s.wave.revealedAt !== null || raw.revealed;
  const risk = s.wave.riskKnown || raw.risk;
  const riskSectors = risk ? [...struckSectors(s.wave.events)] : [];
  return { revealed, riskSectors, secondsToImpact: raw.secondsToImpact };
}

// ── Speed multipliers ───────────────────────────────────────────────────────

export function worksSpeed(s: GameState): number {
  const ratio = energy(s).ratio;
  let m = coopSpeed(s);
  m *= 1 + operational(s, 'engineering').reduce(
    (a, h) => a + (PRODUCTION.engineeringSpeedPerHub * Math.min(1, h.output) + h.output * PRODUCTION.engineeringSpeedPerWorker) * ratio, 0);
  if (hasTech(s, 'eng_2')) m *= 1 + TECH_EFFECTS.eng2SpeedBonus;
  if (s.shelter.inRecoveryMode) m *= PRODUCTION.recoveryWorksSpeed; // everyone pulls together to rebuild
  return m;
}

/** Construction/repair speed from a crew's summed output (one fresh worker = 1). */
const crewFactor = (output: number) => (output <= 0 ? 0 : output < 1 ? output : 1 + PEOPLE.crewSpeedPerExtraWorker * (output - 1));

// ── Player actions ──────────────────────────────────────────────────────────

export function canBuildInZone(s: GameState, type: BuildingType, plot: Plot): boolean {
  const def = BUILDINGS[type];
  if (def.unique && s.buildings.some((b) => b.type === type)) return false;
  if (def.perZone !== undefined && s.buildings.filter((b) => b.type === type && plotOf(b).region === plot.region).length >= def.perZone) return false;
  return true;
}

export function canBuild(s: GameState, type: BuildingType, reinforced = false, plot?: Plot): boolean {
  const def = BUILDINGS[type];
  if (def.unique && s.buildings.some((b) => b.type === type)) return false;
  const zoneAvailable = plot
    ? canBuildInZone(s, type, plot)
    : !def.perZone || PLOTS.some((p) => canBuildInZone(s, type, p));
  return def.buildable && zoneAvailable && s.resources.materials >= plotBuildCost(s, type, reinforced, plot);
}

/** Plots by acid geysers take only reinforced buildings. */
export const needsReinforced = (sector: SectorId, slot: number) => !!plotAt(sector, slot)?.tags.includes('acid');

/**
 * Start a building on a plot. Reinforced construction costs more and gives more HP; it is required on acid plots
 * (forced on there).
 */
export function build(s: GameState, type: BuildingType, sector: SectorId, slot: number, by = 0, reinforced = false): Building | null {
  const plot = plotAt(sector, slot);
  if (!plot) return null;
  reinforced ||= needsReinforced(sector, slot);
  if (!canBuild(s, type, reinforced, plot) || buildingAtPlot(s, sector, slot)) return null;
  s.resources.materials -= plotBuildCost(s, type, reinforced, plot);
  const b = newBuilding(`b_${++s.uidSeq}`, type, sector, slot, by);
  if (reinforced) { b.reinforced = true; b.maxHp = Math.round(b.maxHp * REINFORCED.hpMult); b.hp = b.maxHp; }
  s.buildings.push(b);
  for (let i = 0; i < PEOPLE.autoAssignOnBuild; i++) assignJob(s, b);
  return b;
}

export function repairRate(b: Building, speed: number): number {
  const rate = PRODUCTION.repairHpPerSec * speed * crewFactor(b.repairOutput);
  return b.emergency ? rate / (1 + PRODUCTION.emergencyRepairTimePct / 100) : rate;
}

export function repairCost(b: Building, emergency: boolean): number {
  const cost = (b.maxHp - b.hp) * PRODUCTION.repairCostPerHp;
  return Math.ceil(emergency ? cost * (1 + PRODUCTION.emergencyRepairCostPct / 100) : cost);
}

/** Repairing this building now would be an emergency repair: a strike is hitting its area. */
export const underStrike = (s: GameState, b: Building) => struckSectors(activeEvents(s)).has(b.sector);

/**
 * Start repairs. During a strike, a building in a struck area gets an emergency repair: its crew ignores the
 * take-cover order and works through the strike, exposed (see INJURY.emergencyRisk).
 */
export function repair(s: GameState, b: Building, count = 1, selection?: number | 'player'): boolean {
  if (!Number.isInteger(count) || count < 1 || count > PEOPLE.buildCrewMax) return false;
  const robotId = selection === 'player' ? undefined : selection;
  const candidates = repairCandidates(s, b, selection !== undefined);
  const crew = robotId === undefined ? candidates.slice(0, count)
    : candidates.filter(p => p.id === robotId && p.at === b.uid && p.inside);
  if (!crew.length) return false;
  if (b.repairing) return robotId !== undefined && joinRepair(s, b, crew[0], true);
  if (b.hp >= b.maxHp || !isBuilt(b)) return false;
  const emergency = underStrike(s, b);
  const c = repairCost(b, emergency);
  if (s.resources.materials < c) return false;
  s.resources.materials -= c;
  b.repairing = true;
  b.emergency = emergency;
  b.workers = 0;
  for (const p of crew) joinRepair(s, b, p, selection !== undefined);
  if (b.emergency) log(s, `🚨 ${t('emergencyRepairLog')}: ${t('b.' + b.type)} (${t('s.' + b.sector)})`, 'bad');
  return true;
}

export function demolitionRefund(s: GameState, b: Building) {
  return Math.round(buildCost(s, b.type) * 0.3 * hpFrac(b) * b.progress);
}

export function demolish(s: GameState, b: Building): boolean {
  if (b.type === 'main_shelter') return false;
  b.cargo = [];
  s.resources.materials += demolitionRefund(s, b);
  evacuate(s, b, null);
  s.buildings = s.buildings.filter((x) => x !== b);
  return true;
}

export function techAvailable(s: GameState, id: TechId): boolean {
  const def = TECHS[id];
  if (hasTech(s, id)) return false;
  if (def.requires && !hasTech(s, def.requires)) return false;
  return standing(s, 'engineering').length > 0 && standing(s, def.station).length > 0;
}

/** Summed output of the robots working in Engineering Hubs (one fresh robot = 1). */
const hubOutput = (s: GameState) => operational(s, 'engineering').reduce((a, h) => a + h.output, 0);

/** The most that extra robots can add to research speed (0.4 = +40%). */
export const RESEARCH_BONUS_MAX = RESEARCH.extraWorkerBonus / (1 - RESEARCH.extraWorkerFalloff);

/** Research speed added by the robots in Engineering Hubs beyond the first (0.2 = +20%): each adds less than the one before. */
export function researchBonus(s: GameState): number {
  const extra = Math.max(0, hubOutput(s) - 1);
  return RESEARCH_BONUS_MAX * (1 - RESEARCH.extraWorkerFalloff ** extra);
}

/** Research speed (1 = the listed time). 0 while no robot works in an Engineering Hub. */
export function researchSpeed(s: GameState): number {
  const output = hubOutput(s);
  if (output <= 0) return 0;
  const first = RESEARCH.base + RESEARCH.firstWorker * Math.min(1, output);
  return coopSpeed(s) * first * (1 + researchBonus(s)) * Math.max(RESEARCH.minPower, energy(s).ratio);
}

export function startResearch(s: GameState, id: TechId): boolean {
  if (s.activeResearch || !techAvailable(s, id)) return false;
  if (s.resources.materials < TECHS[id].cost) return false;
  s.resources.materials -= TECHS[id].cost;
  s.activeResearch = { id, progress: 0 };
  return true;
}

export function regroup(s: GameState): boolean {
  if (!s.shelter.inRecoveryMode || s.shelter.regroupCooldown > 0) return false;
  s.resources.stability = Math.min(100, s.resources.stability + PRODUCTION.regroupStability);
  s.shelter.regroupCooldown = PRODUCTION.regroupCooldownSec;
  return true;
}

export function setCover(s: GameState, on: boolean, who = '') {
  if (s.cover === on) return;
  // each robot it concerns may miss it: rolled first, so one that does keeps to the order it heard before (a damaged one can't act on it)
  for (const p of s.people) if (!p.injured && inCoverArea(s, p)) orderArrives(s, p);
  s.cover = on;
  if (!on) for (const p of s.people) {
    if (p.repairReturn && hasSignal(s, p)) p.repairReturn.overrideCover = false; // the others: see updatePeople
  }
  s.coverOrderedAt = on ? s.wave.elapsedSec : null;
  log(s, `${who}${on ? t('coverOrdered') : t('backToWork')}`, on ? 'info' : 'good');
}

// ── Wave control ────────────────────────────────────────────────────────────

export function startWave(s: GameState, n: number) {
  if (s.activeReport && !s.manualImpact) endImpact(s);
  s.wave = {
    number: n, durationSec: waveDuration(n), elapsedSec: 0, phase: 'prep',
    impactTriggered: false, impactEnded: false, events: eventsForWave(n), pulseTimer: 0,
    revealedAt: null, riskKnown: false, warnLevel: 0,
  };
  s.coverOrderedAt = s.cover ? 0 : null;
  s.metrics.maxWave = Math.max(s.metrics.maxWave, n);
  log(s, `${t('waveStart')} ${n}`, 'info');
  if (n > 1) {
    // a wave survived: one more region can be claimed, and new land is offered so three wait to be claimed
    s.claims++;
    refillFrontier(s);
    applyRegions(s);
    log(s, `🗺 ${t('land.claimEarned')}`, 'good');
    if (n === MOUNTAIN.waves + 1 && !s.victory) log(s, `⛰ ${t('goal.unlocked')}`, 'good');
  }
}

// ── New land: claims, terrain hazards and salvage ────────────────────────────

/** Claim an offered region: its 16 plots open for building. */
export function claimLand(s: GameState, id: string, who = ''): boolean {
  const r = claimRegion(s, id);
  if (!r) return false;
  log(s, `${who}🗺 ${t('land.claimed')}: ${regionName(r)}`, 'good');
  return true;
}

/** A region's name in the current language. */
export const regionName = (r: Region) => t('rg.name').replace('{a}', t('rg.a.' + r.name[0])).replace('{n}', t('rg.n.' + r.name[1]));

/** Ruins next to the plot: the first building finished there salvages materials from them, once. */
function salvage(s: GameState, b: Building) {
  const pl = plotOf(b);
  const key = `${pl.sector}:${pl.slotIndex}`;
  if (!pl.tags.includes('salvage') || s.salvaged.includes(key)) return;
  s.salvaged.push(key);
  const got = Math.min(TERRAIN.salvage, materialCap(s) - s.resources.materials);
  s.resources.materials += Math.max(0, got);
  log(s, `📦 ${t('land.salvaged').replace('{n}', String(Math.round(Math.max(0, got))))}`, 'good');
}

const randIn = ([a, b]: [number, number]) => a + Math.random() * (b - a);

/**
 * On claimed land, acid geysers erupt and unstable mountains drop rocks every so often. Each hits the buildings on
 * the plots around it: reinforced buildings take less; under a defense dome a rockfall does less.
 */
export function updateHazards(s: GameState) {
  for (const r of s.regions) {
    const gap = CLOCK.hourSec * (inMountains(r) ? MOUNTAIN.hazardGap : 1);
    for (const f of r.features) {
      if (f.kind !== 'geyser' && f.kind !== 'mountain') continue;
      const acid = f.kind === 'geyser';
      const every = acid ? TERRAIN.eruptionH : TERRAIN.rockfallH;
      if (f.nextAt === null) { f.nextAt = s.time + randIn(every) * gap; continue; }
      if (s.time < f.nextAt) continue;
      f.nextAt = s.time + randIn(every) * gap;
      const reach = acid ? REGIONS.acidReach : REGIONS.rockfallReach;
      let hit = 0;
      for (const b of s.buildings) {
        const pl = plotOf(b);
        if (pl.region !== r.id || Math.hypot(pl.x - f.x, pl.y - f.y) - f.r >= reach) continue;
        let d = (acid ? TERRAIN.eruptionHp : TERRAIN.rockfallHp) * (0.7 + Math.random() * 0.6);
        if (b.reinforced) d *= acid ? TERRAIN.reinforcedAcid : TERRAIN.reinforcedRock;
        if (!acid && coverageAt(s, pl.x, pl.y, 1) > 0) d *= TERRAIN.domeRock;
        b.hp = Math.max(0, b.hp - d);
        hit++;
      }
      s.hazards.push({ kind: acid ? 'eruption' : 'rockfall', x: f.x, y: f.y, at: s.time });
      if (s.hazards.length > 8) s.hazards.shift();
      log(s, `${acid ? '☣' : '⛰'} ${t(acid ? 'land.eruption' : 'land.rockfall')}: ${regionName(r)}${hit ? ` · ${hit} ${t('land.hit')}` : ''}`, hit ? 'bad' : 'info');
    }
  }
}

// ── The climb: hold a mountain region to win ─────────────────────────────────

/** Waves survived so far, up to the number that opens the win. */
export const wavesSurvived = (s: GameState) => Math.min(MOUNTAIN.waves, s.wave.number - 1);
/** Seconds a mountain region must be held: part of the current wave's length. */
export const holdNeeded = (s: GameState) => s.wave.durationSec * MOUNTAIN.holdWaves;
/** Finished buildings of a region. Sites still going up don't count toward the hold, or against it. */
const heldBuildings = (s: GameState, r: Region) => s.buildings.filter((b) => isBuilt(b) && plotOf(b).region === r.id);
const undamaged = (b: Building) => !b.defect && b.hp >= b.maxHp;

export interface Goal {
  survived: number;
  /** The claimed mountain region closest to the win, or null when none is claimed. */
  region: Region | null;
  held: number;
  need: number;
  /** Its finished buildings, and how many of them are damaged or broken down. */
  buildings: number;
  damaged: number;
}

/** Progress toward the win, for the UI. */
export function goalProgress(s: GameState): Goal {
  const sec = (r: Region) => s.holds[r.id]?.sec ?? 0;
  const options = s.regions.filter(inMountains).map((r) => ({ r, bs: heldBuildings(s, r) }));
  // the longest held; with nothing held yet, one that already has buildings
  const best = options.sort((a, b) => sec(b.r) - sec(a.r) || b.bs.length - a.bs.length)[0];
  return {
    survived: wavesSurvived(s), region: best?.r ?? null, held: best ? sec(best.r) : 0, need: holdNeeded(s),
    buildings: best?.bs.length ?? 0, damaged: best?.bs.filter((b) => !undamaged(b)).length ?? 0,
  };
}

/** Count the time each mountain region has been held; damage to, or the loss of, any of its buildings starts it over. */
function updateHolds(s: GameState, dt: number) {
  if (s.victory || wavesSurvived(s) < MOUNTAIN.waves) return;
  for (const r of s.regions.filter(inMountains)) {
    const hold = (s.holds[r.id] ??= { sec: 0, uids: [] });
    const bs = heldBuildings(s, r);
    const lost = hold.uids.some((uid) => !bs.some((b) => b.uid === uid));
    hold.uids = bs.map((b) => b.uid);
    if (lost || !bs.length || !bs.every(undamaged)) {
      if (hold.sec > 0) log(s, `⛰ ${t('goal.reset')}: ${regionName(r)}`, 'bad');
      hold.sec = 0;
      continue;
    }
    hold.sec += dt;
    if (hold.sec >= holdNeeded(s)) { win(s, r); return; }
  }
}

function win(s: GameState, r: Region) {
  const scores = s.reports.map((x) => x.score);
  s.victory = {
    wave: s.wave.number, time: s.time, region: r.id, robots: s.people.length, buildings: s.buildings.length,
    regions: s.regions.length, techs: s.unlockedTechs.length, collapses: s.metrics.collapses, deaths: s.metrics.deaths,
    score: scores.length ? Math.round(scores.reduce((a, x) => a + x, 0) / scores.length) : null,
  };
  s.pendingVictory = true;
  log(s, `🏆 ${t('goal.won')}: ${regionName(r)}`, 'good');
}

export function skipPhase(s: GameState) {
  const idx = PHASES.findIndex((p) => p.id === s.wave.phase);
  if (idx === PHASES.length - 1) { startWave(s, s.wave.number + 1); return; }
  // Run the clock through the remaining phase so every effect (people, impact) resolves.
  const target = PHASES[idx + 1].start * s.wave.durationSec;
  advanceClock(s, target - s.wave.elapsedSec + 0.01, true);
}

export function triggerManual(s: GameState, events: DisasterId[]) {
  const dur = 20;
  s.manualImpact = { events, remaining: dur, total: dur };
  beginImpact(s, events, true);
}

/** The strike begins. Nobody runs for shelter on their own: taking cover is the player's order. */
function beginImpact(s: GameState, events: DisasterId[], manual: boolean) {
  // Divert an outbound drone from its current position before the first damage pulse.
  if (s.drones.departure) {
    const pose = dronePose(s);
    if (pose) departDrone(s, pose);
  }
  updateDrones(s, false);
  if (!s.activeReport) s.activeReport = startReport(s, events, manual, manual ? warningLevel(s) : s.wave.warnLevel);
  log(s, `${t('impactStart')}: ${events.map((e) => t('d.' + e)).join(' + ')}`, 'bad');
}

function endImpact(s: GameState) {
  s.shelter.collapsedThisImpact = false;
  for (const b of s.buildings) b.emergency = false; // repairs still running carry on as normal repairs
  log(s, t('impactEnd'), 'good');
  if (s.activeReport) {
    finalizeReport(s, s.activeReport);
    s.activeReport = null;
  }
  setCover(s, false);
}

// ── Impact resolution ───────────────────────────────────────────────────────


/** Apply one pulse of damage representing `share` of the full impact. */
function impactPulse(s: GameState, events: DisasterId[], share: number) {
  const report = s.activeReport;
  const th = threat(s);
  const ratio = energy(s).ratio;
  const warn = WARNING.mitigation[report?.warningLevel ?? 0];
  const eng1 = hasTech(s, 'eng_1') ? TECH_EFFECTS.eng1DamageReduction : 0;
  const hubs = Math.min(0.2, operational(s, 'engineering').length * IMPACT.engineeringReductionPerHub);
  const pulse = share * (events.length > 1 ? IMPACT.combinedEventFactor : 1);
  let mitigated = 0;

  for (const e of events) {
    const def = DISASTER_DEFS[e];
    const climate = def.climate && hasTech(s, 'pwr_2') ? TECH_EFFECTS.pwr2ClimateReduction : 0;
    const flood = e === 'flood';
    let evRaw = 0, evHit = 0; // this event's potential vs actual building damage (before warning)
    const sewers = flood ? sewerGuard(s) : undefined;
    const averageGuard = sewers?.average ?? 0;
    const domes = (x: number, y: number) => (flood ? 0 : coverageAt(s, x, y, ratio)); // domes don't stop water
    const factorAt = (sector: SectorId) => {
      if (e === 'flood' && sector === 'center') return 0; // high ground
      return def.sectors.includes(sector) ? 1 : def.offSectorFactor;
    };

    // Buildings
    for (const b of s.buildings) {
      if (b.type === 'main_shelter') continue; // nuclear bunker: disasters can't touch it
      let factor = factorAt(b.sector);
      if (factor <= 0) continue;
      if (def.vulnerable.includes(b.type)) factor *= 1.6;
      if (flood && plotOf(b).tags.includes('shore')) factor *= TERRAIN.shoreFlood;
      if (!isBuilt(b)) factor *= 1.3;
      const pl = plotOf(b);
      const d0 = def.hpDamage * pulse * th * factor * (0.6 + Math.random() * 0.8);
      const dc = d0 * (1 - climate);
      const d1 = dc * (1 - (sewers?.local(pl.region) ?? 0));
      const d2 = d1 * (1 - domes(pl.x, pl.y));
      const d3 = d2 * (1 - eng1);
      const d4 = d3 * (1 - hubs);
      const d5 = d4 * (1 - warn);
      mitigated += d0 - d5;
      evRaw += d0; evHit += d4;
      b.hp -= d5;
      if (report) {
        report.structures.hpRaw += d0;
        report.structures.hpDealt += d5;
        report.mitigation.climate += d0 - dc;
        report.mitigation.sewer += dc - d1;
        report.mitigation.defense += d1 - d2;
        report.mitigation.tech += d2 - d3;
        report.mitigation.engineering += d3 - d4;
        report.mitigation.warning += d4 - d5;
        if (d5 > 0.5 && !report.damagedUids.includes(b.uid)) report.damagedUids.push(b.uid);
      }
    }

    // Stability: a fixed shock, plus a part that follows the harm actually done to the city.
    // Whatever kept damage off the buildings (domes, sewers, climate tech, foundations, hubs) also
    // keeps people calm. With nothing to hit, the climate/sewer reductions apply directly.
    const harm = evRaw > 0 ? evHit / evRaw : (1 - climate) * (1 - averageGuard);
    const rawStab = def.stability * pulse * Math.sqrt(th); // morale shock grows slower than physical damage
    const fixed = IMPACT.stabilityFixedShare;
    const stab = rawStab * (fixed + (1 - fixed) * harm) * (1 - warn);
    s.resources.stability -= stab;
    if (report) { report.resources.stabilityLost += stab; report.resources.stabilityMitigated += rawStab - stab; }

    // Exposed stock (staffed warehouses protect half)
    if (def.materialLoss > 0) {
      const prot = operational(s, 'warehouse').length > 0 ? PRODUCTION.warehouseProtection : 0;
      const k = def.materialLoss * pulse * Math.min(1.5, th) * (1 - warn) * (1 - averageGuard);
      const vault = Math.min(s.resources.materials, BUNKER.vault); // the bunker's vault is always safe
      const exposed = s.resources.materials - vault;
      const lost = exposed * (1 - prot) * k;
      s.resources.materials -= lost;
      if (report) { report.resources.materialsLost += lost; report.resources.materialsProtected += (exposed * prot + vault) * k; }
    }

    // People in the affected area: the open is the most dangerous, emergency repair crews work exposed,
    // and a building's places protect the people inside them by its protection (the bunker fully).
    const severity = def.hpDamage / INJURY.severityDivisor;
    const heavy = severity >= INJURY.heavyThreshold ? INJURY.heavyMultiplier : 1;
    for (const p of [...s.people]) {
      const at = p.at ? s.buildings.find((x) => x.uid === p.at) : undefined;
      const shield = sheltered(p) && at ? protection(at) : 0;
      if (shield >= 1) continue;
      const factor = factorAt(sectorAt(p.x, p.y));
      if (factor <= 0) continue;
      const emergency = !!p.repairReturn && p.inside === 'work' && emergencyRepair(at);
      const exposure = !p.inside || emergency ? 'open' : 'building';
      const base = emergency ? INJURY.emergencyRisk : exposure === 'open' ? INJURY.openRisk : INJURY.buildingRisk;
      const localGuard = sewers?.local(regionAt(p.x, p.y)?.id) ?? 0;
      const risk = base * pulse * severity * heavy * Math.sqrt(th) * factor * (1 - shield) * (1 - domes(p.x, p.y)) * (1 - localGuard);
      strikeRobot(s, p, risk, exposure, severity * heavy, report);
    }
  }
  s.metrics.damageMitigated += mitigated;

  // Destruction
  const standingBefore = s.buildings.filter((b) => b.type !== 'main_shelter').length;
  for (const b of [...s.buildings]) {
    if (b.hp <= 0 && b.type !== 'main_shelter') {
      b.cargo = []; // any crates still on a destroyed pad are lost
      evacuate(s, b, report);
      s.buildings = s.buildings.filter((x) => x !== b);
      if (report) report.structures.destroyed.push(b.type);
      log(s, `${t('b.' + b.type)} (${t('s.' + b.sector)}) ${t('destroyed')}`, 'bad');
    }
  }
  s.resources.stability = Math.max(0, s.resources.stability);
  s.resources.materials = Math.max(0, s.resources.materials);

  // Collapse: stability gone, or every non-shelter structure lost in this impact.
  const standingAfter = s.buildings.filter((b) => b.type !== 'main_shelter').length;
  const cityLost = standingBefore > 0 && standingAfter === 0 && !s.shelter.inRecoveryMode;
  if (s.resources.stability <= 0 || cityLost) collapse(s);
}

// ── Collapse ────────────────────────────────────────────────────────────────

/**
 * The city breaks down where the disaster is hitting. Only the struck sectors fall, and even there a
 * building survives if a working defense dome covers it (domes can't stop floods; sewers give a flood
 * survival chance). Other sectors, techs, research progress and stored Materials are kept.
 * Only one collapse per strike, then a grace period.
 */
export function collapse(s: GameState, everywhere = false) {
  const impactOn = activeEvents(s).length > 0;
  if (s.shelter.collapseGrace > 0 || (impactOn && s.shelter.collapsedThisImpact)) {
    s.resources.stability = Math.max(1, s.resources.stability);
    return;
  }
  const events = activeEvents(s);
  const ratio = energy(s).ratio;
  const guard = sewerGuard(s);
  // Outside a strike (stability lost to accidents and unrest) nothing physical falls, unless forced from Debug.
  const hitSectors = everywhere ? new Set<SectorId>(s.buildings.map((b) => b.sector)) : struckSectors(events);
  const falls = (b: Building) => {
    if (b.type === 'main_shelter' || !hitSectors.has(b.sector)) return false;
    const pl = plotOf(b);
    const evs = everywhere ? ['earthquake' as DisasterId] : events.filter((e) => DISASTER_DEFS[e].sectors.includes(b.sector));
    const domed = coverageAt(s, pl.x, pl.y, ratio) > 0;
    if (evs.some((e) => e !== 'flood') && !domed) return true;
    if (evs.includes('flood') && Math.random() >= guard.local(pl.region)) return true;
    return false;
  };
  const lostB = s.buildings.filter(falls);
  let salvage = 0;
  for (const b of lostB) {
    evacuate(s, b, s.activeReport);
    salvage += buildCost(s, b.type) * PRODUCTION.collapseSalvage * b.progress;
    if (s.activeReport) s.activeReport.structures.destroyed.push(b.type);
  }
  s.buildings = s.buildings.filter((b) => !lostB.includes(b));

  // People caught outside a building's places in a struck sector may not make it. The survivor core is guaranteed.
  const exposed = (p: Person) => !sheltered(p) && hitSectors.has(sectorAt(p.x, p.y));
  const ranked = [...s.people].sort((a, b) => Number(exposed(a)) - Number(exposed(b)));
  const survivors = ranked.filter((p, i) => i < s.shelter.minSurvivors || !exposed(p) || Math.random() < PRODUCTION.collapseExposedSurvival);
  const lostP = s.people.length - survivors.length;
  s.metrics.deaths += lostP;
  if (s.activeReport) s.activeReport.people.killed += lostP;
  s.people = s.people.filter((p) => survivors.includes(p));

  s.resources.materials = Math.min(materialCap(s), Math.max(PRODUCTION.recoveryMaterialCushion, s.resources.materials + salvage));
  s.resources.stability = Math.max(s.resources.stability, PRODUCTION.recoveryStabilityAfterCollapse);
  s.shelter.inRecoveryMode = true;
  s.shelter.collapseGrace = PRODUCTION.collapseGraceSec;
  if (impactOn) s.shelter.collapsedThisImpact = true;
  s.metrics.collapses++;
  const where = [...hitSectors].map((x) => t('s.' + x)).join(', ');
  log(s, `${t('collapse')}${where ? ` — ${where}: ${lostB.length} ${t('collapseLost')}` : ''}`, 'bad');
}

// ── Defects ─────────────────────────────────────────────────────────────────

/** 1–2 defects per period of 3–6 waves, each on a random working self-running building. */
function updateDefects(s: GameState) {
  const D = s.defects;
  if (D.periodEnd === null || s.time >= D.periodEnd) {
    const r = ([a, b]: [number, number]) => a + Math.random() * (b - a);
    const len = r(DEFECTS.periodWaves) * s.wave.durationSec;
    const n = DEFECTS.perPeriod[0] + Math.floor(Math.random() * (DEFECTS.perPeriod[1] - DEFECTS.perPeriod[0] + 1));
    D.queue = Array.from({ length: n }, () => s.time + Math.random() * len).sort((a, b) => a - b);
    D.periodEnd = s.time + len;
  }
  while (D.queue.length && s.time >= D.queue[0]) {
    D.queue.shift();
    breakDown(s);
  }
}

/** Break a random working self-running building. Returns it (or null if there was nothing to break). */
export function breakDown(s: GameState): Building | null {
  const pool = s.buildings.filter((b) => DEFECT_TYPES.includes(b.type) && isActive(b) && !b.repairing);
  if (!pool.length) return null;
  const b = pool[Math.floor(Math.random() * pool.length)];
  b.defect = true;
  b.hp = Math.max(1, b.hp - b.maxHp * DEFECTS.hpLoss);
  log(s, `⚠ ${t('defect')}: ${t('b.' + b.type)} (${t('s.' + b.sector)})`, 'bad');
  return b;
}

// ── Tick ────────────────────────────────────────────────────────────────────

export function tick(s: GameState, realDt: number) {
  const dt = realDt * s.speed;
  if (dt <= 0) return;
  advanceClock(s, dt, false);
}

/** Advance simulation by dt seconds, in small steps. */
export function advanceClock(s: GameState, dt: number, fast: boolean) {
  const step = fast ? 0.5 : 0.25;
  while (dt > 0) {
    const d = Math.min(step, dt);
    stepSim(s, d);
    dt -= d;
  }
}

function stepSim(s: GameState, dt: number) {
  s.time += dt;
  const w = s.wave;
  w.elapsedSec += dt;
  const prevPhase = w.phase;
  w.phase = phaseAt(w.elapsedSec / w.durationSec);

  // Forecast reveal persists once the sensors have seen it.
  const raw = sensorForecast(s);
  if (raw.revealed && !w.impactTriggered) {
    w.warnLevel = Math.max(w.warnLevel, raw.lvl);
    if (w.revealedAt === null) {
      w.revealedAt = w.elapsedSec;
      log(s, `${t('forecast')}: ${w.events.map((e) => t('d.' + e)).join(' + ')}`, 'info');
    }
  }
  if (raw.risk) w.riskKnown = true;

  if (w.phase === 'impact' && !w.impactTriggered) {
    w.impactTriggered = true;
    w.pulseTimer = 0;
    beginImpact(s, w.events, false);
  }
  if (w.phase === 'impact') {
    const impactLen = (PHASES[2].end - PHASES[2].start) * w.durationSec;
    w.pulseTimer += dt;
    while (w.pulseTimer >= IMPACT.pulseIntervalSec) {
      w.pulseTimer -= IMPACT.pulseIntervalSec;
      impactPulse(s, w.events, IMPACT.pulseIntervalSec / impactLen);
    }
  }
  if (prevPhase === 'impact' && w.phase !== 'impact' && !w.impactEnded) {
    w.impactEnded = true;
    if (!s.manualImpact) endImpact(s);
  }

  // Manual (debug) impact
  if (s.manualImpact) {
    const m = s.manualImpact;
    const before = Math.floor((m.total - m.remaining) / IMPACT.pulseIntervalSec);
    m.remaining -= dt;
    const after = Math.floor((m.total - Math.max(0, m.remaining)) / IMPACT.pulseIntervalSec);
    for (let i = before; i < after; i++) impactPulse(s, m.events, IMPACT.pulseIntervalSec / m.total);
    if (m.remaining <= 0) {
      s.manualImpact = null;
      if (!(w.impactTriggered && !w.impactEnded)) endImpact(s);
    }
  }

  if (w.elapsedSec >= w.durationSec) startWave(s, w.number + 1);

  updatePeople(s, dt, s.activeReport);
  updateTrucks(s, dt);
  updateDrones(s, activeEvents(s).length === 0);
  updateDefects(s);
  updateHazards(s);
  syncBuildings(s);
  economy(s, dt);

  if (s.resources.stability <= 0) collapse(s);
  updateHolds(s, dt);
}

/** Stability regained per second right now: 0 during a strike, halved below 70% power. */
export function stabilityRegen(s: GameState): number {
  if (activeEvents(s).length > 0) return 0;
  const bays = operational(s, 'charging_bay').length;
  const eng3 = hasTech(s, 'eng_3') ? TECH_EFFECTS.eng3RecoveryMultiplier : 1;
  return (PRODUCTION.stabilityRegenPerSec + bays * PRODUCTION.bayRegenPerSec) * eng3
    * (s.shelter.inRecoveryMode ? PRODUCTION.recoveryStabilityRegen : 1) * (energy(s).ratio < 0.7 ? 0.5 : 1);
}

/** Materials per second a building yields with `crew` worth of work on site (damage and power included). */
export function materialRate(b: Building, crew: number, ratio: number): number {
  if (!isBuilt(b) || b.hp <= 0 || crew <= 0) return 0;
  const hpF = 0.4 + 0.6 * hpFrac(b);
  if (b.type === 'extractor') {
    const bonus = (b.sector === 'lowlands' ? 1 + PRODUCTION.lowlandsExtractorBonus : 1)
      * (plotOf(b).tags.includes('ore') ? 1 + TERRAIN.oreExtractor : 1);
    return crew * PRODUCTION.extractorPerWorker * bonus * ratio * hpF;
  }
  if (b.type === 'main_shelter') return crew * PRODUCTION.shelterScavengePerWorker * hpF;
  return 0;
}

/**
 * Materials per second the city would make with its current crews at work: building damage, power and
 * damaged or flat robots count, but not whether robots happen to be in shelters or charging right now.
 * Used for the event report's before/after comparison, which is taken around the strike when nobody is working.
 */
export function incomeCapacity(s: GameState): number {
  const ratio = energy(s).ratio;
  let mat = 0;
  for (const b of s.buildings) {
    const crew = s.people.filter((p) => p.job === b.uid && canWork(p)).length;
    mat += materialRate(b, Math.min(crew, BUILDINGS[b.type].maxWorkers), ratio);
  }
  return mat;
}

function economy(s: GameState, dt: number) {
  const ratio = energy(s).ratio;
  const speed = worksSpeed(s);
  const instant = s.instantBuild;

  // Production: only workers on site produce; damage lowers output.
  let mat = 0;
  for (const b of s.buildings) if (b.present > 0) mat += materialRate(b, b.output, ratio);
  s.incomePerSec = mat;
  s.resources.materials = Math.min(materialCap(s), s.resources.materials + mat * dt);

  // Construction & repair: always need a crew on site; more crew = faster.
  for (const b of s.buildings) {
    if (b.progress < 1) {
      if (b.present <= 0) continue;
      const bt = instant ? 1 : BUILDINGS[b.type].buildTime;
      b.progress = Math.min(1, b.progress + (dt / bt) * speed * crewFactor(b.output));
      if (b.progress >= 1) {
        log(s, `${t('b.' + b.type)} ${t('built')}`, b.builtBy ? 'bot' : 'good');
        if (b.type === 'charging_bay') b.spares += BATTERY.sparePerBay; // each bay adds a battery to the supply
        salvage(s, b);
        trimCrew(s, b);
      }
    } else if (b.repairing && b.repairPresent > 0) {
      const rate = instant ? b.maxHp : repairRate(b, speed);
      b.hp = Math.min(b.maxHp, b.hp + rate * dt);
      if (b.hp >= b.maxHp) {
        b.repairing = false;
        b.emergency = false;
        if (b.defect) { b.defect = false; log(s, `🔧 ${t('b.' + b.type)} ${t('fixed')}`, 'good'); }
        finishRepair(s, b);
      }
    }
  }

  // Research needs a robot working in an Engineering Hub.
  if (s.activeResearch) {
    s.activeResearch.progress += (dt / (instant ? 1 : TECHS[s.activeResearch.id].time)) * researchSpeed(s);
    if (s.activeResearch.progress >= 1) {
      s.unlockedTechs.push(s.activeResearch.id);
      log(s, `${t('techDone')}: ${t('t.' + s.activeResearch.id)}`, 'good');
      s.activeResearch = null;
    }
  }

  // Stability regen (not during impact)
  const eng3 = hasTech(s, 'eng_3') ? TECH_EFFECTS.eng3RecoveryMultiplier : 1;
  s.resources.stability = Math.min(100, s.resources.stability + stabilityRegen(s) * dt);

  // Spare batteries recharge; robot factories build new robots (never past the city's places).
  rechargeBatteries(s, dt, ratio);
  updateDepots(s, dt, ratio);
  for (const f of s.buildings) {
    if (f.type !== 'robot_factory' || !isActive(f)) continue;
    if (f.make < 0) {
      const cost = robotCost(s);
      if (s.people.length >= totalPlaces(s) || s.resources.materials < cost) continue;
      s.resources.materials -= cost;
      f.make = 0;
    }
    f.make += (dt / (FACTORY.robotH * CLOCK.hourSec)) * (f.output / BUILDINGS.robot_factory.maxWorkers) * ratio;
    if (f.make >= 1) {
      f.make = -1;
      addPerson(s, plotOf(f));
      log(s, `🤖 ${t('robotBuilt')}`, 'good');
    }
  }

  // New robots come from the factory. After a collapse, working robots are still salvaged from the ruins.
  const startPop = startPopulation(s.playersCount);
  if (s.shelter.inRecoveryMode && s.people.length < startPop) {
    s.popTimer += dt * eng3;
    if (s.popTimer >= PRODUCTION.recoverySurvivorSec) {
      s.popTimer = 0;
      addPerson(s);
      log(s, t('newOperative'), 'good');
    }
  } else {
    s.popTimer = 0;
  }

  // Recovery mode
  if (s.shelter.regroupCooldown > 0) s.shelter.regroupCooldown = Math.max(0, s.shelter.regroupCooldown - dt);
  if (s.shelter.collapseGrace > 0) s.shelter.collapseGrace = Math.max(0, s.shelter.collapseGrace - dt);
  if (s.shelter.inRecoveryMode
    && s.people.length >= startPop * PRODUCTION.recoveryExitPopFraction
    && s.resources.stability >= PRODUCTION.recoveryExitStability) {
    s.shelter.inRecoveryMode = false;
    log(s, t('recoveryDone'), 'good');
  }
}
