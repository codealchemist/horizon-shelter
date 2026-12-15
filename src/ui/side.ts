import { BUILDING_TYPES, BUILDINGS, BuildingType, CLINIC, CLOCK, FATIGUE, DISASTERS, DisasterId, PEOPLE, SECTORS, SectorId, TECHS, TechId } from '../config';
import { t } from '../i18n';
import {
  canLiveIn, canRotate, clinicBeds, defenseRadius, insideAt, nextFlightIn, reservedAt, residents, workerCap,
} from '../people';
import { eventNames } from '../report';
import { canBuild, energy, repairCost, techAvailable, underStrike } from '../sim';
import {
  airportOf, airportOpen, Building, buildCost, buildingAtPlot, flightsLeft, GameState, hasTech, homeless, lacksCrew, idleWorkers, isBuilt,
  isExhausted, isTired, occupants, operational, Person, places, plotOf, protection, totalPlaces,
} from '../state';
import { AssetMode, Theme } from '../theme';
import { bLabel, energyBar, esc, fmt, hrs, r0 } from './helpers';
import { trendCharts } from './report';
import type { Renderer } from '../render';
type Selection = Renderer['selected'];

const SECTOR_BONUS: Partial<Record<BuildingType, SectorId>> = {
  extractor: 'lowlands', generator: 'north_ridge', detection: 'north_ridge', defense: 'perimeter',
};

/** Where a person is and what they are doing, naming the building. */
export function personStatus(s: GameState, p: Person): string {
  const name = (uid: string | null) => {
    const b = uid ? s.buildings.find((x) => x.uid === uid) : undefined;
    return b ? t('b.' + b.type) : '';
  };
  if (p.leaving) return `✈ ${t('ps.leaving')}`;
  if (p.inside === 'clinic') return `✚ ${t('ps.treated')} ${name(p.at)}`;
  if (p.injured && !p.inside) return `✚ ${t('ps.injuredTo')} ${p.dest.kind === 'clinic' ? name(p.dest.uid) : t('ps.nowhere')}`;
  if (p.inside === 'work') return p.offShift ? `🔁 ${t('ps.offShift')} ${name(p.at)}` : `⛏ ${t('ps.working')} ${name(p.at)}`;
  if (p.inside === 'home') return p.resting || p.fatigue > 0 ? `💤 ${t('ps.resting')} ${name(p.at)}` : `🛏 ${t('ps.atHome')} ${name(p.at)}`;
  if (p.inside === 'shelter') return `🛡 ${t('ps.sheltering')} ${name(p.at)}`;
  const to = name(p.dest.uid);
  switch (p.dest.kind) {
    case 'job': return `🚶 ${t('ps.toWork')} ${to}`;
    case 'home': return `🚶 ${t(p.resting ? 'ps.toRest' : 'ps.toHome')} ${to}`;
    case 'shelter': return p.dest.uid ? `🚶 ${t('ps.toShelter')} ${to}` : `⚠ ${t('ps.noShelter')}`;
    case 'clinic': return `🚶 ${t('ps.toClinic')} ${to}`;
    case 'airport': return `✈ ${t('ps.toAirport')}`;
    default: return p.job ? `🚶 ${t('ps.onTheWay')}` : `⏸ ${t('ps.idle')}`;
  }
}

