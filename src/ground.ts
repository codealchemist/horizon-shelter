// Terrain shape shared by the 3D world and the scenery placement (scatter.ts, tested in Node): plain math, no Three.js.
// North Ridge is a mesa, the Protected Center a raised plateau, the Perimeter open ground and the Lowlands a basin with a river.
import { WORLD } from './config';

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

/** Ground height at a game-space point. */
export function heightAt(x: number, y: number): number {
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

