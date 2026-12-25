// ─────────────────────────────────────────────────────────────────────────────
// Horizon & Shelter — balance configuration.
// Every tunable number lives here. Values from the GDD are marked [GDD];
// everything else is a prototype choice, documented in the GDD's
// "Prototype Tuning" section.
// ─────────────────────────────────────────────────────────────────────────────

export type SectorId = 'center' | 'lowlands' | 'north_ridge' | 'perimeter';
export type BuildingType =
  | 'main_shelter' | 'extractor' | 'generator' | 'warehouse'
  | 'engineering' | 'defense' | 'detection' | 'charging_bay' | 'repair_shop' | 'drone_pad' | 'sewer' | 'robot_factory' | 'truck_depot';
export type DisasterId =
  | 'earthquake' | 'flood' | 'meteor_shower' | 'lightning_storm' | 'heatwave' | 'blizzard';
export type TechId = 'det_1' | 'det_2' | 'det_3' | 'eng_1' | 'eng_2' | 'eng_3' | 'pwr_1' | 'pwr_2';
export type PhaseId = 'prep' | 'alert' | 'impact' | 'recovery';

export const SECTORS: SectorId[] = ['center', 'lowlands', 'north_ridge', 'perimeter'];
export const BUILDING_TYPES: BuildingType[] = [
  'main_shelter', 'extractor', 'generator', 'warehouse', 'engineering', 'defense', 'detection', 'charging_bay', 'repair_shop', 'drone_pad',
  'sewer', 'robot_factory', 'truck_depot',
];
export const DISASTERS: DisasterId[] = [
  'earthquake', 'flood', 'meteor_shower', 'lightning_storm', 'heatwave', 'blizzard',
];

// ── Starting values & scaling ───────────────────────────────────────────────
export const START = {
  materials: 120,            // [GDD] solo
  materialsPerExtraPlayer: 45, // [GDD]
  baseEnergy: 15,            // [GDD]
  population: 6,             // [GDD] solo: robots
  popPerExtraPlayer: 2,      // [GDD]
  stability: 100,            // [GDD]
};

export const CAPS = {
  materialsBase: 200,        // [GDD]
  materialsPerWarehouse: 150, // [GDD]
  materialsPerExtraPlayer: 50, // co-op: keeps the bigger starting stock under the cap
};

export const COOP = {
  actionSpeedPerExtraPlayer: 0.35, // [GDD] 1 + (n-1)*0.35
  threatPerExtraPlayer: 0.18,      // [GDD] 1 + (n-1)*0.18
  costMultiplier: 0.9,             // [GDD] co-op build cost discount
  botActionIntervalSec: 9,         // one bot decision every N sec, divided by bot count
};

export const THREAT_PER_WAVE = 0.16; // [GDD] 1 + (wave-1)*0.16

// ── Waves & phases ──────────────────────────────────────────────────────────
export const PHASES: { id: PhaseId; start: number; end: number }[] = [
  { id: 'prep', start: 0, end: 0.42 },     // [GDD]
  { id: 'alert', start: 0.42, end: 0.67 }, // [GDD]
  { id: 'impact', start: 0.67, end: 0.84 }, // [GDD]
  { id: 'recovery', start: 0.84, end: 1 },  // [GDD]
];

export function waveDuration(wave: number): number {
  if (wave <= 2) return 600;  // [GDD]
  if (wave <= 6) return 720;  // [GDD]
  if (wave === 7) return 840; // [GDD]
  return 900;                 // [GDD]
}

/** Fixed introduction order for waves 1–6 [GDD]; 7+ combine. */
export const WAVE_INTRO: DisasterId[] = [
  'earthquake', 'flood', 'meteor_shower', 'lightning_storm', 'heatwave', 'blizzard',
];
/** Number of combined disasters from wave 7 onward. */
export function combinedEventCount(wave: number): number {
  if (wave < 7) return 1;
  if (wave < 11) return 2;
  return 3;
}

// ── Buildings ───────────────────────────────────────────────────────────────
export interface BuildingDef {
  cost: number;
  energy: number;     // + generates / − consumes when operational
  buildTime: number;  // seconds
  maxWorkers: number;
  maxHp: number;
  buildable: boolean;
  /** Only one may exist at a time. */
  unique?: boolean;
  /** Maximum number that may exist in each zone. */
  perZone?: number;
}