/** One selected person: what they are doing, their job and place, and what you can tell them to do. */
export function personPanel(s: GameState, p: Person): string {
  const job = p.job ? s.buildings.find((b) => b.uid === p.job) : undefined;
  const home = p.home ? s.buildings.find((b) => b.uid === p.home) : undefined;
  const at = p.at ? s.buildings.find((b) => b.uid === p.at) : undefined;
  const link = (b: Building) => `<button class="link" data-act="pick:${b.uid}">${bLabel(s, b.uid)}</button>`;
  const fat = isExhausted(p) ? `<span class="bad">⚠ ${t('ps.exhausted')}</span>` : isTired(p) ? `<span class="warn">💤 ${t('ps.tired')}</span>` : `<span class="good">${t('ps.rested')}</span>`;
  const homeNote = !home ? '' : p.homePinned ? `📌 ${t('ps.chosen')}` : job && home === job ? t('ps.atWork') : '';
  // Actions: rest here (the building they are in or at), rest at their place, back to work, live at work again, leave job.
  const acts: string[] = [];
  const here = at ?? job;
  if (!p.injured && !p.leaving) {
    if (here && home !== here && places(s, here) > 0) {
      acts.push(`<button data-act="prestin:${p.id},${here.uid}" ${canLiveIn(s, p, here) ? '' : 'disabled'} title="${canLiveIn(s, p, here) ? '' : t('ps.full')}">🛏 ${t('ps.restIn')} ${t('b.' + here.type)}</button>`);
    }
    if (job && !p.resting) acts.push(`<button data-act="prest:${p.id}" ${home ? '' : 'disabled'}>💤 ${t('ps.restNow')}${home ? ` (${t('b.' + home.type)})` : ''}</button>`);
    if (job && p.resting) acts.push(`<button data-act="prest:${p.id}">↩ ${t('callBack')}</button>`);
    if (p.homePinned && job && home !== job) acts.push(`<button data-act="punpin:${p.id}">🏠 ${t('ps.liveAtWork')}</button>`);
    if (job) acts.push(`<button class="danger-btn" data-act="prelease:${p.id}">${t('ps.leaveJob')}</button>`);
  }
  // rest elsewhere: the nearest finished buildings with a free place, safest first among equals
  const elsewhere = p.injured || p.leaving ? [] : s.buildings
    .filter((b) => isBuilt(b) && b.uid !== p.home && b !== here && canLiveIn(s, p, b))
    .map((b) => ({ b, d: Math.hypot(plotOf(b).x - p.x, plotOf(b).y - p.y) }))
    .sort((x, y) => x.d - y.d || protection(y.b) - protection(x.b)).slice(0, 4)
    .map(({ b }) => `<button class="chip" data-act="prestin:${p.id},${b.uid}">🛏 ${t('b.' + b.type)} <span class="muted">· ${t('s.' + b.sector)} · ${places(s, b) - residents(s, b)} ${t('ps.free')} · 🛡${Math.round(protection(b) * 100)}%</span></button>`);
  return `<div class="row between"><b>👤 #${p.id}</b><button class="x" data-act="pdeselect">✕</button></div>
    <h3>${personStatus(s, p)}</h3>
    <div class="stats">
      <div>${energyBar(p)} ${fat} · ${t('pop.awake').replace('{h}', hrs(p.fatigue * CLOCK.hourSec))}</div>
      <div>⛏ ${t('ps.job')}: ${job ? link(job) : `<span class="muted">${t('ps.noJob')}</span>`}</div>
      <div>🛏 ${t('ps.place')}: ${home ? `${link(home)} <span class="muted small">${homeNote}</span>` : `<span class="bad">${t('ps.noPlace')}</span>`}</div>
      ${p.injured ? `<div class="bad">✚ ${t('ps.injured')}${p.inside === 'clinic' ? ` · ${Math.round((p.heal / CLINIC.healSec) * 100)}%` : ''}</div>` : ''}
    </div>
    <div class="row wrap">${acts.join('')}</div>
    ${elsewhere.length ? `<h4>${t('ps.restElsewhere')}</h4><div class="row wrap">${elsewhere.join('')}</div>` : ''}
    <p class="muted small">${t('ps.hint')}</p>`;
}

