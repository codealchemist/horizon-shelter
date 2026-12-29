// The main menu, saves, info panels, reports and the side panel's tabs. None of these play a sound.
import { Lang, setLang, t } from '../../i18n';
import { shareReport } from '../../report';
import {
  deleteSlot,
  exportGame,
  loadSlot,
  saveSlot,
  slotInfo,
} from '../../save';
import { MenuConfirm } from '../menu';
import { InfoKey } from '../modals';
import { goLandscape } from '../screen';
import { Tab } from '../sidePanel';
import { Actions, Click } from './types';

const share = ({ s, act, arg }: Click) => {
  const r = s.reports.find((x) => x.id === +arg);
  if (r) shareReport(r, s.reports, act as 'share' | 'download');
};

/** The menu actions that can replace or erase a game: what each does once nothing is lost or the player agreed. */
const REPLACING: Record<MenuConfirm['act'], (c: Click) => void> = {
  delslot({ ui, arg }) { deleteSlot(arg); ui.renderModal(); },
  importgame: () => (document.getElementById('game-file') as HTMLInputElement).click(),
  load({ ui, arg }) {
    try {
      const st = loadSlot(arg);
      if (st) ui.loadState(st);
    } catch (err) {
      ui.flash = `${t('loadFailed')}: ${(err as Error).message}`;
      ui.renderModal();
    }
  },
  new: ({ ui, arg }) => ui.startGame(+arg, ui.menuBots),
  save({ ui, s, arg }) {
    ui.flash = saveSlot(arg, s) ? `${t('saved')} (${t('slot')} ${arg})` : t('loadFailed');
    ui.renderModal();
  },
};

/** Runs such an action, closing any open confirmation first (the file picker needs the menu's final file input). */
function replace(c: Click, act: MenuConfirm['act'], arg: string) {
  if (c.ui.menuConfirm) c.ui.confirmInMenu(null);
  REPLACING[act]({ ...c, act, arg });
}

/** Asks first when a game would be lost: the one in the slot, or else the one in progress. */
const askFirst = (c: Click) => {
  const { ui, arg, data } = c;
  const act = c.act as MenuConfirm['act'];
  const loses = act === 'save' || act === 'delslot' ? slotInfo(arg) !== null : ui.gameStarted;
  if (loses) ui.confirmInMenu({ act, arg, data });
  else replace(c, act, arg);
};

export const MENU_ACTIONS: Actions = {
  cancelmenu: ({ ui }) => ui.confirmInMenu(null),
  close: ({ ui }) => ui.closeModal(),
  confirmmenu(c) {
    const ask = c.ui.menuConfirm;
    if (ask) replace(c, ask.act, ask.arg);
  },
  delslot: askFirst,
  download: share,
  drawer: ({ ui, arg }) => ui.drawer(arg === 'close' ? false : !document.getElementById('app')!.classList.contains('drawer-open')),
  exportgame: ({ s }) => exportGame(s),
  forecast: ({ ui }) => ui.toggleForecast(),
  // the climb: the victory screen, once won
  goal({ ui, s }) { if (s.victory) ui.openModal({ kind: 'victory' }); },
  importgame: askFirst,
  info: ({ ui, arg }) => ui.openModal({ kind: 'info', key: arg as InfoKey }),
  install({ ui }) {
    if (ui.install.kind === 'prompt') void ui.install.prompt();
    else { ui.installSteps = !ui.installSteps; ui.renderModal(); }
  },
  landscape: () => goLandscape(),
  lang({ ui, arg }) { setLang(arg as Lang); ui.redrawAll(); },
  load: askFirst,
  menu: ({ ui }) => ui.openModal({ kind: 'menu' }),
  mfilter({ ui, arg }) { ui.modalFilter = arg; ui.renderModal(); },
  mtab({ ui, arg }) { ui.modalTab = arg; ui.modalFilter = 'all'; ui.renderModal(); },
  new: askFirst,
  report: ({ ui, arg }) => ui.openModal({ kind: 'report', id: +arg }),
  resume({ ui }) { if (ui.gameStarted) goLandscape(); ui.closeModal(); },
  save: askFirst,
  share,
  tab: ({ ui, arg }) => ui.setTab(arg as Tab),
};