/**
 * Robot factory (one per zone): one robot every `robotH` hours of a full crew's work, paid when it starts. Never past the
 * city's places. A wave is 20–30 h, so a staffed factory adds roughly one robot per wave (the old airport brought ~7 a game).
 */
export const FACTORY = { robotH: 16, cost: 80, perZone: 1 };

/**
 * Truck depot (one per zone): it builds up to `perDepot` solar trucks on its own, one at a time, each `buildH` hours and
 * paid when it starts. Trucks fetch damaged robots in their zone and take them to a Repair facility (lifting: REPAIR.pickupSec).
 */
export const TRUCKS = {
  perZone: 1, perDepot: 2, cost: 50, buildH: 8,
  speed: 110,               // world units / game second (robots walk at PEOPLE.walkSpeed)
  /** Bot allies build a depot in a zone with at least this many buildings (few robots work in emptier ones). */
  botMinBuildings: 4,
};

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  main_shelter: { cost: 0, energy: 10, buildTime: 0, maxWorkers: 2, maxHp: 100, buildable: false }, // [GDD]
  // maxWorkers 0 = runs on its own once built (crews still build and repair it); it can get defects (see DEFECTS).
  extractor:    { cost: 50, energy: -5, buildTime: 16, maxWorkers: 2, maxHp: 100, buildable: true }, // [GDD]
  generator:    { cost: 70, energy: 25, buildTime: 20, maxWorkers: 0, maxHp: 100, buildable: true }, // [GDD] cost/energy
  warehouse:    { cost: 60, energy: -2, buildTime: 18, maxWorkers: 0, maxHp: 120, buildable: true }, // [GDD] cost/energy
  engineering:  { cost: 80, energy: -10, buildTime: 22, maxWorkers: 2, maxHp: 100, buildable: true }, // [GDD]
  defense:      { cost: 65, energy: -8, buildTime: 18, maxWorkers: 0, maxHp: 140, buildable: true }, // [GDD] cost/energy
  detection:    { cost: 90, energy: -15, buildTime: 24, maxWorkers: 0, maxHp: 90, buildable: true }, // [GDD]
  charging_bay: { cost: 75, energy: -6, buildTime: 20, maxWorkers: 0, maxHp: 100, buildable: true }, // [GDD] housing's cost/energy; runs on its own
  repair_shop:  { cost: 85, energy: -6, buildTime: 20, maxWorkers: 0, maxHp: 100, buildable: true },
  drone_pad:    { cost: 95, energy: -6, buildTime: 24, maxWorkers: 0, maxHp: 110, buildable: true, unique: true },
  sewer:        { cost: 70, energy: -4, buildTime: 20, maxWorkers: 0, maxHp: 120, buildable: true },
  robot_factory: { cost: 110, energy: -8, buildTime: 26, maxWorkers: 1, maxHp: 110, buildable: true, perZone: FACTORY.perZone },
  truck_depot:  { cost: 90, energy: -6, buildTime: 22, maxWorkers: 0, maxHp: 100, buildable: true, perZone: TRUCKS.perZone },
};

/** Self-running buildings that can break down. Charging bays run on their own too but never break. */
export const DEFECT_TYPES: BuildingType[] = ['generator', 'defense', 'warehouse', 'sewer', 'detection'];

/**
 * Random defects: the city gets 1–2 defects per period of 3–6 waves (wave length taken from the
 * current wave). A defective building stops working and loses some HP until a crew repairs it.
 */
export const DEFECTS = {
  periodWaves: [3, 6] as [number, number],
  perPeriod: [1, 2] as [number, number],
  hpLoss: 0.15,
};

/** The Main Shelter is a nuclear bunker: no disaster damage, and its vault keeps this much Materials safe. */
export const BUNKER = { vault: 100 };

/** Sewer system: flood reduction by working sewer count within a zone. */
export const SEWER = { one: 0.75, twoOrMore: 0.9 };