export function buildPanel(s: GameState, sel: Selection, theme: Theme, person: number | null = null): string {
  const picked = person !== null ? s.people.find((p) => p.id === person) : undefined;
  if (picked) return personPanel(s, picked);
  if (!sel) {
    const en = energy(s);
    return `<p class="muted">${t('selectPlot')}</p>
      <div class="stats">
        <div>${t('energy')}: ${r0(en.generated)} / ${r0(en.consumed)} ${en.ratio < 1 ? `<span class="bad">· ${t('powerLow')} (${Math.round(en.ratio * 100)}%)</span>` : ''}</div>
        <div>${t('population')}: ${s.people.length} (${idleWorkers(s)} ${t('idleWorkers')})</div>
        <div>🛏 ${t('places')}: ${totalPlaces(s)}${homeless(s) ? ` · <span class="bad">${homeless(s)} ${t('info.homeless')}</span>` : ''}</div>
        <div>✈ ${flightLine(s)}</div>
        <div>${t('maxWave')}: ${s.metrics.maxWave} · ${t('collapses')}: ${s.metrics.collapses} · ${t('mitigated')}: ${r0(s.metrics.damageMitigated)}</div>
      </div>
      ${(() => {
        const n = s.people.filter((p) => p.job && !p.resting && !p.injured && isTired(p)).length;
        return n ? `<button data-act="resttired">💤 ${t('restTired')} (${n})</button>` : '';
      })()}
      <p class="muted small">${t('fatigueHint')}</p>`;
  }
  const b = buildingAtPlot(s, sel.sector, sel.slot);
  const head = `<div class="row between"><b>${t('s.' + sel.sector)} · #${sel.slot + 1}</b><button class="x" data-act="deselect">✕</button></div>`;
  if (!b) {
    // cheapest first
    const items = BUILDING_TYPES.filter((ty) => BUILDINGS[ty].buildable)
      .sort((a, b) => BUILDINGS[a].cost - BUILDINGS[b].cost).map((ty) => {
      const def = BUILDINGS[ty];
      const bonus = SECTOR_BONUS[ty] === sel.sector ? '<span class="good">★</span>' : '';
      return `<button class="bitem" data-act="build:${ty}" ${canBuild(s, ty) ? '' : 'disabled'}>
        <span class="dot" style="background:${theme.buildings[ty].color}"></span>
        <span class="name">${t('b.' + ty)} ${bonus}<small>${t('bd.' + ty)}</small></span>
        <span class="meta">🧱${buildCost(s, ty)} · ⚡${def.energy > 0 ? '+' : ''}${def.energy} · ${def.buildTime}s${def.unique && s.buildings.some((x) => x.type === ty) ? ` · ${t('onlyOne')}` : ''}</span>
      </button>`;
    }).join('');
    return `${head}<div class="muted">${t('emptyPlot')}</div><div class="blist">${items}</div>`;
  }
  const def = BUILDINGS[b.type];
  const built = isBuilt(b);
  const rc = repairCost(b);
  const cap = workerCap(b);
  const crewMode = !built || b.repairing;
  const status = !built ? `${t('underConstruction')} ${Math.round(b.progress * 100)}%`
    : b.repairing ? (b.emergency ? `<span class="bad">🚨 ${t('emergencyRepairing')}</span>` : t('repairing')) : '';
  const extra: string[] = [];
  const pl = places(s, b);
  if (pl > 0) {
    // One count for beds and shelter: who is inside now, out of the places; who lives here; how well it protects.
    const coming = reservedAt(s, b.uid, 'shelter') - insideAt(s, b.uid, 'shelter');
    extra.push(`🛏 ${t('places')}: <b>${occupants(s, b)}/${pl}</b> ${t('inside')} · ${residents(s, b)} ${t('liveHere')}${coming > 0 ? ` · ${coming} ${t('incoming')}` : ''}`);
    extra.push(`🛡 ${t('protection')}: <b>${Math.round(protection(b) * 100)}%</b>`);
  }
  if (b.type === 'clinic' && built) extra.push(`✚ ${t('beds')}: <b>${insideAt(s, b.uid, 'clinic')}/${clinicBeds(b)}</b>`);
  if (b.type === 'defense') extra.push(`◎ ${t('coverage')}: ${r0(defenseRadius(b))}`);
  if (b.type === 'airport' && built) extra.push(`✈ ${flightLine(s)}`);
  if (built && b.present > 0 && b.output < b.present - 0.05) extra.push(`<span class="warn">💤 ${t('output')} ${Math.round((b.output / b.present) * 100)}%</span>`);
  const needsCrew = lacksCrew(b);
  if (b.defect) extra.unshift(`<span class="bad">🔧 ${t('defectNeedsRepair')}</span>`);
  return `${head}
    <h3><span class="dot" style="background:${theme.buildings[b.type].color}"></span> ${t('b.' + b.type)}</h3>
    <p class="muted">${t('bd.' + b.type)}</p>
    <div class="stats">
      <div>${t('hp')}: ${r0(b.hp)}/${b.maxHp} ${status ? `· <i>${status}</i>` : ''}</div>
      <div>⚡ ${def.energy > 0 ? '+' : ''}${def.energy}</div>
      ${extra.map((x) => `<div>${x}</div>`).join('')}
    </div>
    ${cap === 0 && b.workers === 0 ? `<div class="muted small">${t('noStaffNeeded')}</div>` : `<div class="row">${crewMode ? t('crew') : t('workers')}:
      <button data-act="workers:-" ${b.workers <= 0 ? 'disabled' : ''}>−</button>
      <b>${b.workers}/${cap}</b>
      <button data-act="workers:+" ${b.workers >= cap || idleWorkers(s) <= 0 ? 'disabled' : ''}>+</button>
      <span class="muted">${b.present} ${t('onSite')} · ${idleWorkers(s)} ${t('idleWorkers')}</span>
    </div>`}
    ${needsCrew ? `<div class="warn small">⚠ ${t('noCrew')}</div>` : ''}
    ${crewMode ? `<div class="muted small">+${Math.round(PEOPLE.crewSpeedPerExtraWorker * 100)}% / 👷</div>` : ''}
    ${crewList(s, b, crewMode)}
    ${b.emergency && b.repairing ? `<div class="bad small">🚨 ${t('emergencyRisk')}</div>` : ''}
    ${built && b.hp < b.maxHp && !b.repairing && underStrike(s, b) ? `<div class="warn small">🚨 ${t('emergencyHint')}</div>` : ''}
    <div class="row">
      ${built && b.hp < b.maxHp && !b.repairing ? `<button data-act="repair" ${underStrike(s, b) ? 'class="danger-btn"' : ''} ${s.resources.materials < rc ? 'disabled' : ''}>${underStrike(s, b) ? `🚨 ${t('emergencyRepair')}` : `🔧 ${t('repair')}`} (🧱${rc})</button>` : ''}
      ${b.type !== 'main_shelter' ? `<button class="danger-btn" data-act="demolish">${t('demolish')}</button>` : ''}
    </div>`;
}

