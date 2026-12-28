import {
  BATTERY,
  BUILDINGS,
  BuildingType,
  CAPS,
  CLOCK,
  COOP,
  DISASTER_DEFS,
  DisasterId,
  DRONES,
  FACTORY,
  HOME,
  MOUNTAIN,
  PhaseId,
  PHASES,
  PLOT_GRID,
  REGIONS,
  REINFORCED,
  SECTOR_RECTS,
  SectorId,
  SECTORS,
  SEWER,
  SHELTER,
  SHELTER_DEFAULT,
  START,
  TechId,
  THREAT_PER_WAVE,
  TRUCKS,
  WAVE_INTRO,
  waveDuration,
  WEAR,
} from './config';
import { setGroundRegions } from './ground';
import {
  frontierCells,
  generateRegion,
  inMountains,
  PlotTag,
  Region,
  regionRect,
  regionSlot,
} from './regions';

export const SAVE_VERSION = 8;

export interface Building {
  uid: string;
  type: BuildingType;
  sector: SectorId;
  slotIndex: number;
  hp: number;
  maxHp: number;
  progress: number; // 0..1 construction
  /** Assigned workers (robots whose job is this building). */
  workers: number;
  /** Workers physically on site and able to work (recomputed every step). */
  present: number;
  repairing: boolean;
  repairPresent: number;
  repairOutput: number;
  builtBy: number;  // 0 = human player, 1..3 = bot ally
  /** Sum of the workers' performance on site (low batteries lower it). Recomputed every step. */
  output: number;
  /** Charged spare batteries kept here (Main Shelter, Charging bays). */
  spares: number;
  /** Swapped-out batteries recharging here: hours left on each. */
  charging: number[];
  /** Robot factory, Truck depot: progress on the robot or truck being built (0..1), or −1 when none is started. */
  make: number;
  /** Broken down: stops working until a crew repairs it (self-running buildings only). */
  defect: boolean;
  /** Built with reinforced materials: more HP, stands up to acid and rockfalls (required on acid plots). */
  reinforced: boolean;
  /** Emergency repair ordered during a strike: the crew works through it, exposed (cleared when the strike ends). */
  emergency: boolean;
  /** Cargo crates waiting for robots at the Drone Landing Area. */
  cargo: Cargo[];
}

export type Inside = 'work' | 'shelter' | 'repair' | 'charge' | null;
/**
 * `charge`: to a charging station (Main Shelter or Charging bay) to plug in until full. `fetch`: to a building with
 * a spare, to bring it to a robot whose battery ran out (`rescue`). `deliver`: carrying that spare to it.
 * `loiter`: standing by a building (`uid`), or by the Main Shelter when `uid` is null (a damaged robot: lying where it is).
 * `pickup`: to a damaged robot (`pickup`) to lift it. `haul`: carrying it to a Repair facility. A damaged robot never
 * walks: it is `carried`, in a facility's `queue`, at a station (`repair`), in a shelter, or lying there (`loiter`).
 */
export type DestKind = 'job' | 'shelter' | 'repair' | 'loiter' | 'charge' | 'fetch' | 'return' | 'deliver' | 'cargo' | 'pickup' | 'haul' | 'carried' | 'queue';

export interface RobotOrder {
  kind: 'shelter' | 'buildingRepair' | 'charge' | 'spare' | 'untilFlat' | 'service';
  battery?: Pick<Person, 'chargeOrder' | 'parked' | 'untilFlat' | 'swapOrder'>;
}