export const PRODUCTION = {
  extractorPerWorker: 0.5,    // materials/sec per assigned worker at full power (robots are scarce: each one counts)
  shelterScavengePerWorker: 0.18,
  lowlandsExtractorBonus: 0.25,   // [GDD]
  northRidgeGenDetBonus: 0.2,     // [GDD]
  perimeterDefenseBonus: 0.2,     // [GDD]
  warehouseProtection: 0.5,       // [GDD] fraction of stock protected
  engineeringSpeedPerHub: 0.35,   // [GDD]
  engineeringSpeedPerWorker: 0.1,
  /** Stability lost per robot destroyed / damaged. */
  stabilityPerDeath: 2,
  stabilityPerInjury: 0.5,
  repairHpPerSec: 4,
  repairCostPerHp: 0.35,
  emergencyRepairCostPct: 15,
  emergencyRepairTimePct: 10,
  stabilityRegenPerSec: 0.06,
  bayRegenPerSec: 0.01,           // extra stability regen per working charging bay
  /** In recovery mode, working robots are salvaged from the ruins (one every N sec) up to the starting count. */
  recoverySurvivorSec: 60,
  recoveryMaterialCushion: 65,    // [GDD]
  recoveryStabilityAfterCollapse: 35,
  /** Materials salvaged from each building lost in a collapse (fraction of its cost). */
  collapseSalvage: 0.25,
  /** Construction and repair speed multiplier while in recovery mode. */
  recoveryWorksSpeed: 1.5,
  /** Stability regen multiplier while in recovery mode. */
  recoveryStabilityRegen: 2,
  /** After a collapse, stability cannot trigger another one for this long. */
  collapseGraceSec: 90,
  /** On collapse, robots outside a shelter in a struck sector survive with this chance (everyone else is safe). */
  collapseExposedSurvival: 0.4,
  regroupStability: 15,           // [GDD] +15% stability action
  regroupCooldownSec: 30,
  recoveryExitPopFraction: 0.5,
  recoveryExitStability: 60,
};

// ── Research ────────────────────────────────────────────────────────────────
export interface TechDef {
  cost: number;
  time: number;
  requires: TechId | null;
  station: BuildingType; // standing building needed to start it (all research then happens in the Engineering Hub)
}

export const TECHS: Record<TechId, TechDef> = {
  det_1: { cost: 90, time: 70, requires: null, station: 'detection' },
  det_2: { cost: 160, time: 100, requires: 'det_1', station: 'detection' },
  det_3: { cost: 240, time: 140, requires: 'det_2', station: 'detection' },
  eng_1: { cost: 100, time: 70, requires: null, station: 'engineering' },
  eng_2: { cost: 170, time: 100, requires: 'eng_1', station: 'engineering' },
  eng_3: { cost: 240, time: 140, requires: 'eng_2', station: 'engineering' },
  pwr_1: { cost: 110, time: 70, requires: null, station: 'generator' },
  pwr_2: { cost: 180, time: 100, requires: 'pwr_1', station: 'generator' },
};

/** Research speed in the Engineering Hubs: `base + firstWorker` with one robot, plus a bonus for each extra one; slowed by low power. */
export const RESEARCH = {
  base: 0.7,
  firstWorker: 0.1,
  extraWorkerBonus: 0.2,   // speed added by the 2nd robot, over all hubs
  extraWorkerFalloff: 0.5, // each further robot adds this share of the one before: the total stays under bonus / (1 − falloff) = 40%
  minPower: 0.3,
};

export const TECH_EFFECTS = {
  eng1DamageReduction: 0.25, // [GDD]
  eng2SpeedBonus: 0.4,       // [GDD]
  eng3RecoveryMultiplier: 2, // [GDD]
  pwr1GeneratorBonus: 0.25,  // [GDD]
  pwr2ClimateReduction: 0.35, // [GDD]
};

// ── Early warning ───────────────────────────────────────────────────────────
export const WARNING = {
  level1SecondsBeforeImpact: 95,  // [GDD] "~95 seconds"
  level2RemainingFraction: 0.55,  // [GDD] from 55% remaining wave time
  /** Damage reduction from knowing what is coming, by level. */
  mitigation: [0, 0.1, 0.18, 0.28],
};

// ── Disasters ───────────────────────────────────────────────────────────────
export interface DisasterDef {
  sectors: SectorId[];
  /** Total HP damage to each building in a target sector over the whole impact (before mitigation). */
  hpDamage: number;
  /** Fraction of hpDamage dealt to buildings outside target sectors. */
  offSectorFactor: number;
  /** Total stability drain over the impact. */
  stability: number;
  /** Fraction of unprotected Materials lost. */
  materialLoss: number;
  /** Building types that take extra damage (x1.6). */
  vulnerable: BuildingType[];
  /** Climate events are reduced by pwr_2. */
  climate: boolean;
  /** Generator output penalty while active. */
  powerPenalty: number;
}

