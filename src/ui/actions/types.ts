// What a click handler gets. The handlers live in one file per area; `index.ts` merges them into one lookup.
import { sound, SoundName } from '../../sound';
import { Building, buildingAtPlot, GameState } from '../../state';
import type { UI } from '../../ui';

export interface Click {
  ui: UI;
  s: GameState;
  /** The action's name and what follows it: `data-act="act:arg"`. */
  act: string;
  arg: string;
  /** The whole `data-act` value. */
  data: string;
}

/** Handlers by action name, in alphabetical order. */
export type Actions = Record<string, (c: Click) => void>;

/** The sound of an action's result: its own if the game took it, "not possible" if not. */
export const playResult = (taken: unknown, name: SoundName) => sound.play(taken ? name : 'rejected');

/** The building on the selected plot, if any. */
export function selectedBuilding({ ui, s }: Click): Building | undefined {
  const sel = ui.renderer.selected;
  return sel ? buildingAtPlot(s, sel.sector, sel.slot) : undefined;
}
