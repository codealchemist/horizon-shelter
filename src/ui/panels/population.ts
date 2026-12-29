import { canCancelCharge } from '../../batteries';
import { BATTERY, WEAR } from '../../config';
import { coverException, shelterCounts } from '../../cover';
import { nextDroneIn } from '../../drones';
import { t } from '../../i18n';
import { serviceCandidates } from '../../maintenance';
import { freeStations, needPickup } from '../../pickup';
import {
  batteryStock,
  flat,
  lowBattery,
  operational,
  padOf,
  Person,
  standing,
} from '../../state';
import {
  chip,
  compactDamageBar,
  crewActivity,
  damagePercent,
  energyBar,
  filterRow,
  hrs,
  InfoCtx,
  insight,
  meter,
  mxFrame,
  PStatus,
  pStatus,
  ruleCards,
  sparkline,
  stackBar,
  STATUS_COLOR,
  STATUS_ICON,
} from '../helpers';

function robotMeters(p: Person) {
  const damage = damagePercent(p);
  const hours = `${(p.battery * BATTERY.capacityH).toFixed(1)} ${t('h')}`;
  const left = t('pop.left').replace('{h}', hours);
  const label = damage ? t('pop.leftDamage').replace('{left}', left).replace('{damage}', `${damage}%`) : left;
  return `<span class="pfat robot-meters">
    <span>🔋 ${energyBar(p)}</span>
    <span>✚ ${compactDamageBar(damage)}</span>
    <small role="img" title="${label}" aria-label="${label}">${hours}${damage ? ` · <span class="bad">${damage}%</span>` : ''}</small>
  </span>`;
}

function robotOrders(p: Person, shop: boolean) {
  if (p.injured || flat(p) || p.localShelter) return '';
  const charge = canCancelCharge(p);
  const service = !!p.service;
  const button = (act: string, icon: string, label: string, cancel: boolean, disabled = false) =>
    `<button class="chip${cancel ? ' toggled' : ''}" data-act="${act}:${p.id}" aria-label="${label}"
      title="${disabled ? t('ps.serviceNeeds') : label}" ${disabled ? 'disabled' : ''}>${cancel ? '× ' : ''}${icon}</button>`;
  return button('pcharge', '🔌', t(charge ? 'ps.chargeCancel' : 'ps.charge'), charge)
    + button('pservice', '🔧', t(service ? 'ps.serviceCancel' : 'ps.service'), service, !shop && !service);
}

