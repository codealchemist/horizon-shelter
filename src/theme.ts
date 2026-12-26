import { BUILDING_TYPES, BuildingType } from './config';
// Graphics settings saved as the game's defaults from the dev build (Graphics → Save as game defaults).
import savedDefaults from './theme.defaults.json';

/** A building type's colour in the panels (dots, charts). */
export interface BuildingStyle { color: string }

export interface Theme {
  buildings: Record<BuildingType, BuildingStyle>;
  /**
   * What the map shows. `workers`: people and drones; the rest are the information canvas's layers.
   * `badges`: the counts at a building's bottom edge (its red warnings always show).
   */
  layers: { grid: boolean; labels: boolean; workers: boolean; coverage: boolean; badges: boolean };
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
  engineering: '#4ea8de', defense: '#7bd389', detection: '#c77dff', charging_bay: '#ff8fab', repair_shop: '#f4f4f4', drone_pad: '#8ecae6', sewer: '#6c8a9a', robot_factory: '#e0a458', truck_depot: '#f28482',
};

/** The game's defaults: the built-in values with the saved defaults on top. */
export function defaultTheme(): Theme {
  return mergeTheme(builtinTheme(), savedDefaults as Partial<Theme>);
}

/** Built-in values, before the saved defaults. */
function builtinTheme(): Theme {
  const buildings = {} as Record<BuildingType, BuildingStyle>;
  for (const b of BUILDING_TYPES) {
    buildings[b] = { color: DEFAULT_COLORS[b] };
  }
  return { buildings, layers: { grid: true, labels: true, workers: true, coverage: true, badges: true }, fxIntensity: 1,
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
  // only known settings: saved themes may still hold ones that were removed (sector colours, building images)
  for (const b of BUILDING_TYPES) out.buildings[b] = { color: data.buildings?.[b]?.color ?? base.buildings[b].color };
  for (const k of Object.keys(out.layers) as (keyof Theme['layers'])[]) out.layers[k] = data.layers?.[k] ?? base.layers[k];
  if (typeof data.fxIntensity === 'number') out.fxIntensity = data.fxIntensity;
  out.view = { ...base.view, ...(data.view ?? {}) };
  return out;
}

/**
 * What `theme` changes from the built-in values, for saving as the game's defaults. Left out: the quality setting
 * (its default depends on the device).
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
  const builtin = builtinTheme();
  copy.view.quality = builtin.view.quality;
  return (diff(copy, builtin) ?? {}) as Partial<Theme>;
}

export function saveTheme(theme: Theme) {
  try { localStorage.setItem(KEY, JSON.stringify(theme)); } catch { /* quota (large uploads) */ }
}
