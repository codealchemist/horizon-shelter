// The Dev tab (dev build only).
import { BUILDING_TYPES, DisasterId, DISASTERS } from '../../config';
import { t } from '../../i18n';
import { GameState } from '../../state';
import { Theme } from '../../theme';

/** The Dev tab's live part (redrawn every frame): game speed, waves, disasters, players and cheats. */
export function devLive(s: GameState): string {
  const chip = (act: string, label: string, on = false) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}">${label}</button>`;
  return `
    <h4>${t('speed')}</h4>
    <div class="row wrap">${[0, 1, 2, 5, 10].map((v) => chip(`speed:${v}`, v === 0 ? '⏸ 0x' : `${v}x`, s.speed === v)).join('')}</div>
    <div class="row wrap">${chip('skip', t('skipPhase'))}${chip('nextwave', t('nextWave'))}${chip('wave7', t('jumpWave7'))}</div>
    <h4>${t('trigger')}</h4>
    <div class="row wrap">${DISASTERS.map((d) => chip(`trigger:${d}`, t('d.' + d))).join('')}${chip('trigger:combo', t('combined'))}</div>
    <h4>${t('forceWarning')}</h4>
    <div class="row wrap">${chip('warn:auto', t('auto'), s.forcedWarning === null)}${[0, 1, 2, 3].map((l) => chip(`warn:${l}`, String(l), s.forcedWarning === l)).join('')}</div>
    <h4>${t('playersLive')}</h4>
    <div class="row wrap">${[1, 2, 3, 4].map((n) => chip(`players:${n}`, String(n), s.playersCount === n)).join('')}${chip('bots', t('botAllies'), s.botAllies)}</div>
    <h4>${t('add')}</h4>
    <div class="row wrap">${chip('addmat', '+100 🧱')}${chip('addenergy', '+25 ⚡')}${chip('addpop', '+3 👷')}${chip('fullstab', t('fullStability'))}</div>
    <div class="row wrap">${chip('instant', t('instantBuild'), s.instantBuild)}${chip('collapse', t('forceCollapse'))}</div>`;
}

/** Overview camera moves, in the Dev tab: [setting, min, max, step]. World units; the city is 1500 × 1050. */
export const CAM_SLIDERS: ['zoom' | 'side' | 'forward' | 'height', number, number, number][] = [
  ['zoom', 1, 4, 0.05], ['side', -1200, 1200, 10], ['forward', -1500, 1500, 10], ['height', -400, 1200, 10],
];

export const camLabel = (k: string, v: number) => k === 'zoom' ? `${v.toFixed(2)}×` : `${v > 0 ? '+' : ''}${v}`;

/**
 * The Dev tab (dev build only). Drawn when settings change, like Graphics, so sliders aren't rebuilt mid-drag;
 * `#dev-live` (devLive) and `#snapshot` are refreshed every frame by UI.
 */
export function devPanel(th: Theme, prev: DisasterId[]): string {
  const chip = (act: string, label: string, on = false) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}">${label}</button>`;
  return `
    <div class="row wrap">${chip('save-defaults', '💾 ' + t('dev.saveDefaults'))} <span id="save-defaults-msg" class="small muted"></span></div>
    <div class="small muted">${t('dev.saveDefaultsHint')}</div>
    <div class="row wrap">${chip('share-images', '🖼 ' + t('dev.shareImages'))} <span id="share-images-msg" class="small muted"></span></div>
    <div class="small muted">${t('dev.shareImagesHint')}</div>
    <div id="dev-live"></div>
    <h4>${t('dev.camera')}</h4>
    <label class="row">${t('view.perspective')} <input type="range" min="8" max="30" step="1" value="${th.view.tilt}" data-theme="tilt"> <b id="tilt-val">${th.view.tilt}°</b></label>
    <div class="small muted">${t('view.perspectiveHint')}</div>
    <label class="row">${t('view.look')} <input type="range" min="-20" max="20" step="1" value="${th.view.look}" data-theme="look"> <b id="look-val">${th.view.look > 0 ? '+' : ''}${th.view.look}°</b></label>
    <div class="small muted">${t('view.lookHint')}</div>
    <label class="row">${t('view.angle')} <input type="range" min="-45" max="45" step="1" value="${th.view.angle}" data-theme="angle"> <b id="angle-val">${th.view.angle}°</b></label>
    <div class="small muted">${t('view.angleHint')}</div>
    ${CAM_SLIDERS.map(([k, min, max, step]) => `<label class="row">${t('view.cam.' + k)} <input type="range" min="${min}" max="${max}" step="${step}" value="${th.view[k]}" data-theme="cam.${k}"> <b id="cam-${k}-val">${camLabel(k, th.view[k])}</b></label>`).join('')}
    <div class="row wrap"><span class="small muted">${t('view.camHint')}</span> ${chip('cam-reset', '↺ ' + t('view.camReset'))}</div>
    <h4>${t('previewFx')}</h4>
    <div class="row wrap">${DISASTERS.map((d) => chip(`fx:${d}`, t('d.' + d), prev.length === 1 && prev[0] === d)).join('')}
      ${chip('fx:combo', t('combined'), prev.length > 1)}${prev.length ? chip('fx:stop', '■ ' + t('stopPreview')) : ''}</div>
    <h4>${t('buildingColors')}</h4>
    <div class="small muted">${t('buildingColorsHint')}</div>
    <div class="row wrap">${BUILDING_TYPES.map((b) => `<label>${t('b.' + b)} <input type="color" value="${th.buildings[b].color}" data-theme="b.${b}.color"></label>`).join('')}</div>
    <div class="row wrap" style="margin-top:12px">
      ${chip('theme-export', '⬇ ' + t('exportTheme'))}${chip('theme-import', '⬆ ' + t('importTheme'))}${chip('theme-reset', t('resetTheme'))}
      <input type="file" id="theme-file" accept="application/json" data-theme="import" hidden>
    </div>
    <h4>${t('snapshot')} ${chip('copy', t('copy'))}</h4>
    <pre id="snapshot"></pre>`;
}
