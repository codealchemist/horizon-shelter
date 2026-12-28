// The Dev tab: sandbox controls, effect previews and the theme's files. None of these play a sound.
import { DisasterId } from '../../config';
import { collapse, skipPhase, startWave, triggerManual } from '../../sim';
import { addPerson, materialCap, snapshot } from '../../state';
import { defaultTheme } from '../../theme';
import { exportTheme, saveDefaults, saveShareImages } from '../themeEdit';
import { Actions } from './types';

export const DEV_ACTIONS: Actions = {
  addenergy({ s }) { s.resources.baseEnergy += 25; },
  addmat({ s }) { s.resources.materials = Math.min(materialCap(s), s.resources.materials + 100); },
  addpop({ s }) { for (let i = 0; i < 3; i++) addPerson(s); },
  bots({ s }) { s.botAllies = !s.botAllies; },
  'cam-reset'({ ui }) {
    const still = { zoom: 1, side: 0, forward: 0, height: 0 };
    Object.assign(ui.theme.view, still);
    ui.themeChanged();
    ui.onCameraMove(still);
  },
  collapse: ({ s }) => collapse(s, true),
  copy: ({ s }) => void navigator.clipboard?.writeText(JSON.stringify(snapshot(s), null, 2)),
  fullstab({ s }) { s.resources.stability = 100; },
  fx({ ui, arg }) {
    ui.renderer.previewFx = arg === 'combo' ? ['earthquake', 'flood'] : arg === 'stop' ? [] : [arg as DisasterId];
    ui.graphicsDirty = true;
  },
  instant({ s }) { s.instantBuild = !s.instantBuild; },
  nextwave: ({ s }) => startWave(s, s.wave.number + 1),
  players({ s, arg }) {
    s.playersCount = +arg;
    s.mode = +arg > 1 ? 'coop' : 'solo';
    s.shelter.minSurvivors = +arg;
  },
  'save-defaults'({ ui }) { if (import.meta.env.DEV) void saveDefaults(ui.theme); },
  'share-images'({ ui }) { if (import.meta.env.DEV) void saveShareImages(ui.capture); },
  skip: ({ s }) => skipPhase(s),
  speed({ s, arg }) { s.speed = +arg; },
  'theme-export': ({ ui }) => exportTheme(ui.theme),
  'theme-import': () => (document.getElementById('theme-file') as HTMLInputElement).click(),
  'theme-reset': ({ ui }) => ui.applyTheme(defaultTheme()),
  trigger({ s, arg }) {
    const combo: DisasterId[] = s.wave.events.length > 1 ? [...s.wave.events] : ['earthquake', 'flood'];
    triggerManual(s, arg === 'combo' ? combo : [arg as DisasterId]);
  },
  warn({ s, arg }) { s.forcedWarning = arg === 'auto' ? null : +arg; },
  wave7: ({ s }) => startWave(s, 7),
};
