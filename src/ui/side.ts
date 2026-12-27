import {
  BATTERY,
  BUILDING_TYPES,
  BUILDINGS,
  BuildingType,
  DisasterId,
  DISASTERS,
  DRONES,
  PEOPLE,
  PRODUCTION,
  REINFORCED,
  REPAIR,
  SectorId,
  TechId,
  TECHS,
  TRUCKS,
  WEAR,
} from '../config';
import { t } from '../i18n';
import {
  bootProgress,
  canCancelCharge,
  cancelAction,
  canSetUntilFlat,
  canShelterHere,
  chargeHours,
  chargePlugs,
  chargersAt,
  coverageAt,
  coverException,
  defenseRadius,
  domesOver,
  droneMaterials,
  hasSpare,
  helperOf,
  insideAt,
  isCarried,
  neededCargo,
  needPickup,
  nextDroneIn,
  pickupHelpers,
  repairCandidates,
  repairQueue,
  repairStations,
  restartPaused,
  shelterCounts,
  signalLeft,
  truckFor,
  workerCap,
  workingCounts,
} from '../people';
import { eventNames } from '../report';
import {
  canBuild,
  canBuildInZone,
  demolitionRefund,
  energy,
  needsReinforced,
  regionName,
  repairCost,
  RESEARCH_BONUS_MAX,
  researchBonus,
  researchSpeed,
  techAvailable,
  underStrike,
} from '../sim';
import { mountainRule } from './goal';
import { landPanel, tagLines } from './land';
import {
  batteryStock,
  Building,
  buildingAtPlot,
  flat,
  GameState,
  hasTech,
  idleWorkers,
  isBuilt,
  lacksCrew,
  lowBattery,
  operational,
  padOf,
  Person,
  plotAt,
  plotBuildCost,
  plotOf,
  PLOTS,
  protection,
  regionAt,
  regionOf,
  robotCost,
  sectorAt,
  standing,
  totalPlaces,
  Truck,
  truckCost,
} from '../state';
import { isParked, signalsFor, trucksOf } from '../trucks';
import { sound } from '../sound';
import { Theme } from '../theme';
import {
  bLabel,
  chip,
  crewActivity,
  damageBar,
  domeRule,
  energyBar,
  esc,
  fmt,
  hrs,
  keyAttrs,
  keyCap,
  pStatus,
  r0,
  STATUS_COLOR,
  STATUS_ICON,
  steady,
  steadyPct,
} from './helpers';
import { trendCharts } from './report';
import type { Renderer } from '../render';
type Selection = Renderer['selected'];

const SECTOR_BONUS: Partial<Record<BuildingType, SectorId>> = {
  extractor: 'lowlands', generator: 'north_ridge', detection: 'north_ridge', defense: 'perimeter',
};

