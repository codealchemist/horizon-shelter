// The Graphics tab: player settings only.
import { t } from '../../i18n';
import { sound } from '../../sound';
import { Theme } from '../../theme';
import { keyAttrs, keyCap } from '../helpers';

/** The key that switches the building badges in the map view (`src/ui/keys.ts`); the Graphics row shows it. */
export const BADGES_KEY = 'B';

/** Graphics settings for players: overview quality, building badges, effect strength. */
export function graphicsPanel(th: Theme): string {
  const toggle = (act: string, label: string, on: boolean, key?: string) =>
    `<button class="switch" role="switch" aria-checked="${on}" data-act="${act}"${keyAttrs(key)}>`
    + `<span>${label}${keyCap(key)}</span><i></i></button>`;
  return `
    <h4>${t('view.section')}</h4>
    ${toggle('quality', t('view.highQuality'), th.view.quality === 'high')}
    ${toggle('autooverview', t('view.auto'), th.view.autoOverview)}
    <h4>${t('layers')}</h4>
    ${toggle('badges', t('buildingBadges'), th.layers.badges, BADGES_KEY)}
    <label class="row between">${t('fxIntensity')} <input type="range" min="0" max="2" step="0.1" value="${th.fxIntensity}" data-theme="fx"></label>
    <h4>${t('sound.section')}</h4>
    ${toggle('sound', t('sound.on'), sound.on)}
    <label class="row between">${t('sound.volume')} <input type="range" min="0" max="100" step="5" value="${Math.round(sound.volume * 100)}" data-sound="volume" ${sound.on ? '' : 'disabled'}></label>`;
}
