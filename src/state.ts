import {
  BUILDINGS, BuildingType, CAPS, COOP, DisasterId, PHASES, PhaseId, PLOT_GRID, PLOT_SIZE,
  SECTOR_RECTS, SECTORS, SectorId, START, TechId, THREAT_PER_WAVE, waveDuration, WAVE_INTRO,
} from './config';

export interface Building {
  uid: string;
  type: BuildingType;
  sector: SectorId;
  slotIndex: number;
  hp: number;
  maxHp: number;
  progress: number; // 0..1 construction
  workers: number;
  repairing: boolean;
  builtBy: number;  // 0 = human player, 1..3 = bot ally
}

export interface Plot {
  sector: SectorId;
  slotIndex: number;
  x: number; // centre in world coords
  y: number;
}

export interface LogEntry { t: number; wave: number; msg: string; kind: 'info' | 'good' | 'bad' | 'bot' }

export interface GameState {
  mode: 'solo' | 'coop';
  playersCount: number;
  botAllies: boolean;
  speed: number;
  instantBuild: boolean;
  forcedWarning: number | null;
  wave: {
    number: number;
    durationSec: number;
    elapsedSec: number;
    phase: PhaseId;
    impactTriggered: boolean;
    impactEnded: boolean;
    events: DisasterId[];
    pulseTimer: number;
  };
  resources: {
    materials: number;
    baseEnergy: number;
    populationTotal: number;
    stability: number;
  };
  shelter: {
    minSurvivors: number;
    inRecoveryMode: boolean;
    regroupCooldown: number;
  };
  unlockedTechs: TechId[];
  activeResearch: { id: TechId; progress: number } | null;
  buildings: Building[];
  metrics: { maxWave: number; collapses: number; damageMitigated: number };
  // runtime (not part of canonical snapshot)
  time: number;
  popTimer: number;
  botTimer: number;
  uidSeq: number;
  log: LogEntry[];
  /** Manually triggered disasters (debug) that run outside the wave clock. */
  manualImpact: { events: DisasterId[]; remaining: number; total: number } | null;
}

export const PLOTS: Plot[] = buildPlots();

function buildPlots(): Plot[] {
  const plots: Plot[] = [];
  for (const sector of SECTORS) {
    let slot = 0;
    SECTOR_RECTS[sector].forEach((r, i) => {
      const [cols, rows] = PLOT_GRID[sector][i];
      const gx = r.w / cols;
      const gy = r.h / rows;
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          plots.push({ sector, slotIndex: slot++, x: r.x + gx * (col + 0.5), y: r.y + gy * (row + 0.5) + 12 });
        }
      }
    });
  }
  return plots;
}

export function plotAt(sector: SectorId, slot: number): Plot | undefined {
  return PLOTS.find((p) => p.sector === sector && p.slotIndex === slot);
}

export function pickPlot(wx: number, wy: number): Plot | undefined {
  const h = PLOT_SIZE / 2;
  return PLOTS.find((p) => Math.abs(p.x - wx) <= h && Math.abs(p.y - wy) <= h);
}

export function createState(playersCount: number, botAllies = true): GameState {
  const extra = playersCount - 1;
  const s: GameState = {
    mode: playersCount > 1 ? 'coop' : 'solo',
    playersCount,
    botAllies,
    speed: 1,
    instantBuild: false,
    forcedWarning: null,
    wave: {
      number: 1, durationSec: waveDuration(1), elapsedSec: 0, phase: 'prep',
      impactTriggered: false, impactEnded: false, events: eventsForWave(1), pulseTimer: 0,
    },
    resources: {
      materials: START.materials + START.materialsPerExtraPlayer * extra,
      baseEnergy: START.baseEnergy,
      populationTotal: START.population + START.popPerExtraPlayer * extra,
      stability: START.stability,
    },
    shelter: { minSurvivors: playersCount, inRecoveryMode: false, regroupCooldown: 0 },
    unlockedTechs: [],
    activeResearch: null,
    buildings: [],
    metrics: { maxWave: 1, collapses: 0, damageMitigated: 0 },
    time: 0, popTimer: 0, botTimer: 0, uidSeq: 0, log: [], manualImpact: null,
  };
  s.buildings.push({
    uid: 'b_shelter', type: 'main_shelter', sector: 'center', slotIndex: 1,
    hp: 100, maxHp: 100, progress: 1, workers: 1, repairing: false, builtBy: 0,
  });
  return s;
}

