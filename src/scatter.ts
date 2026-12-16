// Where the 3D overview's scenery props go: plain math, no Three.js, so the rules can be tested in Node.
// The props themselves come from public/models/scenery.glb (made in Blender by art/scenery_kit.py).
import { WORLD } from './config';
import { groundRegions, heightAt, lakeLevel, riverY } from './ground';
import { Feature, Region, regionRect } from './regions';
import { PLOTS } from './state';

export type PropKind =
  | 'rock_a' | 'rock_b' | 'rocks_small' | 'boulder' | 'shrub' | 'grass' | 'dead_tree'
  | 'car_wreck' | 'crates' | 'barrels' | 'sandbags' | 'fence' | 'tires'
  // new land: mountains, lakes, acid geysers, rock fields, ruins, and what grows there
  | 'rock_spire' | 'scree' | 'mine_entrance' | 'pylon_wreck' | 'warning_sign'
  | 'reeds' | 'boat_hull' | 'pier'
  | 'acid_crystals' | 'vehicle_skeleton' | 'hazard_barrels' | 'mushrooms'
  | 'standing_stone' | 'ore_vein' | 'rock_arch'
  | 'overpass_ruin' | 'turbine_wreck' | 'dish_wreck' | 'bus_wreck' | 'fuel_tanks' | 'radio_mast'
  | 'cactus';

export interface PropSpot {
  kind: PropKind;
  /** Game coordinates and the ground height there. */
  x: number; y: number; h: number;
  /** Turn around the vertical axis, radians. */
  rot: number;
  scale: number;
}

/** No prop closer than this to a plot centre (a building's pad is ~68 wide from its centre). */
export const PLOT_CLEAR = 78;
/** …nor this close to the river's centre line. */
export const RIVER_CLEAR = 30;
/** Ground steeper than this (rise over run) is a cliff: nothing grows there. */
export const MAX_SLOPE = 0.45;

/** Area scattered, in game coordinates: the playable map (and regions shown) and the ground the camera sees around it. */
function area() {
  const rects = [{ x: 0, y: 0, w: WORLD.w, h: WORLD.h }, ...groundRegions().map(({ r }) => regionRect(r))];
  return {
    x0: Math.min(...rects.map((q) => q.x)) - 420, x1: Math.max(...rects.map((q) => q.x + q.w)) + 420,
    y0: Math.min(...rects.map((q) => q.y)) - 420, y1: Math.max(...rects.map((q) => q.y + q.h)) + 300,
  };
}
const CELL = 24;

type Table = [PropKind, number][];
/** Chance per cell of each kind, by zone. */
const TOWN: Table = [['crates', 0.035], ['barrels', 0.035], ['tires', 0.02], ['sandbags', 0.02], ['fence', 0.02], ['car_wreck', 0.014], ['grass', 0.08], ['rocks_small', 0.05]];
const BANK: Table = [['grass', 0.3], ['shrub', 0.16], ['dead_tree', 0.02], ['rocks_small', 0.04]];
const LOWLANDS: Table = [['grass', 0.14], ['shrub', 0.07], ['rocks_small', 0.04], ['dead_tree', 0.008], ['rock_a', 0.015]];
const HIGH: Table = [['rocks_small', 0.07], ['rock_a', 0.035], ['rock_b', 0.012], ['grass', 0.09], ['shrub', 0.04], ['boulder', 0.006]];
const OPEN: Table = [['grass', 0.12], ['rocks_small', 0.05], ['shrub', 0.06], ['rock_a', 0.02], ['rock_b', 0.006], ['dead_tree', 0.005], ['boulder', 0.003]];
const DESERT: Table = [['rocks_small', 0.035], ['rock_a', 0.02], ['shrub', 0.035], ['grass', 0.04], ['rock_b', 0.008], ['boulder', 0.005], ['dead_tree', 0.004], ['car_wreck', 0.0015]];

/** Big props sample the ground under their whole footprint, so they sit on the lowest point and never float. */
const FOOTPRINT: Partial<Record<PropKind, number>> = {
  car_wreck: 20, boulder: 16, fence: 16, sandbags: 12, rock_b: 12, crates: 9, barrels: 7,
  mine_entrance: 22, pylon_wreck: 26, boat_hull: 22, pier: 26, vehicle_skeleton: 20, hazard_barrels: 9, rock_arch: 24,
  overpass_ruin: 40, turbine_wreck: 34, dish_wreck: 24, bus_wreck: 28, fuel_tanks: 22, radio_mast: 14, standing_stone: 6,
};

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function nearestPlot(x: number, y: number) {
  let d = Infinity;
  for (const p of PLOTS) d = Math.min(d, Math.hypot(p.x - x, p.y - y));
  // offered regions' plots too: they stay clear for when the land is claimed
  for (const { r, claimed } of groundRegions()) if (!claimed) for (const p of r.plots) d = Math.min(d, Math.hypot(p.x - x, p.y - y));
  return d;
}

