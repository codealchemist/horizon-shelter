// The Modular Defense: its dome's reach, and how much the domes here cut together.
import { t } from '../../../i18n';
import { coverageAt, defenseRadius, domesOver } from '../../../people';
import { energy } from '../../../sim';
import { plotOf } from '../../../state';
import { domeRule, r0 } from '../../helpers';
import { CardParts } from './card';

export const defenseCard: CardParts = {
  note: domeRule,
  facts(s, b) {
    const { x, y } = plotOf(b);
    const n = domesOver(s, x, y).length;
    return [
      [`◎ ${t('coverage')}`, String(r0(defenseRadius(b)))],
      [`🛡 ${t('dome.cut')}`, `<b>${Math.round(coverageAt(s, x, y, energy(s).ratio) * 100)}%</b> · ${t(n === 1 ? 'dome.over1' : 'dome.over').replace('{n}', String(n))}`],
    ];
  },
};
