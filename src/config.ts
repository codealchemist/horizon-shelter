// ─────────────────────────────────────────────────────────────────────────────
// Horizon & Shelter — balance configuration.
// Every tunable number lives here. Values from the GDD are marked [GDD];
// everything else is a prototype choice, documented in the GDD's
// "Prototype Tuning" section.
// ─────────────────────────────────────────────────────────────────────────────

export type SectorId = 'center' | 'lowlands' | 'north_ridge' | 'perimeter';
export type BuildingType =
  | 'main_shelter' | 'extractor' | 'generator' | 'warehouse'
  | 'engineering' | 'defense' | 'detection' | 'housing' | 'clinic' | 'airport' | 'sewer';
export type DisasterId =
  | 'earthquake' | 'flood' | 'meteor_shower' | 'lightning_storm' | 'heatwave' | 'blizzard';
export type TechId = 'det_1' | 'det_2' | 'det_3' | 'eng_1' | 'eng_2' | 'eng_3' | 'pwr_1' | 'pwr_2';
export type PhaseId = 'prep' | 'alert' | 'impact' | 'recovery';

export const SECTORS: SectorId[] = ['center', 'lowlands', 'north_ridge', 'perimeter'];
export const BUILDING_TYPES: BuildingType[] = [
  'main_shelter', 'extractor', 'generator', 'warehouse', 'engineering', 'defense', 'detection', 'housing', 'clinic', 'airport', 'sewer',
];
export const DISASTERS: DisasterId[] = [
  'earthquake', 'flood', 'meteor_shower', 'lightning_storm', 'heatwave', 'blizzard',
];

// ── Starting values & scaling ───────────────────────────────────────────────
export const START = {
  materials: 120,            // [GDD] solo
  materialsPerExtraPlayer: 45, // [GDD]
  baseEnergy: 15,            // [GDD]
  population: 6,             // [GDD] solo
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
}

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  main_shelter: { cost: 0, energy: 10, buildTime: 0, maxWorkers: 2, maxHp: 100, buildable: false }, // [GDD]
  // maxWorkers 0 = runs on its own once built (crews still build and repair it); it can get defects (see DEFECTS).
  extractor:    { cost: 50, energy: -5, buildTime: 16, maxWorkers: 2, maxHp: 100, buildable: true }, // [GDD]
  generator:    { cost: 70, energy: 25, buildTime: 20, maxWorkers: 0, maxHp: 100, buildable: true }, // [GDD] cost/energy
  warehouse:    { cost: 60, energy: -2, buildTime: 18, maxWorkers: 0, maxHp: 120, buildable: true }, // [GDD] cost/energy
  engineering:  { cost: 80, energy: -10, buildTime: 22, maxWorkers: 2, maxHp: 100, buildable: true }, // [GDD]
  defense:      { cost: 65, energy: -8, buildTime: 18, maxWorkers: 0, maxHp: 140, buildable: true }, // [GDD] cost/energy
  detection:    { cost: 90, energy: -15, buildTime: 24, maxWorkers: 2, maxHp: 90, buildable: true }, // [GDD]
  housing:      { cost: 75, energy: -6, buildTime: 20, maxWorkers: 0, maxHp: 100, buildable: true }, // [GDD] cost/energy; homes need no staff
  clinic:       { cost: 85, energy: -6, buildTime: 20, maxWorkers: 2, maxHp: 100, buildable: true },
  airport:      { cost: 95, energy: -6, buildTime: 24, maxWorkers: 1, maxHp: 110, buildable: true, unique: true },
  sewer:        { cost: 70, energy: -4, buildTime: 20, maxWorkers: 0, maxHp: 120, buildable: true },
};

/** Self-running buildings that can break down. Housing runs on its own too but never breaks. */
export const DEFECT_TYPES: BuildingType[] = ['generator', 'defense', 'warehouse', 'sewer'];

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

/** Sewer system: each working sewer cuts flood effects (damage, injuries, stability, stock loss) city-wide. */
export const SEWER = { reductionPerSewer: 0.3, reductionCap: 0.75 };

