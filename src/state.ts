import {
  AIRPORT, BUILDINGS, BuildingType, CAPS, CLOCK, COOP, DISASTER_DEFS, DisasterId, FATIGUE, SEWER, SHELTER, SHELTER_DEFAULT, PHASES, PhaseId, PLOT_GRID, SECTOR_RECTS, SECTORS, SectorId,
  START, TechId, THREAT_PER_WAVE, waveDuration, WAVE_INTRO,
} from './config';

export const SAVE_VERSION = 4;

export interface Building {
  uid: string;
  type: BuildingType;
  sector: SectorId;
  slotIndex: number;
  hp: number;
  maxHp: number;
  progress: number; // 0..1 construction
  /** Assigned workers (people whose job is this building). */
  workers: number;
  /** Workers physically on site and able to work (recomputed every step). */
  present: number;
  repairing: boolean;
  builtBy: number;  // 0 = human player, 1..3 = bot ally
  /** Sum of on-shift workers' performance (fatigue lowers it). Recomputed every step. */
  output: number;
  /** Shift rotation: twice the crew, half of it rests on site at any time. */
  rotate: boolean;
  /** Game seconds into the current shift. */
  shiftT: number;
  /** Broken down: stops working until a crew repairs it (self-running buildings only). */
  defect: boolean;
  /** Emergency repair ordered during a strike: the crew works through it, exposed (cleared when the strike ends). */
  emergency: boolean;
}

export type Inside = 'work' | 'shelter' | 'clinic' | 'home' | null;
export type DestKind = 'job' | 'shelter' | 'clinic' | 'loiter' | 'home' | 'airport';

export interface Person {
  id: number;
  /** Building uid this person works at, or null (idle). */
  job: string | null;
  /** Where they are heading. uid null for 'shelter' means "no free shelter: huddle in place". */
  dest: { kind: DestKind; uid: string | null };
  /** Building uid they are inside, if any. */
  at: string | null;
  inside: Inside;
  x: number;
  y: number;
  enterT: number;
  injured: boolean;
  injuredFor: number;
  bleedChecked: boolean;
  heal: number;
  /** Building uid of their place (where they sleep and rest), or null: sleeps rough. Workers live where they work. */
  home: string | null;
  /** The player chose this person's place ("rest here"): it is kept even if their job is elsewhere. */
  homePinned: boolean;
  /** Hours awake / worked since rest (see FATIGUE). */
  fatigue: number;
  /** Ordered home to rest; returns to their job once fully recovered or called back. */
  resting: boolean;
  /** Resting on site during a shift rotation. */
  offShift: boolean;
  /** Hours without a job (they leave through the airport past AIRPORT.leaveH). */
  idleH: number;
  /** Heading to the airport to leave the city. */
  leaving: boolean;
}

export interface Plot {
  sector: SectorId;
  slotIndex: number;
  x: number; // centre in world coords
  y: number;
}

export interface LogEntry { t: number; wave: number; msg: string; kind: 'info' | 'good' | 'bad' | 'bot' }

export interface Prosperity {
  pop: number; buildings: number; techs: number; incomePerMin: number; stability: number; materials: number; index: number;
}

export interface Tip { key: string; n?: number }

export interface Report {
  id: number;
  wave: number;
  events: DisasterId[];
  manual: boolean;
  warningLevel: number;
  /** Seconds of notice between the forecast reveal and the strike (null = no notice). */
  leadTimeSec: number | null;
  /** Seconds between the take-cover order and the strike (null = no order before the strike). */
  coverLeadSec: number | null;
  people: {
    /** `sheltered`: inside a building's places (home or shelter). `away`: outside, but not in a struck area. */
    total: number; sheltered: number; inBuildings: number; moving: number; open: number; away?: number; noShelter: number;
    injured: number; killed: number; healed: number;
  };
  structures: { count: number; damaged: number; destroyed: BuildingType[]; hpRaw: number; hpDealt: number };
  mitigation: { climate: number; defense: number; sewer: number; tech: number; engineering: number; warning: number };
  resources: { materialsLost: number; materialsProtected: number; stabilityLost: number; stabilityMitigated: number };
  before: Prosperity;
  after: Prosperity | null;
  score: number;
  grade: string;
  tips: Tip[];
  damagedUids: string[];
}

