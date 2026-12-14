import {
  BUILDINGS, BuildingType, DEFENSE, DISASTER_DEFS, DisasterId, IMPACT, INJURY, PEOPLE, PHASES, PRODUCTION,
  SECTOR_RECTS, SectorId, TECH_EFFECTS, TECHS, TechId, WARNING, waveDuration,
} from './config';
import { t } from './i18n';
import {
  assignJob, coverageAt, defenseRadius, evacuate, injure, syncBuildings, trimCrew, updatePeople,
} from './people';
import { finalizeReport, startReport } from './report';
import {
  addPerson, Building, buildCost, Person, buildingAtPlot, coopSpeed, eventsForWave, GameState, hasTech, hpFrac,
  isBuilt, log, materialCap, operational, phaseAt, plotOf, popCap, sectorAt, standing, threat,
} from './state';

// ── Energy ──────────────────────────────────────────────────────────────────

export interface EnergyInfo {
  generated: number;
  consumed: number;
  ratio: number;
  sources: { label: string; value: number }[];
  consumers: { label: string; value: number }[];
}

export function activeEvents(s: GameState): DisasterId[] {
  if (s.manualImpact) return s.manualImpact.events;
  if (s.wave.impactTriggered && !s.wave.impactEnded) return s.wave.events;
  return [];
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
      let out = def.energy * Math.min(1, b.present / def.maxWorkers);
      if (b.sector === 'north_ridge') out *= 1 + PRODUCTION.northRidgeGenDetBonus;
      if (hasTech(s, 'pwr_1')) out *= 1 + TECH_EFFECTS.pwr1GeneratorBonus;
      out *= 0.5 + 0.5 * hpFrac(b);
      out *= 1 - penalty;
      sources.push({ label: b.uid, value: out });
    } else if (b.present > 0) {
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
  return Math.max(s.wave.warnLevel, sensorLevel(s));
}

/** What staffed sensors can read right now. */
function sensorLevel(s: GameState): number {
  if (operational(s, 'detection').length === 0) return 0; // needs a staffed station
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
  return { revealed, risk, secondsToImpact };
}

export function forecast(s: GameState): Forecast {
  const raw = sensorForecast(s);
  const revealed = s.wave.impactTriggered || s.wave.revealedAt !== null || raw.revealed;
  const risk = s.wave.riskKnown || raw.risk;
  const riskSectors = risk ? [...new Set(s.wave.events.flatMap((e) => DISASTER_DEFS[e].sectors))] : [];
  return { revealed, riskSectors, secondsToImpact: raw.secondsToImpact };
}

// ── Speed multipliers ───────────────────────────────────────────────────────

export function worksSpeed(s: GameState): number {
  const ratio = energy(s).ratio;
  let m = coopSpeed(s);
  m *= 1 + operational(s, 'engineering').reduce(
    (a, h) => a + (PRODUCTION.engineeringSpeedPerHub + h.present * PRODUCTION.engineeringSpeedPerWorker) * ratio, 0);
  if (hasTech(s, 'eng_2')) m *= 1 + TECH_EFFECTS.eng2SpeedBonus;
  return m;
}

const crewFactor = (present: number) => (present <= 0 ? 0 : 1 + PEOPLE.crewSpeedPerExtraWorker * (present - 1));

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
    progress: 0, workers: 0, present: 0, repairing: false, builtBy: by,
  };
  s.buildings.push(b);
  for (let i = 0; i < PEOPLE.autoAssignOnBuild; i++) assignJob(s, b);
  return b;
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
  if (b.workers === 0) assignJob(s, b); // repairs always need a crew
  return true;
}

export function demolish(s: GameState, b: Building) {
  if (b.type === 'main_shelter') return;
  s.resources.materials += Math.round(buildCost(s, b.type) * 0.3 * hpFrac(b) * b.progress);
  evacuate(s, b, null);
  s.buildings = s.buildings.filter((x) => x !== b);
}

