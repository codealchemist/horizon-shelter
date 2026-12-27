// The Truck depot: its trucks and the signals waiting for one.
import { TRUCKS } from '../../../config';
import { t } from '../../../i18n';
import {
  Building,
  GameState,
  isBuilt,
  operational,
  Truck,
  truckCost,
} from '../../../state';
import { isParked, signalsFor, trucksOf } from '../../../trucks';
import { steadyPct } from '../../helpers';
import { CardParts } from './card';

/** A depot's trucks: how many it has, then the next one's progress or why it waits. */
function truckLine(s: GameState, b: Building): string {
  const n = trucksOf(s, b).length;
  const count = `<b>${n}/${TRUCKS.perDepot}</b>`;
  if (b.make >= 0) return `${count} · ${t('truck.next')} ${steadyPct(b.make)}`;
  return n >= TRUCKS.perDepot ? count : `${count} · <span class="warn">${t('truck.needs').replace('{n}', String(truckCost(s)))}</span>`;
}

/** What a truck is doing. */
function truckStatus(s: GameState, tr: Truck): string {
  const doing = tr.pickup === null ? t(isParked(s, tr) ? 'truck.parked' : 'truck.back')
    : t(tr.hauling ? 'truck.haul' : 'truck.pickup').replace('{n}', String(tr.pickup));
  return tr.waiting ? `${doing} · <span class="warn">${t('truck.waiting')}</span>` : doing;
}

/** Each of a depot's trucks and what it is doing. */
function truckList(s: GameState, b: Building): string {
  const rows = trucksOf(s, b).map((tr, i) => `<div class="small"><b>${t('truck.n').replace('{n}', String(i + 1))}</b> · ${truckStatus(s, tr)}</div>`);
  return `${operational(s, 'repair_shop').length ? '' : `<div class="bad small">⚠ ${t('truck.noFacility')}</div>`}
    <h4 class="bc-sec">🚚 ${t('truck.title')}</h4>
    <div class="rlist">${rows.join('') || `<div class="muted small">${t('truck.none')}</div>`}</div>`;
}

export const truckDepotCard: CardParts = {
  facts: (s, b) => (isBuilt(b) ? [
    [`🚚 ${t('truck.title')}`, truckLine(s, b)],
    [`📡 ${t('truck.signals')}`, `<b>${signalsFor(s, b).length}</b>`],
  ] : []),
  section: (s, b) => (isBuilt(b) ? truckList(s, b) : ''),
};