export function slopeAt(x: number, y: number) {
  const e = 6;
  return Math.hypot(heightAt(x + e, y) - heightAt(x - e, y), heightAt(x, y + e) - heightAt(x, y - e)) / (2 * e);
}

const REGION_FILL: Record<string, Table> = {
  north_ridge: [['rocks_small', 0.06], ['rock_a', 0.03], ['grass', 0.06], ['shrub', 0.03], ['rock_b', 0.01]],
  lowlands: [['grass', 0.12], ['shrub', 0.07], ['rocks_small', 0.03], ['dead_tree', 0.008], ['mushrooms', 0.004]],
  perimeter: [['grass', 0.08], ['rocks_small', 0.045], ['shrub', 0.045], ['rock_a', 0.015], ['cactus', 0.012], ['dead_tree', 0.004]],
};
/** Ground cover near a feature, by kind: what grows or lies around it. */
const NEAR: Partial<Record<Feature['kind'], Table>> = {
  geyser: [['acid_crystals', 0.05], ['mushrooms', 0.05], ['rocks_small', 0.04]],
  lake: [['reeds', 0.22], ['grass', 0.16], ['shrub', 0.05]],
  mountain: [['scree', 0.05], ['rocks_small', 0.08], ['rock_a', 0.03]],
  rocks: [['rocks_small', 0.1], ['rock_a', 0.05], ['rock_b', 0.02]],
  ruins: [['crates', 0.03], ['tires', 0.03], ['barrels', 0.02], ['rocks_small', 0.04]],
};

function zone(x: number, y: number, plot: number, river: number): Table {
  const reg = groundRegions().find(({ r }) => { const q = regionRect(r); return x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h; });
  if (reg) {
    for (const f of reg.r.features) {
      const d = Math.hypot(x - f.x, y - f.y);
      if (d < f.r * (f.kind === 'lake' ? 1.4 : 2)) return NEAR[f.kind] ?? REGION_FILL[reg.r.climate];
    }
    return REGION_FILL[reg.r.climate] ?? REGION_FILL.perimeter;
  }
  const inside = x > 0 && x < WORLD.w && y > 0 && y < WORLD.h;
  if (!inside) return DESERT;
  if (river < 90) return BANK;
  if (plot < 140) return TOWN;
  if (y > 720) return LOWLANDS;
  if (heightAt(x, y) > 40) return HIGH;
  return OPEN;
}

/** Every prop, always the same for the same seed. */
export function scatterProps(seed = 1): PropSpot[] {
  const r = rng(seed);
  const out: PropSpot[] = [];
  const AREA = area();
  const regs = groundRegions();
  for (let gy = AREA.y0; gy < AREA.y1; gy += CELL) {
    for (let gx = AREA.x0; gx < AREA.x1; gx += CELL) {
      const x = gx + r() * CELL, y = gy + r() * CELL;
      const roll = r(), rot = r() * Math.PI * 2, sc = 0.8 + r() * 0.5;
      const plot = nearestPlot(x, y);
      const inRegion = regs.some(({ r: g }) => { const q = regionRect(g); return x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h; });
      const river = inRegion ? Infinity : Math.abs(y - riverY(x));
      if (plot < PLOT_CLEAR || river < RIVER_CLEAR || slopeAt(x, y) > MAX_SLOPE || underWater(x, y)) continue;
      let acc = 0;
      let kind: PropKind | null = null;
      for (const [k, p] of zone(x, y, plot, river)) { acc += p; if (roll < acc) { kind = k; break; } }
      if (!kind) continue;
      const foot = FOOTPRINT[kind];
      if (foot && (nearestPlot(x, y) < PLOT_CLEAR + foot || slopeAt(x, y) > MAX_SLOPE * 0.6)) continue;
      let h = heightAt(x, y);
      if (foot) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) h = Math.min(h, heightAt(x + dx * foot, y + dy * foot));
      out.push({ kind, x, y, h: h - 0.5, rot, scale: sc });
    }
  }
  for (const { r: g } of regs) out.push(...featureProps(g));
  return out;
}

/** Inside a lake's water. */
function underWater(x: number, y: number) {
  for (const { r } of groundRegions()) for (const f of r.features) {
    if (f.kind === 'lake' && Math.hypot(x - f.x, y - f.y) < f.r * 1.15 && heightAt(x, y) < lakeLevel(r) + 1) return true;
  }
  return false;
}

