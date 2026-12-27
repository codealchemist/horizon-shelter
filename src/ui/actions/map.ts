// Moving around: the overview, the map's areas, and new land.
import { areaAction } from '../areas';
import { AREAS } from '../../render';
import { claimLand } from '../../sim';
import { sound } from '../../sound';
import { Actions, playResult } from './types';

export const MAP_ACTIONS: Actions = {
  area({ ui, data }) {
    const area = AREAS.find((a) => data === areaAction(a));
    if (area) ui.openArea(area);
    playResult(area, 'select');
  },
  claim({ ui, s, arg }) {
    const claimed = claimLand(s, arg);
    playResult(claimed, 'milestone');
    if (!claimed) return;
    ui.offer = null;
    const reg = s.regions.find((r) => r.id === arg);
    if (reg) ui.openArea({ sector: reg.climate, wing: -1, region: reg.id });
  },
  home: ({ ui }) => ui.onHome(),
  land: ({ ui, s, arg }) => ui.openOffer(arg || s.frontier[0]?.id || ''),
  // offered land is not drawn: show where it is on the overview's minimap, where its box glows
  landlook({ ui, s, arg }) {
    if (!s.frontier.some((r) => r.id === arg)) return;
    ui.offer = arg;
    ui.setView('overview');
    ui.drawer(false);
    sound.play('select');
  },
  view({ ui, arg }) {
    if (arg === 'map') ui.openArea(ui.renderer.area ?? { sector: 'center', wing: 0 });
    else ui.setView('overview');
  },
  zoom({ ui, arg }) { if (arg === 'fit') ui.renderer.fit(); else ui.renderer.zoomBy(arg === 'in' ? 1.25 : 0.8); },
};