/** "Next flight in 3.2 h" and friends. */
export function flightLine(s: GameState): string {
  if (!airportOf(s)) return t('info.noAirport');
  const next = nextFlightIn(s);
  const left = `${t('flightsLeft')}: ${flightsLeft(s)}`;
  if (next === null) return `${t('info.noMoreFlights')}`;
  if (!airportOpen(s)) return `<span class="warn">${t('airportClosed')}</span> · ${left}`;
  return `${t('info.nextArrival')} ${next > 0 ? hrs(next) : t('info.flightHolding')} · ${left}`;
}

/**
 * Everyone tied to this building (its crew, the people who live here, and anyone inside: shelter guests,
 * patients), each with energy, what they are doing and quick actions. Tap a row to select the person.
 * Then shift rotation and rest-all controls.
 */
export function crewList(s: GameState, b: Building, crewMode: boolean): string {
  const crew = s.people.filter((p) => p.job === b.uid);
  const here = s.people.filter((p) => p.job === b.uid || p.home === b.uid || p.at === b.uid || p.dest.uid === b.uid);
  const max = BUILDINGS[b.type].maxWorkers;
  const rot = !crewMode && canRotate(b)
    ? `<div class="row wrap"><button class="chip ${b.rotate ? 'on' : ''}" data-act="rotate">🔁 ${t('rotate')}</button>
        <span class="muted small">${b.rotate
          ? (crew.length > max ? `${t('rotateOn')} ${hrs(FATIGUE.shiftH * CLOCK.hourSec - b.shiftT)}` : t('rotateNeeds').replace('{n}', String(max + 1)))
          : t('rotateHint').replace('{n}', String(max * 2))}</span></div>`
    : '';
  if (!here.length) return rot;
  // role tags: works here, lives here
  const tags = (p: Person) => `${p.job === b.uid ? '⛏' : ''}${p.home === b.uid ? '🛏' : ''}`;
  const rows = here.sort((a, c) => Number(c.job === b.uid) - Number(a.job === b.uid) || a.id - c.id).map((p) => {
    const crewMember = p.job === b.uid && !p.injured && !p.leaving;
    // "rest here": a crew member who lives elsewhere, when there is a free place
    const restHere = crewMember && p.home !== b.uid && places(s, b) > 0 && canLiveIn(s, p, b)
      ? `<button class="chip" data-act="prestin:${p.id},${b.uid}" title="${t('ps.restIn')} ${t('b.' + b.type)}">🛏</button>` : '';
    const rest = crewMember ? `<button class="chip ${p.resting ? 'on' : ''}" data-act="prest:${p.id}" title="${t(p.resting ? 'callBack' : 'sendRest')}">${p.resting ? '↩' : '💤'}</button>` : '';
    return `<div class="crew-row">
      <button class="link muted" data-act="person:${p.id}" title="${t('ps.select')}">#${p.id}</button>${energyBar(p)}
      <span class="small">${personStatus(s, p)}${isExhausted(p) && !p.resting ? ' <span class="bad">⚠</span>' : ''}</span>
      <span class="small muted" title="${t('ps.tags')}">${tags(p)}${p.home ? '' : '⚠🏠'}</span>
      <span class="row">${restHere}${rest}</span>
    </div>`;
  }).join('');
  const anyResting = crew.some((p) => p.resting);
  return `${rot}<h4>${t('ps.peopleHere')} (${here.length})</h4><div class="crew">${rows}</div>
    ${crew.length ? `<div class="row wrap"><button class="chip" data-act="restcrew:on">💤 ${t('restCrew')}</button>${anyResting ? `<button class="chip" data-act="restcrew:off">↩ ${t('callBackCrew')}</button>` : ''}</div>` : ''}`;
}