/**
 * The set pieces of a region's features, always the same for the same region: spires and scree on mountains,
 * a mine entrance at the foot; a pier, a boat hull and drowned trees at lakes; crystal crust, a corroded wreck,
 * hazard barrels and warning signs round acid geysers; standing stones, ore veins and an arch in rock fields;
 * one or two big wrecks (overpass, wind turbine, dish, bus, fuel tanks, radio mast) in ruins.
 */
export function featureProps(g: Region): PropSpot[] {
  const r = rng(g.seed ^ 0x5eed);
  const out: PropSpot[] = [];
  const put = (kind: PropKind, x: number, y: number, rot = r() * Math.PI * 2, scale = 0.85 + r() * 0.4, free = false) => {
    const foot = FOOTPRINT[kind] ?? 0;
    if (nearestPlot(x, y) < PLOT_CLEAR + (free ? 0 : foot)) return false;
    let h = heightAt(x, y);
    if (foot) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) h = Math.min(h, heightAt(x + dx * foot, y + dy * foot));
    out.push({ kind, x, y, h: h - 0.5, rot, scale });
    return true;
  };
  const around = (f: Feature, d0: number, d1: number) => {
    const a = r() * Math.PI * 2, d = f.r * (d0 + r() * (d1 - d0));
    return { x: f.x + Math.cos(a) * d, y: f.y + Math.sin(a) * d, a };
  };
  for (const f of g.features) {
    switch (f.kind) {
      case 'mountain': {
        for (let i = 0; i < (f.big ? 5 : 3); i++) { const p = around(f, 0.15, 0.7); put('rock_spire', p.x, p.y, undefined, 0.9 + r() * 0.7, true); }
        for (let i = 0; i < 6; i++) { const p = around(f, 1.0, 1.5); put('scree', p.x, p.y); }
        if (r() < 0.7) { const p = around(f, 1.25, 1.45); put('mine_entrance', p.x, p.y, -p.a + Math.PI / 2); }
        if (r() < 0.4) { const p = around(f, 1.5, 1.9); put('pylon_wreck', p.x, p.y); }
        if (r() < 0.6) { const p = around(f, 1.6, 2.0); put('warning_sign', p.x, p.y); }
        break;
      }
      case 'lake': {
        const p = around(f, 1.05, 1.1);
        put('pier', p.x, p.y, -p.a + Math.PI / 2, 1, true);
        if (r() < 0.7) { const q = around(f, 0.4, 0.8); put('boat_hull', q.x, q.y, undefined, 1, true); }
        for (let i = 0; i < 2; i++) { const q = around(f, 0.6, 0.95); put('dead_tree', q.x, q.y, undefined, 0.8 + r() * 0.3, true); }
        break;
      }
      case 'geyser': {
        for (let i = 0; i < 5; i++) { const p = around(f, 1.2, 1.9); put('acid_crystals', p.x, p.y); }
        if (r() < 0.7) { const p = around(f, 1.6, 2.4); put('vehicle_skeleton', p.x, p.y); }
        { const p = around(f, 1.6, 2.4); put('hazard_barrels', p.x, p.y); }
        for (let i = 0; i < 2; i++) { const p = around(f, 2.2, 2.8); put('warning_sign', p.x, p.y); }
        break;
      }
      case 'rocks': {
        for (let i = 0; i < 3; i++) { const p = around(f, 0.1, 0.9); put('boulder', p.x, p.y, undefined, 0.8 + r() * 0.5, true); }
        for (let i = 0; i < 3; i++) { const p = around(f, 0.2, 1.1); put('standing_stone', p.x, p.y); }
        for (let i = 0; i < 2; i++) { const p = around(f, 0.3, 1.0); put('ore_vein', p.x, p.y, undefined, 1, true); }
        if (r() < 0.35) put('rock_arch', f.x, f.y, undefined, 1, true);
        break;
      }
      case 'ruins': {
        const big: PropKind[] = ['overpass_ruin', 'turbine_wreck', 'dish_wreck', 'bus_wreck', 'fuel_tanks', 'radio_mast'];
        const first = big[Math.floor(r() * big.length)];
        put(first, f.x, f.y, undefined, 1, true);
        if (r() < 0.6) {
          const second = big.filter((k) => k !== first)[Math.floor(r() * (big.length - 1))];
          const p = around(f, 0.9, 1.3);
          put(second, p.x, p.y);
        }
        for (let i = 0; i < 3; i++) { const p = around(f, 0.8, 1.6); put((['crates', 'barrels', 'tires'] as PropKind[])[i], p.x, p.y); }
        break;
      }
    }
  }
  return out;
}
