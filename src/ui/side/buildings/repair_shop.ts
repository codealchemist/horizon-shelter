// The Repair facility: its stations and its queue.
import { insideAt } from '../../../cover';
import { t } from '../../../i18n';
import { repairQueue, repairStations } from '../../../pickup';
import { Building, GameState, isBuilt } from '../../../state';
import { waitRows } from '../pickup';
import { personStatus } from '../robot';
import { CardParts } from './card';

/** A Repair facility's queue: damaged robots waiting for a station, in order, each with a button to take it out. */
function queueList(s: GameState, b: Building): string {
  const queue = repairQueue(s, b);
  if (!queue.length) return '';
  return `<h4 class="bc-sec">⏱ ${t('pick.queue')} <span class="muted">${queue.length}</span></h4>
    <div class="rlist">${queue.map((p, i) => `<div class="rrow"><button class="rr-select rr-queue" data-act="person:${p.id}" title="${t('ps.select')}">
      <span class="muted">${i + 1}.</span><b class="rr-id">#${p.id}</b>${waitRows(s, p) || `<span class="small">${personStatus(s, p)}</span>`}
    </button><button class="rr-release" data-act="pqueue:${p.id}" title="${t('pick.leave')}" aria-label="${t('pick.leave')}">✕</button></div>`).join('')}</div>`;
}

export const repairShopCard: CardParts = {
  facts(s, b) {
    if (!isBuilt(b)) return [];
    const queued = repairQueue(s, b).length;
    return [[`🔧 ${t('beds')}`, `<b>${insideAt(s, b.uid, 'repair')}/${repairStations(b)}</b>${queued ? ` · ${t('pick.inQueue').replace('{n}', String(queued))}` : ''}`]];
  },
  section: queueList,
};