export function populationHtml(c: InfoCtx): string {
  const s = c.s;
  const ppl = s.people;
  const tab = c.tab || 'overview';
  const count = (st: PStatus) => ppl.filter((p) => pStatus(p) === st).length;
  const low = ppl.filter((p) => lowBattery(p)).length;
  const dead = ppl.filter(flat).length;
  const worn = ppl.filter((p) => p.wear >= WEAR.safeH && !p.injured).length;
  const injured = ppl.filter((p) => p.injured).length;
  const shelter = shelterCounts(s);
  const bat = batteryStock(s);

  // Header: headline, trend across waves, status chips
  const hist = [...s.reports.map((r) => r.before.pop), ppl.length];
  const since = s.reports.length >= 3 ? s.reports[s.reports.length - 3] : s.reports[0];
  const d = since ? ppl.length - since.before.pop : 0;
  const deltaTxt = since && d !== 0 ? `<span class="${d > 0 ? 'good' : 'bad'} small">${d > 0 ? '+' : ''}${d} ${t('m.since').replace('{n}', String(since.wave))}</span>` : '';
  const chips = [
    dead ? chip(`🪫 ${dead} ${t('pop.st.flat')}`, 'bad') : low ? chip(`🔋 ${low} ${t('pop.low')}`, 'warn') : chip(`🔋 ${t('pop.allCharged')}`, 'ok'),
    injured ? chip(`✚ ${injured} ${t('pop.st.injured')}`, 'bad') : '',
    worn ? chip(`⚙ ${worn} ${t('pop.worn')}`, 'warn') : '',
  ].join('');

  // One thing to do now, most urgent first
  const shopUp = operational(s, 'repair_shop').length > 0;
  const unrepaired = ppl.filter((p) => p.injured && p.inside !== 'repair').length;
  const waiting = needPickup(s).length;
  const wornIdle = serviceCandidates(s).length;
  const stranded = ppl.filter((p) => flat(p) && !ppl.some((q) => q.rescue === p.id)).length;
  let ins = '';
  if (unrepaired && !shopUp) ins = insight('✚', t('ins.injuredNoClinic').replace('{n}', String(unrepaired)), 'bad');
  else if (waiting) ins = insight('✚', waiting === 1 ? t('pick.alert1') : t('pick.alert').replace('{n}', String(waiting)), 'bad', ['pickups', t('pick.show')]);
  else if (stranded && bat.charged === 0) ins = insight('🪫', t('ins.noSpares').replace('{n}', String(stranded)), 'bad');
  else if (worn && !shopUp) ins = insight('⚙', t('ins.worn').replace('{n}', String(worn)), 'warn');
  else if (wornIdle && freeStations(s) > 0) {
    ins = insight('🔧', (wornIdle === 1 ? t('ins.wornService1') : t('ins.wornService').replace('{n}', String(wornIdle))), 'warn', ['serviceworn', t('ins.sendService')]);
  }
  else if (bat.cap * 3 < ppl.length) ins = insight('🔋', t('ins.fewSpares'), 'warn');

  let body = '';
  if (tab === 'overview') {
    const doing: PStatus[] = ['working', 'walking', 'charging', 'rescuing', 'sheltered', 'repair', 'injured', 'idle', 'flat'];
    const next = nextDroneIn(s);
    const charged = ppl.length - low - dead;
    body = `<div class="groups">
      <section class="group"><h4>⛏ ${t('pop.doing')}</h4>${stackBar(doing.map((st) => ({ label: t('pop.st.' + st), value: count(st), color: STATUS_COLOR[st] })))}</section>
      <section class="group"><h4>🔋 ${t('pop.energy')}</h4>${stackBar([
        { label: t('pop.charged'), value: charged, color: '#7bd389' },
        { label: t('pop.low'), value: low, color: '#ffb347' },
        { label: t('pop.st.flat'), value: dead, color: '#ff6b5a' },
      ])}
        ${meter(t('spares'), bat.charged, bat.cap, '#4ea8de', bat.charged === 0)}</section>
      <section class="group"><h4>🛏 ${t('places')}</h4>
        ${meter(t('sheltered'), shelter.sheltered, shelter.places, '#4ea8de', shelter.sheltered > shelter.places)}
        <div class="legend"><span>${t(ppl.length === 1 ? 'cover.placesForRobot' : 'cover.placesForRobots').replace('{places}', String(shelter.places)).replace('{robots}', String(ppl.length))}</span>
          ${shelter.incoming ? `<span>🚶 ${shelter.incoming} ${t('incoming')}</span>` : ''}</div></section>
      <section class="group"><h4>✈ ${t('pop.arrivals')}</h4>
        <div class="legend"><span>${!padOf(s) || next === null ? t('info.noAirport') : `${t('info.nextArrival')} <b>${next > 0 ? hrs(next) : t('info.flightHolding')}</b>`}</span>
          <span>${t('pop.deliveries').replace('{n}', String(s.drones.deliveries))}</span></div></section>
    </div>`;
  } else if (tab === 'people') {
    const f = c.filter;
    const filters: [string, (p: Person) => boolean][] = [
      ['all', () => true], ['working', (p) => pStatus(p) === 'working'], ['low', (p) => lowBattery(p) || flat(p)],
      ['worn', (p) => p.wear >= WEAR.safeH], ['injured', (p) => p.injured], ['idle', (p) => !p.job],
    ];
    const label: Record<string, string> = {
      all: t('m.all'), working: t('pop.st.working'), low: t('pop.low'), worn: t('pop.worn'), injured: t('pop.st.injured'), idle: t('pop.st.idle'),
    };
    const test = (filters.find(([id]) => id === f) ?? filters[0])[1];
    const shop = standing(s, 'repair_shop').length > 0;
    const rows = ppl.filter(test).sort((a, b) => a.battery - b.battery);
    const bName = (uid: string | null) => {
      const b = uid ? s.buildings.find((x) => x.uid === uid) : undefined;
      return b ? `${t('b.' + b.type)} <span class="muted">· ${t('s.' + b.sector)}</span>` : `<span class="muted">${t('pop.noJob')}</span>`;
    };
    body = filterRow(filters.filter(([id]) => id === 'all' || ppl.some(filters.find(([x]) => x === id)![1]))
      .map(([id, fn]) => [id, label[id], ppl.filter(fn).length]), f)
      + (rows.length ? `<div class="plist">${rows.map((p) => {
        const st = pStatus(p);
        const activity = st === 'working' || st === 'walking' ? crewActivity(s, p) : undefined;
        const reason = coverException(s, p);
        return `<div class="prow robot-row">
          <span class="pdot" style="background:${STATUS_COLOR[st]}" title="${t('pop.st.' + st)}">${STATUS_ICON[st]}</span>
          <span class="pname"><span>#${p.id} · ${bName(p.job)}</span><small>${t('pop.st.' + (activity ?? st))}${reason ? ` · <span class="warn">${t(`cover.${reason}`)}</span>` : ''}${p.wear >= WEAR.safeH ? ` · <span class="warn">${t('pop.worn')}</span>` : ''}</small></span>
          ${robotMeters(p)}
          <span class="robot-actions">${robotOrders(p, shop)}
            <button class="chip" data-act="person:${p.id}" title="${t('ps.select')}" aria-label="${t('ps.select')}">◎</button>
          </span>
        </div>`;
      }).join('')}</div>` : `<p class="muted empty-note">${t('pop.none')}</p>`);
  } else {
    body = ruleCards([1, 2, 3, 4, 5].map((i) => [['🔋', '🔌', '⚙', '🔧', '🤖'][i - 1], t(`rule.pop.${i}.t`), t(`rule.pop.${i}.b`)
      .replace('{n}', String(BATTERY.capacityH)).replace('{d}', String(WEAR.safeH / 24))
      .replace('{c}', String(Math.round(BATTERY.bayChargeBonus * 100)))]));
  }

  return mxFrame({
    icon: '🤖', hue: 'people', eyebrow: t('population'),
    headline: `<b>${ppl.length}</b>${sparkline(hist, '#4ea8de')}${deltaTxt}`,
    chips, insight: ins, tab, body,
    tabs: [['overview', t('m.overview')], ['people', `${t('m.people')} <span class="muted">${ppl.length}</span>`], ['how', t('m.how')]],
  });
}