/** Take-cover counts, then why robots are still out (only the reasons that apply, to keep the line short). */
function coverSummary(s: GameState): string {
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

/** What happens to a damaged robot nobody repairs, and when: a possible short circuit, then it patches itself up. */
function waitRows(s: GameState, p: Person): string {
  if (!p.injured || p.inside === 'repair' || bootProgress(p) !== null) return '';
  const chance = t('pick.short').replace('{c}', String(Math.round(REPAIR.shortChance * 100)));
  const risk = p.bleedChecked
    ? `<span>${t('pick.safe')}</span>`
    : `<span class="warn">${chance}<span>${isCarried(s, p) ? '⏸ ' : ''}${fmt(REPAIR.shortSec - p.shortFor)}</span></span>`;
  return `<span class="wait-rows small muted">${risk}
    <span>${t('pick.patch')}<span>${fmt(REPAIR.fieldFixSec - p.injuredFor)}</span></span></span>`;
}

/** The two orders for a damaged robot: send the closest robot, or the closest idle one, with its distance and the job it leaves. */
function pickupButtons(s: GameState, p: Person): string {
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
const noFacility = (s: GameState) => (operational(s, 'repair_shop').length ? '' : `<div class="bad small">⚠ ${t('pick.noFacility')}</div>`);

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

/** A Repair facility's queue: damaged robots waiting for a station, in order, each with a button to take it out. */
function queueList(s: GameState, b: Building): string {
  const queue = repairQueue(s, b);
  if (!queue.length) return '';
  return `<h4 class="bc-sec">⏱ ${t('pick.queue')} <span class="muted">${queue.length}</span></h4>
    <div class="rlist">${queue.map((p, i) => `<div class="rrow"><button class="rr-select rr-queue" data-act="person:${p.id}" title="${t('ps.select')}">
      <span class="muted">${i + 1}.</span><b class="rr-id">#${p.id}</b>${waitRows(s, p) || `<span class="small">${personStatus(s, p)}</span>`}
    </button><button class="rr-release" data-act="pqueue:${p.id}" title="${t('pick.leave')}" aria-label="${t('pick.leave')}">✕</button></div>`).join('')}</div>`;
}

/** One selected robot: what it is doing, its battery, damage, wear and job, and taking it off its job. */
function shelterAction(s: GameState, b: Building, p: Person) {
  if (p.localShelter && p.job === b.uid) return p.restartIn === undefined
    ? `<button data-act="prestart:${p.id}">▶ ${t('ps.backToWork')}</button>`
    : `<small>${restartPaused(s, p) ? t('ps.restartPaused') : Math.ceil(p.restartIn) + ' s'}</small>`;
  return canShelterHere(s, b, p) ? `<button data-act="pshelter:${p.id}">🛡 ${t('ps.shelterHere')}</button>` : '';
}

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

/** Build-panel options kept on the UI: build reinforced, and the offered region tapped on the map. */
export interface LandOpts { reinforced: boolean; offer: string | null }

/** Where a plot is: its area, or its region's name, and its number there. */
function plotTitle(s: GameState, sel: NonNullable<Selection>): string {
  const p = plotAt(sel.sector, sel.slot);
  const reg = p && regionOf(s, p);
  return reg ? `${regionName(reg)} · #${reg.plots.findIndex((q) => q.x === p!.x && q.y === p!.y) + 1}` : `${t('s.' + sel.sector)} · #${sel.slot + 1}`;
}

export function buildPanel(s: GameState, sel: Selection, theme: Theme, person: number | null = null, land: LandOpts = { reinforced: false, offer: null }, confirmUid: string | null = null): string {
  const picked = person !== null ? s.people.find((p) => p.id === person) : undefined;
  if (picked) return personPanel(s, picked);
  if (!sel) {
    const en = energy(s);
    return `${land.offer || s.claims > 0 ? landPanel(s, land.offer) : ''}<p class="muted">${t('selectPlot')}</p>
      <div class="stats">
        <div>${t('energy')}: ${r0(en.generated)} / ${r0(en.consumed)} ${en.ratio < 1 ? `<span class="bad">· ${t('powerLow')} (${Math.round(en.ratio * 100)}%)</span>` : ''}</div>
        <div>${t('population')}: ${s.people.length} (${idleWorkers(s)} ${t('idleWorkers')})</div>
        <div>🛏 ${t('places')}: ${totalPlaces(s)}</div>
        <div>🔋 ${batteryStockLine(s)}</div>
        <div>✈ ${droneLine(s)}</div>
        <div>${t('maxWave')}: ${s.metrics.maxWave} · ${t('collapses')}: ${s.metrics.collapses} · ${t('mitigated')}: ${r0(s.metrics.damageMitigated)}</div>
      </div>
      <p class="muted small">${t('fatigueHint')}</p>
      ${!land.offer && s.claims === 0 && s.frontier.length ? landPanel(s, null) : ''}`;
  }
  const b = buildingAtPlot(s, sel.sector, sel.slot);
  const head = `<div class="row between"><b>${plotTitle(s, sel)}</b><button class="x" data-act="deselect">✕</button></div>`;
  if (!b) {
    const targetPlot = plotAt(sel.sector, sel.slot);
    const tags = targetPlot?.tags ?? [];
    const forced = needsReinforced(sel.sector, sel.slot);
    const reinf = forced || land.reinforced;
    /** Why a one-per-zone building can't go here, and the zones that still have room for one. */
    const zoneFullHint = (ty: BuildingType) => {
      const zones = [
        { region: undefined, label: t('minimap.homeLand') },
        ...s.regions.map((r) => ({ region: r.id, label: regionName(r) })),
      ].filter((zone) => PLOTS.some((p) => p.region === zone.region && !buildingAtPlot(s, p.sector, p.slotIndex) && canBuildInZone(s, ty, p)));
      return `<small class="bad">${t('zone.full').replace('{b}', t('b.' + ty))} ${zones.length
        ? t('zone.available').replace('{zones}', zones.map((z) => z.label).join(', '))
        : t('zone.noneAvailable')}</small>`;
    };
    const toggle = `<div class="reinf ${forced ? 'forced' : ''}">
      <button class="${reinf ? 'toggled' : ''}" data-act="reinforce" ${forced ? 'disabled' : ''}>🏰 ${t('reinf.build')}</button>
      <span class="muted small">${forced ? t('reinf.forced') : t('reinf.hint').replace('{c}', String(Math.round((REINFORCED.costMult - 1) * 100))).replace('{h}', String(Math.round((REINFORCED.hpMult - 1) * 100)))}</span>
    </div>`;
    // cheapest first
    const items = BUILDING_TYPES.filter((ty) => BUILDINGS[ty].buildable)
      .sort((a, b) => BUILDINGS[a].cost - BUILDINGS[b].cost).map((ty) => {
      const def = BUILDINGS[ty];
      const bonus = SECTOR_BONUS[ty] === sel.sector || (ty === 'generator' && tags.includes('geothermal')) || (ty === 'extractor' && tags.includes('ore'))
        ? '<span class="good">★</span>' : '';
      const zoneHint = def.perZone && targetPlot && !canBuildInZone(s, ty, targetPlot) ? zoneFullHint(ty) : '';
      return `<button class="bitem" data-act="build:${ty}" ${canBuild(s, ty, reinf, targetPlot) ? '' : 'disabled'}>
        <span class="dot" style="background:${theme.buildings[ty].color}"></span>
        <span class="name">${t('b.' + ty)} ${bonus}<small>${t('bd.' + ty)}</small>${zoneHint}</span>
        <span class="meta">🧱${plotBuildCost(s, ty, reinf, targetPlot)} · ⚡${def.energy > 0 ? '+' : ''}${def.energy} · ${def.buildTime}s${def.unique && s.buildings.some((x) => x.type === ty) ? ` · ${t('onlyOne')}` : ''}</span>
      </button>`;
    }).join('');
    const mountain = targetPlot?.mountain ? `<div class="tags"><div class="tagline tag-rockfall"><b>⛰ ${t('mtn.area')}</b><span class="muted small">${mountainRule()}</span></div></div>` : '';
    return `${head}${mountain}${tags.length ? `<div class="tags">${tagLines(tags)}</div>` : ''}<div class="muted">${t('emptyPlot')}</div>${toggle}<div class="blist">${items}</div>`;
  }
  const def = BUILDINGS[b.type];
  const built = isBuilt(b);
  const cap = workerCap(b);
  const crewMode = !built || b.repairing;
  const strike = built && underStrike(s, b);
  const rc = repairCost(b, strike);
  const canRepair = built && b.hp < b.maxHp && !b.repairing;
  const available = canRepair || b.repairing ? repairCandidates(s, b, true).length : 0;
  const hpPct = b.hp / b.maxHp;

  // State chips: HP, power, and what is going on with it
  const chips = [
    chip(`${t('hp')} ${steady(`${r0(b.hp)}/${b.maxHp}`, `${b.maxHp}/${b.maxHp}`)}`, hpPct < 0.35 ? 'bad' : hpPct < 0.75 ? 'warn' : 'ok'),
    chip(`⚡ ${def.energy > 0 ? '+' : ''}${def.energy}`),
    !built ? chip(`🏗 ${t('underConstruction')} ${steadyPct(b.progress)}`, 'warn') : '',
    b.repairing ? chip(b.emergency ? `🚨 ${t('emergencyRepairing')}` : `🔧 ${t('repairing')}`, b.emergency ? 'bad' : 'warn') : '',
    b.defect ? chip(`🔧 ${t('defectNeedsRepair')}`, 'bad') : '',
    built && b.present > 0 && b.output < b.present - 0.05 ? chip(`🔋 ${t('output')} ${steadyPct(b.output / b.present)}`, 'warn') : '',
  ].join('');

  // Facts: label left, value right; a value too long for that goes under its label at full width (.bc-facts)
  const facts: [string, string][] = [];
  const shelter = shelterCounts(s, b);
  const pl = shelter.places;
  const work = workingCounts(b);
  if (pl > 0) {
    facts.push([`🛏 ${t('sheltered')}`, `<b>${shelter.sheltered}/${pl}</b> ${t('ofPlaces')}${shelter.incoming > 0 ? ` · ${shelter.incoming} ${t('incoming')}` : ''}`]);
    facts.push([`🛡 ${t('protection')}`, `<b>${Math.round(protection(b) * 100)}%</b>`]);
  }
  if (work.max > 0) facts.push([`⛏ ${t('pop.st.working')}`, `<b>${work.working}/${work.max}</b> ${t('onSite')}`]);
  if (s.cover) facts.push([`🛡 ${t('cover.status')}`, coverSummary(s)]);
  const plugs = chargePlugs(b);
  if (plugs > 0) facts.push([`🔌 ${t('plugs')}`, `<b>${insideAt(s, b.uid, 'charge')}/${plugs}</b> ${t('inUse')}${chargersAt(s, b.uid) > insideAt(s, b.uid, 'charge') ? ` · ${chargersAt(s, b.uid) - insideAt(s, b.uid, 'charge')} ${t('incoming')}` : ''}`]);
  const queued = repairQueue(s, b).length;
  if (b.type === 'repair_shop' && built) facts.push([`🔧 ${t('beds')}`, `<b>${insideAt(s, b.uid, 'repair')}/${repairStations(b)}</b>${queued ? ` · ${t('pick.inQueue').replace('{n}', String(queued))}` : ''}`]);
  if (b.spares > 0 || b.charging.length > 0 || b.type === 'charging_bay') {
    facts.push([`🔋 ${t('spares')}`, `<b>${b.spares}</b>${b.charging.length ? ` · 🔌 ${b.charging.length} ${t('charging')} (${hrs(Math.min(...b.charging) * 30)})` : ''}`]);
  }
  if (b.type === 'defense') {
    const { x, y } = plotOf(b);
    const n = domesOver(s, x, y).length;
    facts.push([`◎ ${t('coverage')}`, String(r0(defenseRadius(b)))]);
    facts.push([`🛡 ${t('dome.cut')}`, `<b>${Math.round(coverageAt(s, x, y, energy(s).ratio) * 100)}%</b> · ${t(n === 1 ? 'dome.over1' : 'dome.over').replace('{n}', String(n))}`]);
  }
  if (b.type === 'drone_pad' && built) facts.push([`✈ ${t('cargo.deliveries')}`, droneLine(s)]);
  if (b.type === 'robot_factory' && built) facts.push([`🤖 ${t('factory.production')}`, factoryLine(s, b)]);
  if (b.type === 'truck_depot' && built) {
    facts.push([`🚚 ${t('truck.title')}`, truckLine(s, b)]);
    facts.push([`📡 ${t('truck.signals')}`, `<b>${signalsFor(s, b).length}</b>`]);
  }

  const idle = idleWorkers(s);
  const crewInfo = [
    work.max === 0 || b.repairing ? `${b.repairing ? b.repairPresent : b.present} ${t('onSite')}` : '',
    crewMode ? `+${Math.round(PEOPLE.crewSpeedPerExtraWorker * 100)}% / 👷` : '',
  ].filter(Boolean).join(' · ');
  const crew = cap === 0 && b.workers === 0 ? `<div class="muted small">${t('noStaffNeeded')}</div>`
    : `<section class="bc-facts bc-staff">
      <div><b>${t(b.repairing ? 'repairCrew' : built ? 'workCrew' : 'constructionCrew')}</b><span class="muted small">${idle} ${t('idleWorkers')}</span></div>
      <div>
        <span class="bc-crew">
          <button data-act="workers:-" ${b.workers <= 0 ? 'disabled' : ''} aria-label="−">−</button>
          <b>${b.workers}/${cap}</b>
          <button data-act="workers:+" ${b.workers >= cap || (b.repairing ? !available : idle <= 0) ? 'disabled' : ''} aria-label="+">+</button>
        </span>
        ${crewInfo ? `<span class="muted small">${crewInfo}</span>` : ''}
      </div>
      ${lacksCrew(b) ? `<div class="warn small">⚠ ${t('noCrew')}</div>` : ''}
    </section>`;

  return `<div class="bcard">
    <header class="bc-head">
      <span class="bc-swatch" style="background:${theme.buildings[b.type].color}"></span>
      <div class="bc-title"><b>${t('b.' + b.type)}${b.reinforced ? ` <span title="${t('reinf.on')}">🏰</span>` : ''}</b><span class="muted small">${plotTitle(s, sel)}</span></div>
      <button class="x" data-act="deselect">✕</button>
    </header>
    <div class="sbar thin bc-hp"><div style="width:${Math.max(0, hpPct) * 100}%;background:${hpPct < 0.35 ? 'var(--bad)' : hpPct < 0.75 ? 'var(--warn)' : 'var(--good)'}"></div></div>
    <div class="bc-chips">${chips}</div>
    <p class="muted small">${t('bd.' + b.type)}${b.type === 'defense' ? ` ${domeRule()}` : ''}</p>
    ${facts.length ? `<dl class="bc-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}
    ${crew}
    ${queueList(s, b)}
    ${b.type === 'truck_depot' && built ? truckList(s, b) : ''}
    ${crewList(s, b)}
    ${b.emergency && b.repairing ? `<div class="bad small">🚨 ${t('emergencyRisk')}</div>` : ''}
    ${canRepair ? `<section class="bc-facts bc-repair">
      <div><b>${strike ? `🚨 ${t('emergencyRepair')}` : `🔧 ${t('repair')}`}</b><span>🧱${rc}</span></div>
      ${strike ? `<div class="warn small">🚨 ${t('emergencyHint').replace('{cost}', String(PRODUCTION.emergencyRepairCostPct)).replace('{time}', String(PRODUCTION.emergencyRepairTimePct))}</div>` : ''}
      <div class="bc-crew">${t('crew')} ${Array.from({ length: PEOPLE.buildCrewMax }, (_, i) => `<button data-act="repair:${i + 1}" ${strike ? 'class="danger-btn"' : ''} ${s.resources.materials < rc || available <= i ? 'disabled' : ''}>${i + 1}</button>`).join('')}</div>
    </section>` : ''}
    ${b.type === 'main_shelter' ? '' : confirmUid === b.uid ? `<section class="bc-facts bc-confirm">
      <b>${t('demolishAsk').replace('{name}', t('b.' + b.type))}</b>
      <span>${t('demolishRefund').replace('{n}', String(demolitionRefund(s, b)))}
        ${s.people.some(p => p.at === b.uid && p.inside) ? t('demolishRisk') : ''}
        ${t('demolishFinal')}</span>
      <div><button data-act="cancelDemolish">${t('cancel')}</button>
        <button class="demolish-btn" data-act="confirmDemolish">${t('demolish')}</button></div>
    </section>` : `<button class="demolish-btn" data-act="demolish">${t('demolish')}</button>`}
  </div>`;
}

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

/** Spare batteries: charged, recharging, out of the supply. */
export function batteryStockLine(s: GameState): string {
  const b = batteryStock(s);
  return `${t('spares')}: <b class="${b.charged ? '' : 'bad'}">${b.charged}</b>${b.charging ? ` · 🔌 ${b.charging} ${t('charging')}` : ''} / ${b.cap}`;
}

/** The factory's next robot: progress, or why it waits. */
export function factoryLine(s: GameState, b: Building): string {
  if (b.make >= 0) return `${t('factory.building')} ${steadyPct(b.make)}${b.present === 0 ? ` · <span class="warn">${t('noCrew')}</span>` : ''}`;
  if (s.people.length >= totalPlaces(s)) return `<span class="warn">${t('factory.full')}</span>`;
  return `<span class="warn">${t('factory.needs').replace('{n}', String(robotCost(s)))}</span>`;
}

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

export function researchPanel(s: GameState): string {
  // one list, cheapest first; each tech shows its branch
  const ids = (Object.keys(TECHS) as TechId[]).sort((a, b) => TECHS[a].cost - TECHS[b].cost || a.localeCompare(b));
  const active = s.activeResearch;
  const status = s.unlockedTechs.length >= ids.length ? ''
    : researchSpeed(s) === 0 ? `<div class="warn small">⚠ ${t('researchNeedsHub')}</div>`
    : `<div class="research-bonus small">${t('researchBonus').replace('{n}', String(r0(researchBonus(s) * 100)))}
        <div class="muted">${t('researchBonusHint').replace('{max}', String(r0(RESEARCH_BONUS_MAX * 100)))}</div></div>`;
  const top = active
    ? `<div class="research-active">${t('researching')}: <b>${t('t.' + active.id)}</b>
        <div class="bar"><div style="width:${(active.progress * 100).toFixed(1)}%"></div></div></div>`
    : '';
  return status + top + `
    ${ids.map((id) => {
      const def = TECHS[id];
      const done = hasTech(s, id);
      const avail = techAvailable(s, id);
      const prereqOk = !def.requires || hasTech(s, def.requires);
      let note = '';
      if (!done && !prereqOk) note = `${t('needs')}: ${t('t.' + def.requires)}`;
      else if (!done && !avail) {
        const missing = [...new Set<BuildingType>(['engineering', def.station])].filter((type) => !standing(s, type).length);
        note = `${t('needsStation')} ${missing.map((type) => t('b.' + type)).join(' + ')}`;
      }
      const btn = done ? `<span class="good">✓ ${t('unlocked')}</span>`
        : `<button data-act="research:${id}" ${!avail || !!active || s.resources.materials < def.cost ? 'disabled' : ''}>🧱${def.cost} · ${def.time}s</button>`;
      return `<div class="tech ${done ? 'done' : ''}"><div><b>${t('t.' + id)}</b> <small class="muted">${t('branch.' + id.split('_')[0])}</small>
        <div class="muted">${t('td.' + id)}</div>${note ? `<div class="warn">${note}</div>` : ''}</div>${btn}</div>`;
    }).join('')}`;
}

export function reportsPanel(s: GameState): string {
  if (!s.reports.length) return `<p class="muted">${t('noReports')}</p>`;
  const list = [...s.reports].reverse().map((r) => `
    <button class="ritem" data-act="report:${r.id}">
      <span class="grade-s g-${r.grade}">${r.grade}</span>
      <span class="name">${t('wave')} ${r.wave} · ${eventNames(r)}<small>✚ ${r.people.injured} · ✝ ${r.people.killed} · 🏚 ${r.structures.destroyed.length} · ${t('report.prosperity')} ${(r.after ?? r.before).index}</small></span>
    </button>`).join('');
  return `${s.reports.length > 1 ? `<div class="charts side">${trendCharts(s.reports, s.reports[s.reports.length - 1].id)}</div>` : ''}<div class="blist">${list}</div>`;
}

export function logPanel(s: GameState): string {
  return `<div class="log">${s.log.map((l) => `<div class="log-${l.kind}"><span class="muted">W${l.wave} ${fmt(l.t)}</span> ${esc(l.msg)}</div>`).join('')}</div>`;
}

/** The Dev tab's live part (redrawn every frame): game speed, waves, disasters, players and cheats. */
export function devLive(s: GameState): string {
  const chip = (act: string, label: string, on = false) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}">${label}</button>`;
  return `
    <h4>${t('speed')}</h4>
    <div class="row wrap">${[0, 1, 2, 5, 10].map((v) => chip(`speed:${v}`, v === 0 ? '⏸ 0x' : `${v}x`, s.speed === v)).join('')}</div>
    <div class="row wrap">${chip('skip', t('skipPhase'))}${chip('nextwave', t('nextWave'))}${chip('wave7', t('jumpWave7'))}</div>
    <h4>${t('trigger')}</h4>
    <div class="row wrap">${DISASTERS.map((d) => chip(`trigger:${d}`, t('d.' + d))).join('')}${chip('trigger:combo', t('combined'))}</div>
    <h4>${t('forceWarning')}</h4>
    <div class="row wrap">${chip('warn:auto', t('auto'), s.forcedWarning === null)}${[0, 1, 2, 3].map((l) => chip(`warn:${l}`, String(l), s.forcedWarning === l)).join('')}</div>
    <h4>${t('playersLive')}</h4>
    <div class="row wrap">${[1, 2, 3, 4].map((n) => chip(`players:${n}`, String(n), s.playersCount === n)).join('')}${chip('bots', t('botAllies'), s.botAllies)}</div>
    <h4>${t('add')}</h4>
    <div class="row wrap">${chip('addmat', '+100 🧱')}${chip('addenergy', '+25 ⚡')}${chip('addpop', '+3 👷')}${chip('fullstab', t('fullStability'))}</div>
    <div class="row wrap">${chip('instant', t('instantBuild'), s.instantBuild)}${chip('collapse', t('forceCollapse'))}</div>`;
}

/** The key that switches the building badges in the map view (`UI.onKey`); the Graphics row shows it. */
export const BADGES_KEY = 'B';

/** Graphics settings for players: overview quality, building badges, effect strength. */
export function graphicsPanel(th: Theme): string {
  const toggle = (act: string, label: string, on: boolean, key?: string) =>
    `<button class="switch" role="switch" aria-checked="${on}" data-act="${act}"${keyAttrs(key)}>`
    + `<span>${label}${keyCap(key)}</span><i></i></button>`;
  return `
    <h4>${t('view.section')}</h4>
    ${toggle('quality', t('view.highQuality'), th.view.quality === 'high')}
    ${toggle('autooverview', t('view.auto'), th.view.autoOverview)}
    <h4>${t('layers')}</h4>
    ${toggle('badges', t('buildingBadges'), th.layers.badges, BADGES_KEY)}
    <label class="row between">${t('fxIntensity')} <input type="range" min="0" max="2" step="0.1" value="${th.fxIntensity}" data-theme="fx"></label>
    <h4>${t('sound.section')}</h4>
    ${toggle('sound', t('sound.on'), sound.on)}
    <label class="row between">${t('sound.volume')} <input type="range" min="0" max="100" step="5" value="${Math.round(sound.volume * 100)}" data-sound="volume" ${sound.on ? '' : 'disabled'}></label>`;
}

/** Overview camera moves, in the Dev tab: [setting, min, max, step]. World units; the city is 1500 × 1050. */
export const CAM_SLIDERS: ['zoom' | 'side' | 'forward' | 'height', number, number, number][] = [
  ['zoom', 1, 4, 0.05], ['side', -1200, 1200, 10], ['forward', -1500, 1500, 10], ['height', -400, 1200, 10],
];
export const camLabel = (k: string, v: number) => k === 'zoom' ? `${v.toFixed(2)}×` : `${v > 0 ? '+' : ''}${v}`;

/**
 * The Dev tab (dev build only). Drawn when settings change, like Graphics, so sliders aren't rebuilt mid-drag;
 * `#dev-live` (devLive) and `#snapshot` are refreshed every frame by UI.
 */
export function devPanel(th: Theme, prev: DisasterId[]): string {
  const chip = (act: string, label: string, on = false) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}">${label}</button>`;
  return `
    <div class="row wrap">${chip('save-defaults', '💾 ' + t('dev.saveDefaults'))} <span id="save-defaults-msg" class="small muted"></span></div>
    <div class="small muted">${t('dev.saveDefaultsHint')}</div>
    <div class="row wrap">${chip('share-images', '🖼 ' + t('dev.shareImages'))} <span id="share-images-msg" class="small muted"></span></div>
    <div class="small muted">${t('dev.shareImagesHint')}</div>
    <div id="dev-live"></div>
    <h4>${t('dev.camera')}</h4>
    <label class="row">${t('view.perspective')} <input type="range" min="8" max="30" step="1" value="${th.view.tilt}" data-theme="tilt"> <b id="tilt-val">${th.view.tilt}°</b></label>
    <div class="small muted">${t('view.perspectiveHint')}</div>
    <label class="row">${t('view.look')} <input type="range" min="-20" max="20" step="1" value="${th.view.look}" data-theme="look"> <b id="look-val">${th.view.look > 0 ? '+' : ''}${th.view.look}°</b></label>
    <div class="small muted">${t('view.lookHint')}</div>
    <label class="row">${t('view.angle')} <input type="range" min="-45" max="45" step="1" value="${th.view.angle}" data-theme="angle"> <b id="angle-val">${th.view.angle}°</b></label>
    <div class="small muted">${t('view.angleHint')}</div>
    ${CAM_SLIDERS.map(([k, min, max, step]) => `<label class="row">${t('view.cam.' + k)} <input type="range" min="${min}" max="${max}" step="${step}" value="${th.view[k]}" data-theme="cam.${k}"> <b id="cam-${k}-val">${camLabel(k, th.view[k])}</b></label>`).join('')}
    <div class="row wrap"><span class="small muted">${t('view.camHint')}</span> ${chip('cam-reset', '↺ ' + t('view.camReset'))}</div>
    <h4>${t('previewFx')}</h4>
    <div class="row wrap">${DISASTERS.map((d) => chip(`fx:${d}`, t('d.' + d), prev.length === 1 && prev[0] === d)).join('')}
      ${chip('fx:combo', t('combined'), prev.length > 1)}${prev.length ? chip('fx:stop', '■ ' + t('stopPreview')) : ''}</div>
    <h4>${t('buildingColors')}</h4>
    <div class="small muted">${t('buildingColorsHint')}</div>
    <div class="row wrap">${BUILDING_TYPES.map((b) => `<label>${t('b.' + b)} <input type="color" value="${th.buildings[b].color}" data-theme="b.${b}.color"></label>`).join('')}</div>
    <div class="row wrap" style="margin-top:12px">
      ${chip('theme-export', '⬇ ' + t('exportTheme'))}${chip('theme-import', '⬆ ' + t('importTheme'))}${chip('theme-reset', t('resetTheme'))}
      <input type="file" id="theme-file" accept="application/json" data-theme="import" hidden>
    </div>
    <h4>${t('snapshot')} ${chip('copy', t('copy'))}</h4>
    <pre id="snapshot"></pre>`;
}
