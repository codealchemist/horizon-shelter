// Terrain shape shared by the 3D world and the scenery placement (scatter.ts, tested in Node): plain math, no Three.js.
// North Ridge is a mesa, the Protected Center a raised plateau, the Perimeter open ground and the Lowlands a basin with a river.
import { inRect, REGIONS, WORLD } from './config';
import { Feature, Region, regionRect } from './regions';

const CELL = REGIONS.cell;

export const MESA_H = 118;
export const HILL_H = 58;
export const LOW_H = -6;
export const RIVER_LEVEL = -11;

/** World (2D game) coordinates → scene coordinates. Ground plane is XZ, Y is up. */
export const OX = WORLD.w / 2;
export const OZ = WORLD.h / 2;

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

export function hash(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
export function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x: number, y: number) => noise(x, y) * 0.6 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.1;

/** River centreline (game y) for a game x: runs between the two Lowlands plot rows. */
export const riverY = (x: number) => 897 + Math.sin(x / 170) * 13 + Math.sin(x / 61) * 4;

function mesaMask(x: number, y: number) {
  const edge = (fbm(x / 60, 3.1) - 0.5) * 22;
  // the mesa ends some way behind the playable ridge so the horizon shows
  const back = smooth(-520, -380, y - edge * 3);
  return smooth(340, 316, y + edge) * back;
}
function hillMask(x: number, y: number) {
  const n = (fbm(x / 50 + 9, y / 50) - 0.5) * 14;
  return Math.min(smooth(372, 400, x + n), smooth(1128, 1100, x + n), smooth(742, 716, y + n));
}

// ── New land ────────────────────────────────────────────────────────────────

/** Claimed regions: the only new land that exists in the world (offered land is not drawn). Set by state.applyRegions. */
let REG: Region[] = [];
export function setGroundRegions(claimed: Region[]) {
  REG = claimed;
}
export const groundRegions = () => REG;
/** The claimed region a point lies in, if any. */
export const regionAt = (x: number, y: number) => REG.find((r) => inRect(regionRect(r), x, y));

/** Ground level of a region before its features: ridge country is mesa-high, the lowlands low. */
export const REGION_LEVEL: Record<string, number> = { north_ridge: MESA_H, lowlands: LOW_H, perimeter: 0, center: HILL_H };
/** Water surface of a lake, below its region's ground level. */
export const lakeLevel = (r: Region) => REGION_LEVEL[r.climate] - 9;

/** What a feature adds to (or takes from) the ground at a point. */
function featureHeight(f: Feature, x: number, y: number): number {
  const d = Math.hypot(x - f.x, y - f.y);
  switch (f.kind) {
    case 'mountain': {
      const t = 1 - d / (f.r * 1.45);
      if (t <= 0) return 0;
      const ridges = 0.75 + 0.5 * fbm(x / 34 + f.x, y / 34);
      return (f.big ? 170 : 110) * Math.pow(t, 1.25) * ridges;
    }
    case 'lake': return -24 * smooth(f.r * 1.15, f.r * 0.7, d);
    case 'geyser': return 9 * Math.exp(-(((d - f.r) / 11) ** 2)) - 16 * smooth(f.r * 0.95, f.r * 0.35, d);
    case 'rocks': return Math.max(0, (fbm(x / 20 + 3, y / 20) - 0.42) * 30) * smooth(f.r * 1.5, f.r * 0.5, d);
    default: return (fbm(x / 30, y / 30 + 7) - 0.5) * 4 * smooth(f.r * 1.4, f.r * 0.6, d); // ruins: rubbly ground
  }
}

/** Ground height inside a region: its level, its features, and flat pads under its plots. */
function regionHeight(r: Region, x: number, y: number): number {
  const base = REGION_LEVEL[r.climate] + (fbm(x / 90, y / 90) - 0.5) * 6;
  let h = base;
  for (const f of r.features) h += featureHeight(f, x, y);
  let pad = 0;
  for (const p of r.plots) pad = Math.max(pad, smooth(82, 54, Math.hypot(x - p.x, y - p.y)));
  return h + (base - h) * pad;
}

/** Ground height at a game-space point. */
export function heightAt(x: number, y: number): number {
  const h0 = baseHeightAt(x, y);
  if (!REG.length) return h0;
  let acc = 0, w = 0;
  for (const r of REG) {
    const q = { x: r.gx * CELL.w, y: r.gy * CELL.h };
    const inside = Math.min(x - q.x, q.x + CELL.w - x, y - q.y, q.y + CELL.h - y);
    if (inside < -45) continue;
    const m = smooth(-45, 45, inside);
    acc += m * regionHeight(r, x, y);
    w += m;
  }
  if (w <= 0) return h0;
  const rest = Math.max(0, 1 - w);
  return (acc + rest * h0) / (w + rest);
}

/** The starting map's ground (and the desert around it). */
function baseHeightAt(x: number, y: number): number {
  const n = fbm(x / 90, y / 90);
  const mesa = MESA_H * mesaMask(x, y) + (n - 0.5) * 5;
  const hill = HILL_H * hillMask(x, y) + (n - 0.5) * 3;
  const top = Math.max(mesa, hill);
  const flat = 1 - smooth(0, 10, top);
  let h = top + flat * (LOW_H * smooth(700, 770, y) + (n - 0.5) * 4);
  // river channel
  const d = Math.abs(y - riverY(x));
  h -= 14 * smooth(44, 16, d) * flat;
  // gentle rise toward the far desert, outside the playable area
  const out = Math.max(0, -x, x - WORLD.w, y - WORLD.h - 60);
  h += out * 0.06 * (0.6 + n);
  return h;
}

/** Height a building sits at: the average over its footprint so it never floats. */
export function padHeight(x: number, y: number) {
  let m = -Infinity;
  for (const [dx, dy] of [[0, 0], [-40, -40], [40, -40], [-40, 40], [40, 40]]) m = Math.max(m, heightAt(x + dx, y + dy));
  return m - 1;
}

