import { DisasterId } from '../config';
import { t } from '../i18n';
import { eventNames, tipText } from '../report';
import { Report } from '../state';
import { esc, filterRow, InfoCtx, r0, stackBar, tabsRow } from './helpers';

const PEOPLE_COLORS = { sheltered: '#4ee1c1', inBuildings: '#4ea8de', away: '#8b95a5', moving: '#ffd93d', open: '#ff5d5d' };

export function reportHtml(c: InfoCtx, id: number): string {
  const s = c.s;
  const r = s.reports.find((x) => x.id === id);
  if (!r) return '';
  const ppl = r.people;
  const after = r.after ?? r.before;
  const delta = after.index - r.before.index;
  const blocked = r.structures.hpRaw > 0 ? Math.round((1 - r.structures.hpDealt / r.structures.hpRaw) * 100) : 100;
  const lost = r.structures.destroyed.length;
  const kpi = (icon: string, v: string, l: string, cls = '') =>
    `<div class="kpi ${cls}"><span class="kpi-icon">${icon}</span><b>${v}</b><span>${l}</span></div>`;
  const panel = (title: string, body: string, cls = '') => `<section class="dpanel ${cls}"><h4>${title}</h4>${body}</section>`;

  // People at the moment of the strike
  const parts: [keyof typeof PEOPLE_COLORS, number][] = [
    ['sheltered', ppl.sheltered], ['inBuildings', ppl.inBuildings], ['away', ppl.away ?? 0], ['moving', ppl.moving], ['open', ppl.open],
  ];
  const total = Math.max(1, ppl.total);
  const stack = `<div class="stack">${parts.filter(([, n]) => n > 0).map(([k, n]) =>
    `<div style="flex:${n / total};background:${PEOPLE_COLORS[k]}" title="${t('report.' + k)}: ${n}"></div>`).join('')}</div>
    <div class="legend">${parts.map(([k, n]) => `<span class="${n ? '' : 'dim'}"><i style="background:${PEOPLE_COLORS[k]}"></i>${t('report.' + k)} <b>${n}</b></span>`).join('')}</div>`;
  const leadTxt = r.manual ? t('report.manual')
    : r.leadTimeSec === null ? t('report.noWarning') : `${r0(r.leadTimeSec)}s · ${t('warningLevel')} ${r.warningLevel}`;
  const coverTxt = r.coverLeadSec === null ? t('report.notOrdered') : `${r0(r.coverLeadSec)}s ${t('report.beforeStrike')}`;
  const fact = (k: string, v: string, cls = '') => `<div class="fact"><span>${k}</span><b class="${cls}">${v}</b></div>`;
  const people = stack + `<div class="facts">
    ${fact(t('report.leadTime'), leadTxt, r.leadTimeSec === null ? 'bad' : '')}
    ${fact(t('report.coverLead'), coverTxt, r.coverLeadSec === null ? 'warn' : '')}
    ${fact(t('report.healed'), String(ppl.healed))}
  </div>`;

  // What absorbed the damage: the damage taken first, then what helped (biggest first); zero rows folded into one line
  const mit = r.mitigation;
  const mitRows: [string, number][] = ([
    [t('mit.defense'), mit.defense], [t('mit.sewer'), mit.sewer ?? 0], [t('mit.warning'), mit.warning], [t('mit.tech'), mit.tech],
    [t('mit.engineering'), mit.engineering], [t('mit.climate'), mit.climate],
  ] as [string, number][]).sort((x, y) => y[1] - x[1]);
  const helped = mitRows.filter(([, v]) => r0(v) > 0);
  const idle = mitRows.filter(([, v]) => r0(v) <= 0).map(([l]) => l);
  const mitMax = Math.max(1, r.structures.hpRaw);
  const bar = (label: string, v: number, cls = '') => `<div class="hbar-row ${cls}"><span>${label}</span><div class="hbar"><div style="width:${Math.max(1, (v / mitMax) * 100)}%"></div></div><b>${r0(v)}</b></div>`;
  const destroyed = lost ? r.structures.destroyed.map((b) => t('b.' + b)).join(', ') : t('info.none');
  const damage = `<div class="muted small">${t('report.potential')}: <b>${r0(r.structures.hpRaw)} ${t('hp')}</b></div>`
    + bar(t('report.dealt'), r.structures.hpDealt, 'taken') + helped.map(([l, v]) => bar(l, v)).join('')
    + (idle.length ? `<div class="muted small unused">${t('report.unused')}: ${idle.join(', ')}</div>` : '')
    + `<div class="facts">${fact(t('report.damaged'), `${r.structures.damaged}/${r.structures.count}`)}${fact(t('report.destroyed'), destroyed, lost ? 'bad' : '')}</div>`;

  // Resources: lost vs protected, as one split bar each
  const split = (label: string, lostV: number, savedV: number, unit: string, digits = 0) => {
    const sum = lostV + savedV;
    const lp = sum > 0 ? (lostV / sum) * 100 : 0;
    return `<div class="split"><div class="split-head"><span>${label}</span><span class="muted small">
        <b class="bad">${lostV.toFixed(digits)}${unit}</b> ${t('report.lost')} · <b class="good">${savedV.toFixed(digits)}${unit}</b> ${t('report.saved')}</span></div>
      <div class="split-bar">${sum > 0 ? `<div class="sb-lost" style="flex:${lp}"></div><div class="sb-saved" style="flex:${100 - lp}"></div>` : '<div class="sb-none"></div>'}</div></div>`;
  };
  const resources = split(`🧱 ${t('materials')}`, r.resources.materialsLost, r.resources.materialsProtected, '')
    + split(`🛡 ${t('stability')}`, r.resources.stabilityLost, r.resources.stabilityMitigated, '%', 1);

  // City before → after
  const cmp = (label: string, a: number, b: number, digits = 0) => {
    const d = b - a;
    const cls = d > 0 ? 'up' : d < 0 ? 'down' : 'flat';
    return `<div class="cmp-row"><span>${label}</span><span class="muted">${a.toFixed(digits)}</span><span>→</span><b>${b.toFixed(digits)}</b>
      <span class="pill ${cls}">${d > 0 ? '▲ ' : d < 0 ? '▼ ' : ''}${d === 0 ? '=' : Math.abs(d).toFixed(digits)}</span></div>`;
  };
  const city = `<div class="prosp"><b>${after.index}</b><span class="pill ${delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'}">${delta > 0 ? '▲' : delta < 0 ? '▼' : '='} ${Math.abs(delta)}</span>
      <span class="muted small">${t('report.prosperity')} · ${t('report.vsBefore')}</span></div>
    ${cmp(`👷 ${t('population')}`, r.before.pop, after.pop)}
    ${cmp(`🏗 ${t('report.buildings')}`, r.before.buildings, after.buildings)}
    ${cmp(`🔬 ${t('report.techs')}`, r.before.techs, after.techs)}
    ${cmp(`🧱 ${t('report.income')} /min`, r.before.incomePerMin, after.incomePerMin, 1)}
    ${cmp(`🛡 ${t('stability')}`, r.before.stability, after.stability)}`;

  const tips = `<ul class="tips">${r.tips.map((tip) => `<li>${esc(tipText(tip))}</li>`).join('')}</ul>`;
  const tab = c.tab || 'summary';
  let body = '';
  if (tab === 'summary') {
    body = `<div class="dash-grid two">${panel(t('report.city'), city)}${panel(t('report.lessons'), tips)}</div>`;
  } else if (tab === 'damage') {
    body = `<div class="dash-grid two">${panel(t('report.mitigation'), damage)}${panel(t('report.resources'), resources)}</div>`;
  } else if (tab === 'people') {
    body = `<div class="dash-grid two">${panel(t('report.atStrike'), people)}${panel(t('rep.casualties'), casualtyBlock(r))}</div>`;
  } else {
    body = historyBlock(s.reports, r.id, c.filter);
  }

  return `<div class="card report dash">
    <header class="dash-head">
      <div class="dash-title">
        <span class="eyebrow">${t('report.title')} · ${t('wave')} ${r.wave}</span>
        <h2>${eventNames(r)}</h2>
      </div>
      <div class="dash-actions">
        <button class="chip" data-act="share:${r.id}">📤 ${t('report.share')}</button>
        <button class="chip" data-act="download:${r.id}">⬇ ${t('report.download')}</button>
      </div>
      <div class="grade-ring g-${r.grade}" style="--p:${r.score}" title="${t('report.score')}"><div><b>${r.grade}</b><span>${r.score}/100</span></div></div>
    </header>
    <div class="kpis">
      ${kpi('🛡', `${ppl.sheltered}<small>/${ppl.total}</small>`, t('report.sheltered'), ppl.sheltered === ppl.total ? 'ok' : 'warn')}
      ${kpi('✚', String(ppl.injured), t('report.injured'), ppl.injured ? 'warn' : 'ok')}
      ${kpi('✝', String(ppl.killed), t('report.killed'), ppl.killed ? 'bad' : 'ok')}
      ${kpi('🏚', String(lost), t('report.destroyed'), lost ? 'bad' : 'ok')}
      ${kpi('◎', `${blocked}%`, t('report.damageBlocked'), blocked >= 50 ? 'ok' : blocked >= 25 ? 'warn' : 'bad')}
      ${kpi('📡', r.leadTimeSec === null ? '—' : `${r0(r.leadTimeSec)}s`, t('report.leadTime'), r.leadTimeSec === null ? 'bad' : 'ok')}
    </div>
    ${tabsRow([['summary', t('rep.summary')], ['damage', t('rep.damage')], ['people', t('rep.people')], ['history', `${t('rep.history')} <span class="muted">${s.reports.length}</span>`]], tab)}
    <div class="mx-body">${body}</div>
    <footer class="dash-foot">
      <button class="big resume" data-act="close">▶ ${t('report.continue')}</button>
    </footer>
  </div>`;
}

