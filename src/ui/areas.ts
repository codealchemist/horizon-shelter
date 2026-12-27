// The map's areas as the UI names them: the button and key that open each, and the area at a point.
import { Area, areaRect, AREAS } from '../render';
import { GameState } from '../state';

/** The `data-act` that opens an area on the map. */
export const areaAction = (a: Area) => `area:${a.sector}.${a.wing}`;

/** The number key that opens the area at this position in the bottom bar; only the first nine have one. */
export const areaShortcut = (i: number) => (i < 9 ? String(i + 1) : undefined);

/** The map area a point is in, or the nearest one. */
export function areaAt(s: GameState, x: number, y: number): Area {
  const areas: Area[] = [...AREAS, ...s.regions.map((r) => ({ sector: r.climate, wing: -1, region: r.id }))];
  const off = (a: Area) => {
    const r = areaRect(a);
    return Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));
  };
  return areas.reduce((best, a) => (off(a) < off(best) ? a : best));
}
