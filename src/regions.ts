// New land: regions generated at random around the starting map, their terrain features (mountains, lakes, acid
// geysers, boulder fields, ruins) and what each of their plots is like. Plain data and math, no DOM: runs in Node.
import { MOUNTAIN, REGIONS, SectorId } from './config';

export type FeatureKind = 'mountain' | 'lake' | 'geyser' | 'rocks' | 'ruins';
/**
 * What a plot is like, from the features around it.
 * `acid`: next to an acid geyser (only reinforced buildings; eruptions splash it). `geothermal`: the same plots,
 * power plants there produce more. `rockfall`: at a mountain's foot (rocks fall now and then). `ore`: near rock,
 * extractors produce more. `shore`: by a lake (floods hit harder). `salvage`: by ruins, materials once when built.
 */
export type PlotTag = 'acid' | 'geothermal' | 'rockfall' | 'ore' | 'shore' | 'salvage';
export const PLOT_TAGS: PlotTag[] = ['acid', 'geothermal', 'rockfall', 'ore', 'shore', 'salvage'];

export interface Feature {
  kind: FeatureKind;
  /** Centre in game coordinates, and the radius of the ground it takes (no plot inside). */
  x: number; y: number; r: number;
  /** Big ones span two lattice spots (taller mountain, wider lake). */
  big: boolean;
  /** Game time of its next eruption (geyser) or rockfall (mountain), once the region is claimed; else null. */
  nextAt: number | null;
}
export interface RegionPlot { x: number; y: number; tags: PlotTag[] }
export interface Region {
  id: string;
  /** 1, 2, 3… in the order regions were generated (fixes its plots' slot numbers). */
  n: number;
  /** Grid cell (the starting map covers 0..1 × 0..1). */
  gx: number; gy: number;
  seed: number;
  /** Which of the four map areas it belongs to: decides the disasters that hit it and its area bonuses. */
  climate: SectorId;
  /** Its main feature, and its name as i18n keys: an adjective (from the theme) and a noun (from the climate). */
  theme: FeatureKind;
  name: [string, string];
  features: Feature[];
  plots: RegionPlot[];
}

export const BASE_CELLS: [number, number][] = [[0, 0], [1, 0], [0, 1], [1, 1]];
export const regionRect = (r: { gx: number; gy: number }) =>
  ({ x: r.gx * REGIONS.cell.w, y: r.gy * REGIONS.cell.h, w: REGIONS.cell.w, h: REGIONS.cell.h });
/** North of the starting map: ridge country; south: lowlands; east and west: open perimeter ground. */
export const climateOf = (_gx: number, gy: number): SectorId => (gy < 0 ? 'north_ridge' : gy > 1 ? 'lowlands' : 'perimeter');
/** In the mountain area near the top: harder to build and run on, and where the game is won (see MOUNTAIN). */
export const inMountains = (r: { gy: number }) => r.gy <= MOUNTAIN.topRow;
/** Slot number of a region's plot `i`. */
export const regionSlot = (r: Region, i: number) => REGIONS.slotBase + (r.n - 1) * REGIONS.plots + i;

/** Small seeded random generator (mulberry32): the same seed always draws the same land. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const THEMES: [FeatureKind, number][] = [['mountain', 0.24], ['geyser', 0.24], ['lake', 0.2], ['rocks', 0.16], ['ruins', 0.16]];
const ADJ: Record<FeatureKind, string[]> = {
  mountain: ['granite', 'crag', 'scree'], geyser: ['acid', 'sulfur', 'caustic'], lake: ['mirror', 'reed', 'still'],
  rocks: ['boulder', 'flint', 'stone'], ruins: ['rust', 'ruin', 'scrap'],
};
const NOUN: Record<SectorId, string[]> = {
  north_ridge: ['spur', 'heights', 'shelf'], lowlands: ['marsh', 'hollow', 'basin'], perimeter: ['flats', 'reach', 'fields'], center: ['flats'],
};
/** Radius of each feature: [single spot, big (two spots)]. Plots on the next spots stay clear of it. */
const RADIUS: Record<FeatureKind, [number, number]> = { mountain: [62, 92], lake: [58, 88], geyser: [34, 34], rocks: [55, 55], ruins: [50, 50] };

