// Build tab, damaged robots: the list that need pickup, the helpers to send, and how long each can wait.
import { REPAIR } from '../../config';
import { regionAt } from '../../ground';
import { t } from '../../i18n';
import {
  bootProgress,
  helperOf,
  isCarried,
  needPickup,
  pickupHelpers,
  truckFor,
} from '../../pickup';
import { regionName } from '../../sim';
import { GameState, operational, Person, sectorAt } from '../../state';
import { fmt } from '../helpers';
import { personStatus } from './robot';

/** What happens to a damaged robot nobody repairs, and when: a possible short circuit, then it patches itself up. */
export function waitRows(s: GameState, p: Person): string {
  if (!p.injured || p.inside === 'repair' || bootProgress(p) !== null) return '';
  const chance = t('pick.short').replace('{c}', String(Math.round(REPAIR.shortChance * 100)));
  const risk = p.bleedChecked
    ? `<span>${t('pick.safe')}</span>`
    : `<span class="warn">${chance}<span>${isCarried(s, p) ? '⏸ ' : ''}${fmt(REPAIR.shortSec - p.shortFor)}</span></span>`;
  return `<span class="wait-rows small muted">${risk}
    <span>${t('pick.patch')}<span>${fmt(REPAIR.fieldFixSec - p.injuredFor)}</span></span></span>`;
}

/** The two orders for a damaged robot: send the closest robot, or the closest idle one, with its distance and the job it leaves. */
export function pickupButtons(s: GameState, p: Person): string {
  const works = operational(s, 'repair_shop').length > 0;
  const { closest, idle } = pickupHelpers(s, p);
  const button = (act: string, label: string, h: Person | undefined, none: string) => {
    const job = h?.job ? s.buildings.find((b) => b.uid === h.job) : undefined;
    const info = !h ? t(none) : `#${h.id} · ${Math.round(Math.hypot(h.x - p.x, h.y - p.y))} m · ${job ? t('pick.leaves').replace('{b}', t('b.' + job.type)) : t('pick.idle')}`;
    return `<button data-act="${act}:${p.id}" ${works && h ? '' : 'disabled'}><b>${t(label)}</b><small>${info}</small></button>`;
  };
  return `<div class="pk-acts">${button('psend', 'pick.send', closest, 'pick.noHelper')}${
    closest && closest === idle ? '' : button('psendidle', 'pick.sendIdle', idle, 'pick.noIdle')}</div>`;
}

export const noFacility = (s: GameState) => (operational(s, 'repair_shop').length ? '' : `<div class="bad small">⚠ ${t('pick.noFacility')}</div>`);

/** Damaged robots that need pickup, each with the helpers to send; then the ones a helper or truck was already sent for. */
export function pickupPanel(s: GameState, person: number | null): string {
  const need = needPickup(s);
  const coming = s.people.filter((p) => p.injured && (helperOf(s, p) || truckFor(s, p)));
  const row = (p: Person, acts: string) => {
    const reg = regionAt(p.x, p.y);
    return `<div class="pk-row ${p.id === person ? 'on' : ''}">
      <button class="pk-find" data-act="pfocus:${p.id}" title="${t('pick.find')}"><b>#${p.id}</b><span>${reg ? regionName(reg) : t('s.' + sectorAt(p.x, p.y))}</span><span>◎</span></button>
      ${waitRows(s, p)}${acts}</div>`;
  };
  return `<div class="row between"><b>✚ ${t('pick.title')} (${need.length})</b><button class="x" data-act="pickclose">✕</button></div>
    ${noFacility(s)}
    ${need.length ? '' : `<p class="muted">${t('pick.none')}</p>`}
    <div class="pk-list">${need.map((p) => row(p, pickupButtons(s, p))).join('')}</div>
    ${coming.length ? `<h4>${t('pick.coming')}</h4><div class="pk-list">${coming.map((p) => row(p, `<div class="small">${personStatus(s, p)}</div>`)).join('')}</div>` : ''}`;
}
