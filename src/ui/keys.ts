// Keyboard shortcuts: one row per key in SHORTCUTS. Buttons show their key with `keyAttrs` and `keyCap` (helpers.ts).
import { AREAS } from '../render';
import { sound } from '../sound';
import type { UI } from '../ui';
import { areaShortcut } from './areas';
import { BADGES_KEY } from './side/graphics';

interface Shortcut {
  /** `KeyboardEvent.key`, in upper case. */
  key: string;
  /** Works anywhere: in menus, before a game and while typing. The others need a running game. */
  anytime?: boolean;
  /** When the key does something, besides that. */
  when?(ui: UI): boolean;
  run(ui: UI): void;
}

const SHORTCUTS: Shortcut[] = [
  {
    key: 'ESCAPE',
    anytime: true,
    run(ui) {
      if (ui.menuConfirm) ui.confirmInMenu(null);
      else if (ui.modal) ui.closeModal();
      else if (ui.confirmUid !== null) ui.confirmUid = null;
      else if (ui.gameStarted) ui.openModal({ kind: 'menu' });
    },
  },
  ...AREAS.slice(0, 9).map((area, i): Shortcut => ({
    key: areaShortcut(i)!,
    when: (ui) => !ui.drawerCovers(),
    run(ui) { ui.openArea(area); sound.play('select'); },
  })),
  {
    key: BADGES_KEY,
    when: (ui) => ui.view === 'map', // the badges only show on the map
    run: (ui) => ui.toggleBadges(),
  },
];

/** Fields that take typed text; sliders, colour pickers and checkboxes keep focus after use but don't. */
const isTextField = (el: HTMLElement) => el.isContentEditable || el.tagName === 'TEXTAREA'
  || (el.tagName === 'INPUT' && !['range', 'color', 'checkbox', 'file'].includes((el as HTMLInputElement).type));

/** Runs the shortcut of a pressed key: never while typing or as part of a browser shortcut. */
export function runShortcut(ui: UI, e: KeyboardEvent) {
  const shortcut = SHORTCUTS.find((x) => x.key === e.key?.toUpperCase());
  if (!shortcut) return;
  if (!shortcut.anytime) {
    if (!ui.gameStarted || ui.paused) return;
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTextField(e.target as HTMLElement)) return;
  }
  if (!shortcut.when || shortcut.when(ui)) shortcut.run(ui);
}