export const DISASTER_DEFS: Record<DisasterId, DisasterDef> = {
  earthquake:      { sectors: ['center', 'perimeter'], hpDamage: 74, offSectorFactor: 0.35, stability: 35, materialLoss: 0, vulnerable: ['warehouse', 'charging_bay'], climate: false, powerPenalty: 0 },
  flood:           { sectors: ['lowlands', 'perimeter'], hpDamage: 81, offSectorFactor: 0, stability: 27, materialLoss: 0.35, vulnerable: ['extractor'], climate: false, powerPenalty: 0 },
  meteor_shower:   { sectors: ['north_ridge', 'perimeter'], hpDamage: 94, offSectorFactor: 0.1, stability: 30, materialLoss: 0.2, vulnerable: [], climate: false, powerPenalty: 0 },
  lightning_storm: { sectors: ['north_ridge', 'center'], hpDamage: 61, offSectorFactor: 0.1, stability: 24, materialLoss: 0, vulnerable: ['generator', 'detection'], climate: false, powerPenalty: 0.4 },
  heatwave:        { sectors: ['lowlands', 'north_ridge'], hpDamage: 27, offSectorFactor: 0, stability: 57, materialLoss: 0, vulnerable: ['generator'], climate: true, powerPenalty: 0.15 },
  blizzard:        { sectors: ['perimeter', 'north_ridge'], hpDamage: 54, offSectorFactor: 0.1, stability: 46, materialLoss: 0, vulnerable: ['extractor', 'defense'], climate: true, powerPenalty: 0.1 },
};

/** Lightning storms: `lossChance` per order, for a robot standing in a struck area, that it loses signal and ignores orders for `lossSec`. */
export const SIGNAL = { lossChance: 0.1, lossSec: 10 };

export const IMPACT = {
  pulseIntervalSec: 2.5,      // damage is resolved in pulses through the impact phase
  engineeringReductionPerHub: 0.05,
  /** Per-event damage multiplier when several disasters combine (waves 7+). */
  combinedEventFactor: 0.7,
  /** Share of a disaster's stability drain that always applies; the rest scales with the building damage it actually did. */
  stabilityFixedShare: 0.25,
};

// ── Map layout ──────────────────────────────────────────────────────────────
export const WORLD = { w: 1500, h: 1050 };
export const PLOT_SIZE = 104;

export interface Rect { x: number; y: number; w: number; h: number }
/** The starting land: the whole original map. */
export const HOME: Rect = { x: 0, y: 0, w: WORLD.w, h: WORLD.h };
export const inRect = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
/** Sector areas; perimeter is split into west + east wings. */
export const SECTOR_RECTS: Record<SectorId, Rect[]> = {
  north_ridge: [{ x: 0, y: 0, w: 1500, h: 330 }],
  perimeter: [{ x: 0, y: 330, w: 400, h: 390 }, { x: 1100, y: 330, w: 400, h: 390 }],
  center: [{ x: 400, y: 330, w: 700, h: 390 }],
  lowlands: [{ x: 0, y: 720, w: 1500, h: 330 }],
};
/** Plot grid per sector rect: [cols, rows]. Center slot 0 is the Main Shelter. */
export const PLOT_GRID: Record<SectorId, [number, number][]> = {
  north_ridge: [[5, 2]],
  perimeter: [[2, 2], [2, 2]],
  center: [[3, 2]],
  lowlands: [[5, 2]],
};

// ── New land: regions, terrain hazards and rewards ──────────────────────────
/**
 * The map grows in regions of `cell` size on a grid: the starting map covers cells (0..1, 0..1). Each region has
 * 16 plots on a 5×4 lattice; the other 4 lattice spots hold its terrain features (mountains, lakes, acid geysers,
 * boulder fields, ruins). `offered` frontier regions wait to be claimed; one claim is earned after each wave.
 */
export const REGIONS = {
  cell: { w: 750, h: 525 },
  cols: 5, rows: 4,
  plots: 16,
  offered: 3,
  /** Slot numbers of region plots start here (each region takes the next 16). */
  slotBase: 100,
  /** How far from a feature's edge a plot gets its tag. */
  acidReach: 150, rockfallReach: 95, oreReach: 125, shoreReach: 75, salvageReach: 90,
};
/** Reinforced construction: costs more, has more HP, and stands up to acid and rockfalls. Required on acid plots. */
export const REINFORCED = { costMult: 1.6, hpMult: 1.4 };
/**
 * The mountain area (region rows `topRow` and beyond, counting north: the row just north of the starting land is −1)
 * and the win: once `waves` waves are survived, keep every building of one claimed mountain region undamaged for
 * `holdWaves` of a wave's length without a break.
 */