/** A robot (the code still calls them people). */
export interface Person {
  orders?: RobotOrder[];
  localShelter?: boolean;
  restartIn?: number; // seconds remaining inside shelter before returning to the job
  id: number;
  /** Building uid this person works at, or null (idle). */
  job: string | null;
  repairReturn?: { job: string | null; dest: Person['dest']; delay: number; overrideCover?: boolean; localShelter?: boolean };
  /** Where they are heading. uid null for 'shelter' means "no free shelter: huddle in place". */
  dest: { kind: DestKind; uid: string | null };
  /** Building uid they are inside, if any. */
  at: string | null;
  inside: Inside;
  x: number;
  y: number;
  enterT: number;
  /** Damage, 0..1: builds up while a strike hits the robot, goes down in a Repair facility. At 1 it is `injured`. */
  damage: number;
  /** How much strike risk it takes before its damage is full (see rollToughness). */
  toughness: number;
  /** Damaged too much to work (by a disaster or a breakdown), until repaired. */
  injured: boolean;
  /** Seconds damaged without being repaired (see REPAIR.shortSec, fieldFixSec). */
  injuredFor: number;
  /** The same, without the time it was carried: the clock for the short circuit. */
  shortFor: number;
  bleedChecked: boolean;
  /** Game time it joined a Repair facility's queue (its place there). */
  queuedAt: number;
  /** Seconds of repair work done on it. */
  heal: number;
  /** Battery charge, 0..1 (see BATTERY). At 0 the robot stops where it is. */
  battery: number;
  /** Hours worked since its last repair (see WEAR). */
  wear: number;
  swapOrder?: boolean;
  returning?: { from: string; charge: number };
  /** Id of the robot this one is bringing a spare to, or null. */
  rescue: number | null;
  /** Id of the damaged robot this one was sent to carry to a Repair facility, or null. */
  pickup: number | null;
  /** It has lifted that robot and is carrying it. */
  hauling: boolean;
  /** Building uid the spare it carries came from (its empty battery goes back there), or null: carries none. */
  carrying: string | null;
  /** Supply crate carried from the Drone Landing Area to the Main Shelter. */
  cargo: Cargo | null;
  /** Sent for maintenance: goes to a Repair facility to have its wear reset before it breaks down. */
  service: boolean;
  /** Sent to charge by the player: once full it waits at the station (`parked`) instead of going back to work. */
  chargeOrder: boolean;
  /** Charging station uid it waits at after charging (sent there by the player, or it has no job), or null. */
  parked: string | null;
  /** Told to keep working until its battery runs out: skips the trip to charge at 20% (cleared once recharged). */
  untilFlat: boolean;
  /** Lost signal in a lightning storm (see SIGNAL): deaf to orders until this game time, following the `cover` order it last heard. */
  noSignal: { until: number; cover: boolean } | null;
}

/** A depot's solar truck. It never takes damage and needs no battery; it stays in its zone's service if the depot is lost. */
export interface Truck {
  id: number;
  /** Region id of the zone it serves, or null for the starting land. */
  zone: string | null;
  x: number;
  y: number;
  /** Id of the damaged robot it was sent for, or null: free. */
  pickup: number | null;
  /** It has lifted that robot and is carrying it to the Repair facility `to`. */
  hauling: boolean;
  to: string | null;
  /** Seconds spent lifting the robot or setting it down. */
  liftT: number;
  /** Held up: a disaster is hitting the way ahead. */
  waiting: boolean;
}

/** What a cargo drone brings: the city's most needed supply. */
export type Cargo = 'materials' | 'repairs' | 'batteries';

