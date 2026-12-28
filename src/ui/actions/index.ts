// Clicks: a button carries `data-act="act:arg"` and its handler is in its area's file, under the action's name.
import type { UI } from '../../ui';
import { BUILD_ACTIONS } from './build';
import { DEV_ACTIONS } from './dev';
import { GRAPHICS_ACTIONS } from './graphics';
import { MAP_ACTIONS } from './map';
import { MENU_ACTIONS } from './menu';
import { ROBOT_ACTIONS } from './robot';
import { Actions } from './types';

export const ACTION_AREAS: Record<string, Actions> = {
  build: BUILD_ACTIONS,
  dev: DEV_ACTIONS,
  graphics: GRAPHICS_ACTIONS,
  map: MAP_ACTIONS,
  menu: MENU_ACTIONS,
  robot: ROBOT_ACTIONS,
};
const ACTIONS = new Map(Object.values(ACTION_AREAS).flatMap((area) => Object.entries(area)));

/** Runs a button's action. Each plays one sound, for its result; menus, tabs, zoom and the Dev tab play none. */
export function runAction(ui: UI, data: string) {
  const [act, arg] = data.split(':');
  ACTIONS.get(act)?.({ ui, s: ui.getState(), act, arg, data });
}

/** Actions whose buttons are switched off while they can't be done: tapping one then says so with a sound. */
const REJECTABLE = new Set([
  'build',
  'claim',
  'pcancel',
  'psend',
  'psendidle',
  'pservice',
  'pspare',
  'regroup',
  'repair',
  'repairRobot',
  'research',
  'serviceworn',
  'workers',
]);
/** The switched-off button of such an action under a pointer, if any. */
export function disabledAction(target: EventTarget | null): HTMLElement | null {
  const el = (target as HTMLElement | null)?.closest?.<HTMLElement>('[data-act]');
  return el && (el as HTMLButtonElement).disabled && REJECTABLE.has(el.dataset.act!.split(':')[0]) ? el : null;
}