export const MOUNTAIN = {
  topRow: -2,
  /** Harder ground: build cost, robot wear while working there, and time between eruptions and rockslides. */
  costMult: 1.3,
  wearMult: 1.5,
  hazardGap: 0.6,
  waves: 20,
  holdWaves: 0.5,
  /** The solo autopilot (balance runs) starts claiming its way north from this wave. */
  botClimbWave: 12,
};
/** Terrain hazards and rewards (see REGIONS for which plots they touch). */
export const TERRAIN = {
  /** Acid geysers erupt every `eruptionH` game hours (random in range) and splash the plots around them. */
  eruptionH: [10, 18] as [number, number],
  eruptionHp: 30,
  /** Unstable mountains drop rocks every `rockfallH` hours on the plots at their foot. */
  rockfallH: [12, 22] as [number, number],
  rockfallHp: 45,
  /** Damage left on a reinforced building: acid splash, rockfall. */
  reinforcedAcid: 0.3,
  reinforcedRock: 0.5,
  /** Damage left on a building a working defense dome covers, from a rockfall. */
  domeRock: 0.4,
  /** Floods hit shore plots harder. */
  shoreFlood: 1.5,
  /** Rewards: extractors on ore plots, power plants on geothermal (acid) plots; salvage once per plot. */
  oreExtractor: 0.4,
  geothermalGenerator: 0.5,
  salvage: 60,
};

// ── Robots, shelters, repairs, defenses ─────────────────────────────────────
// The city's workforce is robots (still `Person` / `people` in code).

/**
 * Places in each finished building: robots take cover there during a strike.
 * `protection`: share of the damage risk it takes away from the robots inside during a strike, × the building's
 * HP fraction (the Main Shelter, a nuclear bunker, always protects fully). Unlisted types use SHELTER_DEFAULT.
 * The Main Shelter has at least as many places as the starting robots.
 */
export const SHELTER: Partial<Record<BuildingType, { places: number; protection: number }>> = {
  main_shelter: { places: 20, protection: 1 },
  defense: { places: 4, protection: 0.8 },
  sewer: { places: 2, protection: 0.7 },
  charging_bay: { places: 4, protection: 0.6 },
  warehouse: { places: 2, protection: 0.5 },
  truck_depot: { places: 0, protection: 0 },
};
/** Any other finished building: a corner to park in, light protection. */
export const SHELTER_DEFAULT = { places: 2, protection: 0.3 };

export const PEOPLE = {
  walkSpeed: 55,          // world units / game second
  shelterEntrySec: 4,     // time to get inside a shelter or repair shop once at the door
  /** Taking cover: walking this far is worth going from no protection to full protection. */
  shelterDetour: 600,
  jobEntrySec: 1,
  shelterRestartSec: 3,
  cancelOrderCooldownMs: 500,
  shelterRepairSec: 3,
  /** The Main Shelter cannot fall below this HP fraction (it is indestructible). */
  mainShelterMinHp: 0.3,
  /** Max crew while a building is under construction or being repaired. */
  buildCrewMax: 4,
  /** Construction/repair speed: 1 + this × (crew − 1). No crew = no progress. */
  crewSpeedPerExtraWorker: 0.6,
  autoAssignOnBuild: 2,
};

/** Robots damaged (or destroyed) by disasters. */
export const INJURY = {
  /** Expected damage per robot over one full impact in a target sector, before modifiers. */
  openRisk: 0.7,
  buildingRisk: 0.15,
  /** Emergency repair crews work on a damaged building in the struck area: worse than the open (falling debris). */
  emergencyRisk: 0.9,
  /** Disaster severity = hpDamage / this. Above heavyThreshold the event counts as heavy. */
  severityDivisor: 75,
  heavyThreshold: 1.05,
  heavyMultiplier: 1.6,
  deathChanceOpen: 0.15,      // × severity (× heavy): destroyed instead of damaged, in the open
  deathChanceBuilding: 0.05,
  reinjuryDeathChance: 0.5,   // hit again while damaged
  collapseInjuryChance: 0.5,  // robots inside a building destroyed around them
};