export interface Plot {
  sector: SectorId;
  slotIndex: number;
  x: number; // centre in world coords
  y: number;
  /** Region id for plots on claimed land (none on the starting map), and what the plot is like there. */
  region?: string;
  /** In the mountain area (see MOUNTAIN). */
  mountain?: boolean;
  tags: PlotTag[];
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
    /** `sheltered`: inside a building's places. `away`: outside, but not in a struck area. */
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

/** How long a mountain region's buildings have all been undamaged, and which finished buildings counted. */
export interface Hold { sec: number; uids: string[] }

/** The win, with the city as it was at that moment (the final report). */
export interface Victory {
  wave: number; time: number; region: string;
  robots: number; buildings: number; regions: number; techs: number; collapses: number; deaths: number;
  /** Average score of the strikes' event reports, or null with none. */
  score: number | null;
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
    /** Best forecast actually received before impact. */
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
  trucks: Truck[];
  /** `deaths`: robots destroyed; `injuries`: damaged by disasters; `breakdowns`: worn out. */
  metrics: { maxWave: number; collapses: number; damageMitigated: number; deaths: number; injuries: number; breakdowns: number };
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
  drones: {
    /** Crates successfully unloaded. */
    deliveries: number;
    /** Game time (s.time) of the next landing, or null when none is scheduled. */
    nextAt: number | null;
    held: boolean;
    unloading: { since: number; cargo: Cargo } | null;
    departure: { since: number; x: number; y: number; alt: number; dx: number; dy: number } | null;
    /** What the last drone brought. */
    last: Cargo | null;
  };
  /** Random defects: game time the current period ends, and when its defects strike. */
  defects: { periodEnd: number | null; queue: number[] };
  /** New land: claimed regions, the regions offered to claim next, claims earned (one per wave), regions made so far. */
  regions: Region[];
  frontier: Region[];
  claims: number;
  regionSeq: number;
  /** Plots (`sector:slot`) whose ruins were already salvaged. */
  salvaged: string[];
  /** Recent eruptions and rockfalls, for the 3D effects (not needed in saves). */
  hazards: { kind: 'eruption' | 'rockfall'; x: number; y: number; at: number }[];
  /** Progress toward the win, by claimed mountain region id. */
  holds: Record<string, Hold>;
  victory: Victory | null;
  /** The victory screen is waiting to be shown to the player. */
  pendingVictory: boolean;
}

/** Every plot: the starting map's, then claimed regions' (see applyRegions). */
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
          plots.push({ sector, slotIndex: slot++, x: r.x + gx * (col + 0.5), y: r.y + gy * (row + 0.5) + 12, tags: [] });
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

export function regionAt(x: number, y: number) {
  for (const r of LAND.regions) {
    const q = regionRect(r);
    if (x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h) return r;
  }
}

export function sectorAt(x: number, y: number): SectorId {
  const region = regionAt(x, y);
  if (region) return region.climate;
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
    trucks: [],
    metrics: { maxWave: 1, collapses: 0, damageMitigated: 0, deaths: 0, injuries: 0, breakdowns: 0 },
    reports: [],
    activeReport: null,
    pendingReport: null,
    incomePerSec: 0,
    time: 0, popTimer: 0, botTimer: 0, uidSeq: 0, personSeq: 0, log: [], manualImpact: null,
    drones: { deliveries: 0, nextAt: null, held: false, unloading: null, departure: null, last: null },
    defects: { periodEnd: null, queue: [] },
    regions: [], frontier: [], claims: 0, regionSeq: 0, salvaged: [], hazards: [],
    holds: {}, victory: null, pendingVictory: false,
  };
  refillFrontier(s);
  applyRegions(s);
  const main = newBuilding('b_shelter', 'main_shelter', 'center', 1, 0);
  main.progress = 1;
  main.spares = BATTERY.spareMain;
  s.buildings.push(main);
  for (let i = 0; i < startPopulation(playersCount); i++) addPerson(s);
  s.people[0].job = 'b_shelter';
  return s;
}

export const startPopulation = (players: number) => START.population + START.popPerExtraPlayer * (players - 1);

/** A new building of this type, not started yet. */
export function newBuilding(uid: string, type: BuildingType, sector: SectorId, slot: number, by: number): Building {
  const def = BUILDINGS[type];
  return {
    uid, type, sector, slotIndex: slot, hp: def.maxHp, maxHp: def.maxHp, progress: 0, workers: 0, present: 0,
    repairing: false, repairPresent: 0, repairOutput: 0, builtBy: by, output: 0, spares: 0, charging: [], make: -1, defect: false, emergency: false, reinforced: false, cargo: [],
  };
}

// ── New land ────────────────────────────────────────────────────────────────

/** The land the current game uses, for code that has no state at hand (plots, areas, ground height). */
export const LAND: { regions: Region[]; frontier: Region[] } = { regions: [], frontier: [] };

/** Point the plots, areas and ground at this game's regions. Call after creating or loading a game, and after a claim. */
export function applyRegions(s: GameState) {
  LAND.regions = s.regions;
  LAND.frontier = s.frontier;
  PLOTS.length = 0;
  PLOTS.push(...buildPlots());
  for (const r of s.regions) {
    r.plots.forEach((p, i) => PLOTS.push({ sector: r.climate, slotIndex: regionSlot(r, i), x: p.x, y: p.y, region: r.id, mountain: inMountains(r), tags: p.tags }));
  }
  setGroundRegions(s.regions);
}

/**
 * Offer new regions next to the land until `REGIONS.offered` wait to be claimed. Until the land reaches the mountain
 * area, one of them always lies further north than the land, so the climb never depends on luck.
 */
