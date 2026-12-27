// The main menu, saves, info panels, reports and the side panel's tabs. None of these play a sound.
import { InfoKey } from '../modals';
import { Tab } from '../sidePanel';
import { Lang, setLang, t } from '../../i18n';
import { shareReport } from '../../report';
import { deleteSlot, exportGame, loadSlot, saveSlot } from '../../save';
import { goLandscape } from '../screen';
import { Actions, Click } from './types';

const share = ({ s, act, arg }: Click) => {
  const r = s.reports.find((x) => x.id === +arg);
  if (r) shareReport(r, s.reports, act as 'share' | 'download');
};

export const MENU_ACTIONS: Actions = {
  close: ({ ui }) => ui.closeModal(),
  delslot({ ui, arg }) { deleteSlot(arg); ui.renderModal(); },
  download: share,
  drawer: ({ ui, arg }) => ui.drawer(arg === 'close' ? false : !document.getElementById('app')!.classList.contains('drawer-open')),
  exportgame: ({ s }) => exportGame(s),
  forecast: ({ ui }) => ui.toggleForecast(),
  // the climb: the victory screen, once won
  goal({ ui, s }) { if (s.victory) ui.openModal({ kind: 'victory' }); },
  importgame: () => (document.getElementById('game-file') as HTMLInputElement).click(),
  info: ({ ui, arg }) => ui.openModal({ kind: 'info', key: arg as InfoKey }),
  install({ ui }) {
    if (ui.install.kind === 'prompt') void ui.install.prompt();
    else { ui.installSteps = !ui.installSteps; ui.renderModal(); }
  },
  landscape: () => goLandscape(),
  lang({ ui, arg }) { setLang(arg as Lang); ui.redrawAll(); },
  load({ ui, arg }) {
    try {
      const st = loadSlot(arg);
      if (st) ui.loadState(st);
    } catch (err) {
      ui.flash = `${t('loadFailed')}: ${(err as Error).message}`;
      ui.renderModal();
    }
  },
  menu: ({ ui }) => ui.openModal({ kind: 'menu' }),
  mfilter({ ui, arg }) { ui.modalFilter = arg; ui.renderModal(); },
  mtab({ ui, arg }) { ui.modalTab = arg; ui.modalFilter = 'all'; ui.renderModal(); },
  new({ ui, arg }) {
    const bots = (document.getElementById('menu-bots') as HTMLInputElement | null)?.checked ?? true;
    ui.startGame(+arg, bots);
  },
  report: ({ ui, arg }) => ui.openModal({ kind: 'report', id: +arg }),
  resume({ ui }) { if (ui.gameStarted) goLandscape(); ui.closeModal(); },
  save({ ui, s, arg }) {
    ui.flash = saveSlot(arg, s) ? `${t('saved')} (${t('slot')} ${arg})` : t('loadFailed');
    ui.renderModal();
  },
  share,
  tab: ({ ui, arg }) => ui.setTab(arg as Tab),
};
