import {
  BUILDINGS, BuildingType, DISASTER_DEFS, DisasterId, IMPACT, PHASES, PRODUCTION, SectorId,
  TECH_EFFECTS, TECHS, TechId, WARNING, waveDuration,
} from './config';
import { t } from './i18n';
import {
  Building, buildCost, buildingAtPlot, coopSpeed, eventsForWave, GameState, hasTech, idleWorkers,
  isBuilt, log, materialCap, operational, phaseAt, popCap, threat,
} from './state';

// ── Energy ──────────────────────────────────────────────────────────────────

export interface EnergyInfo { generated: number; consumed: number; ratio: number }

export function activeEvents(s: GameState): DisasterId[] {
  if (s.manualImpact) return s.manualImpact.events;
  if (s.wave.impactTriggered && !s.wave.impactEnded) return s.wave.events;
  return [];
}

export function energy(s: GameState): EnergyInfo {
  let generated = s.resources.baseEnergy;
  let consumed = 0;
  const penalty = activeEvents(s).reduce((m, e) => Math.max(m, DISASTER_DEFS[e].powerPenalty), 0);
  for (const b of s.buildings) {
    if (!isBuilt(b) || b.hp <= 0) continue;
    const def = BUILDINGS[b.type];
    if (b.type === 'generator') {
      let out = def.energy;
      if (b.sector === 'north_ridge') out *= 1 + PRODUCTION.northRidgeGenDetBonus;
      if (hasTech(s, 'pwr_1')) out *= 1 + TECH_EFFECTS.pwr1GeneratorBonus;
      if (b.workers < def.maxWorkers) out *= PRODUCTION.generatorUnstaffedFactor;
      out *= 0.5 + 0.5 * (b.hp / b.maxHp);
      out *= 1 - penalty;
      generated += out;
    } else if (def.energy > 0) {
      generated += def.energy;
    } else {
      consumed += -def.energy;
    }
  }
  const ratio = consumed <= 0 ? 1 : Math.min(1, generated / consumed);
  return { generated, consumed, ratio };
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

export function forecast(s: GameState): Forecast {
  const lvl = warningLevel(s);
  const impactAt = PHASES[2].start * s.wave.durationSec;
  const secondsToImpact = impactAt - s.wave.elapsedSec;
  const remainingFrac = 1 - s.wave.elapsedSec / s.wave.durationSec;
  let revealed = s.wave.impactTriggered;
  let risk = false;
  if (lvl >= 3) { revealed = true; risk = true; }
  else if (lvl === 2 && remainingFrac <= WARNING.level2RemainingFraction) { revealed = true; risk = true; }
  else if (lvl >= 1 && secondsToImpact <= WARNING.level1SecondsBeforeImpact) revealed = true;
  if (lvl === 2 && secondsToImpact <= WARNING.level1SecondsBeforeImpact) revealed = true;
  const riskSectors = risk
    ? [...new Set(s.wave.events.flatMap((e) => DISASTER_DEFS[e].sectors))]
    : [];
  return { revealed, riskSectors, secondsToImpact };
}

// ── Speed multipliers ───────────────────────────────────────────────────────

export function worksSpeed(s: GameState): number {
  const hubs = operational(s, 'engineering');
  const ratio = energy(s).ratio;
  let m = coopSpeed(s);
  m *= 1 + hubs.length * PRODUCTION.engineeringSpeedPerHub * ratio
    + hubs.reduce((a, h) => a + h.workers, 0) * PRODUCTION.engineeringSpeedPerWorker * ratio;
  if (hasTech(s, 'eng_2')) m *= 1 + TECH_EFFECTS.eng2SpeedBonus;
  return m;
}

// ── Player actions ──────────────────────────────────────────────────────────

export function canBuild(s: GameState, type: BuildingType): boolean {
  return BUILDINGS[type].buildable && s.resources.materials >= buildCost(s, type);
}

export function build(s: GameState, type: BuildingType, sector: SectorId, slot: number, by = 0): Building | null {
  if (!canBuild(s, type) || buildingAtPlot(s, sector, slot)) return null;
  s.resources.materials -= buildCost(s, type);
  const def = BUILDINGS[type];
  const b: Building = {
    uid: `b_${++s.uidSeq}`, type, sector, slotIndex: slot, hp: def.maxHp, maxHp: def.maxHp,
    progress: 0, workers: 0, repairing: false, builtBy: by,
  };
  s.buildings.push(b);
  // auto-assign one idle worker if available
  if (idleWorkers(s) > 0) b.workers = 1;
  return b;
}

export function setWorkers(s: GameState, b: Building, n: number) {
  const max = BUILDINGS[b.type].maxWorkers;
  const target = Math.max(0, Math.min(max, n));
  const delta = target - b.workers;
  if (delta > 0 && idleWorkers(s) < delta) return;
  b.workers = target;
}

export function repairCost(b: Building): number {
  return Math.ceil((b.maxHp - b.hp) * PRODUCTION.repairCostPerHp);
}

export function repair(s: GameState, b: Building): boolean {
  if (b.repairing || b.hp >= b.maxHp || !isBuilt(b)) return false;
  const c = repairCost(b);
  if (s.resources.materials < c) return false;
  s.resources.materials -= c;
  b.repairing = true;
  return true;
}

export function demolish(s: GameState, b: Building) {
  if (b.type === 'main_shelter') return;
  s.resources.materials += Math.round(buildCost(s, b.type) * 0.3 * (b.hp / b.maxHp) * b.progress);
  s.buildings = s.buildings.filter((x) => x !== b);
}

export function techAvailable(s: GameState, id: TechId): boolean {
  const def = TECHS[id];
  if (hasTech(s, id)) return false;
  if (def.requires && !hasTech(s, def.requires)) return false;
  return operational(s, def.station).length > 0;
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

// ── Wave control ────────────────────────────────────────────────────────────

export function startWave(s: GameState, n: number) {
  s.wave = {
    number: n, durationSec: waveDuration(n), elapsedSec: 0, phase: 'prep',
    impactTriggered: false, impactEnded: false, events: eventsForWave(n), pulseTimer: 0,
  };
  s.metrics.maxWave = Math.max(s.metrics.maxWave, n);
  log(s, `${t('waveStart')} ${n}`, 'info');
}

export function skipPhase(s: GameState) {
  const idx = PHASES.findIndex((p) => p.id === s.wave.phase);
  if (idx === PHASES.length - 1) { startWave(s, s.wave.number + 1); return; }
  // When skipping past impact, resolve remaining impact instantly.
  if (s.wave.phase === 'impact' || s.wave.phase === 'alert') {
    const target = PHASES[idx + 1].start * s.wave.durationSec;
    advanceClock(s, target - s.wave.elapsedSec, true);
    return;
  }
  s.wave.elapsedSec = PHASES[idx + 1].start * s.wave.durationSec;
}

export function triggerManual(s: GameState, events: DisasterId[]) {
  const dur = 20;
  s.manualImpact = { events, remaining: dur, total: dur };
  log(s, `${t('impactStart')}: ${events.map((e) => t('d.' + e)).join(' + ')}`, 'bad');
}

// ── Impact resolution ───────────────────────────────────────────────────────

function defenseFactor(s: GameState, sector: SectorId) {
  const defs = operational(s, 'defense').filter((d) => d.sector === sector);
  const ratio = energy(s).ratio;
  const units = defs.reduce((a, d) => {
    const bonus = d.sector === 'perimeter' ? 1 + PRODUCTION.perimeterDefenseBonus : 1;
    const staffed = d.workers > 0 ? 1 : 0.6;
    return a + bonus * staffed * ratio;
  }, 0);
  return {
    hp: Math.min(IMPACT.defenseReductionCap, units * IMPACT.defenseReductionPerUnit),
    stab: Math.min(IMPACT.defenseStabilityCap, units * IMPACT.defenseStabilityPerUnit),
  };
}

/** Apply one pulse of damage representing `share` of the full impact. */
function impactPulse(s: GameState, events: DisasterId[], share: number) {
  const th = threat(s);
  const warn = WARNING.mitigation[warningLevel(s)] * (forecast(s).revealed || s.manualImpact ? 1 : 0);
  const eng1 = hasTech(s, 'eng_1') ? TECH_EFFECTS.eng1DamageReduction : 0;
  const hubs = Math.min(0.2, operational(s, 'engineering').length * IMPACT.engineeringReductionPerHub);
  let mitigated = 0;
  const combo = events.length > 1 ? IMPACT.combinedEventFactor : 1;
  share *= combo;

  for (const e of events) {
    const def = DISASTER_DEFS[e];
    const climate = def.climate && hasTech(s, 'pwr_2') ? 1 - TECH_EFFECTS.pwr2ClimateReduction : 1;

    // buildings
    for (const b of s.buildings) {
      if (b.type === 'main_shelter') continue;
      const inTarget = def.sectors.includes(b.sector);
      let factor = inTarget ? 1 : def.offSectorFactor;
      if (e === 'flood' && b.sector === 'center') factor = 0;
      if (factor <= 0) continue;
      if (def.vulnerable.includes(b.type)) factor *= 1.6;
      if (!isBuilt(b)) factor *= 1.3;
      const raw = def.hpDamage * share * th * factor * climate * (0.6 + Math.random() * 0.8);
      const dfn = defenseFactor(s, b.sector);
      const mult = (1 - dfn.hp) * (1 - eng1) * (1 - warn) * (1 - hubs);
      const dealt = raw * mult;
      mitigated += raw - dealt;
      b.hp -= dealt;
      if (dealt > 0) b.repairing = false;
    }

    // stability
    const stabDefense = Math.max(...def.sectors.map((sec) => defenseFactor(s, sec).stab));
    const rawStab = def.stability * share * th * climate;
    const stab = rawStab * (1 - stabDefense) * (1 - warn);
    mitigated += rawStab - stab;
    s.resources.stability -= stab;

    // exposed stock
    if (def.materialLoss > 0) {
      const protectedFrac = operational(s, 'warehouse').length > 0 ? 0.5 : 0;
      const exposed = s.resources.materials * (1 - protectedFrac);
      s.resources.materials -= exposed * def.materialLoss * share * Math.min(1.5, th) * (1 - warn);
    }
  }
  s.metrics.damageMitigated += mitigated;

  // destruction
  const standingBefore = s.buildings.filter((b) => b.type !== 'main_shelter').length;
  for (const b of [...s.buildings]) {
    if (b.hp <= 0 && b.type !== 'main_shelter') {
      s.buildings = s.buildings.filter((x) => x !== b);
      log(s, `${t('b.' + b.type)} (${t('s.' + b.sector)}) ${t('destroyed')}`, 'bad');
    }
  }

  // casualties
  if (s.resources.stability < IMPACT.casualtyStabilityThreshold
    && s.resources.populationTotal > s.shelter.minSurvivors
    && Math.random() < IMPACT.casualtyChancePerPulse) {
    s.resources.populationTotal--;
    trimWorkers(s);
    log(s, t('casualty'), 'bad');
  }
  s.resources.stability = Math.max(0, s.resources.stability);
  s.resources.materials = Math.max(0, s.resources.materials);

  // Collapse: stability gone, or every non-shelter structure lost in this impact.
  const standingAfter = s.buildings.filter((b) => b.type !== 'main_shelter').length;
  if (s.resources.stability <= 0 || (standingBefore > 0 && standingAfter === 0)) collapse(s);
}

function trimWorkers(s: GameState) {
  let over = s.buildings.reduce((a, b) => a + b.workers, 0) - s.resources.populationTotal;
  for (const b of [...s.buildings].reverse()) {
    while (over > 0 && b.workers > 0) { b.workers--; over--; }
  }
}

// ── Collapse ────────────────────────────────────────────────────────────────

export function collapse(s: GameState) {
  s.buildings = s.buildings.filter((b) => b.type === 'main_shelter');
  const shelter = s.buildings[0];
  shelter.workers = Math.min(shelter.workers, s.shelter.minSurvivors);
  s.resources.populationTotal = s.shelter.minSurvivors;
  s.resources.materials = Math.max(PRODUCTION.recoveryMaterialCushion, Math.min(s.resources.materials, materialCap(s)));
  s.resources.stability = PRODUCTION.recoveryStabilityAfterCollapse;
  s.activeResearch = null;
  s.shelter.inRecoveryMode = true;
  s.metrics.collapses++;
  log(s, t('collapse'), 'bad');
}

// ── Tick ────────────────────────────────────────────────────────────────────

export function tick(s: GameState, realDt: number) {
  const dt = realDt * s.speed;
  if (dt <= 0) return;
  advanceClock(s, dt, false);
}

/** Advance simulation by dt seconds, in small steps. */
export function advanceClock(s: GameState, dt: number, fast: boolean) {
  const step = fast ? 1 : 0.25;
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
  const frac = w.elapsedSec / w.durationSec;
  const prevPhase = w.phase;
  w.phase = phaseAt(frac);

  // Impact phase begins
  if (w.phase === 'impact' && !w.impactTriggered) {
    w.impactTriggered = true;
    w.pulseTimer = 0;
    log(s, `${t('impactStart')}: ${w.events.map((e) => t('d.' + e)).join(' + ')}`, 'bad');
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
    log(s, t('impactEnd'), 'good');
  }

  // Manual (debug) impact
  if (s.manualImpact) {
    const m = s.manualImpact;
    const before = Math.floor((m.total - m.remaining) / IMPACT.pulseIntervalSec);
    m.remaining -= dt;
    const after = Math.floor((m.total - Math.max(0, m.remaining)) / IMPACT.pulseIntervalSec);
    for (let i = before; i < after; i++) impactPulse(s, m.events, IMPACT.pulseIntervalSec / m.total);
    if (m.remaining <= 0) { s.manualImpact = null; log(s, t('impactEnd'), 'good'); }
  }

  // Wave end
  if (w.elapsedSec >= w.durationSec) startWave(s, w.number + 1);

  economy(s, dt);

  if (s.resources.stability <= 0) collapse(s);
}

function economy(s: GameState, dt: number) {
  const en = energy(s);
  const ratio = en.ratio;
  const speed = worksSpeed(s);
  const instant = s.instantBuild;

  // Production
  let mat = 0;
  for (const b of s.buildings) {
    if (!isBuilt(b) || b.hp <= 0) continue;
    const hpF = 0.4 + 0.6 * (b.hp / b.maxHp);
    if (b.type === 'extractor') {
      let r = b.workers > 0 ? b.workers * PRODUCTION.extractorPerWorker : PRODUCTION.extractorUnstaffed;
      if (b.sector === 'lowlands') r *= 1 + PRODUCTION.lowlandsExtractorBonus;
      mat += r * ratio * hpF;
    } else if (b.type === 'main_shelter') {
      mat += b.workers * PRODUCTION.shelterScavengePerWorker;
    }
  }
  s.resources.materials = Math.min(materialCap(s), s.resources.materials + mat * dt);

  // Construction & repair
  for (const b of s.buildings) {
    if (b.progress < 1) {
      const bt = instant ? 1 : BUILDINGS[b.type].buildTime;
      const workerBoost = 1 + b.workers * 0.15;
      b.progress = Math.min(1, b.progress + (dt / bt) * speed * workerBoost);
      if (b.progress >= 1) {
        log(s, `${t('b.' + b.type)} ${t('built')}`, b.builtBy ? 'bot' : 'good');
      }
    } else if (b.repairing) {
      const rate = instant ? b.maxHp : PRODUCTION.repairHpPerSec * speed;
      b.hp = Math.min(b.maxHp, b.hp + rate * dt);
      if (b.hp >= b.maxHp) b.repairing = false;
    }
  }

  // Research
  if (s.activeResearch) {
    const def = TECHS[s.activeResearch.id];
    const stations = operational(s, def.station);
    if (stations.length > 0) {
      const time = instant ? 1 : def.time;
      const staff = stations.reduce((a, st) => a + st.workers, 0);
      const rs = coopSpeed(s) * (0.7 + 0.1 * Math.min(4, staff)) * Math.max(0.3, ratio);
      s.activeResearch.progress += (dt / time) * rs;
      if (s.activeResearch.progress >= 1) {
        s.unlockedTechs.push(s.activeResearch.id);
        log(s, `${t('techDone')}: ${t('t.' + s.activeResearch.id)}`, 'good');
        s.activeResearch = null;
      }
    }
  }

  // Stability regen (not during impact)
  const impacting = activeEvents(s).length > 0;
  const eng3 = hasTech(s, 'eng_3') ? 2 : 1;
  if (!impacting) {
    const regen = (PRODUCTION.stabilityRegenPerSec + operational(s, 'housing').length * PRODUCTION.housingRegenPerSec) * eng3;
    const powerPenalty = ratio < 0.7 ? 0.5 : 1;
    s.resources.stability = Math.min(100, s.resources.stability + regen * powerPenalty * dt);
  }

  // Population growth
  const cap = popCap(s);
  if (s.resources.populationTotal < cap) {
    const housing = operational(s, 'housing').length;
    let rate = (1 + housing * PRODUCTION.popGrowthHousingSpeedup) * eng3;
    if (s.shelter.inRecoveryMode) rate *= PRODUCTION.recoveryPopMultiplier;
    s.popTimer += dt * rate;
    if (s.popTimer >= PRODUCTION.popGrowthIntervalSec) {
      s.popTimer = 0;
      s.resources.populationTotal++;
      log(s, t('newOperative'), 'good');
    }
  } else {
    s.popTimer = 0;
    if (s.resources.populationTotal > cap) {
      s.resources.populationTotal = Math.max(s.shelter.minSurvivors, cap);
      trimWorkers(s);
    }
  }

  // Recovery mode
  if (s.shelter.regroupCooldown > 0) s.shelter.regroupCooldown = Math.max(0, s.shelter.regroupCooldown - dt);
  if (s.shelter.inRecoveryMode
    && s.resources.populationTotal >= cap * PRODUCTION.recoveryExitPopFraction
    && s.resources.stability >= PRODUCTION.recoveryExitStability) {
    s.shelter.inRecoveryMode = false;
    log(s, t('recoveryDone'), 'good');
  }
}
