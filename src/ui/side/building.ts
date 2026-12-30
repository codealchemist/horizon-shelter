// Build tab, a building's card. What only one type of building shows is in `buildings/<type>.ts`.
import { BUILDINGS, PEOPLE, PRODUCTION } from '../../config';
import { shelterCounts } from '../../cover';
import { repairCandidates, workerCap, workingCounts } from '../../crews';
import { t } from '../../i18n';
import { demolitionRefund, repairCost, underStrike } from '../../sim';
import {
  Building,
  GameState,
  idleWorkers,
  isBuilt,
  lacksCrew,
  protection,
} from '../../state';
import { Theme } from '../../theme';
import { chip, r0, steady, steadyPct } from '../helpers';
import { Fact } from './buildings/card';
import { BUILDING_CARDS } from './buildings/index';
import { coverSummary, crewList } from './crew';
import { plotTitle } from './plot';

/** State chips: HP, power, and what is going on with the building. */
function stateChips(b: Building): string {
  const power = BUILDINGS[b.type].energy;
  const built = isBuilt(b);
  const hpPct = b.hp / b.maxHp;
  return [
    chip(`${t('hp')} ${steady(`${r0(b.hp)}/${b.maxHp}`, `${b.maxHp}/${b.maxHp}`)}`, hpPct < 0.35 ? 'bad' : hpPct < 0.75 ? 'warn' : 'ok'),
    chip(`⚡ ${power > 0 ? '+' : ''}${power}`),
    !built ? chip(`🏗 ${t('underConstruction')} ${steadyPct(b.progress)}`, 'warn') : '',
    b.repairing ? chip(b.emergency ? `🚨 ${t('emergencyRepairing')}` : `🔧 ${t('repairing')}`, b.emergency ? 'bad' : 'warn') : '',
    b.defect ? chip(`🔧 ${t('defectNeedsRepair')}`, 'bad') : '',
    built && b.present > 0 && b.output < b.present - 0.05 ? chip(`🔋 ${t('output')} ${steadyPct(b.output / b.present)}`, 'warn') : '',
  ].join('');
}

/** The facts every building shows: robots sheltered and working, and the take-cover order. */
function commonFacts(s: GameState, b: Building): Fact[] {
  const facts: Fact[] = [];
  const shelter = shelterCounts(s, b);
  const work = workingCounts(b);
  if (shelter.places > 0) {
    facts.push([`🛏 ${t('sheltered')}`, `<b>${shelter.sheltered}/${shelter.places}</b> ${t('ofPlaces')}${shelter.incoming > 0 ? ` · ${shelter.incoming} ${t('incoming')}` : ''}`]);
    facts.push([`🛡 ${t('protection')}`, `<b>${Math.round(protection(b) * 100)}%</b>`]);
  }
  if (work.max > 0) facts.push([`⛏ ${t('pop.st.working')}`, `<b>${work.working}/${work.max}</b> ${t('onSite')}`]);
  if (s.cover) facts.push([`🛡 ${t('cover.status')}`, coverSummary(s)]);
  return facts;
}

/** Finished, damaged and with no repair underway. */
const canRepair = (b: Building) => isBuilt(b) && b.hp < b.maxHp && !b.repairing;

/** The crew: how many robots, how many are on site, and − / + to change it. */
function crewSection(s: GameState, b: Building): string {
  const built = isBuilt(b);
  const cap = workerCap(b);
  if (cap === 0 && b.workers === 0) return `<div class="muted small">${t('noStaffNeeded')}</div>`;
  const idle = idleWorkers(s);
  const free = b.repairing ? repairCandidates(s, b, true).length : idle;
  const crewInfo = [
    workingCounts(b).max === 0 || b.repairing ? `${b.repairing ? b.repairPresent : b.present} ${t('onSite')}` : '',
    !built || b.repairing ? `+${Math.round(PEOPLE.crewSpeedPerExtraWorker * 100)}% / 👷` : '',
  ].filter(Boolean).join(' · ');
  return `<section class="bc-facts bc-staff">
      <div><b>${t(b.repairing ? 'repairCrew' : built ? 'workCrew' : 'constructionCrew')}</b><span class="muted small">${idle} ${t('idleWorkers')}</span></div>
      <div>
        <span class="bc-crew">
          <button data-act="workers:-" ${b.workers <= 0 ? 'disabled' : ''} aria-label="−">−</button>
          <b>${b.workers}/${cap}</b>
          <button data-act="workers:+" ${b.workers >= cap || free <= 0 ? 'disabled' : ''} aria-label="+">+</button>
        </span>
        ${crewInfo ? `<span class="muted small">${crewInfo}</span>` : ''}
      </div>
      ${lacksCrew(b) ? `<div class="warn small">⚠ ${t('noCrew')}</div>` : ''}
    </section>`;
}