/** Injured / killed / healed for one event, with where the casualties were. */
export function casualtyBlock(r: Report): string {
  const ppl = r.people;
  const hurt = ppl.injured + ppl.killed;
  const share = ppl.total ? Math.round((hurt / ppl.total) * 100) : 0;
  return stackBar([
    { label: t('report.injured'), value: ppl.injured, color: '#ffb347' },
    { label: t('report.killed'), value: ppl.killed, color: '#ff5d5d' },
    { label: t('report.healed'), value: ppl.healed, color: '#7bd389' },
    { label: t('rep.unhurt'), value: Math.max(0, ppl.total - hurt), color: '#3a4350' },
  ]) + `<div class="facts"><div class="fact"><span>${t('rep.hurtShare')}</span><b class="${share ? 'bad' : 'good'}">${share}%</b></div>
    <div class="fact"><span>${t('report.open')}</span><b class="${ppl.open ? 'bad' : ''}">${ppl.open}</b></div></div>`;
}

/** Trend charts plus every past event, filterable by disaster type. Clicking an event opens its report. */
export function historyBlock(reports: Report[], current: number, filter: string): string {
  const f = filter;
  const types = [...new Set(reports.flatMap((r) => r.events))];
  const items: [string, string, number][] = [['all', t('m.all'), reports.length],
    ...types.map((e) => [e, t('d.' + e), reports.filter((r) => r.events.includes(e as DisasterId)).length] as [string, string, number])];
  const list = [...reports].reverse().filter((r) => f === 'all' || r.events.includes(f as DisasterId));
  const charts = reports.length > 1 ? `<div class="charts">${trendCharts(reports, current, true)}</div>` : '';
  return `${charts}<section class="dpanel"><h4>${t('rep.pastEvents')}</h4>${filterRow(items, f)}
    <div class="hlist">${list.map((r) => `<button class="hrow ${r.id === current ? 'cur' : ''}" data-act="report:${r.id}">
      <span class="grade-s g-${r.grade}">${r.grade}</span>
      <span class="hname">${t('wave')} ${r.wave} · ${eventNames(r)}${r.id === current ? ` <span class="schip">${t('rep.thisOne')}</span>` : ''}</span>
      <span class="hstat" title="${t('report.injured')}">✚ ${r.people.injured}</span>
      <span class="hstat ${r.people.killed ? 'bad' : ''}" title="${t('report.killed')}">✝ ${r.people.killed}</span>
      <span class="hstat ${r.structures.destroyed.length ? 'bad' : ''}" title="${t('report.destroyed')}">🏚 ${r.structures.destroyed.length}</span>
      <span class="hstat" title="${t('report.prosperity')}">📈 ${(r.after ?? r.before).index}</span>
    </button>`).join('')}</div></section>`;
}

