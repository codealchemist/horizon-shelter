// Editing the theme: the sliders and colours of the Graphics and Dev tabs, and its files.
import { BuildingType } from '../config';
import { t } from '../i18n';
import { defaultsDiff, mergeTheme, saveTheme, Theme } from '../theme';
import type { UI } from '../ui';
import { camLabel } from './side/dev';

/** The number shown beside a slider. */
function showValue(id: string, text: string) {
  const out = document.getElementById(id);
  if (out) out.textContent = text;
}

/** One input per `data-theme` kind; `rest` is what follows the kind (`cam.zoom`, `b.extractor.color`). */
const INPUTS: Record<string, (ui: UI, el: HTMLInputElement, rest: string[]) => void> = {
  angle(ui, el) {
    ui.theme.view.angle = +el.value;
    ui.onAngle(ui.theme.view.angle);
    showValue('angle-val', `${el.value}°`);
  },
  b(ui, el, [type, prop]) {
    if (prop === 'color') ui.theme.buildings[type as BuildingType].color = el.value;
  },
  cam(ui, el, [k]) {
    const v = ui.theme.view, move = k as 'zoom' | 'side' | 'forward' | 'height';
    v[move] = +el.value;
    ui.onCameraMove({ zoom: v.zoom, side: v.side, forward: v.forward, height: v.height });
    showValue(`cam-${k}-val`, camLabel(k, v[move]));
  },
  fx(ui, el) { ui.theme.fxIntensity = +el.value; },
  look(ui, el) {
    ui.theme.view.look = +el.value;
    ui.onLook(ui.theme.view.look);
    showValue('look-val', `${+el.value > 0 ? '+' : ''}${el.value}°`);
  },
  tilt(ui, el) {
    ui.theme.view.tilt = +el.value;
    ui.onTilt(ui.theme.view.tilt);
    showValue('tilt-val', `${el.value}°`);
  },
};

/** `committed`: the input was let go of (`change`), not still moving. */
export function onThemeInput(ui: UI, el: HTMLInputElement, committed: boolean) {
  const key = el.dataset.theme;
  if (!key) return;
  const [kind, ...rest] = key.split('.');
  if (kind === 'import') {
    if (committed && el.files?.[0]) {
      el.files[0].text().then((txt) => {
        try { ui.applyTheme(mergeTheme(ui.theme, JSON.parse(txt))); } catch { alert('Invalid theme JSON'); }
      });
    }
  } else INPUTS[kind]?.(ui, el, rest);
  saveTheme(ui.theme);
  ui.requestRedraw?.();
}

export function exportTheme(theme: Theme) {
  const blob = new Blob([JSON.stringify(theme, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'horizon-shelter-theme.json';
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Dev build only: draw the link preview and the install screenshot from the overview. */
export async function saveShareImages(capture: UI['capture']) {
  if (!import.meta.env.DEV) return;
  const msg = (text: string) => { const el = document.getElementById('share-images-msg'); if (el) el.textContent = text; };
  if (!capture) { msg(t('dev.saveFailed')); return; }
  msg('…');
  try {
    const poster = await import('../poster');
    const files = await poster.saveShareImages(capture);
    msg(`${t('dev.shareSaved')}: ${files.join(', ')}`);
  } catch (err) {
    msg(`${t('dev.saveFailed')}: ${String(err)}`);
  }
}

/** Dev build only: write the current Graphics settings to src/theme.defaults.json as the game's defaults. */
export async function saveDefaults(theme: Theme) {
  if (!import.meta.env.DEV) return;
  const msg = (text: string) => { const el = document.getElementById('save-defaults-msg'); if (el) el.textContent = text; };
  msg('…');
  try {
    const res = await fetch('/__dev/theme-defaults', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(defaultsDiff(theme)) });
    // An older dev server, started before the save endpoint existed, answers 404 with no body.
    if (res.status === 404) { msg(t('dev.restartServer')); return; }
    const out = await res.json();
    msg(out.ok ? t('dev.saved') : `${t('dev.saveFailed')}: ${out.error}`);
  } catch (err) {
    msg(`${t('dev.saveFailed')}: ${String(err)}`);
  }
}