/** The Repair facility fixes damaged and broken-down robots (and resets their wear). */
export const REPAIR = {
  stations: 3,              // at full HP
  fixSec: 30,               // the facility runs on its own (no technicians); slower when damaged (×50–100% by HP)
  pickupSec: 2,             // a helper lifting a damaged robot, or setting it down at the facility
  shortSec: 150,            // a robot damaged by a disaster and left unrepaired this long rolls once for a fatal short circuit (paused while carried)
  shortChance: 0.35,        // (a worn-out breakdown never destroys a robot: only events do)
  fieldFixSec: 360,         // unrepaired robots eventually patch themselves up where they stand…
  bootSec: 10,              // …restarting for this long…
  fieldWearH: 36,           // …which only takes their wear down to this (the Repair facility resets it to 0)
  serviceSec: 20,           // maintenance of a working robot (wear back to 0)
};

// ── Clock, batteries, wear, drones, factory ────────────────────────────────

/** One in-game hour lasts this many game seconds (a 600 s wave ≈ 20 h). The game starts at 06:00. */
export const CLOCK = { hourSec: 30, startHour: 6 };

/**
 * Batteries: a full one lasts `capacityH` hours of work (1.5× the 16 h people used to stay awake). Robots running
 * low walk to the nearest charging station with a free plug (the Main Shelter or a Charging bay), charge there and
 * go back to work. An empty robot stops where it is until another robot brings it a charged spare; spares sit in
 * the Main Shelter and in each Charging bay, and an empty battery goes back to recharge there.
 */
export const BATTERY = {
  capacityH: 24,
  /** Drain per hour (in hours of capacity): working / moving / idle; none while parked inside a shelter. */
  workPerH: 1,
  movePerH: 0.5,
  idlePerH: 0.25,
  /** Below this charge a robot works in power-saving mode (`slowPerf` output) and goes to charge (unless told to work until flat). */
  lowAt: 0.2,
  slowPerf: 0.7,
  /** Spare batteries: in the Main Shelter, and per Charging bay. */
  spareMain: 3,
  sparePerBay: 1,
  /** Hours to recharge a swapped-out battery (at full power; slower when power is short). */
  rechargeH: 6,
  swapSec: 3,
  /** Hours for a robot plugged in at the Main Shelter to charge from empty to full (at full power; slower when power is short). */
  chargeH: 3,
  /** A Charging bay charges robots at this much higher a rate (3 h / 1.2 = 2.5 h). Spares recharge at the same speed everywhere. */
  bayChargeBonus: 0.2,
  /** Charging plugs: in the Main Shelter, and per Charging bay. */
  plugsMain: 4,
  plugsPerBay: 3,
  /** Bot allies build a Charging bay while there are fewer plugs than this share of their robots. */
  botPlugsPerRobot: 0.25,
  /** A helper only takes the rescue if it has at least this much charge itself. */
  helperMin: 0.3,
};

/**
 * Wear: hours of work since the robot's last repair. No breakdowns for the first `safeH`; then the chance per
 * working hour is `failPerH`, growing by `growthPerH` for every hour past it. A breakdown is damage (repair shop).
 */
export const WEAR = {
  safeH: 72, failPerH: 0.01, growthPerH: 0.004,
  /** Bot allies send a robot for maintenance from this share of safeH (0.9 × 72 h ≈ 65 h). */
  botServiceAt: 0.9,
};

/**
 * Drone landing area: cargo drones land every few hours while it stands and the sky is clear, carrying the
 * supply the city needs most: materials, repair parts for damaged buildings, or charged batteries.
 */
export const DRONES = {
  firstH: [2, 4] as [number, number],
  intervalH: [8, 14] as [number, number],
  /** Landing and take-off animation length, and time on the pad (game seconds). */
  approachSec: 12,
  unloadSec: 8,
  materials: 90,
  materialsPerWave: 10,
  /** Repair parts: HP restored, shared out to the most damaged buildings. */
  repairHp: 80,
  /** Materials count as the most needed below this share of the storage cap. */
  lowMaterials: 0.4,
  maxCrates: 3,
};

export const DEFENSE = {
  radius: 300,
  perimeterRadiusBonus: 0.2,  // [GDD] perimeter defenses are stronger: bigger area
  reductionPerDefense: 0.35,  // damage reduction for anything under the dome (not floods)
  reductionCap: 0.8,          // most the domes over one spot cut together…
  stackedDomes: 4,            // …until this many working domes cover it:
  stackedReductionCap: 0.9,   // then the limit is higher
};
