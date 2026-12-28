// The Main Shelter and the Charging bay: charging plugs and spare batteries.
import { chargePlugs, chargersAt } from '../../../batteries';
import { insideAt } from '../../../cover';
import { t } from '../../../i18n';
import { hrs } from '../../helpers';
import { CardParts, Fact } from './card';

export const batteryCard: CardParts = {
  facts(s, b) {
    const facts: Fact[] = [];
    const plugs = chargePlugs(b);
    if (plugs > 0) {
      const used = insideAt(s, b.uid, 'charge');
      const coming = chargersAt(s, b.uid) - used;
      facts.push([`🔌 ${t('plugs')}`, `<b>${used}/${plugs}</b> ${t('inUse')}${coming > 0 ? ` · ${coming} ${t('incoming')}` : ''}`]);
    }
    if (b.spares > 0 || b.charging.length > 0 || b.type === 'charging_bay') {
      facts.push([`🔋 ${t('spares')}`, `<b>${b.spares}</b>${b.charging.length ? ` · 🔌 ${b.charging.length} ${t('charging')} (${hrs(Math.min(...b.charging) * 30)})` : ''}`]);
    }
    return facts;
  },
};
