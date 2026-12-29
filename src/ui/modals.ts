// The modals: which there are, and the HTML of the open one.
import type { UI } from '../ui';
import { victoryHtml } from './goal';
import { InfoCtx } from './helpers';
import { menuHtml } from './menu';
import { energyHtml } from './panels/energy';
import { materialsHtml } from './panels/materials';
import { populationHtml } from './panels/population';
import { stabilityHtml } from './panels/stability';
import { waveHtml } from './panels/wave';
import { reportHtml } from './report';

export type InfoKey = 'wave' | 'materials' | 'energy' | 'population' | 'stability';
export type Modal = { kind: 'menu' } | { kind: 'info'; key: InfoKey } | { kind: 'report'; id: number } | { kind: 'victory' } | null;

const INFO_PANELS: Record<InfoKey, (c: InfoCtx) => string> = {
  energy: energyHtml,
  materials: materialsHtml,
  population: populationHtml,
  stability: stabilityHtml,
  wave: waveHtml,
};

/** The open modal's HTML. */
export function modalHtml(ui: UI, m: NonNullable<Modal>): string {
  const ctx = (): InfoCtx => ({ s: ui.getState(), tab: ui.modalTab, filter: ui.modalFilter, theme: ui.theme });
  switch (m.kind) {
    case 'menu': return menuHtml({
      bots: ui.menuBots,
      confirm: ui.menuConfirm,
      flash: ui.flash,
      gameStarted: ui.gameStarted,
      install: ui.install.kind,
      installSteps: ui.installSteps,
    });
    case 'info': return INFO_PANELS[m.key](ctx());
    case 'victory': return victoryHtml(ui.getState(), ui.modalTab);
    case 'report': return reportHtml(ctx(), m.id);
  }
}

/** Identifies the open modal and tab, so filter clicks keep the scroll position but a new tab starts at the top. */
export const modalKey = (m: NonNullable<Modal>, tab: string) =>
  `${m.kind}:${m.kind === 'info' ? m.key : m.kind === 'report' ? m.id : ''}:${tab}`;