export function techAvailable(s: GameState, id: TechId): boolean {
  const def = TECHS[id];
  if (hasTech(s, id)) return false;
  if (def.requires && !hasTech(s, def.requires)) return false;
  return standing(s, def.station).length > 0;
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
  s.cover = on;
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

function beginImpact(s: GameState, events: DisasterId[], manual: boolean) {
  if (!s.activeReport) s.activeReport = startReport(s, events, manual, warningLevel(s));
  log(s, `${t('impactStart')}: ${events.map((e) => t('d.' + e)).join(' + ')}`, 'bad');
  if (!s.cover) {
    s.cover = true; // panic: everyone runs for the nearest shelter
    log(s, t('autoCover'), 'bad');
  }
}

function endImpact(s: GameState) {
  log(s, t('impactEnd'), 'good');
  if (s.activeReport) {
    finalizeReport(s, s.activeReport);
    s.activeReport = null;
  }
  setCover(s, false);
}

// ── Impact resolution ───────────────────────────────────────────────────────

function rectsIntersectCircle(sector: SectorId, cx: number, cy: number, r: number) {
  return SECTOR_RECTS[sector].some((rc) => {
    const nx = Math.max(rc.x, Math.min(cx, rc.x + rc.w));
    const ny = Math.max(rc.y, Math.min(cy, rc.y + rc.h));
    return Math.hypot(nx - cx, ny - cy) <= r;
  });
}

/** Apply one pulse of damage representing `share` of the full impact. */
function impactPulse(s: GameState, events: DisasterId[], share: number) {
  const report = s.activeReport;
  const th = threat(s);
  const ratio = energy(s).ratio;
  const warnKnown = s.manualImpact ? true : s.wave.revealedAt !== null;
  const warn = warnKnown ? WARNING.mitigation[warningLevel(s)] : 0;
  const eng1 = hasTech(s, 'eng_1') ? TECH_EFFECTS.eng1DamageReduction : 0;
  const hubs = Math.min(0.2, operational(s, 'engineering').length * IMPACT.engineeringReductionPerHub);
  const pulse = share * (events.length > 1 ? IMPACT.combinedEventFactor : 1);
  let mitigated = 0;

  for (const e of events) {
    const def = DISASTER_DEFS[e];
    const climate = def.climate && hasTech(s, 'pwr_2') ? TECH_EFFECTS.pwr2ClimateReduction : 0;
    const factorAt = (sector: SectorId) => {
      if (e === 'flood' && sector === 'center') return 0; // high ground
      return def.sectors.includes(sector) ? 1 : def.offSectorFactor;
    };

    // Buildings
    for (const b of s.buildings) {
      let factor = factorAt(b.sector);
      if (factor <= 0) continue;
      if (def.vulnerable.includes(b.type)) factor *= 1.6;
      if (!isBuilt(b)) factor *= 1.3;
      const pl = plotOf(b);
      const d0 = def.hpDamage * pulse * th * factor * (0.6 + Math.random() * 0.8);
      const d1 = d0 * (1 - climate);
      const d2 = d1 * (1 - coverageAt(s, pl.x, pl.y, ratio));
      const d3 = d2 * (1 - eng1);
      const d4 = d3 * (1 - hubs);
      const d5 = d4 * (1 - warn);
      mitigated += d0 - d5;
      b.hp -= d5;
      if (b.type === 'main_shelter') b.hp = Math.max(b.maxHp * PEOPLE.mainShelterMinHp, b.hp);
      if (report) {
        report.structures.hpRaw += d0;
        report.structures.hpDealt += d5;
        report.mitigation.climate += d0 - d1;
        report.mitigation.defense += d1 - d2;
        report.mitigation.tech += d2 - d3;
        report.mitigation.engineering += d3 - d4;
        report.mitigation.warning += d4 - d5;
        if (d5 > 0.5 && !report.damagedUids.includes(b.uid)) report.damagedUids.push(b.uid);
      }
    }

    // Stability: defenses covering any part of a target sector soften the shock.
    const covering = standing(s, 'defense').filter((d) => d.present > 0 && def.sectors.some((sec) => {
      const pl = plotOf(d);
      return rectsIntersectCircle(sec, pl.x, pl.y, defenseRadius(d));
    })).length;
    const stabDef = Math.min(DEFENSE.stabilityCap, covering * DEFENSE.stabilityPerDefense);
    const rawStab = def.stability * pulse * th;
    const stab = rawStab * (1 - climate) * (1 - stabDef) * (1 - warn);
    s.resources.stability -= stab;
    if (report) { report.resources.stabilityLost += stab; report.resources.stabilityMitigated += rawStab - stab; }

    // Exposed stock (staffed warehouses protect half)
    if (def.materialLoss > 0) {
      const prot = operational(s, 'warehouse').length > 0 ? PRODUCTION.warehouseProtection : 0;
      const k = def.materialLoss * pulse * Math.min(1.5, th) * (1 - warn);
      const lost = s.resources.materials * (1 - prot) * k;
      s.resources.materials -= lost;
      if (report) { report.resources.materialsLost += lost; report.resources.materialsProtected += s.resources.materials * prot * k; }
    }

    // People outside a shelter in the affected area
    const severity = def.hpDamage / INJURY.severityDivisor;
    const heavy = severity >= INJURY.heavyThreshold ? INJURY.heavyMultiplier : 1;
    for (const p of [...s.people]) {
      if (p.inside === 'shelter') continue;
      const factor = factorAt(sectorAt(p.x, p.y));
      if (factor <= 0) continue;
      const exposure = p.inside ? 'building' : 'open';
      const base = exposure === 'open' ? INJURY.openRisk : INJURY.buildingRisk;
      const risk = base * pulse * severity * heavy * Math.sqrt(th) * factor * (1 - coverageAt(s, p.x, p.y, ratio));
      if (Math.random() < risk) injure(s, p, exposure, severity * heavy, report);
    }
  }
  s.metrics.damageMitigated += mitigated;

  // Destruction
  const standingBefore = s.buildings.filter((b) => b.type !== 'main_shelter').length;
  for (const b of [...s.buildings]) {
    if (b.hp <= 0 && b.type !== 'main_shelter') {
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

export function collapse(s: GameState) {
  if (s.shelter.collapseGrace > 0) { s.resources.stability = Math.max(1, s.resources.stability); return; }
  s.buildings = s.buildings.filter((b) => b.type === 'main_shelter');
  const shelter = s.buildings[0];
  // Everyone inside a shelter survives; people caught outside may not. The survivor core is guaranteed.
  const safe = (p: Person) => p.inside === 'shelter';
  const ranked = [...s.people].sort((a, b) => Number(safe(b)) - Number(safe(a)) || Number(a.injured) - Number(b.injured));
  const survivors = ranked.filter((p, i) => i < s.shelter.minSurvivors || safe(p) || Math.random() < PRODUCTION.collapseExposedSurvival);
  const lost = s.people.length - survivors.length;
  s.metrics.deaths += lost;
  if (s.activeReport) s.activeReport.people.killed += lost;
  const pl = plotOf(shelter);
  for (const p of survivors) {
    Object.assign(p, {
      job: null, dest: { kind: 'loiter', uid: null }, at: null, inside: null,
      x: pl.x + (Math.random() - 0.5) * 80, y: pl.y + 60, injured: false, injuredFor: 0, heal: 0, bleedChecked: false, enterT: 0,
    });
  }
  s.people = survivors;
  s.resources.materials = Math.max(PRODUCTION.recoveryMaterialCushion, Math.min(s.resources.materials, materialCap(s)));
  s.resources.stability = PRODUCTION.recoveryStabilityAfterCollapse;
  s.activeResearch = null;
  s.shelter.inRecoveryMode = true;
  s.shelter.collapseGrace = PRODUCTION.collapseGraceSec;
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
  w.warnLevel = Math.max(w.warnLevel, sensorLevel(s));
  const raw = sensorForecast(s);
  if (raw.revealed && w.revealedAt === null && !w.impactTriggered) {
    w.revealedAt = w.elapsedSec;
    log(s, `${t('forecast')}: ${w.events.map((e) => t('d.' + e)).join(' + ')}`, 'info');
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
  syncBuildings(s);
  economy(s, dt);

  if (s.resources.stability <= 0) collapse(s);
}

function economy(s: GameState, dt: number) {
  const ratio = energy(s).ratio;
  const speed = worksSpeed(s);
  const instant = s.instantBuild;

  // Production: only workers on site produce; damage lowers output.
  let mat = 0;
  for (const b of s.buildings) {
    if (!isBuilt(b) || b.hp <= 0 || b.present <= 0) continue;
    const hpF = 0.4 + 0.6 * hpFrac(b);
    if (b.type === 'extractor') {
      let r = b.present * PRODUCTION.extractorPerWorker;
      if (b.sector === 'lowlands') r *= 1 + PRODUCTION.lowlandsExtractorBonus;
      mat += r * ratio * hpF;
    } else if (b.type === 'main_shelter') {
      mat += b.present * PRODUCTION.shelterScavengePerWorker * hpF;
    }
  }
  s.incomePerSec = mat;
  s.incomeAvg += (mat - s.incomeAvg) * Math.min(1, dt / 60);
  s.resources.materials = Math.min(materialCap(s), s.resources.materials + mat * dt);

  // Construction & repair: always need a crew on site; more crew = faster.
  for (const b of s.buildings) {
    if (b.progress < 1) {
      if (b.present <= 0) continue;
      const bt = instant ? 1 : BUILDINGS[b.type].buildTime;
      b.progress = Math.min(1, b.progress + (dt / bt) * speed * crewFactor(b.present));
      if (b.progress >= 1) {
        log(s, `${t('b.' + b.type)} ${t('built')}`, b.builtBy ? 'bot' : 'good');
        trimCrew(s, b);
      }
    } else if (b.repairing && b.present > 0) {
      const rate = instant ? b.maxHp : PRODUCTION.repairHpPerSec * speed * crewFactor(b.present);
      b.hp = Math.min(b.maxHp, b.hp + rate * dt);
      if (b.hp >= b.maxHp) { b.repairing = false; trimCrew(s, b); }
    }
  }

  // Research needs a staffed station of the right kind.
  if (s.activeResearch) {
    const def = TECHS[s.activeResearch.id];
    const stations = operational(s, def.station);
    if (stations.length > 0) {
      const time = instant ? 1 : def.time;
      const staff = stations.reduce((a, st) => a + st.present, 0);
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
  const housing = operational(s, 'housing').length;
  const eng3 = hasTech(s, 'eng_3') ? TECH_EFFECTS.eng3RecoveryMultiplier : 1;
  if (activeEvents(s).length === 0) {
    const regen = (PRODUCTION.stabilityRegenPerSec + housing * PRODUCTION.housingRegenPerSec) * eng3;
    s.resources.stability = Math.min(100, s.resources.stability + regen * (ratio < 0.7 ? 0.5 : 1) * dt);
  }

  // Population growth (staffed rescue posts speed it up)
  const cap = popCap(s);
  if (s.people.length < cap) {
    let rate = (1 + housing * PRODUCTION.popGrowthHousingSpeedup) * eng3;
    if (s.shelter.inRecoveryMode) rate *= PRODUCTION.recoveryPopMultiplier;
    s.popTimer += dt * rate;
    if (s.popTimer >= PRODUCTION.popGrowthIntervalSec) {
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
    && s.people.length >= cap * PRODUCTION.recoveryExitPopFraction
    && s.resources.stability >= PRODUCTION.recoveryExitStability) {
    s.shelter.inRecoveryMode = false;
    log(s, t('recoveryDone'), 'good');
  }
}
