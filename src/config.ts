// ─────────────────────────────────────────────────────────────────────────────
// Horizon & Shelter — balance configuration.
// Every tunable number lives here. Values from the GDD are marked [GDD];
// everything else is a prototype choice, documented in the GDD's
// "Prototype Tuning" section.
// ─────────────────────────────────────────────────────────────────────────────

export type SectorId = 'center' | 'lowlands' | 'north_ridge' | 'perimeter';
export type BuildingType =
  | 'main_shelter' | 'extractor' | 'generator' | 'warehouse'
  | 'engineering' | 'defense' | 'detection' | 'housing' | 'clinic';
export type DisasterId =
  | 'earthquake' | 'flood' | 'meteor_shower' | 'lightning_storm' | 'heatwave' | 'blizzard';
export type TechId = 'det_1' | 'det_2' | 'det_3' | 'eng_1' | 'eng_2' | 'eng_3' | 'pwr_1' | 'pwr_2';
export type PhaseId = 'prep' | 'alert' | 'impact' | 'recovery';

export const SECTORS: SectorId[] = ['center', 'lowlands', 'north_ridge', 'perimeter'];
export const BUILDING_TYPES: BuildingType[] = [
  'main_shelter', 'extractor', 'generator', 'warehouse', 'engineering', 'defense', 'detection', 'housing', 'clinic',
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
  popBase: 6,                // [GDD] (+2 per extra co-op player, matching start)
  popPerHousing: 4,          // [GDD]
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
}

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  main_shelter: { cost: 0, energy: 10, buildTime: 0, maxWorkers: 2, maxHp: 100, buildable: false }, // [GDD]
  extractor:    { cost: 50, energy: -5, buildTime: 16, maxWorkers: 2, maxHp: 100, buildable: true }, // [GDD]
  generator:    { cost: 70, energy: 25, buildTime: 20, maxWorkers: 1, maxHp: 100, buildable: true }, // [GDD]
  warehouse:    { cost: 60, energy: -2, buildTime: 18, maxWorkers: 1, maxHp: 120, buildable: true }, // [GDD]
  engineering:  { cost: 80, energy: -10, buildTime: 22, maxWorkers: 2, maxHp: 100, buildable: true }, // [GDD]
  defense:      { cost: 65, energy: -8, buildTime: 18, maxWorkers: 1, maxHp: 140, buildable: true }, // [GDD]
  detection:    { cost: 90, energy: -15, buildTime: 24, maxWorkers: 2, maxHp: 90, buildable: true }, // [GDD]
  housing:      { cost: 75, energy: -6, buildTime: 20, maxWorkers: 1, maxHp: 100, buildable: true }, // [GDD]
  clinic:       { cost: 85, energy: -6, buildTime: 20, maxWorkers: 2, maxHp: 100, buildable: true },
};

export const PRODUCTION = {
  extractorPerWorker: 0.34,   // materials/sec per assigned worker at full power
  shelterScavengePerWorker: 0.12,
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
  housingRegenPerSec: 0.01,       // extra stability regen per housing
  popGrowthIntervalSec: 50,       // one new operative every N sec when below cap
  popGrowthHousingSpeedup: 0.15,  // each housing makes growth 15% faster
  recoveryPopMultiplier: 2,
  recoveryMaterialCushion: 65,    // [GDD]
  recoveryStabilityAfterCollapse: 35,
  /** After a collapse, stability cannot trigger another one for this long. */
  collapseGraceSec: 90,
  /** On collapse, people outside any shelter survive with this chance (sheltered people always survive). */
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

/** Buildings people can take cover in, and how many each holds at full HP. */
export const SHELTER_CAPACITY: Partial<Record<BuildingType, number>> = {
  main_shelter: 8,
  defense: 4,
  housing: 3,
};

export const PEOPLE = {
  walkSpeed: 55,          // world units / game second
  shelterEntrySec: 4,     // time to get inside a shelter or clinic once at the door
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

export const DEFENSE = {
  radius: 300,
  perimeterRadiusBonus: 0.2,  // [GDD] perimeter defenses are stronger: bigger area
  reductionPerDefense: 0.2,   // damage & injury reduction for anything inside the area
  reductionCap: 0.65,
  stabilityPerDefense: 0.04,  // per staffed defense covering part of a target sector
  stabilityCap: 0.3,
};
