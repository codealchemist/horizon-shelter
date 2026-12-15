/**
 * The satellite ground's pixels: pure math (no DOM), so it runs in a worker.
 * Relief shading from the shared terrain (sun from the west, like the overview), soil, rock and cliffs,
 * the Lowlands crop patchwork and the river.
 */
import { WORLD } from './config';
import { heightAt, HILL_H, MESA_H, RIVER_LEVEL, riverY, smooth } from './ground';

/** Direction toward the sun in map space (x east, y south, z up): the overview's sun, low in the west. */
const L = (() => { const v = [-1000, -250, 950]; const n = Math.hypot(...v); return v.map((c) => c / n); })();
/** Where a shadow falls per unit of height (map units), away from the sun. */
export const SHADOW = { x: -L[0] / L[2], y: -L[1] / L[2] };

// Fast integer-hash value noise for the texture (the terrain shape itself uses ground.ts, shared with the 3D view).
const ih = (x: number, y: number) => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function vnoise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = ih(xi, yi), b = ih(xi + 1, yi), c = ih(xi, yi + 1), d = ih(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x: number, y: number) => vnoise(x, y) * 0.6 + vnoise(x * 2.1 + 17, y * 2.1) * 0.3 + vnoise(x * 4.3 + 41, y * 4.3) * 0.1;
const hash = (x: number, y: number) => ih(Math.floor(x), Math.floor(y));

type RGB = [number, number, number];
export const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const C = {
  mesa: hex('#b39a6e'), mesaRock: hex('#8c7656'), plaza: hex('#aaa294'), plazaLine: hex('#958d80'),
  soil: hex('#9b7f57'), soilDark: hex('#866c49'), bush: hex('#5e6238'),
  bank: hex('#5d7b3d'), tree: hex('#3f5a2e'), hedge: hex('#4d6233'),
  waterEdge: hex('#5a7a70'), water: hex('#26454e'),
};
const STRATA = ['#8b5b40', '#a06c49', '#7b5039', '#ab7a51', '#94603f'].map(hex);
const FIELDS = ['#6f8f45', '#87a04f', '#a5a35c', '#8c7a50', '#5f7f3d', '#b2a56b', '#7d9446'].map(hex);

/** Ground colour at a map point, before relief shading. */
function groundColor(x: number, y: number, h: number, steep: number): RGB {
  const n = fbm(x / 26, y / 26);
  const grain = hash(Math.floor(x * 1.7), Math.floor(y * 1.7));
  // river water
  if (h < RIVER_LEVEL) {
    const c = mix(C.waterEdge, C.water, smooth(0, 5, RIVER_LEVEL - h));
    return mix(c, [190, 205, 200], Math.max(0, fbm(x / 9, y / 3) - 0.72) * 0.6);
  }
  // cliffs: layered red rock
  if (steep > 0.85) return mix(STRATA[Math.abs(Math.floor(h / 9)) % STRATA.length], C.mesaRock, (n - 0.5) * 0.6 + 0.2);
  // North Ridge mesa top: pale rock with darker outcrops
  if (h > MESA_H - 22) {
    const out = smooth(0.6, 0.72, fbm(x / 15 + 3, y / 15));
    return mix(mix(C.mesa, C.mesaRock, out * 0.8), C.soilDark, (n - 0.5) * 0.5 + grain * 0.08);
  }
  // Protected Center plateau: paved plaza with faint slab joints
  if (h > HILL_H - 14) {
    const joint = (x % 36 < 1.1 || y % 36 < 1.1) ? 1 : 0;
    return mix(mix(C.plaza, C.plazaLine, joint * 0.7), C.soil, (n - 0.5) * 0.35 + grain * 0.06);
  }
  // Lowlands: river banks with trees, then a patchwork of fields
  if (y > 712) {
    const d = Math.abs(y - riverY(x));
    if (d < 52) {
      const trees = smooth(0.55, 0.7, fbm(x / 7, y / 7)) * smooth(52, 30, d);
      return mix(mix(C.bank, C.soil, smooth(30, 52, d) * 0.3), C.tree, trees);
    }
    const wx = x + (fbm(x / 140, y / 140) - 0.5) * 40, wy = y + (fbm(y / 140 + 5, x / 140) - 0.5) * 24;
    const fx = Math.floor(wx / 118), fy = Math.floor(wy / 64);
    const r = ih(fx * 31 + 7, fy * 17 + 3);
    const base = FIELDS[Math.floor(r * FIELDS.length)];
    const along = r > 0.5 ? wx : wy;
    const rows = 0.93 + 0.07 * Math.sin(along * 1.3);
    const ex = (wx / 118) - fx, ey = (wy / 64) - fy;
    const edge = Math.min(ex, 1 - ex, ey * 0.55, (1 - ey) * 0.55) < 0.018 ? 1 : 0;
    const c = mix(base, C.hedge, edge * 0.8);
    return [c[0] * rows, c[1] * rows, c[2] * rows];
  }
  // Perimeter and the rest: dry soil with scattered scrub
  const bush = hash(Math.floor(x / 3.2), Math.floor(y / 3.2)) > 0.965 ? 0.75 : 0;
  return mix(mix(C.soil, C.soilDark, smooth(0.35, 0.75, n)), C.bush, bush);
}

/** RGBA pixels of the whole map at `scale` pixels per map unit. */
export function groundPixels(scale: number): { width: number; height: number; data: Uint8ClampedArray } {
  const W = Math.round(WORLD.w * scale), H = Math.round(WORLD.h * scale);
  const data = new Uint8ClampedArray(W * H * 4);
  // heights on a 2-unit grid (plus a border)
  const G = 2, GW = Math.ceil(WORLD.w / G) + 3, GH = Math.ceil(WORLD.h / G) + 3;
  const hts = new Float32Array(GW * GH);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) hts[j * GW + i] = heightAt((i - 1) * G, (j - 1) * G);
  const at = (i: number, j: number) => hts[Math.min(GH - 1, Math.max(0, j)) * GW + Math.min(GW - 1, Math.max(0, i))];
  for (let row = 0; row < H; row++) {
    const y = (row + 0.5) / scale;
    const gj = y / G + 1;
    for (let px = 0; px < W; px++) {
      const x = (px + 0.5) / scale;
      const gi = x / G + 1;
      const i0 = Math.floor(gi), j0 = Math.floor(gj), fx = gi - i0, fy = gj - j0;
      const h = at(i0, j0) * (1 - fx) * (1 - fy) + at(i0 + 1, j0) * fx * (1 - fy) + at(i0, j0 + 1) * (1 - fx) * fy + at(i0 + 1, j0 + 1) * fx * fy;
      const dx = (at(i0 + 1, j0) - at(i0 - 1, j0)) / (2 * G), dy = (at(i0, j0 + 1) - at(i0, j0 - 1)) / (2 * G);
      const nl = Math.sqrt(dx * dx + dy * dy + 1);
      const lit = (-dx * L[0] - dy * L[1] + L[2]) / nl / L[2]; // 1 on flat ground
      const shade = Math.min(1.35, Math.max(0.42, 0.25 + 0.75 * lit));
      const c = groundColor(x, y, h, Math.sqrt(dx * dx + dy * dy));
      const k = shade * (0.96 + ih(px, row) * 0.08), o = (row * W + px) * 4;
      data[o] = c[0] * k; data[o + 1] = c[1] * k; data[o + 2] = c[2] * k; data[o + 3] = 255;
    }
  }
  return { width: W, height: H, data };
}
