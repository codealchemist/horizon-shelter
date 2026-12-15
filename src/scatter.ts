// Where the 3D overview's scenery props go: plain math, no Three.js, so the rules can be tested in Node.
// The props themselves come from public/models/scenery.glb (made in Blender by art/scenery_kit.py).
import { WORLD } from './config';
import { heightAt, riverY } from './ground';
import { PLOTS } from './state';

export type PropKind =
  | 'rock_a' | 'rock_b' | 'rocks_small' | 'boulder' | 'shrub' | 'grass' | 'dead_tree'
  | 'car_wreck' | 'crates' | 'barrels' | 'sandbags' | 'fence' | 'tires';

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

/** Area scattered, in game coordinates: the playable map and the ground the camera sees around it. */
const AREA = { x0: -420, x1: WORLD.w + 420, y0: -420, y1: WORLD.h + 300 };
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
const FOOTPRINT: Partial<Record<PropKind, number>> = { car_wreck: 20, boulder: 16, fence: 16, sandbags: 12, rock_b: 12, crates: 9, barrels: 7 };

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
  return d;
}

export function slopeAt(x: number, y: number) {
  const e = 6;
  return Math.hypot(heightAt(x + e, y) - heightAt(x - e, y), heightAt(x, y + e) - heightAt(x, y - e)) / (2 * e);
}

function zone(x: number, y: number, plot: number, river: number): Table {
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
  for (let gy = AREA.y0; gy < AREA.y1; gy += CELL) {
    for (let gx = AREA.x0; gx < AREA.x1; gx += CELL) {
      const x = gx + r() * CELL, y = gy + r() * CELL;
      const roll = r(), rot = r() * Math.PI * 2, sc = 0.8 + r() * 0.5;
      const plot = nearestPlot(x, y);
      const river = Math.abs(y - riverY(x));
      if (plot < PLOT_CLEAR || river < RIVER_CLEAR || slopeAt(x, y) > MAX_SLOPE) continue;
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
  return out;
}
