import { DISASTER_DEFS } from '../config';
import { t } from '../i18n';
import { Area, areaKey, AREAS } from '../render';
import { forecast } from '../sim';
import { activeEvents, GameState } from '../state';
import { areaAction, areaShortcut } from './areas';
import { keyAttrs, keyCap } from './helpers';

export type View = 'overview' | 'map';

/** Overview: [Overview][Map]. Map: [🌍] followed by one chip per area (⚠ when it's threatened). */
export function viewbarHtml(s: GameState, view: View, cur: Area | null): string {
  if (view === 'overview') {
    return (['overview', 'map'] as View[]).map((v) =>
      `<button class="${view === v ? 'on' : ''}" data-act="view:${v}">${v === 'overview' ? '🌍' : '🗺'} ${t('view.' + v)}</button>`).join('');
  }
  const fc = forecast(s);
  const risk = new Set([...(fc.revealed && !s.wave.impactEnded ? fc.riskSectors : []), ...activeEvents(s).flatMap((e) => DISASTER_DEFS[e].sectors)]);
  const chips = AREAS.map((a, i) => {
    const on = cur !== null && areaKey(cur) === areaKey(a);
    const label = t(a.sector === 'perimeter' ? `area.perimeter.${a.wing}` : `area.${a.sector}`);
    return `<button class="${on ? 'on' : ''} ${risk.has(a.sector) ? 'risk' : ''}" data-act="${areaAction(a)}"${keyAttrs(areaShortcut(i))}>${risk.has(a.sector) ? '⚠ ' : ''}${label}${keyCap(areaShortcut(i))}</button>`;
  }).join('');
  return `<button data-act="view:overview" title="${t('view.overview')}">🌍</button><span class="sep"></span>${chips}`;
}