export function refillFrontier(s: GameState) {
  while (s.frontier.length < REGIONS.offered) {
    const cells = frontierCells(s.regions, s.frontier);
    if (!cells.length) return;
    const top = Math.min(0, ...s.regions.map((r) => r.gy));
    const climbs = inMountains({ gy: top }) || s.frontier.some((r) => r.gy < top);
    const pool = climbs ? cells : cells.filter(([, y]) => y < top);
    const [gx, gy] = pool[Math.floor(Math.random() * pool.length)];
    s.frontier.push(generateRegion(++s.regionSeq, gx, gy, Math.floor(Math.random() * 2 ** 31)));
  }
}

/** Claim an offered region (uses one claim). Its plots open for building; its hazards start their clocks. */
export function claimRegion(s: GameState, id: string): Region | null {
  const r = s.frontier.find((x) => x.id === id);
  if (!r || s.claims <= 0) return null;
  s.claims--;
  s.frontier = s.frontier.filter((x) => x !== r);
  s.regions.push(r);
  applyRegions(s);
  return r;
}

/** Map rectangles of an area: its part of the starting map, and the claimed regions that share its climate. */
export const sectorRects = (sector: SectorId) => [...SECTOR_RECTS[sector], ...LAND.regions.filter((r) => r.climate === sector).map(regionRect)];

/** The region a plot belongs to, if it is on claimed land. */
export const regionOf = (s: GameState, p: Plot) => (p.region ? s.regions.find((r) => r.id === p.region) : undefined);

