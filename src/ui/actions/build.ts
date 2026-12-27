// Buildings and the city: build, staff, repair, demolish, research, Take cover and Regroup.
import { BuildingType, inRect, SECTOR_RECTS, TechId } from '../../config';
import { assignJob, unassignJob } from '../../people';
import { areaRect } from '../../render';
import {
  build,
  demolish,
  regroup,
  repair,
  setCover,
  startResearch,
} from '../../sim';
import { sound } from '../../sound';
import { plotOf } from '../../state';
import { Actions, playResult, selectedBuilding } from './types';

export const BUILD_ACTIONS: Actions = {
  build({ ui, s, arg }) {
    const sel = ui.renderer.selected;
    playResult(sel && build(s, arg as BuildingType, sel.sector, sel.slot, 0, ui.reinforced), 'build');
  },
  cancelDemolish({ ui }) { ui.confirmUid = null; },
  confirmDemolish(c) {
    const b = selectedBuilding(c);
    playResult(b && c.ui.confirmUid === b.uid && demolish(c.s, b), 'cancel');
    c.ui.confirmUid = null;
  },
  cover({ ui, s }) {
    setCover(s, !s.cover);
    sound.play(s.cover ? 'cover' : 'coverOff');
    ui.refreshInfo();
  },
  demolish(c) {
    const b = selectedBuilding(c);
    if (b && b.type !== 'main_shelter') c.ui.confirmUid = b.uid;
  },
  deselect({ ui }) { ui.confirmUid = null; ui.renderer.selected = null; },
  /** Select a building from a link, moving the map to it if it is on another area. */
  pick({ ui, s, arg }) {
    const b = s.buildings.find((x) => x.uid === arg);
    playResult(b, 'select');
    if (!b) return;
    ui.renderer.selectedPerson = null;
    const pl = plotOf(b);
    if (ui.view === 'map' && ui.renderer.area && !inRect(areaRect(ui.renderer.area), pl.x, pl.y)) {
      const wing = SECTOR_RECTS[b.sector].findIndex((r) => inRect(r, pl.x, pl.y));
      ui.openArea(pl.region ? { sector: b.sector, wing: -1, region: pl.region } : { sector: b.sector, wing: Math.max(0, wing) });
    }
    ui.renderer.selected = { sector: b.sector, slot: b.slotIndex };
  },
  regroup({ ui, s }) { playResult(regroup(s), 'milestone'); ui.refreshInfo(); },
  reinforce({ ui }) { ui.reinforced = !ui.reinforced; },
  repair(c) {
    const b = selectedBuilding(c);
    playResult(b && repair(c.s, b, +c.arg, 'player'), 'repair');
  },
  repairRobot(c) {
    const b = selectedBuilding(c);
    playResult(b && repair(c.s, b, 1, +c.arg), 'repair');
  },
  research: ({ s, arg }) => playResult(startResearch(s, arg as TechId), 'milestone'),
  workers(c) {
    const b = selectedBuilding(c);
    if (c.arg === '+') playResult(b && assignJob(c.s, b, true), 'order');
    else playResult(b && unassignJob(c.s, b), 'cancel');
  },
};