export function researchPanel(s: GameState): string {
  // one list, cheapest first; each tech shows its branch
  const ids = (Object.keys(TECHS) as TechId[]).sort((a, b) => TECHS[a].cost - TECHS[b].cost || a.localeCompare(b));
  const active = s.activeResearch;
  const top = active
    ? `<div class="research-active">${t('researching')}: <b>${t('t.' + active.id)}</b>
        ${operational(s, TECHS[active.id].station).length === 0 ? `<div class="warn small">⚠ ${t('noCrew')}</div>` : ''}
        <div class="bar"><div style="width:${(active.progress * 100).toFixed(1)}%"></div></div></div>`
    : '';
  return top + `
    ${ids.map((id) => {
      const def = TECHS[id];
      const done = hasTech(s, id);
      const avail = techAvailable(s, id);
      const prereqOk = !def.requires || hasTech(s, def.requires);
      let note = '';
      if (!done && !prereqOk) note = `${t('needs')}: ${t('t.' + def.requires)}`;
      else if (!done && !avail) note = `${t('needsStation')} ${t('b.' + def.station)}`;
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

/** Graphics settings for players: overview quality, layers, effect strength. */
export function graphicsPanel(th: Theme, has3d: boolean): string {
  const chip = (act: string, label: string, on = false) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}">${label}</button>`;
  return `
    ${has3d ? `<h4>${t('view.section')}</h4>
    <div class="row wrap">${t('view.quality')}: ${chip('quality:high', t('view.high'), th.view.quality === 'high')}${chip('quality:low', t('view.low'), th.view.quality === 'low')}</div>
    <div class="row wrap">${chip('autooverview', t('view.auto'), th.view.autoOverview)}</div>` : ''}
    <h4>${t('layers')}</h4>
    <div class="row wrap">${chip('layer:satellite', t('satellite'), th.layers.satellite)}${chip('layer:grid', t('grid'), th.layers.grid)}${chip('layer:labels', t('labels'), th.layers.labels)}${chip('layer:workers', t('showWorkers'), th.layers.workers)}${chip('layer:coverage', t('coverage'), th.layers.coverage)}</div>
    <label class="row">${t('fxIntensity')} <input type="range" min="0" max="2" step="0.1" value="${th.fxIntensity}" data-theme="fx"></label>`;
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
export function devPanel(th: Theme, has3d: boolean, prev: DisasterId[]): string {
  const chip = (act: string, label: string, on = false) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}">${label}</button>`;
  const modes: AssetMode[] = ['vector', 'emoji', 'image', 'upload'];
  return `
    <div class="row wrap">${chip('save-defaults', '💾 ' + t('dev.saveDefaults'))} <span id="save-defaults-msg" class="small muted"></span></div>
    <div class="small muted">${t('dev.saveDefaultsHint')}</div>
    <div id="dev-live"></div>
    ${has3d ? `<h4>${t('dev.camera')}</h4>
    <label class="row">${t('view.perspective')} <input type="range" min="8" max="30" step="1" value="${th.view.tilt}" data-theme="tilt"> <b id="tilt-val">${th.view.tilt}°</b></label>
    <div class="small muted">${t('view.perspectiveHint')}</div>
    <label class="row">${t('view.look')} <input type="range" min="-20" max="20" step="1" value="${th.view.look}" data-theme="look"> <b id="look-val">${th.view.look > 0 ? '+' : ''}${th.view.look}°</b></label>
    <div class="small muted">${t('view.lookHint')}</div>
    <label class="row">${t('view.angle')} <input type="range" min="-45" max="45" step="1" value="${th.view.angle}" data-theme="angle"> <b id="angle-val">${th.view.angle}°</b></label>
    <div class="small muted">${t('view.angleHint')}</div>
    ${CAM_SLIDERS.map(([k, min, max, step]) => `<label class="row">${t('view.cam.' + k)} <input type="range" min="${min}" max="${max}" step="${step}" value="${th.view[k]}" data-theme="cam.${k}"> <b id="cam-${k}-val">${camLabel(k, th.view[k])}</b></label>`).join('')}
    <div class="row wrap"><span class="small muted">${t('view.camHint')}</span> ${chip('cam-reset', '↺ ' + t('view.camReset'))}</div>` : ''}
    <h4>${t('previewFx')}</h4>
    <div class="row wrap">${DISASTERS.map((d) => chip(`fx:${d}`, t('d.' + d), prev.length === 1 && prev[0] === d)).join('')}
      ${chip('fx:combo', t('combined'), prev.length > 1)}${prev.length ? chip('fx:stop', '■ ' + t('stopPreview')) : ''}</div>
    <h4>${t('buildingAssets')}</h4>
    ${BUILDING_TYPES.map((b) => {
      const st = th.buildings[b];
      return `<div class="asset">
        <div class="row between"><b>${t('b.' + b)}</b>
          <select data-theme="b.${b}.mode">${modes.map((m) => `<option value="${m}" ${st.mode === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
        <div class="row wrap">
          ${st.mode === 'emoji' ? `<input class="emoji-in" value="${esc(st.emoji)}" data-theme="b.${b}.emoji">` : ''}
          ${st.mode === 'image' ? `<input placeholder="${t('imageUrl')}" value="${esc(st.url)}" data-theme="b.${b}.url">` : ''}
          ${st.mode === 'upload' ? `<input type="file" accept="image/*" data-theme="b.${b}.upload">${st.dataUrl ? '✓' : ''}` : ''}
          <label>${t('accent')} <input type="color" value="${st.color}" data-theme="b.${b}.color"></label>
          <label>${t('scale')} <input type="range" min="0.5" max="1.6" step="0.05" value="${st.scale}" data-theme="b.${b}.scale"></label>
        </div></div>`;
    }).join('')}
    <h4>${t('sectorColors')}</h4>
    <div class="row wrap">${SECTORS.map((sec) => `<label>${t('s.' + sec)} <input type="color" value="${th.sectors[sec]}" data-theme="sector.${sec}"></label>`).join('')}</div>
    <div class="row wrap" style="margin-top:12px">
      ${chip('theme-export', '⬇ ' + t('exportTheme'))}${chip('theme-import', '⬆ ' + t('importTheme'))}${chip('theme-reset', t('resetTheme'))}
      <input type="file" id="theme-file" accept="application/json" data-theme="import" hidden>
    </div>
    <h4>${t('snapshot')} ${chip('copy', t('copy'))}</h4>
    <pre id="snapshot"></pre>`;
}