export const PRODUCTION = {
  extractorPerWorker: 0.5,    // materials/sec per assigned worker at full power (people are scarce: each one counts)
  shelterScavengePerWorker: 0.18,
  lowlandsExtractorBonus: 0.25,   // [GDD]
  northRidgeGenDetBonus: 0.2,     // [GDD]
  perimeterDefenseBonus: 0.2,     // [GDD]
  warehouseProtection: 0.5,       // [GDD] fraction of stock protected
  engineeringSpeedPerHub: 0.35,   // [GDD]
  engineeringSpeedPerWorker: 0.1,
  /** Stability lost per death / per injury. */
  stabilityPerDeath: 2,
  stabilityPerInjury: 0.5,
  repairHpPerSec: 4,
  repairCostPerHp: 0.35,
  stabilityRegenPerSec: 0.06,
  housingRegenPerSec: 0.01,       // extra stability regen per lived-in housing
  /** In recovery mode, survivors are found in the ruins (one every N sec) up to the starting population. */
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
  /** On collapse, people outside a shelter in a struck sector survive with this chance (everyone else is safe). */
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
  station: BuildingType; // operational building needed to research & benefit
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
  earthquake:      { sectors: ['center', 'perimeter'], hpDamage: 74, offSectorFactor: 0.35, stability: 35, materialLoss: 0, vulnerable: ['warehouse', 'housing'], climate: false, powerPenalty: 0 },
  flood:           { sectors: ['lowlands', 'perimeter'], hpDamage: 81, offSectorFactor: 0, stability: 27, materialLoss: 0.35, vulnerable: ['extractor'], climate: false, powerPenalty: 0 },
  meteor_shower:   { sectors: ['north_ridge', 'perimeter'], hpDamage: 94, offSectorFactor: 0.1, stability: 30, materialLoss: 0.2, vulnerable: [], climate: false, powerPenalty: 0 },
  lightning_storm: { sectors: ['north_ridge', 'center'], hpDamage: 61, offSectorFactor: 0.1, stability: 24, materialLoss: 0, vulnerable: ['generator', 'detection'], climate: false, powerPenalty: 0.4 },
  heatwave:        { sectors: ['lowlands', 'north_ridge'], hpDamage: 27, offSectorFactor: 0, stability: 57, materialLoss: 0, vulnerable: ['generator'], climate: true, powerPenalty: 0.15 },
  blizzard:        { sectors: ['perimeter', 'north_ridge'], hpDamage: 54, offSectorFactor: 0.1, stability: 46, materialLoss: 0, vulnerable: ['extractor', 'defense'], climate: true, powerPenalty: 0.1 },
};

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

// ── People, shelters, clinics, defenses ─────────────────────────────────────

/**
 * Places in each finished building: people live there (their bed) and shelter there during a strike.
 * `protection`: share of the injury risk it takes away from the people inside during a strike, × the building's
 * HP fraction (the Main Shelter, a nuclear bunker, always protects fully). Unlisted types use SHELTER_DEFAULT.
 * The Main Shelter has at least as many places as the starting population.
 */
export const SHELTER: Partial<Record<BuildingType, { places: number; protection: number }>> = {
  main_shelter: { places: 20, protection: 1 },
  defense: { places: 4, protection: 0.8 },
  sewer: { places: 2, protection: 0.7 },
  housing: { places: 4, protection: 0.6 },
  warehouse: { places: 2, protection: 0.5 },
};
/** Any other finished building: a couple of cots in the back room, light protection. */
export const SHELTER_DEFAULT = { places: 2, protection: 0.3 };

export const PEOPLE = {
  walkSpeed: 55,          // world units / game second
  shelterEntrySec: 4,     // time to get inside a shelter or clinic once at the door
  /** Taking cover: walking this far is worth going from no protection to full protection. */
  shelterDetour: 600,
  /** …and people walk this much further to shelter in their own home. */
  homeBias: 60,
  jobEntrySec: 1,
  /** The Main Shelter cannot fall below this HP fraction (it is indestructible). */
  mainShelterMinHp: 0.3,
  /** Max crew while a building is under construction or being repaired. */
  buildCrewMax: 4,
  /** Construction/repair speed: 1 + this × (crew − 1). No crew = no progress. */
  crewSpeedPerExtraWorker: 0.6,
  autoAssignOnBuild: 2,
};