/** Two small single-series charts per event: prosperity index (line) and casualties (bars). The open report is highlighted. */
export function trendCharts(reports: Report[], current: number, wide = false): string {
  const list = reports.slice(-12);
  const W = wide ? 520 : 320, H = 120, padX = 12, top = 16, bottom = 20;
  const plotH = H - top - bottom;
  const xs = (i: number) => padX + (list.length === 1 ? 0.5 : i / (list.length - 1)) * (W - padX * 2);
  const prosp = list.map((r) => (r.after ?? r.before).index);
  const pMin = Math.min(...prosp), pMax = Math.max(...prosp);
  const py = (v: number) => top + plotH - ((v - pMin) / Math.max(1, pMax - pMin)) * plotH;
  const line = prosp.map((v, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)},${py(v).toFixed(1)}`).join(' ');
  const area = `${line} L${xs(list.length - 1).toFixed(1)},${top + plotH} L${xs(0).toFixed(1)},${top + plotH} Z`;
  const xLabel = (x: number, r: Report) => `<text x="${x}" y="${H - 5}" class="ax-label ${r.id === current ? 'cur' : ''}">${r.wave}</text>`;
  const dots = prosp.map((v, i) => {
    const cur = list[i].id === current;
    return `<g>${cur ? `<text x="${xs(i)}" y="${py(v) - 9}" class="val-label">${v}</text>` : ''}
      <circle cx="${xs(i)}" cy="${py(v)}" r="${cur ? 5 : 4}" fill="#4ee1c1" stroke="#1a2029" stroke-width="2"/>
      <circle cx="${xs(i)}" cy="${py(v)}" r="12" fill="transparent"><title>${t('wave')} ${list[i].wave}: ${v}</title></circle>${xLabel(xs(i), list[i])}</g>`;
  }).join('');
  const cas = list.map((r) => r.people.injured + r.people.killed);
  const cMax = Math.max(1, ...cas);
  const bw = (W - padX * 2) / list.length;
  const bars = cas.map((v, i) => {
    const h = v ? Math.max(3, (v / cMax) * plotH) : 0;
    const x = padX + i * bw;
    const cur = list[i].id === current;
    return `<g>${h ? `<rect x="${x + 2}" y="${top + plotH - h}" width="${Math.max(3, bw - 4)}" height="${h}" rx="3" fill="#ff8a7a" opacity="${cur ? 1 : 0.65}"/>` : ''}
      ${cur || v === cMax ? `<text x="${x + bw / 2}" y="${top + plotH - h - 4}" class="val-label">${v}</text>` : ''}
      <rect x="${x}" y="0" width="${bw}" height="${H}" fill="transparent"><title>${t('wave')} ${list[i].wave}: ${list[i].people.injured} ${t('report.injured')}, ${list[i].people.killed} ${t('report.killed')}</title></rect>
      ${xLabel(x + bw / 2, list[i])}</g>`;
  }).join('');
  const base = `<line x1="${padX}" x2="${W - padX}" y1="${top + plotH}" y2="${top + plotH}" class="axis"/>`;
  return `<figure><figcaption>${t('report.trend')}</figcaption>
      <svg viewBox="0 0 ${W} ${H}" class="chart${wide ? ' wide' : ''}">${base}<path d="${area}" fill="#4ee1c1" opacity="0.12"/>
      <path d="${line}" fill="none" stroke="#4ee1c1" stroke-width="2" stroke-linejoin="round"/>${dots}</svg></figure>
    <figure><figcaption>${t('report.casualties')}</figcaption>
      <svg viewBox="0 0 ${W} ${H}" class="chart${wide ? ' wide' : ''}">${base}${bars}</svg></figure>`;
}
