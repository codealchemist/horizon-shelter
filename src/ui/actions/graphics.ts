// The Graphics tab's switches.
import { sound } from '../../sound';
import { Actions } from './types';

export const GRAPHICS_ACTIONS: Actions = {
  autooverview({ ui }) {
    ui.theme.view.autoOverview = !ui.theme.view.autoOverview;
    ui.themeChanged();
  },
  badges: ({ ui }) => ui.toggleBadges(),
  quality({ ui }) {
    const view = ui.theme.view;
    view.quality = view.quality === 'high' ? 'low' : 'high';
    ui.themeChanged();
    ui.onQuality(view.quality);
  },
  sound({ ui }) { sound.setOn(!sound.on); ui.graphicsDirty = true; },
};
