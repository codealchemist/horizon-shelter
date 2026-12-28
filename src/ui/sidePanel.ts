// The side panel: its tabs, and drawing the open one. The tabs' HTML is in `src/ui/side/`.
import { t } from '../i18n';
import { iconize } from '../icons';
import { buildingAtPlot, GameState, snapshot } from '../state';
import type { UI } from '../ui';
import { buildPanel } from './side/build';
import { devLive, devPanel } from './side/dev';
import { graphicsPanel } from './side/graphics';
import { pickupPanel } from './side/pickup';
import { logPanel, reportsPanel } from './side/reports';
import { researchPanel } from './side/research';

export type Tab = 'build' | 'research' | 'reports' | 'log' | 'graphics' | 'dev';
/** The Dev tab exists only in the dev build (`npm run dev`). */
const TABS: Tab[] = import.meta.env.DEV ? ['build', 'research', 'reports', 'log', 'graphics', 'dev'] : ['build', 'research', 'reports', 'log', 'graphics'];

export const tabsHtml = (open: Tab) => TABS
  .map((tb) => `<button class="tab ${tb === open ? 'on' : ''}" data-act="tab:${tb}">${t('tab.' + tb)}</button>`).join('');

/** Draws the open tab. */
export function renderSidePanel(ui: UI, s: GameState) {
  if (ui.tab === 'graphics') renderGraphics(ui);
  else if (ui.tab === 'dev' && import.meta.env.DEV) renderDev(ui, s);
  else renderPanel(ui, s);
}

/** The Graphics tab is redrawn only when a setting changes, so sliders aren't rebuilt mid-drag. */
function renderGraphics(ui: UI) {
  if (!ui.graphicsDirty) return;
  ui.graphicsDirty = false; ui.last.panel = '';
  // Redrawing replaces the switches: keep keyboard focus on the one just used.
  const act = ui.els.panel.querySelector<HTMLElement>('[data-act]:focus')?.dataset.act;
  ui.set('panel', graphicsPanel(ui.theme));
  if (act) ui.els.panel.querySelector<HTMLElement>(`[data-act="${act}"]`)?.focus();
}

function renderDev(ui: UI, s: GameState) {
  if (ui.graphicsDirty) { ui.graphicsDirty = false; ui.last.panel = ''; ui.last['dev-live'] = ''; ui.set('panel', devPanel(ui.theme, ui.renderer.previewFx)); }
  const live = devLive(s);
  const box = document.getElementById('dev-live');
  if (box && ui.last['dev-live'] !== live) { ui.last['dev-live'] = live; box.innerHTML = iconize(live); }
  const pre = document.getElementById('snapshot');
  if (pre) pre.textContent = JSON.stringify(snapshot(s), null, 2);
}

/** The Build, Research, Reports and Log tabs. */
function renderPanel(ui: UI, s: GameState) {
  const sel = ui.renderer.selected;
  if (ui.confirmUid !== null && (!sel || ui.renderer.selectedPerson !== null ||
      buildingAtPlot(s, sel.sector, sel.slot)?.uid !== ui.confirmUid)) ui.confirmUid = null;
  const panel = ui.els.panel;
  const buttonTop = ui.confirmUid === null ? undefined : panel.querySelector('[data-act="demolish"]')?.getBoundingClientRect().top;
  const html = ui.tab === 'build' && ui.pickups ? pickupPanel(s, ui.renderer.selectedPerson)
    : ui.tab === 'build' ? buildPanel(s, sel, ui.theme, ui.renderer.selectedPerson, { reinforced: ui.reinforced, offer: ui.offer }, ui.confirmUid)
    : ui.tab === 'research' ? researchPanel(s)
    : ui.tab === 'reports' ? reportsPanel(s)
    : logPanel(s);
  ui.set('panel', html);
  // Keep Cancel under the opening tap as the warning expands above it.
  if (buttonTop !== undefined) {
    const cancel = panel.querySelector('[data-act="cancelDemolish"]');
    if (cancel) {
      panel.scrollTop += cancel.getBoundingClientRect().top - buttonTop;
      cancel.scrollIntoView({ block: 'nearest' });
    }
  }
}
