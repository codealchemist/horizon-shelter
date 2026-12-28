// Build tab, the robots tied to a building and the orders for its crew; the city's take-cover counts.
import { canSetUntilFlat } from '../../batteries';
import { cancelAction } from '../../cancel';
import { WEAR } from '../../config';
import { canShelterHere, restartPaused, shelterCounts } from '../../cover';
import { repairCandidates, workerCap } from '../../crews';
import { t } from '../../i18n';
import { signalLeft } from '../../orders';
import { repairCost, underStrike } from '../../sim';
import { Building, GameState, isBuilt } from '../../state';
import { energyBar, pStatus, STATUS_COLOR, STATUS_ICON } from '../helpers';
import { personStatus } from './robot';

/** Take-cover counts, then why robots are still out (only the reasons that apply, to keep the line short). */
export function coverSummary(s: GameState): string {
  const shelter = shelterCounts(s);
  const reasons = ([
    ['cover.notThreatened', shelter.notThreatened],
    ['cover.emergencyRepair', shelter.emergencyCrews],
    ['cover.damaged', shelter.damaged],
    ['cover.noSignal', shelter.noSignal],
    ['cover.selectedRepair', shelter.selectedCrews],
    ['cover.noShelter', shelter.noRoom],
  ] as const).filter(([, n]) => n > 0).map(([key, n]) => `${t(key)}: ${n}`);
  const summary = t('cover.summary')
    .replace('{sheltered}', String(shelter.sheltered))
    .replace('{incoming}', String(shelter.incoming))
    .replace('{out}', String(shelter.out));
  return reasons.length ? `${summary} (${reasons.join('; ')})` : summary;
}

/**
 * Every robot tied to this building (its crew, robots inside: taking cover, under repair, charging, and robots
 * waiting at a charging station), each a row to tap and select; then orders for the crew and waiting robots.
 */
export function crewList(s: GameState, b: Building): string {
  const here = s.people.filter((p) => p.job === b.uid || p.at === b.uid || (p.dest.uid === b.uid && p.dest.kind !== 'queue') || p.parked === b.uid);
  if (!here.length) return '';
  const options = isBuilt(b) && b.hp < b.maxHp ? repairCandidates(s, b, true) : null;
  const full = b.repairing ? b.workers >= workerCap(b) : s.resources.materials < repairCost(b, underStrike(s, b));
  const rows = here.sort((a, c) => Number(c.job === b.uid) - Number(a.job === b.uid) || a.id - c.id).map((p) => {
    const st = pStatus(p);
    const badges = [
      signalLeft(s, p) > 0 ? `<span class="bad" title="${t('cover.noSignal')}">📵</span>` : '',
      p.job === b.uid ? `<span title="${t('ps.job')}">⛏</span>` : '',
      p.wear >= WEAR.safeH ? `<span class="warn" title="${t('ps.worn')}">⚙</span>` : '',
      p.untilFlat ? `<span class="warn" title="${t('ps.untilFlatOn')}">⚡</span>` : '',
      p.service ? `<span title="${t('ps.serviceOrdered')}">🔧</span>` : '',
    ].join('');
    const { kind, disabled } = cancelAction(p);
    const canCancel = kind && (kind !== 'job' || p.job === b.uid);
    const label = p.restartIn !== undefined
      ? t(restartPaused(s, p) ? 'ps.restartPaused' : 'ps.restartPending')
      : kind ? t('ps.cancel.' + kind) : '';
    return `<div class="rrow"><button class="rr-select" data-act="person:${p.id}" title="${t('ps.select')}">
      <b class="rr-id">#${p.id}</b>
      <span class="rr-st" style="color:${STATUS_COLOR[st]}">${STATUS_ICON[st]}</span>
      <span class="rr-text small">${personStatus(s, p).replace(/^\S+\s/, '')}</span>
      <span class="rr-bat">${energyBar(p)}<small>${Math.round(p.battery * 100)}%</small></span>
      <span class="rr-badges">${badges}</span>
      <span class="rr-go">›</span>
    </button>${options && p.at === b.uid && p.inside && !p.repairReturn ? `<button class="rr-repair" data-act="repairRobot:${p.id}" title="${t('repair')}" aria-label="${t('repair')}" ${full || !options.includes(p) ? 'disabled' : ''}>🔧</button>` : ''}
    ${canCancel ? `<button class="rr-release" data-act="pcancel:${p.id}" title="${label}" aria-label="${label}" ${disabled ? 'disabled' : ''}>✕</button>` : ''}</div>`;
  }).join('');
  // Orders for the crew (and for robots waiting here, at a charging station)
  const crew = here.filter((p) => p.job === b.uid && canSetUntilFlat(p));
  const waiting = here.filter((p) => p.parked && (p.job === b.uid || p.parked === b.uid));
  const allFlat = crew.every((p) => p.untilFlat);
  const orders = [
    here.some((p) => canShelterHere(s, b, p)) ? `<button data-act="bshelter:${b.uid}">🛡 ${t('bc.shelterHere')}</button>` : '',
    here.some((p) => p.job === b.uid && p.localShelter && p.restartIn === undefined) ? `<button data-act="brestart:${b.uid}">▶ ${t('bc.backAll')}</button>` : '',
    crew.some((p) => !p.chargeOrder && !p.parked) ? `<button data-act="bcharge:${b.uid}">🔌 ${t('bc.chargeAll')}</button>` : '',
    crew.length ? `<button class="${allFlat ? 'toggled' : ''}" data-act="bflat:${b.uid}" title="${t('ps.untilFlatHint')}">⚡ ${t(allFlat ? 'bc.flatAllOff' : 'bc.flatAll')}</button>` : '',
    waiting.length ? `<button class="toggled" data-act="bback:${b.uid}">▶ ${t('bc.backAll')} (${waiting.length})</button>` : '',
  ].join('');
  return `<h4 class="bc-sec">🤖 ${t('ps.peopleHere')} <span class="muted">${here.length}</span></h4>
    <div class="rlist">${rows}</div>
    ${orders ? `<div class="bc-orders">${orders}</div>` : ''}`;
}