/** Generate a region in grid cell (gx, gy). Deterministic for a seed. */
export function generateRegion(n: number, gx: number, gy: number, seed: number): Region {
  const rnd = seeded(seed);
  const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];
  let roll = rnd(), theme: FeatureKind = 'rocks';
  for (const [k, w] of THEMES) { if (roll < w) { theme = k; break; } roll -= w; }
  if (inMountains({ gy })) theme = 'mountain'; // every region up there has its peak
  const climate = climateOf(gx, gy);
  const rect = regionRect({ gx, gy });
  const C = REGIONS.cols, R = REGIONS.rows;
  const sx = rect.w / C, sy = rect.h / R;
  const spot = (i: number) => ({ c: i % C, r: Math.floor(i / C), x: rect.x + sx * ((i % C) + 0.5), y: rect.y + sy * (Math.floor(i / C) + 0.5) });

  // Which features, and how many lattice spots each takes: always 4 spots, so 16 are left for plots.
  const plan: [FeatureKind, boolean][] = {
    mountain: [['mountain', true], ['rocks', false], [pick<FeatureKind>(['ruins', 'rocks', 'geyser']), false]],
    lake: [['lake', true], [pick<FeatureKind>(['rocks', 'ruins']), false], [pick<FeatureKind>(['ruins', 'mountain', 'geyser']), false]],
    geyser: [['geyser', false], ['geyser', false], [pick<FeatureKind>(['rocks', 'ruins']), false], [pick<FeatureKind>(['mountain', 'lake', 'rocks']), false]],
    rocks: [['rocks', false], ['rocks', false], ['mountain', false], [pick<FeatureKind>(['ruins', 'geyser']), false]],
    ruins: [['ruins', false], ['ruins', false], ['rocks', false], [pick<FeatureKind>(['lake', 'mountain']), false]],
  }[theme] as [FeatureKind, boolean][];

  const used = new Set<number>();
  const near = (i: number) => [...used].some((j) => Math.abs(spot(j).c - spot(i).c) <= 1 && Math.abs(spot(j).r - spot(i).r) <= 1);
  const features: Feature[] = [];
  for (const [kind, big] of plan) {
    let slots: number[] = [];
    for (let tries = 0; tries < 60 && !slots.length; tries++) {
      if (big) {
        // two spots side by side on an inner row
        const c = Math.floor(rnd() * (C - 1)), r = 1 + Math.floor(rnd() * (R - 2));
        const a = r * C + c;
        if (!used.has(a) && !used.has(a + 1) && (tries > 40 || (!near(a) && !near(a + 1)))) slots = [a, a + 1];
      } else {
        const a = Math.floor(rnd() * C * R);
        if (!used.has(a) && (tries > 40 || !near(a))) slots = [a];
      }
    }
    for (const a of slots) used.add(a);
    const ps = slots.map(spot);
    features.push({
      kind, big,
      x: ps.reduce((a, p) => a + p.x, 0) / ps.length + (rnd() - 0.5) * 12,
      y: ps.reduce((a, p) => a + p.y, 0) / ps.length + (rnd() - 0.5) * 10,
      r: RADIUS[kind][big ? 1 : 0],
      nextAt: null,
    });
  }

  const plots: RegionPlot[] = [];
  for (let i = 0; i < C * R; i++) {
    if (used.has(i)) continue;
    const p = spot(i);
    plots.push({ x: p.x + (rnd() - 0.5) * 16, y: p.y + (rnd() - 0.5) * 12, tags: [] });
  }
  tagPlots(plots, features);
  return { id: `r${n}`, n, gx, gy, seed, climate, theme, name: [pick(ADJ[theme]), pick(NOUN[climate])], features, plots };
}

/** Tag each plot from the features around it (distance from the feature's edge). */
function tagPlots(plots: RegionPlot[], features: Feature[]) {
  const R = REGIONS;
  const edge = (p: RegionPlot, f: Feature) => Math.hypot(p.x - f.x, p.y - f.y) - f.r;
  const add = (p: RegionPlot, tag: PlotTag) => { if (!p.tags.includes(tag)) p.tags.push(tag); };
  for (const f of features) {
    for (const p of plots) {
      const e = edge(p, f);
      if (f.kind === 'geyser' && e < R.acidReach) { add(p, 'acid'); add(p, 'geothermal'); }
      if (f.kind === 'mountain' && e < R.rockfallReach) add(p, 'rockfall');
      if ((f.kind === 'mountain' || f.kind === 'rocks') && e < R.oreReach) add(p, 'ore');
      if (f.kind === 'lake' && e < R.shoreReach) add(p, 'shore');
    }
    // ruins: the two closest plots can salvage them
    if (f.kind === 'ruins') {
      plots.filter((p) => edge(p, f) < R.salvageReach).sort((a, b) => edge(a, f) - edge(b, f)).slice(0, 2).forEach((p) => add(p, 'salvage'));
    }
  }
}

/** Grid cells next to the land (starting map and claimed regions) that are not land or already offered. */
export function frontierCells(claimed: Region[], offered: Region[]): [number, number][] {
  const key = (x: number, y: number) => `${x},${y}`;
  const land = new Set([...BASE_CELLS.map(([x, y]) => key(x, y)), ...claimed.map((r) => key(r.gx, r.gy))]);
  const taken = new Set([...land, ...offered.map((r) => key(r.gx, r.gy))]);
  const out: [number, number][] = [];
  const cells = [...BASE_CELLS, ...claimed.map((r) => [r.gx, r.gy] as [number, number])];
  for (const [x, y] of cells) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = key(x + dx, y + dy);
      if (!taken.has(k)) { taken.add(k); out.push([x + dx, y + dy]); }
    }
  }
  return out;
}