export interface GameState {
  version: number;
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
    /** Wave second the forecast was first revealed (persists even if sensors go offline). */
    revealedAt: number | null;
    riskKnown: boolean;
    /** Highest early-warning level reached this wave (kept even if the station's crew leaves). */
    warnLevel: number;
  };
  resources: {
    materials: number;
    baseEnergy: number;
    stability: number;
  };
  shelter: {
    minSurvivors: number;
    inRecoveryMode: boolean;
    regroupCooldown: number;
    collapseGrace: number;
    /** A collapse already happened during the current strike (only one per strike). */
    collapsedThisImpact: boolean;
  };
  /** Take-cover order: everyone heads to the nearest shelter with room. */
  cover: boolean;
  coverOrderedAt: number | null;
  unlockedTechs: TechId[];
  activeResearch: { id: TechId; progress: number } | null;
  buildings: Building[];
  people: Person[];
  metrics: { maxWave: number; collapses: number; damageMitigated: number; deaths: number; injuries: number };
  reports: Report[];
  activeReport: Report | null;
  /** Report id waiting to be shown to the player. */
  pendingReport: number | null;
  incomePerSec: number;
  /** Materials income smoothed over ~60 s (used for prosperity, so sheltering doesn't read as zero income). */
  // runtime
  time: number;
  popTimer: number;
  botTimer: number;
  uidSeq: number;
  personSeq: number;
  log: LogEntry[];
  /** Manually triggered disasters (debug) that run outside the wave clock. */
  manualImpact: { events: DisasterId[]; remaining: number; total: number } | null;
  airport: {
    /** Flights that have landed so far. */
    flights: number;
    /** Game time (s.time) of the next landing, or null when none is scheduled. */
    nextAt: number | null;
    /** Game time of the last departure (for the take-off animation). */
    departedAt: number | null;
    /** Game time of the last landing (for the taxi animation). */
    landedAt: number | null;
    arrivals: number;
    departures: number;
  };
  /** Random defects: game time the current period ends, and when its defects strike. */
  defects: { periodEnd: number | null; queue: number[] };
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

export function plotOf(b: Building): Plot {
  return plotAt(b.sector, b.slotIndex)!;
}

export function sectorAt(x: number, y: number): SectorId {
  for (const s of SECTORS) {
    for (const r of SECTOR_RECTS[s]) if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return s;
  }
  return 'center';
}

export function createState(playersCount: number, botAllies = true): GameState {
  const extra = playersCount - 1;
  const s: GameState = {
    version: SAVE_VERSION,
    mode: playersCount > 1 ? 'coop' : 'solo',
    playersCount,
    botAllies,
    speed: 1,
    instantBuild: false,
    forcedWarning: null,
    wave: {
      number: 1, durationSec: waveDuration(1), elapsedSec: 0, phase: 'prep',
      impactTriggered: false, impactEnded: false, events: eventsForWave(1), pulseTimer: 0,
      revealedAt: null, riskKnown: false, warnLevel: 0,
    },
    resources: {
      materials: START.materials + START.materialsPerExtraPlayer * extra,
      baseEnergy: START.baseEnergy,
      stability: START.stability,
    },
    shelter: { minSurvivors: playersCount, inRecoveryMode: false, regroupCooldown: 0, collapseGrace: 0, collapsedThisImpact: false },
    cover: false,
    coverOrderedAt: null,
    unlockedTechs: [],
    activeResearch: null,
    buildings: [],
    people: [],
    metrics: { maxWave: 1, collapses: 0, damageMitigated: 0, deaths: 0, injuries: 0 },
    reports: [],
    activeReport: null,
    pendingReport: null,
    incomePerSec: 0,
    time: 0, popTimer: 0, botTimer: 0, uidSeq: 0, personSeq: 0, log: [], manualImpact: null,
    airport: { flights: 0, nextAt: null, departedAt: null, landedAt: null, arrivals: 0, departures: 0 },
    defects: { periodEnd: null, queue: [] },
  };
  s.buildings.push({
    uid: 'b_shelter', type: 'main_shelter', sector: 'center', slotIndex: 1,
    hp: 100, maxHp: 100, progress: 1, workers: 0, present: 0, repairing: false, builtBy: 0,
    output: 0, rotate: false, shiftT: 0, defect: false, emergency: false,
  });
  for (let i = 0; i < startPopulation(playersCount); i++) addPerson(s);
  s.people[0].job = 'b_shelter';
  return s;
}

