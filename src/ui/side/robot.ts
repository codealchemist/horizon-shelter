// Build tab, one robot: what it is doing (`personStatus`), its panel, and the notice of robots without signal.
import { canCancelCharge, canSetUntilFlat, chargeHours, hasSpare } from '../../batteries';
import { BATTERY, REPAIR, WEAR } from '../../config';
import { canShelterHere, coverException, restartPaused } from '../../cover';
import { t } from '../../i18n';
import { signalLeft } from '../../orders';
import { bootProgress, helperOf, needPickup, truckFor } from '../../pickup';
import {
  Building,
  flat,
  GameState,
  lowBattery,
  Person,
  standing,
} from '../../state';
import {
  bLabel,
  crewActivity,
  damageBar,
  energyBar,
  steadyPct,
} from '../helpers';
import { coverSummary } from './crew';
import { noFacility, pickupButtons, waitRows } from './pickup';

/** Where a robot is and what it is doing, naming the building. */
export function personStatus(s: GameState, p: Person): string {
  const name = (uid: string | null) => {
    const b = uid ? s.buildings.find((x) => x.uid === uid) : undefined;
    return b ? t('b.' + b.type) : '';
  };
  let status: string;
  const boot = bootProgress(p);
  const helper = p.injured ? helperOf(s, p) : undefined;
  const truck = p.injured ? truckFor(s, p) : undefined;
  if (p.inside === 'repair') status = `🔧 ${t(p.injured ? 'ps.treated' : 'ps.inService')} ${name(p.at)}`;
  else if (boot !== null) status = `🔁 ${t('ps.booting')} ${steadyPct(boot)}`;
  else if (p.injured && p.dest.kind === 'queue') status = `⏱ ${t('ps.queued')} ${name(p.dest.uid)}`;
  else if (helper) status = `✚ ${t(helper.hauling ? 'ps.carried' : 'ps.pickupHelp').replace('{n}', String(helper.id))}`;
  else if (truck) status = `🚚 ${t(truck.hauling ? 'ps.truckCarried' : 'ps.truckComing')}`;
  else if (p.injured) status = `✚ ${t('ps.needsPickup')}`;
  else if (flat(p)) status = s.people.some((q) => q.rescue === p.id) ? `🪫 ${t('ps.flatHelp')}` : `🪫 ${t('ps.flat')}`;
  else if (p.inside === 'work') {
    const activity = crewActivity(s, p) ?? 'working';
    const icon = activity === 'repairing' ? '🔧' : activity === 'building' ? '🏗' : '⛏';
    status = `${icon} ${t('ps.' + activity)} ${name(p.at)}`;
  }
  else if (p.inside === 'shelter') status = `🛡 ${t('ps.sheltering')} ${name(p.at)}`;
  else if (p.inside === 'charge') status = `🔌 ${t('ps.charging')} ${name(p.at)} · ${Math.round(p.battery * 100)}%`;
  else if (p.parked && p.dest.kind === 'loiter') status = `⏸ ${t('ps.parked')} ${name(p.parked)}`;
  else {
    const to = name(p.dest.uid);
    switch (p.dest.kind) {
      case 'job': status = `🚶 ${t('ps.' + (crewActivity(s, p) ?? 'toWork'))} ${to}`; break;
      case 'shelter': status = p.dest.uid ? `🚶 ${t('ps.toShelter')} ${to}` : `⚠ ${t('ps.noShelter')}`; break;
      case 'repair': status = `🚶 ${t('ps.toService')} ${to}`; break;
      case 'pickup': status = `🚶 ${t('ps.toPickup')} #${p.pickup}`; break;
      case 'haul': status = `✚ ${t('ps.hauling').replace('{n}', String(p.pickup))} ${to}`; break;
      case 'charge': status = `🔋 ${t('ps.toCharge')} ${to}`; break;
      case 'return': status = `🔋 ${t('ps.return')} ${to}`; break;
      case 'fetch': status = `🔌 ${t('ps.toFetch')} ${to}`; break;
      case 'deliver': status = `🔌 ${t('ps.toDeliver')} #${p.rescue}`; break;
      default: status = p.job ? `🚶 ${t('ps.onTheWay')}` : `⏸ ${t('ps.idle')}`;
    }
  }
  const reason = coverException(s, p);
  return reason ? `${status} · ${t(`cover.${reason}`)}` : status;
}

/**
 * Which robots have no signal right now, in one line: shown where the on-screen messages are hidden (the overview, which
 * opens when a strike begins, and phones). Empty when every robot hears orders.
 */
export function signalNote(s: GameState): string {
  const ids = s.people.filter((p) => signalLeft(s, p) > 0).map((p) => p.id);
  if (!ids.length) return '';
  return `<div>📵 ${ids.length === 1 ? t('signalLost').replace('{id}', String(ids[0])) : t('signalLostMany').replace('{ids}', ids.map((id) => `#${id}`).join(', '))}</div>`;
}

/** Battery bar and hours left, for a robot's panel. */
function batteryLine(p: Person): string {
  const pct = Math.round(p.battery * 100);
  const state = flat(p) ? `<span class="bad">🪫 ${t('ps.flat')}</span>` : lowBattery(p) ? `<span class="warn">🔋 ${t('ps.low')}</span>` : `<span class="good">🔋 ${pct}%</span>`;
  const left = flat(p) ? '' : ` · ${t('ps.batteryLeft').replace('{h}', (p.battery * BATTERY.capacityH).toFixed(1))}`;
  return `${energyBar(p)} ${state}${left}`;
}

