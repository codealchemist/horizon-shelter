// The Drone landing area: crates and the next cargo drone.
import { DRONES } from '../../../config';
import { t } from '../../../i18n';
import { droneMaterials, neededCargo, nextDroneIn } from '../../../people';
import { GameState, isBuilt, padOf } from '../../../state';
import { hrs } from '../../helpers';
import { CardParts } from './card';

/** "Next drone in 3.2 h · brings materials" and friends. */
export function droneLine(s: GameState): string {
  const pad = padOf(s);
  if (!pad) return t('info.noAirport');
  const count = `${t('cargo.crates')}: ${pad.cargo.length}/${DRONES.maxCrates}`;
  if (pad.cargo.length >= DRONES.maxCrates) return `<b>${count}</b> · <span class="warn">${t('cargo.padFull')}</span>`;
  const next = nextDroneIn(s);
  if (next === null) return t('info.noAirport');
  const cargo = neededCargo(s);
  const what = cargo === 'materials' ? `🧱 +${droneMaterials(s)}` : t('cargo.' + cargo);
  return `<b>${count}</b> · ${t('info.nextArrival')} ${next > 0 ? hrs(next) : t('info.flightHolding')} · ${t('cargo.brings')} ${what}`;
}

export const dronePadCard: CardParts = {
  facts: (s, b) => (isBuilt(b) ? [[`✈ ${t('cargo.deliveries')}`, droneLine(s)]] : []),
};