export const startPopulation = (players: number) => START.population + START.popPerExtraPlayer * (players - 1);

/** Add a person standing at (x, y), by default next to the Main Shelter. */
export function addPerson(s: GameState, at?: { x: number; y: number }, fatigue = 0): Person {
  const home = plotOf(s.buildings.find((b) => b.type === 'main_shelter')!);
  const p: Person = {
    id: ++s.personSeq, job: null, dest: { kind: 'loiter', uid: null }, at: null, inside: null,
    x: at ? at.x + (Math.random() - 0.5) * 30 : home.x + (Math.random() - 0.5) * 60,
    y: at ? at.y + 30 : home.y + 50 + Math.random() * 20,
    enterT: 0, injured: false, injuredFor: 0, bleedChecked: false, heal: 0,
    home: null, homePinned: false, fatigue, resting: false, offShift: false, idleH: 0, leaving: false,
  };
  s.people.push(p);
  return p;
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
export const hpFrac = (b: Building) => Math.max(0, b.hp / b.maxHp);
/** Built and standing. */
export const standing = (s: GameState, type: BuildingType) =>
  s.buildings.filter((b) => b.type === type && isBuilt(b) && b.hp > 0);
/** Built, standing and working: staffed, or a building that needs no staff (homes). */
export const isActive = (b: Building) =>
  isBuilt(b) && b.hp > 0 && !b.defect && (BUILDINGS[b.type].maxWorkers === 0 || b.present > 0);
/** Runs without staff once built (crews still build and repair it). */
export const selfRunning = (b: Building) => BUILDINGS[b.type].maxWorkers === 0;
/** Flood reduction from working sewers (0..SEWER.reductionCap). */
export const sewerGuard = (s: GameState) =>
  Math.min(SEWER.reductionCap, s.buildings.filter((b) => b.type === 'sewer' && isActive(b)).length * SEWER.reductionPerSewer);
/** A building that should have workers on site and has none. */
export const lacksCrew = (b: Building) =>
  b.type !== 'main_shelter' && b.present === 0 && (!isBuilt(b) || b.repairing || BUILDINGS[b.type].maxWorkers > 0);
export const operational = (s: GameState, type: BuildingType) => standing(s, type).filter(isActive);
export const hasTech = (s: GameState, id: TechId) => s.unlockedTechs.includes(id);
export const popTotal = (s: GameState) => s.people.length;

export function phaseAt(fraction: number): PhaseId {
  for (const p of PHASES) if (fraction < p.end) return p.id;
  return 'recovery';
}

export function materialCap(s: GameState): number {
  return CAPS.materialsBase + CAPS.materialsPerExtraPlayer * (s.playersCount - 1)
    + CAPS.materialsPerWarehouse * standing(s, 'warehouse').length;
}

/**
 * Places in a finished, standing building (see SHELTER): each is a bed for someone who lives there and a spot
 * to shelter in during a strike. Lots in the bunker, some in housing and defenses, a couple anywhere else.
 */
export function places(s: GameState, b: Building): number {
  const base = (SHELTER[b.type] ?? SHELTER_DEFAULT).places;
  if (!isBuilt(b) || b.hp <= 0) return 0;
  return b.type === 'main_shelter' ? Math.max(base, startPopulation(s.playersCount)) : base;
}
export const totalPlaces = (s: GameState) => s.buildings.reduce((a, b) => a + places(s, b), 0);

/** Share of the strike's injury risk a building takes away from the people sheltering or living in it (0..1). */
export function protection(b: Building): number {
  if (!isBuilt(b) || b.hp <= 0) return 0;
  const base = (SHELTER[b.type] ?? SHELTER_DEFAULT).protection;
  return b.type === 'main_shelter' ? 1 : base * hpFrac(b);
}

/** People inside a building's places right now (living there or sheltering). */
export const sheltered = (p: Person) => p.inside === 'home' || p.inside === 'shelter';
export const occupants = (s: GameState, b: Building) => s.people.filter((p) => p.at === b.uid && sheltered(p)).length;

// ── Strikes ────────────────────────────────────────────────────────────────

/** Disasters striking right now (a wave's impact, or one triggered from the Dev tab). */
export function activeEvents(s: GameState): DisasterId[] {
  if (s.manualImpact) return s.manualImpact.events;
  if (s.wave.impactTriggered && !s.wave.impactEnded) return s.wave.events;
  return [];
}

/** Sectors these disasters hit in full (a flood never reaches the raised Center). */
export function struckSectors(events: DisasterId[]): Set<SectorId> {
  return new Set(events.flatMap((e) => DISASTER_DEFS[e].sectors.filter((sec) => !(e === 'flood' && sec === 'center'))));
}

/**
 * Areas a take-cover order applies to: the struck areas during a strike; before it, the risk areas once the
 * sensors know them, otherwise every area. Everywhere else keeps working.
 */
export function coverSectors(s: GameState): Set<SectorId> {
  const now = activeEvents(s);
  if (now.length) return struckSectors(now);
  if (s.wave.riskKnown) return struckSectors(s.wave.events);
  return new Set(SECTORS);
}

/** A crew repairing a building in a struck area during the strike, ignoring the take-cover order. */
export const emergencyRepair = (b: Building | undefined) => !!b && b.emergency && b.repairing;
export const homeless = (s: GameState) => s.people.filter((p) => !p.home).length;

/** People free to take a job: no job, not injured, not on their way out. */
export function idleWorkers(s: GameState): number {
  return s.people.filter((p) => !p.job && !p.injured && !p.leaving).length;
}

// ── Clock & fatigue ─────────────────────────────────────────────────────────

/** Whole game hours since the start, and the time of day. */
export function clock(s: GameState) {
  const h = s.time / CLOCK.hourSec + CLOCK.startHour;
  return { day: Math.floor(h / 24) + 1, hour: Math.floor(h % 24), minute: Math.floor((h * 60) % 60) };
}
export const fmtClock = (s: GameState) => {
  const c = clock(s);
  return `${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')}`;
};

/** 0..1: what the player sees as a person's energy. */
export const energyOf = (p: Person) => Math.max(0, 1 - p.fatigue / FATIGUE.maxH);
export const isTired = (p: Person) => p.fatigue >= FATIGUE.tiredH;
export const isExhausted = (p: Person) => p.fatigue >= FATIGUE.dangerH;

/** Work output multiplier for a fatigue level. */
export function performance(fatigue: number): number {
  const F = FATIGUE;
  if (fatigue <= F.tiredH) return 1;
  if (fatigue <= F.dangerH) return 1 - (1 - F.perfAtDanger) * (fatigue - F.tiredH) / (F.dangerH - F.tiredH);
  return Math.max(F.perfFloor, F.perfAtDanger - F.perfDropPerH * (fatigue - F.dangerH));
}

export const airportOf = (s: GameState) => s.buildings.find((b) => b.type === 'airport' && isBuilt(b) && b.hp > 0);
/** Flights land and leave only while the airport is standing and staffed. */
export const airportOpen = (s: GameState) => (airportOf(s)?.present ?? 0) > 0;
export const flightsLeft = (s: GameState) => AIRPORT.maxFlights - s.airport.flights;

/** Map colour for a person, shared by the 2D map and the 3D overview. */
export function personColor(p: Person): string {
  if (p.injured) return '#ff5d5d';
  if (p.leaving) return '#b39ddb';
  if (p.dest.kind === 'shelter') return '#4ee1c1';
  if (p.resting || p.offShift) return '#8ecae6';
  if (p.inside === 'work') return isExhausted(p) ? '#ff8a3d' : '#ffd36b';
  if (p.dest.kind === 'job') return '#f0b03a';
  return '#d9dde3';
}

/**
 * Where the plane is (world x/y, altitude, heading in radians, 0 = east), or null when no plane is
 * flying: approaching before a landing, taxiing after one, or climbing out after a departure.
 */
export function planePose(s: GameState): { x: number; y: number; alt: number; heading: number } | null {
  const ap = airportOf(s);
  if (!ap) return null;
  const pl = plotOf(ap);
  const T = AIRPORT.approachSec;
  const A = s.airport;
  const rx = pl.x, ry = pl.y + 18;
  if (A.departedAt !== null && s.time - A.departedAt < T) {
    const k = (s.time - A.departedAt) / T;
    return { x: rx - 30 - k * k * 900, y: ry, alt: Math.max(0, k - 0.15) ** 1.6 * 320, heading: Math.PI };
  }
  if (A.landedAt !== null && s.time - A.landedAt < T) {
    const k = (s.time - A.landedAt) / T;
    return { x: rx + 10 - Math.min(1, k * 2) * 40, y: ry, alt: 0, heading: Math.PI };
  }
  if (A.nextAt !== null && airportOpen(s) && !(s.cover && coverSectors(s).has(ap.sector)) && A.nextAt - s.time <= T && A.nextAt - s.time > 0) {
    const k = 1 - (A.nextAt - s.time) / T;
    return { x: rx + 10 + (1 - k) * 900, y: ry - (1 - k) * 80, alt: (1 - k) ** 1.4 * 300, heading: Math.PI };
  }
  return null;
}

export function buildingAtPlot(s: GameState, sector: SectorId, slot: number): Building | undefined {
  return s.buildings.find((b) => b.sector === sector && b.slotIndex === slot);
}

export function log(s: GameState, msg: string, kind: LogEntry['kind'] = 'info') {
  s.log.unshift({ t: s.wave.elapsedSec, wave: s.wave.number, msg, kind });
  if (s.log.length > 150) s.log.length = 150;
}

/** Canonical snapshot matching the GDD state structure (plus people summary). */
export function snapshot(s: GameState) {
  const people = s.people;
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
      populationTotal: people.length,
      stability: Math.round(s.resources.stability),
    },
    people: {
      sheltered: people.filter((p) => p.inside === 'shelter').length,
      emergencyRepairs: s.buildings.filter((b) => b.emergency && b.repairing).length,
      working: people.filter((p) => p.inside === 'work').length,
      moving: people.filter((p) => !p.inside && p.dest.kind !== 'loiter').length,
      injured: people.filter((p) => p.injured).length,
      atHome: people.filter((p) => p.inside === 'home').length,
      tired: people.filter(isTired).length,
      exhausted: people.filter(isExhausted).length,
      homeless: people.filter((p) => !p.home).length,
      leaving: people.filter((p) => p.leaving).length,
      coverOrder: s.cover,
    },
    clock: { ...clock(s) },
    airport: { ...s.airport },
    shelter: { minSurvivors: s.shelter.minSurvivors, inRecoveryMode: s.shelter.inRecoveryMode },
    unlockedTechs: s.unlockedTechs,
    activeResearch: s.activeResearch?.id ?? null,
    buildings: s.buildings.map((b) => ({
      uid: b.uid, type: b.type, sector: b.sector, slotIndex: b.slotIndex,
      hp: Math.round(b.hp), maxHp: b.maxHp, progress: +b.progress.toFixed(2), workers: b.workers, present: b.present,
    })),
    metrics: { ...s.metrics, damageMitigated: Math.round(s.metrics.damageMitigated) },
  };
}