/** The map area to frame: the starting map plus claimed (and, with `offered`, offered) regions. */
export function landBounds(s: GameState, offered = false) {
  const rects = [HOME, ...s.regions.map(regionRect), ...(offered ? s.frontier.map(regionRect) : [])];
  const x0 = Math.min(...rects.map((r) => r.x)), y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w)), y1 = Math.max(...rects.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Build cost on a plot: reinforced construction costs more, and so does the mountain area. */
export const plotBuildCost = (s: GameState, type: BuildingType, reinforced: boolean, plot?: Plot) =>
  Math.ceil(buildCost(s, type) * (reinforced ? REINFORCED.costMult : 1) * (plot?.mountain ? MOUNTAIN.costMult : 1));

/**
 * A robot's random limit for the strike risk it adds up. Drawn from an exponential distribution, so building damage up
 * to this limit breaks robots exactly as often as rolling the risk on every pulse.
 */
export const rollToughness = () => -Math.log(Math.random());

/** Add a robot standing at (x, y), by default next to the Main Shelter, fully charged. */
export function addPerson(s: GameState, at?: { x: number; y: number }): Person {
  const home = plotOf(s.buildings.find((b) => b.type === 'main_shelter')!);
  const p: Person = {
    id: ++s.personSeq, job: null, dest: { kind: 'loiter', uid: null }, at: null, inside: null,
    x: at ? at.x + (Math.random() - 0.5) * 30 : home.x + (Math.random() - 0.5) * 60,
    y: at ? at.y + 30 : home.y + 50 + Math.random() * 20,
    enterT: 0, damage: 0, toughness: rollToughness(), injured: false, injuredFor: 0, shortFor: 0, bleedChecked: false, queuedAt: 0, heal: 0,
    battery: 1, wear: 0, rescue: null, pickup: null, hauling: false, carrying: null, cargo: null, service: false, chargeOrder: false, parked: null, untilFlat: false, noSignal: null,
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
/** Materials a Robot factory spends on each new robot. */
export const robotCost = (s: GameState) => Math.round(FACTORY.cost * costMult(s));
/** Materials a Truck depot spends on each truck. */
export const truckCost = (s: GameState) => Math.round(TRUCKS.cost * costMult(s));

export const isBuilt = (b: Building) => b.progress >= 1;
export const hpFrac = (b: Building) => Math.max(0, b.hp / b.maxHp);
/** How well a damaged building still works: ×50% at no HP up to ×100% at full HP (generators, the Repair facility). */
export const hpEfficiency = (b: Building) => 0.5 + 0.5 * hpFrac(b);
/** Built and standing. */
export const standing = (s: GameState, type: BuildingType) =>
  s.buildings.filter((b) => b.type === type && isBuilt(b) && b.hp > 0);
/** Built, standing and working: staffed, or a building that needs no staff (power, domes, bays…). */
export const isActive = (b: Building) =>
  isBuilt(b) && b.hp > 0 && !b.defect && (BUILDINGS[b.type].maxWorkers === 0 || b.present > 0);
/** Runs without staff once built (crews still build and repair it). */
export const selfRunning = (b: Building) => BUILDINGS[b.type].maxWorkers === 0;
/** Snapshot before damage so every target in a pulse gets the same local protection. */
export function sewerGuard(s: GameState) {
  const zones = new Map<Plot['region'], number>();
  for (const b of s.buildings) {
    if (b.type !== 'sewer' || !isActive(b)) continue;
    const zone = plotOf(b).region;
    zones.set(zone, zones.has(zone) ? SEWER.twoOrMore : SEWER.one);
  }
  const local = (zone: Plot['region']) => zones.get(zone) ?? 0;
  // Starting land includes both flood sectors but counts only once.
  const hit = s.regions.filter(r => DISASTER_DEFS.flood.sectors.includes(r.climate));
  const average = hit.reduce((sum, r) => sum + local(r.id), local(undefined)) / (1 + hit.length);
  return { local, average };
}
/** A building that should have workers on site and has none. */
export const lacksCrew = (b: Building) =>
  b.type !== 'main_shelter' && (b.repairing ? !b.repairPresent : b.present === 0 && (!isBuilt(b) || BUILDINGS[b.type].maxWorkers > 0));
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
 * Places in a finished, standing building (see SHELTER): spots for robots to take cover in during a strike.
 * Lots in the bunker, some in charging bays and defenses, a couple anywhere else.
 */
export function places(s: GameState, b: Building): number {
  const base = (SHELTER[b.type] ?? SHELTER_DEFAULT).places;
  if (!isBuilt(b) || b.hp <= 0) return 0;
  return b.type === 'main_shelter' ? Math.max(base, startPopulation(s.playersCount)) : base;
}
export const totalPlaces = (s: GameState) => s.buildings.reduce((a, b) => a + places(s, b), 0);

/** Share of the strike's damage risk a building takes away from the robots sheltering in it (0..1). */
export function protection(b: Building): number {
  if (!isBuilt(b) || b.hp <= 0) return 0;
  const base = (SHELTER[b.type] ?? SHELTER_DEFAULT).protection;
  return b.type === 'main_shelter' ? 1 : base * hpFrac(b);
}

/** Robots inside a building's places right now (sheltering). */
export const sheltered = (p: Person) => p.inside === 'shelter';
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
/** A robot whose battery ran out: it stands still until someone brings it a spare. */
export const flat = (p: Person) => p.battery <= 0;
/** Able to move and work: not damaged, battery not empty. */
export const canWork = (p: Person) => !p.injured && !flat(p);
/** Busy helping another robot: bringing it a battery (or taking the old one back), or carrying it off for repairs. */
export const rescuing = (p: Person) => p.rescue !== null || !!p.returning || p.pickup !== null;

/** Free to take a job: no job, working order, not helping another robot. */
export const isIdle = (p: Person) => !p.job && canWork(p) && !rescuing(p);
export function idleWorkers(s: GameState): number {
  return s.people.filter(isIdle).length;
}

// ── Clock & batteries ───────────────────────────────────────────────────────

/** Whole game hours since the start, and the time of day. */
export function clock(s: Pick<GameState, 'time'>) {
  const h = s.time / CLOCK.hourSec + CLOCK.startHour;
  return { day: Math.floor(h / 24) + 1, hour: Math.floor(h % 24), minute: Math.floor((h * 60) % 60) };
}
export const fmtClock = (s: GameState) => {
  const c = clock(s);
  return `${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')}`;
};

/** Running low: works in power-saving mode (and goes to charge, unless told to work until flat). */
export const lowBattery = (p: Person) => p.battery < BATTERY.lowAt;

/** Work output multiplier for a battery level. */
export const performance = (battery: number) => (battery >= BATTERY.lowAt ? 1 : BATTERY.slowPerf);

/** Spare batteries a building holds when full: the Main Shelter's stock, one per finished Charging bay. */
export function spareCap(b: Building): number {
  if (b.type === 'main_shelter') return BATTERY.spareMain;
  return b.type === 'charging_bay' && isBuilt(b) && b.hp > 0 ? BATTERY.sparePerBay : 0;
}
/** The city's battery supply: charged spares, recharging ones, and the most it can hold. */
export function batteryStock(s: GameState) {
  let charged = 0, charging = 0, cap = 0;
  for (const b of s.buildings) { charged += b.spares; charging += b.charging.length; cap += spareCap(b); }
  return { charged, charging, cap };
}

export const padOf = (s: GameState) => s.buildings.find((b) => b.type === 'drone_pad' && isBuilt(b) && b.hp > 0);
/** Drones land while the pad stands and has room for another crate. */
export const padOpen = (s: GameState) => { const pad = padOf(s); return !!pad && pad.cargo.length < DRONES.maxCrates; };

/** Map colour for a robot, shared by the map's markers and the 3D world. */
export function personColor(p: Person): string {
  if (p.injured) return '#ff5d5d';
  if (flat(p)) return '#5b616b';
  if (rescuing(p)) return '#9b8cff';
  if (p.dest.kind === 'shelter') return '#4ee1c1';
  if (p.dest.kind === 'charge' || lowBattery(p)) return '#ff8a3d';
  if (p.inside === 'work') return '#ffd36b';
  if (p.dest.kind === 'job') return '#f0b03a';
  return '#d9dde3';
}

/** Pick a clear cardinal exit. If already inside a strike, minimize distance to safety. */
export function departDrone(s: GameState, from: { x: number; y: number; alt: number }) {
  const { x, y, alt } = from;
  const hazards = [...struckSectors(activeEvents(s))].flatMap(sectorRects);
  let dx = 0, dy = 0, best = Infinity;
  for (const [u, v] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    let distance = 0;
    for (const r of hazards) {
      // Project each rectangle onto the flight axis, ignoring those behind or beside us.
      const along = u ? (r.x - x) * u : (r.y - y) * v;
      const end = along + (u ? r.w * u : r.h * v);
      const beside = u ? y < r.y || y > r.y + r.h : x < r.x || x > r.x + r.w;
      if (beside || Math.max(along, end) < 0) continue;
      if (Math.min(along, end) > 0) { distance = Infinity; break; }
      distance = Math.max(distance, along, end);
    }
    if (distance < best) { best = distance; dx = u; dy = v; }
  }
  // With every exit blocked, climb vertically.
  s.drones.departure = { since: s.time, x, y, alt, dx, dy };
}

/** World coordinates, altitude and heading in radians (0 = east). */
export function dronePose(s: GameState): { x: number; y: number; alt: number; heading: number } | null {
  const T = DRONES.approachSec;
  const D = s.drones;
  const d = D.departure;
  if (d && s.time - d.since < T) {
    const k = (s.time - d.since) / T;
    const distance = k * k * 900;
    return { x: d.x + d.dx * distance, y: d.y + d.dy * distance,
      alt: d.alt + (260 - d.alt) * Math.min(1, k * 1.6) ** 1.3, heading: Math.atan2(d.dy, d.dx) };
  }
  const pad = padOf(s);
  if (!pad) return null;
  const pl = plotOf(pad);
  const rx = pl.x, ry = pl.y + 6;
  if (D.unloading) return { x: rx, y: ry, alt: 0, heading: Math.PI };
  if (!D.held && !activeEvents(s).length && D.nextAt !== null && padOpen(s) && !(s.cover && coverSectors(s).has(pad.sector)) && D.nextAt - s.time <= T && D.nextAt - s.time > 0) {
    const k = 1 - (D.nextAt - s.time) / T;
    const far = Math.max(0, 1 - k * 1.25); // over the pad for the last part, then straight down
    return { x: rx + far * far * 900, y: ry - far * 60, alt: 40 + (1 - k) ** 1.2 * 220 - (k > 0.8 ? (k - 0.8) * 200 : 0), heading: Math.PI };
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

/** Canonical snapshot matching the GDD state structure (plus a robots summary). */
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
      moving: people.filter((p) => !p.injured && !p.inside && p.dest.kind !== 'loiter').length,
      damaged: people.filter((p) => p.injured).length,
      lowBattery: people.filter(lowBattery).length,
      flat: people.filter(flat).length,
      worn: people.filter((p) => p.wear >= WEAR.safeH).length,
      coverOrder: s.cover,
    },
    batteries: batteryStock(s),
    clock: { ...clock(s) },
    drones: { ...s.drones },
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