export const INJURY = {
  /** Expected injuries per person over one full impact in a target sector, before modifiers. */
  openRisk: 0.7,
  buildingRisk: 0.15,
  /** Emergency repair crews work on a damaged building in the struck area: worse than the open (falling debris). */
  emergencyRisk: 0.9,
  /** Disaster severity = hpDamage / this. Above heavyThreshold the event counts as heavy. */
  severityDivisor: 75,
  heavyThreshold: 1.05,
  heavyMultiplier: 1.6,
  deathChanceOpen: 0.15,      // × severity (× heavy) when an injury happens in the open
  deathChanceBuilding: 0.05,
  reinjuryDeathChance: 0.5,
  collapseInjuryChance: 0.5,  // occupants of a building destroyed around them
};

export const CLINIC = {
  beds: 3,                  // at full HP
  healSec: 40,              // with one medic; each extra medic +50%
  extraMedicBonus: 0.5,
  bleedOutSec: 150,         // untreated injured roll once for death after this long
  bleedOutDeathChance: 0.35,
  naturalHealSec: 360,      // untreated injured eventually recover
};

// ── Clock, fatigue, homes, airport ─────────────────────────────────────────

/** One in-game hour lasts this many game seconds (a 600 s wave ≈ 20 h). The game starts at 06:00. */
export const CLOCK = { hourSec: 30, startHour: 6 };

/**
 * Fatigue is counted in hours awake. Energy shown to the player = 1 − fatigue / maxH.
 * Tired after 8 h (output drops), dangerous after 12 h (injuries and accidents).
 * 8 h at home recovers a full 16 h of fatigue.
 */
export const FATIGUE = {
  tiredH: 8,
  dangerH: 12,
  maxH: 16,
  capH: 20,
  /** Gain per hour: working on shift / awake (walking, sheltering in a crisis). */
  workPerH: 1,
  awakePerH: 0.5,
  /** Recovery per hour by where they rest. */
  restHomePerH: 2,
  restShiftPerH: 1,     // off-shift, resting on site (shift rotation)
  restClinicPerH: 1,
  restOpenPerH: 0.6,    // no home: sleeping rough near the Main Shelter
  /** Output multiplier: 1 up to tiredH, linearly to perfAtDanger at dangerH, then −perfDropPerH per hour, floored. */
  perfAtDanger: 0.6,
  perfDropPerH: 0.05,
  perfFloor: 0.35,
  /** Hazards per working hour past dangerH (each grows per extra hour). */
  injuryPerH: 0.05,
  injuryGrowthPerH: 0.03,
  accidentPerH: 0.08,
  accidentGrowthPerH: 0.04,
  accidentHp: [6, 16] as [number, number],
  accidentStability: 1,
  /** Shift rotation: who works and who rests is reshuffled every N hours. */
  shiftH: 4,
};


export const AIRPORT = {
  /** Hours from the airport opening to the first flight, then between flights. */
  firstFlightH: [2, 4] as [number, number],
  intervalH: [10, 20] as [number, number],
  /** Flights that will ever come (a few per game). */
  maxFlights: 8,
  /** People per flight. */
  pax: [1, 2] as [number, number],
  /** Plane approach animation length (game seconds). */
  approachSec: 14,
  /** Idle people get restless, then leave on the next departure. */
  restlessH: 8,
  leaveH: 12,
  stabilityPerArrival: 1,
  stabilityPerDeparture: 2,
};

export const DEFENSE = {
  radius: 300,
  perimeterRadiusBonus: 0.2,  // [GDD] perimeter defenses are stronger: bigger area
  reductionPerDefense: 0.35,  // damage & injury reduction for anything under the dome (not floods)
  reductionCap: 0.8,
};
