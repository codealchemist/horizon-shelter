import { BUILDING_TYPES, BuildingType, SECTORS, SectorId } from './config';
// Graphics settings saved as the game's defaults from the dev build (Graphics → Save as game defaults).
import savedDefaults from './theme.defaults.json';

export type AssetMode = 'vector' | 'emoji' | 'image' | 'upload';

export interface BuildingStyle {
  mode: AssetMode;
  emoji: string;
  url: string;
  dataUrl: string;
  color: string;
  scale: number;
}

export interface Theme {
  buildings: Record<BuildingType, BuildingStyle>;
  sectors: Record<SectorId, string>;
  layers: { grid: boolean; labels: boolean; workers: boolean; coverage: boolean; satellite: boolean };
  fxIntensity: number;
  /** 3D overview settings. */
  /**
   * `tilt`: the Perspective slider, degrees the framed camera looks down (low: narrow lens from far away, high: wide lens up close).
   * `look`: degrees the camera is then turned up (+, more sky) or down (-, more ground) from the same spot.
   * `angle`: degrees the camera is turned around the city (negative: from the left, positive: from the right).
   * Then the camera moves from the framed spot: `zoom` (1 = framed; 2 = halfway to the middle of the
   * city), `side` (world units to the right, + / left, -), `forward` (into the city, + / back, -), `height` (up, + / down, -).
   */
  view: {
    autoOverview: boolean; quality: 'high' | 'low'; tilt: number; angle: number; look: number;
    zoom: number; side: number; forward: number; height: number;
  };
}

const DEFAULT_COLORS: Record<BuildingType, string> = {
  main_shelter: '#f2c14e', extractor: '#d98c4a', generator: '#ffd93d', warehouse: '#9aa5b1',
  engineering: '#4ea8de', defense: '#7bd389', detection: '#c77dff', housing: '#ff8fab', clinic: '#f4f4f4', airport: '#8ecae6', sewer: '#6c8a9a',
};
const DEFAULT_EMOJI: Record<BuildingType, string> = {
  main_shelter: '🏛️', extractor: '⛏️', generator: '⚡', warehouse: '📦',
  engineering: '🛠️', defense: '🛡️', detection: '📡', housing: '🏠', clinic: '🏥', airport: '✈️', sewer: '🚰',
};
const DEFAULT_SECTORS: Record<SectorId, string> = {
  center: '#3a4a5c', lowlands: '#2f5a4a', north_ridge: '#5a5248', perimeter: '#4a3f52',
};

/** The game's defaults: the built-in values with the saved defaults on top. */
export function defaultTheme(): Theme {
  return mergeTheme(builtinTheme(), savedDefaults as Partial<Theme>);
}

/** Built-in values, before the saved defaults. */
function builtinTheme(): Theme {
  const buildings = {} as Record<BuildingType, BuildingStyle>;
  for (const b of BUILDING_TYPES) {
    buildings[b] = { mode: 'vector', emoji: DEFAULT_EMOJI[b], url: '', dataUrl: '', color: DEFAULT_COLORS[b], scale: 1 };
  }
  return { buildings, sectors: { ...DEFAULT_SECTORS }, layers: { grid: true, labels: true, workers: true, coverage: true, satellite: true }, fxIntensity: 1,
    view: { autoOverview: true, quality: matchMedia?.('(max-width: 760px)').matches ? 'low' : 'high', tilt: 16, angle: -9, look: 0, zoom: 1, side: 0, forward: 0, height: 0 } };
}

const KEY = 'hs.theme';

export function loadTheme(): Theme {
  const base = defaultTheme();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return mergeTheme(base, JSON.parse(raw));
  } catch { /* ignore */ }
  return base;
}

export function mergeTheme(base: Theme, data: Partial<Theme>): Theme {
  const out = builtinTheme();
  Object.assign(out, base);
  for (const b of BUILDING_TYPES) out.buildings[b] = { ...base.buildings[b], ...(data.buildings?.[b] ?? {}) };
  for (const s of SECTORS) if (data.sectors?.[s]) out.sectors[s] = data.sectors[s];
  if (data.layers) out.layers = { ...base.layers, ...data.layers };
  if (typeof data.fxIntensity === 'number') out.fxIntensity = data.fxIntensity;
  out.view = { ...base.view, ...(data.view ?? {}) };
  return out;
}

/**
 * What `theme` changes from the built-in values, for saving as the game's defaults. Left out: the quality setting
 * (its default depends on the device) and uploaded images (too large for the repo).
 */
export function defaultsDiff(theme: Theme): Partial<Theme> {
  const diff = (a: unknown, b: unknown): unknown => {
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(a)) {
        const d = diff(v, (b as Record<string, unknown>)[k]);
        if (d !== undefined) out[k] = d;
      }
      return Object.keys(out).length ? out : undefined;
    }
    return a === b ? undefined : a;
  };
  const copy: Theme = JSON.parse(JSON.stringify(theme));
  for (const b of BUILDING_TYPES) copy.buildings[b].dataUrl = '';
  const builtin = builtinTheme();
  copy.view.quality = builtin.view.quality;
  return (diff(copy, builtin) ?? {}) as Partial<Theme>;
}

export function saveTheme(theme: Theme) {
  try { localStorage.setItem(KEY, JSON.stringify(theme)); } catch { /* quota (large uploads) */ }
}

// ── Image cache ─────────────────────────────────────────────────────────────
const images = new Map<string, HTMLImageElement>();

export function imageFor(src: string): HTMLImageElement | null {
  if (!src) return null;
  let img = images.get(src);
  if (!img) {
    img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    images.set(src, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}
