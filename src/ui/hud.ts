// What is always on screen: the header, the phase bar, the recovery banner and the latest messages.
import { PHASES } from '../config';
import { shelterCounts } from '../cover';
import { t } from '../i18n';
import { needPickup } from '../pickup';
import { energy } from '../sim';
import {
  activeEvents,
  clock,
  coverSectors,
  flat,
  fmtClock,
  GameState,
  idleWorkers,
  lowBattery,
  materialCap,
} from '../state';
import { esc, fmt, r0 } from './helpers';

/** The header: one button per resource, then alerts and Take cover. */
export function hudHtml(s: GameState): string {
  const en = energy(s);
  const cap = materialCap(s);
  const w = s.wave;
  const stabCls = s.resources.stability < 30 ? 'bad' : s.resources.stability < 60 ? 'warn' : '';
  const injured = s.people.filter((p) => p.injured).length;
  const low = s.people.filter((p) => lowBattery(p)).length;
  const dead = s.people.filter(flat).length;
  const shelter = shelterCounts(s);
  const waiting = needPickup(s).length;
  return `
    <button class="hblock wave" data-act="info:wave"><b>${t('wave')} ${w.number}</b> <span class="phase ph-${w.phase}">${t('phase.' + w.phase)}</span>
      <span class="clock">${fmt(w.elapsedSec)} / ${fmt(w.durationSec)}</span>
      <span class="tod" title="${t('timeOfDay')}">${clock(s).hour >= 20 || clock(s).hour < 6 ? '🌙' : '☀️'} ${t('day')} ${clock(s).day} · ${fmtClock(s)}</span>${s.speed !== 1 ? ` <span class="chip on">${s.speed}x</span>` : ''}
      ${s.playersCount > 1 ? `<span class="chip">👥 ${s.playersCount}</span>` : ''}</button>
    <button class="hblock" data-act="info:materials" title="${t('materials')}">🧱 <b>${Math.floor(s.resources.materials)}</b>/${cap}</button>
    <button class="hblock ${en.ratio < 1 ? 'bad' : ''}" data-act="info:energy" title="${t('energy')}">⚡ <b>${r0(en.generated)}</b>/${r0(en.consumed)}</button>
    <button class="hblock" data-act="info:population" title="${t('population')}">🤖 <b>${idleWorkers(s)}</b> ${t('idleWorkers')} · ${s.people.length} · 🛏 ${shelter.sheltered}/${shelter.places}${shelter.incoming ? ` +${shelter.incoming}` : ''}${injured ? ` <span class="bad">✚${injured}</span>` : ''}${dead ? ` <span class="bad">🪫${dead}</span>` : low ? ` <span class="warn">🔋${low}</span>` : ''}</button>
    <button class="hblock ${stabCls}" data-act="info:stability" title="${t('stability')}">🛡 <b>${r0(s.resources.stability)}%</b></button>
    ${waiting ? `<button class="hblock pick-alert" data-act="pickups">✚ ${waiting === 1 ? t('pick.alert1') : t('pick.alert').replace('{n}', String(waiting))}</button>` : ''}
    ${s.claims > 0 ? `<button class="hblock land-chip" data-act="land:" title="${t('land.claimTitle')}">🧭 <b>${s.claims}</b> ${t(s.claims === 1 ? 'land.chip1' : 'land.chip')}</button>` : ''}
    <button class="cover-btn ${s.cover ? 'on' : activeEvents(s).length ? 'urgent' : ''}" data-act="cover" title="${t('coverAreas')}: ${[...coverSectors(s)].map((x) => t('s.' + x)).join(', ')}">${s.cover ? `⛏ ${t('backToWorkBtn')}` : `🛡 ${t('takeCover')}`}</button>`;
}

/** The wave's phases, with a cursor at the present. */
export function phasebarHtml(s: GameState): string {
  const segs = PHASES.map((p) => `<div class="seg ph-${p.id}" style="flex:${p.end - p.start}"></div>`).join('');
  return `${segs}<div class="cursor" style="left:${((s.wave.elapsedSec / s.wave.durationSec) * 100).toFixed(1)}%"></div>`;
}

export function bannerHtml(s: GameState): string {
  const cd = s.shelter.regroupCooldown;
  return `<span>${t('recoveryMode')}</span>
      <button data-act="regroup" ${cd > 0 ? 'disabled' : ''}>${t('regroup')}${cd > 0 ? ` (${Math.ceil(cd)}s)` : ''}</button>`;
}

export const tickerHtml = (s: GameState) => s.log.slice(0, 3).map((l) => `<div class="log-${l.kind}">${esc(l.msg)}</div>`).join('');
