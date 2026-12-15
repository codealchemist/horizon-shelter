import { AIRPORT } from '../../config';
import { t } from '../../i18n';
import { nextFlightIn, totalShelterCapacity } from '../../people';
import { forecast } from '../../sim';
import { airportOf, flightsLeft, homeless, isExhausted, isTired, operational, Person, totalBeds } from '../../state';
import {
  chip, energyBar, filterRow, fmt, hrs, InfoCtx, insight, meter, mxFrame, PStatus, pStatus, ruleCards, sparkline, stackBar, STATUS_COLOR,
  STATUS_ICON,
} from '../helpers';

export function populationHtml(c: InfoCtx): string {
  const s = c.s;
  const ppl = s.people;
  const tab = c.tab || 'overview';
  const count = (st: PStatus) => ppl.filter((p) => pStatus(p) === st).length;
  const tired = ppl.filter((p) => isTired(p) && !isExhausted(p)).length;
  const exhausted = ppl.filter(isExhausted).length;
  const injured = ppl.filter((p) => p.injured).length;
  const noBed = homeless(s);
  const beds = totalBeds(s);
  const shelter = totalShelterCapacity(s);

  // Header: headline, trend across waves, status chips
  const hist = [...s.reports.map((r) => r.before.pop), ppl.length];
  const since = s.reports.length >= 3 ? s.reports[s.reports.length - 3] : s.reports[0];
  const d = since ? ppl.length - since.before.pop : 0;
  const deltaTxt = since && d !== 0 ? `<span class="${d > 0 ? 'good' : 'bad'} small">${d > 0 ? '+' : ''}${d} ${t('m.since').replace('{n}', String(since.wave))}</span>` : '';
  const chips = [
    noBed ? chip(`⚠ ${noBed} ${t('pop.noHome')}`, 'bad') : chip(`🛏 ${t('pop.allBed')}`, 'ok'),
    tired + exhausted ? chip(`💤 ${tired + exhausted} ${t('pop.tired')}`, exhausted ? 'bad' : 'warn') : '',
    injured ? chip(`✚ ${injured} ${t('pop.st.injured')}`, 'bad') : '',
  ].join('');

  // One thing to do now, most urgent first
  const clinicUp = operational(s, 'clinic').length > 0;
  const untreated = ppl.filter((p) => p.injured && p.inside !== 'clinic').length;
  const restless = ppl.filter((p) => !p.job && !p.leaving && p.idleH >= AIRPORT.restlessH).length;
  const tiredWorkers = ppl.filter((p) => p.job && !p.resting && !p.injured && isTired(p)).length;
  const fc = forecast(s);
  let ins = '';
  if (untreated && !clinicUp) ins = insight('✚', t('ins.injuredNoClinic').replace('{n}', String(untreated)), 'bad');
  else if (tiredWorkers) {
    const strike = fc.revealed && !s.wave.impactTriggered ? t('ins.tiredStrike').replace('{t}', fmt(fc.secondsToImpact)) : '';
    ins = insight('💤', (tiredWorkers === 1 ? t('ins.tired1') : t('ins.tired').replace('{n}', String(tiredWorkers))) + strike, exhausted ? 'bad' : 'warn', ['resttired', t('ins.sendHome')]);
  } else if (noBed) ins = insight('🛏', t('ins.homeless').replace('{n}', String(noBed)), 'warn');
  else if (restless) ins = insight('⏸', t('ins.restless').replace('{n}', String(restless)), 'warn');

  let body = '';
  if (tab === 'overview') {
    const doing: PStatus[] = ['working', 'resting', 'walking', 'sheltered', 'clinic', 'idle', 'leaving'];
    const ap = airportOf(s);
    const next = nextFlightIn(s);
    const done = s.airport.flights;
    const dots = Array.from({ length: AIRPORT.maxFlights }, (_, i) => `<i class="${i < done ? 'on' : ''}"></i>`).join('');
    body = `<div class="groups">
      <section class="group"><h4>⛏ ${t('pop.doing')}</h4>${stackBar(doing.map((st) => ({ label: t('pop.st.' + st), value: count(st), color: STATUS_COLOR[st] })))}</section>
      <section class="group"><h4>🔋 ${t('pop.energy')}</h4>${stackBar([
        { label: t('pop.rested'), value: ppl.length - tired - exhausted, color: '#7bd389' },
        { label: t('pop.tired'), value: tired, color: '#ffb347' },
        { label: t('pop.exhausted'), value: exhausted, color: '#ff6b5a' },
      ])}</section>
      <section class="group"><h4>🛏 ${t('pop.homes')}</h4>
        ${meter(t('pop.beds'), Math.min(ppl.length, beds), beds, '#4ea8de', noBed > 0)}
        ${meter(t('pop.shelterFit'), ppl.length, shelter, '#4ea8de', ppl.length > shelter)}</section>
      <section class="group"><h4>✈ ${t('pop.arrivals')}</h4>
        <div class="flight-dots" title="${done}/${AIRPORT.maxFlights}">${dots}</div>
        <div class="legend"><span>${!ap ? t('info.noAirport') : next === null ? t('info.noMoreFlights') : `${t('info.nextArrival')} <b>${next > 0 ? hrs(next) : t('info.flightHolding')}</b>`}</span>
          <span>${t('pop.arrivedLeft').replace('{a}', String(s.airport.arrivals)).replace('{l}', String(s.airport.departures))}</span>
          ${flightsLeft(s) > 0 ? `<span>${t('pop.flightsLeft').replace('{n}', String(flightsLeft(s)))}</span>` : ''}</div></section>
    </div>`;
  } else if (tab === 'people') {
    const f = c.filter;
    const filters: [string, (p: Person) => boolean][] = [
      ['all', () => true], ['working', (p) => pStatus(p) === 'working'], ['resting', (p) => pStatus(p) === 'resting'],
      ['tired', (p) => isTired(p)], ['injured', (p) => p.injured], ['idle', (p) => !p.job], ['nobed', (p) => !p.home],
    ];
    const label: Record<string, string> = {
      all: t('m.all'), working: t('pop.st.working'), resting: t('pop.st.resting'), tired: t('pop.tired'),
      injured: t('pop.st.injured'), idle: t('pop.st.idle'), nobed: t('pop.noHome'),
    };
    const test = (filters.find(([id]) => id === f) ?? filters[0])[1];
    const rows = ppl.filter(test).sort((a, b) => b.fatigue - a.fatigue);
    const bName = (uid: string | null) => {
      const b = uid ? s.buildings.find((x) => x.uid === uid) : undefined;
      return b ? `${t('b.' + b.type)} <span class="muted">· ${t('s.' + b.sector)}</span>` : `<span class="muted">${t('pop.noJob')}</span>`;
    };
    body = filterRow(filters.filter(([id]) => id === 'all' || ppl.some(filters.find(([x]) => x === id)![1]))
      .map(([id, fn]) => [id, label[id], ppl.filter(fn).length]), f)
      + (rows.length ? `<div class="plist">${rows.map((p) => {
        const st = pStatus(p);
        return `<div class="prow">
          <span class="pdot" style="background:${STATUS_COLOR[st]}" title="${t('pop.st.' + st)}">${STATUS_ICON[st]}</span>
          <span class="pname"><span>#${p.id} · ${bName(p.job)}</span><small>${t('pop.st.' + st)}${p.home ? '' : ` · <span class="bad">${t('pop.noHome')}</span>`}</small></span>
          <span class="pfat">${energyBar(p)}<small>${t('pop.awake').replace('{h}', `${p.fatigue.toFixed(1)} ${t('h')}`)}</small></span>
          ${p.injured || !p.job ? '<span></span>' : `<button class="chip ${p.resting ? 'on' : ''}" data-act="prest:${p.id}" title="${t(p.resting ? 'callBack' : 'sendRest')}">${p.resting ? '↩' : '💤'}</button>`}
        </div>`;
      }).join('')}</div>` : `<p class="muted empty-note">${t('pop.none')}</p>`);
  } else {
    body = ruleCards([1, 2, 3, 4, 5].map((i) => [['✈', '🛏', '💤', '⛏', '🛡'][i - 1], t(`rule.pop.${i}.t`), t(`rule.pop.${i}.b`)]));
  }

  return mxFrame({
    icon: '👷', hue: 'people', eyebrow: t('population'),
    headline: `<b>${ppl.length}</b>${sparkline(hist, '#4ea8de')}${deltaTxt}`,
    chips, insight: ins, tab, body,
    tabs: [['overview', t('m.overview')], ['people', `${t('m.people')} <span class="muted">${ppl.length}</span>`], ['how', t('m.how')]],
  });
}
