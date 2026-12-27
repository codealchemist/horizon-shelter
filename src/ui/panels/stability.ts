import { PRODUCTION } from '../../config';
import { t } from '../../i18n';
import { coverageAt } from '../../people';
import { eventNames } from '../../report';
import {
  activeEvents,
  energy,
  forecast,
  stabilityRegen,
  warningLevel,
} from '../../sim';
import { isBuilt, operational, plotOf, sewerGuard } from '../../state';
import {
  chip,
  domeRule,
  InfoCtx,
  insight,
  meter,
  miniBars,
  mxFrame,
  pastReport,
  r0,
  ruleCards,
  sparkline,
  stackBar,
  trendDelta,
} from '../helpers';

export function stabilityHtml(c: InfoCtx): string {
  const s = c.s;
  const tab = c.tab || 'overview';
  const st = s.resources.stability;
  const regenMin = stabilityRegen(s) * 60;
  const striking = activeEvents(s).length > 0;
  const others = s.buildings.filter((b) => b.type !== 'main_shelter' && isBuilt(b));
  const domed = others.filter((b) => { const pl = plotOf(b); return coverageAt(s, pl.x, pl.y, 1) > 0; });
  const fc = forecast(s);
  const exposed = others.filter((b) => !domed.includes(b) && fc.riskSectors.includes(b.sector)).length;
  const unprotected = others.length - domed.length;
  const past = pastReport(s);
  const zone = st < 25 ? 'bad' : st < 60 ? 'warn' : 'ok';
  const chips = [
    chip(`${zone === 'bad' ? '⚠ ' + t('stab.risk') : zone === 'warn' ? t('stab.shaky') : '✓ ' + t('stab.steady')}`, zone),
    s.shelter.inRecoveryMode ? chip(`🔁 ${t('recoveryShort')}`, 'warn') : '',
    chip(`${t('collapses')}: ${s.metrics.collapses}`, s.metrics.collapses ? 'bad' : ''),
  ].join('');
  let ins = '';
  if (s.shelter.inRecoveryMode && s.shelter.regroupCooldown <= 0) ins = insight('🔁', t('ins.regroup'), 'ok', ['regroup', `${t('stab.regroup')} +${PRODUCTION.regroupStability}%`]);
  else if (st < 35 && unprotected) ins = insight('⚠', t('ins.stabLow').replace('{n}', String(unprotected)), 'bad');
  else if (exposed) ins = insight('◎', t('ins.exposed').replace('{n}', String(exposed)), 'warn');

  let body = '';
  if (tab === 'overview') {
    const last = s.reports[s.reports.length - 1];
    const housing = operational(s, 'charging_bay').length;
    const guard = sewerGuard(s).average;
    const lvl = warningLevel(s);
    body = `<div class="groups">
      <section class="group wide"><h4>🛡 ${t('stability')}</h4>
        <div class="gauge"><div class="gauge-zones"><i class="z-bad" style="flex:25"></i><i class="z-warn" style="flex:35"></i><i class="z-ok" style="flex:40"></i></div>
          <div class="gauge-mark" style="left:${Math.max(0, Math.min(100, st))}%"><b>${r0(st)}%</b></div></div>
        <div class="gauge-scale"><span>0% · ${t('stab.collapseLine')}</span><span>100%</span></div></section>
      <section class="group"><h4>📈 ${t('stab.regen')}</h4>
        <div class="kv2"><div><b class="${regenMin > 0 ? 'good' : 'muted'}">+${regenMin.toFixed(1)}%</b><span>${t('stab.perMin')}</span></div><div><b>${housing}</b><span>${t('stab.livedIn')}</span></div></div>
        <div class="muted small">${striking ? t('stab.paused') : energy(s).ratio < 0.7 ? t('stab.halved') : s.shelter.inRecoveryMode ? t('stab.doubled') : ''}</div></section>
      <section class="group"><h4>◎ ${t('stab.protection')}</h4>
        ${meter(t('stab.domed'), domed.length, others.length, '#4ee1c1')}
        <div class="legend"><span>🚰 ${t('stab.floodGuard')} <b>${Math.round(guard * 100)}%</b></span><span>📡 ${t('warningLevel')} <b>${lvl}</b></span></div></section>
      ${last ? `<section class="group wide"><h4>🌪 ${t('stab.lastStrike')} · ${t('wave')} ${last.wave}</h4>
        ${stackBar([
          { label: t('report.lost'), value: Math.round(last.resources.stabilityLost), color: '#ff8a7a' },
          { label: t('report.saved'), value: Math.round(last.resources.stabilityMitigated), color: '#4ee1c1' },
        ])}</section>` : ''}
    </div>`;
  } else if (tab === 'list') {
    const reps = s.reports.slice(-10);
    body = reps.length ? `<section class="group"><h4>${t('stab.lostPerWave')}</h4>${miniBars(reps.map((r) => ({
        label: String(r.wave), value: r.resources.stabilityLost, cur: r === reps[reps.length - 1],
        title: `${t('wave')} ${r.wave} · ${eventNames(r)}: −${r.resources.stabilityLost.toFixed(1)}% · ${t('report.saved')} ${r.resources.stabilityMitigated.toFixed(1)}%` })), '#ff8a7a')}</section>
      <div class="hlist" style="margin-top:10px">${[...reps].reverse().map((r) => `<button class="hrow srow" data-act="report:${r.id}">
        <span class="grade-s g-${r.grade}">${r.grade}</span><span class="hname">${t('wave')} ${r.wave} · ${eventNames(r)}</span>
        <span class="hstat bad">−${r.resources.stabilityLost.toFixed(1)}%</span><span class="hstat good">${r.resources.stabilityMitigated.toFixed(1)}%</span>
        <span class="hstat">${r0(r.before.stability)}→${r0((r.after ?? r.before).stability)}</span></button>`).join('')}</div>`
      : `<p class="muted empty-note">${t('m.noEvents')}</p>`;
  } else {
    body = ruleCards([
      ['🌪', t('rule.st.1.t'), t('rule.st.1.b')],
      ['◎', t('rule.st.2.t'), `${t('rule.st.2.b')} ${domeRule()}`],
      ['✚', t('rule.st.3.t'), t('rule.st.3.b').replace('{i}', String(PRODUCTION.stabilityPerInjury)).replace('{d}', String(PRODUCTION.stabilityPerDeath))],
      ['📈', t('rule.st.4.t'), t('rule.st.4.b')],
      ['🏚', t('rule.st.5.t'), t('rule.st.5.b')],
    ]);
  }
  return mxFrame({
    icon: '🛡', hue: 'stability', eyebrow: t('stability'),
    headline: `<b class="${zone === 'bad' ? 'bad' : ''}">${r0(st)}%</b>${sparkline([...s.reports.map((r) => r.before.stability), st], '#4ee1c1')}${trendDelta(st, past?.before.stability, past?.wave, '%')}`,
    chips, insight: ins, tab, body,
    tabs: [['overview', t('m.overview')], ['list', `${t('rep.history')} <span class="muted">${s.reports.length}</span>`], ['how', t('m.how')]],
  });
}