/** Hours of work since the last repair, in words. */
function wearLine(p: Person): string {
  const h = Math.floor(p.wear); // rounded down, so it never reads as worn before breakdowns can start
  const state = p.wear >= WEAR.safeH ? `<span class="warn">${t('ps.worn')}</span>` : `<span class="muted">${t('ps.wearSafe').replace('{h}', String(WEAR.safeH - h))}</span>`;
  return `⚙ ${t('ps.wear').replace('{h}', String(h))} · ${state}`;
}

/** The button to shelter this robot at its workplace or send it back to work, or the countdown until it is back. */
function shelterAction(s: GameState, b: Building, p: Person) {
  if (p.localShelter && p.job === b.uid) return p.restartIn === undefined
    ? `<button data-act="prestart:${p.id}">▶ ${t('ps.backToWork')}</button>`
    : `<small>${restartPaused(s, p) ? t('ps.restartPaused') : Math.ceil(p.restartIn) + ' s'}</small>`;
  return canShelterHere(s, b, p) ? `<button data-act="pshelter:${p.id}">🛡 ${t('ps.shelterHere')}</button>` : '';
}

/** One selected robot: what it is doing, its battery, damage, wear and job, and taking it off its job. */
export function personPanel(s: GameState, p: Person): string {
  const job = p.job ? s.buildings.find((b) => b.uid === p.job) : undefined;
  const link = (b: Building) => `<button class="link" data-act="pick:${b.uid}">${bLabel(s, b.uid)}</button>`;
  const shop = standing(s, 'repair_shop').length > 0;
  const service = p.localShelter || p.injured ? ''
    : p.service ? `<button class="toggled" data-act="pservice:${p.id}">🔧 ${t('ps.serviceCancel')}</button>`
    : `<button data-act="pservice:${p.id}" ${shop ? '' : `disabled title="${t('ps.serviceNeeds')}"`}>🔧 ${t('ps.service')}</button>`;
  const charge = p.localShelter || p.injured || flat(p) ? ''
    : canCancelCharge(p) ? `<button class="toggled" data-act="pcharge:${p.id}">🔌 ${t('ps.chargeCancel')}</button>`
    : p.parked ? `<button class="toggled" data-act="pback:${p.id}">▶ ${t('ps.backToWork')}</button>`
    : `<button data-act="pcharge:${p.id}">🔌 ${t('ps.charge')}</button>`;
  const untilFlat = !canSetUntilFlat(p) ? ''
    : `<button class="${p.untilFlat ? 'toggled' : ''}" data-act="pflat:${p.id}" title="${t('ps.untilFlatHint')}">⚡ ${t(p.untilFlat ? 'ps.untilFlatOff' : 'ps.untilFlat')}</button>`;
  const available = hasSpare(s);
  const spare = p.localShelter ? '' : `<button data-act="pspare:${p.id}" ${available && !p.swapOrder ? '' : 'disabled'}>🔋 ${t('ps.spare')}${available ? '' : ' · ' + t('ps.noSpare')}</button>`;
  const queued = p.injured && p.dest.kind === 'queue' ? `<button data-act="pqueue:${p.id}">✕ ${t('pick.leave')}</button>` : '';
  const acts = (job ? shelterAction(s, job, p) : '') + spare + charge + untilFlat + service + queued + (job ? `<button class="danger-btn" data-act="prelease:${p.id}">${t('ps.leaveJob')}</button>` : '');
  const left = (1 - p.battery) * chargeHours(s, p);
  return `<div class="row between"><b>🤖 #${p.id}</b><button class="x" data-act="pdeselect">✕</button></div>
    ${waitRows(s, p)}
    <h3>${personStatus(s, p)}</h3>
    <div class="stats">
      ${signalLeft(s, p) > 0 ? `<div class="bad">📵 ${t('ps.noSignal').replace('{n}', String(Math.ceil(signalLeft(s, p))))}</div>` : ''}
      <div>${batteryLine(p)}</div>
      ${damageBar(p)}
      <div>${wearLine(p)}</div>
      <div>⛏ ${t('ps.job')}: ${job ? link(job) : `<span class="muted">${t('ps.noJob')}</span>`}</div>
      ${p.inside === 'charge' ? `<div>🔌 ${t('ps.fullIn').replace('{h}', left.toFixed(1))}</div>` : ''}
      ${p.swapOrder ? `<div>🔋 ${t('ps.swapOrdered')}</div>` : ''}
      ${p.chargeOrder ? `<div>🔌 ${t('ps.chargeOrdered')}</div>` : ''}
      ${p.untilFlat ? `<div class="warn">⚡ ${t('ps.untilFlatOn')}</div>` : ''}
      ${p.service && !p.injured ? `<div>🔧 ${t('ps.serviceOrdered')}${p.inside === 'repair' ? ` · ${Math.round((p.heal / REPAIR.serviceSec) * 100)}%` : ''}</div>` : ''}
      ${p.injured ? `<div class="bad">✚ ${t('ps.injured')}</div>` : ''}
      ${s.cover ? `<div>🛡 ${coverSummary(s)}</div>` : ''}
    </div>
    ${needPickup(s).includes(p) ? noFacility(s) + pickupButtons(s, p) : ''}
    <div class="row wrap">${acts}</div>
    <p class="muted small">${t('ps.hint')}</p>`;
}