/** The repair's cost and one button per crew size. */
function repairSection(s: GameState, b: Building): string {
  if (!canRepair(b)) return '';
  const strike = underStrike(s, b);
  const cost = repairCost(b, strike);
  const available = repairCandidates(s, b, true).length;
  return `<section class="bc-facts bc-repair">
      <div><b>${strike ? `🚨 ${t('emergencyRepair')}` : `🔧 ${t('repair')}`}</b><span>🧱${cost}</span></div>
      ${strike ? `<div class="warn small">🚨 ${t('emergencyHint').replace('{cost}', String(PRODUCTION.emergencyRepairCostPct)).replace('{time}', String(PRODUCTION.emergencyRepairTimePct))}</div>` : ''}
      <div class="bc-crew">${t('crew')} ${Array.from({ length: PEOPLE.buildCrewMax }, (_, i) => `<button data-act="repair:${i + 1}" ${strike ? 'class="danger-btn"' : ''} ${s.resources.materials < cost || available <= i ? 'disabled' : ''}>${i + 1}</button>`).join('')}</div>
    </section>`;
}

/** The Demolish button, or its confirmation once pressed. */
function demolishSection(s: GameState, b: Building, confirming: boolean): string {
  if (b.type === 'main_shelter') return '';
  if (!confirming) return `<button class="demolish-btn" data-act="demolish">${t('demolish')}</button>`;
  return `<section class="bc-facts bc-confirm">
      <b>${t('demolishAsk').replace('{name}', t('b.' + b.type))}</b>
      <span>${t('demolishRefund').replace('{n}', String(demolitionRefund(s, b)))}
        ${s.people.some(p => p.at === b.uid && p.inside) ? t('demolishRisk') : ''}
        ${t('demolishFinal')}</span>
      <div><button data-act="cancelDemolish">${t('cancel')}</button>
        <button class="demolish-btn" data-act="confirmDemolish">${t('demolish')}</button></div>
    </section>`;
}

export function buildingCard(s: GameState, b: Building, theme: Theme, confirmUid: string | null): string {
  const parts = BUILDING_CARDS[b.type];
  const facts = [...commonFacts(s, b), ...(parts?.facts?.(s, b) ?? [])];
  const note = parts?.note?.();
  const hpPct = b.hp / b.maxHp;
  return `<div class="bcard">
    <header class="bc-head">
      <span class="bc-swatch" style="background:${theme.buildings[b.type].color}"></span>
      <div class="bc-title"><b>${t('b.' + b.type)}${b.reinforced ? ` <span title="${t('reinf.on')}">🏰</span>` : ''}</b><span class="muted small">${plotTitle(s, { sector: b.sector, slot: b.slotIndex })}</span></div>
      <button class="x" data-act="deselect">✕</button>
    </header>
    <div class="sbar thin bc-hp"><div style="width:${Math.round(Math.max(0, hpPct) * 100)}%;background:${hpPct < 0.35 ? 'var(--bad)' : hpPct < 0.75 ? 'var(--warn)' : 'var(--good)'}"></div></div>
    <div class="bc-chips">${stateChips(b)}</div>
    <p class="muted small">${t('bd.' + b.type)}${note ? ` ${note}` : ''}</p>
    ${facts.length ? `<dl class="bc-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}
    ${crewSection(s, b)}
    ${parts?.section?.(s, b) ?? ''}
    ${crewList(s, b)}
    ${b.emergency && b.repairing ? `<div class="bad small">🚨 ${t('emergencyRisk')}</div>` : ''}
    ${repairSection(s, b)}
    ${demolishSection(s, b, confirmUid === b.uid)}
  </div>`;
}
