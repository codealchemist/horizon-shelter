// The Robot factory: the robot it is building.
import { t } from '../../../i18n';
import {
  Building,
  GameState,
  isBuilt,
  robotCost,
  totalPlaces,
} from '../../../state';
import { steadyPct } from '../../helpers';
import { CardParts } from './card';

/** The factory's next robot: progress, or why it waits. */
export function factoryLine(s: GameState, b: Building): string {
  if (b.make >= 0) return `${t('factory.building')} ${steadyPct(b.make)}${b.present === 0 ? ` · <span class="warn">${t('noCrew')}</span>` : ''}`;
  if (s.people.length >= totalPlaces(s)) return `<span class="warn">${t('factory.full')}</span>`;
  return `<span class="warn">${t('factory.needs').replace('{n}', String(robotCost(s)))}</span>`;
}

export const robotFactoryCard: CardParts = {
  facts: (s, b) => (isBuilt(b) ? [[`🤖 ${t('factory.production')}`, factoryLine(s, b)]] : []),
};