export function eventsForWave(wave: number): DisasterId[] {
  if (wave <= WAVE_INTRO.length) return [WAVE_INTRO[wave - 1]];
  const count = wave < 11 ? 2 : 3;
  const pool = [...WAVE_INTRO];
  const out: DisasterId[] = [];
  while (out.length < count) {
    const i = Math.floor(Math.random() * pool.length);
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}

// ── Derived values ──────────────────────────────────────────────────────────

export const coopSpeed = (s: GameState) => 1 + (s.playersCount - 1) * COOP.actionSpeedPerExtraPlayer;
export const threat = (s: GameState) =>
  (1 + (s.wave.number - 1) * THREAT_PER_WAVE) * (1 + (s.playersCount - 1) * COOP.threatPerExtraPlayer);
export const costMult = (s: GameState) => (s.playersCount > 1 ? COOP.costMultiplier : 1);
export const buildCost = (s: GameState, type: BuildingType) => Math.round(BUILDINGS[type].cost * costMult(s));

export const isBuilt = (b: Building) => b.progress >= 1;
export const operational = (s: GameState, type: BuildingType) =>
  s.buildings.filter((b) => b.type === type && isBuilt(b) && b.hp > 0);
export const hasTech = (s: GameState, id: TechId) => s.unlockedTechs.includes(id);

export function phaseAt(fraction: number): PhaseId {
  for (const p of PHASES) if (fraction < p.end) return p.id;
  return 'recovery';
}

export function materialCap(s: GameState): number {
  return CAPS.materialsBase + CAPS.materialsPerExtraPlayer * (s.playersCount - 1)
    + CAPS.materialsPerWarehouse * operational(s, 'warehouse').length;
}

export function popCap(s: GameState): number {
  return CAPS.popBase + START.popPerExtraPlayer * (s.playersCount - 1) + CAPS.popPerHousing * operational(s, 'housing').length;
}

export function assignedWorkers(s: GameState): number {
  return s.buildings.reduce((a, b) => a + b.workers, 0);
}

export function idleWorkers(s: GameState): number {
  return Math.max(0, s.resources.populationTotal - assignedWorkers(s));
}

export function buildingAtPlot(s: GameState, sector: SectorId, slot: number): Building | undefined {
  return s.buildings.find((b) => b.sector === sector && b.slotIndex === slot);
}

export function log(s: GameState, msg: string, kind: LogEntry['kind'] = 'info') {
  s.log.unshift({ t: s.wave.elapsedSec, wave: s.wave.number, msg, kind });
  if (s.log.length > 120) s.log.length = 120;
}

/** Canonical snapshot matching the GDD state structure. */
export function snapshot(s: GameState) {
  return {
    mode: s.mode,
    playersCount: s.playersCount,
    botAllies: s.botAllies,
    speed: s.speed,
    instantBuild: s.instantBuild,
    wave: {
      number: s.wave.number,
      durationSec: s.wave.durationSec,
      elapsedSec: Math.round(s.wave.elapsedSec),
      phase: s.wave.phase,
      impactTriggered: s.wave.impactTriggered,
      events: s.wave.events,
    },
    resources: {
      materials: Math.round(s.resources.materials),
      baseEnergy: s.resources.baseEnergy,
      populationTotal: s.resources.populationTotal,
      stability: Math.round(s.resources.stability),
    },
    shelter: { minSurvivors: s.shelter.minSurvivors, inRecoveryMode: s.shelter.inRecoveryMode },
    unlockedTechs: s.unlockedTechs,
    activeResearch: s.activeResearch?.id ?? null,
    buildings: s.buildings.map((b) => ({
      uid: b.uid, type: b.type, sector: b.sector, slotIndex: b.slotIndex,
      hp: Math.round(b.hp), maxHp: b.maxHp, progress: +b.progress.toFixed(2), workers: b.workers,
    })),
    metrics: { ...s.metrics, damageMitigated: Math.round(s.metrics.damageMitigated) },
  };
}
